import { describe, expect, it } from 'vitest';
import {
  adjustPValuesHolm,
  analyzeStrategyCompatibility as analyzeWithManifestVerifier,
  clusterBootstrapMeanInterval,
  validateChronologicalFoldWindows,
  type StrategyCompatibilityObservation,
} from '../src/engine/strategyCompatibility.ts';

function row(
  id: string,
  a: 'active' | 'inactive' | 'invalid',
  b: 'active' | 'inactive' | 'invalid',
  outcome: number
): StrategyCompatibilityObservation {
  const decisionAt = 1_700_000_000_000 + [...id].reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 1), 0) * 1_000_000;
  return {
    observationId: id,
    symbol: 'TESTUSDT',
    venue: 'BINANCE_SPOT',
    strategyLineage: {
      A: { version: '1.0.0', sourceCommit: 'abc123', ruleFingerprint: 'sha256-rule-a', evidenceFamily: 'momentum' },
      B: { version: '1.0.0', sourceCommit: 'def456', ruleFingerprint: 'sha256-rule-b', evidenceFamily: 'mean-reversion' },
    },
    decisionAt,
    featureCutoffAt: decisionAt,
    primaryTimeframe: '5m',
    outcomeStartAt: decisionAt + 1,
    outcomeEndAt: decisionAt + 300_001,
    outcomeHorizonMs: 300_000,
    costModelId: 'fees-slip-v1',
    datasetId: 'dataset-test-v1',
    dataHash: 'sha256-test-fixture',
    universeSnapshotId: 'universe-test-v1',
    universeSnapshotAsOfAt: 1_699_999_000_000,
    universeMembers: ['TESTUSDT'],
    universeMembershipFingerprint: 'sha256-universe-test',
    universeManifestSignature: 'test-signature',
    universeManifestKeyId: 'test-key-v1',
    signals: { A: a, B: b },
    netOutcomePct: outcome,
  };
}


function analyzeStrategyCompatibility(
  observations: StrategyCompatibilityObservation[],
  strategyA: string,
  strategyB: string,
  minimumCohortSize: number,
  foldWindows?: Array<{ foldId: string; foldIndex: number; startAt: number; endAt: number; purgeMs: number; embargoMs: number }>
) {
  return analyzeWithManifestVerifier(observations, strategyA, strategyB, minimumCohortSize, {
    foldWindows,
    verifyUniverseManifest: () => true,
  });
}


