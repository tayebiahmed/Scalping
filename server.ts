import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { buildAnalystReport } from './src/engine/analyst.ts';
import { runBacktest } from './src/engine/backtest.ts';
import {
  extractTopStrategyOpportunities,
  selectBestPaperScalpingSetup,
} from './src/engine/scalpingAuto.ts';
import { buildCalibrationFromTrackedOutcomes } from './src/engine/calibration.ts';
import { computeTrackedOutcomeStats } from './src/engine/outcomes.ts';
import { computePaperPortfolioStats, isPaperPositionOpen } from './src/engine/paperTrading.ts';
import { ALL_TIMEFRAMES } from './src/engine/types.ts';
import type {
  BacktestConfig,
  Candle,
  PaperAutoStrategyMode,
  PaperExecutionMode,
  PaperPortfolioConfig,
  PaperPortfolioState,
  ConnectionDiagnostics,
  ScannerSettings,
  TelegramCardTheme,
  TelegramMessageFormatSettings,
  TelegramMessageLanguage,
  TelegramTpDisplayMode,
  Timeframe,
  WhaleInspectionReport,
  WhaleOverviewItem,
} from './src/engine/types.ts';
import { analyzeOrderBookDepth, computeCvdMetrics } from './src/engine/whales.ts';
import { authMiddleware, verifyCsrfOrigin, type AuthenticatedRequest } from './server/authMiddleware.ts';
import { createAuthRouter } from './server/authRoutes.ts';
import { binanceService } from './server/binanceService.ts';
import { binanceSpotTrader } from './server/binanceSpotTrader.ts';
import { createAdminPlatformRouter, createMemberRouter } from './server/platformRoutes.ts';
import { platformStore } from './server/platformStore.ts';
import { scannerRunner } from './server/scannerRunner.ts';
import { scheduler } from './server/scheduler.ts';
import { DEFAULT_TELEGRAM_FORMAT, storage } from './server/storage.ts';
import { renderTelegramSignalCardPng } from './server/telegramCardRenderer.ts';
import {
  formatTelegramAlertText,
  formatTelegramCaptionHtml,
  isValidChatId,
  isValidTelegramBotToken,
  resolveActiveChatTargets,
  telegramService,
  type TelegramAlertPayload,
} from './server/telegramService.ts';

const app = express();
const isProdEnv = process.env.NODE_ENV === 'production';
const PORT = isProdEnv ? Number(process.env.PORT) || 3000 : 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));
app.use('/api', authMiddleware.attachAuthContext);
app.use('/api', verifyCsrfOrigin);

// Do not acknowledge API mutations until their platform-state snapshot is durable.
app.use('/api', (req, res, next) => {
  const sendJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    void platformStore.flushWrites().then(() => {
      sendJson(body);
    }).catch((error: unknown) => {
      console.error('[api] Platform persistence unavailable:', error);
      if (!res.headersSent) {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({
          ok: false,
          error: 'Platform persistence is temporarily unavailable',
        }));
      }
    });
    return res;
  }) as typeof res.json;
  next();
});
app.use('/api/auth', createAuthRouter(platformStore));
app.use('/api/member', createMemberRouter(platformStore));
app.use('/api/admin', createAdminPlatformRouter(platformStore));

// Any unknown /api/auth/*, /api/member/*, /api/admin/* returns JSON 404; all remaining legacy /api/* endpoints require an active non-demo Admin session.
app.use('/api', (req, res, next) => {
  if (
    req.path === '/auth' ||
    req.path.startsWith('/auth/') ||
    req.path === '/member' ||
    req.path.startsWith('/member/') ||
    req.path === '/admin' ||
    req.path.startsWith('/admin/')
  ) {
    res.status(404).json({ ok: false, error: 'API route not found' });
    return;
  }
  authMiddleware.requireAuth(req, res, () => {
    authMiddleware.requireActiveAccount(req, res, () => {
      authMiddleware.requireAdmin(req, res, () => {
        authMiddleware.requireNonDemo(req, res, next);
      });
    });
  });
});

function isValidSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}USDT$/.test(symbol.trim().toUpperCase());
}

function isValidTimeframe(tf: string): tf is Timeframe {
  return (ALL_TIMEFRAMES as readonly string[]).includes(tf);
}


// Continuous virtual auto-trading cycle — paper simulation only.
const VALID_AUTO_STRATEGY_MODES: readonly PaperAutoStrategyMode[] = [
  'smart_confluence',
  'scalping_strict',
  'pre_explosion',
  'breakout_momentum',
];
let autoPaperCycleBusy = false;
const autoPaperSymbolCooldown = new Map<string, number>();
const autoPaperStatus = {
  lastCycleAt: null as number | null,
  lastScanAt: null as number | null,
  scanAgeMs: null as number | null,
  scannedResults: 0,
  strategyQualified: 0,
  freshTickers: 0,
  priceAligned: 0,
  cooldownPassed: 0,
  lastSkipReason: 'لم تبدأ دورة الفحص بعد',
  lastError: null as string | null,
  lastOpenedAt: null as number | null,
  lastOpenedSymbol: null as string | null,
};

const VALID_EXECUTION_MODES: readonly PaperExecutionMode[] = ['paper', 'live_binance'];

function getLiveDailyLossUsd(portfolio: PaperPortfolioState, nowMs = Date.now()): number {
  const startOfUtcDay = new Date(nowMs);
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const dayStart = startOfUtcDay.getTime();
  return portfolio.positions.reduce((sum, pos) => {
    if (pos.executionMode !== 'live_binance') return sum;
    if (isPaperPositionOpen(pos.status)) return sum;
    const closedAt = pos.closedAt || pos.updatedAt || 0;
    if (closedAt >= dayStart && pos.netPnlUsd < 0) {
      return sum + Math.abs(pos.netPnlUsd);
    }
    return sum;
  }, 0);
}

function buildAutoPaperStatusPayload() {
  const portfolio = platformStore.getPaperPortfolio();
  const mode: PaperAutoStrategyMode = VALID_AUTO_STRATEGY_MODES.includes(
    portfolio.config.autoStrategyMode as PaperAutoStrategyMode
  )
    ? (portfolio.config.autoStrategyMode as PaperAutoStrategyMode)
    : 'smart_confluence';
  const executionMode: PaperExecutionMode =
    portfolio.config.executionMode === 'live_binance' ? 'live_binance' : 'paper';
  const dailyLossLimit = portfolio.config.dailyLossLimitUsd ?? 50;
  const dailyLossTriggered =
    executionMode === 'live_binance' && getLiveDailyLossUsd(portfolio) >= dailyLossLimit;
  const configuredPaperNotional = Number(portfolio.config.positionSizeUsd);
  const targetPaperNotional =
    portfolio.config.autoTradingEnabled &&
    Number.isFinite(configuredPaperNotional) &&
    configuredPaperNotional >= 10
      ? configuredPaperNotional
      : (portfolio.config.startingBalanceUsd * portfolio.config.positionSizePct) / 100;
  const paperRequiredUsdt = Number(
    (targetPaperNotional * (1 + Math.max(0, portfolio.config.feePct || 0) / 100)).toFixed(2)
  );
  const paperInsufficientFunds =
    executionMode === 'paper' &&
    Boolean(portfolio.config.autoTradingEnabled) &&
    (!Number.isFinite(portfolio.cashBalanceUsd) ||
      portfolio.cashBalanceUsd + 1e-9 < paperRequiredUsdt);
  const minScore =
    typeof portfolio.config.minEntryScore === 'number' &&
    Number.isFinite(portfolio.config.minEntryScore)
      ? portfolio.config.minEntryScore
      : 72;
  const openSymbols = new Set(
    portfolio.positions
      .filter((p) => isPaperPositionOpen(p.status))
      .map((p) => p.symbol)
  );
  const topOpportunities = extractTopStrategyOpportunities(
    scannerRunner.getResults(),
    {
      mode,
      minScore,
      feePct: portfolio.config.feePct,
      openSymbols,
      cooldownLastAtBySymbol: autoPaperSymbolCooldown,
      limit: 6,
    }
  );
  return {
    ...autoPaperStatus,
    enabled: Boolean(portfolio.config.autoTradingEnabled),
    executionMode,
    dailyLossTriggered,
    insufficientFunds: paperInsufficientFunds,
    availableUsdt: Number.isFinite(portfolio.cashBalanceUsd) ? portfolio.cashBalanceUsd : 0,
    requiredUsdt: paperRequiredUsdt,
    maxOpenPositions: portfolio.config.maxOpenPositions,
    autoStrategyMode: mode,
    minEntryScore: minScore,
    topOpportunities,
  };
}

