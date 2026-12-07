/**
 * Explicitly separate strategy-native evaluation from portfolio-combination
 * evaluation. Pairwise compatibility output is neither of these result types.
 */

export interface NativeStrategyTradeResult {
  entryAt: number;
  exitAt: number;
  grossReturnPct: number;
  feesPct: number;
  slippagePct: number;
  netReturnPct: number;
}

export interface NativeStrategyEvaluation {
  kind: 'native-strategy-evaluation';
  runId: string;
  strategyId: string;
  strategyVersion: string;
  sourceCommit: string;
  ruleFingerprint: string;
  venue: string;
  timeframe: string;
  datasetId: string;
  dataHash: string;
  universeSnapshotId: string;
  costModelId: string;
  trades: NativeStrategyTradeResult[];
}

export interface PortfolioEquityPoint {
  at: number;
  equity: number;
}

export interface PortfolioCombinationEvaluation {
  kind: 'portfolio-combination-evaluation';
  portfolioRunId: string;
  componentStrategyRunIds: string[];
  allocationPolicyId: string;
  rebalancePolicyId: string;
  costModelId: string;
  initialEquity: number;
  equityCurve: PortfolioEquityPoint[];
  netReturnPct: number;
  maxDrawdownPct: number;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function assertNativeStrategyEvaluation(
  value: unknown
): asserts value is NativeStrategyEvaluation {
  if (!value || typeof value !== 'object' || (value as { kind?: unknown }).kind !== 'native-strategy-evaluation') {
    throw new Error('Expected a native strategy evaluation; compatibility and portfolio reports are not valid substitutes');
  }
  const record = value as NativeStrategyEvaluation;
  const required = [
    record.runId, record.strategyId, record.strategyVersion, record.sourceCommit,
    record.ruleFingerprint, record.venue, record.timeframe, record.datasetId,
    record.dataHash, record.universeSnapshotId, record.costModelId,
  ];
  if (!required.every(nonEmpty) || !Array.isArray(record.trades)) {
    throw new Error('Native strategy evaluation is missing reproducible lineage or trade results');
  }
  for (const trade of record.trades) {
    if (
      !trade || typeof trade !== 'object' ||
      !Number.isFinite(trade.entryAt) || !Number.isFinite(trade.exitAt) ||
      trade.exitAt <= trade.entryAt || !Number.isFinite(trade.grossReturnPct) ||
      !Number.isFinite(trade.feesPct) || trade.feesPct < 0 ||
      !Number.isFinite(trade.slippagePct) || trade.slippagePct < 0 ||
      !Number.isFinite(trade.netReturnPct)
    ) {
      throw new Error('Native trade results require chronological timestamps and finite cost-adjusted returns');
    }
  }
}

export function assertPortfolioCombinationEvaluation(
  value: unknown
): asserts value is PortfolioCombinationEvaluation {
  if (!value || typeof value !== 'object' || (value as { kind?: unknown }).kind !== 'portfolio-combination-evaluation') {
    throw new Error('Expected a portfolio combination evaluation; compatibility and native strategy reports are not substitutes');
  }
  const record = value as PortfolioCombinationEvaluation;
  if (
    !nonEmpty(record.portfolioRunId) ||
    !Array.isArray(record.componentStrategyRunIds) ||
    record.componentStrategyRunIds.length < 2 ||
    record.componentStrategyRunIds.some((id) => !nonEmpty(id)) ||
    new Set(record.componentStrategyRunIds).size !== record.componentStrategyRunIds.length ||
    !nonEmpty(record.allocationPolicyId) ||
    !nonEmpty(record.rebalancePolicyId) ||
    !nonEmpty(record.costModelId) ||
    !Number.isFinite(record.initialEquity) || record.initialEquity <= 0 ||
    !Number.isFinite(record.netReturnPct) ||
    !Number.isFinite(record.maxDrawdownPct) || record.maxDrawdownPct < 0 ||
    !Array.isArray(record.equityCurve) || record.equityCurve.length < 2
  ) {
    throw new Error('Portfolio evaluation requires distinct component runs, policies, costs, and a valid equity curve');
  }
  let previousAt = Number.NEGATIVE_INFINITY;
  for (const point of record.equityCurve) {
    if (!point || typeof point !== 'object' || !Number.isFinite(point.at) || point.at <= previousAt || !Number.isFinite(point.equity) || point.equity <= 0) {
      throw new Error('Portfolio equity points must be positive and strictly chronological');
    }
    previousAt = point.at;
  }
}
