import { describe, expect, it } from 'vitest';
import { getProSignalEventKey, isProSignalEvent, type ProSignalEvent } from '../src/pro/domain/signalContract.ts';

const validEvent: ProSignalEvent = {
  schemaVersion: 1,
  eventId: 'scanner-event-001',
  signalId: 'signal-001',
  symbol: 'BTCUSDT',
  timeframe: '5m',
  source: { application: 'scalping-dz', module: 'scanner', strategyIds: ['scalping', 'breakout'], createdAt: 1_800_000_000_000 },
  observedAt: 1_800_000_000_100,
  state: 'detected',
  engineScore: 78,
  price: 90000,
  reasonsAr: ['حجم مرتفع'],
  reasonsEn: ['Elevated volume'],
};

describe('Pro signal event contract', () => {
  it('accepts a complete source-attributed event', () => {
    expect(isProSignalEvent(validEvent)).toBe(true);
  });
  it('uses the source event ID for idempotency', () => {
    expect(getProSignalEventKey(validEvent)).toBe('scanner-event-001');
  });
  it('rejects duplicate strategy provenance', () => {
    expect(isProSignalEvent({ ...validEvent, source: { ...validEvent.source, strategyIds: ['scalping', 'scalping'] } })).toBe(false);
  });
  it('rejects inferred or unsupported direction values', () => {
    expect(isProSignalEvent({ ...validEvent, direction: 'bullish' })).toBe(false);
  });
  it('rejects malformed prices and timestamps', () => {
    expect(isProSignalEvent({ ...validEvent, price: 0 })).toBe(false);
    expect(isProSignalEvent({ ...validEvent, observedAt: Number.NaN })).toBe(false);
  });
  it('rejects events with mismatched application provenance', () => {
    expect(isProSignalEvent({ ...validEvent, source: { ...validEvent.source, application: 'pro' } })).toBe(false);
  });
});
