import { buildCalibrationReport, type CalibrationSample } from './calibration.ts';
import { calcIndicators, filterClosedCandles } from './indicators.ts';
import { evaluatePreExplosionEngine } from './preExplosion.ts';
import { DEFAULT_PRE_EXPLOSION_WEIGHTS } from './defaultSettings.ts';
import {
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateMomentum,
  evaluatePreBreakout,
  evaluateScalping,
  evaluateScalpingExplosion,
} from './strategies.ts';
import type {
  BacktestConfig,
  BacktestRegimeStats,
  BacktestSensitivityCell,
  BacktestSignalTrade,
  BacktestSplitStats,
  BacktestSummary,
  Candle,
  ExplosionConfig,
  IndicatorSnapshot,
  PreExplosionWeights,
  Timeframe,
} from './types.ts';


const TIMEFRAME_MS: Partial<Record<Timeframe, number>> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
};

/**
 * Minimum causal history required before a strategy is evaluated.
 * This is indicator readiness, not a claim that the strategy is profitable.
 */
export function getTimeframeDurationMs(timeframe: Timeframe): number {
  return TIMEFRAME_MS[timeframe] ?? 0;
}

/**
 * Returns only higher-timeframe bars whose close timestamp was available
 * when the primary decision candle closed. The input is expected to have
 * already passed the shared closed-candle/data-validity filter.
 */
export function getCausallyAvailableConfirmationCandles(
  candles: Candle[],
  decisionCloseTime: number
): Candle[] {
  return candles.filter((candle) => candle.closeTime <= decisionCloseTime);
}

export function getBacktestWarmupBars(
  strategy: BacktestConfig['strategy'],
  timeframe: Timeframe
): number {
  if (strategy === 'scalping') return 200; // explicit EMA200 condition
  if (
    strategy === 'earlyDetection' ||
    strategy === 'preBreakout' ||
    strategy === 'scalpingExplosion'
  ) {
    return 120; // 20-bar Bollinger calculation plus up to 100 width observations
  }
  if (strategy === 'preExplosion') {
    const intervalMs = TIMEFRAME_MS[timeframe];
    const rollingDayBars = intervalMs
      ? Math.ceil(86_400_000 / intervalMs)
      : 120;
    return Math.max(120, rollingDayBars);
  }
  // Momentum and Breakout treat EMA200 as optional in their current evaluators.
  return 60;
}


/**
 * Calculates a true rolling 24-hour quote volume from historical candles.
 * Returns null when the supplied history does not cover the full 24-hour window.
 */
export function calculateRollingQuoteVolume24h(
  candles: Candle[],
  timeframe: Timeframe
): number | null {
  const intervalMs = TIMEFRAME_MS[timeframe];
  const last = candles[candles.length - 1];
  if (!intervalMs || !last || candles.length === 0) return null;

  const windowStart = last.closeTime - 86_400_000;
  const windowCandles = candles.filter((c) => c.closeTime > windowStart);
  const expectedBars = Math.floor(86_400_000 / intervalMs);
  if (
    windowCandles.length < expectedBars ||
    windowCandles[0].openTime > windowStart + intervalMs
  ) {
    return null;
  }

  const quoteVolume = windowCandles.reduce(
    (sum, candle) => sum + (candle.quoteVol ?? candle.v * candle.c),
    0
  );
  return Number.isFinite(quoteVolume) && quoteVolume > 0 ? quoteVolume : null;
}

function classifyBarRegime(
  ind: IndicatorSnapshot
): 'bullish' | 'bearish' | 'ranging' {
  if (ind.lastClose > ind.ema21 && ind.ema9 > ind.ema21 && ind.ema21SlopePct > 0.1) {
    return 'bullish';
  }
  if (ind.lastClose < ind.ema21 && ind.ema9 < ind.ema21 && ind.ema21SlopePct < -0.1) {
    return 'bearish';
  }
  return 'ranging';
}

/**
 * Per-trade Sharpe-like ratio. This is deliberately NOT annualized:
 * trade intervals are irregular and cannot be annualized from trade count alone.
 */
export function calculateUnannualizedTradeSharpe(returnsPct: number[]): number | null {
  if (returnsPct.length < 2 || returnsPct.some((value) => !Number.isFinite(value))) {
    return null;
  }
  const mean = returnsPct.reduce((sum, value) => sum + value, 0) / returnsPct.length;
  const variance =
    returnsPct.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (returnsPct.length - 1);
  const standardDeviation = Math.sqrt(variance);
  if (standardDeviation <= 1e-6) return null;
  return Number((mean / standardDeviation).toFixed(2));
}

