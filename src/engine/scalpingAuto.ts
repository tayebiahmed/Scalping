import type { PaperScalpingTimeframe, StrategyEvaluation, ScalpingExplosionResult, UnifiedScanResult } from './types.ts';

export interface PaperScalpingSetup {
  timeframe: PaperScalpingTimeframe;
  score: number;
  explosionScore: number;
  combinedScore: number;
}

/**
 * Conservative confluence gate for virtual scalping.
 * It intentionally prefers fewer, better-documented candidates over forcing trades.
 * Scores are filters, never a prediction or guarantee of profit.
 */
export function selectBestPaperScalpingSetup(
  result: Pick<UnifiedScanResult,
    | 'scalpingByTimeframe'
    | 'scalpingExplosionByTimeframe'
    | 'reliabilityScore'
    | 'riskLevel'
    | 'ignition'
    | 'mtf'
    | 'quoteVolume'
    | 'preExplosion'
  >,
): PaperScalpingSetup | null {
  if ((result.reliabilityScore ?? 0) < 75) return null;
  if (result.riskLevel === 'high') return null;
  if (!result.mtf.aligned) return null;

  // Liquidity and order-flow guards help avoid thin or easily distorted markets.
  if (!Number.isFinite(result.quoteVolume) || result.quoteVolume < 1_000_000) return null;
  if (result.ignition.stage !== 'ignition_entry' && result.ignition.stage !== 'pre_ignition') return null;
  if (result.ignition.alignedStrategiesCount < 2) return null;
  if (result.ignition.takerBuyPct < 50) return null;
  if (result.ignition.spreadPct !== null && result.ignition.spreadPct > 0.15) return null;
  if (result.ignition.orderbookBuyPct !== null && result.ignition.orderbookBuyPct !== undefined &&
      result.ignition.orderbookBuyPct < 48) return null;
  if (result.preExplosion) {
    // The deeper structure layer is optional for legacy scans, but if present
    // it must be complete, based on closed candles, and not conflict with MTF.
    if (result.preExplosion.dataQuality !== 'complete') return null;
    if (!result.preExplosion.closedCandlesOnly) return null;
    if (result.preExplosion.mtfMatrix.hasConflict) return null;
    if (result.preExplosion.mtfMatrix.alignmentScore < 55) return null;
  }
  if (result.ignition.tradesSurgeRatio < 1.05) return null;
  if (
    result.ignition.prevTakerBuyPct > 0 &&
    result.ignition.takerBuyPct + 1 < result.ignition.prevTakerBuyPct
  ) return null;

  const allowed: PaperScalpingTimeframe[] = ['3m', '5m', '15m'];
  const setups: PaperScalpingSetup[] = [];
  for (const timeframe of allowed) {
    const scalp: StrategyEvaluation | undefined = result.scalpingByTimeframe?.[timeframe];
    const impulse: ScalpingExplosionResult | undefined = result.scalpingExplosionByTimeframe?.[timeframe];
    if (!scalp || !impulse) continue;
    if (scalp.timeframe !== timeframe || impulse.timeframe !== timeframe) continue;
    if (scalp.score < 80 || impulse.score < 72) continue;
    if (impulse.phase !== 'ignition_starting' && impulse.phase !== 'exploding_now') continue;
    if (scalp.metConditions.length < 5) continue;
    // Require a genuine, not-overheated impulse with positive momentum and volume expansion.
    if (impulse.volumeSurgeRatio < 1.15 || impulse.impulseAtrMultiple < 0.4) continue;
    if (impulse.rsi < 48 || impulse.rsi > 75 || impulse.macdHistogram <= 0) continue;
    if (!impulse.brokeMicroResistance && !impulse.brokeUpperBand) continue;
    const combinedScore = Math.round(scalp.score * 0.6 + impulse.score * 0.4);
    setups.push({ timeframe, score: scalp.score, explosionScore: impulse.score, combinedScore });
  }
  return setups.sort((a, b) => b.combinedScore - a.combinedScore || b.score - a.score)[0] ?? null;
}