describe('offline strategy compatibility analyzer', () => {
  it('assigns all four cohorts and computes overlap from the same observations', () => {
    const rows = [
      row('1', 'active', 'active', 1),
      row('2', 'active', 'inactive', 2),
      row('3', 'inactive', 'active', -1),
      row('4', 'inactive', 'inactive', 0),
    ];
    const result = analyzeStrategyCompatibility(rows, 'A', 'B', 1);

    expect(result.decision).toBe('ANALYZABLE');
    expect(result.eligibleObservations).toBe(4);
    expect(result.coverageAPct).toBe(50);
    expect(result.coverageBPct).toBe(50);
    expect(result.bothActiveCount).toBe(1);
    expect(result.jaccardOverlapPct).toBe(33.3333);
    expect(result.cohorts.bothActive.meanNetOutcomePct).toBe(1);
    expect(result.cohorts.aOnly.meanNetOutcomePct).toBe(2);
    expect(result.cohorts.bOnly.meanNetOutcomePct).toBe(-1);
    expect(result.cohorts.neitherActive.flats).toBe(1);
  });

  it('excludes invalid states and non-finite outcomes instead of treating them as inactive', () => {
    const rows = [
      row('1', 'active', 'inactive', 1),
      row('2', 'invalid', 'inactive', 2),
      row('3', 'inactive', 'active', Number.NaN),
    ];
    const result = analyzeStrategyCompatibility(rows, 'A', 'B', 1);

    expect(result.eligibleObservations).toBe(1);
    expect(result.excludedObservations).toBe(2);
    expect(result.decision).toBe('INCONCLUSIVE');
  });

  it('returns BLOCKED when no valid pairwise observations exist', () => {
    const result = analyzeStrategyCompatibility([], 'A', 'B', 2);
    expect(result.decision).toBe('BLOCKED');
    expect(result.coverageAPct).toBeNull();
    expect(result.jaccardOverlapPct).toBeNull();
  });

  it('marks small cohorts inconclusive rather than passing them', () => {
    const rows = [row('1', 'active', 'active', 1), row('2', 'inactive', 'inactive', -1)];
    const result = analyzeStrategyCompatibility(rows, 'A', 'B', 2);
    expect(result.decision).toBe('INCONCLUSIVE');
    expect(result.underpoweredCohorts).toContain('aOnly');
    expect(result.underpoweredCohorts).toContain('bOnly');
  });

  it('reports pairwise cohorts separately by chronological fold and market regime', () => {
    const base = 1_700_000_000_000;
    const moveIntoFold = (id: string, decisionAt: number, foldId: string, a: 'active' | 'inactive', b: 'active' | 'inactive', outcome: number, regimeId: string) => {
      const source = row(id, a, b, outcome);
      return {
        ...source,
        symbol: `TEST${id}USDT`,
        universeMembers: ['TEST1USDT', 'TEST2USDT', 'TEST3USDT', 'TEST4USDT', 'TEST5USDT'],
        decisionAt,
        featureCutoffAt: decisionAt,
        outcomeStartAt: decisionAt + 1,
        outcomeEndAt: decisionAt + 300_001,
        foldId,
        regimeId,
        regimeObservedAt: decisionAt - 1,
        regimeFeatureCutoffAt: decisionAt - 1,
        regimeSourceVersion: 'regime-v1',
      };
    };
    const rows = [
      moveIntoFold('1', base + 1_000, 'fold-1', 'active', 'active', 1, 'trend'),
      moveIntoFold('2', base + 2_000, 'fold-1', 'active', 'inactive', 2, 'trend'),
      moveIntoFold('3', base + 501_000, 'fold-2', 'inactive', 'active', -1, 'range'),
      moveIntoFold('4', base + 502_000, 'fold-2', 'inactive', 'inactive', 0, 'range'),
      moveIntoFold('5', base + 503_000, 'fold-2', 'active', 'inactive', 3, 'trend'),
    ];
    const foldWindows = [
      { foldId: 'fold-1', foldIndex: 0, startAt: base, endAt: base + 400_000, purgeMs: 0, embargoMs: 50_000 },
      { foldId: 'fold-2', foldIndex: 1, startAt: base + 500_000, endAt: base + 900_000, purgeMs: 50_000, embargoMs: 0 },
    ];
    const result = analyzeStrategyCompatibility(rows, 'A', 'B', 1, foldWindows);

    expect(result.byFold).toHaveLength(2);
    expect(result.byFold[0].groupId).toBe('fold-1');
    expect(result.byFold[0].cohorts.aOnly.count).toBe(1);
    expect(result.byRegime).toHaveLength(2);
    expect(result.byRegime.find((group) => group.groupId === 'trend')?.eligibleObservations).toBe(3);
    expect(result.byFold[0].cohorts.aOnly.clusterBootstrapEqualSymbolMean95Pct).toBeNull();
  });

  it('rejects mixed timeframe, horizon, cost model, dataset or universe contracts', () => {
    const base = row('1', 'active', 'inactive', 1);
    const mixed = { ...row('2', 'inactive', 'active', 2), costModelId: 'different-costs' };
    expect(() => analyzeStrategyCompatibility([base, mixed], 'A', 'B', 1)).toThrow('must share venue, timeframe, horizon, cost model, dataset, universe and strategy lineage');
  });

  it('excludes invalid or non-forward outcome windows', () => {
    const invalid = {
      ...row('1', 'active', 'inactive', 1),
      outcomeEndAt: 1_700_000_100_000,
    };
    const result = analyzeStrategyCompatibility([invalid], 'A', 'B', 1);
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
    expect(result.metadata).toBeNull();
  });

  it('excludes rows whose feature cutoff is later than the decision timestamp', () => {
    const invalid = {
      ...row('1', 'active', 'inactive', 1),
      featureCutoffAt: row('future-cutoff', 'active', 'inactive', 1).decisionAt + 1,
    };
    const result = analyzeStrategyCompatibility([invalid], 'A', 'B', 1);
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
  });

  it('rejects duplicate IDs, identical strategy IDs and invalid sample thresholds', () => {
    expect(() => analyzeStrategyCompatibility([row('1', 'active', 'inactive', 1), row('1', 'active', 'inactive', 1)], 'A', 'B', 1)).toThrow('unique');
    expect(() => analyzeStrategyCompatibility([], 'A', 'A', 1)).toThrow('distinct');
    expect(() => analyzeStrategyCompatibility([], 'A', 'B', 0)).toThrow('positive integer');
  });
  it('rejects duplicate decision opportunities even when observation IDs differ', () => {
    const first = row('opportunity-1', 'active', 'inactive', 1);
    const duplicate = {
      ...row('opportunity-2', 'inactive', 'active', 2),
      symbol: first.symbol,
      universeMembers: first.universeMembers,
      decisionAt: first.decisionAt,
      featureCutoffAt: first.featureCutoffAt,
      outcomeStartAt: first.outcomeStartAt,
      outcomeEndAt: first.outcomeEndAt,
      outcomeHorizonMs: first.outcomeHorizonMs,
    };
    expect(() => analyzeStrategyCompatibility([first, duplicate], 'A', 'B', 1)).toThrow('Decision opportunities must be unique');
  });

  it('rejects mixed venues in one comparison run', () => {
    const first = row('venue-1', 'active', 'inactive', 1);
    const second = { ...row('venue-2', 'inactive', 'active', 2), symbol: 'OTHERUSDT', universeMembers: ['TESTvenue-1USDT', 'TESTvenue-2USDT', 'OTHERUSDT'], venue: 'OTHER_SPOT' };
    expect(() => analyzeStrategyCompatibility([first, second], 'A', 'B', 1)).toThrow('share venue');
  });

  it('rejects changed strategy lineage within one comparison run', () => {
    const sharedMembers = ['TESTUSDT', 'OTHERUSDT'];
    const first = { ...row('lineage-1', 'active', 'inactive', 1), universeMembers: sharedMembers };
    const second = {
      ...row('lineage-2', 'inactive', 'active', 2),
      symbol: 'OTHERUSDT',
      universeMembers: sharedMembers,
      strategyLineage: {
        A: { version: '2.0.0', sourceCommit: 'new-commit', ruleFingerprint: 'changed-rules', evidenceFamily: 'momentum' },
        B: { version: '1.0.0', sourceCommit: 'def456', ruleFingerprint: 'sha256-rule-b', evidenceFamily: 'mean-reversion' },
      },
    };
    expect(() => analyzeStrategyCompatibility([first, second], 'A', 'B', 1)).toThrow('strategy lineage');
  });

  it('excludes observations missing reproducible strategy lineage', () => {
    const invalid = {
      ...row('missing-lineage', 'active', 'inactive', 1),
      strategyLineage: { A: undefined, B: undefined },
    };
    const result = analyzeStrategyCompatibility([invalid], 'A', 'B', 1);
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
  });

  it('rejects an outcome window that starts at the decision timestamp', () => {
    const invalid = {
      ...row('strict-forward', 'active', 'inactive', 1),
      outcomeStartAt: row('strict-forward', 'active', 'inactive', 1).decisionAt,
      outcomeEndAt: row('strict-forward', 'active', 'inactive', 1).decisionAt + 300_000,
    };
    const result = analyzeStrategyCompatibility([invalid], 'A', 'B', 1);
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
    expect(result.metadata).toBeNull();
  });


  it('rejects overlapping forward outcome windows for the same instrument', () => {
    const first = row('overlap-a', 'active', 'inactive', 1);
    const secondBase = row('overlap-b', 'inactive', 'active', 2);
    const second = {
      ...secondBase,
      symbol: first.symbol,
      universeMembers: first.universeMembers,
      decisionAt: first.decisionAt + 60_000,
      featureCutoffAt: first.decisionAt + 60_000,
      outcomeStartAt: first.decisionAt + 60_001,
      outcomeEndAt: first.decisionAt + 360_001,
    };
    expect(() => analyzeStrategyCompatibility([first, second], 'A', 'B', 1)).toThrow('Outcome windows must not overlap');
  });

  it('computes deterministic symbol-cluster bootstrap intervals and blocks one-cluster intervals', () => {
    const observations = [
      { clusterId: 'BTCUSDT', value: 1 },
      { clusterId: 'BTCUSDT', value: 3 },
      { clusterId: 'ETHUSDT', value: -1 },
      { clusterId: 'SOLUSDT', value: 2 },
    ];
    const first = clusterBootstrapMeanInterval(observations, 1000, 7);
    const second = clusterBootstrapMeanInterval(observations, 1000, 7);
    expect(first).toEqual(second);
    expect(first).not.toBeNull();
    expect(clusterBootstrapMeanInterval([{ clusterId: 'BTCUSDT', value: 1 }])).toBeNull();
    expect(() => clusterBootstrapMeanInterval(observations, 10)).toThrow('at least 100');
  });

  it('applies Holm family-wise correction and validates p-values', () => {
    expect(adjustPValuesHolm([0.01, 0.04, 0.03])).toEqual([0.03, 0.06, 0.06]);
    expect(adjustPValuesHolm([])).toEqual([]);
    expect(() => adjustPValuesHolm([0.01, 1.2])).toThrow('between zero and one');
  });


  it('excludes symbols absent from the point-in-time universe snapshot', () => {
    const base = row('outside-universe', 'active', 'inactive', 1);
    const invalid = { ...base, universeMembers: ['OTHERUSDT'] };
    const result = analyzeStrategyCompatibility([invalid], 'A', 'B', 1);
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
  });

  it('excludes universe snapshots published after the decision timestamp', () => {
    const base = row('future-universe', 'active', 'inactive', 1);
    const invalid = { ...base, universeSnapshotAsOfAt: base.decisionAt + 1 };
    const result = analyzeStrategyCompatibility([invalid], 'A', 'B', 1);
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
  });

  it('requires causal timestamp, feature cutoff, and source version for regime labels', () => {
    const base = row('regime-base', 'active', 'inactive', 1);
    const missing = { ...base, regimeId: 'bull' };
    const future = {
      ...base,
      regimeId: 'bull',
      regimeObservedAt: base.decisionAt + 1,
      regimeFeatureCutoffAt: base.decisionAt + 1,
      regimeSourceVersion: 'regime-v1',
    };
    const valid = {
      ...base,
      regimeId: 'bull',
      regimeObservedAt: base.decisionAt - 1,
      regimeFeatureCutoffAt: base.decisionAt - 1,
      regimeSourceVersion: 'regime-v1',
    };
    expect(analyzeStrategyCompatibility([missing], 'A', 'B', 1).excludedObservations).toBe(1);
    expect(analyzeStrategyCompatibility([future], 'A', 'B', 1).excludedObservations).toBe(1);
    expect(analyzeStrategyCompatibility([valid], 'A', 'B', 1).eligibleObservations).toBe(1);
  });

  it('rejects inconsistent member lists under one universe snapshot fingerprint', () => {
    const first = row('universe-a', 'active', 'inactive', 1);
    const secondBase = row('universe-b', 'inactive', 'active', 2);
    const second = {
      ...secondBase,
      universeMembers: [...secondBase.universeMembers, 'EXTRAUSDT'],
      universeMembershipFingerprint: first.universeMembershipFingerprint,
    };
    expect(() => analyzeStrategyCompatibility([first, second], 'A', 'B', 1)).toThrow('share venue, timeframe');
  });

  it('requires and enforces fold schedules whenever observations carry fold labels', () => {
    const base = row('fold-gate', 'active', 'inactive', 1);
    const labeled = { ...base, foldId: 'fold-1' };
    expect(() => analyzeStrategyCompatibility([labeled], 'A', 'B', 1)).toThrow('complete chronological fold schedule');
    const foldWindows = [{
      foldId: 'fold-1',
      foldIndex: 0,
      startAt: base.decisionAt - 1,
      endAt: base.outcomeEndAt + 1,
      purgeMs: 0,
      embargoMs: 0,
    }];
    const result = analyzeStrategyCompatibility([labeled], 'A', 'B', 1, foldWindows);
    expect(result.eligibleObservations).toBe(1);
  });

  it('validates chronological fold windows and rejects insufficient purge/embargo gaps', () => {
    expect(() => validateChronologicalFoldWindows([
      { foldId: 'train', foldIndex: 0, startAt: 0, endAt: 100, purgeMs: 0, embargoMs: 20 },
      { foldId: 'test', foldIndex: 1, startAt: 130, endAt: 200, purgeMs: 10, embargoMs: 0 },
    ])).not.toThrow();
    expect(() => validateChronologicalFoldWindows([
      { foldId: 'train', foldIndex: 0, startAt: 0, endAt: 100, purgeMs: 0, embargoMs: 20 },
      { foldId: 'test', foldIndex: 1, startAt: 120, endAt: 200, purgeMs: 10, embargoMs: 0 },
    ])).toThrow('purge and embargo gap');
  });


  it('rejects duplicate normalized symbols inside a universe membership list', () => {
    const base = row('duplicate-member', 'active', 'inactive', 1);
    const invalid = {
      ...base,
      universeMembers: [base.symbol, base.symbol.toLowerCase()],
    };
    const result = analyzeStrategyCompatibility([invalid], 'A', 'B', 1);
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
  });

  it('rejects regime source version drift within a comparison run', () => {
    const first = row('regime-source-a', 'active', 'inactive', 1);
    const secondBase = row('regime-source-b', 'inactive', 'active', 2);
    const firstRegime = {
      ...first,
      regimeId: 'bull',
      regimeObservedAt: first.decisionAt - 1,
      regimeFeatureCutoffAt: first.decisionAt - 1,
      regimeSourceVersion: 'regime-v1',
    };
    const secondRegime = {
      ...secondBase,
      regimeId: 'range',
      regimeObservedAt: secondBase.decisionAt - 1,
      regimeFeatureCutoffAt: secondBase.decisionAt - 1,
      regimeSourceVersion: 'regime-v2',
    };
    expect(() => analyzeStrategyCompatibility([firstRegime, secondRegime], 'A', 'B', 1)).toThrow('share a regime source version');
  });

  it('reports symbol-cluster counts and bootstrap intervals per cohort', () => {
    const members = ['BTCUSDT', 'ETHUSDT'];
    const result = analyzeStrategyCompatibility([
      { ...row('cluster-a', 'active', 'inactive', 1), symbol: 'BTCUSDT', universeMembers: members },
      { ...row('cluster-b', 'active', 'inactive', 2), symbol: 'ETHUSDT', universeMembers: members },
    ], 'A', 'B', 1);
    expect(result.cohorts.aOnly.independentSymbolClusters).toBe(2);
    expect(result.cohorts.aOnly.clusterBootstrapEqualSymbolMean95Pct).not.toBeNull();
  });


  it('blocks observations when the signed universe manifest verifier rejects the payload', () => {
    const observation = row('untrusted-manifest', 'active', 'inactive', 1);
    const result = analyzeWithManifestVerifier([observation], 'A', 'B', 1, {
      verifyUniverseManifest: () => false,
    });
    expect(result.decision).toBe('BLOCKED');
    expect(result.excludedObservations).toBe(1);
  });

  it('passes a normalized, sorted manifest payload to the trusted verifier', () => {
    const observation = row('manifest-payload', 'active', 'inactive', 1);
    const seen: Array<{ members: string[]; datasetId: string; dataHash: string; manifestKeyId: string }> = [];
    const result = analyzeWithManifestVerifier([observation], 'A', 'B', 1, {
      verifyUniverseManifest: (payload) => {
        seen.push(payload);
        return true;
      },
    });
    expect(result.eligibleObservations).toBe(1);
    expect(seen[0].members).toEqual(observation.universeMembers.map((member) => member.trim().toUpperCase()).sort());
    expect(seen[0].datasetId).toBe(observation.datasetId);
    expect(seen[0].dataHash).toBe(observation.dataHash);
    expect(seen[0].manifestKeyId).toBe(observation.universeManifestKeyId);
  });


  it('allows an empty fold schedule only when no fold labels are present', () => {
    const result = analyzeStrategyCompatibility([row('no-fold-label', 'active', 'inactive', 1)], 'A', 'B', 1, []);
    expect(result.eligibleObservations).toBe(1);
    const labeled = { ...row('empty-fold-schedule', 'active', 'inactive', 1), foldId: 'fold-1' };
    expect(() => analyzeStrategyCompatibility([labeled], 'A', 'B', 1, [])).toThrow('complete chronological fold schedule');
  });


  it('rejects a change of trusted manifest key within one comparison run', () => {
    const first = row('manifest-key-a', 'active', 'inactive', 1);
    const second = {
      ...row('manifest-key-b', 'inactive', 'active', 2),
      universeManifestKeyId: 'rotated-key-v2',
    };
    expect(() => analyzeStrategyCompatibility([first, second], 'A', 'B', 1)).toThrow('share venue, timeframe');
  });

});