function summarizeTradeSubset(
  label: string,
  barsCount: number,
  trades: BacktestSignalTrade[]
): BacktestSplitStats {
  const signalCount = trades.length;
  const wins = trades.filter((t) => t.netReturnPct > 0);
  const losses = trades.filter((t) => t.netReturnPct <= 0);
  const grossWin = wins.reduce((s, t) => s + t.netReturnPct, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netReturnPct, 0));

  const profitFactor =
    grossLoss > 0
      ? Number((grossWin / grossLoss).toFixed(2))
      : grossWin > 0
        ? Number((grossWin).toFixed(2))
        : 0;
  const expectancyPct = signalCount
    ? Number(
        (trades.reduce((s, t) => s + t.netReturnPct, 0) / signalCount).toFixed(3)
      )
    : 0;

  let equity = 100;
  let peak = 100;
  let maxDrawdownPct = 0;
  for (const t of trades) {
    equity *= 1 + t.netReturnPct / 100;
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  const sharpeRatio = calculateUnannualizedTradeSharpe(
    trades.map((trade) => trade.netReturnPct)
  );

  return {
    label,
    barsCount,
    signalCount,
    winRatePct: signalCount
      ? Number(((wins.length / signalCount) * 100).toFixed(1))
      : 0,
    netProfitPct: Number((equity - 100).toFixed(2)),
    profitFactor,
    expectancyPct,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    sharpeRatio,
  };
}

/**
 * Enforces explicit phase acceptance for historical evaluations.
 * Failure/risk phases are never accepted by default. Breakout entries require
 * the evaluator's confirmed-breakout phase; a high score alone is insufficient.
 */
export function isBacktestPhaseAllowed(
  strategy: BacktestConfig['strategy'],
  classification: string,
  allowedPhases?: string[]
): boolean {
  const normalized = classification
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (
    normalized.startsWith('failed_breakout') ||
    normalized.startsWith('false_breakout') ||
    normalized === 'high_volatility_risk'
  ) {
    return false;
  }

  if (strategy === 'preBreakout' && normalized === 'compression_only') {
    return false;
  }

  if (allowedPhases?.length) {
    const allow = new Set(
      allowedPhases.map((phase) =>
        phase.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
      )
    );
    return allow.has(normalized);
  }

  if (strategy === 'breakout') {
    return normalized === 'breakout_confirmed';
  }

  return true;
}

/**
 * Strictly zero-lookahead historical backtesting engine.
 * - At bar `i`, indicators and strategy scores ONLY see `candles.slice(0, i + 1)`.
 * - Entry is simulated at `candles[i + 1].o`.
 * - Forward exit checks SL/TP intrabar strictly sequentially with a conservative
 *   tie-breaker: if both SL and TP occur in the same bar `j`, SL is assumed hit first.
 * - Computes Profit Factor, Expectancy, Sharpe, MAE/MFE, IS/OOS splits,
 *   Walk-Forward Folds, Regime Breakdown, Fee/Slippage Sensitivity, and Empirical Calibration.
 */
