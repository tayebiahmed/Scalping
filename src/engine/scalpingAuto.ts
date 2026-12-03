import type { PaperScalpingTimeframe, StrategyEvaluation, ScalpingExplosionResult, UnifiedScanResult } from './types.ts';

export interface PaperScalpingSetup {
  timeframe: PaperScalpingTimeframe;
  score: number;
  explosionScore: number;
  combinedScore: number;
}

/**
 * Selects a conservative virtual scalping setup from closed-candle evaluations.
 * This is a quality filter, not a promise of profitable outcomes.
 */
export function selectBestPaperScalpingSetup(
  result: Pick<UnifiedScanResult, 'scalpingByTimeframe' | 'scalpingExplosionByTimeframe' | 'reliabilityScore' | 'riskLevel' | 'ignition' | 'mtf'>,
): PaperScalpingSetup | null {
  if ((result.reliabilityScore ?? 0) < 70) return null;
  if (result.riskLevel === 'high') return null;
  if (!result.mtf.aligned) return null;
  if (result.ignition.stage === 'late_chasing' || result.ignition.stage === 'mid_explosion') return null;

  const allowed: PaperScalpingTimeframe[] = ['3m', '5m', '15m'];
  const setups: PaperScalpingSetup[] = [];
  for (const timeframe of allowed) {
    const scalp: StrategyEvaluation | undefined = result.scalpingByTimeframe?.[timeframe];
    const impulse: ScalpingExplosionResult | undefined = result.scalpingExplosionByTimeframe?.[timeframe];
    if (!scalp || !impulse) continue;
    if (scalp.timeframe !== timeframe || impulse.timeframe !== timeframe) continue;
    if (scalp.score < 80 || impulse.score < 72) continue;
    if (impulse.phase === 'overextended_exhaustion') continue;
    if (scalp.metConditions.length < 5) continue;
    const combinedScore = Math.round(scalp.score * 0.6 + impulse.score * 0.4);
    setups.push({ timeframe, score: scalp.score, explosionScore: impulse.score, combinedScore });
  }
  return setups.sort((a, b) => b.combinedScore - a.combinedScore || b.score - a.score)[0] ?? null;
}
