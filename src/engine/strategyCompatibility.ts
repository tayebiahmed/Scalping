/**
 * Offline pairwise strategy compatibility analysis.
 *
 * This module consumes historical, already-evaluated observations only.
 * It does not generate signals, recommend trades, or execute orders.
 */

export type CompatibilitySignalState = 'active' | 'inactive' | 'invalid';

export type CompatibilityDecision =
  | 'BLOCKED'
  | 'INCONCLUSIVE'
  | 'ANALYZABLE';

export interface StrategyLineage {
  version: string;
  sourceCommit: string;
  ruleFingerprint: string;
  evidenceFamily: string;
}

export interface StrategyCompatibilityObservation {
  observationId: string;
  symbol: string;
  venue: string;
  strategyLineage: Record<string, StrategyLineage | undefined>;
  decisionAt: number;
  featureCutoffAt: number;
  primaryTimeframe: string;
  outcomeStartAt: number;
  outcomeEndAt: number;
  outcomeHorizonMs: number;
  costModelId: string;
  datasetId: string;
  dataHash: string;
  universeSnapshotId: string;
  universeSnapshotAsOfAt: number;
  universeMembers: string[];
  universeMembershipFingerprint: string;
  foldId?: string;
  regimeId?: string;
  regimeObservedAt?: number;
  regimeSourceVersion?: string;
  signals: Record<string, CompatibilitySignalState | undefined>;
  /** Same frozen forward horizon and cost convention for both strategies. */
  netOutcomePct: number;
}

export interface CompatibilityCohortStats {
  count: number;
  wins: number;
  losses: number;
  flats: number;
  hitRatePct: number | null;
  hitRateWilson95Pct: { lower: number; upper: number } | null;
  meanNetOutcomePct: number | null;
  medianNetOutcomePct: number | null;
}

export interface CompatibilityGroupReport {
  groupId: string;
  eligibleObservations: number;
  bothActiveCount: number;
  jaccardOverlapPct: number | null;
  cohorts: {
    bothActive: CompatibilityCohortStats;
    aOnly: CompatibilityCohortStats;
    bOnly: CompatibilityCohortStats;
    neitherActive: CompatibilityCohortStats;
  };
}

export interface StrategyCompatibilityReport {
  strategyA: string;
  strategyB: string;
  metadata: {
    venue: string;
    primaryTimeframe: string;
    outcomeHorizonMs: number;
    costModelId: string;
    datasetId: string;
    dataHash: string;
    universeSnapshotId: string;
    universeSnapshotAsOfAt: number;
    universeMembershipFingerprint: string;
    strategyLineage: { strategyA: StrategyLineage; strategyB: StrategyLineage };
  } | null;
  decision: CompatibilityDecision;
  eligibleObservations: number;
  excludedObservations: number;
  coverageAPct: number | null;
  coverageBPct: number | null;
  bothActiveCount: number;
  jaccardOverlapPct: number | null;
  phiCoefficient: number | null;
  cohorts: {
    bothActive: CompatibilityCohortStats;
    aOnly: CompatibilityCohortStats;
    bOnly: CompatibilityCohortStats;
    neitherActive: CompatibilityCohortStats;
  };
  underpoweredCohorts: Array<'bothActive' | 'aOnly' | 'bOnly' | 'neitherActive'>;
  byFold: CompatibilityGroupReport[];
  byRegime: CompatibilityGroupReport[];
  minimumCohortSize: number;
  notes: string[];
}

