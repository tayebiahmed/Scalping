import {
  applyBtcGuardToPreExplosion,
  evaluateBtcRegimeGuard,
} from '../src/engine/btcGuard.ts';
import { calcIndicators } from '../src/engine/indicators.ts';
import { evaluateSignalMilestoneStep } from '../src/engine/outcomes.ts';
import {
  evaluatePaperPortfolioTick,
  isPaperPositionOpen,
} from '../src/engine/paperTrading.ts';
import { evaluatePreExplosionEngine } from '../src/engine/preExplosion.ts';
import {
  computeAdaptiveSpotExitLevels,
  evaluateAnalysisAdvice,
  evaluateQueuedAutoOpportunities,
  evaluateSmartConditionalDca,
  evaluateStagnantPositionExit,
  extractTopStrategyOpportunities,
  selectBestSuggestedScalpRotationTarget,
  selectSingleStrongestSpotOpportunity,
} from '../src/engine/scalpingAuto.ts';
import {
  compareSignalsDescending,
  computeSignalReliability,
  computeUnifiedScore,
  getSetupGlowTier,
} from '../src/engine/scoring.ts';
import { getCandleRemainingInfo } from '../src/utils/format.ts';
import { analyzeOrderBookDepth } from '../src/engine/whales.ts';
import {
  buildTimeframeBiasRow,
  computeEntryProximity,
  computeSignalLadderState,
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateIgnitionConfluence,
  evaluateInvestmentOutlook,
  evaluateMomentum,
  evaluateMultiTimeframe,
  evaluatePreBreakout,
  evaluatePumpCandidate,
  evaluateScalping,
  evaluateScalpingExplosion,
} from '../src/engine/strategies.ts';
import { evaluateTrendPullback } from '../src/engine/strategies/trendPullbackScalper.ts';
import { evaluateMomentumConfirmation } from '../src/engine/momentumConfirmationStrategy.ts';
import {
  evaluateCoinProInsights,
  mergeUnifiedStrategyRegistry,
} from '../src/engine/proInsights.ts';
import type {
  BinanceTicker24h,
  BtcRegimeSnapshot,
  Candle,
  IndicatorSnapshot,
  IntelligentRotationLog,
  PaperTradePosition,
  ScannerSettings,
  Timeframe,
  TimeframeBiasRow,
  UnifiedScanResult,
} from '../src/engine/types.ts';
import { binanceService } from './binanceService.ts';
import { binanceSpotTrader } from './binanceSpotTrader.ts';
import { platformStore } from './platformStore.ts';
import { storage } from './storage.ts';
import { telegramService, type TelegramAlertPayload } from './telegramService.ts';

const liveCloseInFlight = new Set<string>();
const liveCloseCooldown = new Map<string, number>();

function buildTelegramOpportunityMeta(
  r: UnifiedScanResult,
  timeframe: Timeframe,
  nowMs = Date.now(),
  forceWarning = false
): Pick<
  TelegramAlertPayload,
  | 'importanceTier'
  | 'importanceLabelAr'
  | 'importanceLabelEn'
  | 'opportunityGradeAr'
  | 'opportunityGradeEn'
  | 'quoteVolumeUsd'
  | 'adviceAr'
  | 'adviceEn'
  | 'entryWindowTextAr'
  | 'entryWindowTextEn'
  | 'detectedAtMs'
> {
  const isHazard =
    forceWarning ||
    r.riskLevel === 'high' ||
    r.ignition.stage === 'late_chasing' ||
    r.earlyDetection.classification === 'Failed Breakout';
  const glowTier = getSetupGlowTier(r);
  const aligned = r.ignition.alignedStrategiesCount ?? 0;
  const totalStrats = r.ignition.totalStrategies || 8;
  const rel = r.reliabilityScore ?? r.totalScore;
  const squeezeTight = r.primaryIndicators.bollinger.widthPercentile <= 25;
  const highLiquidity = r.quoteVolume >= 25_000_000;
  const healthyFlow = r.ignition.takerBuyPct >= 56;

  let importanceTier: 'elite' | 'verified' | 'standard' | 'warning' = 'standard';
  if (isHazard) {
    importanceTier = 'warning';
  } else if (
    glowTier === 'elite' ||
    aligned >= 5 ||
    (rel >= 76 && r.totalScore >= 82 && healthyFlow)
  ) {
    importanceTier = 'elite';
  } else if (
    glowTier === 'verified' ||
    aligned >= 3 ||
    rel >= 65 ||
    r.preExplosion?.lifecycle.stage === 'Pre-Breakout' ||
    r.pumpCandidate?.stage === 'imminent_pump_setup'
  ) {
    importanceTier = 'verified';
  }

  const importanceLabelAr =
    importanceTier === 'elite'
      ? `أهمية قصوى · نخبة (${aligned}/${totalStrats} استراتيجيات)`
      : importanceTier === 'verified'
        ? `أهمية عالية · موثوقة (${aligned}/${totalStrats} استراتيجيات)`
        : importanceTier === 'warning'
          ? 'تحذير فني · تجنب المطاردة'
          : `أهمية متوسطة · متابعة (${aligned}/${totalStrats})`;
  const importanceLabelEn =
    importanceTier === 'elite'
      ? `ELITE IMPORTANCE (${aligned}/${totalStrats} Engines)`
      : importanceTier === 'verified'
        ? `HIGH IMPORTANCE (${aligned}/${totalStrats} Engines)`
        : importanceTier === 'warning'
          ? 'RISK WARNING · HOLD'
          : `WATCH PRIORITY (${aligned}/${totalStrats})`;

  let opportunityGradeAr = 'مركز الفرص: مرشح متابعة فنية';
  let opportunityGradeEn = 'Opportunity Intel: Technical Watch';
  if (isHazard) {
    opportunityGradeAr = 'مركز الفرص: مخاطر كسر كاذب أو تضخم سعري';
    opportunityGradeEn = 'Opportunity Intel: Overextended / False Break Risk';
  } else if (r.pumpCandidate?.stage === 'imminent_pump_setup') {
    opportunityGradeAr = `تهيؤ انفجار وشيك · سيولة ${highLiquidity ? 'عميقة' : 'نشطة'}`;
    opportunityGradeEn = `Imminent Pump Setup · ${highLiquidity ? 'Deep' : 'Active'} Liquidity`;
  } else if (r.preExplosion?.lifecycle.stage === 'Pre-Breakout' && squeezeTight) {
    opportunityGradeAr = 'ضغط انفجاري مكتوم + تجميع سيولة ذكي';
    opportunityGradeEn = 'Tight BB Squeeze + Smart Accumulation';
  } else if (importanceTier === 'elite') {
    opportunityGradeAr = highLiquidity
      ? `فرصة ذهبية عالية السيولة (${rel}% اعتمادية)`
      : `فرصة نخبة مؤكدة (${rel}% اعتمادية)`;
    opportunityGradeEn = highLiquidity
      ? `Elite High-Liquidity Setup (${rel}% Rel)`
      : `Elite Confirmed Setup (${rel}% Rel)`;
  } else if (importanceTier === 'verified') {
    opportunityGradeAr = healthyFlow
      ? 'زخم شراء صافي وتوافق متعدد الأطر'
      : 'فرصة موثوقة قيد التأكيد';
    opportunityGradeEn = healthyFlow
      ? 'Net Taker Buy Flow + MTF Aligned'
      : 'Verified Developing Setup';
  }

  const advice = evaluateAnalysisAdvice(
    r,
    !isHazard && (importanceTier === 'elite' || (rel >= 74 && r.ignition.stage === 'ignition_entry'))
  );
  const candleAr = getCandleRemainingInfo(timeframe, nowMs, 'ar');
  const candleEn = getCandleRemainingInfo(timeframe, nowMs, 'en');
  const entryWindowTextAr = r.ignition.entryProximityAr
    ? `${candleAr.text} (${timeframe}) · ${r.ignition.entryProximityAr}`
    : `${candleAr.text} لإغلاق شمعة ${timeframe}`;
  const entryWindowTextEn = r.ignition.entryProximityEn
    ? `${candleEn.text} (${timeframe}) · ${r.ignition.entryProximityEn}`
    : `${candleEn.text} on ${timeframe} candle`;

  return {
    importanceTier,
    importanceLabelAr,
    importanceLabelEn,
    opportunityGradeAr,
    opportunityGradeEn,
    quoteVolumeUsd: r.quoteVolume,
    adviceAr: advice.textAr,
    adviceEn: advice.textEn,
    entryWindowTextAr,
    entryWindowTextEn,
    detectedAtMs: r.updatedAt || nowMs,
  };
}

export interface ScanProgressState {
  running: boolean;
  scanned: number;
  total: number;
  startedAt: number | null;
  lastCompletedAt: number | null;
  lastDurationMs: number | null;
  lastError: string | null;
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<void>
): Promise<void> {
  let idx = 0;
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      await fn(items[current], current);
    }
  });
  await Promise.all(workers);
}

export function shouldBlockStaleTelegramAlert(
  lastTickerUpdateAt: number | null,
  now = Date.now(),
  maxAgeMs = 180_000
): boolean {
  if (lastTickerUpdateAt === null) return true;
  return now - lastTickerUpdateAt > maxAgeMs;
}

export class ScannerRunner {
  private results: UnifiedScanResult[] = [];
  private btcRegime: BtcRegimeSnapshot | null = null;
  private previousEarlyClass = new Map<string, string>();
  private previousLifecycleStage = new Map<string, string>();
  private progress: ScanProgressState = {
    running: false,
    scanned: 0,
    total: 0,
    startedAt: null,
    lastCompletedAt: null,
    lastDurationMs: null,
    lastError: null,
  };
  private abortScanFlag = false;
  private scanListeners = new Set<() => void>();
  private outcomeListeners = new Set<() => void>();
  private paperListeners = new Set<() => void>();
  private pinnedRotateListeners = new Set<
    (event: { fromSymbol: string; toSymbol: string; score: number; profitUsd: number }) => void
  >();
  private generalHarvestListeners = new Set<
    (event: {
      fromSymbol: string;
      nextSymbol: string | null;
      nextScore: number | null;
      nextStrategyAr: string | null;
      profitUsd: number;
    }) => void
  >();
  private telegramSignalDispatchedListeners = new Set<(symbol: string) => void>();
  private lastOutcomeEvalAt = 0;
  private lastReconcileAt = 0;
  private lastDcaEvalAt = 0;
  private lastStagnantEvalAt = 0;
  private lastReconcileNote: string | null = null;
  private dcaCooldown = new Map<string, number>();
  private limitSellRetryCooldown = new Map<string, number>();
  private outcomeEvalBusy = false;
  private cachedSymbolCandles = new Map<
    string,
    { scalp: Candle[]; primary: Candle[] }
  >();

  getReconciliationSummary(): { lastReconcileAt: number | null; lastReconcileNote: string | null } {
    return {
      lastReconcileAt: this.lastReconcileAt || null,
      lastReconcileNote: this.lastReconcileNote,
    };
  }

  onScanComplete(listener: () => void): () => void {
    this.scanListeners.add(listener);
    return () => {
      this.scanListeners.delete(listener);
    };
  }

  getBtcRegime(): BtcRegimeSnapshot | null {
    return this.btcRegime ? { ...this.btcRegime } : null;
  }

  onPaperUpdate(listener: () => void): () => void {
    this.paperListeners.add(listener);
    return () => {
      this.paperListeners.delete(listener);
    };
  }

  onPinnedScalpRotated(
    listener: (event: { fromSymbol: string; toSymbol: string; score: number; profitUsd: number }) => void
  ): () => void {
    this.pinnedRotateListeners.add(listener);
    return () => {
      this.pinnedRotateListeners.delete(listener);
    };
  }

  onGeneralAutoProfitHarvest(
    listener: (event: {
      fromSymbol: string;
      nextSymbol: string | null;
      nextScore: number | null;
      nextStrategyAr: string | null;
      profitUsd: number;
    }) => void
  ): () => void {
    this.generalHarvestListeners.add(listener);
    return () => {
      this.generalHarvestListeners.delete(listener);
    };
  }

  onTelegramSignalDispatched(listener: (symbol: string) => void): () => void {
    this.telegramSignalDispatchedListeners.add(listener);
    return () => {
      this.telegramSignalDispatchedListeners.delete(listener);
    };
  }

  private maybeTriggerGeneralAutoRehuntAfterProfit(closedPos: PaperTradePosition): void {
    const stageUpper = (closedPos.stageAtEntry || '').toUpperCase();
    if (stageUpper.includes('PINNED_SCALP')) return;
    if (!stageUpper.startsWith('AUTO:') && !stageUpper.startsWith('LIVE:')) return;

    const isProfitHarvest =
      closedPos.status === 'closed_tp3' ||
      (closedPos.status !== 'closed_sl' &&
        closedPos.status !== 'closed_manual' &&
        closedPos.netPnlUsd > 0);
    if (!isProfitHarvest) return;

    const portfolio = platformStore.getPaperPortfolio();
    if (!portfolio.config.autoTradingEnabled || portfolio.config.pinnedScalpEnabled) return;

    const openSymbols = new Set(
      portfolio.positions
        .filter((p) => isPaperPositionOpen(p.status))
        .map((p) => p.symbol)
    );
    const cooldownMap = new Map<string, number>([[closedPos.symbol, Date.now()]]);
    const mode = portfolio.config.autoStrategyMode ?? 'smart_confluence';
    const minScore =
      typeof portfolio.config.minEntryScore === 'number' &&
      Number.isFinite(portfolio.config.minEntryScore)
        ? portfolio.config.minEntryScore
        : 72;

    const nextCandidate = selectSingleStrongestSpotOpportunity(this.results, {
      mode,
      minScore,
      feePct: portfolio.config.feePct,
      openSymbols,
      cooldownLastAtBySymbol: cooldownMap,
      btcRegime: this.btcRegime,
      respectBtcGuard: portfolio.config.respectBtcGuard !== false,
    });

    const nextOpp =
      nextCandidate && nextCandidate.eligibilityState === 'ready' ? nextCandidate : null;

    platformStore.addAuditLog({
      actorUserId: 'system-auto',
      actorUsername: 'auto-spot-engine',
      action: 'general_auto.profit_rehunt',
      targetType: 'paper_portfolio',
      targetId: closedPos.id,
      summary: nextOpp
        ? `Harvested profit on ${closedPos.symbol} ($${closedPos.netPnlUsd.toFixed(2)}); hunting #1 confirmed setup ${nextOpp.symbol} (${nextOpp.strategyLabelEn}, score ${nextOpp.compositeScore})`
        : `Harvested profit on ${closedPos.symbol} ($${closedPos.netPnlUsd.toFixed(2)}); scanning market for next confirmed setup`,
      details: {
        fromSymbol: closedPos.symbol,
        profitUsd: closedPos.netPnlUsd,
        nextSymbol: nextOpp?.symbol ?? null,
        nextScore: nextOpp?.compositeScore ?? null,
        mode,
        targetProfitPct: portfolio.config.targetProfitPct,
      },
      ipHash: 'system',
    });

    for (const fn of this.generalHarvestListeners) {
      try {
        fn({
          fromSymbol: closedPos.symbol,
          nextSymbol: nextOpp?.symbol ?? null,
          nextScore: nextOpp?.compositeScore ?? null,
          nextStrategyAr: nextOpp?.strategyLabelAr ?? null,
          profitUsd: closedPos.netPnlUsd,
        });
      } catch {
        // Ignore listener error
      }
    }
  }

  private lastIntelligentRotationClosedId: string | null = null;