export function runBacktest(
  candles: Candle[],
  config: BacktestConfig,
  explosionConfig?: Partial<ExplosionConfig>,
  confirmationCandles?: Candle[]
): BacktestSummary {
  // Backtests must never treat a still-forming candle as historical evidence.
  const closedCandles = filterClosedCandles(candles, config.asOfMs ?? Date.now());
  // lookbackBars is the complete trailing historical window, including warmup.
  // A non-positive/invalid value preserves the legacy "use all supplied history" behavior.
  const requestedLookbackBars =
    Number.isFinite(config.lookbackBars) && config.lookbackBars > 0
      ? Math.max(1, Math.floor(config.lookbackBars))
      : closedCandles.length;
  candles = closedCandles.slice(-requestedLookbackBars);
  const warmupBars = getBacktestWarmupBars(config.strategy, config.timeframe);
  const firstEvaluationIndex = warmupBars - 1;
  const holdingBars = Math.max(1, config.holdingBars);
  const endIdx = candles.length - holdingBars - 1;
  const roundTripCostPct = config.feePct * 2 + config.slippagePct * 2;
  const confirmationTimeframe = config.confirmTimeframe ?? config.timeframe;
  const requiresHigherTimeframe =
    config.strategy === 'earlyDetection' && confirmationTimeframe !== config.timeframe;
  if (requiresHigherTimeframe) {
    if (getTimeframeDurationMs(confirmationTimeframe) <= getTimeframeDurationMs(config.timeframe)) {
      throw new Error('Early Detection confirmation timeframe must be higher than the primary timeframe');
    }
    if (!confirmationCandles?.length) {
      throw new Error('Higher-timeframe confirmation candles are required when confirmTimeframe is selected');
    }
  }
  const closedConfirmationCandles = requiresHigherTimeframe
    ? filterClosedCandles(confirmationCandles ?? [], config.asOfMs ?? Date.now()).sort(
        (a, b) => a.closeTime - b.closeTime
      )
    : [];
  const confirmationWarmupBars = requiresHigherTimeframe
    ? getBacktestWarmupBars('earlyDetection', confirmationTimeframe)
    : 0;
  let confirmationEvaluations = 0;

  const trades: BacktestSignalTrade[] = [];
  const rawReturns: number[] = [];
  let lastSignalIdx = -999;
  let lastExitIdx = -1;
  const cooldownBars = Math.max(2, Math.floor(holdingBars / 2));

  const expCfg: ExplosionConfig = {
    timeframe: config.timeframe,
    rsiThreshold: explosionConfig?.rsiThreshold ?? 20,
    bbPeriod: explosionConfig?.bbPeriod ?? 20,
    bbStdDev: explosionConfig?.bbStdDev ?? 2,
    stochPeriod: explosionConfig?.stochPeriod ?? 14,
    relVolThreshold: explosionConfig?.relVolThreshold ?? 1.5,
  };

  for (let i = firstEvaluationIndex; i <= endIdx; i++) {
    // One virtual position at a time: the next entry cannot precede the prior exit.
    if (i < lastExitIdx || i - lastSignalIdx < cooldownBars) continue;

    // Zero look-ahead slice: strictly up to bar i (closed candle)
    const slice = candles.slice(0, i + 1);
    const ind = calcIndicators(
      slice,
      config.strategy === 'explosion'
        ? {
            bbPeriod: expCfg.bbPeriod,
            bbStdDev: expCfg.bbStdDev,
            stochPeriod: expCfg.stochPeriod,
          }
        : undefined
    );

    let score = 0;
    let classification = '';

    if (config.strategy === 'preExplosion') {
      const quoteVolume24h = calculateRollingQuoteVolume24h(slice, config.timeframe);
      // Do not fabricate 24h liquidity from 24 bars or use current live ticker data
      // inside a historical bar. Insufficient 24h history means no valid signal.
      if (quoteVolume24h === null) continue;
      const res = evaluatePreExplosionEngine({
        candles: slice,
        primaryTf: config.timeframe,
        quoteVolume24h,
        primaryInd: ind,
        weights: { ...DEFAULT_PRE_EXPLOSION_WEIGHTS, ...config.preExplosionWeights },
        nowMs: slice[slice.length - 1].closeTime,
      });
      score = res.preExplosionScore;
      classification = res.lifecycle.stage;
    } else if (config.strategy === 'earlyDetection') {
      let confirmTimeframe = config.timeframe;
      let confirmInd = ind;
      if (requiresHigherTimeframe) {
        const confirmSlice = getCausallyAvailableConfirmationCandles(
          closedConfirmationCandles,
          slice[slice.length - 1].closeTime
        );
        // Do not silently fall back to same-timeframe confirmation while the
        // requested higher timeframe is still warming up.
        if (confirmSlice.length < confirmationWarmupBars) continue;
        confirmTimeframe = confirmationTimeframe;
        confirmInd = calcIndicators(confirmSlice);
        confirmationEvaluations++;
      }
      const res = evaluateEarlyDetection(
        slice,
        config.timeframe,
        ind,
        confirmTimeframe,
        confirmInd
      );
      score = res.score;
      classification = res.classification;
    } else if (config.strategy === 'explosion') {
      const res = evaluateExplosion(ind, expCfg);
      score = res.score;
      classification = res.phaseEn;
    } else if (config.strategy === 'preBreakout') {
      const res = evaluatePreBreakout(slice, ind, config.timeframe);
      score = res.score;
      classification = res.phaseEn;
    } else if (config.strategy === 'momentum') {
      const res = evaluateMomentum(slice, ind, config.timeframe);
      score = res.score;
      classification = res.phaseEn;
    } else if (config.strategy === 'scalpingExplosion') {
      const res = evaluateScalpingExplosion(slice, ind, config.timeframe);
      score = res.score;
      classification = res.phaseEn;
    } else if (config.strategy === 'scalping') {
      const res = evaluateScalping(ind, config.timeframe);
      score = res.score;
      classification = res.phaseEn;
    } else if (config.strategy === 'breakout') {
      const res = evaluateBreakout(slice, ind, config.timeframe);
      score = res.score;
      classification = res.phaseEn;
    }

    if (score < config.minScore) continue;
    if (!isBacktestPhaseAllowed(config.strategy, classification, config.allowedPhases)) {
      continue;
    }

    // Entry simulated at next bar open (realistic execution without look-ahead)
    const entryCandle = candles[i + 1];
    const entryPrice = entryCandle.o;
    if (entryPrice <= 0) continue;

    let stopLossPrice: number | undefined;
    let takeProfitPrice: number | undefined;

    if (config.stopLossPct && config.stopLossPct > 0) {
      stopLossPrice = entryPrice * (1 - config.stopLossPct / 100);
    } else if (config.useAtrStops) {
      const slMult = config.slAtrMult ?? 1.5;
      stopLossPrice = Math.max(entryPrice * 0.85, entryPrice - ind.atr * slMult);
    }

    if (config.takeProfitPct && config.takeProfitPct > 0) {
      takeProfitPrice = entryPrice * (1 + config.takeProfitPct / 100);
    } else if (config.useAtrStops) {
      const tpMult = config.tpAtrMult ?? 3.0;
      takeProfitPrice = entryPrice + ind.atr * tpMult;
    }

    let exitPrice = candles[i + holdingBars].c;
    let exitIndex = i + holdingBars;
    let exitReason: BacktestSignalTrade['exitReason'] = 'horizon';
    let intrabarAmbiguousConservativeSl = false;
    let maxHigh = entryPrice;
    let minLow = entryPrice;

    for (let j = i + 1; j <= i + holdingBars; j++) {
      const bar = candles[j];
      if (bar.h > maxHigh) maxHigh = bar.h;
      if (bar.l < minLow) minLow = bar.l;

      const hitSl = stopLossPrice !== undefined && bar.l <= stopLossPrice;
      const hitTp = takeProfitPrice !== undefined && bar.h >= takeProfitPrice;

      // Conservative tie-breaker: when both SL & TP fall inside the same bar range, assume SL hit first
      if (hitSl && hitTp) {
        exitPrice = bar.o <= stopLossPrice! ? bar.o : stopLossPrice!;
        exitIndex = j;
        exitReason = 'sl';
        intrabarAmbiguousConservativeSl = true;
        break;
      }
      if (hitSl) {
        // Stop-market gap: if the bar opens beyond the stop, use the worse open fill.
        exitPrice = bar.o <= stopLossPrice! ? bar.o : stopLossPrice!;
        exitIndex = j;
        exitReason = 'sl';
        break;
      }
      if (hitTp) {
        // A favorable gap through a resting limit target receives the better opening price.
        exitPrice = bar.o >= takeProfitPrice! ? bar.o : takeProfitPrice!;
        exitIndex = j;
        exitReason = 'tp';
        break;
      }
    }

    const rawReturnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
    const netReturnPct = rawReturnPct - roundTripCostPct;
    const maxFavorablePct = ((maxHigh - entryPrice) / entryPrice) * 100;
    const maxAdversePct = ((minLow - entryPrice) / entryPrice) * 100;

    // A trade is successful only when the realized net return is positive.
    // Favorable excursion (MFE) is diagnostic and must never count as a win.
    const conditionMet = netReturnPct > 0;

    rawReturns.push(rawReturnPct);
    trades.push({
      index: i,
      exitIndex,
      time: entryCandle.openTime,
      entryPrice,
      exitPrice,
      stopLossPrice,
      takeProfitPrice,
      exitReason,
      intrabarAmbiguousConservativeSl,
      maxFavorablePct,
      maxAdversePct,
      maePct: Number(maxAdversePct.toFixed(2)),
      mfePct: Number(maxFavorablePct.toFixed(2)),
      netReturnPct,
      score,
      classification,
      conditionMet,
      marketRegime: classifyBarRegime(ind),
    });
    lastSignalIdx = i;
    lastExitIdx = exitIndex;
  }

  const signalCount = trades.length;
  const conditionMetCount = trades.filter((t) => t.conditionMet).length;
  const winningTrades = trades.filter((t) => t.netReturnPct > 0);
  const losingTrades = trades.filter((t) => t.netReturnPct <= 0);
  const winAfterFeesCount = winningTrades.length;

  const avgNetMovePct = signalCount
    ? trades.reduce((s, t) => s + t.netReturnPct, 0) / signalCount
    : 0;
  const avgMaxFavorablePct = signalCount
    ? trades.reduce((s, t) => s + t.maxFavorablePct, 0) / signalCount
    : 0;

  const overallStats = summarizeTradeSubset('Overall', candles.length, trades);
  const avgWinPct = winningTrades.length
    ? Number(
        (
          winningTrades.reduce((s, t) => s + t.netReturnPct, 0) /
          winningTrades.length
        ).toFixed(2)
      )
    : 0;
  const avgLossPct = losingTrades.length
    ? Number(
        (
          losingTrades.reduce((s, t) => s + t.netReturnPct, 0) /
          losingTrades.length
        ).toFixed(2)
      )
    : 0;

  const avgMaePct = signalCount
    ? Number(
        (
          trades.reduce((s, t) => s + t.maxAdversePct, 0) / signalCount
        ).toFixed(2)
      )
    : 0;
  const avgMfePct = Number(avgMaxFavorablePct.toFixed(2));

  const slHitCount = trades.filter((t) => t.exitReason === 'sl').length;
  const tpHitCount = trades.filter((t) => t.exitReason === 'tp').length;
  const horizonExitCount = trades.filter((t) => t.exitReason === 'horizon').length;
  const conservativeTieBreakCount = trades.filter(
    (t) => t.intrabarAmbiguousConservativeSl
  ).length;

  // In-Sample (first 65%) vs Out-of-Sample (last 35%) split.
  const evaluationBarsCount = Math.max(0, endIdx - firstEvaluationIndex + 1);
  const splitIdx =
    evaluationBarsCount > 0
      ? firstEvaluationIndex + Math.floor((evaluationBarsCount - 1) * 0.65)
      : firstEvaluationIndex - 1;
  const isTrades = trades.filter((t) => t.index <= splitIdx);
  const oosTrades = trades.filter((t) => t.index > splitIdx);
  const inSample = summarizeTradeSubset(
    'In-Sample (65%)',
    splitIdx >= firstEvaluationIndex ? splitIdx - firstEvaluationIndex + 1 : 0,
    isTrades
  );
  const outOfSample = summarizeTradeSubset(
    'Out-of-Sample (35%)',
    Math.max(0, endIdx - splitIdx),
    oosTrades
  );

  // Rolling 3-fold Walk-Forward breakdown.
  const span = evaluationBarsCount;
  const foldSize = span > 0 ? Math.max(1, Math.floor(span / 3)) : 0;
  const walkForwardFolds: BacktestSplitStats[] = [0, 1, 2].map((f) => {
    const fStart = firstEvaluationIndex + f * foldSize;
    const fEnd =
      span === 0
        ? firstEvaluationIndex - 1
        : f === 2
          ? endIdx
          : Math.min(endIdx, fStart + foldSize - 1);
    const foldTrades = trades.filter((t) => t.index >= fStart && t.index <= fEnd);
    return summarizeTradeSubset(
      `WF Fold ${f + 1}`,
      Math.max(0, fEnd - fStart + 1),
      foldTrades
    );
  });

  // Regime Breakdown
  const regimeBreakdown: BacktestRegimeStats[] = (
    ['bullish', 'ranging', 'bearish'] as const
  ).map((reg) => {
    const subset = trades.filter((t) => t.marketRegime === reg);
    const s = summarizeTradeSubset(reg, 0, subset);
    return {
      regime: reg,
      trades: s.signalCount,
      winRatePct: s.winRatePct,
      netProfitPct: s.netProfitPct,
      profitFactor: s.profitFactor,
    };
  });

  // Fee & Slippage Sensitivity Matrix
  const sensitivityMatrix: BacktestSensitivityCell[] = [];
  const feeLevels = [0.05, 0.1, 0.2];
  const slipLevels = [0.0, 0.05, 0.15];
  for (const fee of feeLevels) {
    for (const slip of slipLevels) {
      const rtc = fee * 2 + slip * 2;
      const adjustedTrades: BacktestSignalTrade[] = trades.map((t, idx) => ({
        ...t,
        netReturnPct: rawReturns[idx] - rtc,
      }));
      const stats = summarizeTradeSubset('sens', candles.length, adjustedTrades);
      sensitivityMatrix.push({
        feePct: fee,
        slippagePct: slip,
        roundTripCostPct: Number(rtc.toFixed(2)),
        winRatePct: stats.winRatePct,
        netProfitPct: stats.netProfitPct,
        profitFactor: stats.profitFactor,
        expectancyPct: stats.expectancyPct,
      });
    }
  }

  // Empirical probability calibration across score buckets with 95% Wilson CI
  const calSamples: CalibrationSample[] = trades.map((t) => ({
    score: t.score,
    isWin: t.netReturnPct > 0,
    netReturnPct: t.netReturnPct,
    split: t.index > splitIdx ? 'out_of_sample' : 'in_sample',
  }));
  const calibration = buildCalibrationReport(calSamples, {
    source: 'historical_backtest',
    periodLabel: `${config.symbol} ${config.timeframe} (${candles.length} bars)`,
  });

  return {
    config,
    totalBars: candles.length,
    signalCount,
    conditionMetCount,
    conditionMetRatePct: signalCount
      ? (conditionMetCount / signalCount) * 100
      : 0,
    avgNetMovePct,
    avgMaxFavorablePct,
    maxDrawdownPct: overallStats.maxDrawdownPct,
    winRateAfterFeesPct: signalCount
      ? (winAfterFeesCount / signalCount) * 100
      : 0,
    netProfitPct: overallStats.netProfitPct,
    profitFactor: overallStats.profitFactor,
    expectancyPct: overallStats.expectancyPct,
    avgWinPct,
    avgLossPct,
    sharpeRatio: overallStats.sharpeRatio,
    avgMaePct,
    avgMfePct,
    slHitCount,
    tpHitCount,
    horizonExitCount,
    conservativeTieBreakCount,
    inSample,
    outOfSample,
    walkForwardFolds,
    regimeBreakdown,
    sensitivityMatrix,
    calibration,
    confirmationTimeframeUsed: requiresHigherTimeframe ? confirmationTimeframe : undefined,
    confirmationEvaluations: requiresHigherTimeframe ? confirmationEvaluations : undefined,
    trades,
  };
}

