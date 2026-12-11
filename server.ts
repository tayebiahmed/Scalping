import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { buildAnalystReport } from './src/engine/analyst.ts';
import { getBacktestWarmupBars, getTimeframeDurationMs, runBacktest } from './src/engine/backtest.ts';
import { calcIndicators } from './src/engine/indicators.ts';
import {
  computeAdaptiveSpotExitLevels,
  computeConfiguredSignalExitLevels,
  computeDynamicOrderSizeUsd,
  computePinnedScalpExitLevels,
  evaluateAutoBotInspectionList,
  evaluateConditionBasedAutoScanner,
  evaluateLiveProtectionGuards,
  evaluatePinnedCoinScalpSetup,
  evaluateQueuedAutoOpportunities,
  evaluateScalpEntryPriceTrigger,
  evaluateSmartScalpSniperEntry,
  extractMonitoredAutoWatchlist,
  extractSuggestedScalpingCoins,
  extractTopStrategyOpportunities,
  normalizeUsdtSymbol,
  rankSmartAutoScalpCandidates,
  resolveAdaptiveOrderSizeForBalance,
  selectBestPaperScalpingSetup,
  selectBestSuggestedScalpRotationTarget,
  selectSmartAutoScalpCandidate,
  summarizeOpportunityFilterDiagnostics,
  validateAutoTradingBalanceGate,
  type VerifiedExternalSignalRef,
} from './src/engine/scalpingAuto.ts';
import { buildCalibrationFromTrackedOutcomes } from './src/engine/calibration.ts';
import { computeTrackedOutcomeStats } from './src/engine/outcomes.ts';
import { computePaperPortfolioStats, isPaperPositionOpen } from './src/engine/paperTrading.ts';
import {
  answerFiveTradeQuestions,
  applyAdaptiveRecommendations,
  buildUnifiedPerformanceLedger,
  evaluateAdaptiveIntelligence,
  huntEarlyOpportunities,
  resetAdaptiveToBaseline,
  runStrategyLabExperiment,
} from './src/engine/quantIntelligence.ts';
import { compareSignalsDescending } from './src/engine/scoring.ts';
import {
  evaluateTrendPullback,
  selectTopLiquidPairsForTrendPullback,
} from './src/engine/strategies/trendPullbackScalper.ts';
import { ALL_TIMEFRAMES } from './src/engine/types.ts';
import type {
  AlertLogEntry,
  BacktestConfig,
  BacktestStrategyId,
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
  TrackedSignalRecord,
  WhaleInspectionReport,
  WhaleOverviewItem,
} from './src/engine/types.ts';
import { analyzeOrderBookDepth, computeCvdMetrics } from './src/engine/whales.ts';
import { authMiddleware, verifyCsrfOrigin, type AuthenticatedRequest } from './server/authMiddleware.ts';
import { createAuthRouter } from './server/authRoutes.ts';
import { binanceService } from './server/binanceService.ts';
import { binanceSpotTrader, generateClientOrderId } from './server/binanceSpotTrader.ts';
import { createAdminPlatformRouter, createMemberRouter } from './server/platformRoutes.ts';
import { createStrategyIntelRouter } from './server/strategyIntelRoutes.ts';
import { createStrategyCompatibilityRouter } from './server/strategyCompatibilityRoutes.ts';
import { createHistoricalKlineDatasetRouter } from './server/historicalKlineDatasetRoutes.ts';
import { createTrainingRouter } from './server/trainingRoutes.ts';
import { createGeminiRouter } from './server/geminiRoutes.ts';
import { platformStore } from './server/platformStore.ts';
import { scannerRunner } from './server/scannerRunner.ts';
import { scheduler } from './server/scheduler.ts';
import { DEFAULT_PRE_EXPLOSION_WEIGHTS, DEFAULT_TELEGRAM_FORMAT, storage } from './server/storage.ts';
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
const isVercelEnv = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
const PORT = isProdEnv ? Number(process.env.PORT) || 3000 : 3000;

let platformInitPromise: Promise<void> | null = null;
function ensurePlatformReady(): Promise<void> {
  if (!platformInitPromise) {
    platformInitPromise = platformStore.initialize().catch((error: unknown) => {
      platformInitPromise = null;
      throw error;
    });
  }
  return platformInitPromise;
}

app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));
app.use('/api', async (_req, _res, next) => {
  try {
    await ensurePlatformReady();
    next();
  } catch (error) {
    next(error);
  }
});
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
app.use('/api/admin/strategy-intel-center', createStrategyIntelRouter(platformStore));
app.use('/api/admin/strategy-compatibility', createStrategyCompatibilityRouter(platformStore));
app.use('/api/admin/historical-datasets', createHistoricalKlineDatasetRouter(platformStore));
app.use('/api/admin/gemini', createGeminiRouter(platformStore));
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

app.use('/api/training', createTrainingRouter({ platformStore }));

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
const liveBuyInFlight = new Set<string>();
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
  waitingEntryTarget: null as {
    symbol: string;
    livePrice: number;
    entryPrice: number;
    distancePct: number;
    score: number;
    intelScore?: number;
    pillarsPassed?: number;
    pillarsTotal?: number;
    strategyLabelAr?: string;
    strategyLabelEn?: string;
    selectionSource?: 'smart_algorithm' | 'manual';
    reasonAr: string;
    reasonEn: string;
  } | null,
};

const VALID_EXECUTION_MODES: readonly PaperExecutionMode[] = ['paper', 'live_binance'];

let lastKnownBinanceAcctStatus: {
  configured: boolean;
  canTrade: boolean;
  usdtFreeBalance: number | null;
} | null = null;

function cacheBinanceAcctStatus(status: {
  configured: boolean;
  canTrade: boolean;
  usdtFreeBalance: number | null;
}) {
  lastKnownBinanceAcctStatus = {
    configured: status.configured,
    canTrade: status.canTrade,
    usdtFreeBalance: status.usdtFreeBalance,
  };
}

function getLiveDailyLossUsd(portfolio: PaperPortfolioState, nowMs = Date.now()): number {
  const startOfUtcDay = new Date(nowMs);
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const dayStart = startOfUtcDay.getTime();
  return portfolio.positions.reduce((sum, pos) => {
    if (pos.executionMode !== 'live_binance') return sum;
    if (isPaperPositionOpen(pos.status)) {
      return pos.unrealizedPnlUsd < 0 ? sum + Math.abs(pos.unrealizedPnlUsd) : sum;
    }
    const closedAt = pos.closedAt || pos.updatedAt || 0;
    if (closedAt >= dayStart && pos.netPnlUsd < 0) {
      return sum + Math.abs(pos.netPnlUsd);
    }
    return sum;
  }, 0);
}

function getLossCooldownMap(portfolio: PaperPortfolioState): Map<string, number> {
  const map = new Map<string, number>();
  for (const pos of portfolio.positions) {
    if (pos.status === 'closed_sl') {
      const closedAt = pos.closedAt || pos.updatedAt || 0;
      const prev = map.get(pos.symbol) || 0;
      if (closedAt > prev) map.set(pos.symbol, closedAt);
    }
  }
  return map;
}

