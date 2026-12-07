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
  universeManifestSignature: string;
  universeManifestKeyId: string;
  foldId?: string;
  regimeId?: string;
  regimeObservedAt?: number;
  regimeFeatureCutoffAt?: number;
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
  independentSymbolClusters: number;
  clusterBootstrapEqualSymbolMean95Pct: { lower: number; upper: number } | null;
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
    universeManifestKeyId: string;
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
  independentSymbolClusters: 0,
  clusterBootstrapEqualSymbolMean95Pct: null,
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

function summarize(values: number[], symbols: string[] = []): CompatibilityCohortStats {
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
    independentSymbolClusters: new Set(symbols).size,
    clusterBootstrapEqualSymbolMean95Pct: symbols.length === values.length
      ? clusterBootstrapMeanInterval(values.map((value, index) => ({ clusterId: symbols[index], value })))
      : null,
    meanNetOutcomePct: Number(
      (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(6)
    ),
    medianNetOutcomePct: Number((median(values) ?? 0).toFixed(6)),
  };
}

function summarizeGroup(
  groupId: string,
  rows: Array<{ a: boolean; b: boolean; outcome: number; symbol: string }>
): CompatibilityGroupReport {
  const both: Array<{ outcome: number; symbol: string }> = [];
  const aOnly: Array<{ outcome: number; symbol: string }> = [];
  const bOnly: Array<{ outcome: number; symbol: string }> = [];
  const neither: Array<{ outcome: number; symbol: string }> = [];
  let aActiveCount = 0;
  let bActiveCount = 0;
  for (const row of rows) {
    if (row.a) aActiveCount++;
    if (row.b) bActiveCount++;
    if (row.a && row.b) both.push({ outcome: row.outcome, symbol: row.symbol });
    else if (row.a) aOnly.push({ outcome: row.outcome, symbol: row.symbol });
    else if (row.b) bOnly.push({ outcome: row.outcome, symbol: row.symbol });
    else neither.push({ outcome: row.outcome, symbol: row.symbol });
  }
  const unionCount = aActiveCount + bActiveCount - both.length;
  return {
    groupId,
    eligibleObservations: rows.length,
    bothActiveCount: both.length,
    jaccardOverlapPct:
      unionCount > 0 ? Number(((both.length / unionCount) * 100).toFixed(4)) : null,
    cohorts: {
      bothActive: summarize(both.map((row) => row.outcome), both.map((row) => row.symbol)),
      aOnly: summarize(aOnly.map((row) => row.outcome), aOnly.map((row) => row.symbol)),
      bOnly: summarize(bOnly.map((row) => row.outcome), bOnly.map((row) => row.symbol)),
      neitherActive: summarize(neither.map((row) => row.outcome), neither.map((row) => row.symbol)),
    },
  };
}

function summarizeGroups(
  rows: Array<{ a: boolean; b: boolean; outcome: number; symbol: string; groupId?: string }>
): CompatibilityGroupReport[] {
  const groups = new Map<string, Array<{ a: boolean; b: boolean; outcome: number; symbol: string }>>();
  for (const row of rows) {
    if (!row.groupId?.trim()) continue;
    const current = groups.get(row.groupId) ?? [];
    current.push({ a: row.a, b: row.b, outcome: row.outcome, symbol: row.symbol });
    groups.set(row.groupId, current);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([groupId, groupRows]) => summarizeGroup(groupId, groupRows));
}



export interface UniverseManifestVerificationPayload {
  snapshotId: string;
  asOfAt: number;
  members: string[];
  membershipFingerprint: string;
  manifestSignature: string;
  manifestKeyId: string;
  datasetId: string;
  dataHash: string;
}

export interface StrategyCompatibilityOptions {
  foldWindows?: ChronologicalFoldWindow[];
  verifyUniverseManifest: (payload: UniverseManifestVerificationPayload) => boolean;
}

export interface ChronologicalFoldWindow {
  foldId: string;
  foldIndex: number;
  startAt: number;
  endAt: number;
  purgeMs: number;
  embargoMs: number;
}