export interface PreExplosionPillarAblationVariant {
  id: string;
  omittedPillar: keyof PreExplosionWeights;
  effectiveWeights: PreExplosionWeights;
  summary: BacktestSummary;
  delta: {
    tradeCount: number;
    netProfitPct: number;
    profitFactor: number;
    expectancyPct: number;
    maxDrawdownPct: number;
    outOfSampleExpectancyPct: number;
  };
}

export interface PreExplosionPillarAblationReport {
  baseline: BacktestSummary;
  variants: PreExplosionPillarAblationVariant[];
  noteEn: string;
}

const PRE_EXPLOSION_PILLARS: Array<keyof PreExplosionWeights> = [
  'accumulation',
  'squeeze',
  'orderFlow',
  'structure',
  'momentum',
  'mtf',
  'liquidity',
];

function normalizeAblationWeights(weights: PreExplosionWeights): PreExplosionWeights {
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  if (total <= 0) return { ...DEFAULT_PRE_EXPLOSION_WEIGHTS };
  if (Math.abs(total - 100) < 0.01) return { ...weights };
  const scale = 100 / total;
  return {
    accumulation: Number((weights.accumulation * scale).toFixed(2)),
    squeeze: Number((weights.squeeze * scale).toFixed(2)),
    orderFlow: Number((weights.orderFlow * scale).toFixed(2)),
    structure: Number((weights.structure * scale).toFixed(2)),
    momentum: Number((weights.momentum * scale).toFixed(2)),
    mtf: Number((weights.mtf * scale).toFixed(2)),
    liquidity: Number((weights.liquidity * scale).toFixed(2)),
  };
}