async function runAutoPaperCycle(): Promise<void> {
  if (autoPaperCycleBusy) return;
  autoPaperCycleBusy = true;
  const now = Date.now();
  autoPaperStatus.lastCycleAt = now;
  autoPaperStatus.lastError = null;
  autoPaperStatus.scannedResults = 0;
  autoPaperStatus.strategyQualified = 0;
  autoPaperStatus.freshTickers = 0;
  autoPaperStatus.priceAligned = 0;
  autoPaperStatus.cooldownPassed = 0;
  try {
    const portfolio = platformStore.getPaperPortfolio();
    const results = scannerRunner.getResults();
    autoPaperStatus.scannedResults = results.length;
    const progress = scannerRunner.getProgress();
    const scanAt = progress.lastCompletedAt;
    autoPaperStatus.lastScanAt = scanAt;
    autoPaperStatus.scanAgeMs = scanAt ? Math.max(0, now - scanAt) : null;

    if (!portfolio.config.autoTradingEnabled) {
      autoPaperStatus.lastSkipReason = 'التداول الآلي متوقف من الإعدادات';
      return;
    }

    const isLiveBinance = portfolio.config.executionMode === 'live_binance';
    if (!isLiveBinance) {
      const configuredNotional = Number(portfolio.config.positionSizeUsd);
      const requiredNotional =
        portfolio.config.autoTradingEnabled &&
        Number.isFinite(configuredNotional) &&
        configuredNotional >= 10
          ? configuredNotional
          : (portfolio.config.startingBalanceUsd * portfolio.config.positionSizePct) / 100;
      const feeRate = Math.max(0, Number(portfolio.config.feePct) || 0) / 100;
      const requiredUsdt = Number((requiredNotional * (1 + feeRate)).toFixed(2));
      const availableUsdt = Number(portfolio.cashBalanceUsd);
      if (
        !Number.isFinite(availableUsdt) ||
        !Number.isFinite(requiredUsdt) ||
        requiredUsdt < 10 ||
        availableUsdt + 1e-9 < requiredUsdt
      ) {
        autoPaperStatus.lastSkipReason =
          `توقف التداول الافتراضي: رصيد USDT غير كافٍ (المتاح ${Number.isFinite(availableUsdt) ? availableUsdt.toFixed(2) : '0.00'} / المطلوب ${Number.isFinite(requiredUsdt) ? requiredUsdt.toFixed(2) : '—'})`;
        return;
      }
    }
    if (isLiveBinance) {
      if (!binanceSpotTrader.isConfigured()) {
        autoPaperStatus.lastSkipReason =
          'مفاتيح Binance API غير مضافة في أسرار الخادم (Secrets)';
        return;
      }
      const dailyLossLimit = portfolio.config.dailyLossLimitUsd ?? 50;
      const dailyLossUsd = getLiveDailyLossUsd(portfolio, now);
      if (dailyLossUsd >= dailyLossLimit) {
        platformStore.updatePaperConfig({ autoTradingEnabled: false });
        autoPaperStatus.lastSkipReason = `تم إيقاف التداول الحقيقي تلقائياً لبلوغ حد الخسارة اليومي ($${dailyLossUsd.toFixed(2)} / $${dailyLossLimit.toFixed(0)})`;
        scannerRunner.emitPaperUpdate();
        return;
      }
    }

    const openPositions = portfolio.positions.filter((p) =>
      isPaperPositionOpen(p.status)
    );
    if (openPositions.length >= portfolio.config.maxOpenPositions) {
      autoPaperStatus.lastSkipReason = 'تم بلوغ الحد الأقصى للصفقات المفتوحة';
      return;
    }

    if (!scanAt) {
      autoPaperStatus.lastSkipReason = progress.running
        ? 'الفحص الأول للسوق ما زال جارياً'
        : 'لم يكتمل أي فحص للسوق بعد؛ تحقق من المجدول واتصال Binance';
      return;
    }
    if (now - scanAt > 240_000) {
      autoPaperStatus.lastSkipReason = 'نتائج فحص السوق قديمة؛ انتظر الفحص المجدول التالي';
      return;
    }

    if (!results.length) {
      autoPaperStatus.lastSkipReason = progress.lastError
        ? `لم ينتج الفحص فرصاً: ${progress.lastError}`
        : 'الفحص اكتمل دون نتائج صالحة؛ افحص سيولة السوق وإعدادات الرموز';
      return;
    }

    const live = new Map(
      binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
    );
    const openSymbols = new Set(openPositions.map((p) => p.symbol));
    const mode: PaperAutoStrategyMode = VALID_AUTO_STRATEGY_MODES.includes(
      portfolio.config.autoStrategyMode as PaperAutoStrategyMode
    )
      ? (portfolio.config.autoStrategyMode as PaperAutoStrategyMode)
      : 'smart_confluence';
    const minScore =
      typeof portfolio.config.minEntryScore === 'number' &&
      Number.isFinite(portfolio.config.minEntryScore)
        ? portfolio.config.minEntryScore
        : 72;

    const feePct = Number.isFinite(portfolio.config.feePct)
      ? Math.max(0, Number(portfolio.config.feePct))
      : 0.1;
    const estimatedRoundTripCostPct = Number((feePct * 2 + 0.1).toFixed(2));
    const netTargetAfterFeesPct = Number(
      (portfolio.config.targetProfitPct - estimatedRoundTripCostPct).toFixed(2)
    );
    if (netTargetAfterFeesPct < 0.8) {
      autoPaperStatus.lastSkipReason = `هدف الربح (${portfolio.config.targetProfitPct}%) غير كافٍ بعد خصم رسوم البيع والشراء (${estimatedRoundTripCostPct}%) — ارفع الهدف إلى ${(estimatedRoundTripCostPct + 0.8).toFixed(1)}%+`;
      return;
    }

    if (mode === 'scalping_strict') {
      const strategyCandidates = results
        .filter((r) => !openSymbols.has(r.symbol))
        .map((result) => ({
          result,
          setup: selectBestPaperScalpingSetup(result),
          ticker: live.get(result.symbol),
        }))
        .filter((x) => x.setup);
      autoPaperStatus.strategyQualified = strategyCandidates.length;

      const freshCandidates = strategyCandidates.filter(
        (x) =>
          x.ticker &&
          x.ticker.lastPrice > 0 &&
          now - x.ticker.updatedAt >= 0 &&
          now - x.ticker.updatedAt <= 25_000
      );
      autoPaperStatus.freshTickers = freshCandidates.length;

      const alignedCandidates = freshCandidates.filter(
        (x) => Math.abs(x.ticker!.lastPrice - x.result.price) / x.result.price <= 0.005
      );
      autoPaperStatus.priceAligned = alignedCandidates.length;

      const candidates = alignedCandidates
        .filter((x) => (autoPaperSymbolCooldown.get(x.result.symbol) || 0) < now - 300_000)
        .sort(
          (a, b) =>
            b.setup!.combinedScore - a.setup!.combinedScore ||
            (b.result.reliabilityScore ?? 0) - (a.result.reliabilityScore ?? 0)
        );
      autoPaperStatus.cooldownPassed = candidates.length;

      const chosen = candidates[0];
      if (!chosen) {
        autoPaperStatus.lastSkipReason =
          autoPaperStatus.strategyQualified === 0
            ? 'لا توجد عملة اجتازت شروط السكالبينغ الصارمة حالياً'
            : autoPaperStatus.freshTickers === 0
              ? 'الأسعار الحية غير متاحة أو أقدم من 25 ثانية'
              : autoPaperStatus.priceAligned === 0
                ? 'تحرك السعر أكثر من حد الانحراف المسموح 0.5% منذ التحليل'
                : 'كل الفرص المؤهلة ضمن فترة التهدئة';
        return;
      }

      const entry = chosen.ticker!.lastPrice;
      const tf = chosen.setup!.timeframe;
      if (isLiveBinance) {
        const orderUsd = Math.min(
          portfolio.config.positionSizeUsd ?? 100,
          portfolio.config.maxSingleOrderUsd ?? 250
        );
        if (!Number.isFinite(orderUsd) || orderUsd < 10) {
          autoPaperStatus.lastSkipReason = 'مبلغ الصفقة أقل من الحد الأدنى 10 USDT';
          return;
        }
        const fill = await binanceSpotTrader.placeSpotMarketBuy(
          chosen.result.symbol,
          orderUsd
        );
        if (!fill.ok) {
          autoPaperStatus.lastError = fill.error || 'Live Spot Market Buy failed';
          autoPaperStatus.lastSkipReason = `فشل الشراء الحقيقي لـ ${chosen.result.symbol}: ${fill.error || 'خطأ في Binance'}`;
          return;
        }
        const execEntry = fill.avgPrice > 0 ? fill.avgPrice : entry;
        const stopLoss = execEntry * (1 - portfolio.config.stopLossPct / 100);
        const target = execEntry * (1 + portfolio.config.targetProfitPct / 100);
        const liveRes = platformStore.openLiveBinanceTrade({
          symbol: chosen.result.symbol,
          baseAsset: chosen.result.baseAsset,
          timeframe: tf,
          stageAtEntry: `LIVE:SCALPING ${tf}`,
          scoreAtEntry: chosen.setup!.combinedScore,
          entryPrice: execEntry,
          executedQty: fill.executedQty,
          notionalUsd: fill.cummulativeQuoteQty || orderUsd,
          commissionUsd: fill.commissionUsd,
          stopLoss,
          tp1: target,
          tp2: target * 1.01,
          tp3: target * 1.02,
          binanceOrderId: fill.orderId || '',
        });
        autoPaperSymbolCooldown.set(chosen.result.symbol, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = chosen.result.symbol;
        autoPaperStatus.lastSkipReason = `تم شراء ${chosen.result.symbol} ماركت حقيقي Spot (أمر #${liveRes.position.binanceOrderId})`;
        platformStore.addAuditLog({
          actorUserId: 'system-auto',
          actorUsername: 'auto-spot-engine',
          action: 'live_binance.auto_market_buy',
          targetType: 'paper_position',
          targetId: liveRes.position.id,
          summary: `Executed automated Binance Spot MARKET BUY for ${chosen.result.symbol} ($${liveRes.position.initialNotionalUsd})`,
          details: {
            symbol: chosen.result.symbol,
            timeframe: tf,
            entryPrice: execEntry,
            executedQty: fill.executedQty,
            binanceOrderId: fill.orderId,
          },
          ipHash: 'system',
        });
        scannerRunner.emitPaperUpdate();
        void scannerRunner.recordUnifiedSpotTradeOpened(liveRes.position, {
          reasonAr: chosen.result.appearanceReasonsAr?.[0] || chosen.result.gradeAr || `سكالبينغ Spot موحد (${tf})`,
          reasonEn: chosen.result.appearanceReasonsEn?.[0] || chosen.result.gradeEn || `Unified Spot Scalping (${tf})`,
        });
        return;
      }

      const stopLoss = entry * (1 - portfolio.config.stopLossPct / 100);
      const target = entry * (1 + portfolio.config.targetProfitPct / 100);
      const opened = platformStore.openPaperTrade({
        symbol: chosen.result.symbol,
        baseAsset: chosen.result.baseAsset,
        timeframe: tf,
        stageAtEntry: `AUTO:SCALPING ${tf}`,
        scoreAtEntry: chosen.setup!.combinedScore,
        entryPrice: entry,
        stopLoss,
        tp1: target,
        tp2: target * 1.01,
        tp3: target * 1.02,
      });
      if (opened.ok) {
        autoPaperSymbolCooldown.set(chosen.result.symbol, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = chosen.result.symbol;
        autoPaperStatus.lastSkipReason = `تم فتح صفقة سكالبينغ آلياً لـ ${chosen.result.symbol}`;
        scannerRunner.emitPaperUpdate();
        if (opened.position) {
          void scannerRunner.recordUnifiedSpotTradeOpened(opened.position, {
            reasonAr: chosen.result.appearanceReasonsAr?.[0] || chosen.result.gradeAr || `سكالبينغ Spot موحد (${tf})`,
            reasonEn: chosen.result.appearanceReasonsEn?.[0] || chosen.result.gradeEn || `Unified Spot Scalping (${tf})`,
          });
        }
      } else {
        autoPaperStatus.lastSkipReason = opened.reason || 'رفض محرك المحفظة فتح الصفقة الافتراضية';
      }
      return;
    }

    // Smart Multi-Strategy / Pre-Explosion / Breakout-Momentum modes
    const extracted = extractTopStrategyOpportunities(results, {
      mode,
      minScore,
      feePct,
      openSymbols,
      cooldownLastAtBySymbol: autoPaperSymbolCooldown,
      nowMs: now,
      limit: 30,
    });
    const strategyCandidates = extracted.filter(
      (opp) =>
        opp.eligibilityState !== 'filtered' && opp.eligibilityState !== 'open'
    );
    autoPaperStatus.strategyQualified = strategyCandidates.length;

    const freshCandidates = strategyCandidates.map((opp) => ({
      opp,
      ticker: live.get(opp.symbol),
    })).filter(
      (x) =>
        x.ticker &&
        x.ticker.lastPrice > 0 &&
        now - x.ticker.updatedAt >= 0 &&
        now - x.ticker.updatedAt <= 25_000
    );
    autoPaperStatus.freshTickers = freshCandidates.length;

    const alignedCandidates = freshCandidates.filter(
      (x) =>
        Math.abs(x.ticker!.lastPrice - x.opp.price) / x.opp.price <= 0.008
    );
    autoPaperStatus.priceAligned = alignedCandidates.length;

    const readyCandidates = alignedCandidates.filter(
      (x) => x.opp.eligibilityState === 'ready'
    );
    autoPaperStatus.cooldownPassed = readyCandidates.length;

    const chosen = readyCandidates[0];
    if (!chosen) {
      autoPaperStatus.lastSkipReason =
        autoPaperStatus.strategyQualified === 0
          ? `لا توجد عملة وصلت لتقييم ${minScore}+ ضمن وضع ${mode === 'pre_explosion' ? 'ما قبل الانفجار' : mode === 'breakout_momentum' ? 'الاختراق والزخم' : 'توافق الاستراتيجيات'}`
          : autoPaperStatus.freshTickers === 0
            ? 'الأسعار الحية غير متاحة أو أقدم من 25 ثانية'
            : autoPaperStatus.priceAligned === 0
              ? 'تحرك السعر أكثر من حد الانحراف المسموح 0.8% منذ التحليل'
              : 'كل الفرص المؤهلة ضمن فترة التهدئة';
      return;
    }

    const entry = chosen.ticker!.lastPrice;
    const stratTag = chosen.opp.strategyKey.toUpperCase();
    if (isLiveBinance) {
      const orderUsd = Math.min(
        portfolio.config.positionSizeUsd ?? 100,
        portfolio.config.maxSingleOrderUsd ?? 250
      );
      if (!Number.isFinite(orderUsd) || orderUsd < 10) {
        autoPaperStatus.lastSkipReason = 'مبلغ الصفقة أقل من الحد الأدنى 10 USDT';
        return;
      }
      const fill = await binanceSpotTrader.placeSpotMarketBuy(
        chosen.opp.symbol,
        orderUsd
      );
      if (!fill.ok) {
        autoPaperStatus.lastError = fill.error || 'Live Spot Market Buy failed';
        autoPaperStatus.lastSkipReason = `فشل الشراء الحقيقي لـ ${chosen.opp.symbol}: ${fill.error || 'خطأ في Binance'}`;
        return;
      }
      const execEntry = fill.avgPrice > 0 ? fill.avgPrice : entry;
      const stopLoss = execEntry * (1 - portfolio.config.stopLossPct / 100);
      const target = execEntry * (1 + portfolio.config.targetProfitPct / 100);
      const liveRes = platformStore.openLiveBinanceTrade({
        symbol: chosen.opp.symbol,
        baseAsset: chosen.opp.baseAsset,
        timeframe: chosen.opp.timeframe,
        stageAtEntry: `LIVE:${stratTag} ${chosen.opp.timeframe}`,
        scoreAtEntry: chosen.opp.compositeScore,
        entryPrice: execEntry,
        executedQty: fill.executedQty,
        notionalUsd: fill.cummulativeQuoteQty || orderUsd,
        commissionUsd: fill.commissionUsd,
        stopLoss,
        tp1: target,
        tp2: target * 1.01,
        tp3: target * 1.02,
        binanceOrderId: fill.orderId || '',
      });
      autoPaperSymbolCooldown.set(chosen.opp.symbol, now);
      autoPaperStatus.lastOpenedAt = now;
      autoPaperStatus.lastOpenedSymbol = chosen.opp.symbol;
      autoPaperStatus.lastSkipReason = `تم شراء أقوى صفقة ماركت حقيقية (${chosen.opp.strategyLabelAr}) لـ ${chosen.opp.symbol} #${liveRes.position.binanceOrderId}`;
      platformStore.addAuditLog({
        actorUserId: 'system-auto',
        actorUsername: 'auto-spot-engine',
        action: 'live_binance.auto_market_buy',
        targetType: 'paper_position',
        targetId: liveRes.position.id,
        summary: `Executed automated Binance Spot MARKET BUY for ${chosen.opp.symbol} ($${liveRes.position.initialNotionalUsd})`,
        details: {
          symbol: chosen.opp.symbol,
          timeframe: chosen.opp.timeframe,
          strategy: chosen.opp.strategyKey,
          entryPrice: execEntry,
          executedQty: fill.executedQty,
          binanceOrderId: fill.orderId,
        },
        ipHash: 'system',
      });
      scannerRunner.emitPaperUpdate();
      void scannerRunner.recordUnifiedSpotTradeOpened(liveRes.position, {
        reasonAr: chosen.opp.reasonAr,
        reasonEn: chosen.opp.reasonEn,
      });
      return;
    }

    const stopLoss = entry * (1 - portfolio.config.stopLossPct / 100);
    const target = entry * (1 + portfolio.config.targetProfitPct / 100);
    const opened = platformStore.openPaperTrade({
      symbol: chosen.opp.symbol,
      baseAsset: chosen.opp.baseAsset,
      timeframe: chosen.opp.timeframe,
      stageAtEntry: `AUTO:${stratTag} ${chosen.opp.timeframe}`,
      scoreAtEntry: chosen.opp.compositeScore,
      entryPrice: entry,
      stopLoss,
      tp1: target,
      tp2: target * 1.01,
      tp3: target * 1.02,
    });
    if (opened.ok) {
      autoPaperSymbolCooldown.set(chosen.opp.symbol, now);
      autoPaperStatus.lastOpenedAt = now;
      autoPaperStatus.lastOpenedSymbol = chosen.opp.symbol;
      autoPaperStatus.lastSkipReason = `تم فتح أقوى صفقة Spot آلياً (${chosen.opp.strategyLabelAr}) لـ ${chosen.opp.symbol}`;
      scannerRunner.emitPaperUpdate();
      if (opened.position) {
        void scannerRunner.recordUnifiedSpotTradeOpened(opened.position, {
          reasonAr: chosen.opp.reasonAr,
          reasonEn: chosen.opp.reasonEn,
        });
      }
    } else {
      autoPaperStatus.lastSkipReason = opened.reason || 'رفض محرك المحفظة فتح الصفقة الافتراضية';
    }
  } catch (error) {
    autoPaperStatus.lastError = error instanceof Error ? error.message : String(error);
    autoPaperStatus.lastSkipReason = 'حدث خطأ أثناء دورة التداول الافتراضي';
    console.error('[paper-auto] cycle failed:', error);
  } finally {
    autoPaperCycleBusy = false;
  }
}

setInterval(() => {
  void runAutoPaperCycle();
}, 5000);

// Health & Diagnostics
app.get('/api/diagnostics', (_req, res) => {
  const conn = binanceService.getConnectionInfo();
  const prog = scannerRunner.getProgress();
  const sched = scheduler.getStatus();
  const tgStats = storage.getTelegramStats();
  const logs = storage.getAlertLogs();
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const todayCount = logs.filter(
    (l) => l.timestamp >= startOfDay.getTime() && l.telegramSent
  ).length;

  const tokenMeta = storage.getTelegramTokenMeta();
  const activeRecipientsCount = resolveActiveChatTargets(
    storage.getSettings().telegram
  ).length;

  const diagnostics: ConnectionDiagnostics = {
    binanceRestConnected: conn.binanceRestConnected,
    binanceEndpoint: conn.binanceEndpoint,
    binanceWsConnected: conn.binanceWsConnected,
    wsMode: conn.wsMode,
    lastTickerUpdateAt: conn.lastTickerUpdateAt,
    dataLatencyMs: conn.dataLatencyMs,
    dataFresh: conn.dataFresh,
    staleWarning: conn.staleWarning,
    lastScanCompletedAt: prog.lastCompletedAt,
    lastScanDurationMs: prog.lastDurationMs,
    scannedPairsCount: scannerRunner.getResults().length,
    rateLimitUsedWeight: conn.rateLimitUsedWeight,
    lastApiError: prog.lastError || conn.lastApiError,
    schedulerRunning: sched.schedulerRunning,
    schedulerPaused: sched.schedulerPaused,
    nextScheduledScanAt: sched.nextScheduledScanAt,
    telegramTokenConfigured: tokenMeta.configured,
    telegramTokenSource: tokenMeta.source,
    telegramTokenMasked: tokenMeta.masked,
    telegramRecipientsCount: activeRecipientsCount,
    telegramLastSuccessAt: tgStats.lastSuccessAt,
    telegramLastError: tgStats.lastError,
    telegramTodayCount: todayCount,
    telegramPendingQueue: telegramService.getPendingQueue(),
    alertPipeline: scannerRunner.getAlertPipelineDiagnostics(),
    btcRegime: scannerRunner.getBtcRegime(),
  };

  res.json({ diagnostics, progress: prog, autoPaperTrading: buildAutoPaperStatusPayload() });
});

// Latest scan results & progress
app.get('/api/scan/results', (_req, res) => {
  res.json({
    results: scannerRunner.getResults(),
    progress: scannerRunner.getProgress(),
    watchlist: storage.getWatchlist(),
    signalHistory: storage.getSignalHistory().slice(0, 100),
    btcRegime: scannerRunner.getBtcRegime(),
  });
});

// Real-time Server-Sent Events stream for live prices, Entry/TP/SL ladder status, & scan updates
app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, payload: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  sendEvent('ticks', {
    ts: Date.now(),
    ticks: scannerRunner.getLiveTickDeltas(),
    progress: scannerRunner.getProgress(),
  });

  let pendingTickFlush = false;
  const unsubTicker = binanceService.onTickerPulse(() => {
    if (pendingTickFlush) return;
    pendingTickFlush = true;
    setTimeout(() => {
      pendingTickFlush = false;
      sendEvent('ticks', {
        ts: Date.now(),
        ticks: scannerRunner.getLiveTickDeltas(),
        progress: scannerRunner.getProgress(),
      });
    }, 350);
  });

  const unsubScan = scannerRunner.onScanComplete(() => {
    sendEvent('scan_update', {
      ts: Date.now(),
      results: scannerRunner.getResults(),
      progress: scannerRunner.getProgress(),
      alerts: storage.getAlertLogs(),
      btcRegime: scannerRunner.getBtcRegime(),
    });
  });

  const unsubOutcomes = scannerRunner.onOutcomesUpdate(() => {
    const outcomes = storage.getTrackedSignals();
    sendEvent('outcomes_update', {
      ts: Date.now(),
      outcomes,
      stats: computeTrackedOutcomeStats(outcomes),
    });
  });

  const unsubPaper = scannerRunner.onPaperUpdate(() => {
    const portfolio = platformStore.getPaperPortfolio();
    sendEvent('paper_update', {
      ts: Date.now(),
      portfolio,
      stats: computePaperPortfolioStats(portfolio),
    });
  });

  const heartbeat = setInterval(() => {
    if (res.writableEnded) return;
    res.write(': keepalive\n\n');
  }, 15_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubTicker();
    unsubScan();
    unsubOutcomes();
    unsubPaper();
  });
});