/**
 * Validates an explicit chronological fold schedule before observations are
 * analyzed. Adjacent folds must have a gap covering the prior embargo and
 * next-fold purge. Outcome-window overlap is separately rejected by the
 * observation analyzer.
 */
export function validateChronologicalFoldWindows(folds: ChronologicalFoldWindow[]): void {
  if (folds.length === 0) throw new Error('At least one chronological fold is required');
  const ids = new Set<string>();
  const indices = new Set<number>();
  for (const fold of folds) {
    if (
      !fold || typeof fold.foldId !== 'string' || !fold.foldId.trim() ||
      !Number.isInteger(fold.foldIndex) || fold.foldIndex < 0 ||
      !Number.isFinite(fold.startAt) || !Number.isFinite(fold.endAt) ||
      fold.endAt <= fold.startAt ||
      !Number.isFinite(fold.purgeMs) || fold.purgeMs < 0 ||
      !Number.isFinite(fold.embargoMs) || fold.embargoMs < 0 ||
      ids.has(fold.foldId) || indices.has(fold.foldIndex)
    ) {
      throw new Error('Fold windows require unique IDs and indices, chronological bounds, and non-negative purge/embargo durations');
    }
    ids.add(fold.foldId);
    indices.add(fold.foldIndex);
  }
  const ordered = [...folds].sort((a, b) => a.foldIndex - b.foldIndex);
  for (let index = 1; index < ordered.length; index++) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    const requiredGap = previous.embargoMs + current.purgeMs;
    if (current.startAt < previous.endAt + requiredGap) {
      throw new Error('Chronological folds violate the required purge and embargo gap');
    }
  }
}

export interface BootstrapInterval {
  lower: number;
  upper: number;
}

/**
 * Deterministic symbol-cluster bootstrap for a mean outcome.
 * Each symbol contributes one cluster mean per resample, preventing symbols
 * with more rows from dominating. Returns null when fewer than two clusters
 * exist; it does not correct dependence within a symbol beyond clustering.
 */
export function clusterBootstrapMeanInterval(
  observations: Array<{ clusterId: string; value: number }>,
  iterations = 2000,
  seed = 123456789
): BootstrapInterval | null {
  if (!Number.isInteger(iterations) || iterations < 100) {
    throw new Error('Bootstrap iterations must be an integer of at least 100');
  }
  if (!Number.isInteger(seed)) throw new Error('Bootstrap seed must be an integer');
  if (observations.some((row) => !row || typeof row.clusterId !== 'string' || !row.clusterId.trim() || !Number.isFinite(row.value))) {
    throw new Error('Bootstrap observations require non-empty clusters and finite values');
  }
  const grouped = new Map<string, number[]>();
  for (const row of observations) {
    const values = grouped.get(row.clusterId) ?? [];
    values.push(row.value);
    grouped.set(row.clusterId, values);
  }
  const clusterMeans = [...grouped.values()].map((values) =>
    values.reduce((sum, value) => sum + value, 0) / values.length
  );
  if (clusterMeans.length < 2) return null;

  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const means: number[] = [];
  for (let iteration = 0; iteration < iterations; iteration++) {
    let total = 0;
    for (let sample = 0; sample < clusterMeans.length; sample++) {
      total += clusterMeans[Math.floor(random() * clusterMeans.length)];
    }
    means.push(total / clusterMeans.length);
  }
  means.sort((a, b) => a - b);
  const quantile = (q: number) => means[Math.min(means.length - 1, Math.floor(q * (means.length - 1)))];
  return {
    lower: Number(quantile(0.025).toFixed(6)),
    upper: Number(quantile(0.975).toFixed(6)),
  };
}