/**
 * Runs a controlled leave-one-pillar-out experiment for Pre-Explosion.
 * Every run receives the same candles, timeframe, lookback, costs and exits.
 * The omitted pillar is set to zero and the remaining weights are renormalized.
 * This is a diagnostic comparison, not an optimizer or profitability guarantee.
 */
export function runPreExplosionPillarAblations(
  candles: Candle[],
  baseConfig: Omit<BacktestConfig, 'strategy'>
): PreExplosionPillarAblationReport {
  const baseWeights = normalizeAblationWeights({
    ...DEFAULT_PRE_EXPLOSION_WEIGHTS,
    ...baseConfig.preExplosionWeights,
  });
  const baseline = runBacktest(candles, {
    ...baseConfig,
    strategy: 'preExplosion',
    preExplosionWeights: baseWeights,
  });

  const variants = PRE_EXPLOSION_PILLARS.map((omittedPillar) => {
    const rawWeights = {
      ...baseWeights,
      [omittedPillar]: 0,
    };
    const effectiveWeights = normalizeAblationWeights(rawWeights);
    const summary = runBacktest(candles, {
      ...baseConfig,
      strategy: 'preExplosion',
      preExplosionWeights: effectiveWeights,
    });

    return {
      id: `without_${omittedPillar}`,
      omittedPillar,
      effectiveWeights,
      summary,
      delta: {
        tradeCount: summary.signalCount - baseline.signalCount,
        netProfitPct: Number(((summary.netProfitPct ?? 0) - (baseline.netProfitPct ?? 0)).toFixed(3)),
        profitFactor: Number(((summary.profitFactor ?? 0) - (baseline.profitFactor ?? 0)).toFixed(3)),
        expectancyPct: Number(((summary.expectancyPct ?? 0) - (baseline.expectancyPct ?? 0)).toFixed(3)),
        maxDrawdownPct: Number((summary.maxDrawdownPct - baseline.maxDrawdownPct).toFixed(3)),
        outOfSampleExpectancyPct: Number(
          ((summary.outOfSample?.expectancyPct ?? 0) - (baseline.outOfSample?.expectancyPct ?? 0)).toFixed(3)
        ),
      },
    };
  });

  return {
    baseline,
    variants,
    noteEn:
      'Descriptive leave-one-pillar-out results only. Require adequate independent trades, out-of-sample consistency, regime checks and cost sensitivity before drawing conclusions.',
  };
}

