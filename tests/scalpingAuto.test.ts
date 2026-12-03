import { describe, expect, it } from 'vitest';
import { selectBestPaperScalpingSetup } from '../src/engine/scalpingAuto.ts';
import type { UnifiedScanResult } from '../src/engine/types.ts';

function makeResult(overrides: Record<string, unknown> = {}) {
  const base = {
    reliabilityScore: 82,
    riskLevel: 'medium',
    ignition: { stage: 'ignition_entry' },
    mtf: { aligned: true },
    scalpingByTimeframe: {
      '3m': { timeframe: '3m', score: 84, metConditions: Array(6).fill({}) },
      '5m': { timeframe: '5m', score: 90, metConditions: Array(6).fill({}) },
      '15m': { timeframe: '15m', score: 85, metConditions: Array(6).fill({}) },
    },
    scalpingExplosionByTimeframe: {
      '3m': { timeframe: '3m', score: 80, phase: 'ignition_starting' },
      '5m': { timeframe: '5m', score: 86, phase: 'exploding_now' },
      '15m': { timeframe: '15m', score: 78, phase: 'consolidating' },
    },
  };
  return { ...base, ...overrides } as unknown as Pick<
    UnifiedScanResult,
    'scalpingByTimeframe' | 'scalpingExplosionByTimeframe' | 'reliabilityScore' | 'riskLevel' | 'ignition' | 'mtf'
  >;
}

describe('Paper scalping timeframe selector', () => {
  it('chooses the strongest qualified setup only from 3m, 5m, and 15m', () => {
    const selected = selectBestPaperScalpingSetup(makeResult());
    expect(selected?.timeframe).toBe('5m');
    expect(selected?.combinedScore).toBe(88);
  });

  it('rejects weak reliability, high risk, or unaligned market structure', () => {
    expect(selectBestPaperScalpingSetup(makeResult({ reliabilityScore: 69 }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({ riskLevel: 'high' }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({ mtf: { aligned: false } }))).toBeNull();
  });

  it('rejects late entries and overextended setups', () => {
    expect(selectBestPaperScalpingSetup(makeResult({ ignition: { stage: 'late_chasing' } }))).toBeNull();
    const result = makeResult({
      scalpingExplosionByTimeframe: {
        '3m': { timeframe: '3m', score: 90, phase: 'overextended_exhaustion' },
        '5m': { timeframe: '5m', score: 70, phase: 'consolidating' },
        '15m': { timeframe: '15m', score: 70, phase: 'consolidating' },
      },
    });
    expect(selectBestPaperScalpingSetup(result)).toBeNull();
  });

  it('never accepts a timeframe outside the supported set', () => {
    const result = makeResult({
      scalpingByTimeframe: {
        '1m': { timeframe: '1m', score: 99, metConditions: Array(7).fill({}) },
      },
      scalpingExplosionByTimeframe: {
        '1m': { timeframe: '1m', score: 99, phase: 'exploding_now' },
      },
    });
    expect(selectBestPaperScalpingSetup(result)).toBeNull();
  });
});