// Trigger immediate scan
app.post('/api/scan/run', async (_req, res) => {
  try {
    const results = await scannerRunner.runScan();
    res.json({
      ok: true,
      count: results.length,
      results,
      progress: scannerRunner.getProgress(),
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Scan failed',
      progress: scannerRunner.getProgress(),
    });
  }
});

app.post('/api/scan/stop', (_req, res) => {
  scannerRunner.stopCurrentScan();
  res.json({ ok: true, progress: scannerRunner.getProgress() });
});

// Scheduler controls
app.post('/api/scheduler/pause', (_req, res) => {
  scheduler.pause();
  res.json({ ok: true, ...scheduler.getStatus() });
});

app.post('/api/scheduler/resume', (_req, res) => {
  scheduler.resume();
  res.json({ ok: true, ...scheduler.getStatus() });
});

// Kline candles for detailed chart (excludes unclosed live candle for signals, can include live price bar)
app.get('/api/klines', async (req, res) => {
  const symbol = String(req.query.symbol || '').toUpperCase();
  const interval = String(req.query.interval || '1h');
  const limit = Math.min(500, Math.max(60, Number(req.query.limit) || 240));

  if (!isValidSymbol(symbol)) {
    res.status(400).json({ error: 'Invalid USDT symbol' });
    return;
  }
  if (!isValidTimeframe(interval)) {
    res.status(400).json({ error: 'Invalid timeframe interval' });
    return;
  }

  try {
    const candles = await binanceService.getClosedKlines(
      symbol,
      interval,
      limit
    );
    res.json({ symbol, interval, candles });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load klines',
    });
  }
});

