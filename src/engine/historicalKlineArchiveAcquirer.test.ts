import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  acquireBinanceSpotKlineArchive,
  type HistoricalArchiveFetch,
} from './historicalKlineArchiveAcquirer.ts';

const archive = new TextEncoder().encode('small-zip-fixture');
const digest = createHash('sha256').update(archive).digest('hex');
const checksum = new TextEncoder().encode(`${digest}  BTCUSDT-5m-2024-12.zip\n`);

function response(url: string, bytes: Uint8Array, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get: (name: string) => name.toLowerCase() === 'content-length' ? String(bytes.byteLength) : null },
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
    text: async () => new TextDecoder().decode(bytes),
  };
}

function fetchFixture(archiveUrl = 'https://data.binance.vision/data/spot/monthly/klines/BTCUSDT/5m/BTCUSDT-5m-2024-12.zip'): HistoricalArchiveFetch {
  return async (url) => url === archiveUrl
    ? response(url, archive)
    : response(url, checksum);
}

describe('historicalKlineArchiveAcquirer', () => {
  it('downloads the official monthly archive and companion checksum, then verifies exact bytes', async () => {
    const requested: string[] = [];
    const fetcher: HistoricalArchiveFetch = async (url, init) => {
      requested.push(url);
      expect(init?.redirect).toBe('error');
      return url.endsWith('.CHECKSUM') ? response(url, checksum) : response(url, archive);
    };
    const result = await acquireBinanceSpotKlineArchive({
      symbol: 'btcusdt',
      interval: '5m',
      year: 2024,
      month: 12,
      retrievedAt: '2026-12-07T00:00:00.000Z',
      now: new Date('2026-12-07T00:00:00.000Z'),
    }, fetcher);

    expect(result.symbol).toBe('BTCUSDT');
    expect(result.archivePath).toBe('data/spot/monthly/klines/BTCUSDT/5m/BTCUSDT-5m-2024-12.zip');
    expect(result.archiveSha256).toBe(digest);
    expect(result.checksumVerified).toBe(true);
    expect(result.archiveByteLength).toBe(archive.byteLength);
    expect(requested).toHaveLength(2);
    expect(requested.every((url) => url.startsWith('https://data.binance.vision/'))).toBe(true);
  });

  it('rejects a checksum mismatch', async () => {
    const badChecksum = new TextEncoder().encode(`${'0'.repeat(64)}  file.zip\n`);
    const fetcher: HistoricalArchiveFetch = async (url) => url.endsWith('.CHECKSUM')
      ? response(url, badChecksum)
      : response(url, archive);
    await expect(acquireBinanceSpotKlineArchive({
      symbol: 'BTCUSDT', interval: '5m', year: 2024, month: 12,
      now: new Date('2026-12-07T00:00:00.000Z'),
    }, fetcher)).rejects.toThrow(/CHECKSUM/i);
  });

  it('rejects a response redirected away from the official archive origin', async () => {
    const fetcher: HistoricalArchiveFetch = async (url) => response('https://example.invalid/archive.zip', archive);
    await expect(acquireBinanceSpotKlineArchive({
      symbol: 'BTCUSDT', interval: '5m', year: 2024, month: 12,
      now: new Date('2026-12-07T00:00:00.000Z'),
    }, fetcher)).rejects.toThrow(/official data\.binance\.vision origin/i);
  });

  it('enforces the archive byte limit while streaming', async () => {
    await expect(acquireBinanceSpotKlineArchive({
      symbol: 'BTCUSDT', interval: '5m', year: 2024, month: 12,
      maxArchiveBytes: 4,
      now: new Date('2026-12-07T00:00:00.000Z'),
    }, fetchFixture())).rejects.toThrow(/exceeds the configured/i);
  });

  it('rejects malformed symbols and future archive months before making requests', async () => {
    const fetcher: HistoricalArchiveFetch = async () => {
      throw new Error('fetch must not be called');
    };
    await expect(acquireBinanceSpotKlineArchive({
      symbol: '../BTCUSDT', interval: '5m', year: 2024, month: 12,
      now: new Date('2026-12-07T00:00:00.000Z'),
    }, fetcher)).rejects.toThrow(/symbol/i);
    await expect(acquireBinanceSpotKlineArchive({
      symbol: 'BTCUSDT', interval: '5m', year: 2027, month: 1,
      now: new Date('2026-12-07T00:00:00.000Z'),
    }, fetcher)).rejects.toThrow(/historical range/i);
  });
});