const EMPTY_STATS: CompatibilityCohortStats = {
  count: 0,
  wins: 0,
  losses: 0,
  flats: 0,
  hitRatePct: null,
  hitRateWilson95Pct: null,
  meanNetOutcomePct: null,
  medianNetOutcomePct: null,
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function wilsonInterval(wins: number, count: number): { lower: number; upper: number } | null {
  if (count <= 0) return null;
  const z = 1.959963984540054;
  const p = wins / count;
  const z2 = z * z;
  const denominator = 1 + z2 / count;
  const center = (p + z2 / (2 * count)) / denominator;
  const margin =
    (z * Math.sqrt((p * (1 - p)) / count + z2 / (4 * count * count))) /
    denominator;
  return {
    lower: Number((Math.max(0, center - margin) * 100).toFixed(4)),
    upper: Number((Math.min(1, center + margin) * 100).toFixed(4)),
  };
}

function summarize(values: number[]): CompatibilityCohortStats {
  if (values.length === 0) return { ...EMPTY_STATS };
  const wins = values.filter((value) => value > 0).length;
  const losses = values.filter((value) => value < 0).length;
  const flats = values.length - wins - losses;
  return {
    count: values.length,
    wins,
    losses,
    flats,
    hitRatePct: Number(((wins / values.length) * 100).toFixed(4)),
    hitRateWilson95Pct: wilsonInterval(wins, values.length),
    meanNetOutcomePct: Number(
      (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(6)
    ),
    medianNetOutcomePct: Number((median(values) ?? 0).toFixed(6)),
  };
}

function summarizeGroup(
  groupId: string,
  rows: Array<{ a: boolean; b: boolean; outcome: number }>
): CompatibilityGroupReport {
  const both: number[] = [];
  const aOnly: number[] = [];
  const bOnly: number[] = [];
  const neither: number[] = [];
  let aActiveCount = 0;
  let bActiveCount = 0;
  for (const row of rows) {
    if (row.a) aActiveCount++;
    if (row.b) bActiveCount++;
    if (row.a && row.b) both.push(row.outcome);
    else if (row.a) aOnly.push(row.outcome);
    else if (row.b) bOnly.push(row.outcome);
    else neither.push(row.outcome);
  }
  const unionCount = aActiveCount + bActiveCount - both.length;
  return {
    groupId,
    eligibleObservations: rows.length,
    bothActiveCount: both.length,
    jaccardOverlapPct:
      unionCount > 0 ? Number(((both.length / unionCount) * 100).toFixed(4)) : null,
    cohorts: {
      bothActive: summarize(both),
      aOnly: summarize(aOnly),
      bOnly: summarize(bOnly),
      neitherActive: summarize(neither),
    },
  };
}

function summarizeGroups(
  rows: Array<{ a: boolean; b: boolean; outcome: number; groupId?: string }>
): CompatibilityGroupReport[] {
  const groups = new Map<string, Array<{ a: boolean; b: boolean; outcome: number }>>();
  for (const row of rows) {
    if (!row.groupId?.trim()) continue;
    const current = groups.get(row.groupId) ?? [];
    current.push({ a: row.a, b: row.b, outcome: row.outcome });
    groups.set(row.groupId, current);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([groupId, groupRows]) => summarizeGroup(groupId, groupRows));
}

/**
 * Compares two signal streams against the same frozen forward-return horizon.
 * Invalid/missing signal states and non-finite outcomes are excluded, never
 * silently converted to inactive. Duplicate observation IDs are rejected.
 */
export function analyzeStrategyCompatibility(
  observations: StrategyCompatibilityObservation[],
  strategyA: string,
  strategyB: string,
  minimumCohortSize: number
): StrategyCompatibilityReport {
  if (!strategyA.trim() || !strategyB.trim() || strategyA === strategyB) {
    throw new Error('Two distinct non-empty strategy IDs are required');
  }
  if (!Number.isInteger(minimumCohortSize) || minimumCohortSize < 1) {
    throw new Error('minimumCohortSize must be a positive integer');
  }

  const seen = new Set<string>();
  const seenOpportunities = new Set<string>();
  let runMetadata: StrategyCompatibilityReport['metadata'] = null;
  let runUniverseMembersKey: string | null = null;
  const eligible: Array<{
    a: boolean;
    b: boolean;
    outcome: number;
    foldId?: string;
    regimeId?: string;
  }> = [];
  let excludedObservations = 0;

  for (const observation of observations) {
    if (!observation.observationId || seen.has(observation.observationId)) {
      throw new Error('Observation IDs must be non-empty and unique');
    }
    seen.add(observation.observationId);

    const stateA = observation.signals?.[strategyA];
    const stateB = observation.signals?.[strategyB];
    const lineageA = observation.strategyLineage?.[strategyA];
    const lineageB = observation.strategyLineage?.[strategyB];
    const validLineage = (lineage: StrategyLineage | undefined): lineage is StrategyLineage =>
      !!lineage &&
      typeof lineage.version === 'string' && lineage.version.trim().length > 0 &&
      typeof lineage.sourceCommit === 'string' && lineage.sourceCommit.trim().length > 0 &&
      typeof lineage.ruleFingerprint === 'string' && lineage.ruleFingerprint.trim().length > 0 &&
      typeof lineage.evidenceFamily === 'string' && lineage.evidenceFamily.trim().length > 0;
    const validIdentity =
      typeof observation.symbol === 'string' &&
      observation.symbol.trim().length > 0 &&
      typeof observation.venue === 'string' &&
      observation.venue.trim().length > 0 &&
      validLineage(lineageA) &&
      validLineage(lineageB) &&
      Number.isFinite(observation.decisionAt) &&
      Number.isFinite(observation.featureCutoffAt) &&
      observation.featureCutoffAt <= observation.decisionAt &&
      typeof observation.primaryTimeframe === 'string' &&
      observation.primaryTimeframe.trim().length > 0 &&
      Number.isFinite(observation.outcomeStartAt) &&
      Number.isFinite(observation.outcomeEndAt) &&
      Number.isFinite(observation.outcomeHorizonMs) &&
      observation.outcomeHorizonMs > 0 &&
      observation.outcomeStartAt > observation.decisionAt &&
      observation.outcomeEndAt > observation.outcomeStartAt &&
      Math.abs(
        observation.outcomeEndAt - observation.outcomeStartAt - observation.outcomeHorizonMs
      ) <= 1 &&
      typeof observation.costModelId === 'string' &&
      observation.costModelId.trim().length > 0 &&
      typeof observation.datasetId === 'string' &&
      observation.datasetId.trim().length > 0 &&
      typeof observation.dataHash === 'string' &&
      observation.dataHash.trim().length > 0 &&
      typeof observation.universeSnapshotId === 'string' &&
      observation.universeSnapshotId.trim().length > 0 &&
      Number.isFinite(observation.universeSnapshotAsOfAt) &&
      observation.universeSnapshotAsOfAt <= observation.decisionAt &&
      Array.isArray(observation.universeMembers) &&
      observation.universeMembers.every((member) => typeof member === 'string' && member.trim().length > 0) &&
      observation.universeMembers.some((member) => member.trim().toUpperCase() === observation.symbol.trim().toUpperCase()) &&
      typeof observation.universeMembershipFingerprint === 'string' &&
      observation.universeMembershipFingerprint.trim().length > 0 &&
      (observation.regimeId === undefined || (
        typeof observation.regimeId === 'string' && observation.regimeId.trim().length > 0 &&
        Number.isFinite(observation.regimeObservedAt) &&
        (observation.regimeObservedAt as number) <= observation.decisionAt &&
        typeof observation.regimeSourceVersion === 'string' && observation.regimeSourceVersion.trim().length > 0
      ));
    const validStates =
      (stateA === 'active' || stateA === 'inactive') &&
      (stateB === 'active' || stateB === 'inactive');
    if (!validIdentity || !validStates || !Number.isFinite(observation.netOutcomePct)) {
      excludedObservations++;
      continue;
    }

    const opportunityKey = [
      observation.symbol.trim().toUpperCase(),
      observation.venue.trim().toLowerCase(),
      observation.primaryTimeframe.trim().toLowerCase(),
      observation.decisionAt,
    ].join('|');
    if (seenOpportunities.has(opportunityKey)) {
      throw new Error('Decision opportunities must be unique by symbol, venue, timeframe and decision timestamp');
    }
    seenOpportunities.add(opportunityKey);

    const universeMembersKey = observation.universeMembers
      .map((member) => member.trim().toUpperCase())
      .sort()
      .join('|');
    const rowMetadata = {
      venue: observation.venue.trim().toLowerCase(),
      primaryTimeframe: observation.primaryTimeframe,
      strategyLineage: {
        strategyA: lineageA,
        strategyB: lineageB,
      },
      outcomeHorizonMs: observation.outcomeHorizonMs,
      costModelId: observation.costModelId,
      datasetId: observation.datasetId,
      dataHash: observation.dataHash,
      universeSnapshotId: observation.universeSnapshotId,
      universeSnapshotAsOfAt: observation.universeSnapshotAsOfAt,
      universeMembershipFingerprint: observation.universeMembershipFingerprint,
    };
    if (!runMetadata) {
      runMetadata = rowMetadata;
      runUniverseMembersKey = universeMembersKey;
    } else if (
      runMetadata.venue !== rowMetadata.venue ||
      runMetadata.primaryTimeframe !== rowMetadata.primaryTimeframe ||
      runMetadata.outcomeHorizonMs !== rowMetadata.outcomeHorizonMs ||
      runMetadata.costModelId !== rowMetadata.costModelId ||
      runMetadata.datasetId !== rowMetadata.datasetId ||
      runMetadata.dataHash !== rowMetadata.dataHash ||
      runMetadata.universeSnapshotId !== rowMetadata.universeSnapshotId ||
      runMetadata.universeSnapshotAsOfAt !== rowMetadata.universeSnapshotAsOfAt ||
      runMetadata.universeMembershipFingerprint !== rowMetadata.universeMembershipFingerprint ||
      runUniverseMembersKey !== universeMembersKey ||
      JSON.stringify(runMetadata.strategyLineage) !== JSON.stringify(rowMetadata.strategyLineage)
    ) {
      throw new Error(
        'All eligible observations must share venue, timeframe, horizon, cost model, dataset, universe and strategy lineage'
      );
    }

    eligible.push({
      a: stateA === 'active',
      b: stateB === 'active',
      outcome: observation.netOutcomePct,
      foldId: observation.foldId,
      regimeId: observation.regimeId,
    });
  }

  const both: number[] = [];
  const aOnly: number[] = [];
  const bOnly: number[] = [];
  const neither: number[] = [];
  let aActiveCount = 0;
  let bActiveCount = 0;

  for (const row of eligible) {
    if (row.a) aActiveCount++;
    if (row.b) bActiveCount++;
    if (row.a && row.b) both.push(row.outcome);
    else if (row.a) aOnly.push(row.outcome);
    else if (row.b) bOnly.push(row.outcome);
    else neither.push(row.outcome);
  }

  const denominator = aActiveCount + bActiveCount - both.length;
  const jaccardOverlapPct =
    denominator > 0 ? Number(((both.length / denominator) * 100).toFixed(4)) : null;

  const n11 = both.length;
  const n10 = aOnly.length;
  const n01 = bOnly.length;
  const n00 = neither.length;
  const phiDenominator = Math.sqrt(
    (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00)
  );
  const phiCoefficient =
    phiDenominator > 0
      ? Number(((n11 * n00 - n10 * n01) / phiDenominator).toFixed(6))
      : null;

  const cohorts = {
    bothActive: summarize(both),
    aOnly: summarize(aOnly),
    bOnly: summarize(bOnly),
    neitherActive: summarize(neither),
  };
  const underpoweredCohorts = (
    Object.entries(cohorts) as Array<
      [keyof typeof cohorts, CompatibilityCohortStats]
    >
  )
    .filter(([, stats]) => stats.count < minimumCohortSize)
    .map(([key]) => key);

  const decision: CompatibilityDecision =
    eligible.length === 0
      ? 'BLOCKED'
      : underpoweredCohorts.length > 0
        ? 'INCONCLUSIVE'
        : 'ANALYZABLE';

  return {
    strategyA,
    strategyB,
    metadata: runMetadata,
    decision,
    eligibleObservations: eligible.length,
    excludedObservations,
    coverageAPct:
      eligible.length > 0
        ? Number(((aActiveCount / eligible.length) * 100).toFixed(4))
        : null,
    coverageBPct:
      eligible.length > 0
        ? Number(((bActiveCount / eligible.length) * 100).toFixed(4))
        : null,
    bothActiveCount: both.length,
    jaccardOverlapPct,
    phiCoefficient,
    cohorts,
    underpoweredCohorts,
    byFold: summarizeGroups(eligible.map((row) => ({ ...row, groupId: row.foldId }))),
    byRegime: summarizeGroups(eligible.map((row) => ({ ...row, groupId: row.regimeId }))),
    minimumCohortSize,
    notes: [
      'Every eligible symbol must belong to a supplied point-in-time universe snapshot whose as-of time is not later than the decision; snapshot membership fingerprint is required and compared consistently but its cryptographic authenticity is not verified here.',
      'Regime labels are included only when their observation timestamp is not later than the decision and a source version is supplied.',
      'All eligible rows are validated against one venue, timeframe, outcome horizon, cost model, dataset, point-in-time universe and fixed strategy lineage.',
      'Cohort returns are conditional forward-outcome associations, not strategy-native backtest P/L or portfolio returns.',
      'Wilson intervals describe hit-rate uncertainty only; they do not adjust for serial dependence.',
      'This analyzer does not calculate native strategy exits, portfolio returns, or causal attribution.',
      'ANALYZABLE means cohort counts meet the caller-supplied minimum; it is not a performance pass.',
    ],
  };
}