// Active Binance Spot USDT Symbol Directory (for Analyst Mode & Autocomplete)
app.get('/api/symbols', async (_req, res) => {
  try {
    const symbols = await binanceService.getAllUsdtSymbolNames();
    res.json({ symbols });
  } catch (err) {
    res.status(502).json({
      symbols: [],
      error: err instanceof Error ? err.message : 'Failed to fetch Binance symbols',
    });
  }
});

// Deep Institutional Analyst Mode Inspection for ANY Binance Spot USDT pair
app.post('/api/analyst/inspect', async (req, res) => {
  const symbol = String(req.body?.symbol || '')
    .trim()
    .toUpperCase();
  const timeframeRaw = String(req.body?.timeframe || '1h').trim();

  if (!isValidSymbol(symbol)) {
    res.status(400).json({
      ok: false,
      error: 'Invalid Binance Spot USDT symbol (e.g. BTCUSDT, SOLUSDT)',
    });
    return;
  }
  if (!isValidTimeframe(timeframeRaw)) {
    res.status(400).json({ ok: false, error: 'Invalid timeframe' });
    return;
  }
  const focusTimeframe: Timeframe = timeframeRaw;

  try {
    const { ticker, book } = await binanceService.loadSingleSymbolSnapshot(symbol);
    const tfsToFetch = Array.from(
      new Set<Timeframe>(['5m', '15m', '1h', '4h', '1d', focusTimeframe])
    );

    const klineEntries = await Promise.all(
      tfsToFetch.map(async (tf) => {
        const limit = tf === '1d' ? 365 : 240;
        const candles = await binanceService.getClosedKlines(symbol, tf, limit);
        return [tf, candles] as const;
      })
    );

    const candlesByTf: Partial<Record<Timeframe, Candle[]>> = {};
    for (const [tf, c] of klineEntries) {
      if (c.length >= 25) candlesByTf[tf] = c;
    }

    const focusCandles = candlesByTf[focusTimeframe] || candlesByTf['1h'] || [];
    if (focusCandles.length < 40) {
      res.status(400).json({
        ok: false,
        error: `Not enough closed historical candles on Binance for ${symbol}`,
      });
      return;
    }

    const settings = storage.getSettings();
    const report = buildAnalystReport({
      ticker,
      book,
      focusTimeframe,
      candlesByTf,
      explosionConfig: settings.explosionConfig,
    });

    res.json({
      ok: true,
      report,
      candles: focusCandles,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : `Failed to analyze ${symbol} on Binance`,
    });
  }
});

// Settings (never exposes plaintext Bot Token — returns only masked token metadata)
app.get('/api/settings', (_req, res) => {
  const tokenMeta = storage.getTelegramTokenMeta();
  res.json({
    settings: storage.getSettings(),
    telegramTokenConfigured: tokenMeta.configured,
    telegramTokenSource: tokenMeta.source,
    telegramTokenMasked: tokenMeta.masked,
  });
});

app.put('/api/settings', (req, res) => {
  const body = req.body as Partial<ScannerSettings> | undefined;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ error: 'Invalid settings payload' });
    return;
  }

  // Validate primary Chat ID if supplied
  if (body.telegram?.chatId !== undefined) {
    const cid = String(body.telegram.chatId).trim();
    if (cid !== '' && !isValidChatId(cid)) {
      res.status(400).json({
        error: 'Invalid Telegram Chat ID (expected numeric ID such as 123456789 or -100123456789)',
      });
      return;
    }
  }

  // Validate recipient members list if supplied
  if (body.telegram?.recipients !== undefined) {
    if (!Array.isArray(body.telegram.recipients)) {
      res.status(400).json({ error: 'Invalid Telegram recipients list' });
      return;
    }
    for (const r of body.telegram.recipients) {
      const rCid = String(r?.chatId || '').trim();
      if (!rCid || !isValidChatId(rCid)) {
        res.status(400).json({
          error: `Invalid member Chat ID (${rCid || 'empty'}). Expected numeric ID such as 123456789 or -100123456789`,
        });
        return;
      }
    }
  }

  const prev = storage.getSettings();
  const updated = storage.updateSettings(body);
  const prevTargets = resolveActiveChatTargets(prev.telegram).length;
  const nextTargets = resolveActiveChatTargets(updated.telegram).length;
  const telegramRelaxedOrActivated =
    (body.telegram?.chatId !== undefined &&
      body.telegram.chatId.trim() !== prev.telegram.chatId.trim()) ||
    nextTargets > prevTargets ||
    (!prev.telegram.enabled && updated.telegram.enabled) ||
    updated.telegram.minScore < prev.telegram.minScore ||
    (prev.telegram.highReliabilityOnly && !updated.telegram.highReliabilityOnly) ||
    updated.telegram.cooldownMinutes < prev.telegram.cooldownMinutes;

  if (telegramRelaxedOrActivated) {
    storage.clearDedupMap();
    telegramService.clearLocalDedup();
  }
  scheduler.reschedule();

  if (
    telegramRelaxedOrActivated &&
    updated.telegram.enabled &&
    nextTargets > 0 &&
    telegramService.isTokenConfigured() &&
    scannerRunner.getResults().length > 0
  ) {
    scannerRunner.recheckCurrentAlerts(updated).catch(() => {});
  }

  const tokenMeta = storage.getTelegramTokenMeta();
  res.json({
    ok: true,
    settings: updated,
    telegramTokenConfigured: tokenMeta.configured,
    telegramTokenSource: tokenMeta.source,
    telegramTokenMasked: tokenMeta.masked,
  });
});

// Secure write-only Bot Token configuration & verification (never returns raw token)
app.post('/api/telegram/bot-token', async (req, res) => {
  const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!isValidTelegramBotToken(rawToken)) {
    res.status(400).json({
      ok: false,
      error: 'Invalid Telegram Bot Token format (expected e.g. 123456789:AAH...)',
    });
    return;
  }

  const verified = await telegramService.verifyBotToken(rawToken);
  if (!verified.ok) {
    res.status(400).json({
      ok: false,
      error: verified.error || 'Telegram rejected this Bot Token',
    });
    return;
  }

  storage.setCustomTelegramToken(rawToken);
  telegramService.clearCachedBotMeta();
  telegramService.clearLocalDedup();
  storage.clearDedupMap();

  const discovery = await telegramService.getBotDiscovery();
  const meta = storage.getTelegramTokenMeta();

  res.json({
    ok: true,
    tokenConfigured: meta.configured,
    tokenSource: meta.source,
    tokenMasked: meta.masked,
    botUsername: discovery.botUsername ?? verified.botUsername,
    botName: discovery.botName ?? verified.botName,
    botUrl: discovery.botUrl,
    detectedChats: discovery.detectedChats,
  });
});

app.delete('/api/telegram/bot-token', async (_req, res) => {
  storage.setCustomTelegramToken(null);
  telegramService.clearCachedBotMeta();
  const meta = storage.getTelegramTokenMeta();
  res.json({
    ok: true,
    tokenConfigured: meta.configured,
    tokenSource: meta.source,
    tokenMasked: meta.masked,
  });
});

// Reset scanner & Telegram format settings to global pro defaults (preserving connected Chat ID by default)
app.post('/api/settings/reset', (req, res) => {
  const preserveTelegramConnection =
    req.body?.preserveTelegramConnection !== false;
  const reset = storage.resetSettings({ preserveTelegramConnection });
  telegramService.clearLocalDedup();
  scheduler.reschedule();
  const tokenMeta = storage.getTelegramTokenMeta();

  res.json({
    ok: true,
    settings: reset,
    telegramTokenConfigured: tokenMeta.configured,
    telegramTokenSource: tokenMeta.source,
    telegramTokenMasked: tokenMeta.masked,
  });
});

// Watchlist
app.get('/api/watchlist', (_req, res) => {
  res.json({ watchlist: storage.getWatchlist() });
});

app.post('/api/watchlist/toggle', (req, res) => {
  const symbol = String(req.body?.symbol || '').toUpperCase();
  if (!isValidSymbol(symbol)) {
    res.status(400).json({ error: 'Invalid symbol' });
    return;
  }
  const watchlist = storage.toggleWatchlist(symbol);
  res.json({ ok: true, watchlist });
});

