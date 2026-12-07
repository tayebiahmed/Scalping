import { createHash } from 'node:crypto';

export type HistoricalArchiveInterval = '3m' | '5m' | '15m';

export interface HistoricalArchiveAcquisitionInput {
  symbol: string;
  interval: HistoricalArchiveInterval;
  year: number;
  month: number;
  retrievedAt?: string;
  maxArchiveBytes?: number;
  now?: Date;
}

export interface HistoricalArchiveAcquisitionResult {
  provider: 'binance-spot-public-data';
  symbol: string;
  interval: HistoricalArchiveInterval;
  year: number;
  month: number;
  archivePath: string;
  archiveUrl: string;
  checksumUrl: string;
  retrievedAt: string;
  archiveBytes: Uint8Array;
  checksumText: string;
  archiveSha256: string;
  archiveByteLength: number;
  checksumVerified: true;
}

interface ArchiveHttpResponse {
  ok: boolean;
  status: number;
  url: string;
  headers: { get(name: string): string | null };
  body: ReadableStream<Uint8Array> | null;
  text(): Promise<string>;
}

export type HistoricalArchiveFetch = (
  input: string,
  init?: RequestInit,
) => Promise<ArchiveHttpResponse>;

const ARCHIVE_ORIGIN = 'https://data.binance.vision';
const DEFAULT_MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
const CHECKSUM_MAX_BYTES = 2048;

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function parseChecksum(text: string): string {
  const match = text.trim().match(/^([a-f0-9]{64})(?:\s+\*?[^\s]+)?$/i);
  if (!match) throw new Error('Binance CHECKSUM response must contain one SHA-256 digest and an optional filename');
  return match[1].toLowerCase();
}

function assertOfficialResponse(response: ArchiveHttpResponse, requestedUrl: string): void {
  if (!response.ok) throw new Error(`Binance archive request failed with HTTP ${response.status}`);
  if (!response.url || new URL(response.url).origin !== ARCHIVE_ORIGIN) {
    throw new Error('Binance archive response did not remain on the official data.binance.vision origin');
  }
  if (new URL(requestedUrl).origin !== ARCHIVE_ORIGIN) {
    throw new Error('Only the official Binance public-data origin is permitted');
  }
}

async function readLimitedBody(response: ArchiveHttpResponse, limit: number): Promise<Uint8Array> {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength && Number(declaredLength) > limit) {
    throw new Error(`Binance archive exceeds the configured ${limit}-byte limit`);
  }
  if (!response.body) throw new Error('Binance archive response has no readable body');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error(`Binance archive exceeds the configured ${limit}-byte limit`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Downloads one monthly Binance Spot kline archive and its companion CHECKSUM.
 * URLs are constructed internally; arbitrary hosts and redirects are rejected.
 * The ZIP is returned unchanged for a separate, bounded extraction step.
 */
export async function acquireBinanceSpotKlineArchive(
  input: HistoricalArchiveAcquisitionInput,
  fetcher: HistoricalArchiveFetch = fetch as unknown as HistoricalArchiveFetch,
): Promise<HistoricalArchiveAcquisitionResult> {
  const symbol = input.symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,30}$/.test(symbol)) throw new Error('Symbol must be a valid normalized market symbol');
  if (!['3m', '5m', '15m'].includes(input.interval)) throw new Error('Unsupported historical kline interval');
  if (!Number.isInteger(input.year) || !Number.isInteger(input.month) || input.month < 1 || input.month > 12) {
    throw new Error('Archive year and month must be valid integers');
  }
  const now = input.now ?? new Date();
  if (!Number.isFinite(now.getTime()) || input.year < 2017 || input.year > now.getUTCFullYear() ||
      (input.year === now.getUTCFullYear() && input.month > now.getUTCMonth() + 1)) {
    throw new Error('Requested archive month is outside the supported historical range');
  }
  const maxArchiveBytes = input.maxArchiveBytes ?? DEFAULT_MAX_ARCHIVE_BYTES;
  if (!Number.isSafeInteger(maxArchiveBytes) || maxArchiveBytes <= 0 || maxArchiveBytes > DEFAULT_MAX_ARCHIVE_BYTES) {
    throw new Error(`maxArchiveBytes must be between 1 and ${DEFAULT_MAX_ARCHIVE_BYTES}`);
  }

  const month = String(input.month).padStart(2, '0');
  const filename = `${symbol}-${input.interval}-${input.year}-${month}.zip`;
  const archivePath = `data/spot/monthly/klines/${symbol}/${input.interval}/${filename}`;
  const archiveUrl = `${ARCHIVE_ORIGIN}/${archivePath}`;
  const checksumUrl = `${archiveUrl}.CHECKSUM`;
  const requestInit: RequestInit = { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30_000) };

  const [archiveResponse, checksumResponse] = await Promise.all([
    fetcher(archiveUrl, requestInit),
    fetcher(checksumUrl, requestInit),
  ]);
  assertOfficialResponse(archiveResponse, archiveUrl);
  assertOfficialResponse(checksumResponse, checksumUrl);

  const checksumLength = Number(checksumResponse.headers.get('content-length') ?? 0);
  if (checksumLength > CHECKSUM_MAX_BYTES) throw new Error('Binance CHECKSUM response is unexpectedly large');
  const checksumText = await checksumResponse.text();
  if (new TextEncoder().encode(checksumText).byteLength > CHECKSUM_MAX_BYTES) {
    throw new Error('Binance CHECKSUM response is unexpectedly large');
  }
  const archiveBytes = await readLimitedBody(archiveResponse, maxArchiveBytes);
  if (archiveBytes.byteLength === 0) throw new Error('Binance archive is empty');

  const archiveSha256 = sha256(archiveBytes);
  if (archiveSha256 !== parseChecksum(checksumText)) {
    throw new Error('Downloaded Binance archive does not match its companion CHECKSUM');
  }
  const retrievedAt = input.retrievedAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(retrievedAt)) || new Date(retrievedAt).toISOString() !== retrievedAt) {
    throw new Error('retrievedAt must be a valid ISO-8601 UTC timestamp');
  }

  return {
    provider: 'binance-spot-public-data',
    symbol,
    interval: input.interval,
    year: input.year,
    month: input.month,
    archivePath,
    archiveUrl,
    checksumUrl,
    retrievedAt,
    archiveBytes,
    checksumText,
    archiveSha256,
    archiveByteLength: archiveBytes.byteLength,
    checksumVerified: true,
  };
}