export interface BeforeAfterComparisonReport {
  baseline: BacktestSummary;
  enhanced: BacktestSummary;
  falseSignalRateBeforePct: number;
  falseSignalRateAfterPct: number;
  winRateDeltaPct: number;
  profitFactorDelta: number;
  expectancyDeltaPct: number;
  maxDrawdownDeltaPct: number;
}

/**
 * Runs an identical historical window through both legacy `earlyDetection` and
 * the institutional `preExplosion` engine so false-signal reduction, win rate,
 * profit factor, expectancy, and drawdown can be measured objectively.
 */
export function compareBaselineVsPreExplosionBacktest(
  candles: Candle[],
  baseConfig: Omit<BacktestConfig, 'strategy'>
): BeforeAfterComparisonReport {
  const baseline = runBacktest(candles, {
    ...baseConfig,
    strategy: 'earlyDetection',
  });
  const enhanced = runBacktest(candles, {
    ...baseConfig,
    strategy: 'preExplosion',
  });

  const falseSignalRateBeforePct = Number(
    (100 - baseline.winRateAfterFeesPct).toFixed(2)
  );
  const falseSignalRateAfterPct = Number(
    (100 - enhanced.winRateAfterFeesPct).toFixed(2)
  );

  return {
    baseline,
    enhanced,
    falseSignalRateBeforePct,
    falseSignalRateAfterPct,
    winRateDeltaPct: Number(
      (enhanced.winRateAfterFeesPct - baseline.winRateAfterFeesPct).toFixed(2)
    ),
    profitFactorDelta: Number(
      ((enhanced.profitFactor ?? 0) - (baseline.profitFactor ?? 0)).toFixed(2)
    ),
    expectancyDeltaPct: Number(
      ((enhanced.expectancyPct ?? 0) - (baseline.expectancyPct ?? 0)).toFixed(3)
    ),
    maxDrawdownDeltaPct: Number(
      (enhanced.maxDrawdownPct - baseline.maxDrawdownPct).toFixed(2)
    ),
  };
}
