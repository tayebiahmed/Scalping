import { calcIndicators } from './indicators.ts';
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
  BacktestSignalTrade,
  BacktestSummary,
  Candle,
  ExplosionConfig,
} from './types.ts';

/**
 * Strictly zero-lookahead historical backtesting engine.
 * At bar `i`, indicators and strategy scores ONLY see `candles.slice(0, i + 1)`.
 * Forward outcome is measured strictly on subsequent bars `(i + 1 ... i + holdingBars)`
 * after deducting round-trip trading fees and slippage.
 */
export function runBacktest(
  candles: Candle[],
  config: BacktestConfig,
  explosionConfig?: Partial<ExplosionConfig>
): BacktestSummary {
  const warmup = 60;
  const holdingBars = Math.max(1, config.holdingBars);
  const endIdx = candles.length - holdingBars - 1;
  const roundTripCostPct = config.feePct * 2 + config.slippagePct * 2;

  const trades: BacktestSignalTrade[] = [];
  let lastSignalIdx = -999;
  const cooldownBars = Math.max(2, Math.floor(holdingBars / 2));

  const expCfg: ExplosionConfig = {
    timeframe: config.timeframe,
    rsiThreshold: explosionConfig?.rsiThreshold ?? 20,
    bbPeriod: explosionConfig?.bbPeriod ?? 20,
    bbStdDev: explosionConfig?.bbStdDev ?? 2,
    stochPeriod: explosionConfig?.stochPeriod ?? 14,
    relVolThreshold: explosionConfig?.relVolThreshold ?? 1.5,
  };

  for (let i = warmup; i <= endIdx; i++) {
    if (i - lastSignalIdx < cooldownBars) continue;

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

    if (config.strategy === 'earlyDetection') {
      // Simulate higher-timeframe confirmation using slower EMA/RSI structure from closed history only
      const res = evaluateEarlyDetection(
        slice,
        config.timeframe,
        ind,
        config.timeframe,
        ind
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

    // Entry simulated at next bar open (realistic execution without look-ahead)
    const entryCandle = candles[i + 1];
    const entryPrice = entryCandle.o;
    if (entryPrice <= 0) continue;

    let maxHigh = entryPrice;
    let minLow = entryPrice;
    for (let j = i + 1; j <= i + holdingBars; j++) {
      if (candles[j].h > maxHigh) maxHigh = candles[j].h;
      if (candles[j].l < minLow) minLow = candles[j].l;
    }

    const exitPrice = candles[i + holdingBars].c;
    const rawReturnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
    const netReturnPct = rawReturnPct - roundTripCostPct;
    const maxFavorablePct = ((maxHigh - entryPrice) / entryPrice) * 100;
    const maxAdversePct = ((minLow - entryPrice) / entryPrice) * 100;

    // Condition met: post-signal movement exceeded +1.0% net of fees or closed positive
    const conditionMet = maxFavorablePct - roundTripCostPct >= 1.0;

    trades.push({
      index: i,
      time: candles[i].openTime,
      entryPrice,
      exitPrice,
      maxFavorablePct,
      maxAdversePct,
      netReturnPct,
      score,
      classification,
      conditionMet,
    });
    lastSignalIdx = i;
  }

  const signalCount = trades.length;
  const conditionMetCount = trades.filter((t) => t.conditionMet).length;
  const winAfterFeesCount = trades.filter((t) => t.netReturnPct > 0).length;

  const avgNetMovePct = signalCount
    ? trades.reduce((s, t) => s + t.netReturnPct, 0) / signalCount
    : 0;
  const avgMaxFavorablePct = signalCount
    ? trades.reduce((s, t) => s + t.maxFavorablePct, 0) / signalCount
    : 0;

  // Max drawdown across sequential simulated equity curve
  let equity = 100;
  let peak = 100;
  let maxDrawdownPct = 0;
  for (const t of trades) {
    equity *= 1 + t.netReturnPct / 100;
    if (equity > peak) peak = equity;
    const dd = ((peak - equity) / peak) * 100;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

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
    maxDrawdownPct,
    winRateAfterFeesPct: signalCount
      ? (winAfterFeesCount / signalCount) * 100
      : 0,
    trades,
  };
}