// Alerts log
app.get('/api/alerts', (_req, res) => {
  res.json({
    alerts: storage.getAlertLogs(),
    signalHistory: storage.getSignalHistory(),
  });
});

app.delete('/api/alerts', (_req, res) => {
  storage.clearAlertLogs();
  res.json({ ok: true });
});

// Tracked Signal Outcomes & App Target-Achievement Stats
app.get('/api/outcomes', (_req, res) => {
  const outcomes = storage.getTrackedSignals();
  res.json({
    ok: true,
    outcomes,
    stats: computeTrackedOutcomeStats(outcomes),
  });
});

app.delete('/api/outcomes', (_req, res) => {
  storage.clearTrackedSignals();
  scannerRunner.emitOutcomesUpdate();
  res.json({
    ok: true,
    outcomes: [],
    stats: computeTrackedOutcomeStats([]),
  });
});

// Binance Spot Account Read-Only Status (Keys stay strictly in server Secrets / process.env)
app.get('/api/binance-spot/status', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const status = await binanceSpotTrader.getStatus(forceRefresh);
    res.json({ ok: true, status });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to read Binance Spot status',
    });
  }
});

// Spot Portfolio (Paper simulation + Live Binance Spot MARKET orders)
app.get('/api/paper-portfolio', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, (_req, res) => {
  const portfolio = platformStore.getPaperPortfolio();
  res.json({
    ok: true,
    portfolio,
    stats: computePaperPortfolioStats(portfolio),
    autoPaperTrading: buildAutoPaperStatusPayload(),
  });
});

app.post('/api/paper-portfolio/open', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, async (req: AuthenticatedRequest, res) => {
  const symbol = String(req.body?.symbol || '')
    .trim()
    .toUpperCase();
  if (!isValidSymbol(symbol)) {
    res.status(400).json({ ok: false, error: 'Invalid USDT symbol' });
    return;
  }

  const scanMatch = scannerRunner
    .getResults()
    .find((r) => r.symbol === symbol);
  const liveTicker = binanceService
    .getLiveTickersSnapshot()
    .find((t) => t.symbol === symbol);

  const rawPrice = Number(req.body?.entryPrice);
  const entryPrice =
    Number.isFinite(rawPrice) && rawPrice > 0
      ? rawPrice
      : liveTicker?.lastPrice || scanMatch?.price || 0;

  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    res.status(400).json({
      ok: false,
      error: `Live price unavailable for ${symbol}`,
    });
    return;
  }

  const tfRaw = String(req.body?.timeframe || '1h').trim();
  const timeframe: Timeframe = isValidTimeframe(tfRaw) ? tfRaw : '1h';

  const refs = scanMatch?.referenceLevels;
  const pe = scanMatch?.preExplosion;
  const rawSl = Number(req.body?.stopLoss);
  const rawTp1 = Number(req.body?.tp1);
  const rawTp2 = Number(req.body?.tp2);
  const rawTp3 = Number(req.body?.tp3);

  const stopLoss =
    Number.isFinite(rawSl) && rawSl > 0 && rawSl < entryPrice
      ? rawSl
      : pe && pe.lifecycle.invalidationLevel > 0 && pe.lifecycle.invalidationLevel < entryPrice
        ? pe.lifecycle.invalidationLevel
        : refs && refs.stopLoss > 0 && refs.stopLoss < entryPrice
          ? refs.stopLoss
          : 0;

  const tp1 =
    Number.isFinite(rawTp1) && rawTp1 > entryPrice
      ? rawTp1
      : refs && refs.tp1 > entryPrice
        ? refs.tp1
        : 0;

  const tp2 =
    Number.isFinite(rawTp2) && rawTp2 > tp1
      ? rawTp2
      : refs && refs.tp2 > tp1
        ? refs.tp2
        : 0;

  const tp3 =
    Number.isFinite(rawTp3) && rawTp3 > tp2
      ? rawTp3
      : refs && refs.tp3 > tp2
        ? refs.tp3
        : 0;

  if (!(stopLoss > 0 && stopLoss < entryPrice && tp1 > entryPrice && tp2 > tp1 && tp3 > tp2)) {
    res.status(400).json({
      ok: false,
      error: 'This signal has no complete validated stop-loss and TP1/TP2/TP3 levels. No position was opened.',
    });
    return;
  }

  const stageAtEntry =
    typeof req.body?.stageAtEntry === 'string' && req.body.stageAtEntry.trim()
      ? req.body.stageAtEntry.trim().slice(0, 40)
      : pe?.lifecycle.stage || 'Manual Radar Entry';
  const scoreAtEntry = Number.isFinite(Number(req.body?.scoreAtEntry))
    ? Math.max(0, Math.min(100, Number(req.body.scoreAtEntry)))
    : pe?.preExplosionScore ?? scanMatch?.totalScore ?? 70;

  const curPortfolio = platformStore.getPaperPortfolio();
  if (curPortfolio.config.executionMode === 'live_binance') {
    if (!binanceSpotTrader.isConfigured()) {
      res.status(400).json({
        ok: false,
        error: 'مفاتيح Binance API غير مضافة في إعدادات أسرار الخادم (Secrets)',
      });
      return;
    }

    const openList = curPortfolio.positions.filter((p) => isPaperPositionOpen(p.status));
    if (openList.length >= curPortfolio.config.maxOpenPositions) {
      res.status(400).json({
        ok: false,
        error: `تم بلوغ الحد الأقصى للصفقات المفتوحة (${curPortfolio.config.maxOpenPositions})`,
      });
      return;
    }
    if (openList.some((p) => p.symbol === symbol)) {
      res.status(400).json({
        ok: false,
        error: `توجد صفقة Spot مفتوحة بالفعل على ${symbol}`,
      });
      return;
    }

    const dailyLossLimit = curPortfolio.config.dailyLossLimitUsd ?? 50;
    const dailyLossUsd = getLiveDailyLossUsd(curPortfolio);
    if (dailyLossUsd >= dailyLossLimit) {
      res.status(400).json({
        ok: false,
        error: `تم بلوغ حد الخسارة اليومي ($${dailyLossUsd.toFixed(2)} / $${dailyLossLimit.toFixed(0)})؛ تم تعليق التداول الحقيقي لحماية الحساب.`,
      });
      return;
    }

    const orderUsd = Math.min(
      curPortfolio.config.positionSizeUsd ?? 100,
      curPortfolio.config.maxSingleOrderUsd ?? 250
    );
    if (!Number.isFinite(orderUsd) || orderUsd < 10) {
      res.status(400).json({ ok: false, error: 'Order notional must be at least $10 USDT' });
      return;
    }

    const fill = await binanceSpotTrader.placeSpotMarketBuy(symbol, orderUsd);
    if (!fill.ok) {
      res.status(400).json({ ok: false, error: fill.error || 'Binance Spot MARKET BUY failed' });
      return;
    }

    const execEntry = fill.avgPrice > 0 ? fill.avgPrice : entryPrice;
    const slPct = Math.max(0.002, Math.min(0.25, (entryPrice - stopLoss) / entryPrice));
    const tp1Pct = Math.max(0.003, (tp1 - entryPrice) / entryPrice);
    const tp2Pct = Math.max(tp1Pct + 0.003, (tp2 - entryPrice) / entryPrice);
    const tp3Pct = Math.max(tp2Pct + 0.003, (tp3 - entryPrice) / entryPrice);

    const liveRes = platformStore.openLiveBinanceTrade({
      symbol,
      baseAsset: symbol.replace(/USDT$/, ''),
      timeframe,
      stageAtEntry: `LIVE:${stageAtEntry}`.slice(0, 48),
      scoreAtEntry,
      entryPrice: execEntry,
      executedQty: fill.executedQty,
      notionalUsd: fill.cummulativeQuoteQty || orderUsd,
      commissionUsd: fill.commissionUsd,
      stopLoss: execEntry * (1 - slPct),
      tp1: execEntry * (1 + tp1Pct),
      tp2: execEntry * (1 + tp2Pct),
      tp3: execEntry * (1 + tp3Pct),
      binanceOrderId: fill.orderId || '',
    });

    platformStore.addAuditLog({
      actorUserId: req.authUser!.id,
      actorUsername: req.authUser!.username,
      action: 'live_binance.market_buy',
      targetType: 'paper_position',
      targetId: liveRes.position.id,
      summary: `Executed real Binance Spot MARKET BUY for ${symbol} ($${liveRes.position.initialNotionalUsd})`,
      details: {
        symbol,
        timeframe,
        entryPrice: execEntry,
        executedQty: fill.executedQty,
        binanceOrderId: fill.orderId,
      },
      ipHash: req.actorIpHash || 'unknown',
    });

    scannerRunner.emitPaperUpdate();
    void scannerRunner.recordUnifiedSpotTradeOpened(liveRes.position, {
      reasonAr: scanMatch?.appearanceReasonsAr?.[0] || scanMatch?.gradeAr,
      reasonEn: scanMatch?.appearanceReasonsEn?.[0] || scanMatch?.gradeEn,
    });
    res.json({
      ok: true,
      position: liveRes.position,
      portfolio: liveRes.portfolio,
      stats: computePaperPortfolioStats(liveRes.portfolio),
    });
    return;
  }

  const result = platformStore.openPaperTrade({
    symbol,
    baseAsset: symbol.replace(/USDT$/, ''),
    timeframe,
    stageAtEntry,
    scoreAtEntry,
    entryPrice,
    stopLoss,
    tp1,
    tp2,
    tp3,
  });

  if (!result.ok) {
    res.status(400).json({ ok: false, error: result.reason });
    return;
  }

  platformStore.addAuditLog({
    actorUserId: req.authUser!.id,
    actorUsername: req.authUser!.username,
    action: 'paper_trade.open',
    targetType: 'paper_position',
    targetId: result.position?.id || symbol,
    summary: `Opened virtual position for ${symbol}`,
    details: { symbol, timeframe, entryPrice, stopLoss, tp1, tp2, tp3 },
    ipHash: req.actorIpHash || 'unknown',
  });

  scannerRunner.emitPaperUpdate();
  if (result.position) {
    void scannerRunner.recordUnifiedSpotTradeOpened(result.position, {
      reasonAr: scanMatch?.appearanceReasonsAr?.[0] || scanMatch?.gradeAr,
      reasonEn: scanMatch?.appearanceReasonsEn?.[0] || scanMatch?.gradeEn,
    });
  }
  res.json({
    ok: true,
    position: result.position,
    portfolio: result.portfolio,
    stats: computePaperPortfolioStats(result.portfolio),
  });
});

