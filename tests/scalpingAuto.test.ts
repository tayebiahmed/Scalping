import { describe, expect, it } from 'vitest';
import { selectBestPaperScalpingSetup } from '../src/engine/scalpingAuto.ts';
import type { UnifiedScanResult } from '../src/engine/types.ts';

function makeResult(overrides: Record<string, unknown> = {}) {
  const base = {
    reliabilityScore: 82,
    riskLevel: 'medium',
    quoteVolume: 25_000_000,
    preExplosion: { dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 72 } },
    ignition: {
      stage: 'ignition_entry',
      alignedStrategiesCount: 3,
      takerBuyPct: 56,
      spreadPct: 0.05,
      orderbookBuyPct: 55,
    },
    mtf: { aligned: true },
    scalpingByTimeframe: {
      '3m': { timeframe: '3m', score: 84, metConditions: Array(6).fill({}) },
      '5m': { timeframe: '5m', score: 90, metConditions: Array(6).fill({}) },
      '15m': { timeframe: '15m', score: 85, metConditions: Array(6).fill({}) },
    },
    scalpingExplosionByTimeframe: {
      '3m': { timeframe: '3m', score: 80, phase: 'ignition_starting', volumeSurgeRatio: 1.3, impulseAtrMultiple: 0.8, rsi: 58, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
      '5m': { timeframe: '5m', score: 86, phase: 'exploding_now', volumeSurgeRatio: 1.6, impulseAtrMultiple: 1.1, rsi: 63, macdHistogram: 0.4, brokeMicroResistance: true, brokeUpperBand: true },
      '15m': { timeframe: '15m', score: 78, phase: 'consolidating', volumeSurgeRatio: 1.1, impulseAtrMultiple: 0.2, rsi: 55, macdHistogram: 0.1, brokeMicroResistance: false, brokeUpperBand: false },
    },
  };
  return { ...base, ...overrides } as unknown as Pick<
    UnifiedScanResult,
    'scalpingByTimeframe' | 'scalpingExplosionByTimeframe' | 'reliabilityScore' |
    'riskLevel' | 'ignition' | 'mtf' | 'quoteVolume' | 'preExplosion'
  >;
}

describe('Paper scalping timeframe selector', () => {
  it('chooses the strongest fully-qualified setup from 3m, 5m, and 15m', () => {
    const selected = selectBestPaperScalpingSetup(makeResult());
    expect(selected?.timeframe).toBe('5m');
    expect(selected?.combinedScore).toBe(88);
  });

  it('rejects weak reliability, high risk, or unaligned market structure', () => {
    expect(selectBestPaperScalpingSetup(makeResult({ reliabilityScore: 74 }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({ riskLevel: 'high' }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({ mtf: { aligned: false } }))).toBeNull();
  });

  it('rejects insufficient liquidity and weak order-flow confluence', () => {
    expect(selectBestPaperScalpingSetup(makeResult({ quoteVolume: 999_999 }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 1, takerBuyPct: 56, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 49, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 56, spreadPct: 0.2, orderbookBuyPct: 55 },
    }))).toBeNull();
  });

  it('rejects late, exhausted, or merely consolidating setups', () => {
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'late_chasing', alignedStrategiesCount: 3, takerBuyPct: 56, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    const result = makeResult({
      scalpingExplosionByTimeframe: {
        '3m': { timeframe: '3m', score: 90, phase: 'overextended_exhaustion', volumeSurgeRatio: 1.5, impulseAtrMultiple: 1, rsi: 70, macdHistogram: 0.3, brokeMicroResistance: true, brokeUpperBand: true },
        '5m': { timeframe: '5m', score: 70, phase: 'consolidating', volumeSurgeRatio: 1.2, impulseAtrMultiple: 0.5, rsi: 60, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
        '15m': { timeframe: '15m', score: 70, phase: 'consolidating', volumeSurgeRatio: 1.2, impulseAtrMultiple: 0.5, rsi: 60, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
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
  it('rejects weak impulse confirmation even when raw strategy scores are high', () => {
    const result = makeResult({
      scalpingExplosionByTimeframe: {
        '3m': { timeframe: '3m', score: 90, phase: 'ignition_starting', volumeSurgeRatio: 0.9, impulseAtrMultiple: 0.8, rsi: 58, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: false },
        '5m': { timeframe: '5m', score: 91, phase: 'exploding_now', volumeSurgeRatio: 1.4, impulseAtrMultiple: 0.8, rsi: 82, macdHistogram: 0.2, brokeMicroResistance: true, brokeUpperBand: true },
        '15m': { timeframe: '15m', score: 89, phase: 'ignition_starting', volumeSurgeRatio: 1.4, impulseAtrMultiple: 0.8, rsi: 58, macdHistogram: -0.1, brokeMicroResistance: true, brokeUpperBand: false },
      },
    });
    expect(selectBestPaperScalpingSetup(result)).toBeNull();
  });

  it('rejects weakening order flow and low trade participation', () => {
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 52, prevTakerBuyPct: 57, tradesSurgeRatio: 1.2, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      ignition: { stage: 'ignition_entry', alignedStrategiesCount: 3, takerBuyPct: 56, prevTakerBuyPct: 0, tradesSurgeRatio: 0.8, spreadPct: 0.05, orderbookBuyPct: 55 },
    }))).toBeNull();
  });

  it('requires complete closed-candle structure when the deeper layer is available', () => {
    expect(selectBestPaperScalpingSetup(makeResult({
      preExplosion: { dataQuality: 'partial', closedCandlesOnly: true, mtfMatrix: { hasConflict: false, alignmentScore: 80 } },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      preExplosion: { dataQuality: 'complete', closedCandlesOnly: false, mtfMatrix: { hasConflict: false, alignmentScore: 80 } },
    }))).toBeNull();
    expect(selectBestPaperScalpingSetup(makeResult({
      preExplosion: { dataQuality: 'complete', closedCandlesOnly: true, mtfMatrix: { hasConflict: true, alignmentScore: 80 } },
    }))).toBeNull();
  });

});