/** Holm step-down family-wise error correction; preserves input order. */
export function adjustPValuesHolm(pValues: number[]): number[] {
  if (pValues.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
    throw new Error('P-values must be finite numbers between zero and one');
  }
  const ranked = pValues
    .map((value, index) => ({ value, index }))
    .sort((a, b) => a.value - b.value);
  const adjusted = new Array<number>(pValues.length);
  let runningMaximum = 0;
  ranked.forEach((entry, rank) => {
    runningMaximum = Math.max(runningMaximum, (ranked.length - rank) * entry.value);
    adjusted[entry.index] = Number(Math.min(1, runningMaximum).toFixed(8));
  });
  return adjusted;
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
  minimumCohortSize: number,
  options: StrategyCompatibilityOptions
): StrategyCompatibilityReport {
  if (!strategyA.trim() || !strategyB.trim() || strategyA === strategyB) {
    throw new Error('Two distinct non-empty strategy IDs are required');
  }
  if (!Number.isInteger(minimumCohortSize) || minimumCohortSize < 1) {
    throw new Error('minimumCohortSize must be a positive integer');
  }

  if (!options || typeof options.verifyUniverseManifest !== 'function') {
    throw new Error('A trusted universe manifest signature verifier is required');
  }
  const foldWindows = options.foldWindows;
  const hasFoldLabels = observations.some((observation) => observation.foldId !== undefined);
  if (hasFoldLabels && (!foldWindows || foldWindows.length === 0 || observations.some((observation) => !observation.foldId))) {
    throw new Error('Every fold-labeled observation requires a complete chronological fold schedule');
  }
  if (foldWindows && foldWindows.length > 0) validateChronologicalFoldWindows(foldWindows);
  const foldById = new Map((foldWindows ?? []).map((fold) => [fold.foldId, fold]));

  const seen = new Set<string>();
  const seenOpportunities = new Set<string>();
  const outcomeWindowsByInstrument = new Map<string, Array<{ start: number; end: number }>>();
  let runMetadata: StrategyCompatibilityReport['metadata'] = null;
  let runUniverseMembersKey: string | null = null;
  let runRegimeSourceVersion: string | null = null;
  const eligible: Array<{
    a: boolean;
    b: boolean;
    outcome: number;
    symbol: string;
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
      new Set(observation.universeMembers.map((member) => member.trim().toUpperCase())).size === observation.universeMembers.length &&
      observation.universeMembers.some((member) => member.trim().toUpperCase() === observation.symbol.trim().toUpperCase()) &&
      typeof observation.universeMembershipFingerprint === 'string' &&
      observation.universeMembershipFingerprint.trim().length > 0 &&
      typeof observation.universeManifestSignature === 'string' && observation.universeManifestSignature.trim().length > 0 &&
      typeof observation.universeManifestKeyId === 'string' && observation.universeManifestKeyId.trim().length > 0 &&
      (observation.regimeId === undefined || (
        typeof observation.regimeId === 'string' && observation.regimeId.trim().length > 0 &&
        Number.isFinite(observation.regimeObservedAt) &&
        (observation.regimeObservedAt as number) <= observation.decisionAt &&
        Number.isFinite(observation.regimeFeatureCutoffAt) &&
        (observation.regimeFeatureCutoffAt as number) <= observation.decisionAt &&
        typeof observation.regimeSourceVersion === 'string' && observation.regimeSourceVersion.trim().length > 0
      ));
    const validStates =
      (stateA === 'active' || stateA === 'inactive') &&
      (stateB === 'active' || stateB === 'inactive');
    const fold = observation.foldId ? foldById.get(observation.foldId) : undefined;
    const validFold = !hasFoldLabels || (!!fold && observation.decisionAt >= fold.startAt && observation.decisionAt < fold.endAt && observation.outcomeEndAt <= fold.endAt);
    if (!validIdentity || !validStates || !validFold || !Number.isFinite(observation.netOutcomePct)) {
      excludedObservations++;
      continue;
    }

    let manifestVerified = false;
    try {
      manifestVerified = options.verifyUniverseManifest({
        snapshotId: observation.universeSnapshotId,
        asOfAt: observation.universeSnapshotAsOfAt,
        members: observation.universeMembers.map((member) => member.trim().toUpperCase()).sort(),
        membershipFingerprint: observation.universeMembershipFingerprint,
        manifestSignature: observation.universeManifestSignature,
        manifestKeyId: observation.universeManifestKeyId,
        datasetId: observation.datasetId,
        dataHash: observation.dataHash,
      }) === true;
    } catch {
      manifestVerified = false;
    }
    if (!manifestVerified) {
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

    const instrumentKey = [
      observation.symbol.trim().toUpperCase(),
      observation.venue.trim().toLowerCase(),
      observation.primaryTimeframe.trim().toLowerCase(),
    ].join('|');
    const instrumentWindows = outcomeWindowsByInstrument.get(instrumentKey) ?? [];
    if (instrumentWindows.some((window) => observation.outcomeStartAt < window.end && observation.outcomeEndAt > window.start)) {
      throw new Error('Outcome windows must not overlap within the same symbol, venue and timeframe; purge overlapping observations before comparison');
    }
    instrumentWindows.push({ start: observation.outcomeStartAt, end: observation.outcomeEndAt });
    outcomeWindowsByInstrument.set(instrumentKey, instrumentWindows);

    if (observation.regimeId !== undefined) {
      if (runRegimeSourceVersion === null) runRegimeSourceVersion = observation.regimeSourceVersion as string;
      else if (runRegimeSourceVersion !== observation.regimeSourceVersion) {
        throw new Error('All regime-labeled observations in one run must share a regime source version');
      }
    }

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
      universeManifestKeyId: observation.universeManifestKeyId,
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
      runMetadata.universeManifestKeyId !== rowMetadata.universeManifestKeyId ||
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
      symbol: observation.symbol.trim().toUpperCase(),
      foldId: observation.foldId,
      regimeId: observation.regimeId,
    });
  }

  const both: Array<{ outcome: number; symbol: string }> = [];
  const aOnly: Array<{ outcome: number; symbol: string }> = [];
  const bOnly: Array<{ outcome: number; symbol: string }> = [];
  const neither: Array<{ outcome: number; symbol: string }> = [];
  let aActiveCount = 0;
  let bActiveCount = 0;

  for (const row of eligible) {
    if (row.a) aActiveCount++;
    if (row.b) bActiveCount++;
    if (row.a && row.b) both.push({ outcome: row.outcome, symbol: row.symbol });
    else if (row.a) aOnly.push({ outcome: row.outcome, symbol: row.symbol });
    else if (row.b) bOnly.push({ outcome: row.outcome, symbol: row.symbol });
    else neither.push({ outcome: row.outcome, symbol: row.symbol });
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
    bothActive: summarize(both.map((row) => row.outcome), both.map((row) => row.symbol)),
    aOnly: summarize(aOnly.map((row) => row.outcome), aOnly.map((row) => row.symbol)),
    bOnly: summarize(bOnly.map((row) => row.outcome), bOnly.map((row) => row.symbol)),
    neitherActive: summarize(neither.map((row) => row.outcome), neither.map((row) => row.symbol)),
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
      'Every eligible symbol must belong to a point-in-time universe snapshot whose as-of time is not later than the decision; a caller-supplied trusted verifier must authenticate the signed manifest binding the normalized members, fingerprint, snapshot, dataset ID and data hash.',
      'Regime labels require observation and feature-cutoff timestamps no later than the decision plus a source version; upstream causal computation is not independently re-executed here.',
      'Overlapping forward outcome windows for the same symbol, venue and timeframe are rejected; callers must apply additional fold-level purge and embargo rules before analysis.',
      'All eligible rows are validated against one venue, timeframe, outcome horizon, cost model, dataset, point-in-time universe and fixed strategy lineage.',
      'Cohort returns are conditional forward-outcome associations, not strategy-native backtest P/L or portfolio returns.',
      'Wilson intervals are naive hit-rate descriptors. Each cohort also reports a symbol-cluster bootstrap interval for mean outcome; fewer than two symbol clusters yields no interval, and market-wide cross-symbol dependence may remain.',
      'This analyzer does not calculate native strategy exits, portfolio returns, or causal attribution.',
      'ANALYZABLE means cohort counts meet the caller-supplied minimum; it is not a performance pass.',
    ],
  };
}