app.post('/api/paper-portfolio/close', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, async (req: AuthenticatedRequest, res) => {
  const id = String(req.body?.id || '').trim();
  if (!id || id.length > 80) {
    res.status(400).json({ ok: false, error: 'Invalid position id' });
    return;
  }

  const cur = platformStore.getPaperPortfolio();
  const pos = cur.positions.find((p) => p.id === id);
  if (!pos) {
    res.status(404).json({ ok: false, error: 'Position not found' });
    return;
  }
  if (!isPaperPositionOpen(pos.status)) {
    res.status(400).json({ ok: false, error: 'Position is already closed' });
    return;
  }

  const liveTicker = binanceService
    .getLiveTickersSnapshot()
    .find((t) => t.symbol === pos.symbol);
  const scanMatch = scannerRunner
    .getResults()
    .find((r) => r.symbol === pos.symbol);
  const bodyExit = Number(req.body?.exitPrice);
  const exitPrice =
    Number.isFinite(bodyExit) && bodyExit > 0
      ? bodyExit
      : liveTicker?.lastPrice || scanMatch?.price || pos.currentPrice;

  if (pos.executionMode === 'live_binance') {
    const sellFill = await binanceSpotTrader.placeSpotMarketSell(
      pos.symbol,
      pos.baseAsset,
      pos.remainingQty
    );
    if (!sellFill.ok) {
      res.status(400).json({
        ok: false,
        error: sellFill.error || 'Binance Spot MARKET SELL failed',
      });
      return;
    }
    const closed = platformStore.closeLiveBinanceTrade({
      positionId: id,
      exitPrice: sellFill.avgPrice > 0 ? sellFill.avgPrice : exitPrice,
      proceedsUsd: sellFill.cummulativeQuoteQty,
      sellCommissionUsd: sellFill.commissionUsd,
      binanceSellOrderId: sellFill.orderId || '',
      status: 'closed_manual',
    });

    platformStore.addAuditLog({
      actorUserId: req.authUser!.id,
      actorUsername: req.authUser!.username,
      action: 'live_binance.market_sell',
      targetType: 'paper_position',
      targetId: id,
      summary: `Executed real Binance Spot MARKET SELL for ${pos.symbol}`,
      details: {
        symbol: pos.symbol,
        exitPrice: sellFill.avgPrice,
        proceedsUsd: sellFill.cummulativeQuoteQty,
        binanceSellOrderId: sellFill.orderId,
      },
      ipHash: req.actorIpHash || 'unknown',
    });

    const closedPos = closed.portfolio.positions.find((p) => p.id === id);
    scannerRunner.emitPaperUpdate();
    if (closedPos) {
      void scannerRunner.recordUnifiedSpotTradeClosed(closedPos);
    }
    res.json({
      ok: true,
      portfolio: closed.portfolio,
      stats: computePaperPortfolioStats(closed.portfolio),
    });
    return;
  }

  const result = platformStore.closePaperTrade(id, exitPrice);
  if (!result.ok) {
    res.status(400).json({ ok: false, error: 'Position is already closed' });
    return;
  }

  platformStore.addAuditLog({
    actorUserId: req.authUser!.id,
    actorUsername: req.authUser!.username,
    action: 'paper_trade.close',
    targetType: 'paper_position',
    targetId: id,
    summary: `Closed virtual position for ${pos.symbol}`,
    details: { symbol: pos.symbol, exitPrice },
    ipHash: req.actorIpHash || 'unknown',
  });

  const closedPaperPos = result.portfolio.positions.find((p) => p.id === id);
  scannerRunner.emitPaperUpdate();
  if (closedPaperPos) {
    void scannerRunner.recordUnifiedSpotTradeClosed(closedPaperPos);
  }
  res.json({
    ok: true,
    portfolio: result.portfolio,
    stats: computePaperPortfolioStats(result.portfolio),
  });
});

app.post('/api/paper-portfolio/config', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, (req: AuthenticatedRequest, res) => {
  const body = req.body || {};
  const patch: Partial<PaperPortfolioConfig> = {};

  if (body.executionMode !== undefined) {
    if (
      typeof body.executionMode !== 'string' ||
      !VALID_EXECUTION_MODES.includes(body.executionMode as PaperExecutionMode)
    ) {
      res.status(400).json({ ok: false, error: 'executionMode must be paper or live_binance' });
      return;
    }
    if (body.executionMode === 'live_binance' && !binanceSpotTrader.isConfigured()) {
      res.status(400).json({
        ok: false,
        error: 'أضف BINANCE_API_KEY و BINANCE_API_SECRET في إعدادات الخادم (Secrets) قبل تفعيل التداول الحقيقي.',
      });
      return;
    }
    patch.executionMode = body.executionMode as PaperExecutionMode;
  }
  if (body.maxSingleOrderUsd !== undefined) {
    const val = Number(body.maxSingleOrderUsd);
    if (!Number.isFinite(val) || val < 10 || val > 5000) {
      res.status(400).json({ ok: false, error: 'maxSingleOrderUsd must be 10..5,000' });
      return;
    }
    patch.maxSingleOrderUsd = val;
  }
  if (body.dailyLossLimitUsd !== undefined) {
    const val = Number(body.dailyLossLimitUsd);
    if (!Number.isFinite(val) || val < 5 || val > 5000) {
      res.status(400).json({ ok: false, error: 'dailyLossLimitUsd must be 5..5,000' });
      return;
    }
    patch.dailyLossLimitUsd = val;
  }

  if (body.startingBalanceUsd !== undefined) {
    const val = Number(body.startingBalanceUsd);
    if (!Number.isFinite(val) || val < 100 || val > 1_000_000) {
      res.status(400).json({ ok: false, error: 'startingBalanceUsd must be 100..1,000,000' });
      return;
    }
    patch.startingBalanceUsd = val;
  }
  if (body.positionSizePct !== undefined) {
    const val = Number(body.positionSizePct);
    if (!Number.isFinite(val) || val < 1 || val > 100) {
      res.status(400).json({ ok: false, error: 'positionSizePct must be 1..100' });
      return;
    }
    patch.positionSizePct = val;
  }
  if (body.maxOpenPositions !== undefined) {
    const val = Math.round(Number(body.maxOpenPositions));
    if (!Number.isFinite(val) || val < 1 || val > 20) {
      res.status(400).json({ ok: false, error: 'maxOpenPositions must be 1..20' });
      return;
    }
    patch.maxOpenPositions = val;
  }
  if (body.feePct !== undefined) {
    const val = Number(body.feePct);
    if (!Number.isFinite(val) || val < 0 || val > 1) {
      res.status(400).json({ ok: false, error: 'feePct must be 0..1' });
      return;
    }
    patch.feePct = val;
  }
  if (typeof body.autoEnterPreBreakout === 'boolean') {
    patch.autoEnterPreBreakout = body.autoEnterPreBreakout;
  }

  if (body.positionSizeUsd !== undefined) {
    const val = Number(body.positionSizeUsd);
    if (!Number.isFinite(val) || val < 10 || val > 100000) {
      res.status(400).json({ ok: false, error: 'positionSizeUsd must be 10..100,000' });
      return;
    }
    patch.positionSizeUsd = val;
  }
  if (body.targetProfitPct !== undefined) {
    const val = Number(body.targetProfitPct);
    if (!Number.isFinite(val) || val < 0.1 || val > 20) {
      res.status(400).json({ ok: false, error: 'targetProfitPct must be 0.1..20' });
      return;
    }
    patch.targetProfitPct = val;
  }
  if (body.stopLossPct !== undefined) {
    const val = Number(body.stopLossPct);
    if (!Number.isFinite(val) || val < 0.1 || val > 15) {
      res.status(400).json({ ok: false, error: 'stopLossPct must be 0.1..15' });
      return;
    }
    patch.stopLossPct = val;
  }
  if (typeof body.autoTradingEnabled === 'boolean') {
    patch.autoTradingEnabled = body.autoTradingEnabled;
  }
  if (
    typeof body.autoStrategyMode === 'string' &&
    VALID_AUTO_STRATEGY_MODES.includes(body.autoStrategyMode as PaperAutoStrategyMode)
  ) {
    patch.autoStrategyMode = body.autoStrategyMode as PaperAutoStrategyMode;
  }
  if (body.minEntryScore !== undefined) {
    const val = Math.round(Number(body.minEntryScore));
    if (!Number.isFinite(val) || val < 60 || val > 95) {
      res.status(400).json({ ok: false, error: 'minEntryScore must be 60..95' });
      return;
    }
    patch.minEntryScore = val;
  }

  const portfolio = platformStore.updatePaperConfig(patch);
  platformStore.addAuditLog({
    actorUserId: req.authUser!.id,
    actorUsername: req.authUser!.username,
    action: 'paper_trade.config_update',
    targetType: 'paper_portfolio',
    targetId: 'global',
    summary: 'Updated Spot Portfolio configuration',
    details: patch,
    ipHash: req.actorIpHash || 'unknown',
  });

  if (patch.autoTradingEnabled === true || patch.autoStrategyMode || patch.minEntryScore !== undefined) {
    void runAutoPaperCycle();
  }
  scannerRunner.emitPaperUpdate();
  res.json({
    ok: true,
    portfolio,
    stats: computePaperPortfolioStats(portfolio),
    autoPaperTrading: buildAutoPaperStatusPayload(),
  });
});

app.post('/api/paper-portfolio/reset', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, (req: AuthenticatedRequest, res) => {
  const starting = Number(req.body?.startingBalanceUsd);
  const override =
    Number.isFinite(starting) && starting >= 100 && starting <= 1_000_000
      ? { startingBalanceUsd: starting }
      : undefined;
  const portfolio = platformStore.resetPaperPortfolio(override);
  platformStore.addAuditLog({
    actorUserId: req.authUser!.id,
    actorUsername: req.authUser!.username,
    action: 'paper_trade.reset',
    targetType: 'paper_portfolio',
    targetId: 'global',
    summary: 'Reset virtual Paper Trading portfolio',
    details: { startingBalanceUsd: portfolio.config.startingBalanceUsd },
    ipHash: req.actorIpHash || 'unknown',
  });

  scannerRunner.emitPaperUpdate();
  res.json({
    ok: true,
    portfolio,
    stats: computePaperPortfolioStats(portfolio),
  });
});