  public maybePerformIntelligentRotation(closedPos: PaperTradePosition): {
    rotated: boolean;
    newAsset: string | null;
    reason: string;
  } {
    const portfolio = platformStore.getPaperPortfolio();
    if (!portfolio.config.intelligentRotationEnabled) {
      return { rotated: false, newAsset: null, reason: 'Intelligent Rotation is disabled' };
    }
    if (portfolio.config.executionMode === 'live_binance') {
      return { rotated: false, newAsset: null, reason: 'Intelligent Rotation operates in Paper simulation only' };
    }

    if (this.lastIntelligentRotationClosedId === closedPos.id) {
      return { rotated: false, newAsset: null, reason: 'Rotation already performed for this closed position' };
    }

    const isProfitHarvest =
      closedPos.status === 'closed_tp3' ||
      (closedPos.status !== 'closed_sl' &&
        closedPos.status !== 'closed_manual' &&
        closedPos.netPnlUsd > 0);

    if (!isProfitHarvest) {
      return { rotated: false, newAsset: null, reason: 'Position did not exit at profit target' };
    }

    this.lastIntelligentRotationClosedId = closedPos.id;

    const openSymbols = new Set(
      portfolio.positions
        .filter((p) => isPaperPositionOpen(p.status))
        .map((p) => p.symbol)
    );
    const mode = portfolio.config.autoStrategyMode ?? 'smart_confluence';
    const minScore =
      typeof portfolio.config.minEntryScore === 'number' &&
      Number.isFinite(portfolio.config.minEntryScore)
        ? portfolio.config.minEntryScore
        : 72;

    const candidates = extractTopStrategyOpportunities(this.results, {
      mode,
      minScore,
      feePct: portfolio.config.feePct,
      openSymbols,
      btcRegime: this.btcRegime,
      respectBtcGuard: portfolio.config.respectBtcGuard !== false,
      nowMs: Date.now(),
      limit: 10,
    });

    const bestCandidate = candidates.find(
      (c) => c.eligibilityState === 'ready' && !openSymbols.has(c.symbol) && c.symbol !== closedPos.symbol
    );

    const now = Date.now();
    const targetProfitPct = portfolio.config.targetProfitPct ?? 2.0;

    if (!bestCandidate) {
      const rotationLog: IntelligentRotationLog = {
        id: `rot-${closedPos.symbol}-${now}`,
        timestamp: now,
        previousAsset: closedPos.symbol,
        newAsset: null,
        profitTargetPct: targetProfitPct,
        realizedPnlUsd: closedPos.netPnlUsd,
        candidateScore: null,
        selectionReason: 'No candidate in Opportunity Intelligence passed all criteria (strategy confluence, liquidity, spread); remaining in cash',
        status: 'waiting_valid_opportunity',
      };

      const updatedLogs = [rotationLog, ...(portfolio.rotationLogs || [])].slice(0, 100);
      platformStore.savePaperPortfolio({
        ...portfolio,
        rotationLogs: updatedLogs,
      });

      platformStore.addAuditLog({
        actorUserId: 'system-auto',
        actorUsername: 'intelligent-rotation-engine',
        action: 'paper_portfolio.intelligent_rotation_none',
        targetType: 'paper_portfolio',
        targetId: closedPos.id,
        summary: `Intelligent Rotation: Target reached on ${closedPos.symbol} (+$${closedPos.netPnlUsd.toFixed(2)}). No Opportunity Intelligence candidate passed validation; remaining in cash.`,
        details: {
          previousAsset: closedPos.symbol,
          profitUsd: closedPos.netPnlUsd,
          profitTargetPct: targetProfitPct,
          timestamp: now,
        },
        ipHash: 'system',
      });
      this.emitPaperUpdate();
      return { rotated: false, newAsset: null, reason: 'No eligible candidate passed validation' };
    }

    const opened = platformStore.openPaperTrade({
      symbol: bestCandidate.symbol,
      baseAsset: bestCandidate.baseAsset,
      timeframe: bestCandidate.timeframe,
      stageAtEntry: `INTEL_ROTATION ${bestCandidate.timeframe}`,
      scoreAtEntry: bestCandidate.compositeScore,
      entryPrice: bestCandidate.entryPrice,
      stopLoss: bestCandidate.stopLoss,
      tp1: bestCandidate.tp1,
      tp2: bestCandidate.tp2,
      tp3: bestCandidate.tp3,
    });

    if (opened.ok && opened.position) {
      const rotationLog: IntelligentRotationLog = {
        id: `rot-${closedPos.symbol}-${bestCandidate.symbol}-${now}`,
        timestamp: now,
        previousAsset: closedPos.symbol,
        newAsset: bestCandidate.symbol,
        profitTargetPct: targetProfitPct,
        realizedPnlUsd: closedPos.netPnlUsd,
        candidateScore: bestCandidate.compositeScore,
        selectionReason: bestCandidate.reasonEn || `${bestCandidate.alignedStrategiesCount} strategies aligned, score ${bestCandidate.compositeScore}`,
        status: 'rotated',
      };

      const currentPortfolio = platformStore.getPaperPortfolio();
      const updatedLogs = [rotationLog, ...(currentPortfolio.rotationLogs || [])].slice(0, 100);
      platformStore.savePaperPortfolio({
        ...currentPortfolio,
        rotationLogs: updatedLogs,
      });

      platformStore.addAuditLog({
        actorUserId: 'system-auto',
        actorUsername: 'intelligent-rotation-engine',
        action: 'paper_portfolio.intelligent_rotation',
        targetType: 'paper_position',
        targetId: opened.position.id,
        summary: `Intelligent Rotation: Rotated from ${closedPos.symbol} to ${bestCandidate.symbol} (Score: ${bestCandidate.compositeScore}/100, Reason: ${bestCandidate.reasonEn}) after profit target reached.`,
        details: {
          previousAsset: closedPos.symbol,
          newAsset: bestCandidate.symbol,
          profitTargetPct: targetProfitPct,
          candidateScore: bestCandidate.compositeScore,
          selectionReason: bestCandidate.reasonEn,
          timestamp: now,
        },
        ipHash: 'system',
      });

      this.emitPaperUpdate();
      void this.recordUnifiedSpotTradeOpened(opened.position, {
        reasonAr: bestCandidate.reasonAr,
        reasonEn: bestCandidate.reasonEn,
      });

      return {
        rotated: true,
        newAsset: bestCandidate.symbol,
        reason: bestCandidate.reasonEn,
      };
    }

    return { rotated: false, newAsset: null, reason: opened.reason || 'Failed to open position' };
  }

  private maybeRotatePinnedScalpAfterProfit(closedPos: PaperTradePosition): void {
    if (!closedPos.stageAtEntry.toUpperCase().includes('PINNED_SCALP')) return;
    const isProfitHarvest =
      closedPos.status === 'closed_tp3' ||
      (closedPos.status !== 'closed_sl' &&
        closedPos.status !== 'closed_manual' &&
        closedPos.netPnlUsd > 0);
    if (!isProfitHarvest) return;

    const portfolio = platformStore.getPaperPortfolio();
    if (!portfolio.config.pinnedScalpEnabled) return;
    if (portfolio.config.pinnedScalpAutoRotate === false) return;

    const openSymbols = new Set(
      portfolio.positions
        .filter((p) => isPaperPositionOpen(p.status))
        .map((p) => p.symbol)
    );
    const nextTarget = selectBestSuggestedScalpRotationTarget(this.results, {
      feePct: portfolio.config.feePct,
      targetProfitPct: portfolio.config.pinnedScalpProfitPct,
      openSymbols,
      btcRegime: this.btcRegime,
      respectBtcGuard: portfolio.config.respectBtcGuard !== false,
    });
    if (!nextTarget) return;

    if (nextTarget.symbol !== portfolio.config.pinnedScalpSymbol) {
      platformStore.updatePaperConfig({ pinnedScalpSymbol: nextTarget.symbol });
    }
    platformStore.addAuditLog({
      actorUserId: 'system-auto',
      actorUsername: 'auto-spot-engine',
      action: 'pinned_scalp.auto_rotate_top',
      targetType: 'paper_portfolio',
      targetId: closedPos.id,
      summary: `Harvested profit on ${closedPos.symbol} ($${closedPos.netPnlUsd.toFixed(2)}); selected #1 suggested coin ${nextTarget.symbol} (score ${nextTarget.scalpScore})`,
      details: {
        fromSymbol: closedPos.symbol,
        toSymbol: nextTarget.symbol,
        scalpScore: nextTarget.scalpScore,
        profitUsd: closedPos.netPnlUsd,
        keptMarginPct: portfolio.config.pinnedScalpProfitPct,
      },
      ipHash: 'system',
    });

    for (const fn of this.pinnedRotateListeners) {
      try {
        fn({
          fromSymbol: closedPos.symbol,
          toSymbol: nextTarget.symbol,
          score: nextTarget.scalpScore,
          profitUsd: closedPos.netPnlUsd,
        });
      } catch {
        // Ignore listener error
      }
    }
  }

  async placeAndPersistMakerLimitSell(pos: PaperTradePosition): Promise<PaperTradePosition> {
    if (pos.executionMode !== 'live_binance' || !isPaperPositionOpen(pos.status)) {
      return pos;
    }
    const cfg = platformStore.getPaperPortfolio().config;
    const isTrendPullback = pos.stageAtEntry.toUpperCase().includes('TREND_PULLBACK');
    const hasMandatorySl = pos.currentStopLoss > 0 && (isTrendPullback || cfg.stopLossEnabled === true);

    // When a mandatory Stop-Loss is present, place a Binance Spot OCO (TP LIMIT_MAKER + SL STOP_LOSS_LIMIT)
    // so both orders coexist on Binance without asset balance lock conflicts, or standalone STOP_LOSS_LIMIT if needed.
    if (hasMandatorySl) {
      if (cfg.useMakerLimitExit !== false && !cfg.trailingTakeProfitEnabled) {
        const ocoRes = await binanceSpotTrader.placeSpotOcoSell(
          pos.symbol,
          pos.baseAsset,
          pos.remainingQty,
          pos.tp1,
          pos.currentStopLoss
        );
        if (ocoRes.ok) {
          const updated = platformStore.setLiveBinanceExitOrder(pos.id, {
            orderId: ocoRes.tpOrderId,
            price: ocoRes.tpPrice,
            slOrderId: ocoRes.slOrderId,
            orderListId: ocoRes.orderListId,
            status: 'NEW',
          });
          platformStore.addAuditLog({
            actorUserId: 'system-auto',
            actorUsername: 'auto-spot-engine',
            action: 'live_binance.oco_sell_placed',
            targetType: 'paper_position',
            targetId: pos.id,
            summary: `Placed Binance OCO SELL for ${pos.symbol} (TP $${ocoRes.tpPrice} / SL $${ocoRes.stopPrice})`,
            details: {
              symbol: pos.symbol,
              tpPrice: ocoRes.tpPrice,
              stopPrice: ocoRes.stopPrice,
              orderListId: ocoRes.orderListId,
              tpOrderId: ocoRes.tpOrderId,
              slOrderId: ocoRes.slOrderId,
            },
            ipHash: 'system',
          });
          this.emitPaperUpdate();
          return updated.position || pos;
        }
      }

      const slRes = await binanceSpotTrader.placeSpotStopLossLimitSell(
        pos.symbol,
        pos.baseAsset,
        pos.remainingQty,
        pos.currentStopLoss
      );
      if (slRes.ok) {
        const updated = platformStore.setLiveBinanceExitOrder(pos.id, {
          slOrderId: slRes.orderId,
          status: 'NEW',
        });
        platformStore.addAuditLog({
          actorUserId: 'system-auto',
          actorUsername: 'auto-spot-engine',
          action: 'live_binance.stop_loss_limit_placed',
          targetType: 'paper_position',
          targetId: pos.id,
          summary: `Placed Binance STOP_LOSS_LIMIT for ${pos.symbol} @ $${slRes.limitPrice} (#${slRes.orderId})`,
          details: {
            symbol: pos.symbol,
            stopPrice: slRes.limitPrice,
            quantity: slRes.quantity,
            binanceSlOrderId: slRes.orderId,
          },
          ipHash: 'system',
        });
        this.emitPaperUpdate();
        return updated.position || pos;
      }

      platformStore.addAuditLog({
        actorUserId: 'system-auto',
        actorUsername: 'auto-spot-engine',
        action: 'live_binance.stop_loss_limit_deferred',
        targetType: 'paper_position',
        targetId: pos.id,
        summary: `STOP_LOSS_LIMIT skipped for ${pos.symbol} (${slRes.error || 'unknown'}); server SL polling active`,
        details: { symbol: pos.symbol, stopLoss: pos.currentStopLoss, error: slRes.error },
        ipHash: 'system',
      });
    }

    if (cfg.useMakerLimitExit === false || cfg.trailingTakeProfitEnabled) {
      return pos;
    }

    const limitRes = await binanceSpotTrader.placeSpotLimitSell(
      pos.symbol,
      pos.baseAsset,
      pos.remainingQty,
      pos.tp1
    );

    if (!limitRes.ok) {
      platformStore.setLiveBinanceExitOrder(pos.id, { status: 'FAILED' });
      platformStore.addAuditLog({
        actorUserId: 'system-auto',
        actorUsername: 'auto-spot-engine',
        action: 'live_binance.limit_sell_deferred',
        targetType: 'paper_position',
        targetId: pos.id,
        summary: `Maker LIMIT SELL skipped for ${pos.symbol} (${limitRes.error || 'unknown'}); polling Market exit active`,
        details: { symbol: pos.symbol, tp1: pos.tp1, error: limitRes.error },
        ipHash: 'system',
      });
      return platformStore.getPaperPortfolio().positions.find((p) => p.id === pos.id) || pos;
    }

    // If the LIMIT sell filled instantaneously on submission, close position cleanly
    if (limitRes.status === 'FILLED' && limitRes.executedQty > 0) {
      const closed = platformStore.closeLiveBinanceTrade({
        positionId: pos.id,
        exitPrice: limitRes.avgPrice || limitRes.limitPrice || pos.tp1,
        proceedsUsd: limitRes.cummulativeQuoteQty || limitRes.executedQty * limitRes.limitPrice,
        sellCommissionUsd: limitRes.commissionUsd,
        binanceSellOrderId: limitRes.orderId || '',
        status: 'closed_tp3',
      });
      const closedPos = closed.portfolio.positions.find((p) => p.id === pos.id) || pos;
      platformStore.addAuditLog({
        actorUserId: 'system-auto',
        actorUsername: 'auto-spot-engine',
        action: 'live_binance.limit_sell_instant_fill',
        targetType: 'paper_position',
        targetId: pos.id,
        summary: `Instant Maker LIMIT SELL filled for ${pos.symbol} #${limitRes.orderId}`,
        details: {
          symbol: pos.symbol,
          exitPrice: limitRes.avgPrice || limitRes.limitPrice,
          binanceSellOrderId: limitRes.orderId,
        },
        ipHash: 'system',
      });
      this.maybeRotatePinnedScalpAfterProfit(closedPos);
      this.maybeTriggerGeneralAutoRehuntAfterProfit(closedPos);
      this.emitPaperUpdate();
      void this.recordUnifiedSpotTradeClosed(closedPos);
      return closedPos;
    }

    const updated = platformStore.setLiveBinanceExitOrder(pos.id, {
      orderId: limitRes.orderId,
      price: limitRes.limitPrice,
      status: 'NEW',
    });
    platformStore.addAuditLog({
      actorUserId: 'system-auto',
      actorUsername: 'auto-spot-engine',
      action: 'live_binance.limit_sell_placed',
      targetType: 'paper_position',
      targetId: pos.id,
      summary: `Placed Binance Maker LIMIT SELL for ${pos.symbol} @ $${limitRes.limitPrice} (#${limitRes.orderId})`,
      details: {
        symbol: pos.symbol,
        limitPrice: limitRes.limitPrice,
        quantity: limitRes.quantity,
        binanceExitOrderId: limitRes.orderId,
      },
      ipHash: 'system',
    });
    this.emitPaperUpdate();
    return updated.position || pos;
  }

  emitPaperUpdate(): void {
    for (const fn of this.paperListeners) {
      try {
        fn();
      } catch {
        // Ignore listener error
      }
    }
  }

