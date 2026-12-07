import type { TrackedSignalRecord } from '../../engine/types.ts';
import { isProSignalEvent, type ProSignalEvent } from './signalContract.ts';

/**
 * Adapts an existing tracked-outcome record to the Pro event boundary.
 * The source record ID is preserved as both eventId and signalId; no UI-derived
 * or timestamp-derived identity is created.
 */
export function trackedSignalToProEvent(record: TrackedSignalRecord): ProSignalEvent | null {
  const state: ProSignalEvent['state'] =
    record.status === 'active'
      ? 'updated'
      : record.status === 'sl_hit'
        ? 'invalidated'
        : 'resolved';

  const referenceLevels = {
    entryPrice: record.entryPrice,
    stopLoss: record.stopLoss,
    tp1: record.tp1,
    tp2: record.tp2,
    tp3: record.tp3,
  };

  const event: ProSignalEvent = {
    schemaVersion: 1,
    eventId: record.id,
    signalId: record.id,
    symbol: record.symbol,
    timeframe: record.timeframe,
    source: {
      application: 'scalping-dz',
      module: 'tracked_signal_history',
      strategyIds: [record.strategy],
      createdAt: record.createdAt,
    },
    observedAt: record.updatedAt,
    state,
    engineScore: record.score,
    ...(Number.isFinite(record.currentPrice) && record.currentPrice > 0
      ? { price: record.currentPrice }
      : {}),
    referenceLevels,
    reasonsAr: [],
    reasonsEn: [],
  };

  return isProSignalEvent(event) ? event : null;
}

export function trackedSignalsToProEvents(records: TrackedSignalRecord[]): ProSignalEvent[] {
  return records
    .map(trackedSignalToProEvent)
    .filter((event): event is ProSignalEvent => event !== null);
}