// Standalone Whale Walls & Cumulative Volume Delta (CVD) Market Overview
app.get('/api/whales/overview', (_req, res) => {
  const results = scannerRunner.getResults();
  const resultMap = new Map(results.map((r) => [r.symbol, r]));
  const books = binanceService.getCachedBookTickers();
  const cachedEntries = scannerRunner.getCachedCandleEntries();

  const items: WhaleOverviewItem[] = [];
  for (const entry of cachedEntries) {
    const r = resultMap.get(entry.symbol);
    if (!r) continue;
    const candles = entry.scalp.length >= 10 ? entry.scalp : entry.primary;
    const cvd = computeCvdMetrics(candles);
    const book = books?.get(entry.symbol);

    items.push({
      symbol: r.symbol,
      baseAsset: r.baseAsset,
      price: r.price,
      priceChangePercent: r.priceChangePercent,
      quoteVolume: r.quoteVolume,
      cvd20Usd: cvd.cvd20Usd,
      cvd50Usd: cvd.cvd50Usd,
      recentDeltaUsd: cvd.recentDeltaUsd,
      takerBuyPct: cvd.takerBuyPct,
      orderbookBuyPct: book
        ? Number(book.orderbookBuyPct.toFixed(1))
        : r.ignition.orderbookBuyPct,
      spreadPct: book
        ? Number(book.spreadPct.toFixed(3))
        : r.ignition.spreadPct,
      pressureScore: cvd.pressureScore,
      bias: cvd.bias,
      biasLabelAr: cvd.biasLabelAr,
      biasLabelEn: cvd.biasLabelEn,
    });
  }

  items.sort((a, b) => Math.abs(b.cvd20Usd) - Math.abs(a.cvd20Usd));

  res.json({
    ok: true,
    items,
  });
});

// Live L2 Order-Book Whale Liquidity Walls + Multi-Candle CVD Inspection
app.get('/api/whales/inspect', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT')
    .trim()
    .toUpperCase();
  const tfRaw = String(req.query.timeframe || '15m').trim();

  if (!isValidSymbol(symbol)) {
    res.status(400).json({ ok: false, error: 'Invalid USDT symbol' });
    return;
  }
  if (!isValidTimeframe(tfRaw)) {
    res.status(400).json({ ok: false, error: 'Invalid timeframe' });
    return;
  }
  const timeframe: Timeframe = tfRaw;

  try {
    const [{ ticker }, candles, depth] = await Promise.all([
      binanceService.loadSingleSymbolSnapshot(symbol),
      binanceService.getClosedKlines(symbol, timeframe, 80),
      binanceService.getOrderBookDepth(symbol, 100),
    ]);

    const cvd = computeCvdMetrics(candles);
    const orderBook = analyzeOrderBookDepth(
      symbol,
      ticker.lastPrice,
      depth.bids,
      depth.asks
    );

    const report: WhaleInspectionReport = {
      symbol,
      timeframe,
      analyzedAt: Date.now(),
      spotPrice: ticker.lastPrice,
      priceChangePercent: ticker.priceChangePercent,
      quoteVolume: ticker.quoteVolume,
      cvd,
      orderBook,
    };

    res.json({ ok: true, report });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : `Failed to inspect order book & CVD for ${symbol}`,
    });
  }
});

// Telegram Bot Discovery (returns public @username & recent authorized chats, never exposes token)
app.get('/api/telegram/bot-info', async (_req, res) => {
  const discovery = await telegramService.getBotDiscovery();
  res.json(discovery);
});

// Telegram Signal Card PNG Preview (live scanned symbol or sample fallback + live format overrides)
function buildSampleTelegramPayload(symbolQuery?: string): TelegramAlertPayload {
  const sym = symbolQuery || 'SOLUSDT';
  return {
    symbol: sym,
    strategy: 'scalpingExplosion',
    alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
    alertTypeAr: 'بداية انفجار وتوافق شامل',
    score: 91,
    price: 185.4,
    priceChangePercent: 6.42,
    closedCandlePrice: 185.15,
    entryPrice: 184.95,
    stopLoss: 181.6,
    tp1: 188.8,
    tp2: 192.4,
    tp3: 197.2,
    riskRewardRatio: 2.28,
    rsi: 61.2,
    bbWidthPercentile: 14,
    volumeRatio: 2.38,
    takerBuyPct: 64.5,
    tradesSurgeRatio: 2.8,
    spreadPct: 0.036,
    alignedStrategiesCount: 6,
    totalStrategies: 8,
    reliabilityScore: 87,
    reliabilityLabel: 'الأكثر نجاحاً واعتمادية',
    entryProximity: 'ضمن الدخول (+0.24%)',
    timeframe: '5m',
    status: 'Ignition Entry Ready',
    statusAr: 'جاهز ضمن نطاق الدخول',
    indicatorsSummary: 'RSI 61.2 | BB P14 | Vol 2.38x',
    reason: 'BB squeeze release + 2.4x volume surge + 6/8 strategy confluence',
    reasonAr: 'انفراج ضغط بولينجر + قفزة سيولة 2.4x + توافق 6 من 8 استراتيجيات',
    riskFactors: 'Technical monitoring only — not financial advice',
    riskFactorsAr: 'إشارة مراقبة فنية فقط — ليست توصية تداول',
    binanceUrl: `https://www.binance.com/en/trade/${sym.replace('USDT', '')}_USDT?type=spot`,
  };
}

app.get('/api/telegram/preview-card', (req, res) => {
  const symbolQuery =
    typeof req.query.symbol === 'string' && isValidSymbol(req.query.symbol)
      ? req.query.symbol.trim().toUpperCase()
      : undefined;

  const livePayload = scannerRunner.buildPreviewPayload(symbolQuery);
  const payload: TelegramAlertPayload =
    livePayload || buildSampleTelegramPayload(symbolQuery);

  const savedFmt: TelegramMessageFormatSettings = {
    ...DEFAULT_TELEGRAM_FORMAT,
    ...(storage.getSettings().telegram.format || {}),
  };

  const validThemes: TelegramCardTheme[] = [
    'obsidian_gold',
    'emerald_pro',
    'terminal_slate',
  ];
  const validLangs: TelegramMessageLanguage[] = ['ar', 'en', 'bilingual'];
  const validTpModes: TelegramTpDisplayMode[] = ['all_3', 'tp1_tp2', 'tp1_only'];

  const themeQ = typeof req.query.theme === 'string' ? req.query.theme : '';
  const langQ = typeof req.query.lang === 'string' ? req.query.lang : '';
  const tpModeQ = typeof req.query.tpMode === 'string' ? req.query.tpMode : '';

  const formatOverride: TelegramMessageFormatSettings = {
    ...savedFmt,
    cardTheme: validThemes.includes(themeQ as TelegramCardTheme)
      ? (themeQ as TelegramCardTheme)
      : savedFmt.cardTheme,
    messageLanguage: validLangs.includes(langQ as TelegramMessageLanguage)
      ? (langQ as TelegramMessageLanguage)
      : savedFmt.messageLanguage,
    tpDisplayMode: validTpModes.includes(tpModeQ as TelegramTpDisplayMode)
      ? (tpModeQ as TelegramTpDisplayMode)
      : savedFmt.tpDisplayMode,
    includeEntryExitMatrix:
      req.query.showLevels !== undefined
        ? req.query.showLevels !== 'false'
        : savedFmt.includeEntryExitMatrix,
    includeWatchZone:
      req.query.showWatchZone !== undefined
        ? req.query.showWatchZone !== 'false'
        : savedFmt.includeWatchZone,
    includeRiskRewardRatio:
      req.query.showRR !== undefined
        ? req.query.showRR !== 'false'
        : savedFmt.includeRiskRewardRatio,
    includeIndicators:
      req.query.showIndicators !== undefined
        ? req.query.showIndicators !== 'false'
        : savedFmt.includeIndicators,
    includeStrategyConfluence:
      req.query.showConfluence !== undefined
        ? req.query.showConfluence !== 'false'
        : savedFmt.includeStrategyConfluence,
    customHeaderTag:
      req.query.headerTag !== undefined
        ? String(req.query.headerTag).slice(0, 48)
        : savedFmt.customHeaderTag,
    customFooterNote:
      req.query.footerNote !== undefined
        ? String(req.query.footerNote).slice(0, 120)
        : savedFmt.customFooterNote,
  };

  try {
    const png = renderTelegramSignalCardPng(payload, formatOverride);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(png);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to render preview card',
    });
  }
});

// Live HTML message text preview reflecting Telegram Message Format Designer
app.post('/api/telegram/preview-text', (req, res) => {
  const symbolQuery =
    typeof req.body?.symbol === 'string' && isValidSymbol(req.body.symbol)
      ? req.body.symbol.trim().toUpperCase()
      : undefined;

  const livePayload = scannerRunner.buildPreviewPayload(symbolQuery);
  const payload: TelegramAlertPayload =
    livePayload || buildSampleTelegramPayload(symbolQuery);

  const savedFmt: TelegramMessageFormatSettings = {
    ...DEFAULT_TELEGRAM_FORMAT,
    ...(storage.getSettings().telegram.format || {}),
  };
  const bodyFmt = (req.body?.format || {}) as Partial<TelegramMessageFormatSettings>;
  const mergedFmt: TelegramMessageFormatSettings = {
    ...savedFmt,
    ...bodyFmt,
  };

  const captionHtml = formatTelegramCaptionHtml(payload, mergedFmt);
  const fullHtml = formatTelegramAlertText(payload, mergedFmt);

  res.json({
    ok: true,
    symbol: payload.symbol,
    captionHtml,
    fullHtml,
    charCount:
      mergedFmt.deliveryMode === 'text_only' ? fullHtml.length : captionHtml.length,
  });
});