  async recordUnifiedSpotTradeOpened(
    pos: PaperTradePosition,
    meta?: { reasonAr?: string; reasonEn?: string }
  ): Promise<void> {
    try {
      const rr =
        pos.stopLoss > 0 && pos.entryPrice > pos.stopLoss
          ? Number(((pos.tp1 - pos.entryPrice) / (pos.entryPrice - pos.stopLoss)).toFixed(2))
          : 0;
      const isLive = pos.executionMode === 'live_binance';
      const hasLimitTp = Boolean(isLive && pos.binanceExitOrderId && pos.binanceExitOrderPrice);
      const titleAr = isLive
        ? hasLimitTp
          ? `شراء حقيقي Binance + أمر بيع هدف معلق (#${pos.binanceExitOrderId})`
          : `تنفيذ شراء ماركت حقيقي Binance Spot (#${pos.binanceOrderId || 'LIVE'})`
        : 'دخول صفقة Spot موحدة (محاكاة)';
      const titleEn = isLive
        ? hasLimitTp
          ? `LIVE SPOT BUY + MAKER LIMIT TP (#${pos.binanceExitOrderId})`
          : `LIVE BINANCE SPOT MARKET BUY (#${pos.binanceOrderId || 'LIVE'})`
        : 'UNIFIED SPOT ENTRY (PAPER)';

      let tracked = storage.registerTrackedSignal({
        symbol: pos.symbol,
        baseAsset: pos.baseAsset,
        strategy: 'scalpingExplosion',
        timeframe: pos.timeframe,
        source: 'scanner',
        score: Math.round(pos.scoreAtEntry),
        reliabilityScore: Math.round(pos.scoreAtEntry),
        alertType: titleEn,
        alertTypeAr: titleAr,
        entryPrice: pos.entryPrice,
        stopLoss: pos.stopLoss,
        tp1: pos.tp1,
        tp2: pos.tp2,
        tp3: pos.tp3,
        riskRewardRatio: rr,
        currentPrice: pos.currentPrice,
      });

      const scanMatch = this.results.find((r) => r.symbol === pos.symbol);
      const candles =
        this.getSymbolCandles(pos.symbol, 'scalp') ||
        this.getSymbolCandles(pos.symbol, 'primary');
      const settings = storage.getSettings();
      const tradeMeta = scanMatch
        ? buildTelegramOpportunityMeta(scanMatch, pos.timeframe)
        : undefined;
      const proTradeInsight = scanMatch
        ? evaluateCoinProInsights(
            scanMatch,
            this.btcRegime,
            mergeUnifiedStrategyRegistry(platformStore.listStrategies(), settings),
            Date.now()
          )
        : null;
      const proBtcLine = proTradeInsight
        ? `${proTradeInsight.btcContext.regime} | 5m:${proTradeInsight.btcContext.change5mPct >= 0 ? '+' : ''}${proTradeInsight.btcContext.change5mPct.toFixed(2)}% 15m:${proTradeInsight.btcContext.change15mPct >= 0 ? '+' : ''}${proTradeInsight.btcContext.change15mPct.toFixed(2)}% 1h:${proTradeInsight.btcContext.change1hPct >= 0 ? '+' : ''}${proTradeInsight.btcContext.change1hPct.toFixed(2)}%`
        : undefined;

      if (settings.telegram.enabled) {
        const entry = await telegramService.dispatchAlert(
          {
            symbol: pos.symbol,
            strategy: 'scalpingExplosion',
            alertType: titleEn,
            alertTypeAr: titleAr,
            score: Math.round(pos.scoreAtEntry),
            price: pos.entryPrice,
            priceChangePercent: scanMatch?.priceChangePercent,
            closedCandlePrice: pos.entryPrice,
            entryPrice: pos.entryPrice,
            stopLoss: pos.stopLoss > 0 ? pos.stopLoss : undefined,
            tp1: pos.tp1,
            tp2: pos.tp2,
            tp3: pos.tp3,
            riskRewardRatio: rr,
            rsi: scanMatch?.primaryIndicators.rsi ?? 55,
            bbWidthPercentile: scanMatch?.primaryIndicators.bollinger.widthPercentile ?? 40,
            volumeRatio: scanMatch?.primaryIndicators.volumeRatio20 ?? 1.5,
            takerBuyPct: scanMatch?.ignition.takerBuyPct,
            tradesSurgeRatio: scanMatch?.ignition.tradesSurgeRatio,
            spreadPct: scanMatch?.ignition.spreadPct,
            alignedStrategiesCount: scanMatch?.ignition.alignedStrategiesCount,
            totalStrategies: scanMatch?.ignition.totalStrategies,
            reliabilityScore: scanMatch?.reliabilityScore ?? Math.round(pos.scoreAtEntry),
            strategyVotes: scanMatch?.ignition.strategyVotes,
            candles,
            timeframe: pos.timeframe,
            status: isLive
              ? hasLimitTp
                ? `LIVE SPOT EXECUTED · LIMIT TP @ $${pos.binanceExitOrderPrice}`
                : 'LIVE SPOT EXECUTED'
              : 'PAPER SPOT EXECUTED',
            statusAr: isLive
              ? hasLimitTp
                ? `تم الشراء الحقيقي + تعليق أمر بيع هدف @ $${pos.binanceExitOrderPrice}`
                : 'تم الشراء الحقيقي بأمر Market'
              : 'تم فتح الصفقة الموحدة',
            indicatorsSummary: `Notional $${pos.initialNotionalUsd.toFixed(0)} | Qty ${pos.initialQty.toFixed(4)} | Fees $${pos.feesPaidUsd.toFixed(3)} | ${pos.stageAtEntry}`,
            reason: meta?.reasonEn || pos.stageAtEntry,
            reasonAr: meta?.reasonAr || pos.stageAtEntry,
            riskFactors: isLive
              ? pos.stopLoss > 0
                ? 'Live Binance Spot Market Order · Protected by SL & Daily Loss Guard'
                : hasLimitTp
                  ? `Live Spot Buy + Maker LIMIT SELL #${pos.binanceExitOrderId} @ TP1`
                  : 'Live Binance Spot Market Order · Spot Hold (No Stop-Loss)'
              : pos.stopLoss > 0
                ? 'Spot Simulation Entry'
                : 'Spot Simulation Entry (No Stop-Loss)',
            riskFactorsAr: isLive
              ? pos.stopLoss > 0
                ? 'تنفيذ حقيقي Spot Market · محمي بوقف خسارة وحد خسارة يومي'
                : hasLimitTp
                  ? `تنفيذ حقيقي + أمر بيع هدف معلق (#${pos.binanceExitOrderId}) بدون وقف خسارة`
                  : 'تنفيذ حقيقي Spot Market · بدون وقف خسارة (احتفاظ بالعملة للهدف)'
              : pos.stopLoss > 0
                ? 'دخول موحد بدون رافعة مالية'
                : 'دخول Spot بدون وقف خسارة',
            binanceUrl:
              scanMatch?.binanceUrl ||
              `https://www.binance.com/en/trade/${pos.baseAsset}_USDT?type=spot`,
            ...(tradeMeta || {}),
            proGrade: proTradeInsight?.grade,
            proAlignedCount: proTradeInsight?.alignedStrategies.length,
            proConflictingCount: proTradeInsight?.conflictingStrategies.length,
            proBtcContextText: proBtcLine,
            proWarnings: proTradeInsight?.warningsAr.length
              ? proTradeInsight.warningsAr
              : proTradeInsight?.rejectionReasonsAr,
            importanceTier: tradeMeta?.importanceTier ?? 'elite',
            adviceAr:
              hasLimitTp
                ? `تم الدخول الفعلي Spot ووضع أمر بيع معلق على الهدف $${pos.binanceExitOrderPrice}`
                : tradeMeta?.adviceAr ||
                  (isLive
                    ? 'تم الدخول الفعلي Spot — راقب تحقيق الأهداف TP1–TP3'
                    : 'تم فتح الصفقة الموحدة — تابع مستويات الخروج'),
            adviceEn:
              hasLimitTp
                ? `Live Spot Filled · Maker LIMIT SELL active @ $${pos.binanceExitOrderPrice}`
                : tradeMeta?.adviceEn ||
                  (isLive
                    ? 'Live Spot Filled — Monitor TP1–TP3 Execution'
                    : 'Paper Spot Filled — Track Exit Targets'),
          },
          { forceOnStateChange: true }
        );

        if (entry?.telegramSent) {
          tracked = storage.registerTrackedSignal({
            symbol: pos.symbol,
            baseAsset: pos.baseAsset,
            strategy: 'scalpingExplosion',
            timeframe: pos.timeframe,
            source: 'telegram',
            score: Math.round(pos.scoreAtEntry),
            reliabilityScore: Math.round(pos.scoreAtEntry),
            alertType: titleEn,
            alertTypeAr: titleAr,
            entryPrice: pos.entryPrice,
            stopLoss: pos.stopLoss,
            tp1: pos.tp1,
            tp2: pos.tp2,
            tp3: pos.tp3,
            riskRewardRatio: rr,
            currentPrice: pos.currentPrice,
            telegramMessageId: entry.telegramMessageId,
            telegramMessageIdsByChat: entry.telegramMessageIdsByChat,
          });
        }
      }

      this.emitOutcomesUpdate();
      void tracked;
    } catch {
      // Never block order execution if outcome/telegram logging fails
    }
  }

  async recordUnifiedSpotTradeClosed(pos: PaperTradePosition): Promise<void> {
    try {
      const now = pos.closedAt || Date.now();
      const records = storage.getTrackedSignals();
      const existing = records.find(
        (r) =>
          r.symbol === pos.symbol &&
          !r.closedAt &&
          Math.abs(r.createdAt - pos.openedAt) < 12 * 3_600_000
      );

      const isWin = pos.netPnlUsd > 0;
      const finalStatus = (isWin ? 'tp3_hit' : 'sl_hit') as 'tp3_hit' | 'sl_hit';

      let targetRecord = existing;
      if (!targetRecord) {
        const rr =
          pos.stopLoss > 0 && pos.entryPrice > pos.stopLoss
            ? Number(((pos.tp1 - pos.entryPrice) / (pos.entryPrice - pos.stopLoss)).toFixed(2))
            : 0;
        targetRecord = storage.registerTrackedSignal({
          symbol: pos.symbol,
          baseAsset: pos.baseAsset,
          strategy: 'scalpingExplosion',
          timeframe: pos.timeframe,
          source: 'scanner',
          score: Math.round(pos.scoreAtEntry),
          reliabilityScore: Math.round(pos.scoreAtEntry),
          alertType: pos.stageAtEntry,
          alertTypeAr: pos.stageAtEntry,
          entryPrice: pos.entryPrice,
          stopLoss: pos.stopLoss,
          tp1: pos.tp1,
          tp2: pos.tp2,
          tp3: pos.tp3,
          riskRewardRatio: rr,
          currentPrice: pos.currentPrice,
        });
      }

      const updatedRecord = {
        ...targetRecord,
        currentPrice: pos.currentPrice,
        highestPrice: Math.max(targetRecord.highestPrice, pos.currentPrice),
        lowestPrice: Math.min(targetRecord.lowestPrice, pos.currentPrice),
        currentPnlPct: pos.netPnlPct,
        maxGainPct: Math.max(targetRecord.maxGainPct, pos.netPnlPct),
        status: finalStatus,
        tp1HitAt: isWin ? (targetRecord.tp1HitAt || now) : targetRecord.tp1HitAt,
        tp3HitAt: isWin ? now : targetRecord.tp3HitAt,
        slHitAt: !isWin ? now : targetRecord.slHitAt,
        closedAt: now,
        updatedAt: now,
      };
      storage.upsertTrackedSignal(updatedRecord);
      this.emitOutcomesUpdate();

      if (storage.getSettings().telegram.enabled) {
        await telegramService.sendOutcomeMilestoneReply(
          updatedRecord,
          isWin ? 'tp3' : 'sl',
          pos.currentPrice
        );
      }
    } catch {
      // Non-fatal
    }
  }

  getAlertPipelineDiagnostics() {
    return {
      lastEvaluatedAt: this.progress.lastCompletedAt,
      scannedResults: this.results.length,
      passedReliabilityGate: this.results.filter(r => (r.reliabilityScore ?? r.totalScore) >= 65).length,
      rejectedReliabilityGate: this.results.filter(r => (r.reliabilityScore ?? r.totalScore) < 65).length,
      failureWarningsEligible: this.results.filter(r => (r.negativeFactorsAr?.length ?? 0) > 0).length,
    };
  }

  onOutcomesUpdate(listener: () => void): () => void {
    this.outcomeListeners.add(listener);
    return () => {
      this.outcomeListeners.delete(listener);
    };
  }

  emitOutcomesUpdate(): void {
    for (const fn of this.outcomeListeners) {
      try {
        fn();
      } catch {
        // Ignore listener error
      }
    }
  }

  private emitScanComplete(): void {
    for (const fn of this.scanListeners) {
      try {
        fn();
      } catch {
        // Ignore listener error
      }
    }
  }

  getResults(): UnifiedScanResult[] {
    // Overlay live WS / REST ticker prices & cached book depth if newer than scan time
    const liveMap = new Map(
      binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
    );
    const books = binanceService.getCachedBookTickers();

    return this.results.map((r) => {
      const live = liveMap.get(r.symbol);
      const book = books?.get(r.symbol);
      const livePrice =
        live && live.updatedAt > r.updatedAt ? live.lastPrice : r.price;
      const prox = computeEntryProximity(livePrice, r.referenceLevels.entryPrice);
      const ladder = computeSignalLadderState(livePrice, r.referenceLevels);

      if ((live && live.updatedAt > r.updatedAt) || book) {
        return {
          ...r,
          price: livePrice,
          priceChangePercent:
            live && live.updatedAt > r.updatedAt
              ? live.priceChangePercent
              : r.priceChangePercent,
          quoteVolume:
            live && live.updatedAt > r.updatedAt
              ? live.quoteVolume
              : r.quoteVolume,
          updatedAt:
            live && live.updatedAt > r.updatedAt ? live.updatedAt : r.updatedAt,
          ignition: {
            ...r.ignition,
            ...prox,
            ...ladder,
            spreadPct: book
              ? Number(book.spreadPct.toFixed(3))
              : r.ignition.spreadPct,
            orderbookBuyPct: book
              ? Number(book.orderbookBuyPct.toFixed(1))
              : r.ignition.orderbookBuyPct,
            bestBid: book?.bestBid ?? r.ignition.bestBid,
            bestAsk: book?.bestAsk ?? r.ignition.bestAsk,
          },
        };
      }
      return r;
    });
  }

  getLiveTickDeltas() {
    const liveMap = new Map(
      binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
    );
    const books = binanceService.getCachedBookTickers();
    return this.results.map((r) => {
      const live = liveMap.get(r.symbol);
      const book = books?.get(r.symbol);
      const livePrice =
        live && live.updatedAt > r.updatedAt ? live.lastPrice : r.price;
      const prox = computeEntryProximity(livePrice, r.referenceLevels.entryPrice);
      const ladder = computeSignalLadderState(livePrice, r.referenceLevels);
      return {
        symbol: r.symbol,
        price: livePrice,
        priceChangePercent:
          live && live.updatedAt > r.updatedAt
            ? live.priceChangePercent
            : r.priceChangePercent,
        quoteVolume:
          live && live.updatedAt > r.updatedAt ? live.quoteVolume : r.quoteVolume,
        updatedAt:
          live && live.updatedAt > r.updatedAt ? live.updatedAt : r.updatedAt,
        ...prox,
        ...ladder,
        spreadPct: book ? Number(book.spreadPct.toFixed(3)) : r.ignition.spreadPct,
        orderbookBuyPct: book
          ? Number(book.orderbookBuyPct.toFixed(1))
          : r.ignition.orderbookBuyPct,
        bestBid: book?.bestBid ?? r.ignition.bestBid,
        bestAsk: book?.bestAsk ?? r.ignition.bestAsk,
      };
    });
  }

  getProgress(): ScanProgressState {
    return { ...this.progress };
  }

  stopCurrentScan(): void {
    if (this.progress.running) {
      this.abortScanFlag = true;
    }
  }

  getSymbolCandles(
    symbol: string,
    kind: 'scalp' | 'primary' = 'scalp'
  ): Candle[] | undefined {
    const entry = this.cachedSymbolCandles.get(symbol.toUpperCase());
    if (!entry) return undefined;
    return kind === 'scalp' ? entry.scalp : entry.primary;
  }

  getCachedCandleEntries(): Array<{
    symbol: string;
    scalp: Candle[];
    primary: Candle[];
  }> {
    return Array.from(this.cachedSymbolCandles.entries()).map(
      ([symbol, entry]) => ({
        symbol,
        scalp: entry.scalp,
        primary: entry.primary,
      })
    );
  }