function getVerifiedSignalsForAutoEngine(nowMs = Date.now()): VerifiedExternalSignalRef[] {
  const maxAgeMs = 6 * 3_600_000;
  const bySymbol = new Map<string, VerifiedExternalSignalRef>();

  const upsert = (cand: VerifiedExternalSignalRef) => {
    const sym = cand.symbol.trim().toUpperCase();
    if (!sym) return;
    const prev = bySymbol.get(sym);
    if (
      !prev ||
      (cand.origin === 'telegram_verified' && prev.origin !== 'telegram_verified') ||
      (cand.origin === prev.origin && (cand.createdAt || 0) > (prev.createdAt || 0))
    ) {
      bySymbol.set(sym, { ...cand, symbol: sym });
    }
  };

  for (const sig of platformStore.listSignals({ isDemo: false })) {
    if (['expired', 'invalidated', 'archived', 'completed_tp', 'stopped_sl'].includes(sig.status)) {
      continue;
    }
    const ts = sig.snapshot?.telegramDeliveredAt || sig.updatedAt || sig.createdAt || 0;
    if (ts <= 0 || nowMs - ts > maxAgeMs) continue;
    const isTelegram = sig.source === 'telegram' || Boolean(sig.snapshot?.telegramDeliveryConfirmed);
    const isIntel = sig.status === 'published' || sig.status === 'active';
    if (!isTelegram && !isIntel) continue;
    upsert({
      symbol: sig.symbol,
      origin: isTelegram ? 'telegram_verified' : 'intelligence_center',
      score: Number(sig.score) || 75,
      timeframe: sig.timeframe,
      entryPrice: sig.entryPrice ?? undefined,
      createdAt: ts,
      strategyKey: sig.strategyId,
      strategyLabelAr: sig.snapshot?.telegramAlertTypeAr || sig.strategyId,
      strategyLabelEn: sig.snapshot?.telegramAlertType || sig.strategyId,
    });
  }

  for (const rec of storage.getTrackedSignals()) {
    if (rec.closedAt || rec.source !== 'telegram') continue;
    const ts = rec.updatedAt || rec.createdAt || 0;
    if (ts <= 0 || nowMs - ts > maxAgeMs) continue;
    upsert({
      symbol: rec.symbol,
      origin: 'telegram_verified',
      score: Number(rec.score) || 75,
      timeframe: rec.timeframe,
      entryPrice: rec.entryPrice,
      createdAt: ts,
      strategyLabelAr: rec.alertTypeAr || rec.alertType,
      strategyLabelEn: rec.alertType,
    });
  }

  return Array.from(bySymbol.values()).sort((a, b) => {
    if (a.origin !== b.origin) return a.origin === 'telegram_verified' ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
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
  const dailyLossLimitUsd = portfolio.config.dailyLossLimitUsd ?? 50;
  const dailyLossUsd = Number(getLiveDailyLossUsd(portfolio).toFixed(2));
  const dailyLossTriggered =
    executionMode === 'live_binance' && dailyLossUsd >= dailyLossLimitUsd;
  const minScore =
    typeof portfolio.config.minEntryScore === 'number' &&
    Number.isFinite(portfolio.config.minEntryScore)
      ? portfolio.config.minEntryScore
      : 64;
  const respectBtcGuard = portfolio.config.respectBtcGuard !== false;
  const trailingStopEnabled = Boolean(portfolio.config.trailingStopEnabled);
  const useAdaptiveTargets = portfolio.config.useAdaptiveTargets !== false;
  const lossCooldownMinutes = portfolio.config.lossCooldownMinutes ?? 15;
  const btcRegime = scannerRunner.getBtcRegime();
  const openSymbols = new Set(
    portfolio.positions
      .filter((p) => isPaperPositionOpen(p.status))
      .map((p) => p.symbol)
  );
  const allOpportunities = extractTopStrategyOpportunities(
    scannerRunner.getResults(),
    {
      mode,
      minScore,
      feePct: portfolio.config.feePct,
      openSymbols,
      cooldownLastAtBySymbol: autoPaperSymbolCooldown,
      lossCooldownLastAtBySymbol: getLossCooldownMap(portfolio),
      lossCooldownMs: lossCooldownMinutes * 60_000,
      btcRegime,
      respectBtcGuard,
      limit: 24,
    }
  );
  const topOpportunities = allOpportunities.slice(0, 6);
  const filterSummary = summarizeOpportunityFilterDiagnostics(allOpportunities);
  const suggestedScalpCoins = extractSuggestedScalpingCoins(
    scannerRunner.getResults(),
    { feePct: portfolio.config.feePct, limit: 8 }
  );
  const activeTargetProfitPct = portfolio.config.pinnedScalpEnabled
    ? portfolio.config.pinnedScalpProfitPct ?? 1.2
    : portfolio.config.targetProfitPct ?? 2;
  const verifiedSignals = getVerifiedSignalsForAutoEngine();
  const prioritizeVerifiedSignals = portfolio.config.prioritizeVerifiedSignals !== false;
  const protectionGuard = evaluateLiveProtectionGuards(portfolio);
  const smartScalpCandidates = rankSmartAutoScalpCandidates(
    scannerRunner.getResults(),
    {
      feePct: portfolio.config.feePct,
      minScore,
      targetProfitPct: activeTargetProfitPct,
      openSymbols,
      cooldownLastAtBySymbol: autoPaperSymbolCooldown,
      cooldownMs: 20_000,
      lossCooldownLastAtBySymbol: getLossCooldownMap(portfolio),
      lossCooldownMs: Math.min(lossCooldownMinutes * 60_000, 180_000),
      btcRegime,
      respectBtcGuard,
      verifiedSignals,
      prioritizeVerifiedSignals,
      limit: 6,
    }
  ).map((c) => ({
    symbol: c.symbol,
    baseAsset: c.baseAsset,
    timeframe: c.timeframe,
    smartScore: c.smartScore,
    intelScore: c.intelScore,
    scalpScore: c.scalpScore,
    strategyKey: c.strategyKey,
    strategyLabelAr: c.strategyLabelAr,
    strategyLabelEn: c.strategyLabelEn,
    signalOrigin: c.signalOrigin,
    alignedStrategiesCount: c.alignedStrategiesCount,
    pillarsPassed: c.pillarsPassed,
    pillarsTotal: c.pillarsTotal,
    eligibleForIntelligence: c.eligibleForIntelligence,
    price: c.price,
    entryPrice: c.entryPrice,
    suggestedProfitPct: c.suggestedProfitPct,
    targetProfitPct: c.targetProfitPct,
    projectedMovePct: c.projectedMovePct,
    selectionTier: c.selectionTier,
    reasonAr: c.reasonAr,
    reasonEn: c.reasonEn,
  }));

  const liveTickersMap = new Map(
    binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
  );
  const effectiveBinanceStatus =
    executionMode === 'live_binance'
      ? lastKnownBinanceAcctStatus ?? {
          configured: binanceSpotTrader.isConfigured(),
          canTrade: binanceSpotTrader.isConfigured(),
          usdtFreeBalance: null,
        }
      : undefined;

  const effectiveOrderSizing = resolveAdaptiveOrderSizeForBalance({
    configuredOrderUsd: portfolio.config.positionSizeUsd ?? 100,
    maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd ?? 250,
    availableBalanceUsd:
      executionMode === 'live_binance'
        ? effectiveBinanceStatus?.usdtFreeBalance ?? null
        : portfolio.cashBalanceUsd,
  });

  const conditionEval = evaluateConditionBasedAutoScanner({
    balance: {
      executionMode,
      positionSizeUsd: effectiveOrderSizing.effectiveOrderUsd,
      maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd,
      paperCashBalanceUsd: portfolio.cashBalanceUsd,
      binanceConfigured: effectiveBinanceStatus?.configured,
      binanceCanTrade: effectiveBinanceStatus?.canTrade,
      binanceUsdtFreeBalance: effectiveBinanceStatus?.usdtFreeBalance ?? null,
    },
    results: scannerRunner.getResults(),
    liveTickers: liveTickersMap.size > 0 ? liveTickersMap : undefined,
    strategyThreshold: minScore,
    targetProfitPct: activeTargetProfitPct,
    feePct: portfolio.config.feePct,
    openSymbols,
    cooldownLastAtBySymbol: autoPaperSymbolCooldown,
    cooldownMs: portfolio.config.pinnedScalpEnabled ? 20_000 : 300_000,
    lossCooldownLastAtBySymbol: getLossCooldownMap(portfolio),
    lossCooldownMs: portfolio.config.pinnedScalpEnabled
      ? Math.min(lossCooldownMinutes * 60_000, 180_000)
      : lossCooldownMinutes * 60_000,
    btcRegime,
    respectBtcGuard,
    pinnedSymbol:
      portfolio.config.pinnedScalpEnabled && portfolio.config.pinnedScalpAutoRotate === false
        ? portfolio.config.pinnedScalpSymbol || undefined
        : undefined,
    verifiedSignals,
    prioritizeVerifiedSignals,
    earlyMomentumEntryEnabled: portfolio.config.earlyMomentumEntryEnabled !== false,
    maxTickerAgeMs: 120_000,
  });

  const queuedOpportunities = evaluateQueuedAutoOpportunities({
    results: scannerRunner.getResults(),
    liveTickers: liveTickersMap.size > 0 ? liveTickersMap : undefined,
    config: portfolio.config,
    openSymbols,
    btcRegime,
    verifiedSignals,
    limit: 6,
  });
  const reconcileSummary = scannerRunner.getReconciliationSummary();

  const currentResults = scannerRunner.getResults();
  const monitoredCoins = extractMonitoredAutoWatchlist({
    results: currentResults,
    liveTickers: liveTickersMap.size > 0 ? liveTickersMap : undefined,
    config: portfolio.config,
    openSymbols,
    btcRegime,
    limit: 10,
  });
  const inspectedCandidates = evaluateAutoBotInspectionList({
    results: currentResults,
    liveTickers: liveTickersMap.size > 0 ? liveTickersMap : undefined,
    config: {
      ...portfolio.config,
      orderSizeUsd: effectiveOrderSizing.effectiveOrderUsd,
      useAdaptiveTargets,
      targetMode: portfolio.config.targetMode ?? (useAdaptiveTargets ? 'technical' : 'percentage'),
    },
    openSymbols,
    btcRegime,
    verifiedSignals,
    limit: 24,
  });
  const topInspected = inspectedCandidates[0] ?? null;
  const leaderCandidate = conditionEval.selectedCandidate ?? smartScalpCandidates[0] ?? null;
  const leaderMatchedInspection = leaderCandidate
    ? inspectedCandidates.find((c) => c.symbol === leaderCandidate.symbol) ?? null
    : null;
  const autoSelectedLeader =
    leaderMatchedInspection ??
    topInspected ??
    (leaderCandidate
      ? {
          symbol: leaderCandidate.symbol,
          baseAsset: leaderCandidate.baseAsset,
          timeframe: leaderCandidate.timeframe,
          signalOrigin: leaderCandidate.signalOrigin ?? 'smart_algorithm',
          livePrice: conditionEval.livePrice ?? leaderCandidate.price,
          entryAnchorPrice: conditionEval.optimalEntryPrice ?? leaderCandidate.entryPrice,
          autoExitTargetPrice: Number(
            (
              (conditionEval.livePrice ?? leaderCandidate.price) *
              (1 + (activeTargetProfitPct + portfolio.config.feePct * 2) / 100)
            ).toFixed(8)
          ),
          distancePct: conditionEval.distancePct ?? 0,
          score: leaderCandidate.smartScore,
          minThreshold: minScore,
          importanceScore: leaderCandidate.smartScore,
          importanceTier: leaderCandidate.smartScore >= 82 ? 'elite' : leaderCandidate.smartScore >= 70 ? 'high' : 'standard',
          importanceLabelAr: leaderCandidate.smartScore >= 82 ? 'أولوية قصوى' : 'أهمية عالية',
          importanceLabelEn: leaderCandidate.smartScore >= 82 ? 'Elite Priority' : 'High Priority',
          strengthGrade: leaderCandidate.smartScore >= 78 ? 'A' : 'B',
          alignedStrategiesCount: leaderCandidate.alignedStrategiesCount ?? 2,
          totalStrategies: 7,
          strategySignalsAr: [leaderCandidate.strategyLabelAr],
          strategySignalsEn: [leaderCandidate.strategyLabelEn],
          projectedMovePct: leaderCandidate.projectedMovePct ?? activeTargetProfitPct,
          targetProfitPct: activeTargetProfitPct,
          expectedNetProfitPct: activeTargetProfitPct,
          expectedNetProfitUsd: Number(((effectiveOrderSizing.effectiveOrderUsd * activeTargetProfitPct) / 100).toFixed(2)),
          rsi: 55,
          takerBuyPct: 54,
          volumeRatio: 1.3,
          verdict: conditionEval.shouldExecute ? 'enter_now' : 'waiting_pullback',
          verdictLabelAr: conditionEval.shouldExecute ? 'سيدخل الآن' : 'بانتظار نقطة القنص',
          verdictLabelEn: conditionEval.shouldExecute ? 'Enter Now' : 'Waiting Snipe',
          reasonAr: conditionEval.reasonAr,
          reasonEn: conditionEval.reasonEn,
        }
      : null);

  const btcAltBlocked =
    respectBtcGuard &&
    Boolean(btcRegime && (btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off'));
  const btcBlockedCount = btcAltBlocked
    ? currentResults.filter((r) => r.symbol !== 'BTCUSDT').length
    : 0;

  return {
    ...autoPaperStatus,
    scannedResults: Math.max(autoPaperStatus.scannedResults, currentResults.length),
    btcAltBlocked,
    btcBlockedCount,
    enabled: Boolean(portfolio.config.autoTradingEnabled),
    executionMode,
    dailyLossUsd,
    dailyLossLimitUsd,
    dailyLossTriggered,
    dailyProfitTargetUsd: portfolio.config.dailyProfitTargetUsd ?? 0,
    maxConsecutiveLosses: portfolio.config.maxConsecutiveLosses ?? 2,
    stagnantExitMinutes: portfolio.config.stagnantExitMinutes ?? 45,
    makerEntryChaseEnabled: Boolean(portfolio.config.makerEntryChaseEnabled),
    dynamicSizingEnabled: Boolean(portfolio.config.dynamicSizingEnabled),
    prioritizeVerifiedSignals,
    enforceTargetProfitForSignals: portfolio.config.enforceTargetProfitForSignals !== false,
    earlyMomentumEntryEnabled: portfolio.config.earlyMomentumEntryEnabled !== false,
    verifiedSignalsCount: verifiedSignals.length,
    protectionGuard,
    maxOpenPositions: portfolio.config.maxOpenPositions,
    autoStrategyMode: mode,
    minEntryScore: minScore,
    stopLossEnabled: Boolean(portfolio.config.stopLossEnabled),
    trailingStopEnabled,
    ladderEnabled: portfolio.config.ladderEnabled !== false,
    trendPullbackScalperEnabled: Boolean(portfolio.config.trendPullbackScalperEnabled),
    trendPullbackTargetPct: portfolio.config.trendPullbackTargetPct === 2 ? 2 : 1,
    respectBtcGuard,
    useAdaptiveTargets,
    targetMode: portfolio.config.targetMode ?? (useAdaptiveTargets ? 'technical' : 'percentage'),
    useMakerLimitExit: portfolio.config.useMakerLimitExit !== false,
    trailingTakeProfitEnabled: Boolean(portfolio.config.trailingTakeProfitEnabled),
    trailingTakeProfitPullbackPct: portfolio.config.trailingTakeProfitPullbackPct ?? 0.45,
    smartDcaEnabled: portfolio.config.smartDcaEnabled !== false,
    smartDcaTriggerPct: portfolio.config.smartDcaTriggerPct ?? 5,
    smartDcaMaxAdds: portfolio.config.smartDcaMaxAdds ?? 1,
    preExecOrderbookGuardEnabled: portfolio.config.preExecOrderbookGuardEnabled !== false,
    reconciliationLastAt: reconcileSummary.lastReconcileAt,
    reconciliationSummary: reconcileSummary.lastReconcileNote,
    lossCooldownMinutes,
    pinnedScalpEnabled: Boolean(portfolio.config.pinnedScalpEnabled),
    pinnedScalpSymbol: portfolio.config.pinnedScalpSymbol || '',
    pinnedScalpProfitPct: portfolio.config.pinnedScalpProfitPct ?? 1.2,
    pinnedScalpAutoRotate: portfolio.config.pinnedScalpAutoRotate !== false,
    intelligentRotationEnabled: Boolean(portfolio.config.intelligentRotationEnabled),
    btcRegime: btcRegime
      ? {
          regime: btcRegime.regime,
          labelAr: btcRegime.labelAr,
          labelEn: btcRegime.labelEn,
          change1hPct: btcRegime.change1hPct,
          blockNewAltcoinAlerts: btcRegime.blockNewAltcoinAlerts,
        }
      : null,
    filterSummary,
    topOpportunities,
    suggestedScalpCoins,
    smartScalpCandidates,
    queuedOpportunities,
    monitoredCoins,
    inspectedCandidates,
    autoSelectedLeader,
    conditionScanner: {
      stage: conditionEval.stage,
      shouldExecute: conditionEval.shouldExecute,
      balanceConfirmed: conditionEval.balanceConfirmed,
      availableUsdt: conditionEval.availableUsdt,
      requiredOrderUsd: conditionEval.requiredOrderUsd,
      strategyThreshold: conditionEval.strategyThreshold,
      thresholdMetCount: conditionEval.thresholdMetCount,
      targetSymbol: conditionEval.targetSymbol,
      livePrice: conditionEval.livePrice,
      optimalEntryPrice: conditionEval.optimalEntryPrice,
      distancePct: conditionEval.distancePct,
      candidateScore: conditionEval.candidateScore,
      snipeState: conditionEval.sniper?.snipeState ?? null,
      reasonAr: conditionEval.reasonAr,
      reasonEn: conditionEval.reasonEn,
    },
  };
}

async function executeLiveSpotBuyWithMakerTp(params: {
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  stageAtEntry: string;
  scoreAtEntry: number;
  fallbackPrice: number;
  portfolio: PaperPortfolioState;
  pinnedScalpMarginPct?: number;
  dynamicOrderUsdOverride?: number;
  isVerifiedSignal?: boolean;
  oppMetrics?: { riskPct: number; expectedTp1Pct: number; expectedTp3Pct: number } | null;
  reasonAr?: string;
  reasonEn?: string;
  stopLossOverride?: number;
  targetPriceOverride?: number;
  auditAction: string;
  auditSummary: string;
  actorUserId?: string;
  actorUsername?: string;
  ipHash?: string;
}): Promise<{ ok: boolean; position?: PaperPortfolioState['positions'][number]; errorAr?: string }> {
  const sym = params.symbol.trim().toUpperCase();
  if (liveBuyInFlight.has(sym)) {
    return { ok: false, errorAr: `يوجد تنفيذ شراء قيد المعالجة بالفعل على ${sym}` };
  }

  const maxCap = Math.max(10, params.portfolio.config.maxSingleOrderUsd ?? 250);
  const rawOrderUsd =
    params.dynamicOrderUsdOverride !== undefined && Number.isFinite(params.dynamicOrderUsdOverride)
      ? Math.min(params.dynamicOrderUsdOverride, maxCap)
      : Math.min(params.portfolio.config.positionSizeUsd ?? 100, maxCap);
  const orderUsd = Number(rawOrderUsd.toFixed(2));
  if (!Number.isFinite(orderUsd) || orderUsd < 10) {
    return { ok: false, errorAr: 'مبلغ الصفقة أقل من الحد الأدنى 10 USDT' };
  }

  liveBuyInFlight.add(sym);
  try {
    const acctStatus = await binanceSpotTrader.getStatus(false);
    cacheBinanceAcctStatus(acctStatus);
    if (!acctStatus.canTrade) {
      return {
        ok: false,
        errorAr: acctStatus.error || 'صلاحية Spot Trading غير مفعلة على مفتاح Binance',
      };
    }
    if (acctStatus.usdtFreeBalance !== null && acctStatus.usdtFreeBalance < orderUsd) {
      return {
        ok: false,
        errorAr: `رصيد USDT الحر في Binance ($${acctStatus.usdtFreeBalance.toFixed(2)}) أقل من حجم الصفقة ($${orderUsd.toFixed(0)})`,
      };
    }

    const desiredTargetPct =
      params.pinnedScalpMarginPct ?? params.portfolio.config.targetProfitPct ?? 2;
    let askWallPrice: number | null = null;
    if (params.portfolio.config.preExecOrderbookGuardEnabled !== false) {
      const liq = await binanceSpotTrader.checkPreExecutionLiquidity(
        sym,
        orderUsd,
        desiredTargetPct
      );
      if (!liq.ok) {
        return { ok: false, errorAr: liq.reasonAr };
      }
      askWallPrice = liq.askWallPrice;
    }

    const clientOrderId = generateClientOrderId('sdz_b');
    const fill = params.portfolio.config.makerEntryChaseEnabled
      ? await binanceSpotTrader.placeSpotMakerLimitBuyWithFallback(sym, orderUsd, { clientOrderId })
      : await binanceSpotTrader.placeSpotMarketBuy(sym, orderUsd, { clientOrderId });
    if (!fill.ok) {
      return {
        ok: false,
        errorAr: `فشل الشراء الحقيقي لـ ${sym}: ${fill.error || 'خطأ في Binance'}`,
      };
    }

    const execEntry = fill.avgPrice > 0 ? fill.avgPrice : params.fallbackPrice;
    const allowStopLoss = Boolean(
      params.portfolio.config.stopLossEnabled === true ||
        (params.stopLossOverride && params.stopLossOverride > 0)
    );
    const effectiveConfig =
      params.pinnedScalpMarginPct !== undefined
        ? {
            ...params.portfolio.config,
            stopLossEnabled: allowStopLoss,
            trailingStopEnabled: Boolean(params.portfolio.config.trailingStopEnabled),
            pinnedScalpEnabled: true,
            pinnedScalpProfitPct: params.pinnedScalpMarginPct,
          }
        : {
            ...params.portfolio.config,
            stopLossEnabled: allowStopLoss,
            trailingStopEnabled: Boolean(params.portfolio.config.trailingStopEnabled),
          };
    const exits = computeConfiguredSignalExitLevels(
      execEntry,
      params.oppMetrics ?? null,
      effectiveConfig,
      {
        feePct: params.portfolio.config.feePct,
        askWallPrice,
        isVerifiedSignal: params.isVerifiedSignal,
        forceDisableStopLoss: !allowStopLoss,
      }
    );

    const effectiveStopLoss =
      params.stopLossOverride && params.stopLossOverride > 0
        ? params.stopLossOverride
        : exits.stopLoss;
    const effectiveTp1 =
      params.targetPriceOverride && params.targetPriceOverride > execEntry
        ? Number(params.targetPriceOverride.toFixed(8))
        : exits.tp1;
    const span = Math.max(execEntry * 0.004, effectiveTp1 - execEntry);
    const effectiveTp2 =
      params.targetPriceOverride && params.targetPriceOverride > execEntry
        ? Number((execEntry + span * 1.5).toFixed(8))
        : exits.tp2;
    const effectiveTp3 =
      params.targetPriceOverride && params.targetPriceOverride > execEntry
        ? Number((execEntry + span * 2).toFixed(8))
        : exits.tp3;

    const liveRes = platformStore.openLiveBinanceTrade({
      symbol: sym,
      baseAsset: params.baseAsset || sym.replace(/USDT$/, ''),
      timeframe: params.timeframe,
      stageAtEntry: params.stageAtEntry,
      scoreAtEntry: params.scoreAtEntry,
      entryPrice: execEntry,
      executedQty: fill.executedQty,
      notionalUsd: fill.cummulativeQuoteQty || orderUsd,
      commissionUsd: fill.commissionUsd,
      stopLoss: effectiveStopLoss,
      tp1: effectiveTp1,
      tp2: effectiveTp2,
      tp3: effectiveTp3,
      binanceOrderId: fill.orderId || '',
      clientOrderId: fill.clientOrderId || clientOrderId,
      ladderEnabled: params.stageAtEntry.toUpperCase().includes('TREND_PULLBACK')
        ? params.portfolio.config.ladderEnabled !== false
        : undefined,
      timeStopMinutes: params.stageAtEntry.toUpperCase().includes('TREND_PULLBACK') ? 45 : undefined,
    });

    const posWithLimit = await scannerRunner.placeAndPersistMakerLimitSell(liveRes.position);

    platformStore.addAuditLog({
      actorUserId: params.actorUserId || 'system-auto',
      actorUsername: params.actorUsername || 'auto-spot-engine',
      action: params.auditAction,
      targetType: 'paper_position',
      targetId: posWithLimit.id,
      summary: params.auditSummary,
      details: {
        symbol: sym,
        timeframe: params.timeframe,
        entryPrice: execEntry,
        orderUsd,
        executedQty: fill.executedQty,
        makerEntryChase: Boolean(params.portfolio.config.makerEntryChaseEnabled),
        targetPctUsed: exits.targetPctUsed,
        binanceOrderId: fill.orderId,
        binanceExitOrderId: posWithLimit.binanceExitOrderId,
        binanceExitOrderPrice: posWithLimit.binanceExitOrderPrice,
        wallAdjusted: exits.wallAdjusted ?? false,
      },
      ipHash: params.ipHash || 'system',
    });

    scannerRunner.emitPaperUpdate();
    void scannerRunner.recordUnifiedSpotTradeOpened(posWithLimit, {
      reasonAr: params.reasonAr,
      reasonEn: params.reasonEn,
    });

    return { ok: true, position: posWithLimit };
  } finally {
    liveBuyInFlight.delete(sym);
  }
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
  autoPaperStatus.waitingEntryTarget = null;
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
    const openPositions = portfolio.positions.filter((p) =>
      isPaperPositionOpen(p.status)
    );

    const guardStatus = evaluateLiveProtectionGuards(portfolio, now);
    if (!guardStatus.allowed) {
      if (guardStatus.blockReason === 'daily_loss_limit' && isLiveBinance) {
        platformStore.updatePaperConfig({ autoTradingEnabled: false });
        scannerRunner.emitPaperUpdate();
      }
      autoPaperStatus.lastSkipReason = guardStatus.reasonAr;
      return;
    }

    let latestBinanceStatus: {
      configured: boolean;
      canTrade: boolean;
      usdtFreeBalance: number | null;
    } | null = null;

    let adaptiveBalanceSizeUsd = portfolio.config.positionSizeUsd ?? 100;

    if (isLiveBinance) {
      if (!binanceSpotTrader.isConfigured()) {
        autoPaperStatus.lastSkipReason =
          'مفاتيح Binance API غير مضافة في أسرار الخادم (Secrets)';
        return;
      }
      const acctStatus = await binanceSpotTrader.getStatus(false);
      cacheBinanceAcctStatus(acctStatus);
      latestBinanceStatus = acctStatus;
      adaptiveBalanceSizeUsd = resolveAdaptiveOrderSizeForBalance({
        configuredOrderUsd: portfolio.config.positionSizeUsd ?? 100,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd ?? 250,
        availableBalanceUsd: acctStatus.usdtFreeBalance,
      }).effectiveOrderUsd;
      const balanceGate = validateAutoTradingBalanceGate({
        executionMode: 'live_binance',
        positionSizeUsd: adaptiveBalanceSizeUsd,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd,
        paperCashBalanceUsd: portfolio.cashBalanceUsd,
        binanceConfigured: acctStatus.configured,
        binanceCanTrade: acctStatus.canTrade,
        binanceUsdtFreeBalance: acctStatus.usdtFreeBalance,
      });
      if (!balanceGate.ok && openPositions.length === 0) {
        autoPaperStatus.lastSkipReason = balanceGate.reasonAr;
        return;
      }
    } else {
      adaptiveBalanceSizeUsd = resolveAdaptiveOrderSizeForBalance({
        configuredOrderUsd: portfolio.config.positionSizeUsd ?? 100,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd ?? 250,
        availableBalanceUsd: portfolio.cashBalanceUsd,
      }).effectiveOrderUsd;
      const balanceGate = validateAutoTradingBalanceGate({
        executionMode: 'paper',
        positionSizeUsd: adaptiveBalanceSizeUsd,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd,
        paperCashBalanceUsd: portfolio.cashBalanceUsd,
      });
      if (!balanceGate.ok && openPositions.length === 0) {
        autoPaperStatus.lastSkipReason = balanceGate.reasonAr;
        return;
      }
    }

    if (openPositions.length >= portfolio.config.maxOpenPositions) {
      autoPaperStatus.lastSkipReason = 'تم بلوغ الحد الأقصى للصفقات المفتوحة';
      return;
    }

    const live = new Map(
      binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
    );

    if (!scanAt) {
      if (!progress.running) {
        void scannerRunner.runScan().catch(() => {});
      }
      autoPaperStatus.lastSkipReason = progress.running
        ? 'الفحص الأول للسوق ما زال جارياً — سيبدأ التنفيذ فور اكتماله'
        : 'جاري تشغيل فحص السوق الآن لاكتشاف الفرص...';
      return;
    }
    if (now - scanAt > 180_000 && !progress.running) {
      void scannerRunner.runScan().catch(() => {});
    }
    if (now - scanAt > 900_000 && (live.size === 0 || results.length === 0)) {
      autoPaperStatus.lastSkipReason = 'تم إطلاق تحديث جديد لفحص السوق — بانتظار اكتمال البيانات';
      return;
    }

    if (!results.length) {
      autoPaperStatus.lastSkipReason = progress.lastError
        ? `لم ينتج الفحص فرصاً: ${progress.lastError}`
        : 'الفحص اكتمل دون نتائج صالحة؛ افحص سيولة السوق وإعدادات الرموز';
      return;
    }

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
        : 64;

    const feePct = Number.isFinite(portfolio.config.feePct)
      ? Math.max(0, Number(portfolio.config.feePct))
      : 0.1;
    const estimatedRoundTripCostPct = Number((feePct * 2 + 0.1).toFixed(2));
    const respectBtcGuard = portfolio.config.respectBtcGuard !== false;
    const earlyMomentumEntryEnabled = portfolio.config.earlyMomentumEntryEnabled !== false;
    const lossCooldownMinutes = portfolio.config.lossCooldownMinutes ?? 15;
    const lossCooldownMs = lossCooldownMinutes * 60_000;
    const lossCooldownMap = getLossCooldownMap(portfolio);
    const btcRegime = scannerRunner.getBtcRegime();
    const verifiedSignals = getVerifiedSignalsForAutoEngine(now);
    const prioritizeVerified = portfolio.config.prioritizeVerifiedSignals !== false;
    const verifiedMap = new Map(verifiedSignals.map((v) => [v.symbol, v]));

    const resolveDynamicSize = (score: number, atrPct?: number | null, isVerified = false) =>
      computeDynamicOrderSizeUsd({
        baseOrderUsd: adaptiveBalanceSizeUsd,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd ?? 250,
        availableBalanceUsd: isLiveBinance
          ? latestBinanceStatus?.usdtFreeBalance ?? null
          : portfolio.cashBalanceUsd,
        dynamicSizingEnabled: Boolean(portfolio.config.dynamicSizingEnabled),
        score,
        atrPct,
        isVerifiedSignal: isVerified,
      });

    // Condition-Based Auto-Scanner for Continuous Auto-Scalping Mode:
    // 1. Confirms available USDT balance (Paper cash OR Live Binance Spot)
    // 2. Scans high-potential coins (Telegram-verified + Intelligence + market) enforcing strategy threshold
    // 3. Waits for optimal pullback/support entry rather than blind immediate market entry
    const smartAutoSelect = portfolio.config.pinnedScalpAutoRotate !== false;
    const pinnedProfitPctCfg = Math.max(
      0.25,
      Math.min(20, Number(portfolio.config.pinnedScalpProfitPct) || 1.2)
    );
    let pinnedSym = portfolio.config.pinnedScalpEnabled
      ? normalizeUsdtSymbol(portfolio.config.pinnedScalpSymbol || '')
      : '';
    let smartSelectedCandidate = null as ReturnType<typeof selectSmartAutoScalpCandidate>;

    const scannerBalanceInput = {
      executionMode: (isLiveBinance ? 'live_binance' : 'paper') as PaperExecutionMode,
      positionSizeUsd: adaptiveBalanceSizeUsd,
      maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd,
      paperCashBalanceUsd: portfolio.cashBalanceUsd,
      binanceConfigured: latestBinanceStatus?.configured,
      binanceCanTrade: latestBinanceStatus?.canTrade,
      binanceUsdtFreeBalance: latestBinanceStatus?.usdtFreeBalance ?? null,
    };

    if (portfolio.config.trendPullbackScalperEnabled) {
      if (openPositions.length >= 1) {
        autoPaperStatus.lastSkipReason =
          'Trend Pullback Scalper: صفقة واحدة مفتوحة فقط مسموح بها في نفس الوقت';
        return;
      }

      const tpTargetPct = portfolio.config.trendPullbackTargetPct === 2 ? 2 : 1;
      const topLiquid = selectTopLiquidPairsForTrendPullback(results, openSymbols, 25);

      let btc1hCandles: Candle[] = [];
      try {
        btc1hCandles = await binanceService.getClosedKlines('BTCUSDT', '1h', 30);
      } catch {
        btc1hCandles = [];
      }

      const anyLossLast30mBySymbol = new Map<string, number>();
      for (const pos of portfolio.positions) {
        if (isPaperPositionOpen(pos.status)) continue;
        if ((pos.netPnlUsd ?? 0) < 0) {
          const ts = pos.closedAt || pos.updatedAt || 0;
          if (ts > (anyLossLast30mBySymbol.get(pos.symbol) || 0)) {
            anyLossLast30mBySymbol.set(pos.symbol, ts);
          }
        }
      }

      const equityBasisUsd = isLiveBinance
        ? Math.max(0, latestBinanceStatus?.usdtFreeBalance ?? portfolio.cashBalanceUsd)
        : Math.max(0, portfolio.cashBalanceUsd);
      const positionPctCap = Math.max(1, Math.min(100, Number(portfolio.config.positionSizePct) || 25));
      const pctMaxUsd = (equityBasisUsd * positionPctCap) / 100;

      let matched: {
        item: (typeof topLiquid)[number];
        evalRes: ReturnType<typeof evaluateTrendPullback>;
        livePrice: number;
        orderUsd: number;
      } | null = null;

      for (const item of topLiquid) {
        const lastLossTs = anyLossLast30mBySymbol.get(item.symbol) || 0;
        const recentLossWithin30Min = lastLossTs > 0 && now - lastLossTs < 30 * 60_000;
        if (recentLossWithin30Min) continue;

        try {
          const [c5m, c15m] = await Promise.all([
            binanceService.getClosedKlines(item.symbol, '5m', 120),
            binanceService.getClosedKlines(item.symbol, '15m', 220),
          ]);
          const prelimEval = evaluateTrendPullback(c5m, c15m, {
            symbol: item.symbol,
            targetPct: tpTargetPct,
            feePct,
            btcRegime,
            candles1hForBtc: btc1hCandles,
            scanResult: item,
            recentLossWithin30Min,
            ladderEnabled: portfolio.config.ladderEnabled !== false,
          });
          if (!prelimEval.ok) continue;

          const sizing = resolveDynamicSize(prelimEval.score, item.primaryIndicators?.atrPct, false);
          const cappedOrderUsd = Number(Math.min(sizing.orderUsd, pctMaxUsd).toFixed(2));
          if (!Number.isFinite(cappedOrderUsd) || cappedOrderUsd < 10) continue;

          // Verify real orderbook depth for ask-wall / liquidity veto before executing
          const depth = await binanceSpotTrader.getOrderBookDepth(item.symbol, 20);
          const finalEval = evaluateTrendPullback(c5m, c15m, {
            symbol: item.symbol,
            targetPct: tpTargetPct,
            feePct,
            btcRegime,
            candles1hForBtc: btc1hCandles,
            scanResult: item,
            orderBookDepth: depth,
            orderUsd: cappedOrderUsd,
            recentLossWithin30Min,
            ladderEnabled: portfolio.config.ladderEnabled !== false,
          });
          if (!finalEval.ok) continue;

          const liveTick = live.get(item.symbol)?.lastPrice;
          const livePrice = liveTick && liveTick > 0 ? liveTick : finalEval.entryPrice;
          matched = { item, evalRes: finalEval, livePrice, orderUsd: cappedOrderUsd };
          break;
        } catch {
          // Ignore single-symbol fetch failure
        }
      }

      if (!matched) {
        autoPaperStatus.strategyQualified = 0;
        autoPaperStatus.lastSkipReason =
          'Trend Pullback Scalper: بانتظار استيفاء شروط التراجع (top-25 spread<0.05% · 15m EMA50>EMA200>VWAP · 5m EMA21 + RSI 38-52 + حجم ≥1.4x)';
        return;
      }

      autoPaperStatus.strategyQualified = 1;
      autoPaperStatus.freshTickers = 1;
      autoPaperStatus.priceAligned = 1;
      autoPaperStatus.cooldownPassed = 1;

      const { item, evalRes, livePrice, orderUsd } = matched;

      if (isLiveBinance) {
        const execRes = await executeLiveSpotBuyWithMakerTp({
          symbol: item.symbol,
          baseAsset: item.baseAsset,
          timeframe: '5m',
          stageAtEntry: `LIVE:TREND_PULLBACK_5M`,
          scoreAtEntry: evalRes.score,
          fallbackPrice: livePrice,
          portfolio: {
            ...portfolio,
            config: {
              ...portfolio.config,
              smartDcaEnabled: false,
              stopLossEnabled: true,
              ladderEnabled: portfolio.config.ladderEnabled !== false,
              targetProfitPct: tpTargetPct,
            },
          },
          dynamicOrderUsdOverride: orderUsd,
          oppMetrics: {
            riskPct: Number((((livePrice - evalRes.stopLoss) / livePrice) * 100).toFixed(2)),
            expectedTp1Pct: tpTargetPct,
            expectedTp3Pct: tpTargetPct * 2,
          },
          reasonAr: evalRes.reasonAr,
          reasonEn: evalRes.reasonEn,
          stopLossOverride: evalRes.stopLoss,
          targetPriceOverride: evalRes.targetPrice,
          auditAction: 'live_binance.trend_pullback_buy',
          auditSummary: `Executed Trend Pullback Scalper Buy for ${item.symbol} (+${tpTargetPct}% TP · $${orderUsd})`,
        });
        if (!execRes.ok || !execRes.position) {
          autoPaperStatus.lastError = execRes.errorAr || 'Trend Pullback Live Buy failed';
          autoPaperStatus.lastSkipReason = execRes.errorAr || `تعذر شراء ${item.symbol}`;
          return;
        }
        autoPaperSymbolCooldown.set(item.symbol, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = item.symbol;
        autoPaperStatus.lastSkipReason = `تم دخول ${item.symbol} عبر Trend Pullback Scalper (+${tpTargetPct}% صافي)`;
        return;
      }

      const opened = platformStore.openPaperTrade({
        symbol: item.symbol,
        baseAsset: item.baseAsset,
        timeframe: '5m',
        stageAtEntry: 'AUTO:TREND_PULLBACK_5M',
        scoreAtEntry: evalRes.score,
        entryPrice: livePrice,
        stopLoss: evalRes.stopLoss,
        tp1: evalRes.targetPrice,
        tp2: Number((livePrice + Math.max(0.0001, evalRes.targetPrice - livePrice) * 1.5).toFixed(8)),
        tp3: Number((livePrice + Math.max(0.0001, evalRes.targetPrice - livePrice) * 2).toFixed(8)),
        orderSizeUsdOverride: orderUsd,
      });
      if (opened.ok) {
        autoPaperSymbolCooldown.set(item.symbol, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = item.symbol;
        autoPaperStatus.lastSkipReason = `تم فتح ${item.symbol} عبر Trend Pullback Scalper (هدف +${tpTargetPct}% · وقف SL إلزامي)`;
        scannerRunner.emitPaperUpdate();
        if (opened.position) {
          void scannerRunner.recordUnifiedSpotTradeOpened(opened.position, {
            reasonAr: evalRes.reasonAr,
            reasonEn: evalRes.reasonEn,
          });
        }
      } else {
        autoPaperStatus.lastSkipReason = opened.reason || 'رفض محرك المحفظة فتح الصفقة';
      }
      return;
    }

    if (portfolio.config.pinnedScalpEnabled) {
      if (smartAutoSelect) {
        const currentPinnedOpen = Boolean(pinnedSym && openSymbols.has(pinnedSym));
        if (!currentPinnedOpen) {
          let scannerEval = evaluateConditionBasedAutoScanner({
            balance: scannerBalanceInput,
            results,
            liveTickers: live,
            strategyThreshold: minScore,
            targetProfitPct: pinnedProfitPctCfg,
            feePct,
            openSymbols,
            cooldownLastAtBySymbol: autoPaperSymbolCooldown,
            cooldownMs: 20_000,
            lossCooldownLastAtBySymbol: lossCooldownMap,
            lossCooldownMs: Math.min(lossCooldownMs, 180_000),
            btcRegime,
            respectBtcGuard,
            verifiedSignals,
            prioritizeVerifiedSignals: prioritizeVerified,
            earlyMomentumEntryEnabled,
            maxTickerAgeMs: 120_000,
            nowMs: now,
          });

          // If top candidates exist but WS ticks were slightly stale, refresh top 3 via REST and re-evaluate
          if (scannerEval.stage === 'waiting_optimal_entry') {
            const topForRest = rankSmartAutoScalpCandidates(results, {
              feePct,
              minScore,
              targetProfitPct: pinnedProfitPctCfg,
              openSymbols,
              cooldownLastAtBySymbol: autoPaperSymbolCooldown,
              cooldownMs: 20_000,
              lossCooldownLastAtBySymbol: lossCooldownMap,
              lossCooldownMs: Math.min(lossCooldownMs, 180_000),
              btcRegime,
              respectBtcGuard,
              verifiedSignals,
              prioritizeVerifiedSignals: prioritizeVerified,
              nowMs: now,
              limit: 3,
            });
            let refreshedAny = false;
            for (const c of topForRest) {
              const t = live.get(c.symbol);
              if (!t || now - t.updatedAt > 20_000) {
                try {
                  const snap = await binanceService.loadSingleSymbolSnapshot(c.symbol);
                  if (snap.ticker.lastPrice > 0) {
                    live.set(c.symbol, {
                      symbol: c.symbol,
                      lastPrice: snap.ticker.lastPrice,
                      updatedAt: now,
                      spreadPct: snap.book?.spreadPct ?? (t as { spreadPct?: number | null } | undefined)?.spreadPct ?? null,
                    } as any);
                    refreshedAny = true;
                  }
                } catch {
                  // keep cached ticker
                }
              }
            }
            if (refreshedAny) {
              scannerEval = evaluateConditionBasedAutoScanner({
                balance: scannerBalanceInput,
                results,
                liveTickers: live,
                strategyThreshold: minScore,
                targetProfitPct: pinnedProfitPctCfg,
                feePct,
                openSymbols,
                cooldownLastAtBySymbol: autoPaperSymbolCooldown,
                cooldownMs: 20_000,
                lossCooldownLastAtBySymbol: lossCooldownMap,
                lossCooldownMs: Math.min(lossCooldownMs, 180_000),
                btcRegime,
                respectBtcGuard,
                verifiedSignals,
                prioritizeVerifiedSignals: prioritizeVerified,
                earlyMomentumEntryEnabled,
                maxTickerAgeMs: 120_000,
                nowMs: now,
              });
            }
          }

          if (scannerEval.selectedCandidate) {
            smartSelectedCandidate = scannerEval.selectedCandidate;
            pinnedSym = scannerEval.selectedCandidate.symbol;
            if (pinnedSym !== portfolio.config.pinnedScalpSymbol) {
              platformStore.updatePaperConfig({ pinnedScalpSymbol: pinnedSym });
              scannerRunner.emitPaperUpdate();
            }
          }

          if (scannerEval.stage === 'blocked_no_balance' || scannerEval.stage === 'scanning_for_threshold') {
            autoPaperStatus.strategyQualified = scannerEval.thresholdMetCount;
            autoPaperStatus.lastSkipReason = scannerEval.reasonAr;
            return;
          }

          if (scannerEval.stage === 'waiting_optimal_entry' && scannerEval.selectedCandidate && scannerEval.sniper) {
            const cand = scannerEval.selectedCandidate;
            autoPaperStatus.strategyQualified = scannerEval.thresholdMetCount;
            autoPaperStatus.freshTickers = 1;
            autoPaperStatus.priceAligned = 0;
            autoPaperStatus.cooldownPassed = 0;
            autoPaperStatus.waitingEntryTarget = {
              symbol: cand.symbol,
              livePrice: scannerEval.livePrice ?? cand.price,
              entryPrice: scannerEval.sniper.targetEntryPrice,
              distancePct: scannerEval.sniper.distancePct,
              score: cand.smartScore,
              intelScore: cand.intelScore,
              pillarsPassed: cand.pillarsPassed,
              pillarsTotal: cand.pillarsTotal,
              strategyLabelAr: cand.strategyLabelAr,
              strategyLabelEn: cand.strategyLabelEn,
              selectionSource: 'smart_algorithm',
              reasonAr: scannerEval.sniper.reasonAr,
              reasonEn: scannerEval.sniper.reasonEn,
            };
            autoPaperStatus.lastSkipReason = scannerEval.reasonAr;
            return;
          }
        }
      }
    }

    if (portfolio.config.pinnedScalpEnabled && pinnedSym) {
      const pinnedProfitPct = Math.max(
        0.25,
        Math.min(20, Number(portfolio.config.pinnedScalpProfitPct) || 1.2)
      );
      const minFeeCoverPct = Number((feePct * 2 + 0.05).toFixed(2));
      if (pinnedProfitPct <= minFeeCoverPct) {
        autoPaperStatus.lastSkipReason = `هامش الربح المحدد لـ ${pinnedSym} (${pinnedProfitPct}%) لا يغطي رسوم الشراء والبيع (${minFeeCoverPct}%)`;
        return;
      }

      if (openSymbols.has(pinnedSym)) {
        autoPaperStatus.strategyQualified = 1;
        autoPaperStatus.freshTickers = 1;
        autoPaperStatus.priceAligned = 1;
        autoPaperStatus.cooldownPassed = 0;
        autoPaperStatus.lastSkipReason = `صفقة سكالبينغ مفتوحة حالياً على ${pinnedSym} — بانتظار هامش +${pinnedProfitPct}%`;
        return;
      }

      const lastOpenedOnPinned = autoPaperSymbolCooldown.get(pinnedSym) || 0;
      if (lastOpenedOnPinned >= now - 20_000) {
        autoPaperStatus.lastSkipReason = `تهدئة فورية قصيرة على ${pinnedSym} قبل إعادة الدخول للسكالبينغ`;
        return;
      }
      const lastSlOnPinned = lossCooldownMap.get(pinnedSym) || 0;
      if (lossCooldownMinutes > 0 && lastSlOnPinned >= now - Math.min(lossCooldownMs, 90_000)) {
        autoPaperStatus.lastSkipReason = `استراحة قصيرة على ${pinnedSym} بعد وقف الخسارة لحماية الرصيد`;
        return;
      }

      const scanMatch = smartSelectedCandidate?.scanResult ?? results.find((r) => r.symbol === pinnedSym);
      let pinnedPrice = live.get(pinnedSym)?.lastPrice ?? 0;
      let pinnedUpdatedAt = live.get(pinnedSym)?.updatedAt ?? 0;
      let liveSpreadPct: number | null = scanMatch?.ignition?.spreadPct ?? null;

      if (!pinnedPrice || now - pinnedUpdatedAt > 25_000) {
        try {
          const snap = await binanceService.loadSingleSymbolSnapshot(pinnedSym);
          if (snap.ticker.lastPrice > 0) {
            pinnedPrice = snap.ticker.lastPrice;
            pinnedUpdatedAt = now;
            if (snap.book) liveSpreadPct = snap.book.spreadPct;
          }
        } catch (err) {
          autoPaperStatus.lastSkipReason =
            err instanceof Error
              ? `تعذر قراءة السعر الحي لـ ${pinnedSym}: ${err.message}`
              : `تعذر قراءة السعر الحي لـ ${pinnedSym}`;
          return;
        }
      }

      let readyToEnter = false;
      let entryScore = 70;
      let entryTf: Timeframe = '5m';
      let reasonAr = '';
      let reasonEn = '';
      let targetEntryPrice = pinnedPrice;

      if (scanMatch) {
        const intelMatch =
          smartSelectedCandidate?.opportunity ??
          extractTopStrategyOpportunities([scanMatch], {
            mode: 'smart_confluence',
            minScore,
            feePct,
            btcRegime,
            respectBtcGuard,
            nowMs: now,
            limit: 1,
          })[0] ??
          null;

        const candScore =
          smartSelectedCandidate?.smartScore ??
          intelMatch?.compositeScore ??
          Math.max(
            scanMatch.scalping?.score ?? 0,
            scanMatch.scalpingExplosion?.score ?? 0,
            scanMatch.totalScore ?? 0
          );

        if (!smartAutoSelect && candScore < minScore) {
          autoPaperStatus.strategyQualified = 0;
          autoPaperStatus.freshTickers = 1;
          autoPaperStatus.lastSkipReason = `${pinnedSym} (${candScore}/100) لم يبلغ بعد عتبة الاستراتيجية المطلوبة (${minScore}+) — بانتظار إشارة أقوى`;
          return;
        }

        const sniper = evaluateSmartScalpSniperEntry({
          result: scanMatch,
          livePrice: pinnedPrice,
          liveSpreadPct,
          btcRegime,
          respectBtcGuard,
          opportunity: intelMatch,
          targetProfitPct: pinnedProfitPct,
          feePct,
          earlyMomentumEntryEnabled,
          isVerifiedSignal:
            prioritizeVerified &&
            (verifiedMap.has(pinnedSym) ||
              Boolean(smartSelectedCandidate && smartSelectedCandidate.signalOrigin !== 'smart_algorithm')),
        });

        readyToEnter = sniper.ready;
        entryScore = smartSelectedCandidate?.smartScore ?? sniper.score;
        entryTf = sniper.timeframe;
        reasonAr = smartSelectedCandidate?.reasonAr || sniper.reasonAr;
        reasonEn = smartSelectedCandidate?.reasonEn || sniper.reasonEn;
        targetEntryPrice = sniper.targetEntryPrice;

        autoPaperStatus.strategyQualified = sniper.snipeState === 'blocked_guard' ? 0 : 1;
        autoPaperStatus.freshTickers = 1;

        if (!readyToEnter) {
          autoPaperStatus.priceAligned = 0;
          autoPaperStatus.cooldownPassed = 0;
          autoPaperStatus.waitingEntryTarget = {
            symbol: pinnedSym,
            livePrice: pinnedPrice,
            entryPrice: sniper.targetEntryPrice,
            distancePct: sniper.distancePct,
            score: entryScore,
            intelScore: intelMatch?.compositeScore,
            pillarsPassed: smartSelectedCandidate?.pillarsPassed ?? intelMatch?.pillars?.filter((p) => p.passed).length,
            pillarsTotal: smartSelectedCandidate?.pillarsTotal ?? intelMatch?.pillars?.length ?? 6,
            strategyLabelAr: smartSelectedCandidate?.strategyLabelAr ?? intelMatch?.strategyLabelAr,
            strategyLabelEn: smartSelectedCandidate?.strategyLabelEn ?? intelMatch?.strategyLabelEn,
            selectionSource: smartAutoSelect ? 'smart_algorithm' : 'manual',
            reasonAr: sniper.reasonAr,
            reasonEn: sniper.reasonEn,
          };
          autoPaperStatus.lastSkipReason = `تحليل وقنص ${pinnedSym} (${entryScore}/100): ${sniper.reasonAr}`;
          return;
        }
      } else {
        if (
          respectBtcGuard &&
          btcRegime &&
          (btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off') &&
          pinnedSym !== 'BTCUSDT'
        ) {
          autoPaperStatus.lastSkipReason =
            'درع البيتكوين (Risk-Off): إيقاف مؤقت لسكالبينغ العملات البديلة لحين استقرار BTC';
          return;
        }
        try {
          const klines = await binanceService.getClosedKlines(pinnedSym, '5m', 80);
          const ind = klines.length >= 30 ? calcIndicators(klines) : null;
          if (!ind) {
            autoPaperStatus.lastSkipReason = `جاري تجميع شموع 5m لـ ${pinnedSym}...`;
            return;
          }
          const overheated = ind.rsi >= 73;
          const deadVol = ind.volumeRatio20 < 0.85;
          if (overheated) {
            autoPaperStatus.lastSkipReason = `تشبع شرائي لحظي على ${pinnedSym} (RSI ${ind.rsi.toFixed(0)}) — بانتظار تهدئة`;
            return;
          }
          if (deadVol) {
            autoPaperStatus.lastSkipReason = `حجم التداول على ${pinnedSym} منخفض حالياً — بانتظار نشاط سيولة`;
            return;
          }
          const anchorCandidates = [ind.ema9, ind.vwap, klines[klines.length - 1]?.c || pinnedPrice].filter(
            (v) => Number.isFinite(v) && v > 0
          );
          targetEntryPrice = Math.min(...anchorCandidates);
          const entryTrigger = evaluateScalpEntryPriceTrigger({
            livePrice: pinnedPrice,
            targetEntryPrice,
            atrPct: ind.atrPct,
          });
          autoPaperStatus.strategyQualified = 1;
          autoPaperStatus.freshTickers = 1;
          if (!entryTrigger.ready) {
            autoPaperStatus.priceAligned = 0;
            autoPaperStatus.cooldownPassed = 0;
            autoPaperStatus.waitingEntryTarget = {
              symbol: pinnedSym,
              livePrice: pinnedPrice,
              entryPrice: entryTrigger.targetEntryPrice,
              distancePct: entryTrigger.distancePct,
              score: 70,
              selectionSource: smartAutoSelect ? 'smart_algorithm' : 'manual',
              reasonAr: entryTrigger.reasonAr,
              reasonEn: entryTrigger.reasonEn,
            };
            autoPaperStatus.lastSkipReason = `تحليل ${pinnedSym} (5m · RSI ${ind.rsi.toFixed(0)}): ${entryTrigger.reasonAr}`;
            return;
          }
          readyToEnter = true;
          entryScore = ind.ema9 >= ind.ema21 && ind.macd.histogram >= 0 ? 78 : 68;
          entryTf = '5m';
          reasonAr = `قنص سكالبينغ آلي على ${pinnedSym} (5m · RSI ${ind.rsi.toFixed(0)} · هامش +${pinnedProfitPct}%)`;
          reasonEn = `Sniped Auto-Scalp on ${pinnedSym} (5m · RSI ${ind.rsi.toFixed(0)} · TP +${pinnedProfitPct}%)`;
        } catch {
          autoPaperStatus.lastSkipReason = `تعذر فحص شموع ${pinnedSym} — تحقق من اسم الزوج (مثال SOLUSDT)`;
          return;
        }
      }

      autoPaperStatus.priceAligned = 1;
      autoPaperStatus.cooldownPassed = 1;

      const baseAsset = pinnedSym.replace(/USDT$/, '');
      const pinnedVerified =
        prioritizeVerified &&
        (verifiedMap.has(pinnedSym) ||
          Boolean(smartSelectedCandidate && smartSelectedCandidate.signalOrigin !== 'smart_algorithm'));
      const pinnedSizing = resolveDynamicSize(
        entryScore,
        scanMatch?.primaryIndicators?.atrPct,
        pinnedVerified
      );

      if (isLiveBinance) {
        const execRes = await executeLiveSpotBuyWithMakerTp({
          symbol: pinnedSym,
          baseAsset,
          timeframe: entryTf,
          stageAtEntry: `${pinnedVerified ? 'LIVE:TG_PINNED_SCALP' : 'LIVE:PINNED_SCALP'} ${entryTf}`,
          scoreAtEntry: entryScore,
          fallbackPrice: pinnedPrice,
          portfolio,
          pinnedScalpMarginPct: pinnedProfitPct,
          dynamicOrderUsdOverride: pinnedSizing.orderUsd,
          isVerifiedSignal: pinnedVerified,
          reasonAr,
          reasonEn,
          auditAction: 'live_binance.pinned_scalp_buy',
          auditSummary: `Executed Pinned Auto-Scalp Buy for ${pinnedSym} (+${pinnedProfitPct}% TP · $${pinnedSizing.orderUsd})`,
        });
        if (!execRes.ok || !execRes.position) {
          autoPaperStatus.lastError = execRes.errorAr || 'Live Spot Market Buy failed';
          autoPaperStatus.lastSkipReason = execRes.errorAr || `تعذر شراء ${pinnedSym}`;
          return;
        }
        autoPaperSymbolCooldown.set(pinnedSym, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = pinnedSym;
        autoPaperStatus.lastSkipReason = execRes.position.binanceExitOrderId
          ? `تم شراء ${pinnedSym} وتعليق أمر بيع ربح (+${pinnedProfitPct}%) @ $${execRes.position.binanceExitOrderPrice} · #${execRes.position.binanceExitOrderId}`
          : `تم شراء ${pinnedSym} (سكالبينغ آلي +${pinnedProfitPct}% · أمر #${execRes.position.binanceOrderId})`;
        return;
      }

      const exits = computeConfiguredSignalExitLevels(
        pinnedPrice,
        null,
        {
          ...portfolio.config,
          stopLossEnabled: false,
          pinnedScalpEnabled: true,
          pinnedScalpProfitPct: pinnedProfitPct,
        },
        { feePct, isVerifiedSignal: pinnedVerified, forceDisableStopLoss: true }
      );
      const opened = platformStore.openPaperTrade({
        symbol: pinnedSym,
        baseAsset,
        timeframe: entryTf,
        stageAtEntry: `${pinnedVerified ? 'AUTO:TG_PINNED_SCALP' : 'AUTO:PINNED_SCALP'} ${entryTf}`,
        scoreAtEntry: entryScore,
        entryPrice: pinnedPrice,
        stopLoss: 0,
        tp1: exits.tp1,
        tp2: exits.tp2,
        tp3: exits.tp3,
        orderSizeUsdOverride: pinnedSizing.orderUsd,
      });
      if (opened.ok) {
        autoPaperSymbolCooldown.set(pinnedSym, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = pinnedSym;
        autoPaperStatus.lastSkipReason = `تم فتح سكالبينغ ${pinnedSym} آلياً بهدف ربح +${pinnedProfitPct}% (${pinnedSizing.reasonAr})`;
        scannerRunner.emitPaperUpdate();
        if (opened.position) {
          void scannerRunner.recordUnifiedSpotTradeOpened(opened.position, {
            reasonAr,
            reasonEn,
          });
        }
      } else {
        autoPaperStatus.lastSkipReason = opened.reason || 'رفض محرك المحفظة فتح الصفقة';
      }
      return;
    }

    const netTargetAfterFeesPct = Number(
      (portfolio.config.targetProfitPct - estimatedRoundTripCostPct).toFixed(2)
    );
    if (netTargetAfterFeesPct < 0.5) {
      autoPaperStatus.lastSkipReason = `هدف الربح (${portfolio.config.targetProfitPct}%) غير كافٍ بعد خصم رسوم البيع والشراء (${estimatedRoundTripCostPct}%) — ارفع الهدف إلى ${(estimatedRoundTripCostPct + 0.5).toFixed(1)}%+`;
      return;
    }

    if (mode === 'scalping_strict') {
      const btcAltBlocked =
        respectBtcGuard &&
        Boolean(btcRegime && (btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off'));
      const suggestedScalpList = extractSuggestedScalpingCoins(results, { feePct, limit: 10 });
      const suggestedRankMap = new Map(
        suggestedScalpList.map((coin, idx) => [coin.symbol, { coin, rank: idx }])
      );

      const smartFallbackRanked = rankSmartAutoScalpCandidates(results, {
        feePct,
        minScore,
        targetProfitPct: portfolio.config.targetProfitPct,
        openSymbols,
        cooldownLastAtBySymbol: autoPaperSymbolCooldown,
        cooldownMs: 300_000,
        lossCooldownLastAtBySymbol: lossCooldownMap,
        lossCooldownMs,
        btcRegime,
        respectBtcGuard,
        verifiedSignals,
        prioritizeVerifiedSignals: prioritizeVerified,
        nowMs: now,
        limit: 12,
      });
      const smartFallbackMap = new Map(smartFallbackRanked.map((c) => [c.symbol, c]));

      const strategyCandidates = results
        .filter((r) => !openSymbols.has(r.symbol))
        .filter((r) => !btcAltBlocked || r.symbol === 'BTCUSDT')
        .map((result) => ({
          result,
          setup: selectBestPaperScalpingSetup(result),
          suggested: suggestedRankMap.get(result.symbol) ?? null,
          smart: smartFallbackMap.get(result.symbol) ?? null,
          verified: prioritizeVerified ? verifiedMap.get(result.symbol) ?? null : null,
          ticker: live.get(result.symbol),
        }))
        .filter((x) => x.setup || x.suggested || x.smart || x.verified);
      autoPaperStatus.strategyQualified = strategyCandidates.length;

      const freshCandidates: Array<{
        result: (typeof strategyCandidates)[number]['result'];
        setup: (typeof strategyCandidates)[number]['setup'];
        suggested: (typeof strategyCandidates)[number]['suggested'];
        smart: (typeof strategyCandidates)[number]['smart'];
        verified: (typeof strategyCandidates)[number]['verified'];
        ticker: { lastPrice: number; updatedAt: number; spreadPct?: number | null };
      }> = [];

      let restRefreshesLeft = 2;
      for (const x of strategyCandidates) {
        let livePrice = x.ticker?.lastPrice ?? 0;
        let liveUpdatedAt = x.ticker?.updatedAt ?? 0;
        let liveSpreadPct: number | null = x.result.ignition?.spreadPct ?? null;
        const isFreshWs =
          livePrice > 0 &&
          now - liveUpdatedAt >= 0 &&
          now - liveUpdatedAt <= 120_000;

        if (!isFreshWs && restRefreshesLeft > 0) {
          restRefreshesLeft--;
          try {
            const snap = await binanceService.loadSingleSymbolSnapshot(x.result.symbol);
            if (snap.ticker.lastPrice > 0) {
              livePrice = snap.ticker.lastPrice;
              liveUpdatedAt = now;
              if (snap.book) liveSpreadPct = snap.book.spreadPct;
            }
          } catch {
            // Fall back to recent scan price below
          }
        }

        const effectivePrice =
          livePrice > 0 && now - liveUpdatedAt <= 120_000
            ? livePrice
            : x.result.price;
        if (effectivePrice > 0) {
          freshCandidates.push({
            ...x,
            ticker: {
              lastPrice: effectivePrice,
              updatedAt: liveUpdatedAt || now,
              spreadPct: liveSpreadPct,
            },
          });
        }
      }
      autoPaperStatus.freshTickers = freshCandidates.length;

      const sortedCooldownCandidates = freshCandidates
        .filter(
          (x) =>
            (autoPaperSymbolCooldown.get(x.result.symbol) || 0) < now - 300_000 &&
            (lossCooldownMap.get(x.result.symbol) || 0) < now - lossCooldownMs
        )
        .sort((a, b) => {
          if (prioritizeVerified) {
            const av = a.verified?.origin === 'telegram_verified' ? 2 : a.verified ? 1 : 0;
            const bv = b.verified?.origin === 'telegram_verified' ? 2 : b.verified ? 1 : 0;
            if (av !== bv) return bv - av;
          }
          if (a.suggested && !b.suggested) return -1;
          if (!a.suggested && b.suggested) return 1;
          if (a.suggested && b.suggested) {
            return b.suggested.coin.scalpScore - a.suggested.coin.scalpScore;
          }
          if (a.smart && !b.smart) return -1;
          if (!a.smart && b.smart) return 1;
          if (a.smart && b.smart) {
            return b.smart.smartScore - a.smart.smartScore;
          }
          return (
            (b.setup?.combinedScore ?? 0) - (a.setup?.combinedScore ?? 0) ||
            (b.result.reliabilityScore ?? 0) - (a.result.reliabilityScore ?? 0)
          );
        });

      const entryCheckedCandidates = sortedCooldownCandidates.map((x) => {
        const refEntry =
          x.result.referenceLevels?.entryPrice && x.result.referenceLevels.entryPrice > 0
            ? x.result.referenceLevels.entryPrice
            : x.suggested?.coin.entryPrice && x.suggested.coin.entryPrice > 0
              ? x.suggested.coin.entryPrice
              : x.smart?.entryPrice && x.smart.entryPrice > 0
                ? x.smart.entryPrice
                : x.result.price;
        const sniper = evaluateSmartScalpSniperEntry({
          result: x.result,
          livePrice: x.ticker.lastPrice,
          liveSpreadPct: x.ticker.spreadPct ?? null,
          btcRegime,
          respectBtcGuard,
          opportunity: x.smart?.opportunity ?? null,
          targetProfitPct: portfolio.config.targetProfitPct,
          feePct,
          earlyMomentumEntryEnabled,
          isVerifiedSignal: Boolean(x.verified || (x.smart && x.smart.signalOrigin !== 'smart_algorithm')),
        });
        return { ...x, refEntry, sniper };
      });

      const alignedCandidates = entryCheckedCandidates.filter((x) => x.sniper.ready);
      autoPaperStatus.priceAligned = alignedCandidates.length;
      autoPaperStatus.cooldownPassed = alignedCandidates.length;

      const chosen = alignedCandidates[0];
      if (!chosen) {
        const leadingWaiting = entryCheckedCandidates.find(
          (x) => x.sniper.snipeState !== 'blocked_guard' && !x.sniper.ready
        );
        if (leadingWaiting) {
          const score =
            leadingWaiting.setup?.combinedScore ?? leadingWaiting.suggested?.coin.scalpScore ?? leadingWaiting.sniper.score;
          autoPaperStatus.waitingEntryTarget = {
            symbol: leadingWaiting.result.symbol,
            livePrice: leadingWaiting.ticker!.lastPrice,
            entryPrice: leadingWaiting.sniper.targetEntryPrice,
            distancePct: leadingWaiting.sniper.distancePct,
            score,
            selectionSource: 'smart_algorithm',
            reasonAr: leadingWaiting.sniper.reasonAr,
            reasonEn: leadingWaiting.sniper.reasonEn,
          };
          autoPaperStatus.lastSkipReason = `تحليل المتصدرة ${leadingWaiting.result.symbol} (${score}/100): ${leadingWaiting.sniper.reasonAr}`;
          return;
        }
        autoPaperStatus.lastSkipReason =
          btcAltBlocked
            ? 'درع البيتكوين (Risk-Off): تم إيقاف دخول العملات البديلة لحماية رأس المال'
            : autoPaperStatus.strategyQualified === 0
              ? 'لا توجد عملة اجتازت شروط السكالبينغ الصارمة حالياً'
              : autoPaperStatus.freshTickers === 0
                ? 'الأسعار الحية غير متاحة أو أقدم من 25 ثانية'
                : 'بانتظار وصول العملة المتصدرة لسعر الدخول المحسوب أو انتهاء التهدئة';
        return;
      }

      const entry = chosen.ticker!.lastPrice;
      const tf: Timeframe =
        chosen.setup?.timeframe ?? chosen.suggested?.coin.timeframe ?? chosen.sniper.timeframe ?? '5m';
      const chosenScore =
        chosen.setup?.combinedScore ?? chosen.suggested?.coin.scalpScore ?? chosen.sniper.score;
      const refs = chosen.result.referenceLevels;
      const refEntry = refs?.entryPrice && refs.entryPrice > 0 ? refs.entryPrice : chosen.result.price;
      const oppMetrics = refs && refEntry > 0
        ? {
            riskPct: refs.stopLoss > 0 && refs.stopLoss < refEntry ? ((refEntry - refs.stopLoss) / refEntry) * 100 : portfolio.config.stopLossPct,
            expectedTp1Pct: refs.tp1 > refEntry ? ((refs.tp1 - refEntry) / refEntry) * 100 : portfolio.config.targetProfitPct,
            expectedTp3Pct: refs.tp3 > refEntry ? ((refs.tp3 - refEntry) / refEntry) * 100 : portfolio.config.targetProfitPct * 2,
          }
        : null;
      const isChosenVerified = Boolean(chosen.verified || (chosen.smart && chosen.smart.signalOrigin !== 'smart_algorithm'));
      const chosenSizing = resolveDynamicSize(chosenScore, chosen.result.primaryIndicators?.atrPct, isChosenVerified);

      if (isLiveBinance) {
        const execRes = await executeLiveSpotBuyWithMakerTp({
          symbol: chosen.result.symbol,
          baseAsset: chosen.result.baseAsset,
          timeframe: tf,
          stageAtEntry: `${chosen.verified?.origin === 'telegram_verified' ? 'LIVE:TG_SCALPING' : 'LIVE:SCALPING'} ${tf}`,
          scoreAtEntry: chosenScore,
          fallbackPrice: entry,
          portfolio,
          dynamicOrderUsdOverride: chosenSizing.orderUsd,
          isVerifiedSignal: isChosenVerified,
          oppMetrics,
          reasonAr: chosen.result.appearanceReasonsAr?.[0] || chosen.result.gradeAr || `سكالبينغ Spot موحد (${tf})`,
          reasonEn: chosen.result.appearanceReasonsEn?.[0] || chosen.result.gradeEn || `Unified Spot Scalping (${tf})`,
          auditAction: 'live_binance.auto_market_buy',
          auditSummary: `Executed automated Binance Spot Buy for ${chosen.result.symbol} ($${chosenSizing.orderUsd})`,
        });
        if (!execRes.ok || !execRes.position) {
          autoPaperStatus.lastError = execRes.errorAr || 'Live Spot Market Buy failed';
          autoPaperStatus.lastSkipReason = execRes.errorAr || `تعذر شراء ${chosen.result.symbol}`;
          return;
        }
        autoPaperSymbolCooldown.set(chosen.result.symbol, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = chosen.result.symbol;
        autoPaperStatus.lastSkipReason = execRes.position.binanceExitOrderId
          ? `تم شراء ${chosen.result.symbol} + تعليق أمر بيع هدف @ $${execRes.position.binanceExitOrderPrice}`
          : `تم شراء ${chosen.result.symbol} ماركت حقيقي Spot (أمر #${execRes.position.binanceOrderId})`;
        return;
      }

      const exits = computeConfiguredSignalExitLevels(
        entry,
        oppMetrics,
        { ...portfolio.config, stopLossEnabled: false },
        {
          feePct,
          isVerifiedSignal: isChosenVerified,
          forceDisableStopLoss: true,
        }
      );
      const opened = platformStore.openPaperTrade({
        symbol: chosen.result.symbol,
        baseAsset: chosen.result.baseAsset,
        timeframe: tf,
        stageAtEntry: `${chosen.verified?.origin === 'telegram_verified' ? 'AUTO:TG_SCALPING' : 'AUTO:SCALPING'} ${tf}`,
        scoreAtEntry: chosenScore,
        entryPrice: entry,
        stopLoss: 0,
        tp1: exits.tp1,
        tp2: exits.tp2,
        tp3: exits.tp3,
        orderSizeUsdOverride: chosenSizing.orderUsd,
      });
      if (opened.ok) {
        autoPaperSymbolCooldown.set(chosen.result.symbol, now);
        autoPaperStatus.lastOpenedAt = now;
        autoPaperStatus.lastOpenedSymbol = chosen.result.symbol;
        autoPaperStatus.lastSkipReason = `تم فتح صفقة سكالبينغ آلياً لـ ${chosen.result.symbol} (${chosenSizing.reasonAr})`;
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
      lossCooldownLastAtBySymbol: lossCooldownMap,
      lossCooldownMs,
      btcRegime,
      respectBtcGuard,
      nowMs: now,
      limit: 30,
    });
    const strategyCandidates = extracted.filter(
      (opp) =>
        opp.eligibilityState !== 'filtered' && opp.eligibilityState !== 'open'
    );
    autoPaperStatus.strategyQualified = strategyCandidates.length;

    const freshCandidates: Array<{
      opp: (typeof strategyCandidates)[number];
      ticker: { lastPrice: number; updatedAt: number; spreadPct?: number | null };
    }> = [];
    let restChecksLeft = 2;
    for (const opp of strategyCandidates) {
      const t = live.get(opp.symbol);
      let livePrice = t?.lastPrice ?? 0;
      let liveUpdatedAt = t?.updatedAt ?? 0;
      const isFresh =
        livePrice > 0 &&
        now - liveUpdatedAt >= 0 &&
        now - liveUpdatedAt <= 120_000;
      if (!isFresh && restChecksLeft > 0) {
        restChecksLeft--;
        try {
          const snap = await binanceService.loadSingleSymbolSnapshot(opp.symbol);
          if (snap.ticker.lastPrice > 0) {
            livePrice = snap.ticker.lastPrice;
            liveUpdatedAt = now;
          }
        } catch {
          // Fall back to recent scan price
        }
      }
      const effectivePrice = livePrice > 0 ? livePrice : opp.price;
      if (effectivePrice > 0) {
        freshCandidates.push({
          opp,
          ticker: {
            lastPrice: effectivePrice,
            updatedAt: liveUpdatedAt || now,
          },
        });
      }
    }
    autoPaperStatus.freshTickers = freshCandidates.length;

    const freshWithTrigger = freshCandidates.map((x) => {
      const scanItem = results.find((r) => r.symbol === x.opp.symbol);
      const isVer = Boolean(verifiedMap.get(x.opp.symbol));
      const sniper = scanItem
        ? evaluateSmartScalpSniperEntry({
            result: scanItem,
            livePrice: x.ticker.lastPrice,
            btcRegime,
            respectBtcGuard,
            opportunity: x.opp,
            targetProfitPct: portfolio.config.targetProfitPct,
            feePct,
            earlyMomentumEntryEnabled,
            isVerifiedSignal: isVer,
          })
        : null;
      const trigger = sniper
        ? {
            ready: sniper.ready,
            targetEntryPrice: sniper.targetEntryPrice,
            distancePct: sniper.distancePct,
            reasonAr: sniper.reasonAr,
            reasonEn: sniper.reasonEn,
          }
        : evaluateScalpEntryPriceTrigger({
            livePrice: x.ticker.lastPrice,
            targetEntryPrice: x.opp.entryPrice > 0 ? x.opp.entryPrice : x.opp.price,
            atrPct: scanItem?.primaryIndicators?.atrPct,
            allowMomentumPreEntry: earlyMomentumEntryEnabled && isVer,
          });
      return { ...x, trigger };
    });

    const alignedCandidates = freshWithTrigger.filter(
      (x) =>
        x.trigger.ready &&
        Math.abs(x.ticker.lastPrice - x.opp.price) / x.opp.price <= 0.014
    );
    autoPaperStatus.priceAligned = alignedCandidates.length;

    const readyCandidates = alignedCandidates
      .filter((x) => x.opp.eligibilityState === 'ready')
      .sort((a, b) => {
        if (prioritizeVerified) {
          const av = verifiedMap.get(a.opp.symbol)?.origin === 'telegram_verified' ? 2 : verifiedMap.has(a.opp.symbol) ? 1 : 0;
          const bv = verifiedMap.get(b.opp.symbol)?.origin === 'telegram_verified' ? 2 : verifiedMap.has(b.opp.symbol) ? 1 : 0;
          if (av !== bv) return bv - av;
        }
        return b.opp.compositeScore - a.opp.compositeScore;
      });
    autoPaperStatus.cooldownPassed = readyCandidates.length;

    const chosen = readyCandidates[0];
    if (!chosen) {
      const waitingLead = freshWithTrigger.find((x) => x.opp.eligibilityState === 'ready' && !x.trigger.ready);
      if (waitingLead) {
        autoPaperStatus.waitingEntryTarget = {
          symbol: waitingLead.opp.symbol,
          livePrice: waitingLead.ticker.lastPrice,
          entryPrice: waitingLead.trigger.targetEntryPrice,
          distancePct: waitingLead.trigger.distancePct,
          score: waitingLead.opp.compositeScore,
          intelScore: waitingLead.opp.compositeScore,
          pillarsPassed: waitingLead.opp.pillars?.filter((p) => p.passed).length,
          pillarsTotal: waitingLead.opp.pillars?.length ?? 6,
          strategyLabelAr: waitingLead.opp.strategyLabelAr,
          strategyLabelEn: waitingLead.opp.strategyLabelEn,
          selectionSource: 'smart_algorithm',
          reasonAr: waitingLead.trigger.reasonAr,
          reasonEn: waitingLead.trigger.reasonEn,
        };
        autoPaperStatus.lastSkipReason = `تحليل ${waitingLead.opp.symbol} (${waitingLead.opp.compositeScore}/100): ${waitingLead.trigger.reasonAr}`;
        return;
      }

      // If strict Tier-1 modes found no ready trade, use Condition-Based Auto-Scanner across ALL scanned coins
      // prioritizing Telegram-verified + Intelligence signals while strictly enforcing balance & optimal entry wait
      if (mode === 'smart_confluence') {
        const scannerEval = evaluateConditionBasedAutoScanner({
          balance: scannerBalanceInput,
          results,
          liveTickers: live,
          strategyThreshold: minScore,
          targetProfitPct: portfolio.config.targetProfitPct,
          feePct,
          openSymbols,
          cooldownLastAtBySymbol: autoPaperSymbolCooldown,
          cooldownMs: 300_000,
          lossCooldownLastAtBySymbol: lossCooldownMap,
          lossCooldownMs,
          btcRegime,
          respectBtcGuard,
          verifiedSignals,
          prioritizeVerifiedSignals: prioritizeVerified,
          earlyMomentumEntryEnabled,
          maxTickerAgeMs: 120_000,
          nowMs: now,
        });

        if (scannerEval.stage === 'ready_to_execute' && scannerEval.shouldExecute && scannerEval.selectedCandidate) {
          autoPaperStatus.strategyQualified = scannerEval.thresholdMetCount;
          autoPaperStatus.freshTickers = 1;
          autoPaperStatus.priceAligned = 1;
          autoPaperStatus.cooldownPassed = 1;
          const c = scannerEval.selectedCandidate;
          const fillEntry = scannerEval.livePrice ?? c.price;
          const oppMetrics = c.opportunity ?? {
            riskPct: portfolio.config.stopLossPct,
            expectedTp1Pct: Math.max(portfolio.config.targetProfitPct, c.projectedMovePct * 0.7),
            expectedTp3Pct: Math.max(portfolio.config.targetProfitPct * 2, c.projectedMovePct * 1.3),
          };
          const cVerified = c.signalOrigin !== 'smart_algorithm' || verifiedMap.has(c.symbol);
          const cSizing = resolveDynamicSize(c.smartScore, c.scanResult.primaryIndicators?.atrPct, cVerified);
          const originTag = c.signalOrigin === 'telegram_verified' ? 'TG_' : c.signalOrigin === 'intelligence_center' ? 'INTEL_' : '';

          if (isLiveBinance) {
            const execRes = await executeLiveSpotBuyWithMakerTp({
              symbol: c.symbol,
              baseAsset: c.baseAsset,
              timeframe: c.timeframe,
              stageAtEntry: `LIVE:${originTag}${c.strategyKey.toUpperCase()} ${c.timeframe}`.slice(0, 48),
              scoreAtEntry: c.smartScore,
              fallbackPrice: fillEntry,
              portfolio,
              dynamicOrderUsdOverride: cSizing.orderUsd,
              isVerifiedSignal: cVerified,
              oppMetrics,
              reasonAr: c.reasonAr,
              reasonEn: c.reasonEn,
              auditAction: 'live_binance.auto_market_buy',
              auditSummary: `Executed automated Binance Spot Buy for ${c.symbol} (${c.strategyLabelEn} · $${cSizing.orderUsd})`,
            });
            if (!execRes.ok || !execRes.position) {
              autoPaperStatus.lastError = execRes.errorAr || 'Live Spot Market Buy failed';
              autoPaperStatus.lastSkipReason = execRes.errorAr || `تعذر شراء ${c.symbol}`;
              return;
            }
            autoPaperSymbolCooldown.set(c.symbol, now);
            autoPaperStatus.lastOpenedAt = now;
            autoPaperStatus.lastOpenedSymbol = c.symbol;
            autoPaperStatus.lastSkipReason = execRes.position.binanceExitOrderId
              ? `تم شراء ${c.symbol} + تعليق أمر بيع هدف @ $${execRes.position.binanceExitOrderPrice}`
              : `تم شراء ${c.symbol} (${c.strategyLabelAr}) #${execRes.position.binanceOrderId}`;
            return;
          } else {
            const exits = computeConfiguredSignalExitLevels(
              fillEntry,
              oppMetrics,
              { ...portfolio.config, stopLossEnabled: false },
              {
                feePct,
                isVerifiedSignal: cVerified,
                forceDisableStopLoss: true,
              }
            );
            const opened = platformStore.openPaperTrade({
              symbol: c.symbol,
              baseAsset: c.baseAsset,
              timeframe: c.timeframe,
              stageAtEntry: `AUTO:${originTag}${c.strategyKey.toUpperCase()} ${c.timeframe}`.slice(0, 48),
              scoreAtEntry: c.smartScore,
              entryPrice: fillEntry,
              stopLoss: 0,
              tp1: exits.tp1,
              tp2: exits.tp2,
              tp3: exits.tp3,
              orderSizeUsdOverride: cSizing.orderUsd,
            });
            if (opened.ok) {
              autoPaperSymbolCooldown.set(c.symbol, now);
              autoPaperStatus.lastOpenedAt = now;
              autoPaperStatus.lastOpenedSymbol = c.symbol;
              autoPaperStatus.lastSkipReason = `تم فتح ${c.symbol} آلياً (${c.strategyLabelAr} · هدف +${exits.targetPctUsed}% · ${cSizing.reasonAr})`;
              scannerRunner.emitPaperUpdate();
              if (opened.position) {
                void scannerRunner.recordUnifiedSpotTradeOpened(opened.position, {
                  reasonAr: c.reasonAr,
                  reasonEn: c.reasonEn,
                });
              }
              return;
            }
          }
        } else if (scannerEval.stage === 'waiting_optimal_entry' && scannerEval.selectedCandidate && scannerEval.sniper) {
          const w = scannerEval.selectedCandidate;
          autoPaperStatus.strategyQualified = scannerEval.thresholdMetCount;
          autoPaperStatus.freshTickers = 1;
          autoPaperStatus.waitingEntryTarget = {
            symbol: w.symbol,
            livePrice: scannerEval.livePrice ?? w.price,
            entryPrice: scannerEval.sniper.targetEntryPrice,
            distancePct: scannerEval.sniper.distancePct,
            score: w.smartScore,
            intelScore: w.intelScore,
            pillarsPassed: w.pillarsPassed,
            pillarsTotal: w.pillarsTotal,
            strategyLabelAr: w.strategyLabelAr,
            strategyLabelEn: w.strategyLabelEn,
            selectionSource: 'smart_algorithm',
            reasonAr: scannerEval.sniper.reasonAr,
            reasonEn: scannerEval.sniper.reasonEn,
          };
          autoPaperStatus.lastSkipReason = scannerEval.reasonAr;
          return;
        }
      }

      const btcBlockedExists = extracted.some((o) => o.filterCategory === 'btc_guard');
      autoPaperStatus.lastSkipReason =
        btcBlockedExists && strategyCandidates.length === 0
          ? 'درع البيتكوين (Risk-Off): تم إيقاف دخول العملات البديلة لحماية رأس المال'
          : autoPaperStatus.strategyQualified === 0
            ? `لا توجد عملة تملك الآن مدى ربح يحقق +${portfolio.config.targetProfitPct}% ضمن وضع ${mode === 'pre_explosion' ? 'ما قبل الانفجار' : mode === 'breakout_momentum' ? 'الاختراق والزخم' : 'المراقبة الشاملة'}`
            : autoPaperStatus.freshTickers === 0
              ? 'الأسعار الحية غير متاحة أو أقدم من 25 ثانية'
              : autoPaperStatus.priceAligned === 0
                ? 'تحرك السعر بعيداً عن نقطة الدخول المحسوبة — بانتظار التهدئة والقنص'
                : 'كل الفرص المؤهلة ضمن فترة التهدئة';
      return;
    }

    const entry = chosen.ticker!.lastPrice;
    const stratTag = chosen.opp.strategyKey.toUpperCase();
    const chosenVerified = verifiedMap.get(chosen.opp.symbol);
    const isVerifiedOpp = Boolean(chosenVerified || chosen.opp.eligibilityState === 'ready');
    const chosenScanMatch = results.find((r) => r.symbol === chosen.opp.symbol);
    const chosenSizing = resolveDynamicSize(
      chosen.opp.compositeScore,
      chosenScanMatch?.primaryIndicators?.atrPct,
      Boolean(chosenVerified)
    );
    const oppPrefix = chosenVerified?.origin === 'telegram_verified' ? 'TG_' : '';

    if (isLiveBinance) {
      const execRes = await executeLiveSpotBuyWithMakerTp({
        symbol: chosen.opp.symbol,
        baseAsset: chosen.opp.baseAsset,
        timeframe: chosen.opp.timeframe,
        stageAtEntry: `LIVE:${oppPrefix}${stratTag} ${chosen.opp.timeframe}`.slice(0, 48),
        scoreAtEntry: chosen.opp.compositeScore,
        fallbackPrice: entry,
        portfolio,
        dynamicOrderUsdOverride: chosenSizing.orderUsd,
        isVerifiedSignal: isVerifiedOpp,
        oppMetrics: chosen.opp,
        reasonAr: chosen.opp.reasonAr,
        reasonEn: chosen.opp.reasonEn,
        auditAction: 'live_binance.auto_market_buy',
        auditSummary: `Executed automated Binance Spot Buy for ${chosen.opp.symbol} ($${chosenSizing.orderUsd})`,
      });
      if (!execRes.ok || !execRes.position) {
        autoPaperStatus.lastError = execRes.errorAr || 'Live Spot Market Buy failed';
        autoPaperStatus.lastSkipReason = execRes.errorAr || `تعذر شراء ${chosen.opp.symbol}`;
        return;
      }
      autoPaperSymbolCooldown.set(chosen.opp.symbol, now);
      autoPaperStatus.lastOpenedAt = now;
      autoPaperStatus.lastOpenedSymbol = chosen.opp.symbol;
      autoPaperStatus.lastSkipReason = execRes.position.binanceExitOrderId
        ? `تم شراء ${chosen.opp.symbol} + تعليق أمر بيع هدف @ $${execRes.position.binanceExitOrderPrice}`
        : `تم شراء أقوى صفقة (${chosen.opp.strategyLabelAr}) لـ ${chosen.opp.symbol} #${execRes.position.binanceOrderId}`;
      return;
    }

    const exits = computeConfiguredSignalExitLevels(
      entry,
      chosen.opp,
      { ...portfolio.config, stopLossEnabled: false },
      {
        feePct,
        isVerifiedSignal: isVerifiedOpp,
        forceDisableStopLoss: true,
      }
    );
    const opened = platformStore.openPaperTrade({
      symbol: chosen.opp.symbol,
      baseAsset: chosen.opp.baseAsset,
      timeframe: chosen.opp.timeframe,
      stageAtEntry: `AUTO:${oppPrefix}${stratTag} ${chosen.opp.timeframe}`.slice(0, 48),
      scoreAtEntry: chosen.opp.compositeScore,
      entryPrice: entry,
      stopLoss: 0,
      tp1: exits.tp1,
      tp2: exits.tp2,
      tp3: exits.tp3,
      orderSizeUsdOverride: chosenSizing.orderUsd,
    });
    if (opened.ok) {
      autoPaperSymbolCooldown.set(chosen.opp.symbol, now);
      autoPaperStatus.lastOpenedAt = now;
      autoPaperStatus.lastOpenedSymbol = chosen.opp.symbol;
      autoPaperStatus.lastSkipReason = `تم فتح أقوى صفقة Spot آلياً (${chosen.opp.strategyLabelAr}) لـ ${chosen.opp.symbol} (${chosenSizing.reasonAr})`;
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

scannerRunner.onPinnedScalpRotated((event) => {
  if (event.fromSymbol !== event.toSymbol && event.toSymbol) {
    autoPaperSymbolCooldown.delete(event.toSymbol);
  }
  autoPaperStatus.lastSkipReason =
    event.fromSymbol === event.toSymbol
      ? `تم جني ربح ${event.fromSymbol} (+$${event.profitUsd.toFixed(2)}) — وما زالت المتصدرة (#1 تقييم ${event.score})، جاري تشغيل البوت الفوري للدورة التالية...`
      : `تم جني ربح ${event.fromSymbol} (+$${event.profitUsd.toFixed(2)}) — تم الانتقال آلياً إلى العملة المتصدرة الأقوى ${event.toSymbol} (تقييم ${event.score})، جاري التنفيذ...`;
  setTimeout(() => {
    void runAutoPaperCycle();
  }, 150);
});

scannerRunner.onGeneralAutoProfitHarvest((event) => {
  autoPaperStatus.lastSkipReason = event.nextSymbol
    ? `تم جني ربح ${event.fromSymbol} (+$${event.profitUsd.toFixed(2)}) — البوت الفوري يدخل في أقوى صفقة تالية (${event.nextSymbol} · ${event.nextStrategyAr || ''} · تقييم ${event.nextScore})`
    : `تم جني ربح ${event.fromSymbol} (+$${event.profitUsd.toFixed(2)}) — جاري فحص السوق الفوري للبوت وفتح الصفقة التالية...`;
  const prog = scannerRunner.getProgress();
  if (!prog.running && (!prog.lastCompletedAt || Date.now() - prog.lastCompletedAt > 30_000)) {
    void scannerRunner.runScan().catch(() => {});
  }
  setTimeout(() => {
    void runAutoPaperCycle();
  }, 100);
});

scannerRunner.onTelegramSignalDispatched((symbol) => {
  if (platformStore.getPaperPortfolio().config.autoTradingEnabled) {
    autoPaperStatus.lastSkipReason = `وصلت إشارة تليجرام موثقة على ${symbol} — جارٍ فحص السيولة والقنص الفوري...`;
    setTimeout(() => {
      void runAutoPaperCycle();
    }, 350);
  }
});

const requireScannerReader = [
  authMiddleware.requireAuth,
  authMiddleware.requireActiveAccount,
  authMiddleware.requireNonDemo,
];

const requireScannerAdmin = [
  authMiddleware.requireAuth,
  authMiddleware.requireActiveAccount,
  authMiddleware.requireAdmin,
  authMiddleware.requireNonDemo,
];

function sanitizeAlertsForRole(alerts: AlertLogEntry[], isAdmin: boolean): AlertLogEntry[] {
  if (isAdmin) return alerts;
  return alerts.map((a) => ({
    ...a,
    errorMessage: undefined,
  }));
}

function sanitizeOutcomesForRole(outcomes: TrackedSignalRecord[], isAdmin: boolean): TrackedSignalRecord[] {
  if (isAdmin) return outcomes;
  return outcomes.map(({ telegramMessageIdsByChat: _tgMap, telegramMessageId: _tgId, ...rest }) => rest);
}

function redactSettingsForMember(s: ScannerSettings): ScannerSettings {
  return {
    ...s,
    telegram: {
      ...s.telegram,
      chatId: '',
      recipients: [],
    },
  };
}

// Health & Diagnostics
app.get('/api/diagnostics', ...requireScannerReader, (req: AuthenticatedRequest, res) => {
  const isAdmin = req.authUser?.role === 'admin';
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
    binanceEndpoint: isAdmin ? conn.binanceEndpoint : conn.binanceRestConnected ? 'Binance Spot' : '',
    binanceWsConnected: conn.binanceWsConnected,
    wsMode: conn.wsMode,
    lastTickerUpdateAt: conn.lastTickerUpdateAt,
    dataLatencyMs: conn.dataLatencyMs,
    dataFresh: conn.dataFresh,
    staleWarning: conn.staleWarning,
    lastScanCompletedAt: prog.lastCompletedAt,
    lastScanDurationMs: prog.lastDurationMs,
    scannedPairsCount: scannerRunner.getResults().length,
    rateLimitUsedWeight: isAdmin ? conn.rateLimitUsedWeight : 0,
    lastApiError: isAdmin ? (prog.lastError || conn.lastApiError) : null,
    schedulerRunning: sched.schedulerRunning,
    schedulerPaused: sched.schedulerPaused,
    nextScheduledScanAt: sched.nextScheduledScanAt,
    telegramTokenConfigured: tokenMeta.configured,
    telegramTokenSource: isAdmin ? tokenMeta.source : 'none',
    telegramTokenMasked: isAdmin ? tokenMeta.masked : null,
    telegramRecipientsCount: isAdmin ? activeRecipientsCount : 0,
    telegramLastSuccessAt: tgStats.lastSuccessAt,
    telegramLastError: isAdmin ? tgStats.lastError : null,
    telegramTodayCount: todayCount,
    telegramPendingQueue: isAdmin ? telegramService.getPendingQueue() : 0,
    alertPipeline: scannerRunner.getAlertPipelineDiagnostics(),
    btcRegime: scannerRunner.getBtcRegime(),
  };

  res.json({
    diagnostics,
    progress: prog,
    autoPaperTrading: isAdmin ? buildAutoPaperStatusPayload() : null,
  });
});

// Latest scan results & progress
app.get('/api/scan/results', ...requireScannerReader, (_req, res) => {
  res.json({
    results: scannerRunner.getResults(),
    progress: scannerRunner.getProgress(),
    watchlist: storage.getWatchlist(),
    signalHistory: storage.getSignalHistory().slice(0, 100),
    btcRegime: scannerRunner.getBtcRegime(),
  });
});

// Real-time Server-Sent Events stream for live prices, Entry/TP/SL ladder status, & scan updates
app.get('/api/stream', ...requireScannerReader, (req: AuthenticatedRequest, res) => {
  const isAdmin = req.authUser?.role === 'admin';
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
    }, 120);
  });

  const unsubScan = scannerRunner.onScanComplete(() => {
    sendEvent('scan_update', {
      ts: Date.now(),
      results: scannerRunner.getResults(),
      progress: scannerRunner.getProgress(),
      alerts: sanitizeAlertsForRole(storage.getAlertLogs(), isAdmin),
      btcRegime: scannerRunner.getBtcRegime(),
    });
  });

  const unsubOutcomes = scannerRunner.onOutcomesUpdate(() => {
    const outcomes = sanitizeOutcomesForRole(storage.getTrackedSignals(), isAdmin);
    sendEvent('outcomes_update', {
      ts: Date.now(),
      outcomes,
      stats: computeTrackedOutcomeStats(outcomes),
    });
  });

  const unsubPaper = isAdmin
    ? scannerRunner.onPaperUpdate(() => {
        const portfolio = platformStore.getPaperPortfolio();
        sendEvent('paper_update', {
          ts: Date.now(),
          portfolio,
          stats: computePaperPortfolioStats(portfolio),
        });
      })
    : () => {};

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
app.post('/api/scan/run', ...requireScannerAdmin, async (_req, res) => {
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

app.post('/api/scan/stop', ...requireScannerAdmin, (_req, res) => {
  scannerRunner.stopCurrentScan();
  res.json({ ok: true, progress: scannerRunner.getProgress() });
});

// Scheduler controls
app.post('/api/scheduler/pause', ...requireScannerAdmin, (_req, res) => {
  scheduler.pause();
  res.json({ ok: true, ...scheduler.getStatus() });
});

app.post('/api/scheduler/resume', ...requireScannerAdmin, (_req, res) => {
  scheduler.resume();
  res.json({ ok: true, ...scheduler.getStatus() });
});

// Kline candles for detailed chart (excludes unclosed live candle for signals, can include live price bar)
app.get('/api/klines', ...requireScannerReader, async (req, res) => {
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
app.get('/api/symbols', ...requireScannerReader, async (_req, res) => {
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
app.post('/api/analyst/inspect', ...requireScannerReader, async (req, res) => {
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

// Settings (never exposes plaintext Bot Token — returns only masked token metadata for admins; redacted for members)
app.get('/api/settings', ...requireScannerReader, (req: AuthenticatedRequest, res) => {
  const isAdmin = req.authUser?.role === 'admin';
  const tokenMeta = storage.getTelegramTokenMeta();
  const rawSettings = storage.getSettings();
  res.json({
    settings: isAdmin ? rawSettings : redactSettingsForMember(rawSettings),
    telegramTokenConfigured: tokenMeta.configured,
    telegramTokenSource: isAdmin ? tokenMeta.source : 'none',
    telegramTokenMasked: isAdmin ? tokenMeta.masked : null,
  });
});

app.put('/api/settings', ...requireScannerAdmin, (req, res) => {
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

  if (
    body.enableUnusualVolumeTelegram !== undefined &&
    typeof body.enableUnusualVolumeTelegram !== 'boolean'
  ) {
    res.status(400).json({
      error: 'enableUnusualVolumeTelegram must be a boolean',
    });
    return;
  }

  const prev = storage.getSettings();
  const updated = storage.updateSettings(body);
  const prevTargets = resolveActiveChatTargets(prev.telegram).length;
  const nextTargets = resolveActiveChatTargets(updated.telegram).length;
  const unusualVolumeEnabledNow =
    prev.enableUnusualVolumeTelegram === false &&
    updated.enableUnusualVolumeTelegram !== false;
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
    (telegramRelaxedOrActivated || unusualVolumeEnabledNow) &&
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
app.post('/api/telegram/bot-token', ...requireScannerAdmin, async (req, res) => {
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

app.delete('/api/telegram/bot-token', ...requireScannerAdmin, async (_req, res) => {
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
app.post('/api/settings/reset', ...requireScannerAdmin, (req, res) => {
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
app.get('/api/watchlist', ...requireScannerReader, (_req, res) => {
  res.json({ watchlist: storage.getWatchlist() });
});

app.post('/api/watchlist/toggle', ...requireScannerAdmin, (req, res) => {
  const symbol = String(req.body?.symbol || '').toUpperCase();
  if (!isValidSymbol(symbol)) {
    res.status(400).json({ error: 'Invalid symbol' });
    return;
  }
  const watchlist = storage.toggleWatchlist(symbol);
  res.json({ ok: true, watchlist });
});

// Alerts log
app.get('/api/alerts', ...requireScannerReader, (req: AuthenticatedRequest, res) => {
  const isAdmin = req.authUser?.role === 'admin';
  res.json({
    alerts: sanitizeAlertsForRole(storage.getAlertLogs(), isAdmin),
    signalHistory: storage.getSignalHistory(),
  });
});

app.delete('/api/alerts', ...requireScannerAdmin, (_req, res) => {
  storage.clearAlertLogs();
  res.json({ ok: true });
});

// Tracked Signal Outcomes & App Target-Achievement Stats
app.get('/api/outcomes', ...requireScannerReader, (req: AuthenticatedRequest, res) => {
  const isAdmin = req.authUser?.role === 'admin';
  const outcomes = sanitizeOutcomesForRole(storage.getTrackedSignals(), isAdmin);
  res.json({
    ok: true,
    outcomes,
    stats: computeTrackedOutcomeStats(outcomes),
  });
});

app.delete('/api/outcomes', ...requireScannerAdmin, (_req, res) => {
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
    cacheBinanceAcctStatus(status);
    res.json({ ok: true, status });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to read Binance Spot status',
    });
  }
});

// Update Binance Spot API Credentials (saved securely in server storage, never committed to git)
app.post('/api/binance-spot/credentials', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, async (req: AuthenticatedRequest, res) => {
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  const apiSecret = typeof req.body?.apiSecret === 'string' ? req.body.apiSecret.trim() : '';
  const testnet = Boolean(req.body?.testnet);

  if (!apiKey || apiKey.length < 16) {
    res.status(400).json({ ok: false, error: 'BINANCE_API_KEY غير صالح أو قصير جداً' });
    return;
  }
  if (!apiSecret || apiSecret.length < 16) {
    res.status(400).json({ ok: false, error: 'BINANCE_API_SECRET غير صالح أو قصير جداً' });
    return;
  }

  const result = await binanceSpotTrader.testAndSetCredentials({ apiKey, apiSecret, testnet });
  if (!result.ok) {
    res.status(400).json({ ok: false, error: result.error, status: result.status });
    return;
  }

  platformStore.addAuditLog({
    actorUserId: req.authUser!.id,
    actorUsername: req.authUser!.username,
    ipHash: req.actorIpHash || 'unknown',
    action: 'update_binance_credentials',
    targetType: 'system_settings',
    targetId: 'binance-spot-credentials',
    summary: 'Updated Binance Spot API Key credentials securely',
    details: { maskedKey: result.status.maskedKey, testnet: result.status.testnet },
  });

  res.json({ ok: true, status: result.status });
});

// Remove Binance Spot API Credentials
app.delete('/api/binance-spot/credentials', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, async (req: AuthenticatedRequest, res) => {
  binanceSpotTrader.clearCredentials();
  const status = await binanceSpotTrader.getStatus(true);
  cacheBinanceAcctStatus(status);

  platformStore.addAuditLog({
    actorUserId: req.authUser!.id,
    actorUsername: req.authUser!.username,
    ipHash: req.actorIpHash || 'unknown',
    action: 'delete_binance_credentials',
    targetType: 'system_settings',
    targetId: 'binance-spot-credentials',
    summary: 'Removed custom Binance Spot API Key credentials',
    details: {},
  });

  res.json({ ok: true, status });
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

  const curPortfolio = platformStore.getPaperPortfolio();
  const stageAtEntry =
    typeof req.body?.stageAtEntry === 'string' && req.body.stageAtEntry.trim()
      ? req.body.stageAtEntry.trim().slice(0, 40)
      : pe?.lifecycle.stage || 'Manual Radar Entry';
  const scoreAtEntry = Number.isFinite(Number(req.body?.scoreAtEntry))
    ? Math.max(0, Math.min(100, Number(req.body.scoreAtEntry)))
    : pe?.preExplosionScore ?? scanMatch?.totalScore ?? 70;

  const isAutoOrScalpTrade =
    Boolean(curPortfolio.config.pinnedScalpEnabled) ||
    stageAtEntry.toUpperCase().includes('SCALP') ||
    stageAtEntry.toUpperCase().includes('AUTO');
  const slEnabled = !isAutoOrScalpTrade && curPortfolio.config.stopLossEnabled === true;
  const rawStopLoss =
    Number.isFinite(rawSl) && rawSl > 0 && rawSl < entryPrice
      ? rawSl
      : pe && pe.lifecycle.invalidationLevel > 0 && pe.lifecycle.invalidationLevel < entryPrice
        ? pe.lifecycle.invalidationLevel
        : refs && refs.stopLoss > 0 && refs.stopLoss < entryPrice
          ? refs.stopLoss
          : 0;
  const stopLoss = slEnabled ? rawStopLoss : 0;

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

  const stopValid = !slEnabled || (stopLoss > 0 && stopLoss < entryPrice);
  if (!(stopValid && tp1 > entryPrice && tp2 > tp1 && tp3 > tp2)) {
    res.status(400).json({
      ok: false,
      error: 'This signal has no complete validated stop-loss and TP1/TP2/TP3 levels. No position was opened.',
    });
    return;
  }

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

    const liveAcctStatus = await binanceSpotTrader.getStatus(false);
    cacheBinanceAcctStatus(liveAcctStatus);
    const orderUsd = resolveAdaptiveOrderSizeForBalance({
      configuredOrderUsd: curPortfolio.config.positionSizeUsd ?? 100,
      maxSingleOrderUsd: curPortfolio.config.maxSingleOrderUsd ?? 250,
      availableBalanceUsd: liveAcctStatus.usdtFreeBalance,
    }).effectiveOrderUsd;
    if (!Number.isFinite(orderUsd) || orderUsd < 10) {
      res.status(400).json({ ok: false, error: 'الرصيد المتاح في Binance أقل من الحد الأدنى المطلوب ($10 USDT)' });
      return;
    }

    if (liveBuyInFlight.has(symbol)) {
      res.status(409).json({ ok: false, error: `عملية شراء قيد التنفيذ بالفعل على ${symbol}` });
      return;
    }

    liveBuyInFlight.add(symbol);
    try {
      let askWallPrice: number | null = null;
      if (curPortfolio.config.preExecOrderbookGuardEnabled !== false) {
        const liq = await binanceSpotTrader.checkPreExecutionLiquidity(
          symbol,
          orderUsd,
          curPortfolio.config.targetProfitPct
        );
        if (!liq.ok) {
          res.status(400).json({ ok: false, error: liq.reasonAr });
          return;
        }
        askWallPrice = liq.askWallPrice;
      }

      const clientOrderId = generateClientOrderId('sdz_m');
      const fill = curPortfolio.config.makerEntryChaseEnabled
        ? await binanceSpotTrader.placeSpotMakerLimitBuyWithFallback(symbol, orderUsd, { clientOrderId })
        : await binanceSpotTrader.placeSpotMarketBuy(symbol, orderUsd, { clientOrderId });
      if (!fill.ok) {
        res.status(400).json({ ok: false, error: fill.error || 'Binance Spot MARKET BUY failed' });
        return;
      }

      const execEntry = fill.avgPrice > 0 ? fill.avgPrice : entryPrice;
      const isVerifiedManual =
        Boolean(req.body?.isVerifiedSignal) ||
        req.body?.source === 'telegram' ||
        req.body?.source === 'intelligence' ||
        stageAtEntry.toUpperCase().includes('TG') ||
        stageAtEntry.toUpperCase().includes('INTEL');
      const enforcedExits =
        curPortfolio.config.enforceTargetProfitForSignals !== false ||
        curPortfolio.config.targetMode === 'percentage'
          ? computeConfiguredSignalExitLevels(execEntry, null, curPortfolio.config, {
              feePct: curPortfolio.config.feePct,
              askWallPrice,
              isVerifiedSignal: isVerifiedManual,
              forceDisableStopLoss: isAutoOrScalpTrade,
            })
          : null;
      const slPct = slEnabled && stopLoss > 0 ? Math.max(0.002, Math.min(0.25, (entryPrice - stopLoss) / entryPrice)) : 0;
      const tp1Pct = Math.max(0.003, (tp1 - entryPrice) / entryPrice);
      const tp2Pct = Math.max(tp1Pct + 0.003, (tp2 - entryPrice) / entryPrice);
      const tp3Pct = Math.max(tp2Pct + 0.003, (tp3 - entryPrice) / entryPrice);
      let adjTp1 = enforcedExits ? enforcedExits.tp1 : execEntry * (1 + tp1Pct);
      if (
        !enforcedExits &&
        curPortfolio.config.targetMode !== 'percentage' &&
        askWallPrice &&
        askWallPrice > execEntry
      ) {
        const frontRun = askWallPrice * 0.9985;
        if (frontRun > execEntry * 1.005 && frontRun < adjTp1) {
          adjTp1 = Number(frontRun.toFixed(8));
        }
      }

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
        stopLoss: isAutoOrScalpTrade
          ? 0
          : enforcedExits
            ? enforcedExits.stopLoss
            : stopLoss > 0
              ? execEntry * (1 - slPct)
              : 0,
        tp1: adjTp1,
        tp2: enforcedExits ? enforcedExits.tp2 : execEntry * (1 + tp2Pct),
        tp3: enforcedExits ? enforcedExits.tp3 : execEntry * (1 + tp3Pct),
        binanceOrderId: fill.orderId || '',
        clientOrderId: fill.clientOrderId || clientOrderId,
      });

      const finalPos = await scannerRunner.placeAndPersistMakerLimitSell(liveRes.position);

      platformStore.addAuditLog({
        actorUserId: req.authUser!.id,
        actorUsername: req.authUser!.username,
        action: 'live_binance.market_buy',
        targetType: 'paper_position',
        targetId: finalPos.id,
        summary: `Executed real Binance Spot MARKET BUY for ${symbol} ($${finalPos.initialNotionalUsd})`,
        details: {
          symbol,
          timeframe,
          entryPrice: execEntry,
          executedQty: fill.executedQty,
          binanceOrderId: fill.orderId,
          binanceExitOrderId: finalPos.binanceExitOrderId,
          binanceExitOrderPrice: finalPos.binanceExitOrderPrice,
        },
        ipHash: req.actorIpHash || 'unknown',
      });

      scannerRunner.emitPaperUpdate();
      void scannerRunner.recordUnifiedSpotTradeOpened(finalPos, {
        reasonAr: scanMatch?.appearanceReasonsAr?.[0] || scanMatch?.gradeAr,
        reasonEn: scanMatch?.appearanceReasonsEn?.[0] || scanMatch?.gradeEn,
      });
      const updatedPortfolio = platformStore.getPaperPortfolio();
      res.json({
        ok: true,
        position: finalPos,
        portfolio: updatedPortfolio,
        stats: computePaperPortfolioStats(updatedPortfolio),
      });
      return;
    } finally {
      liveBuyInFlight.delete(symbol);
    }
  }

  const isVerifiedPaperManual =
    Boolean(req.body?.isVerifiedSignal) ||
    req.body?.source === 'telegram' ||
    req.body?.source === 'intelligence' ||
    stageAtEntry.toUpperCase().includes('TG') ||
    stageAtEntry.toUpperCase().includes('INTEL');
  const paperConfiguredExits =
    curPortfolio.config.enforceTargetProfitForSignals !== false ||
    curPortfolio.config.targetMode === 'percentage'
      ? computeConfiguredSignalExitLevels(entryPrice, null, curPortfolio.config, {
          feePct: curPortfolio.config.feePct,
          isVerifiedSignal: isVerifiedPaperManual,
          forceDisableStopLoss: isAutoOrScalpTrade,
        })
      : null;

  const result = platformStore.openPaperTrade({
    symbol,
    baseAsset: symbol.replace(/USDT$/, ''),
    timeframe,
    stageAtEntry,
    scoreAtEntry,
    entryPrice,
    stopLoss: isAutoOrScalpTrade ? 0 : paperConfiguredExits ? paperConfiguredExits.stopLoss : stopLoss,
    tp1: paperConfiguredExits ? paperConfiguredExits.tp1 : tp1,
    tp2: paperConfiguredExits ? paperConfiguredExits.tp2 : tp2,
    tp3: paperConfiguredExits ? paperConfiguredExits.tp3 : tp3,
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
    if (pos.binanceExitOrderId || pos.binanceSlOrderId || pos.binanceOrderListId) {
      try {
        for (const checkOrderId of [pos.binanceExitOrderId, pos.binanceSlOrderId].filter(Boolean) as string[]) {
          const verifiedExit = await binanceSpotTrader.verifyOrderFill(pos.symbol, checkOrderId);
          if (verifiedExit.status === 'FILLED' && verifiedExit.executedQty > 0) {
            const avgExit = verifiedExit.cummulativeQuoteQty / verifiedExit.executedQty;
            const filledStatus = checkOrderId === pos.binanceSlOrderId ? 'closed_sl' : 'closed_tp3';
            const closed = platformStore.closeLiveBinanceTrade({
              positionId: id,
              exitPrice: avgExit,
              proceedsUsd: verifiedExit.cummulativeQuoteQty,
              sellCommissionUsd: 0,
              binanceSellOrderId: checkOrderId,
              status: filledStatus,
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
        }
        if (pos.binanceOrderListId) {
          await binanceSpotTrader.cancelOrderList(pos.symbol, pos.binanceOrderListId);
        } else {
          if (pos.binanceExitOrderId) {
            await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceExitOrderId);
          }
          if (pos.binanceSlOrderId) {
            await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceSlOrderId);
          }
        }
        platformStore.setLiveBinanceExitOrder(id, { status: 'CANCELED' });
      } catch {
        // Proceed with market close attempt
      }
    }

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

app.post('/api/paper-portfolio/config', authMiddleware.requireAuth, authMiddleware.requireActiveAccount, authMiddleware.requireAdmin, authMiddleware.requireNonDemo, async (req: AuthenticatedRequest, res) => {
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
    if (!Number.isFinite(val) || val < 10 || val > 1_000_000) {
      res.status(400).json({ ok: false, error: 'startingBalanceUsd must be 10..1,000,000' });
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
    if (!Number.isFinite(val) || val < 55 || val > 95) {
      res.status(400).json({ ok: false, error: 'minEntryScore must be 55..95' });
      return;
    }
    patch.minEntryScore = val;
  }
  if (typeof body.stopLossEnabled === 'boolean') {
    patch.stopLossEnabled = body.stopLossEnabled;
  }
  if (typeof body.trailingStopEnabled === 'boolean') {
    patch.trailingStopEnabled = body.trailingStopEnabled;
  }
  if (typeof body.ladderEnabled === 'boolean') {
    patch.ladderEnabled = body.ladderEnabled;
  }
  if (typeof body.respectBtcGuard === 'boolean') {
    patch.respectBtcGuard = body.respectBtcGuard;
  }
  if (typeof body.useAdaptiveTargets === 'boolean') {
    patch.useAdaptiveTargets = body.useAdaptiveTargets;
  }
  if (body.targetMode === 'technical' || body.targetMode === 'percentage') {
    patch.targetMode = body.targetMode;
    patch.useAdaptiveTargets = body.targetMode === 'technical';
  }
  if (typeof body.useMakerLimitExit === 'boolean') {
    patch.useMakerLimitExit = body.useMakerLimitExit;
  }
  if (typeof body.trailingTakeProfitEnabled === 'boolean') {
    patch.trailingTakeProfitEnabled = body.trailingTakeProfitEnabled;
  }
  if (body.trailingTakeProfitPullbackPct !== undefined) {
    const val = Number(body.trailingTakeProfitPullbackPct);
    if (!Number.isFinite(val) || val < 0.15 || val > 5) {
      res.status(400).json({ ok: false, error: 'trailingTakeProfitPullbackPct must be 0.15..5' });
      return;
    }
    patch.trailingTakeProfitPullbackPct = Number(val.toFixed(2));
  }
  if (typeof body.smartDcaEnabled === 'boolean') {
    patch.smartDcaEnabled = body.smartDcaEnabled;
  }
  if (body.smartDcaTriggerPct !== undefined) {
    const val = Number(body.smartDcaTriggerPct);
    if (!Number.isFinite(val) || val < 2 || val > 25) {
      res.status(400).json({ ok: false, error: 'smartDcaTriggerPct must be 2..25' });
      return;
    }
    patch.smartDcaTriggerPct = Number(val.toFixed(1));
  }
  if (body.smartDcaMaxAdds !== undefined) {
    const val = Math.round(Number(body.smartDcaMaxAdds));
    if (!Number.isFinite(val) || val < 0 || val > 3) {
      res.status(400).json({ ok: false, error: 'smartDcaMaxAdds must be 0..3' });
      return;
    }
    patch.smartDcaMaxAdds = val;
  }
  if (typeof body.preExecOrderbookGuardEnabled === 'boolean') {
    patch.preExecOrderbookGuardEnabled = body.preExecOrderbookGuardEnabled;
  }
  if (body.lossCooldownMinutes !== undefined) {
    const val = Math.round(Number(body.lossCooldownMinutes));
    if (!Number.isFinite(val) || val < 0 || val > 120) {
      res.status(400).json({ ok: false, error: 'lossCooldownMinutes must be 0..120' });
      return;
    }
    patch.lossCooldownMinutes = val;
  }
  const currentPortfolio = platformStore.getPaperPortfolio();
  if (typeof body.pinnedScalpEnabled === 'boolean') {
    patch.pinnedScalpEnabled = body.pinnedScalpEnabled;
  }
  if (typeof body.pinnedScalpAutoRotate === 'boolean') {
    patch.pinnedScalpAutoRotate = body.pinnedScalpAutoRotate;
  }
  if (body.pinnedScalpSymbol !== undefined) {
    const rawSym = String(body.pinnedScalpSymbol || '').trim();
    const autoSelectActive =
      (patch.pinnedScalpAutoRotate ?? currentPortfolio.config.pinnedScalpAutoRotate) !== false;
    if (!rawSym) {
      patch.pinnedScalpSymbol = '';
      if (!autoSelectActive) {
        patch.pinnedScalpEnabled = false;
      }
    } else {
      const normalized = normalizeUsdtSymbol(rawSym);
      if (!normalized) {
        res.status(400).json({ ok: false, error: 'Invalid USDT symbol for pinned scalping (e.g. SOLUSDT)' });
        return;
      }
      patch.pinnedScalpSymbol = normalized;
    }
  }
  if (body.pinnedScalpProfitPct !== undefined) {
    const val = Number(body.pinnedScalpProfitPct);
    if (!Number.isFinite(val) || val < 0.25 || val > 20) {
      res.status(400).json({ ok: false, error: 'pinnedScalpProfitPct must be 0.25..20' });
      return;
    }
    patch.pinnedScalpProfitPct = Number(val.toFixed(2));
  }
  if (body.dailyProfitTargetUsd !== undefined) {
    const val = Number(body.dailyProfitTargetUsd);
    if (!Number.isFinite(val) || val < 0 || val > 50_000) {
      res.status(400).json({ ok: false, error: 'dailyProfitTargetUsd must be 0..50,000' });
      return;
    }
    patch.dailyProfitTargetUsd = Number(val.toFixed(2));
  }
  if (body.maxConsecutiveLosses !== undefined) {
    const val = Math.round(Number(body.maxConsecutiveLosses));
    if (!Number.isFinite(val) || val < 0 || val > 10) {
      res.status(400).json({ ok: false, error: 'maxConsecutiveLosses must be 0..10' });
      return;
    }
    patch.maxConsecutiveLosses = val;
  }
  if (body.stagnantExitMinutes !== undefined) {
    const val = Math.round(Number(body.stagnantExitMinutes));
    if (!Number.isFinite(val) || val < 0 || val > 720) {
      res.status(400).json({ ok: false, error: 'stagnantExitMinutes must be 0..720' });
      return;
    }
    patch.stagnantExitMinutes = val;
  }
  if (typeof body.makerEntryChaseEnabled === 'boolean') {
    patch.makerEntryChaseEnabled = body.makerEntryChaseEnabled;
  }
  if (typeof body.dynamicSizingEnabled === 'boolean') {
    patch.dynamicSizingEnabled = body.dynamicSizingEnabled;
  }
  if (typeof body.prioritizeVerifiedSignals === 'boolean') {
    patch.prioritizeVerifiedSignals = body.prioritizeVerifiedSignals;
  }
  if (typeof body.enforceTargetProfitForSignals === 'boolean') {
    patch.enforceTargetProfitForSignals = body.enforceTargetProfitForSignals;
  }
  if (typeof body.earlyMomentumEntryEnabled === 'boolean') {
    patch.earlyMomentumEntryEnabled = body.earlyMomentumEntryEnabled;
  }
  if (typeof body.trendPullbackScalperEnabled === 'boolean') {
    patch.trendPullbackScalperEnabled = body.trendPullbackScalperEnabled;
  }
  if (body.trendPullbackTargetPct === 1 || body.trendPullbackTargetPct === 2) {
    patch.trendPullbackTargetPct = body.trendPullbackTargetPct;
  }
  if (patch.trendPullbackScalperEnabled === true) {
    patch.smartDcaEnabled = false;
    patch.maxOpenPositions = 1;
    patch.stopLossEnabled = true;
    patch.targetProfitPct =
      patch.trendPullbackTargetPct ??
      (currentPortfolio.config.trendPullbackTargetPct === 2 ? 2 : 1);
  } else if (patch.trendPullbackScalperEnabled === false) {
    patch.stopLossEnabled = false;
  }

  const nextExecutionMode = patch.executionMode ?? currentPortfolio.config.executionMode ?? 'paper';
  const nextAutoEnabled =
    patch.autoTradingEnabled !== undefined
      ? patch.autoTradingEnabled
      : currentPortfolio.config.autoTradingEnabled;
  const nextPinnedEnabled =
    patch.pinnedScalpEnabled !== undefined
      ? patch.pinnedScalpEnabled
      : currentPortfolio.config.pinnedScalpEnabled;
  const startingAutoExecution =
    Boolean(nextAutoEnabled) &&
    (patch.autoTradingEnabled === true ||
      patch.pinnedScalpEnabled === true ||
      patch.executionMode === 'live_binance');

  if (startingAutoExecution) {
    const configuredPosSize = patch.positionSizeUsd ?? currentPortfolio.config.positionSizeUsd ?? 100;
    const nextMaxSingleOrderUsd = patch.maxSingleOrderUsd ?? currentPortfolio.config.maxSingleOrderUsd ?? 250;

    if (nextExecutionMode === 'live_binance') {
      const acctStatus = binanceSpotTrader.isConfigured()
        ? await binanceSpotTrader.getStatus(true)
        : { configured: false, canTrade: false, usdtFreeBalance: null, error: null };
      cacheBinanceAcctStatus(acctStatus);
      const adapted = resolveAdaptiveOrderSizeForBalance({
        configuredOrderUsd: configuredPosSize,
        maxSingleOrderUsd: nextMaxSingleOrderUsd,
        availableBalanceUsd: acctStatus.usdtFreeBalance,
      });
      if (adapted.clampedToBalance && patch.positionSizeUsd === undefined) {
        patch.positionSizeUsd = adapted.effectiveOrderUsd;
      }
      const gate = validateAutoTradingBalanceGate({
        executionMode: 'live_binance',
        positionSizeUsd: adapted.effectiveOrderUsd,
        maxSingleOrderUsd: nextMaxSingleOrderUsd,
        paperCashBalanceUsd: currentPortfolio.cashBalanceUsd,
        binanceConfigured: acctStatus.configured,
        binanceCanTrade: acctStatus.canTrade,
        binanceUsdtFreeBalance: acctStatus.usdtFreeBalance,
      });
      if (!gate.ok) {
        res.status(400).json({
          ok: false,
          error: acctStatus.error && !acctStatus.canTrade ? acctStatus.error : gate.reasonAr,
        });
        return;
      }
    } else {
      const adapted = resolveAdaptiveOrderSizeForBalance({
        configuredOrderUsd: configuredPosSize,
        maxSingleOrderUsd: nextMaxSingleOrderUsd,
        availableBalanceUsd: currentPortfolio.cashBalanceUsd,
      });
      if (adapted.clampedToBalance && patch.positionSizeUsd === undefined) {
        patch.positionSizeUsd = adapted.effectiveOrderUsd;
      }
      const gate = validateAutoTradingBalanceGate({
        executionMode: 'paper',
        positionSizeUsd: adapted.effectiveOrderUsd,
        maxSingleOrderUsd: nextMaxSingleOrderUsd,
        paperCashBalanceUsd: currentPortfolio.cashBalanceUsd,
      });
      if (!gate.ok) {
        res.status(400).json({
          ok: false,
          error: gate.reasonAr,
        });
        return;
      }
    }
  }

  if (
    nextPinnedEnabled &&
    (patch.pinnedScalpAutoRotate ?? currentPortfolio.config.pinnedScalpAutoRotate) !== false &&
    scannerRunner.getResults().length > 0
  ) {
    const openSymbols = new Set(
      currentPortfolio.positions.filter((p) => isPaperPositionOpen(p.status)).map((p) => p.symbol)
    );
    const hasOpenPinned =
      currentPortfolio.config.pinnedScalpSymbol &&
      openSymbols.has(currentPortfolio.config.pinnedScalpSymbol);
    if (!hasOpenPinned && (!patch.pinnedScalpSymbol || patch.pinnedScalpEnabled === true)) {
      const smartCandidate = selectSmartAutoScalpCandidate(scannerRunner.getResults(), {
        feePct: patch.feePct ?? currentPortfolio.config.feePct,
        minScore: patch.minEntryScore ?? currentPortfolio.config.minEntryScore ?? 64,
        targetProfitPct:
          patch.pinnedScalpProfitPct ?? currentPortfolio.config.pinnedScalpProfitPct ?? 1.2,
        openSymbols,
        btcRegime: scannerRunner.getBtcRegime(),
        respectBtcGuard:
          (patch.respectBtcGuard ?? currentPortfolio.config.respectBtcGuard) !== false,
      });
      if (smartCandidate) {
        patch.pinnedScalpSymbol = smartCandidate.symbol;
      } else if (!patch.pinnedScalpSymbol) {
        patch.pinnedScalpSymbol = '';
      }
    }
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

  if (
    patch.autoTradingEnabled === true ||
    patch.autoStrategyMode ||
    patch.minEntryScore !== undefined ||
    patch.pinnedScalpEnabled === true ||
    patch.pinnedScalpSymbol !== undefined ||
    patch.pinnedScalpProfitPct !== undefined ||
    patch.pinnedScalpAutoRotate !== undefined ||
    patch.positionSizeUsd !== undefined
  ) {
    void scannerRunner.runScan().catch(() => {});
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
    Number.isFinite(starting) && starting >= 10 && starting <= 1_000_000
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
app.get('/api/whales/overview', ...requireScannerReader, (_req, res) => {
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
app.get('/api/whales/inspect', ...requireScannerReader, async (req, res) => {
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

// Telegram Bot Discovery (returns public @username & recent authorized chats for admin; redacted for members)
app.get('/api/telegram/bot-info', ...requireScannerReader, async (req: AuthenticatedRequest, res) => {
  const isAdmin = req.authUser?.role === 'admin';
  const discovery = await telegramService.getBotDiscovery();
  if (!isAdmin) {
    res.json({
      ok: discovery.ok,
      tokenConfigured: discovery.tokenConfigured,
      tokenSource: 'none',
      tokenMasked: null,
      botUsername: discovery.botUsername,
      botName: discovery.botName,
      botUrl: discovery.botUrl,
      detectedChats: [],
    });
    return;
  }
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
    importanceTier: 'elite',
    importanceLabelAr: 'أهمية قصوى · نخبة (6/8 استراتيجيات)',
    importanceLabelEn: 'ELITE IMPORTANCE (6/8 Engines)',
    opportunityGradeAr: 'فرصة ذهبية عالية السيولة (87% اعتمادية)',
    opportunityGradeEn: 'Elite High-Liquidity Setup (87% Rel)',
    quoteVolumeUsd: 425_000_000,
    adviceAr: 'ادخل الآن — فرصة جاهزة ومؤكدة للقنص',
    adviceEn: 'Enter Now — Sniper Ready',
    entryWindowTextAr: 'متبقي 3د 20ث (5m) · ضمن الدخول (+0.24%)',
    entryWindowTextEn: '3m 20s left (5m) · In Entry Zone (+0.24%)',
    detectedAtMs: Date.now() - 45_000,
  };
}

app.get('/api/telegram/preview-card', ...requireScannerReader, (req, res) => {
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
app.post('/api/telegram/preview-text', ...requireScannerReader, (req, res) => {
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
app.post('/api/telegram/send-symbol', ...requireScannerAdmin, async (req, res) => {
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
app.post('/api/telegram/test', ...requireScannerAdmin, async (req, res) => {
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
app.post('/api/telegram/dispatch-now', ...requireScannerAdmin, async (req, res) => {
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

// Trigger hourly or daily performance digest to Telegram
app.post('/api/telegram/send-digest', ...requireScannerAdmin, async (req, res) => {
  const digestType = req.body?.digestType === 'daily' ? 'daily' : 'hourly';
  const result = await telegramService.sendHourlyDailyPerformanceDigestToTelegram(digestType);
  res.status(result.ok ? 200 : 400).json(result);
});

// Empirical Probability Calibration endpoint (live outcomes & optional historical check)
app.get('/api/calibration', ...requireScannerReader, (_req, res) => {
  const outcomes = storage.getTrackedSignals();
  const report = buildCalibrationFromTrackedOutcomes(outcomes);
  res.json({ ok: true, calibration: report });
});

// Historical Backtest endpoint (uses real closed Binance Klines)
app.post('/api/backtest', ...requireScannerReader, async (req, res) => {
  const body = req.body as Partial<BacktestConfig> | undefined;
  const symbol = String(body?.symbol || 'BTCUSDT').toUpperCase();
  const timeframe = String(body?.timeframe || '1h');
  const strategy = body?.strategy || 'earlyDetection';
  const requestedConfirmTimeframe =
    strategy === 'earlyDetection' && body?.confirmTimeframe
      ? String(body.confirmTimeframe)
      : undefined;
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

  if (
    !isValidSymbol(symbol) ||
    !isValidTimeframe(timeframe) ||
    (requestedConfirmTimeframe !== undefined &&
      (!isValidTimeframe(requestedConfirmTimeframe) ||
        getTimeframeDurationMs(requestedConfirmTimeframe) <= getTimeframeDurationMs(timeframe)))
  ) {
    res.status(400).json({ error: 'Invalid symbol, timeframe, or higher-timeframe confirmation' });
    return;
  }

  try {
    const confirmTimeframe = requestedConfirmTimeframe as Timeframe | undefined;
    const confirmLookback = confirmTimeframe
      ? Math.min(
          1000,
          Math.max(
            230,
            Math.ceil(
              (lookbackBars * getTimeframeDurationMs(timeframe)) /
                getTimeframeDurationMs(confirmTimeframe)
            ) + 130
          )
        )
      : 0;
    const [candles, confirmationCandles] = await Promise.all([
      binanceService.getClosedKlines(symbol, timeframe, lookbackBars),
      confirmTimeframe
        ? binanceService.getClosedKlines(symbol, confirmTimeframe, confirmLookback)
        : Promise.resolve(undefined),
    ]);
    if (candles.length < 90) {
      res.status(400).json({
        error: 'Not enough closed historical candles returned for backtest',
      });
      return;
    }
    if (
      confirmTimeframe &&
      (confirmationCandles?.length ?? 0) < getBacktestWarmupBars('earlyDetection', confirmTimeframe)
    ) {
      res.status(400).json({
        error: 'Not enough closed higher-timeframe candles for Early Detection confirmation',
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
        confirmTimeframe,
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
      settings.explosionConfig,
      confirmationCandles
    );

    res.json({ ok: true, summary, candles });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Backtest failed fetching Binance data',
    });
  }
});

// ============================================================
// SCALPINGDZ — QUANT INTELLIGENCE (Protected Admin API)
// ============================================================

const VALID_LAB_STRATEGIES = new Set<string>([
  'earlyDetection',
  'scalpingExplosion',
  'preExplosion',
  'preBreakout',
  'scalping',
  'momentum',
  'breakout',
  'explosion',
]);

app.get('/api/quant/overview', ...requireScannerReader, (req: AuthenticatedRequest, res) => {
  const isAdmin = req.authUser?.role === 'admin';
  const results = scannerRunner.getResults();
  const btcRegime = scannerRunner.getBtcRegime();
  const settings = storage.getSettings();
  const portfolio = platformStore.getPaperPortfolio();
  const trackedSignals = storage.getTrackedSignals();
  const quantDb = storage.getQuantIntelligence();

  const ledger = buildUnifiedPerformanceLedger({
    trackedSignals,
    paperPositions: isAdmin ? portfolio.positions : [],
  });

  const adaptiveState = evaluateAdaptiveIntelligence({
    ledger,
    experiments: quantDb.experiments,
    currentWeights: settings.preExplosionWeights ?? DEFAULT_PRE_EXPLOSION_WEIGHTS,
    currentMinEntryScore: portfolio.config.minEntryScore ?? 64,
    prevState: quantDb.adaptiveState,
  });

  const safeAdaptiveState = isAdmin
    ? adaptiveState
    : {
        ...adaptiveState,
        auditTrail: adaptiveState.auditTrail.map((a) => ({
          ...a,
          actor: 'system',
        })),
      };

  const earlyOpportunities = huntEarlyOpportunities({
    results,
    ledger,
    btcRegime,
    adaptiveState: safeAdaptiveState,
    limit: 50,
  });

  const requestedSymbol =
    typeof req.query.symbol === 'string' && isValidSymbol(req.query.symbol)
      ? req.query.symbol.trim().toUpperCase()
      : undefined;

  const ranked = [...results].sort(compareSignalsDescending);
  const targetCoin =
    (requestedSymbol ? results.find((r) => r.symbol === requestedSymbol) : undefined) ||
    ranked[0] ||
    null;

  const selectedFiveQuestions = targetCoin
    ? answerFiveTradeQuestions({
        coin: targetCoin,
        allResults: results,
        ledger,
        btcRegime,
        adaptiveState: safeAdaptiveState,
      })
    : null;

  res.json({
    ok: true,
    ledger,
    earlyOpportunities,
    selectedFiveQuestions,
    experiments: quantDb.experiments,
    adaptiveState: safeAdaptiveState,
    currentWeights: settings.preExplosionWeights ?? DEFAULT_PRE_EXPLOSION_WEIGHTS,
    currentMinEntryScore: isAdmin ? (portfolio.config.minEntryScore ?? 64) : 64,
  });
});

app.post('/api/quant/strategy-lab/run', ...requireScannerAdmin, async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const symbol = String(body.symbol || 'SOLUSDT').trim().toUpperCase();
  const timeframe = String(body.timeframe || '15m').trim();
  const rawStrategy = String(body.strategy || 'preExplosion').trim();
  const hypothesisName = String(body.hypothesisName || '').trim().slice(0, 80);
  const lookbackBars = Math.min(800, Math.max(150, Number(body.lookbackBars) || 360));
  const baselineMinScore = Math.min(92, Math.max(45, Number(body.baselineMinScore) || 70));
  const candidateMinScore = Math.min(95, Math.max(45, Number(body.candidateMinScore) || 76));
  const candidateHoldingBars = Math.min(48, Math.max(2, Number(body.candidateHoldingBars) || 10));
  const candidateSlPct =
    typeof body.candidateSlPct === 'number' && Number.isFinite(body.candidateSlPct) && body.candidateSlPct > 0
      ? Math.min(20, Math.max(0.5, body.candidateSlPct))
      : undefined;
  const candidateTpPct =
    typeof body.candidateTpPct === 'number' && Number.isFinite(body.candidateTpPct) && body.candidateTpPct > 0
      ? Math.min(40, Math.max(0.8, body.candidateTpPct))
      : undefined;

  if (!isValidSymbol(symbol) || !isValidTimeframe(timeframe) || !VALID_LAB_STRATEGIES.has(rawStrategy)) {
    res.status(400).json({ ok: false, error: 'Invalid symbol, timeframe, or strategy parameter' });
    return;
  }

  try {
    const candles = await binanceService.getClosedKlines(symbol, timeframe, lookbackBars);
    if (candles.length < 100) {
      res.status(400).json({ ok: false, error: 'Insufficient historical closed candles for lab run' });
      return;
    }
    const settings = storage.getSettings();
    const experiment = runStrategyLabExperiment({
      candles,
      symbol,
      timeframe,
      strategy: rawStrategy as BacktestStrategyId,
      hypothesisName: hypothesisName || `${symbol} ${rawStrategy} (${timeframe})`,
      baselineMinScore,
      candidateMinScore,
      candidateHoldingBars,
      candidateSlPct,
      candidateTpPct,
      explosionConfig: settings.explosionConfig,
    });

    const nextDb = storage.addQuantExperiment(experiment);
    res.json({
      ok: true,
      experiment,
      experiments: nextDb.experiments,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Strategy Lab execution failed',
    });
  }
});

app.post('/api/quant/adaptive/apply', ...requireScannerAdmin, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const actor = authReq.authUser?.username || authReq.authUser?.email || 'admin';
  const settings = storage.getSettings();
  const portfolio = platformStore.getPaperPortfolio();
  const quantDb = storage.getQuantIntelligence();
  const ledger = buildUnifiedPerformanceLedger({
    trackedSignals: storage.getTrackedSignals(),
    paperPositions: portfolio.positions,
  });

  const evaluated = evaluateAdaptiveIntelligence({
    ledger,
    experiments: quantDb.experiments,
    currentWeights: settings.preExplosionWeights ?? DEFAULT_PRE_EXPLOSION_WEIGHTS,
    currentMinEntryScore: portfolio.config.minEntryScore ?? 64,
    prevState: quantDb.adaptiveState,
  });

  const applied = applyAdaptiveRecommendations({
    state: evaluated,
    currentWeights: settings.preExplosionWeights ?? DEFAULT_PRE_EXPLOSION_WEIGHTS,
    currentMinEntryScore: portfolio.config.minEntryScore ?? 64,
    actor,
  });

  const updatedSettings = storage.updateSettings({
    preExplosionWeights: applied.nextWeights,
  });
  const updatedPortfolio = platformStore.updatePaperConfig({
    minEntryScore: applied.nextMinEntryScore,
  });
  const updatedDb = storage.updateAdaptiveState(applied.nextState);

  res.json({
    ok: true,
    appliedCount: applied.appliedCount,
    adaptiveState: updatedDb.adaptiveState,
    currentWeights: updatedSettings.preExplosionWeights,
    currentMinEntryScore: updatedPortfolio.config.minEntryScore,
  });
});

app.post('/api/quant/adaptive/reset', ...requireScannerAdmin, (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const actor = authReq.authUser?.username || authReq.authUser?.email || 'admin';
  const quantDb = storage.getQuantIntelligence();
  const reset = resetAdaptiveToBaseline({
    prevState: quantDb.adaptiveState,
    actor,
  });

  const updatedSettings = storage.updateSettings({
    preExplosionWeights: reset.baselineWeights,
  });
  const updatedPortfolio = platformStore.updatePaperConfig({
    minEntryScore: reset.baselineMinEntryScore,
  });
  const updatedDb = storage.updateAdaptiveState(reset.nextState);

  res.json({
    ok: true,
    adaptiveState: updatedDb.adaptiveState,
    currentWeights: updatedSettings.preExplosionWeights,
    currentMinEntryScore: updatedPortfolio.config.minEntryScore,
  });
});

// Fallback JSON 404 for unmatched /api routes so they never hit Vite/HTML SPA fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'API route not found' });
});

// Vite dev middleware or static production assets
async function bootstrap() {
  await ensurePlatformReady();
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd && !isVercelEnv && fs.existsSync(path.resolve(process.cwd(), 'vite.config.ts'))) {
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

    const viteModuleName = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ viteModuleName);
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
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  if (isVercelEnv) {
    return;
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

if (!isVercelEnv) {
  bootstrap().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
} else {
  const distPath = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

export { app };
export default app;