// Direct Dispatch of any Symbol's Signal Card from Analyst Mode or Scanner
app.post('/api/telegram/send-symbol', async (req, res) => {
  const symbol = String(req.body?.symbol || '')
    .trim()
    .toUpperCase();
  const timeframeRaw = String(req.body?.timeframe || '1h').trim();
  const chatId =
    typeof req.body?.chatId === 'string' && req.body.chatId.trim()
      ? req.body.chatId.trim()
      : undefined;

  if (!isValidSymbol(symbol)) {
    res.status(400).json({ ok: false, error: 'Invalid USDT symbol' });
    return;
  }
  if (chatId && !isValidChatId(chatId)) {
    res.status(400).json({ ok: false, error: 'Invalid Telegram Chat ID format' });
    return;
  }
  const focusTf: Timeframe = isValidTimeframe(timeframeRaw) ? timeframeRaw : '1h';

  try {
    let payload = scannerRunner.buildPreviewPayload(symbol);
    if (!payload) {
      const { ticker, book } = await binanceService.loadSingleSymbolSnapshot(symbol);
      const tfs = Array.from(new Set<Timeframe>(['5m', '15m', '1h', '4h', '1d', focusTf]));
      const klineEntries = await Promise.all(
        tfs.map(async (tf) => {
          const candles = await binanceService.getClosedKlines(
            symbol,
            tf,
            tf === '1d' ? 365 : 230
          );
          return [tf, candles] as const;
        })
      );
      const candlesByTf: Partial<Record<Timeframe, Candle[]>> = {};
      for (const [tf, c] of klineEntries) {
        if (c.length >= 25) candlesByTf[tf] = c;
      }
      const settings = storage.getSettings();
      const report = buildAnalystReport({
        ticker,
        book,
        focusTimeframe: focusTf,
        candlesByTf,
        explosionConfig: settings.explosionConfig,
      });
      const plan = report.entryPlans[0];
      payload = {
        symbol: report.symbol,
        strategy: 'scalpingExplosion',
        alertType: `ANALYST MODE · ${report.bias.toUpperCase()}`,
        alertTypeAr: `تحليل فني متقدم · ${report.verdictTitleAr}`,
        score: report.totalScore,
        price: report.price,
        priceChangePercent: report.priceChangePercent,
        closedCandlePrice: report.referenceLevels.closedCandlePrice,
        entryPrice: plan?.optimalEntry ?? report.referenceLevels.entryPrice,
        stopLoss: plan?.stopLoss ?? report.referenceLevels.stopLoss,
        tp1: plan?.tp1 ?? report.referenceLevels.tp1,
        tp2: plan?.tp2 ?? report.referenceLevels.tp2,
        tp3: plan?.tp3 ?? report.referenceLevels.tp3,
        riskRewardRatio: plan?.riskRewardRatio ?? report.referenceLevels.riskRewardRatio,
        rsi: report.focusIndicators.rsi,
        bbWidthPercentile: report.focusIndicators.bollinger.widthPercentile,
        volumeRatio: report.focusIndicators.volumeRatio20,
        takerBuyPct: report.ignition.takerBuyPct,
        tradesSurgeRatio: report.ignition.tradesSurgeRatio,
        spreadPct: report.ignition.spreadPct,
        alignedStrategiesCount: report.ignition.alignedStrategiesCount,
        totalStrategies: report.ignition.totalStrategies,
        reliabilityScore: report.reliabilityScore,
        reliabilityLabel: report.reliabilityLabelEn,
        entryProximity: report.ignition.entryProximityAr,
        strategyVotes: report.ignition.strategyVotes,
        candles: candlesByTf[focusTf]?.slice(-45),
        timeframe: focusTf,
        status: `${report.verdictTitleEn}`,
        statusAr: `${report.verdictTitleAr}`,
        indicatorsSummary: `RSI ${report.focusIndicators.rsi.toFixed(1)} | ADX ${report.structure.adx} | Vol ${report.focusIndicators.volumeRatio20.toFixed(2)}x`,
        reason: report.strengthsEn.slice(0, 3).join(' + ') || report.verdictSummaryEn,
        reasonAr: report.strengthsAr.slice(0, 3).join(' + ') || report.verdictSummaryAr,
        riskFactors: report.risksEn.slice(0, 2).join('; ') || report.riskLevelEn,
        riskFactorsAr: report.risksAr.slice(0, 2).join('؛ ') || report.riskLevelAr,
        binanceUrl: report.binanceUrl,
      };
    }

    const result = await telegramService.sendCustomSignal(payload, chatId);
    if (
      result.ok &&
      payload.entryPrice &&
      payload.stopLoss &&
      payload.tp1 &&
      payload.tp2 &&
      payload.tp3
    ) {
      storage.registerTrackedSignal({
        symbol: payload.symbol,
        baseAsset: payload.symbol.replace(/USDT$/, ''),
        strategy: payload.strategy,
        timeframe: payload.timeframe,
        source: 'telegram',
        score: payload.score,
        reliabilityScore: payload.reliabilityScore ?? payload.score,
        alertType: payload.alertType,
        alertTypeAr: payload.alertTypeAr || payload.alertType,
        entryPrice: payload.entryPrice,
        stopLoss: payload.stopLoss,
        tp1: payload.tp1,
        tp2: payload.tp2,
        tp3: payload.tp3,
        riskRewardRatio: payload.riskRewardRatio ?? 1.8,
        currentPrice: payload.price,
        telegramMessageId: result.messageId,
        telegramMessageIdsByChat: result.messageIdsByChat,
      });
      scannerRunner.emitOutcomesUpdate();
    }
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to prepare symbol alert',
    });
  }
});

// Real Telegram Test endpoint (delivers real PNG Signal Card)
app.post('/api/telegram/test', async (req, res) => {
  const chatId =
    typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : undefined;
  const symbol =
    typeof req.body?.symbol === 'string' && isValidSymbol(req.body.symbol)
      ? req.body.symbol.trim().toUpperCase()
      : undefined;

  if (chatId && !isValidChatId(chatId)) {
    res.status(400).json({
      ok: false,
      error: 'Invalid Telegram Chat ID format',
    });
    return;
  }
  const preview = scannerRunner.buildPreviewPayload(symbol);
  const result = await telegramService.sendTestMessage(chatId, preview);
  res.status(result.ok ? 200 : 400).json(result);
});

// Evaluate & Dispatch all currently qualifying scan signals to Telegram immediately
app.post('/api/telegram/dispatch-now', async (req, res) => {
  const settings = storage.getSettings();
  const activeTargets = resolveActiveChatTargets(settings.telegram);

  if (!telegramService.isTokenConfigured()) {
    res.status(400).json({
      ok: false,
      error: 'Telegram Bot Token is not configured — add your Bot Token first',
    });
    return;
  }
  if (!settings.telegram.enabled) {
    res.status(400).json({
      ok: false,
      error: 'Telegram alerts are currently paused — enable Telegram Alerts first',
    });
    return;
  }
  if (activeTargets.length === 0) {
    res.status(400).json({
      ok: false,
      error: 'Valid Telegram Chat ID or enabled Bot Member is required before dispatching alerts',
    });
    return;
  }

  try {
    if (req.body?.clearDedup === true) {
      storage.clearDedupMap();
      telegramService.clearLocalDedup();
    }
    const forceScan = req.body?.rescan === true || scannerRunner.getResults().length === 0;
    if (forceScan) {
      await scannerRunner.runScan();
      res.json({
        ok: true,
        rescanned: true,
        scannedPairs: scannerRunner.getResults().length,
        results: scannerRunner.getResults().length,
      });
      return;
    }
    const summary = await scannerRunner.recheckCurrentAlerts(settings);
    res.json({
      ok: true,
      rescanned: false,
      scannedPairs: scannerRunner.getResults().length,
      ...summary,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to dispatch Telegram alerts',
    });
  }
});

// Empirical Probability Calibration endpoint (live outcomes & optional historical check)
app.get('/api/calibration', (_req, res) => {
  const outcomes = storage.getTrackedSignals();
  const report = buildCalibrationFromTrackedOutcomes(outcomes);
  res.json({ ok: true, calibration: report });
});

// Historical Backtest endpoint (uses real closed Binance Klines)
app.post('/api/backtest', async (req, res) => {
  const body = req.body as Partial<BacktestConfig> | undefined;
  const symbol = String(body?.symbol || 'BTCUSDT').toUpperCase();
  const timeframe = String(body?.timeframe || '1h');
  const strategy = body?.strategy || 'earlyDetection';
  const lookbackBars = Math.min(1000, Math.max(120, Number(body?.lookbackBars) || 500));
  const holdingBars = Math.min(48, Math.max(1, Number(body?.holdingBars) || 8));
  const feePct = Math.min(1, Math.max(0, Number(body?.feePct) ?? 0.1));
  const slippagePct = Math.min(1, Math.max(0, Number(body?.slippagePct) ?? 0.05));
  const minScore = Math.min(100, Math.max(20, Number(body?.minScore) || 65));
  const stopLossPct =
    body?.stopLossPct && Number(body.stopLossPct) > 0
      ? Math.min(25, Number(body.stopLossPct))
      : undefined;
  const takeProfitPct =
    body?.takeProfitPct && Number(body.takeProfitPct) > 0
      ? Math.min(50, Number(body.takeProfitPct))
      : undefined;
  const useAtrStops = Boolean(body?.useAtrStops);
  const slAtrMult = body?.slAtrMult ? Number(body.slAtrMult) : undefined;
  const tpAtrMult = body?.tpAtrMult ? Number(body.tpAtrMult) : undefined;

  if (!isValidSymbol(symbol) || !isValidTimeframe(timeframe)) {
    res.status(400).json({ error: 'Invalid symbol or timeframe' });
    return;
  }

  try {
    const candles = await binanceService.getClosedKlines(
      symbol,
      timeframe,
      lookbackBars
    );
    if (candles.length < 90) {
      res.status(400).json({
        error: 'Not enough closed historical candles returned for backtest',
      });
      return;
    }

    const settings = storage.getSettings();
    const summary = runBacktest(
      candles,
      {
        symbol,
        strategy,
        timeframe,
        lookbackBars: candles.length,
        holdingBars,
        feePct,
        slippagePct,
        minScore,
        stopLossPct,
        takeProfitPct,
        useAtrStops,
        slAtrMult,
        tpAtrMult,
      },
      settings.explosionConfig
    );

    res.json({ ok: true, summary, candles });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Backtest failed fetching Binance data',
    });
  }
});

// Fallback JSON 404 for unmatched /api routes so they never hit Vite/HTML SPA fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'API route not found' });
});

// Vite dev middleware or static production assets
async function bootstrap() {
  await platformStore.initialize();
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd && fs.existsSync(path.resolve(process.cwd(), 'vite.config.ts'))) {
    // Unregister any stale dev/workbox service worker so Vite HTML preamble stays fresh.
    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(
        `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>{e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.map((k)=>caches.delete(k)));await self.registration.unregister();const clients=await self.clients.matchAll({type:'window'});for(const c of clients){c.navigate(c.url);}})());});`
      );
    });
    app.get('/registerSW.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(
        `if('serviceWorker'in navigator){navigator.serviceWorker.getRegistrations().then((rs)=>Promise.all(rs.map((r)=>r.unregister()))).catch(()=>{});}`
      );
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr:
          process.env.DISABLE_HMR === 'true'
            ? false
            : { server: httpServer },
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  binanceService.onTickerPulse(() => {
    scannerRunner.evaluateTrackedSignalOutcomes(false).catch(() => {
      // Non-blocking background TP/SL milestone watcher
    });
  });

  httpServer.on('error', (err) => {
    console.error('[server] HTTP server error:', err);
    process.exit(1);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BINANCE SMART SCANNER AI server running on port ${PORT}`);
    scheduler.start();
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
