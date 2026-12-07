import { createHash } from 'node:crypto';

export type HistoricalKlineInterval = '3m' | '5m' | '15m';
export type BinanceTimestampUnit = 'milliseconds' | 'microseconds';

export interface HistoricalKline {
  openTime: number;
  closeTime: number;
  sourceOpenTime: number;
  sourceCloseTime: number;
  timestampUnit: BinanceTimestampUnit;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteAssetVolume: number;
  tradeCount: number;
  takerBuyBaseVolume: number;
  takerBuyQuoteVolume: number;
}

export interface HistoricalKlineImportInput {
  csvText: string;
  archiveBytes: Uint8Array;
  checksumText: string;
  interval: HistoricalKlineInterval;
  symbol: string;
  archivePath: string;
  retrievedAt: string;
  parserVersion: string;
}

export interface HistoricalKlineImportResult {
  schemaVersion: 1;
  datasetId: string;
  symbol: string;
  interval: HistoricalKlineInterval;
  archivePath: string;
  retrievedAt: string;
  parserVersion: string;
  archiveSha256: string;
  normalizedDataHash: string;
  timestampUnit: BinanceTimestampUnit;
  candles: HistoricalKline[];
  quality: {
    rowCount: number;
    duplicateCount: number;
    gapCount: number;
    firstOpenTime: number;
    lastOpenTime: number;
    checksumVerified: true;
    warnings: string[];
  };
}

const INTERVAL_MS: Record<HistoricalKlineInterval, number> = {
  '3m': 3 * 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
};
const SPOT_MICROSECOND_CUTOFF = Date.UTC(2025, 0, 1);
const SHA256 = /^[a-f0-9]{64}$/i;

function sha256(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Stable JSON encoding so hashes survive PostgreSQL JSONB key reordering. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('Historical data contains a value that cannot be serialized');
  return encoded;
}

export function serializeHistoricalKlineData(candles: readonly HistoricalKline[]): string {
  return stableJson(candles);
}

function parseChecksum(checksumText: string): string {
  const match = checksumText.trim().match(/^([a-f0-9]{64})(?:\s+\*?[^\s]+)?$/i);
  if (!match) throw new Error('Checksum file must contain one SHA-256 digest and an optional filename');
  return match[1].toLowerCase();
}

