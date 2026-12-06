export interface ProfitLadderPlan {
  ladderEnabled: boolean;
  entryPrice: number;
  halfTargetPrice: number;
  tp1: number;
  tp2: number;
  tp3: number;
  breakevenStopPrice: number;
  tp1CloseFraction: number;
  tp2CloseFraction: number;
  tp3CloseFraction: number;
}

/**
 * Builds a fee-aware profit ladder plan anchored on the configured net target %.
 */
export function buildProfitLadderPlan(params: {
  entryPrice: number;
  targetPct: number;
  feePct: number;
  ladderEnabled?: boolean;
}): ProfitLadderPlan {
  const entry = Math.max(1e-12, params.entryPrice);
  const feeRate = Math.max(0, params.feePct) / 100;
  const targetRate = Math.max(0.1, params.targetPct) / 100;
  const ladderEnabled = params.ladderEnabled !== false;

  // Gross exit price that delivers exact net targetPct after entry & exit fees
  const tp1 = Number(((entry * (1 + targetRate + feeRate)) / Math.max(1e-9, 1 - feeRate)).toFixed(8));
  const halfTargetPrice = Number((entry + (tp1 - entry) * 0.5).toFixed(8));
  const tp2 = Number(((entry * (1 + targetRate * 1.45 + feeRate)) / Math.max(1e-9, 1 - feeRate)).toFixed(8));
  const tp3 = Number(((entry * (1 + targetRate * 1.9 + feeRate)) / Math.max(1e-9, 1 - feeRate)).toFixed(8));
  // Breakeven stop that covers round-trip fees + 0.05% cushion once half target is hit
  const breakevenStopPrice = Number(((entry * (1 + feeRate + 0.0005)) / Math.max(1e-9, 1 - feeRate)).toFixed(8));

  return {
    ladderEnabled,
    entryPrice: entry,
    halfTargetPrice,
    tp1,
    tp2,
    tp3,
    breakevenStopPrice,
    tp1CloseFraction: ladderEnabled ? 0.5 : 1.0,
    tp2CloseFraction: ladderEnabled ? 0.3 : 0,
    tp3CloseFraction: ladderEnabled ? 0.2 : 0,
  };
}

/**
 * Computes conservative ratcheted stop-loss for open Trend Pullback positions:
 * - At >= 50% of TP1 distance: lock round-trip breakeven (+0.05% cushion)
 * - At TP1 hit: lock at least breakeven + 40% of TP1 gain
 */
export function computeProfitLadderStopUpdate(params: {
  entryPrice: number;
  currentStopLoss: number;
  tp1: number;
  highPrice: number;
  feePct: number;
  ladderEnabled?: boolean;
}): number {
  if (params.ladderEnabled === false) return params.currentStopLoss;
  const feeRate = Math.max(0, params.feePct) / 100;
  const span = params.tp1 - params.entryPrice;
  if (!Number.isFinite(span) || span <= 0) return params.currentStopLoss;

  const progress = (params.highPrice - params.entryPrice) / span;
  const bePrice = (params.entryPrice * (1 + feeRate + 0.0005)) / Math.max(1e-9, 1 - feeRate);

  let candidate = params.currentStopLoss;
  if (progress >= 1.0) {
    candidate = Math.max(candidate, bePrice, params.entryPrice + span * 0.45);
  } else if (progress >= 0.5) {
    candidate = Math.max(candidate, bePrice);
  }
  return Number(candidate.toFixed(8));
}
