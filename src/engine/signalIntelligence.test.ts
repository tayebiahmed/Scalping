import { describe, expect, it } from 'vitest';
import {
  buildSignalIntelligenceReport,
  evaluateSignalLearningRecord,
  type SignalLearningRecord,
} from './signalIntelligence.ts';

function record(overrides: Partial<SignalLearningRecord> = {}): SignalLearningRecord {
  return {
    id: 'sig-1',
    symbol: 'TESTUSDT',
    source: 'scanner',
    strategyId: 'momentum',
    strategyFamily: 'momentum',
    timeframe: '5m',
    direction: 'up',
    issuedAt: 1000,
    baselinePrice: 100,
    lifecycle: 'active',
    context: {
      regime: 'trend',
      sourceEnvironment: 'binance_live_market',
      marketDataAt: 1000,
      frames: [
        { timeframe: '5m', trend: 'bullish', capturedAt: 1000 },
        { timeframe: '15m', trend: 'bearish', capturedAt: 1000 },
      ],
    },
    observations: [{ observedAt: 2000, price: 102 }],
    ...overrides,
  };
}

describe('signal intelligence', () => {
  it('evaluates observed market movement and multi-timeframe agreement', () => {
    const result = evaluateSignalLearningRecord(record());
    expect(result.outcome).toBe('favorable');
    expect(result.observedReturnPct).toBe(2);
    expect(result.timeframeAgreementPct).toBe(50);
    expect(result.sampleEligible).toBe(true);
  });

  it('does not label a cancelled signal without follow-up data as a loss', () => {
    const result = evaluateSignalLearningRecord(record({
      lifecycle: 'cancelled',
      cancellationReason: 'manual_review',
      observations: [],
    }));
    expect(result.outcome).toBe('cancelled_unobserved');
    expect(result.sampleEligible).toBe(false);
  });

  it('keeps post-cancellation market observations separate from lifecycle', () => {
    const result = evaluateSignalLearningRecord(record({
      lifecycle: 'cancelled',
      observations: [{ observedAt: 3000, price: 98 }],
    }));
    expect(result.lifecycle).toBe('cancelled');
    expect(result.outcome).toBe('adverse');
    expect(result.sampleEligible).toBe(true);
  });

  it('reports small-sample warnings and retains cancelled records', () => {
    const report = buildSignalIntelligenceReport([
      record(),
      record({ id: 'sig-2', lifecycle: 'cancelled', observations: [] }),
    ], 5000);
    expect(report.totalSignals).toBe(2);
    expect(report.cancelledSignals).toBe(1);
    expect(report.cancelledUnobservedSignals).toBe(1);
    expect(report.byStrategyFamily[0].smallSampleWarning).toBe(true);
    expect(report.excludedFromOutcomeScoring).toBe(1);
  });
});
