import { ALL_TIMEFRAMES, type StrategyId, type Timeframe } from '../../engine/types.ts';
import { DEFAULT_ENABLED_STRATEGIES } from '../../engine/defaultSettings.ts';

export type ProSignalState =
  | 'detected'
  | 'updated'
  | 'expired'
  | 'invalidated'
  | 'resolved';

export type ProSignalDirection = 'long' | 'short' | 'neutral';

export interface ProSignalSource {
  application: 'scalping-dz';
  module: string;
  strategyIds: StrategyId[];
  createdAt: number;
}

export interface ProSignalReferenceLevels {
  entryPrice?: number;
  stopLoss?: number;
  tp1?: number;
  tp2?: number;
  tp3?: number;
}

export interface ProSignalEvent {
  schemaVersion: 1;
  eventId: string;
  signalId: string;
  symbol: string;
  timeframe: Timeframe;
  source: ProSignalSource;
  observedAt: number;
  state: ProSignalState;
  direction?: ProSignalDirection;
  engineScore?: number;
  price?: number;
  referenceLevels?: ProSignalReferenceLevels;
  reasonsAr: string[];
  reasonsEn: string[];
}

/**
 * Validates the event boundary before Pro accepts a source event.
 * Direction is optional because the current scanner result does not expose
 * a canonical direction field. Consumers must not infer one from a score.
 */
export function isProSignalEvent(value: unknown): value is ProSignalEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Partial<ProSignalEvent>;
  if (event.schemaVersion !== 1) return false;
  if (!isNonEmptyString(event.eventId) || !isNonEmptyString(event.signalId)) return false;
  if (!isNonEmptyString(event.symbol) || event.symbol !== event.symbol.toUpperCase()) return false;
  if (!event.timeframe || !ALL_TIMEFRAMES.includes(event.timeframe)) return false;
  if (!isNonEmptyString(event.source?.module)) return false;
  if (event.source?.application !== 'scalping-dz') return false;
  if (!isFinitePositive(event.source?.createdAt) || !isFinitePositive(event.observedAt)) return false;
  if (!Array.isArray(event.source?.strategyIds)) return false;
  if (new Set(event.source.strategyIds).size !== event.source.strategyIds.length) return false;
  const knownStrategyIds = new Set<string>(Object.keys(DEFAULT_ENABLED_STRATEGIES));
  if (event.source.strategyIds.some((id) => !knownStrategyIds.has(id))) return false;
  if (!['detected', 'updated', 'expired', 'invalidated', 'resolved'].includes(String(event.state))) return false;
  if (event.direction !== undefined && !['long', 'short', 'neutral'].includes(event.direction)) return false;
  if (event.engineScore !== undefined && !Number.isFinite(event.engineScore)) return false;
  if (event.price !== undefined && !isFinitePositive(event.price)) return false;
  if (!isStringArray(event.reasonsAr) || !isStringArray(event.reasonsEn)) return false;
  if (event.referenceLevels !== undefined) {
    for (const price of Object.values(event.referenceLevels)) {
      if (price !== undefined && !isFinitePositive(price)) return false;
    }
  }
  return true;
}

/** Stable idempotency key supplied by the source; never derived from a UI row. */
export function getProSignalEventKey(event: Pick<ProSignalEvent, 'eventId'>): string {
  return event.eventId;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