  buildPreviewPayload(symbol?: string): TelegramAlertPayload | undefined {
    const results = this.getResults();
    if (!results.length) return undefined;
    const match = symbol
      ? results.find((r) => r.symbol === symbol.toUpperCase())
      : undefined;
    const target =
      match ||
      results.find((r) => r.ignition?.stage === 'ignition_entry') ||
      results[0];
    if (!target) return undefined;

    const refs = target.referenceLevels;
    const candles =
      this.getSymbolCandles(target.symbol, 'scalp') ||
      this.getSymbolCandles(target.symbol, 'primary');

    const previewTf =
      target.scalpingExplosion?.timeframe || target.earlyDetection.timeframe;
    const oppMeta = buildTelegramOpportunityMeta(target, previewTf);
    const settings = storage.getSettings();
    const proRegistry = mergeUnifiedStrategyRegistry(platformStore.listStrategies(), settings);
    const proInsight = evaluateCoinProInsights(target, this.btcRegime, proRegistry, Date.now());
    const proBtcLine = `${proInsight.btcContext.regime} (${proInsight.btcContext.change15mPct >= 0 ? '+' : ''}${proInsight.btcContext.change15mPct.toFixed(1)}% / ${proInsight.btcContext.change1hPct >= 0 ? '+' : ''}${proInsight.btcContext.change1hPct.toFixed(1)}%)`;

    return {
      symbol: target.symbol,
      strategy: 'scalpingExplosion',
      alertType:
        target.ignition?.stage === 'ignition_entry'
          ? 'IGNITION ENTRY (ALL STRATEGIES)'
          : target.ignition?.stageEn?.toUpperCase() || 'SIGNAL CARD PREVIEW',
      alertTypeAr:
        target.ignition?.stage === 'ignition_entry'
          ? 'بداية انفجار وتوافق جميع الاستراتيجيات'
          : target.ignition?.stageAr || target.gradeAr || 'معاينة بطاقة الإشارة',
      score: Math.max(target.totalScore, target.ignition?.score ?? 0),
      price: target.price,
      priceChangePercent: target.priceChangePercent,
      closedCandlePrice: refs.closedCandlePrice,
      entryPrice: refs.entryPrice,
      stopLoss: refs.stopLoss,
      tp1: refs.tp1,
      tp2: refs.tp2,
      tp3: refs.tp3,
      riskRewardRatio: refs.riskRewardRatio,
      rsi: target.primaryIndicators.rsi,
      bbWidthPercentile: target.primaryIndicators.bollinger.widthPercentile,
      volumeRatio: target.primaryIndicators.volumeRatio20,
      takerBuyPct: target.ignition?.takerBuyPct,
      tradesSurgeRatio: target.ignition?.tradesSurgeRatio,
      spreadPct: target.ignition?.spreadPct,
      alignedStrategiesCount: target.ignition?.alignedStrategiesCount,
      totalStrategies: target.ignition?.totalStrategies,
      reliabilityScore: target.reliabilityScore,
      reliabilityLabel: target.reliabilityLabelEn,
      entryProximity: target.ignition?.entryProximityAr,
      strategyVotes: target.ignition?.strategyVotes,
      candles,
      timeframe: previewTf,
      status: target.ignition?.stageEn || target.gradeEn,
      statusAr: target.ignition?.stageAr || target.gradeAr,
      indicatorsSummary: `RSI ${target.primaryIndicators.rsi.toFixed(1)} | BB P${Math.round(target.primaryIndicators.bollinger.widthPercentile)} | Vol ${target.primaryIndicators.volumeRatio20.toFixed(2)}x`,
      reason:
        target.ignition?.reasonsEn.slice(0, 3).join(' + ') ||
        target.appearanceReasonsEn.slice(0, 2).join(' + '),
      reasonAr:
        target.ignition?.reasonsAr.slice(0, 3).join(' + ') ||
        target.appearanceReasonsAr.slice(0, 2).join(' + '),
      riskFactors:
        target.negativeFactorsEn.slice(0, 2).join('; ') || target.riskLevelEn,
      riskFactorsAr:
        target.negativeFactorsAr.slice(0, 2).join('؛ ') || target.riskLevelAr,
      binanceUrl: target.binanceUrl,
      quoteVolumeUsd: target.quoteVolume,
      proGrade: proInsight.grade,
      proAlignedCount: proInsight.alignedStrategies.length,
      proConflictingCount: proInsight.conflictingStrategies.length,
      proBtcContextText: proBtcLine,
      ...oppMeta,
    };
  }

  async runScan(
    customSettings?: ScannerSettings
  ): Promise<UnifiedScanResult[]> {
    if (this.progress.running) {
      return this.results;
    }

    const settings = customSettings || storage.getSettings();
    const startMs = Date.now();
    this.abortScanFlag = false;
    this.progress = {
      running: true,
      scanned: 0,
      total: 0,
      startedAt: startMs,
      lastCompletedAt: this.progress.lastCompletedAt,
      lastDurationMs: this.progress.lastDurationMs,
      lastError: null,
    };

    try {
      const [universe, bookTickers] = await Promise.all([
        binanceService.loadUniverseTickers(
          settings.excludedAssets,
          settings.minQuoteVolume
        ),
        binanceService.loadBookTickers().catch(() => new Map()),
      ]);
      const selected: BinanceTicker24h[] =
        settings.pairLimit > 0
          ? universe.slice(0, settings.pairLimit)
          : universe;

      this.progress.total = selected.length;

      // Determine unique timeframes needed across enabled strategies + 1d/4h for Pre-Pump & 1M/2M/1Y Investment Horizons
      const neededTfs = new Set<Timeframe>([
        settings.primaryTimeframe || settings.timeframes.earlyDetection,
        settings.timeframes.earlyDetection,
        settings.timeframes.earlyConfirm,
        settings.timeframes.mtfPrimary,
        settings.timeframes.mtfConfirm,
        '4h',
        '1d',
      ]);
      if (settings.enabledStrategies.explosion) {
        neededTfs.add(settings.explosionConfig.timeframe);
      }
      if (settings.enabledStrategies.preBreakout) {
        neededTfs.add(settings.timeframes.preBreakout);
      }
      if (settings.enabledStrategies.momentum) {
        neededTfs.add(settings.timeframes.momentum);
      }
      if (
        settings.enabledStrategies.scalping ||
        settings.enabledStrategies.scalpingExplosion
      ) {
        neededTfs.add(settings.timeframes.scalping);
      }
      if (settings.enabledStrategies.breakout) {
        neededTfs.add(settings.timeframes.breakout);
      }

      // Paper & Spot confluence always evaluates 3m, 5m, 15m execution horizons alongside 1h primary trend.
      neededTfs.add('3m');
      neededTfs.add('5m');
      neededTfs.add('15m');
      neededTfs.add('1h');

      const uniqueTfs = Array.from(neededTfs);
      const collected: UnifiedScanResult[] = [];
      const nextCandlesCache = new Map<
        string,
        { scalp: Candle[]; primary: Candle[] }
      >();

      await runPool(selected, 5, async (ticker) => {
        if (this.abortScanFlag) return;
        try {
          const candleMap = new Map<Timeframe, Candle[]>();
          const indMap = new Map<Timeframe, IndicatorSnapshot>();

          await Promise.all(
            uniqueTfs.map(async (tf) => {
              const limit = tf === '1d' ? 365 : 230;
              const candles = await binanceService.getClosedKlines(
                ticker.symbol,
                tf,
                limit
              );
              if (candles.length >= (tf === '1d' ? 30 : 60)) {
                candleMap.set(tf, candles);
                indMap.set(tf, calcIndicators(candles));
              }
            })
          );

          const primaryTf = settings.timeframes.earlyDetection;
          const primaryCandles = candleMap.get(primaryTf);
          const primaryInd = indMap.get(primaryTf);
          if (!primaryCandles || !primaryInd) return;

          const confirmTf = settings.timeframes.earlyConfirm;
          const confirmInd = indMap.get(confirmTf) || primaryInd;

          const earlyDetection = evaluateEarlyDetection(
            primaryCandles,
            primaryTf,
            primaryInd,
            confirmTf,
            confirmInd
          );

          const expTf = settings.explosionConfig.timeframe;
          const expCandles = candleMap.get(expTf) || primaryCandles;
          const expInd = calcIndicators(expCandles, {
            bbPeriod: settings.explosionConfig.bbPeriod,
            bbStdDev: settings.explosionConfig.bbStdDev,
            stochPeriod: settings.explosionConfig.stochPeriod,
          });
          const explosion = evaluateExplosion(expInd, settings.explosionConfig);

          const preTf = settings.timeframes.preBreakout;
          const preBreakout = evaluatePreBreakout(
            candleMap.get(preTf) || primaryCandles,
            indMap.get(preTf) || primaryInd,
            preTf
          );

          const momTf = settings.timeframes.momentum;
          const momentum = evaluateMomentum(
            candleMap.get(momTf) || primaryCandles,
            indMap.get(momTf) || primaryInd,
            momTf
          );

          const scalpTf = settings.timeframes.scalping;
          const scalpCandles = candleMap.get(scalpTf) || primaryCandles;
          const scalpInd = indMap.get(scalpTf) || primaryInd;
          const scalping = evaluateScalping(scalpInd, scalpTf);
          const scalpingExplosion = evaluateScalpingExplosion(
            scalpCandles,
            scalpInd,
            scalpTf
          );

          const scalpingByTimeframe: Partial<Record<'3m' | '5m' | '15m', ReturnType<typeof evaluateScalping>>> = {};
          const scalpingExplosionByTimeframe: Partial<Record<'3m' | '5m' | '15m', ReturnType<typeof evaluateScalpingExplosion>>> = {};
          for (const paperTf of ['3m', '5m', '15m'] as const) {
            const paperCandles = candleMap.get(paperTf);
            const paperIndicators = indMap.get(paperTf);
            if (!paperCandles || !paperIndicators) continue;
            scalpingByTimeframe[paperTf] = evaluateScalping(paperIndicators, paperTf);
            scalpingExplosionByTimeframe[paperTf] = evaluateScalpingExplosion(
              paperCandles,
              paperIndicators,
              paperTf
            );
          }

          const brkTf = settings.timeframes.breakout;
          const breakout = evaluateBreakout(
            candleMap.get(brkTf) || primaryCandles,
            indMap.get(brkTf) || primaryInd,
            brkTf
          );

          const mtfPrimary = settings.timeframes.mtfPrimary;
          const mtfConfirm = settings.timeframes.mtfConfirm;
          const extraRows: TimeframeBiasRow[] = uniqueTfs.map((tf) =>
            buildTimeframeBiasRow(tf, indMap.get(tf) || primaryInd)
          );
          const mtf = evaluateMultiTimeframe(
            mtfPrimary,
            mtfConfirm,
            indMap.get(mtfPrimary) || primaryInd,
            indMap.get(mtfConfirm) || confirmInd,
            extraRows
          );

          const unified = computeUnifiedScore({
            quoteVolume24h: ticker.quoteVolume,
            primaryIndicators: primaryInd,
            scalpingExplosion,
            earlyDetection,
            explosion,
            preBreakout,
            momentum,
            scalping,
            breakout,
            mtf,
          });

          const ignition = evaluateIgnitionConfluence({
            scalpCandles,
            scalpInd,
            primaryInd,
            scalpingExplosion,
            scalping,
            preBreakout,
            earlyDetection,
            explosion,
            momentum,
            breakout,
            mtf,
            livePrice: ticker.lastPrice,
            entryPrice: unified.referenceLevels.entryPrice,
            referenceLevels: unified.referenceLevels,
            book: bookTickers.get(ticker.symbol),
          });

          const pumpCandidate = evaluatePumpCandidate({
            candles: primaryCandles,
            ind: primaryInd,
            confirmInd: indMap.get('4h') || confirmInd,
            timeframe: primaryTf,
            preBreakout,
            earlyDetection,
            priceChange24hPct: ticker.priceChangePercent,
            takerBuyPct: ignition.takerBuyPct,
            tradesSurgeRatio: ignition.tradesSurgeRatio,
          });

          const dailyCandles = candleMap.get('1d') || primaryCandles;
          const dailyInd = indMap.get('1d') || primaryInd;
          const investmentOutlook = evaluateInvestmentOutlook(
            dailyCandles,
            dailyInd,
            ticker.quoteVolume
          );

          const preTfPrimary = settings.primaryTimeframe || primaryTf;
          const prePrimaryCandles = candleMap.get(preTfPrimary) || primaryCandles;
          const prePrimaryInd = indMap.get(preTfPrimary) || primaryInd;
          const candlesByTfRecord: Partial<Record<Timeframe, Candle[]>> = {};
          const indByTfRecord: Partial<Record<Timeframe, IndicatorSnapshot>> = {};
          for (const [kTf, cList] of candleMap.entries()) {
            candlesByTfRecord[kTf] = cList;
          }
          for (const [kTf, iSnap] of indMap.entries()) {
            indByTfRecord[kTf] = iSnap;
          }

          const preExplosion = evaluatePreExplosionEngine({
            candles: prePrimaryCandles,
            primaryTf: preTfPrimary,
            quoteVolume24h: ticker.quoteVolume,
            candlesByTf: candlesByTfRecord,
            indByTf: indByTfRecord,
            primaryInd: prePrimaryInd,
            bookTicker: bookTickers.get(ticker.symbol),
            scalpingExplosion,
            weights: settings.preExplosionWeights,
          });

          const reliability = computeSignalReliability({
            totalScore: unified.totalScore,
            quoteVolume24h: ticker.quoteVolume,
            riskLevel: unified.riskLevel,
            riskRewardRatio: unified.referenceLevels.riskRewardRatio,
            rsi: primaryInd.rsi,
            mtfAligned: mtf.aligned,
            mtfScore: mtf.score,
            failedBreakout:
              earlyDetection.classification === 'Failed Breakout' ||
              breakout.phase === 'false_breakout_risk',
            alignedStrategiesCount: ignition.alignedStrategiesCount,
            takerBuyPct: ignition.takerBuyPct,
            spreadPct: ignition.spreadPct,
            lateChasing: ignition.stage === 'late_chasing',
          });

          const sparkline = primaryCandles.slice(-24).map((c) => c.c);
          const unusualVolume =
            primaryInd.volumeRatio20 >= 1.85 ||
            (primaryInd.volumeAccumulating && primaryInd.volumeRatio50 >= 1.5);

          const binanceUrl = `https://www.binance.com/en/trade/${ticker.baseAsset}_${ticker.quoteAsset}?type=spot`;

          let trendPullbackScalper: UnifiedScanResult['trendPullbackScalper'];
          if (settings.enabledStrategies.trendPullbackScalper) {
            const c5m = candleMap.get('5m');
            const c15m = candleMap.get('15m');
            if (c5m && c15m) {
              const tpRes = evaluateTrendPullback(c5m, c15m, {
                symbol: ticker.symbol,
                targetPct: 1,
                feePct: 0.1,
                btcRegime: this.btcRegime,
              });
              trendPullbackScalper = {
                ok: tpRes.ok,
                reasonAr: tpRes.reasonAr,
                reasonEn: tpRes.reasonEn,
                entryPrice: tpRes.entryPrice,
                stopLoss: tpRes.stopLoss,
                targetPrice: tpRes.targetPrice,
                riskRewardRatio: tpRes.riskRewardRatio,
                score: tpRes.score,
              };
            }
          }

          const mcTf: Timeframe = indMap.has('15m') ? '15m' : primaryTf;
          const mcCandles = candleMap.get(mcTf) || primaryCandles;
          const mcInd = indMap.get(mcTf) || primaryInd;
          const mcLastCandle = mcCandles[mcCandles.length - 1];
          const momentumConfirmation = evaluateMomentumConfirmation({
            timeframe: mcTf,
            candleClosed: Boolean(mcLastCandle && mcLastCandle.closeTime <= Date.now()),
            rsi: mcInd.rsi,
            previousRsi: mcInd.prevRsi,
            bollingerMid: mcInd.bollinger.mid,
            bollingerUpper: mcInd.bollinger.upper,
            bollingerWidth: mcInd.bollinger.width,
            bollingerAverageWidth: mcInd.bollinger.avgWidth,
            macdLine: mcInd.macd.line,
            macdSignal: mcInd.macd.signal,
            macdHistogram: mcInd.macd.histogram,
            previousMacdHistogram: mcInd.macd.prevHistogram,
            volumeRatio20: mcInd.volumeRatio20,
            close: mcInd.lastClose,
            ema21: mcInd.ema21,
            ema21SlopePct: mcInd.ema21SlopePct,
            bullishCandle: mcInd.bullCandle,
          });

          collected.push({
            symbol: ticker.symbol,
            baseAsset: ticker.baseAsset,
            rank: 0,
            price: ticker.lastPrice,
            priceChangePercent: ticker.priceChangePercent,
            quoteVolume: ticker.quoteVolume,
            volume24h: ticker.volume,
            binanceUrl,
            updatedAt: Date.now(),
            sparkline,
            primaryIndicators: primaryInd,
            scalpingExplosion,
            ignition,
            pumpCandidate,
            investmentOutlook,
            preExplosion,
            earlyDetection,
            explosion,
            preBreakout,
            momentum,
            scalping,
            scalpingByTimeframe,
            scalpingExplosionByTimeframe,
            breakout,
            mtf,
            ...unified,
            ...reliability,
            unusualVolume,
            trendPullbackScalper,
            momentumConfirmation,
          });
          nextCandlesCache.set(ticker.symbol, {
            scalp: scalpCandles.slice(-45),
            primary: primaryCandles.slice(-45),
          });
        } catch {
          // Skip individual symbol errors without failing entire scan
        } finally {
          this.progress.scanned++;
        }
      });

      if (!this.abortScanFlag) {
        // Safely fetch L2 Order Book snapshots for top 12 pre-explosion candidates so wall persistence builds across scans
        const topForDepth = [...collected]
          .sort(
            (a, b) =>
              (b.preExplosion?.earlyOpportunityPriorityScore ?? 0) -
              (a.preExplosion?.earlyOpportunityPriorityScore ?? 0)
          )
          .slice(0, 12);

        await runPool(topForDepth, 3, async (item) => {
          const depth = await binanceService.fetchDepthSafe(item.symbol, 50);
          if (!depth) return;
          const obWalls = analyzeOrderBookDepth(
            item.symbol,
            item.price,
            depth.bids,
            depth.asks,
            { trackSnapshot: true }
          );
          const cached = nextCandlesCache.get(item.symbol);
          const refCandles = cached?.primary || [];
          if (refCandles.length >= 30 && item.preExplosion) {
            item.preExplosion = evaluatePreExplosionEngine({
              candles: refCandles,
              primaryTf: settings.primaryTimeframe || settings.timeframes.earlyDetection,
              quoteVolume24h: item.quoteVolume,
              primaryInd: item.primaryIndicators,
              orderBook: obWalls,
              bookTicker: bookTickers.get(item.symbol),
              scalpingExplosion: item.scalpingExplosion,
              weights: settings.preExplosionWeights,
            });
          }
        });

        // Evaluate global BTC Regime Guard using live 5m, 15m & 1H BTCUSDT candles + ticker
        try {
          const btcTicker =
            universe.find((u) => u.symbol === 'BTCUSDT') ||
            binanceService
              .getLiveTickersSnapshot()
              .find((u) => u.symbol === 'BTCUSDT') ||
            null;
          const [btc1hCandles, btc15mCandles, btc5mCandles] = await Promise.all([
            binanceService.getClosedKlines('BTCUSDT', '1h', 120),
            binanceService.getClosedKlines('BTCUSDT', '15m', 60).catch(() => []),
            binanceService.getClosedKlines('BTCUSDT', '5m', 60).catch(() => []),
          ]);
          this.btcRegime = evaluateBtcRegimeGuard(btc1hCandles, btcTicker, Date.now(), {
            candles5m: btc5mCandles,
            candles15m: btc15mCandles,
          });
        } catch {
          // Keep previous btcRegime if transient fetch fails
        }

        const btcGuardEnabled = settings.btcGuardEnabled !== false;
        if (this.btcRegime && btcGuardEnabled) {
          for (const item of collected) {
            if (item.preExplosion) {
              item.preExplosion = applyBtcGuardToPreExplosion(
                item.symbol,
                item.preExplosion,
                this.btcRegime,
                true
              );
            }
          }
        }

        collected.sort(compareSignalsDescending);
        collected.forEach((item, idx) => {
          item.rank = idx + 1;
        });
        this.cachedSymbolCandles = nextCandlesCache;
        this.results = collected;
        try {
          platformStore.syncMarketsFromScanner(collected);
          platformStore.ingestScannerResults(
            collected,
            settings.primaryTimeframe || settings.timeframes.earlyDetection
          );
        } catch {
          // Do not interrupt scanner run if platform store persistence fails
        }
        await this.processSignalsAndAlerts(collected, settings);
        this.emitScanComplete();
      }

      const endMs = Date.now();
      this.progress.lastCompletedAt = endMs;
      this.progress.lastDurationMs = endMs - startMs;
      return this.results;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to scan Binance market';
      this.progress.lastError = message;
      throw err;
    } finally {
      this.progress.running = false;
    }
  }