function finiteNumber(value: string, field: string, line: number): number {
  if (!value.trim()) throw new Error(`Missing ${field} at CSV line ${line}`);
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid ${field} at CSV line ${line}`);
  return parsed;
}

function normalizeTimestamp(raw: number, unit: BinanceTimestampUnit): number {
  return unit === 'microseconds' ? Math.floor(raw / 1000) : raw;
}

function detectTimestampUnit(rawTimestamps: number[]): BinanceTimestampUnit {
  if (rawTimestamps.length === 0) throw new Error('Historical CSV contains no candle rows');
  const units = new Set(rawTimestamps.map((value) => {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error('Kline timestamps must be positive safe integers');
    if (value >= 100_000_000_000_000) return 'microseconds';
    if (value >= 100_000_000_000) return 'milliseconds';
    throw new Error('Kline timestamp magnitude is unsupported or ambiguous');
  }));
  if (units.size !== 1) throw new Error('Mixed millisecond and microsecond timestamps are not allowed in one archive');
  return [...units][0] as BinanceTimestampUnit;
}

/**
 * Imports an already-extracted Binance Spot kline CSV. The caller must supply
 * the exact downloaded archive bytes and its companion CHECKSUM text; this
 * function deliberately performs no network or filesystem operations.
 */
export function importBinanceSpotKlineCsv(input: HistoricalKlineImportInput): HistoricalKlineImportResult {
  const symbol = input.symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,30}$/.test(symbol)) throw new Error('Symbol must be a normalized Binance-style market symbol');
  if (!input.archivePath.trim() || !input.parserVersion.trim()) throw new Error('Archive path and parser version are required');
  const retrievedAtMs = Date.parse(input.retrievedAt);
  if (!Number.isFinite(retrievedAtMs) || new Date(retrievedAtMs).toISOString() !== input.retrievedAt) {
    throw new Error('retrievedAt must be a valid ISO-8601 UTC timestamp');
  }

  const archiveSha256 = sha256(input.archiveBytes);
  if (archiveSha256 !== parseChecksum(input.checksumText)) {
    throw new Error('Binance archive SHA-256 checksum verification failed');
  }

  const rows = input.csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter((row) => row.trim().length > 0);
  if (rows.length === 0) throw new Error('Historical CSV is empty');

  const parsedRows: Array<{ fields: string[]; line: number }> = [];
  for (let index = 0; index < rows.length; index += 1) {
    const fields = rows[index].split(',');
    if (index === 0 && !/^\d+$/.test(fields[0]?.trim() ?? '')) continue; // optional header
    if (fields.length !== 12) throw new Error(`Expected 12 Binance kline columns at CSV line ${index + 1}`);
    parsedRows.push({ fields, line: index + 1 });
  }
  if (parsedRows.length === 0) throw new Error('Historical CSV contains no candle rows');

  const rawTimestamps = parsedRows.flatMap(({ fields, line }) => [
    finiteNumber(fields[0], 'open time', line),
    finiteNumber(fields[6], 'close time', line),
  ]);
  const timestampUnit = detectTimestampUnit(rawTimestamps);
  const candles: HistoricalKline[] = parsedRows.map(({ fields, line }) => {
    const sourceOpenTime = finiteNumber(fields[0], 'open time', line);
    const sourceCloseTime = finiteNumber(fields[6], 'close time', line);
    const openTime = normalizeTimestamp(sourceOpenTime, timestampUnit);
    const closeTime = normalizeTimestamp(sourceCloseTime, timestampUnit);
    const open = finiteNumber(fields[1], 'open', line);
    const high = finiteNumber(fields[2], 'high', line);
    const low = finiteNumber(fields[3], 'low', line);
    const close = finiteNumber(fields[4], 'close', line);
    const volume = finiteNumber(fields[5], 'volume', line);
    const quoteAssetVolume = finiteNumber(fields[7], 'quote asset volume', line);
    const tradeCount = finiteNumber(fields[8], 'trade count', line);
    const takerBuyBaseVolume = finiteNumber(fields[9], 'taker buy base volume', line);
    const takerBuyQuoteVolume = finiteNumber(fields[10], 'taker buy quote volume', line);
    if (
      open <= 0 || high <= 0 || low <= 0 || close <= 0 ||
      high < Math.max(open, close, low) || low > Math.min(open, close, high) ||
      volume < 0 || quoteAssetVolume < 0 || tradeCount < 0 ||
      !Number.isInteger(tradeCount) || takerBuyBaseVolume < 0 || takerBuyQuoteVolume < 0
    ) throw new Error(`OHLCV values violate Binance kline constraints at CSV line ${line}`);
    if (closeTime < openTime || closeTime >= openTime + INTERVAL_MS[input.interval]) {
      throw new Error(`Candle close time is outside its declared interval at CSV line ${line}`);
    }
    const expectedUnit = openTime >= SPOT_MICROSECOND_CUTOFF ? 'microseconds' : 'milliseconds';
    if (timestampUnit !== expectedUnit) {
      throw new Error(`Timestamp unit conflicts with the Binance Spot archive epoch rule at CSV line ${line}`);
    }
    return {
      openTime, closeTime, sourceOpenTime, sourceCloseTime, timestampUnit,
      open, high, low, close, volume, quoteAssetVolume, tradeCount,
      takerBuyBaseVolume, takerBuyQuoteVolume,
    };
  });

  let duplicateCount = 0;
  let gapCount = 0;
  const seen = new Set<number>();
  const intervalMs = INTERVAL_MS[input.interval];
  for (let index = 0; index < candles.length; index += 1) {
    const candle = candles[index];
    if (seen.has(candle.openTime)) duplicateCount += 1;
    seen.add(candle.openTime);
    if (index > 0) {
      const previous = candles[index - 1];
      if (candle.openTime <= previous.openTime) {
        throw new Error('Kline rows must be strictly chronological and contain no duplicate open times');
      }
      if (candle.openTime - previous.openTime > intervalMs) gapCount += Math.floor((candle.openTime - previous.openTime) / intervalMs) - 1;
    }
  }
  if (duplicateCount > 0) throw new Error('Duplicate candle open times are not allowed');

  const normalizedPayload = serializeHistoricalKlineData(candles);
  const normalizedDataHash = sha256(normalizedPayload);
  const datasetId = `binance-spot:${symbol}:${input.interval}:${candles[0].openTime}-${candles[candles.length - 1].openTime}:${normalizedDataHash.slice(0, 16)}`;
  const warnings = gapCount > 0 ? [`Detected ${gapCount} missing interval(s); dataset is not gap-free.`] : [];
  return {
    schemaVersion: 1,
    datasetId,
    symbol,
    interval: input.interval,
    archivePath: input.archivePath,
    retrievedAt: input.retrievedAt,
    parserVersion: input.parserVersion,
    archiveSha256,
    normalizedDataHash,
    timestampUnit,
    candles,
    quality: {
      rowCount: candles.length,
      duplicateCount,
      gapCount,
      firstOpenTime: candles[0].openTime,
      lastOpenTime: candles[candles.length - 1].openTime,
      checksumVerified: true,
      warnings,
    },
  };
}
