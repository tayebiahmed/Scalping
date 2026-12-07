import { describe, expect, it } from 'vitest';
import type { TrackedSignalRecord } from '../src/engine/types.ts';
import { trackedSignalToProEvent, trackedSignalsToProEvents } from '../src/pro/domain/trackedSignalAdapter.ts';

const record: TrackedSignalRecord = {
  id: 'tracked-abc-123',
  symbol: 'BTCUSDT',
  baseAsset: 'BTC',
  strategy: 'scalping',
  timeframe: '5m',
  source: 'scanner',
  score: 82,
  reliabilityScore: 75,
  alertType: 'strong',
  alertTypeAr: 'قوي',
  entryPrice: 90000,
  stopLoss: 89000,
  tp1: 91000,
  tp2: 92000,
  tp3: 93000,
  riskRewardRatio: 2,
  currentPrice: 90500,
  highestPrice: 90600,
  lowestPrice: 89900,
  currentPnlPct: 0.56,
  maxGainPct: 0.67,
  status: 'active',
  createdAt: 1_800_000_000_000,
  updatedAt: 1_800_000_000_500,
};

describe('tracked signal Pro adapter', () => {
  it('preserves the source record ID as stable event and signal identity', () => {
    const event = trackedSignalToProEvent(record);
    expect(event?.eventId).toBe(record.id);
    expect(event?.signalId).toBe(record.id);
    expect(event?.source.createdAt).toBe(record.createdAt);
  });
  it('does not infer a direction from a score or price movement', () => {
    expect(trackedSignalToProEvent(record)?.direction).toBeUndefined();
  });
  it('maps active, target and stop outcomes into research states', () => {
    expect(trackedSignalToProEvent(record)?.state).toBe('updated');
    expect(trackedSignalToProEvent({ ...record, status: 'tp2_hit' })?.state).toBe('resolved');
    expect(trackedSignalToProEvent({ ...record, status: 'sl_hit' })?.state).toBe('invalidated');
  });
  it('rejects malformed records instead of inventing missing event identity', () => {
    expect(trackedSignalToProEvent({ ...record, id: '' })).toBeNull();
    expect(trackedSignalToProEvent({ ...record, updatedAt: 0 })).toBeNull();
  });
  it('converts only valid records', () => {
    expect(trackedSignalsToProEvents([record, { ...record, id: '' }])).toHaveLength(1);
  });
});