  private alertRecheckInFlight: Promise<{
    evaluated: number;
    eligible: number;
    sent: number;
    failed: number;
    deduplicated: number;
  }> | null = null;

  async recheckCurrentAlerts(customSettings?: ScannerSettings): Promise<{
    evaluated: number;
    eligible: number;
    sent: number;
    failed: number;
    deduplicated: number;
  }> {
    if (!this.results.length) {
      return { evaluated: 0, eligible: 0, sent: 0, failed: 0, deduplicated: 0 };
    }
    if (this.alertRecheckInFlight) {
      return this.alertRecheckInFlight;
    }
    const settings = customSettings || storage.getSettings();
    this.alertRecheckInFlight = this.processSignalsAndAlerts(
      this.results,
      settings,
      { recordTransitions: false }
    ).finally(() => {
      this.alertRecheckInFlight = null;
    });
    return this.alertRecheckInFlight;
  }

  async processSignalsAndAlerts(
    results: UnifiedScanResult[],
    settings: ScannerSettings,
    options?: { recordTransitions?: boolean; maxPerScan?: number }
  ): Promise<{
    evaluated: number;
    eligible: number;
    sent: number;
    failed: number;
    deduplicated: number;
  }> {
    const tg = settings.telegram;
    const recordTransitions = options?.recordTransitions !== false;
    const maxPerScan = options?.maxPerScan ?? 12;
    const unusualVolumeTelegramEnabled = settings.enableUnusualVolumeTelegram !== false;

    const summary = {
      evaluated: results.length,
      eligible: 0,
      sent: 0,
      failed: 0,
      deduplicated: 0,
    };

    const dispatchWithStats = async (
      payload: TelegramAlertPayload,
      dispatchOpts?: {
        forceOnStateChange?: boolean;
        skipOutcomeTracking?: boolean;
        enableUnusualVolumeTelegram?: boolean;
      }
    ): Promise<boolean> => {
      const entry = await telegramService.dispatchAlert(payload, {
        forceOnStateChange: dispatchOpts?.forceOnStateChange,
        enableUnusualVolumeTelegram: dispatchOpts?.enableUnusualVolumeTelegram,
      });
      if (!entry) {
        summary.deduplicated++;
        return false;
      }
      if (entry.telegramSent) {
        summary.sent++;
        platformStore.recordTelegramDeliveredSignal(payload, {
          deliveredAt: entry.timestamp,
          deliveredCount: Math.max(1, Object.keys(entry.telegramMessageIdsByChat || {}).length),
        });
        if (
          !dispatchOpts?.skipOutcomeTracking &&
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
            telegramMessageId: entry.telegramMessageId,
            telegramMessageIdsByChat: entry.telegramMessageIdsByChat,
          });
        }
        for (const fn of this.telegramSignalDispatchedListeners) {
          try {
            fn(payload.symbol);
          } catch {
            // Non-fatal listener callback error
          }
        }
        return true;
      }
      if (tg.enabled) {
        summary.failed++;
      }
      return false;
    };

    // Staleness Guard: never dispatch external Telegram alerts if market feed is stale
    if (shouldBlockStaleTelegramAlert(binanceService.lastTickerUpdateAt, Date.now(), 180_000)) {
      return summary;
    }

    // Prioritize the #1 Unified Strongest Spot Opportunity first so Telegram and Portfolio stay aligned
    const unifiedTop = selectSingleStrongestSpotOpportunity(results, {
      minScore: tg.minScore,
      feePct: platformStore.getPaperPortfolio().config.feePct,
    });
    const orderedResults = unifiedTop
      ? [
          ...results.filter((item) => item.symbol === unifiedTop.symbol),
          ...results.filter((item) => item.symbol !== unifiedTop.symbol),
        ]
      : results;

    for (const r of orderedResults) {
      const prevClass = this.previousEarlyClass.get(r.symbol);
      const curClass = r.earlyDetection.classification;
      const prevStage = this.previousLifecycleStage.get(r.symbol);
      const curStage = r.preExplosion?.lifecycle.stage;
      if (recordTransitions) {
        this.previousEarlyClass.set(r.symbol, curClass);
        if (curStage) {
          this.previousLifecycleStage.set(r.symbol, curStage);
        }

        // Record state & lifecycle stage transitions in persistent Signal History
        if (prevClass && prevClass !== curClass) {
          storage.addSignalHistory({
            id: `sig-${r.symbol}-${Date.now()}`,
            timestamp: Date.now(),
            symbol: r.symbol,
            strategy: 'earlyDetection',
            status: curClass,
            previousStatus: prevClass,
            score: r.earlyDetection.score,
            price: r.price,
            timeframe: r.earlyDetection.timeframe,
          });
        }
        if (prevStage && curStage && prevStage !== curStage && r.preExplosion) {
          storage.addSignalHistory({
            id: `stage-${r.symbol}-${Date.now()}`,
            timestamp: Date.now(),
            symbol: r.symbol,
            strategy: 'preBreakout',
            status: curStage,
            previousStatus: prevStage,
            score: r.preExplosion.preExplosionScore,
            price: r.price,
            timeframe: settings.primaryTimeframe || r.earlyDetection.timeframe,
          });
        }
      }

      if (summary.sent >= maxPerScan) {
        continue;
      }

      const minScore = tg.minScore;
      const indicatorsSummary = `RSI ${r.primaryIndicators.rsi.toFixed(1)} | BB P${Math.round(r.earlyDetection.bbWidthPercentile)} | Vol ${r.primaryIndicators.volumeRatio20.toFixed(2)}x | MACD ${r.primaryIndicators.macd.histogram.toFixed(6)}${
        r.preExplosion ? ` | Stage: ${r.preExplosion.lifecycle.stage}` : ''
      }`;
      const riskSummary =
        r.negativeFactorsEn.slice(0, 2).join('; ') || r.riskLevelEn;
      const riskSummaryAr =
        r.negativeFactorsAr.slice(0, 2).join('؛ ') || r.riskLevelAr;

      const refs = r.referenceLevels;
      const symbolCandles = this.cachedSymbolCandles.get(r.symbol);
      const strategySummary = `ScalpExp ${r.scalpingExplosion.score} · Scalp ${r.scalping.score} · PreBrk ${r.preBreakout.score} · Early ${r.earlyDetection.score} · Rebound ${r.explosion.score} · Mom ${r.momentum.score} · Brk ${r.breakout.score} · MTF ${r.mtf.score}`;

      const isFailedBreakoutWarning =
        curClass === 'Failed Breakout' &&
        tg.enabledStrategies.earlyDetection &&
        tg.alertOnFailure &&
        Boolean(prevClass);

      // High-Reliability Gate: send only dependable, verified multi-factor setups when enabled
      const strictReliabilityGate = tg.highReliabilityOnly !== false;
      const minReliabilityRequired = Math.max(65, Math.min(72, minScore));
      const passesDependableGate =
        !strictReliabilityGate ||
        ((r.reliabilityScore ?? 0) >= minReliabilityRequired &&
          r.riskLevel !== 'high' &&
          r.ignition.stage !== 'late_chasing' &&
          curClass !== 'Failed Breakout' &&
          (r.mtf.aligned || r.ignition.alignedStrategiesCount >= 4) &&
          refs.riskRewardRatio >= 1.4);

      if (!passesDependableGate && !isFailedBreakoutWarning) {
        continue;
      }

      const proRegistry = mergeUnifiedStrategyRegistry(platformStore.listStrategies(), settings);
      const proInsight = evaluateCoinProInsights(r, this.btcRegime, proRegistry, Date.now());
      const proBtcLine = `${proInsight.btcContext.regime} | 5m:${proInsight.btcContext.change5mPct >= 0 ? '+' : ''}${proInsight.btcContext.change5mPct.toFixed(2)}% 15m:${proInsight.btcContext.change15mPct >= 0 ? '+' : ''}${proInsight.btcContext.change15mPct.toFixed(2)}% 1h:${proInsight.btcContext.change1hPct >= 0 ? '+' : ''}${proInsight.btcContext.change1hPct.toFixed(2)}%`;

      const baseOppMeta = buildTelegramOpportunityMeta(
        r,
        r.scalpingExplosion?.timeframe || r.earlyDetection.timeframe,
        Date.now(),
        isFailedBreakoutWarning
      );

      const baseRichFields = {
        priceChangePercent: r.priceChangePercent,
        closedCandlePrice: refs.closedCandlePrice,
        entryPrice: refs.entryPrice,
        stopLoss: refs.stopLoss,
        tp1: refs.tp1,
        tp2: refs.tp2,
        tp3: refs.tp3,
        riskRewardRatio: refs.riskRewardRatio,
        rsi: r.primaryIndicators.rsi,
        bbWidthPercentile: r.primaryIndicators.bollinger.widthPercentile,
        volumeRatio: r.primaryIndicators.volumeRatio20,
        takerBuyPct: r.ignition.takerBuyPct,
        tradesSurgeRatio: r.ignition.tradesSurgeRatio,
        spreadPct: r.ignition.spreadPct,
        alignedStrategiesCount: r.ignition.alignedStrategiesCount,
        totalStrategies: r.ignition.totalStrategies,
        reliabilityScore: r.reliabilityScore,
        reliabilityLabel: r.reliabilityLabelEn,
        entryProximity: r.ignition.entryProximityAr,
        strategySummary,
        strategyVotes: r.ignition.strategyVotes,
        candles: symbolCandles?.scalp || symbolCandles?.primary,
        proGrade: proInsight.grade,
        proAlignedCount: proInsight.alignedStrategies.length,
        proConflictingCount: proInsight.conflictingStrategies.length,
        proBtcContextText: proBtcLine,
        proWarnings:
          settings.language === 'en'
            ? (proInsight.warningsEn.length ? proInsight.warningsEn : proInsight.rejectionReasonsEn)
            : (proInsight.warningsAr.length ? proInsight.warningsAr : proInsight.rejectionReasonsAr),
        ...baseOppMeta,
      };

      const btcBlocked = Boolean(
        settings.btcGuardEnabled !== false &&
          this.btcRegime?.blockNewAltcoinAlerts &&
          r.symbol !== 'BTCUSDT'
      );
      const preBreakoutOnlyMode = Boolean(tg.preBreakoutOnlyMode);
      const alertOnPreBreakout = tg.alertOnPreBreakout !== false;

      // Build candidate alerts in priority order so each coin sends at most one rich card per pass (unless failure/state transition)
      const stateChanged = Boolean(prevClass && prevClass !== curClass);
      let dispatchedForSymbol = false;

      // Dedicated Pre-Explosion / Pre-Breakout Radar Alert (runs first when preBreakoutOnlyMode is active or alertOnPreBreakout is enabled)
      const pe = r.preExplosion;
      const isQualifyingPreBreakout = Boolean(
        pe &&
          (pe.lifecycle.stage === 'Pre-Breakout' ||
            pe.lifecycle.stage === 'Building Momentum') &&
          pe.accumulation.regime !== 'distribution' &&
          !pe.squeeze.illiquidDeadMarket &&
          pe.preExplosionScore >= minScore
      );

      // Auto-entry is intentionally disabled until a signal's Telegram delivery is confirmed.

      if (
        !btcBlocked &&
        isQualifyingPreBreakout &&
        pe &&
        (preBreakoutOnlyMode || alertOnPreBreakout) &&
        (tg.enabledStrategies.preBreakout || preBreakoutOnlyMode) &&
        tg.alertOnNewStrong
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'preBreakout',
          alertType: 'PRE-BREAKOUT RADAR',
          alertTypeAr: 'رادار ما قبل الانفجار (Pre-Breakout)',
          score: pe.preExplosionScore,
          price: r.price,
          timeframe: settings.primaryTimeframe || r.earlyDetection.timeframe,
          status: `${pe.lifecycle.stageEn} (${pe.lifecycle.distanceToBreakoutPct >= 0 ? '+' : ''}${pe.lifecycle.distanceToBreakoutPct}%)`,
          statusAr: `${pe.lifecycle.stageAr} (${pe.lifecycle.distanceToBreakoutPct >= 0 ? '+' : ''}${pe.lifecycle.distanceToBreakoutPct}%)`,
          indicatorsSummary,
          reason: pe.lifecycle.transitionReasonEn,
          reasonAr: pe.lifecycle.transitionReasonAr,
          riskFactors: riskSummary,
          riskFactorsAr: riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
        dispatchedForSymbol = true;
      }

      // 0a. Multi-Strategy Ignition Entry Alert (beginning of explosion)
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        (tg.enabledStrategies.scalpingExplosion || tg.enabledStrategies.scalping) &&
        tg.alertOnNewStrong &&
        r.ignition.stage === 'ignition_entry' &&
        r.ignition.score >= minScore
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'scalpingExplosion',
          alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
          alertTypeAr: 'بداية انفجار وتوافق جميع الاستراتيجيات',
          score: r.ignition.score,
          price: r.price,
          timeframe: r.scalpingExplosion.timeframe,
          status: `${r.ignition.stageEn} (${r.ignition.alignedStrategiesCount}/${r.ignition.totalStrategies})`,
          statusAr: `${r.ignition.stageAr} (${r.ignition.alignedStrategiesCount}/${r.ignition.totalStrategies})`,
          indicatorsSummary: `TakerBuy ${r.ignition.takerBuyPct}% | Trades ${r.ignition.tradesSurgeRatio}x | Entry ${refs.entryPrice} | SL ${refs.stopLoss} | TP1 ${refs.tp1} | TP2 ${refs.tp2}`,
          reason: r.ignition.reasonsEn.slice(0, 3).join(' + '),
          reasonAr: r.ignition.reasonsAr.slice(0, 3).join(' + '),
          riskFactors:
            r.ignition.warningsEn.slice(0, 2).join('; ') || riskSummary,
          riskFactorsAr:
            r.ignition.warningsAr.slice(0, 2).join('؛ ') || riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
        dispatchedForSymbol = true;
      }

      // 0b. Scalping In-Explosion Alert
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        tg.enabledStrategies.scalpingExplosion &&
        tg.alertOnNewStrong &&
        r.scalpingExplosion &&
        r.scalpingExplosion.score >= minScore &&
        (r.scalpingExplosion.phase === 'exploding_now' ||
          r.scalpingExplosion.phase === 'ignition_starting')
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'scalpingExplosion',
          alertType:
            r.scalpingExplosion.phase === 'exploding_now'
              ? 'SCALPING EXPLODING NOW'
              : 'SCALPING IGNITION',
          alertTypeAr:
            r.scalpingExplosion.phase === 'exploding_now'
              ? 'سكالبينغ قيد الانفجار الآن'
              : 'شرارة انفجار سكالبينغ',
          score: r.scalpingExplosion.score,
          price: r.price,
          timeframe: r.scalpingExplosion.timeframe,
          status: r.scalpingExplosion.phaseEn,
          statusAr: r.scalpingExplosion.phaseAr,
          indicatorsSummary: `Vol ${r.scalpingExplosion.volumeSurgeRatio.toFixed(2)}x | Impulse ${r.scalpingExplosion.impulseAtrMultiple.toFixed(2)}x ATR | Bar +${r.scalpingExplosion.priceExpansionPct.toFixed(2)}% | RSI ${r.scalpingExplosion.rsi.toFixed(1)}`,
          reason:
            r.scalpingExplosion.reasonsEn.slice(0, 2).join(' + ') ||
            r.scalpingExplosion.phaseEn,
          reasonAr:
            r.scalpingExplosion.reasonsAr.slice(0, 2).join(' + ') ||
            r.scalpingExplosion.phaseAr,
          riskFactors:
            r.scalpingExplosion.negativeFactorsEn.slice(0, 2).join('; ') ||
            riskSummary,
          riskFactorsAr:
            r.scalpingExplosion.negativeFactorsAr.slice(0, 2).join('؛ ') ||
            riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
          rsi: r.scalpingExplosion.rsi,
          volumeRatio: r.scalpingExplosion.volumeSurgeRatio,
        });
        dispatchedForSymbol = true;
      }

      // 1. Early Detection State Change / Breakout Confirmed / Failed Breakout
      if (
        tg.enabledStrategies.earlyDetection &&
        ((!btcBlocked && !preBreakoutOnlyMode) || isFailedBreakoutWarning)
      ) {
        const isConfirmedBreakout = curClass === 'Breakout Confirmed';
        const isFailedBreakout = curClass === 'Failed Breakout';
        const isNewStrong =
          r.earlyDetection.score >= minScore &&
          (curClass === 'Near Breakout' || curClass === 'Building Momentum');

        const allowStateAlert =
          (isConfirmedBreakout && r.earlyDetection.score >= minScore - 10) ||
          (isFailedBreakout && tg.alertOnFailure && Boolean(prevClass)) ||
          (stateChanged && tg.alertOnStateChange && r.earlyDetection.score >= minScore);

        if (
          allowStateAlert ||
          (!dispatchedForSymbol && passesDependableGate && isNewStrong && tg.alertOnNewStrong)
        ) {
          const alertType = isConfirmedBreakout
            ? 'BREAKOUT CONFIRMED'
            : isFailedBreakout
              ? 'FAILED BREAKOUT'
              : curClass === 'Near Breakout'
                ? 'PRE-BREAKOUT'
                : 'EARLY DETECTION';
          const alertTypeAr = isConfirmedBreakout
            ? 'اختراق مؤكد'
            : isFailedBreakout
              ? 'تحذير: فشل اختراق'
              : curClass === 'Near Breakout'
                ? 'ما قبل الاختراق'
                : 'كشف مبكر للزخم';

          summary.eligible++;
          await dispatchWithStats(
            {
              symbol: r.symbol,
              strategy: 'earlyDetection',
              alertType,
              alertTypeAr,
              score: r.earlyDetection.score,
              price: r.price,
              timeframe: r.earlyDetection.timeframe,
              status: curClass,
              statusAr: r.earlyDetection.classificationAr,
              indicatorsSummary,
              reason:
                r.earlyDetection.reasonsEn.slice(0, 2).join(' + ') || curClass,
              reasonAr:
                r.earlyDetection.reasonsAr.slice(0, 2).join(' + ') ||
                r.earlyDetection.classificationAr,
              riskFactors: riskSummary,
              riskFactorsAr: riskSummaryAr,
              binanceUrl: r.binanceUrl,
              ...baseRichFields,
            },
            { forceOnStateChange: stateChanged }
          );
          dispatchedForSymbol = true;
        }
      }

      // 2. Pre-Breakout / Pre-Pump Strong Candidate
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        tg.enabledStrategies.preBreakout &&
        tg.alertOnNewStrong &&
        (r.preBreakout.score >= minScore ||
          (r.pumpCandidate?.stage === 'imminent_pump_setup' &&
            r.pumpCandidate.score >= minScore))
      ) {
        const isPrePump = r.pumpCandidate?.stage === 'imminent_pump_setup';
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'preBreakout',
          alertType: isPrePump ? 'PRE-PUMP CANDIDATE' : 'PRE-BREAKOUT',
          alertTypeAr: isPrePump ? 'تهيؤ ما قبل الضخ' : 'ما قبل الاختراق',
          score: Math.max(r.preBreakout.score, r.pumpCandidate?.score ?? 0),
          price: r.price,
          timeframe: r.preBreakout.timeframe,
          status: isPrePump ? r.pumpCandidate!.stageEn : r.preBreakout.phaseEn,
          statusAr: isPrePump ? r.pumpCandidate!.stageAr : r.preBreakout.phaseAr,
          indicatorsSummary,
          reason:
            (isPrePump
              ? r.pumpCandidate!.reasonsEn.slice(0, 2).join(' + ')
              : r.preBreakout.reasonsEn.slice(0, 2).join(' + ')) ||
            r.preBreakout.phaseEn,
          reasonAr:
            (isPrePump
              ? r.pumpCandidate!.reasonsAr.slice(0, 2).join(' + ')
              : r.preBreakout.reasonsAr.slice(0, 2).join(' + ')) ||
            r.preBreakout.phaseAr,
          riskFactors: riskSummary,
          riskFactorsAr: riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
        dispatchedForSymbol = true;
      }

      // 3. Strong Momentum + MTF Alignment
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        tg.enabledStrategies.momentum &&
        tg.alertOnNewStrong &&
        r.momentum.score >= minScore &&
        r.mtf.aligned
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'momentum',
          alertType: 'STRONG MOMENTUM',
          alertTypeAr: 'زخم صاعد قوي ومتوافق',
          score: r.momentum.score,
          price: r.price,
          timeframe: r.momentum.timeframe,
          status: `${r.momentum.phaseEn} (${r.mtf.primaryTimeframe}+${r.mtf.confirmTimeframe})`,
          statusAr: `${r.momentum.phaseAr} (${r.mtf.primaryTimeframe}+${r.mtf.confirmTimeframe})`,
          indicatorsSummary,
          reason: r.momentum.reasonsEn.slice(0, 2).join(' + '),
          reasonAr: r.momentum.reasonsAr.slice(0, 2).join(' + '),
          riskFactors: riskSummary,
          riskFactorsAr: riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
        dispatchedForSymbol = true;
      }

      // 4. Breakout Strategy Strong Candidate
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        tg.enabledStrategies.breakout &&
        tg.alertOnNewStrong &&
        r.breakout.score >= minScore &&
        r.breakout.phase !== 'false_breakout_risk'
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'breakout',
          alertType: 'BREAKOUT SIGNAL',
          alertTypeAr: 'إشارة اختراق فني',
          score: r.breakout.score,
          price: r.price,
          timeframe: r.breakout.timeframe,
          status: r.breakout.phaseEn,
          statusAr: r.breakout.phaseAr,
          indicatorsSummary,
          reason: r.breakout.reasonsEn.slice(0, 2).join(' + ') || r.breakout.phaseEn,
          reasonAr: r.breakout.reasonsAr.slice(0, 2).join(' + ') || r.breakout.phaseAr,
          riskFactors: riskSummary,
          riskFactorsAr: riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
        dispatchedForSymbol = true;
      }

      // 5. Scalping Strategy Strong Candidate
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        tg.enabledStrategies.scalping &&
        tg.alertOnNewStrong &&
        r.scalping.score >= minScore
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'scalping',
          alertType: 'SCALPING SETUP',
          alertTypeAr: 'فرصة سكالبينغ قوية',
          score: r.scalping.score,
          price: r.price,
          timeframe: r.scalping.timeframe,
          status: r.scalping.phaseEn,
          statusAr: r.scalping.phaseAr,
          indicatorsSummary,
          reason: r.scalping.reasonsEn.slice(0, 2).join(' + ') || r.scalping.phaseEn,
          reasonAr: r.scalping.reasonsAr.slice(0, 2).join(' + ') || r.scalping.phaseAr,
          riskFactors: riskSummary,
          riskFactorsAr: riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
        dispatchedForSymbol = true;
      }

      // 6. Explosion / Rebound Alert
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        tg.enabledStrategies.explosion &&
        tg.alertOnNewStrong &&
        r.explosion.score >= minScore
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'explosion',
          alertType: 'REBOUND / OVERSOLD',
          alertTypeAr: 'تشبع بيعي وارتداد محتمل',
          score: r.explosion.score,
          price: r.price,
          timeframe: r.explosion.timeframe,
          status: r.explosion.phaseEn,
          statusAr: r.explosion.phaseAr,
          indicatorsSummary,
          reason: r.explosion.reasonsEn.slice(0, 2).join(' + '),
          reasonAr: r.explosion.reasonsAr.slice(0, 2).join(' + ') || r.explosion.phaseAr,
          riskFactors: riskSummary,
          riskFactorsAr: riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
          candles: symbolCandles?.primary || symbolCandles?.scalp,
        });
        dispatchedForSymbol = true;
      }

      // 7. Unified High-Reliability Confluence Fallback when totalScore >= minScore
      const anyStrategyEnabled = Object.values(tg.enabledStrategies).some(Boolean);
      if (
        !btcBlocked &&
        !preBreakoutOnlyMode &&
        !dispatchedForSymbol &&
        passesDependableGate &&
        anyStrategyEnabled &&
        tg.alertOnNewStrong &&
        r.totalScore >= minScore &&
        (r.reliabilityScore ?? 0) >= 65
      ) {
        summary.eligible++;
        await dispatchWithStats({
          symbol: r.symbol,
          strategy: 'earlyDetection',
          alertType:
            (r.reliabilityScore ?? 0) >= 78
              ? 'ELITE HIGH-RELIABILITY SETUP'
              : 'STRONG VERIFIED CONFLUENCE',
          alertTypeAr:
            (r.reliabilityScore ?? 0) >= 78
              ? 'صفقة مميزة عالية الاعتمادية'
              : 'توافق فني قوي وموثوق',
          score: r.totalScore,
          price: r.price,
          timeframe: r.earlyDetection.timeframe,
          status: `${r.gradeEn} (${r.ignition.alignedStrategiesCount}/${r.ignition.totalStrategies})`,
          statusAr: `${r.gradeAr} (${r.ignition.alignedStrategiesCount}/${r.ignition.totalStrategies})`,
          indicatorsSummary,
          reason:
            r.appearanceReasonsEn.slice(0, 2).join(' + ') ||
            r.ignition.reasonsEn.slice(0, 2).join(' + ') ||
            r.gradeEn,
          reasonAr:
            r.appearanceReasonsAr.slice(0, 2).join(' + ') ||
            r.ignition.reasonsAr.slice(0, 2).join(' + ') ||
            r.gradeAr,
          riskFactors: riskSummary,
          riskFactorsAr: riskSummaryAr,
          binanceUrl: r.binanceUrl,
          ...baseRichFields,
        });
      }

      // Register qualified verified setups from app scanner for live outcome tracking
      if (
        (r.reliabilityScore ?? r.totalScore) >= 65 &&
        r.riskLevel !== 'high' &&
        r.ignition.stage !== 'late_chasing' &&
        curClass !== 'Failed Breakout' &&
        refs.tp1 > refs.entryPrice &&
        refs.stopLoss > 0 &&
        refs.stopLoss < refs.entryPrice
      ) {
        storage.registerTrackedSignal({
          symbol: r.symbol,
          baseAsset: r.baseAsset,
          strategy:
            r.ignition.stage === 'ignition_entry'
              ? 'scalpingExplosion'
              : 'earlyDetection',
          timeframe: r.earlyDetection.timeframe,
          source: 'scanner',
          score: r.totalScore,
          reliabilityScore: r.reliabilityScore ?? r.totalScore,
          alertType:
            r.ignition.stage === 'ignition_entry'
              ? 'IGNITION CONFLUENCE'
              : r.gradeEn,
          alertTypeAr:
            r.ignition.stage === 'ignition_entry'
              ? 'بداية انفجار وتوافق استراتيجيات'
              : r.gradeAr,
          entryPrice: refs.entryPrice,
          stopLoss: refs.stopLoss,
          tp1: refs.tp1,
          tp2: refs.tp2,
          tp3: refs.tp3,
          riskRewardRatio: refs.riskRewardRatio,
          currentPrice: r.price,
        });
      }
    }

    // Unusual Volume Telegram push notifications (strictly gated by settings.enableUnusualVolumeTelegram)
    if (unusualVolumeTelegramEnabled) {
      for (const r of orderedResults) {
        if (summary.sent >= maxPerScan) {
          break;
        }
        if (!r.unusualVolume) {
          continue;
        }

        const uvTimeframe = settings.primaryTimeframe || r.earlyDetection.timeframe;
        const refs = r.referenceLevels;
        const symbolCandles = this.cachedSymbolCandles.get(r.symbol);
        const vol20 = r.primaryIndicators.volumeRatio20;
        const vol50 = r.primaryIndicators.volumeRatio50;
        const riskSummary =
          r.negativeFactorsEn.slice(0, 2).join('; ') || r.riskLevelEn;
        const riskSummaryAr =
          r.negativeFactorsAr.slice(0, 2).join('؛ ') || r.riskLevelAr;
        const strategySummary = `ScalpExp ${r.scalpingExplosion.score} · Scalp ${r.scalping.score} · PreBrk ${r.preBreakout.score} · Early ${r.earlyDetection.score} · Rebound ${r.explosion.score} · Mom ${r.momentum.score} · Brk ${r.breakout.score} · MTF ${r.mtf.score}`;

        const uvOppMeta = buildTelegramOpportunityMeta(r, uvTimeframe);

        summary.eligible++;
        await dispatchWithStats(
          {
            symbol: r.symbol,
            strategy: 'momentum',
            dedupKey: `${r.symbol}:unusualVolume:${uvTimeframe}`,
            isUnusualVolume: true,
            alertType: 'UNUSUAL VOLUME',
            alertTypeAr: 'ارتفاع حجم تداول غير معتاد',
            score: r.totalScore,
            price: r.price,
            priceChangePercent: r.priceChangePercent,
            closedCandlePrice: refs.closedCandlePrice,
            entryPrice: refs.entryPrice,
            stopLoss: refs.stopLoss,
            tp1: refs.tp1,
            tp2: refs.tp2,
            tp3: refs.tp3,
            riskRewardRatio: refs.riskRewardRatio,
            rsi: r.primaryIndicators.rsi,
            bbWidthPercentile: r.primaryIndicators.bollinger.widthPercentile,
            volumeRatio: vol20,
            takerBuyPct: r.ignition.takerBuyPct,
            tradesSurgeRatio: r.ignition.tradesSurgeRatio,
            spreadPct: r.ignition.spreadPct,
            alignedStrategiesCount: r.ignition.alignedStrategiesCount,
            totalStrategies: r.ignition.totalStrategies,
            reliabilityScore: r.reliabilityScore,
            reliabilityLabel: r.reliabilityLabelEn,
            entryProximity: r.ignition.entryProximityAr,
            strategySummary,
            strategyVotes: r.ignition.strategyVotes,
            candles: symbolCandles?.scalp || symbolCandles?.primary,
            timeframe: uvTimeframe,
            status: 'Unusual Volume Detected',
            statusAr: 'ارتفاع حجم تداول غير معتاد',
            indicatorsSummary: `Vol20 ${vol20.toFixed(2)}x | Vol50 ${vol50.toFixed(2)}x | RSI ${r.primaryIndicators.rsi.toFixed(1)}`,
            reason: `Unusual trading volume detected (${vol20.toFixed(2)}x 20-bar avg · ${vol50.toFixed(2)}x 50-bar avg)`,
            reasonAr: `تم رصد ارتفاع غير معتاد في حجم التداول (${vol20.toFixed(2)}x من متوسط 20 شمعة · ${vol50.toFixed(2)}x من متوسط 50 شمعة)`,
            riskFactors: riskSummary,
            riskFactorsAr: riskSummaryAr,
            binanceUrl: r.binanceUrl,
            ...uvOppMeta,
          },
          {
            skipOutcomeTracking: true,
            enableUnusualVolumeTelegram: unusualVolumeTelegramEnabled,
          }
        );
      }
    }

    const openSymbols = platformStore
      .getPaperPortfolio()
      .positions.filter((p) => isPaperPositionOpen(p.status))
      .map((p) => p.symbol);
    const pinnedSym = platformStore.getPaperPortfolio().config.pinnedScalpSymbol;
    binanceService.setPrioritySymbols([
      'BTCUSDT',
      ...openSymbols,
      ...(pinnedSym ? [pinnedSym] : []),
      ...results.slice(0, 8).map((r) => r.symbol),
    ]);

    await this.evaluateTrackedSignalOutcomes(true);
    return summary;
  }

  async evaluateTrackedSignalOutcomes(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - this.lastOutcomeEvalAt < 1200) return;
    if (this.outcomeEvalBusy) return;

    this.outcomeEvalBusy = true;
    this.lastOutcomeEvalAt = now;

    try {
      const records = storage.getTrackedSignals();
      const paperPortfolio = platformStore.getPaperPortfolio();
      const hasOpenPaper = paperPortfolio.positions.some((p) =>
        isPaperPositionOpen(p.status)
      );
      const liveTickers = new Map(
        binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t.lastPrice])
      );
      for (const r of this.results) {
        if (!liveTickers.has(r.symbol) && r.price > 0) {
          liveTickers.set(r.symbol, r.price);
        }
      }

      if (liveTickers.size > 0) {
        try {
          platformStore.evaluateActiveRealOutcomes(liveTickers, now);
        } catch {
          // Non-fatal outcome evaluation error
        }
      }

      if (!records.length && !hasOpenPaper) return;

      if (hasOpenPaper) {
        const prevOpenIds = new Set(
          paperPortfolio.positions
            .filter((p) => isPaperPositionOpen(p.status))
            .map((p) => p.id)
        );
        const paperEval = evaluatePaperPortfolioTick(
          paperPortfolio,
          liveTickers,
          now
        );
        if (paperEval.changed) {
          platformStore.savePaperPortfolio(paperEval.portfolio);
          for (const pos of paperEval.portfolio.positions) {
            if (prevOpenIds.has(pos.id) && !isPaperPositionOpen(pos.status)) {
              this.maybeRotatePinnedScalpAfterProfit(pos);
              this.maybeTriggerGeneralAutoRehuntAfterProfit(pos);
              this.maybePerformIntelligentRotation(pos);
              void this.recordUnifiedSpotTradeClosed(pos);
            }
          }
          this.emitPaperUpdate();
        }

        // 1. Periodic Binance Account & LIMIT Order Reconciliation (every 20s)
        const hasOpenLive = paperEval.portfolio.positions.some(
          (p) => isPaperPositionOpen(p.status) && p.executionMode === 'live_binance'
        );
        if (hasOpenLive && (force || now - this.lastReconcileAt >= 20_000)) {
          this.lastReconcileAt = now;
          const liveToSync = platformStore
            .getPaperPortfolio()
            .positions.filter(
              (p) => isPaperPositionOpen(p.status) && p.executionMode === 'live_binance'
            );
          for (const pos of liveToSync) {
            if (liveCloseInFlight.has(pos.id)) continue;
            liveCloseInFlight.add(pos.id);
            try {
              const rec = await binanceSpotTrader.reconcileSpotPosition({
                symbol: pos.symbol,
                baseAsset: pos.baseAsset,
                expectedQty: pos.remainingQty,
                binanceExitOrderId: pos.binanceExitOrderId,
                binanceSlOrderId: pos.binanceSlOrderId,
                binanceOrderListId: pos.binanceOrderListId,
                openedAt: pos.openedAt,
              });

              if (rec.state === 'exit_order_filled') {
                const exitPrice = rec.exitPrice || (rec.exitReason === 'sl' ? pos.currentStopLoss : pos.binanceExitOrderPrice) || pos.tp1;
                const proceedsUsd = rec.proceedsUsd || pos.remainingQty * exitPrice;
                const filledStatus = rec.exitReason === 'sl' ? 'closed_sl' : 'closed_tp3';
                const closedRes = platformStore.closeLiveBinanceTrade({
                  positionId: pos.id,
                  exitPrice,
                  proceedsUsd,
                  sellCommissionUsd: rec.commissionUsd ?? 0,
                  binanceSellOrderId: rec.sellOrderId || pos.binanceExitOrderId || pos.binanceSlOrderId || '',
                  status: filledStatus,
                });
                const closedPos = closedRes.portfolio.positions.find((p) => p.id === pos.id);
                this.lastReconcileNote =
                  rec.exitReason === 'sl'
                    ? `تم تنفيذ أمر وقف الخسارة STOP_LOSS_LIMIT على ${pos.symbol} (#${rec.sellOrderId})`
                    : `تم تنفيذ أمر البيع المعلق تلقائياً على ${pos.symbol} (#${rec.sellOrderId})`;
                platformStore.addAuditLog({
                  actorUserId: 'system-auto',
                  actorUsername: 'binance-reconciler',
                  action: rec.exitReason === 'sl' ? 'live_binance.stop_loss_filled' : 'live_binance.limit_sell_filled',
                  targetType: 'paper_position',
                  targetId: pos.id,
                  summary:
                    rec.exitReason === 'sl'
                      ? `Binance STOP_LOSS_LIMIT filled on ${pos.symbol} @ $${exitPrice}`
                      : `Binance Maker LIMIT SELL filled on ${pos.symbol} @ $${exitPrice}`,
                  details: {
                    symbol: pos.symbol,
                    exitPrice,
                    proceedsUsd,
                    sellOrderId: rec.sellOrderId,
                    exitReason: rec.exitReason,
                  },
                  ipHash: 'system',
                });
                if (closedPos) {
                  this.maybeRotatePinnedScalpAfterProfit(closedPos);
                  this.maybeTriggerGeneralAutoRehuntAfterProfit(closedPos);
                  this.emitPaperUpdate();
                  await this.recordUnifiedSpotTradeClosed(closedPos);
                }
              } else if (rec.state === 'sold_externally_or_dust') {
                const liveFallback = liveTickers.get(pos.symbol) || pos.currentPrice || pos.entryPrice;
                const exitPrice = rec.exitPrice && rec.exitPrice > 0 ? rec.exitPrice : liveFallback;
                const proceedsUsd =
                  rec.proceedsUsd && rec.proceedsUsd > 0
                    ? rec.proceedsUsd
                    : pos.remainingQty * exitPrice;
                const estNet = proceedsUsd - pos.initialNotionalUsd - pos.feesPaidUsd - (rec.commissionUsd ?? 0);
                const status = rec.exitReason === 'sl' ? 'closed_sl' : estNet > 0 ? 'closed_tp3' : 'closed_manual';
                const closedRes = platformStore.closeLiveBinanceTrade({
                  positionId: pos.id,
                  exitPrice,
                  proceedsUsd,
                  sellCommissionUsd: rec.commissionUsd ?? 0,
                  binanceSellOrderId: rec.sellOrderId || 'RECONCILED_EXTERNAL',
                  status,
                });
                const closedPos = closedRes.portfolio.positions.find((p) => p.id === pos.id);
                this.lastReconcileNote = `تمت مزامنة إغلاق خارجي/يدوي على ${pos.symbol} وتحرير المركز`;
                platformStore.addAuditLog({
                  actorUserId: 'system-auto',
                  actorUsername: 'binance-reconciler',
                  action: 'live_binance.reconciled_external_exit',
                  targetType: 'paper_position',
                  targetId: pos.id,
                  summary: `Reconciled external exit / cleared dust for ${pos.symbol} (${status})`,
                  details: { symbol: pos.symbol, exitPrice, proceedsUsd, status },
                  ipHash: 'system',
                });
                if (closedPos) {
                  this.maybeRotatePinnedScalpAfterProfit(closedPos);
                  this.maybeTriggerGeneralAutoRehuntAfterProfit(closedPos);
                  this.emitPaperUpdate();
                  await this.recordUnifiedSpotTradeClosed(closedPos);
                }
              } else if (rec.state === 'exit_order_canceled') {
                platformStore.setLiveBinanceExitOrder(pos.id, { status: 'CANCELED' });
                const latestCfg = platformStore.getPaperPortfolio().config;
                const retryAllowed = (this.limitSellRetryCooldown.get(pos.id) || 0) <= now;
                if (
                  retryAllowed &&
                  latestCfg.useMakerLimitExit !== false &&
                  !latestCfg.trailingTakeProfitEnabled
                ) {
                  this.limitSellRetryCooldown.set(pos.id, now + 30_000);
                  const freshPos = platformStore.getPaperPortfolio().positions.find((p) => p.id === pos.id);
                  if (freshPos) {
                    await this.placeAndPersistMakerLimitSell(freshPos);
                  }
                }
                this.emitPaperUpdate();
              } else if (rec.state === 'still_open') {
                this.lastReconcileNote = `تطابق الرصيد الحي لـ ${pos.symbol}: ${Number(rec.heldQty ?? pos.remainingQty).toFixed(4)} ${pos.baseAsset}`;
              }
            } finally {
              liveCloseInFlight.delete(pos.id);
            }
          }
        }

        // 2. Smart Conditional Recovery DCA for Live Positions Running Without Stop-Loss (every 15s)
        const latestBeforeDca = platformStore.getPaperPortfolio();
        if (
          hasOpenLive &&
          latestBeforeDca.config.smartDcaEnabled !== false &&
          now - this.lastDcaEvalAt >= 15_000
        ) {
          this.lastDcaEvalAt = now;
          for (const pos of latestBeforeDca.positions) {
            if (!isPaperPositionOpen(pos.status) || pos.executionMode !== 'live_binance') continue;
            if (pos.stageAtEntry.toUpperCase().includes('TREND_PULLBACK') || pos.currentStopLoss > 0) continue;
            if (liveCloseInFlight.has(pos.id)) continue;
            if ((this.dcaCooldown.get(pos.id) || 0) > now) continue;
            const livePrice = liveTickers.get(pos.symbol);
            if (!livePrice || livePrice <= 0) continue;

            const scanMatch = this.results.find((r) => r.symbol === pos.symbol) ?? null;
            const dcaDecision = evaluateSmartConditionalDca({
              position: pos,
              livePrice,
              scanResult: scanMatch,
              config: latestBeforeDca.config,
              btcRegime: this.btcRegime,
            });
            if (!dcaDecision.shouldDca) continue;

            const addUsd = Math.min(
              latestBeforeDca.config.positionSizeUsd ?? 100,
              latestBeforeDca.config.maxSingleOrderUsd ?? 250
            );
            if (!Number.isFinite(addUsd) || addUsd < 10) continue;

            liveCloseInFlight.add(pos.id);
            this.dcaCooldown.set(pos.id, now + 90_000);
            try {
              const acctStatus = await binanceSpotTrader.getStatus(false);
              if (!acctStatus.canTrade || (acctStatus.usdtFreeBalance !== null && acctStatus.usdtFreeBalance < addUsd)) {
                continue;
              }
              if (latestBeforeDca.config.preExecOrderbookGuardEnabled !== false) {
                const depthGuard = await binanceSpotTrader.checkPreExecutionLiquidity(
                  pos.symbol,
                  addUsd,
                  latestBeforeDca.config.targetProfitPct
                );
                if (!depthGuard.ok) continue;
              }

              if (pos.binanceExitOrderId && pos.binanceExitOrderStatus === 'NEW') {
                const cancelRes = await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceExitOrderId);
                if (cancelRes.ok) {
                  platformStore.setLiveBinanceExitOrder(pos.id, { status: 'CANCELED' });
                }
              }

              const addFill = await binanceSpotTrader.placeSpotMarketBuy(pos.symbol, addUsd);
              if (!addFill.ok) continue;

              const addPrice = addFill.avgPrice > 0 ? addFill.avgPrice : livePrice;
              const combinedNotional = pos.initialNotionalUsd + (addFill.cummulativeQuoteQty || addUsd);
              const combinedQty = pos.remainingQty + addFill.executedQty;
              const newAvgEntry = combinedQty > 0 ? combinedNotional / combinedQty : addPrice;
              const nextExits = computeAdaptiveSpotExitLevels(
                newAvgEntry,
                null,
                {
                  ...latestBeforeDca.config,
                  stopLossEnabled: false,
                  useAdaptiveTargets: false,
                },
                { feePct: latestBeforeDca.config.feePct }
              );

              const dcaRes = platformStore.applyLiveBinanceDcaBuy({
                positionId: pos.id,
                addPrice,
                addQty: addFill.executedQty,
                addNotionalUsd: addFill.cummulativeQuoteQty || addUsd,
                addCommissionUsd: addFill.commissionUsd,
                binanceOrderId: addFill.orderId || '',
                nextTp1: nextExits.tp1,
                nextTp2: nextExits.tp2,
                nextTp3: nextExits.tp3,
              });

              platformStore.addAuditLog({
                actorUserId: 'system-auto',
                actorUsername: 'smart-dca-engine',
                action: 'live_binance.smart_dca_buy',
                targetType: 'paper_position',
                targetId: pos.id,
                summary: `Smart DCA add on ${pos.symbol} (+$${(addFill.cummulativeQuoteQty || addUsd).toFixed(2)}) — new avg $${newAvgEntry.toFixed(6)}, TP1 $${nextExits.tp1.toFixed(6)}`,
                details: {
                  symbol: pos.symbol,
                  drawdownPct: dcaDecision.drawdownPct,
                  addPrice,
                  addQty: addFill.executedQty,
                  newAvgEntry,
                  nextTp1: nextExits.tp1,
                },
                ipHash: 'system',
              });

              if (dcaRes.position) {
                await this.placeAndPersistMakerLimitSell(dcaRes.position);
              }
              this.emitPaperUpdate();
            } finally {
              liveCloseInFlight.delete(pos.id);
            }
          }
        }

        // 3. Evaluate live Binance Spot positions for Trailing TP or Market Sell fallback
        const latestPortfolio = platformStore.getPaperPortfolio();
        for (const pos of latestPortfolio.positions) {
          if (!isPaperPositionOpen(pos.status) || pos.executionMode !== 'live_binance') continue;
          if (liveCloseInFlight.has(pos.id)) continue;
          const retryAfter = liveCloseCooldown.get(pos.id) || 0;
          if (now < retryAfter) continue;
          const livePrice = liveTickers.get(pos.symbol);
          if (!livePrice || livePrice <= 0) continue;

          // If Trailing Take-Profit is enabled while a static limit sell exists near TP1, cancel it so winner can run
          if (
            latestPortfolio.config.trailingTakeProfitEnabled &&
            pos.binanceExitOrderId &&
            pos.binanceExitOrderStatus === 'NEW' &&
            livePrice >= pos.tp1 * 0.996
          ) {
            const cRes = await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceExitOrderId);
            if (cRes.ok) {
              platformStore.setLiveBinanceExitOrder(pos.id, { status: 'CANCELED' });
            }
          }

          const isTrendPullbackPos = pos.stageAtEntry.toUpperCase().includes('TREND_PULLBACK');
          const hitStop =
            (isTrendPullbackPos || latestPortfolio.config.stopLossEnabled === true) &&
            pos.currentStopLoss > 0 &&
            livePrice <= pos.currentStopLoss;
          const timeStopMs = Math.max(15, pos.timeStopMinutes ?? 45) * 60_000;
          const tpSpan = pos.tp1 - pos.entryPrice;
          const halfTargetPrice = tpSpan > 0 ? pos.entryPrice + tpSpan * 0.5 : pos.tp1;
          const peakReached = Math.max(livePrice, pos.peakProfitPrice || pos.entryPrice);
          const hitTimeStop =
            isTrendPullbackPos &&
            now - pos.openedAt >= timeStopMs &&
            peakReached < halfTargetPrice;
          const trailingPullback = Math.max(
            0.2,
            Math.min(3, Number(latestPortfolio.config.trailingTakeProfitPullbackPct) || 0.45)
          );
          const peakPrice = pos.peakProfitPrice || livePrice;
          const dropFromPeakPct = peakPrice > 0 ? ((peakPrice - livePrice) / peakPrice) * 100 : 0;
          const hitTrailingTpExit =
            Boolean(latestPortfolio.config.trailingTakeProfitEnabled) &&
            Boolean(pos.trailingTpArmed) &&
            dropFromPeakPct >= trailingPullback &&
            livePrice >= pos.tp1 * 0.996;
          const hitStaticTargetFallback =
            !latestPortfolio.config.trailingTakeProfitEnabled &&
            livePrice >= pos.tp1 &&
            (pos.binanceExitOrderStatus !== 'NEW' || now - pos.openedAt > 8_000);

          if (!hitStop && !hitTimeStop && !hitTrailingTpExit && !hitStaticTargetFallback) continue;

          liveCloseInFlight.add(pos.id);
          try {
            // CRITICAL: Check & cancel any open Binance OCO / LIMIT / STOP_LOSS_LIMIT before MARKET SELL
            let alreadyClosedOnExchange = false;
            for (const checkOrderId of [pos.binanceExitOrderId, pos.binanceSlOrderId].filter(Boolean) as string[]) {
              const verifiedExit = await binanceSpotTrader.verifyOrderFill(pos.symbol, checkOrderId);
              if (verifiedExit.status === 'FILLED' && verifiedExit.executedQty > 0) {
                const limitAvg = verifiedExit.cummulativeQuoteQty / verifiedExit.executedQty;
                const filledStatus = checkOrderId === pos.binanceSlOrderId ? 'closed_sl' : 'closed_tp3';
                const closedRes = platformStore.closeLiveBinanceTrade({
                  positionId: pos.id,
                  exitPrice: limitAvg,
                  proceedsUsd: verifiedExit.cummulativeQuoteQty,
                  sellCommissionUsd: 0,
                  binanceSellOrderId: checkOrderId,
                  status: filledStatus,
                });
                const closedPos = closedRes.portfolio.positions.find((p) => p.id === pos.id);
                if (closedPos) {
                  this.maybeRotatePinnedScalpAfterProfit(closedPos);
                  this.maybeTriggerGeneralAutoRehuntAfterProfit(closedPos);
                  this.emitPaperUpdate();
                  await this.recordUnifiedSpotTradeClosed(closedPos);
                }
                alreadyClosedOnExchange = true;
                break;
              }
            }
            if (alreadyClosedOnExchange) continue;

            if (pos.binanceOrderListId) {
              await binanceSpotTrader.cancelOrderList(pos.symbol, pos.binanceOrderListId);
              platformStore.setLiveBinanceExitOrder(pos.id, { status: 'CANCELED' });
            } else {
              if (pos.binanceExitOrderId) {
                await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceExitOrderId);
              }
              if (pos.binanceSlOrderId) {
                await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceSlOrderId);
              }
              if (pos.binanceExitOrderId || pos.binanceSlOrderId) {
                platformStore.setLiveBinanceExitOrder(pos.id, { status: 'CANCELED' });
              }
            }

            const sellRes = await binanceSpotTrader.placeSpotMarketSell(
              pos.symbol,
              pos.baseAsset,
              pos.remainingQty
            );
            if (sellRes.ok) {
              liveCloseCooldown.delete(pos.id);
              const closeStatus = hitStop
                ? pos.currentStopLoss >= pos.entryPrice
                  ? 'closed_breakeven'
                  : 'closed_sl'
                : hitTimeStop
                  ? 'closed_manual'
                  : 'closed_tp3';
              const closedRes = platformStore.closeLiveBinanceTrade({
                positionId: pos.id,
                exitPrice: sellRes.avgPrice || livePrice,
                proceedsUsd: sellRes.cummulativeQuoteQty || pos.remainingQty * livePrice,
                sellCommissionUsd: sellRes.commissionUsd,
                binanceSellOrderId: sellRes.orderId || '',
                status: closeStatus,
              });
              const closedPos = closedRes.portfolio.positions.find((p) => p.id === pos.id);
              platformStore.addAuditLog({
                actorUserId: 'system-auto',
                actorUsername: 'auto-spot-engine',
                action: hitTimeStop
                  ? 'live_binance.time_stop_45m_sell'
                  : hitTrailingTpExit
                    ? 'live_binance.trailing_tp_sell'
                    : 'live_binance.auto_market_sell',
                targetType: 'paper_position',
                targetId: pos.id,
                summary: hitTimeStop
                  ? `Executed 45m time-stop Binance Spot MARKET SELL for ${pos.symbol}`
                  : `Executed automated Binance Spot MARKET SELL for ${pos.symbol} (${closeStatus})`,
                details: {
                  symbol: pos.symbol,
                  exitPrice: sellRes.avgPrice || livePrice,
                  proceedsUsd: sellRes.cummulativeQuoteQty,
                  binanceSellOrderId: sellRes.orderId,
                  status: closeStatus,
                },
                ipHash: 'system',
              });
              if (closedPos) {
                this.maybeRotatePinnedScalpAfterProfit(closedPos);
                this.maybeTriggerGeneralAutoRehuntAfterProfit(closedPos);
              }
              this.emitPaperUpdate();
              if (closedPos) {
                await this.recordUnifiedSpotTradeClosed(closedPos);
              }
            } else {
              liveCloseCooldown.set(pos.id, now + 20_000);
              platformStore.addAuditLog({
                actorUserId: 'system-auto',
                actorUsername: 'auto-spot-engine',
                action: 'live_binance.auto_sell_retry_wait',
                targetType: 'paper_position',
                targetId: pos.id,
                summary: `Deferred Binance Spot MARKET SELL retry for ${pos.symbol}: ${sellRes.error || 'Unknown error'}`,
                details: { symbol: pos.symbol, error: sellRes.error || 'Unknown error' },
                ipHash: 'system',
              });
            }
          } finally {
            liveCloseInFlight.delete(pos.id);
          }
        }

        // 4. Stagnant Capital Time-Stop Rotation (every 30s when stagnantExitMinutes > 0 & stronger ready setup exists)
        const latestBeforeStagnant = platformStore.getPaperPortfolio();
        const stagnantMaxMins = Math.max(0, Number(latestBeforeStagnant.config.stagnantExitMinutes ?? 0));
        if (
          stagnantMaxMins > 0 &&
          latestBeforeStagnant.config.autoTradingEnabled &&
          now - this.lastStagnantEvalAt >= 30_000 &&
          this.results.length > 0
        ) {
          this.lastStagnantEvalAt = now;
          const openSyms = new Set(
            latestBeforeStagnant.positions
              .filter((p) => isPaperPositionOpen(p.status))
              .map((p) => p.symbol)
          );
          const tickerObjs = new Map(
            binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
          );
          const queued = evaluateQueuedAutoOpportunities({
            results: this.results,
            liveTickers: tickerObjs.size > 0 ? tickerObjs : undefined,
            config: latestBeforeStagnant.config,
            openSymbols: openSyms,
            btcRegime: this.btcRegime,
            nowMs: now,
            limit: 6,
          });

          for (const pos of latestBeforeStagnant.positions) {
            if (!isPaperPositionOpen(pos.status)) continue;
            if (pos.stageAtEntry.toUpperCase().includes('TREND_PULLBACK')) continue;
            if (liveCloseInFlight.has(pos.id)) continue;
            const livePrice = liveTickers.get(pos.symbol) || pos.currentPrice;
            if (!livePrice || livePrice <= 0) continue;

            const hasStrongerReadyCandidate = queued.some(
              (q) => !openSyms.has(q.symbol) && q.symbol !== pos.symbol && q.readyToEnter
            );
            const decision = evaluateStagnantPositionExit({
              position: pos,
              livePrice,
              stagnantExitMinutes: stagnantMaxMins,
              feePct: latestBeforeStagnant.config.feePct,
              hasStrongerReadyCandidate,
              nowMs: now,
            });
            if (!decision.shouldExit) continue;

            if (pos.executionMode === 'live_binance') {
              liveCloseInFlight.add(pos.id);
              try {
                if (pos.binanceOrderListId) {
                  await binanceSpotTrader.cancelOrderList(pos.symbol, pos.binanceOrderListId);
                  platformStore.setLiveBinanceExitOrder(pos.id, { status: 'CANCELED' });
                } else {
                  if (pos.binanceExitOrderId) {
                    const verifiedExit = await binanceSpotTrader.verifyOrderFill(pos.symbol, pos.binanceExitOrderId);
                    if (verifiedExit.status === 'FILLED' && verifiedExit.executedQty > 0) {
                      const limitAvg = verifiedExit.cummulativeQuoteQty / verifiedExit.executedQty;
                      const closedRes = platformStore.closeLiveBinanceTrade({
                        positionId: pos.id,
                        exitPrice: limitAvg,
                        proceedsUsd: verifiedExit.cummulativeQuoteQty,
                        sellCommissionUsd: 0,
                        binanceSellOrderId: pos.binanceExitOrderId,
                        status: 'closed_tp3',
                      });
                      const closedPos = closedRes.portfolio.positions.find((p) => p.id === pos.id);
                      this.emitPaperUpdate();
                      if (closedPos) await this.recordUnifiedSpotTradeClosed(closedPos);
                      continue;
                    }
                    await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceExitOrderId);
                    platformStore.setLiveBinanceExitOrder(pos.id, { status: 'CANCELED' });
                  }
                  if (pos.binanceSlOrderId) {
                    await binanceSpotTrader.cancelOrder(pos.symbol, pos.binanceSlOrderId);
                  }
                }

                const sellRes = await binanceSpotTrader.placeSpotMarketSell(
                  pos.symbol,
                  pos.baseAsset,
                  pos.remainingQty
                );
                if (sellRes.ok) {
                  const closedRes = platformStore.closeLiveBinanceTrade({
                    positionId: pos.id,
                    exitPrice: sellRes.avgPrice || livePrice,
                    proceedsUsd: sellRes.cummulativeQuoteQty || pos.remainingQty * livePrice,
                    sellCommissionUsd: sellRes.commissionUsd,
                    binanceSellOrderId: sellRes.orderId || '',
                    status: 'closed_manual',
                  });
                  const closedPos = closedRes.portfolio.positions.find((p) => p.id === pos.id);
                  platformStore.addAuditLog({
                    actorUserId: 'system-auto',
                    actorUsername: 'stagnant-capital-rotator',
                    action: 'live_binance.stagnant_rotation',
                    targetType: 'paper_position',
                    targetId: pos.id,
                    summary: decision.reasonEn,
                    details: {
                      symbol: pos.symbol,
                      heldMinutes: decision.heldMinutes,
                      currentNetPct: decision.currentNetPct,
                    },
                    ipHash: 'system',
                  });
                  this.emitPaperUpdate();
                  if (closedPos) {
                    await this.recordUnifiedSpotTradeClosed(closedPos);
                  }
                }
              } finally {
                liveCloseInFlight.delete(pos.id);
              }
            } else {
              const closedRes = platformStore.closePaperTrade(pos.id, livePrice);
              if (closedRes.ok) {
                const closedPos = closedRes.portfolio.positions.find((p) => p.id === pos.id);
                platformStore.addAuditLog({
                  actorUserId: 'system-auto',
                  actorUsername: 'stagnant-capital-rotator',
                  action: 'paper_trade.stagnant_rotation',
                  targetType: 'paper_position',
                  targetId: pos.id,
                  summary: decision.reasonEn,
                  details: {
                    symbol: pos.symbol,
                    heldMinutes: decision.heldMinutes,
                    currentNetPct: decision.currentNetPct,
                  },
                  ipHash: 'system',
                });
                this.emitPaperUpdate();
                if (closedPos) {
                  await this.recordUnifiedSpotTradeClosed(closedPos);
                }
              }
            }
          }
        }
      }

      if (!records.length) return;

      let anyChanged = false;
      const pendingReplies: Array<{
        record: (typeof records)[number];
        milestone: 'tp1' | 'tp2' | 'tp3' | 'sl';
        hitPrice: number;
      }> = [];

      for (const record of records) {
        if (record.closedAt) continue;
        const livePrice = liveTickers.get(record.symbol);
        if (!livePrice || livePrice <= 0) continue;

        const { updated, milestone } = evaluateSignalMilestoneStep(
          record,
          livePrice,
          now
        );

        const changed =
          updated.status !== record.status ||
          updated.closedAt !== record.closedAt ||
          Math.abs(updated.currentPnlPct - record.currentPnlPct) >= 0.05 ||
          updated.highestPrice !== record.highestPrice;

        if (changed) {
          storage.upsertTrackedSignal(updated);
          anyChanged = true;
        }

        if (milestone) {
          anyChanged = true;
          if (updated.source === 'telegram') {
            pendingReplies.push({
              record: updated,
              milestone,
              hitPrice: livePrice,
            });
          }
        }
      }

      for (const item of pendingReplies) {
        try {
          await telegramService.sendOutcomeMilestoneReply(
            item.record,
            item.milestone,
            item.hitPrice
          );
        } catch {
          // Do not abort outcome loop if Telegram reply fails
        }
      }

      if (anyChanged) {
        this.emitOutcomesUpdate();
      }
    } finally {
      this.outcomeEvalBusy = false;
    }
  }
}

export const scannerRunner = new ScannerRunner();
