import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { importBinanceSpotKlineCsv, serializeHistoricalKlineData } from './historicalKlineImporter.ts';

const archiveBytes = new TextEncoder().encode('fixture-archive-bytes');
const checksum = createHash('sha256').update(archiveBytes).digest('hex');
const metadata = {
  archiveBytes,
  checksumText: checksum,
  interval: '5m' as const,
  symbol: 'btcusdt',
  archivePath: 'data/spot/monthly/klines/BTCUSDT/5m/BTCUSDT-5m-2024-12.zip',
  retrievedAt: '2026-12-07T00:00:00.000Z',
  parserVersion: '1.0.0',
};

function row(openTime: number, closeTime: number, open = '100'): string {
  return [openTime, open, '105', '99', '103', '12.5', closeTime, '1280', '42', '6.2', '635', '0'].join(',');
}

describe('serializeHistoricalKlineData', () => {
  it('produces the same canonical payload when object keys are reordered by JSONB', () => {
    const first = [{ openTime: 1, closeTime: 2, open: 10, close: 11 }] as any;
    const reordered = [{ close: 11, open: 10, closeTime: 2, openTime: 1 }] as any;
    expect(serializeHistoricalKlineData(first)).toBe(serializeHistoricalKlineData(reordered));
  });
});
describe('historicalKlineImporter', () => {
  it('verifies archive checksum and imports a valid millisecond CSV', () => {
    const csvText = [row(1735689000000, 1735689299999), row(1735689300000, 1735689599999)].join('\n');
    const result = importBinanceSpotKlineCsv({ ...metadata, csvText });
    expect(result.symbol).toBe('BTCUSDT');
    expect(result.timestampUnit).toBe('milliseconds');
    expect(result.quality.rowCount).toBe(2);
    expect(result.quality.gapCount).toBe(0);
    expect(result.quality.checksumVerified).toBe(true);
    expect(result.normalizedDataHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('normalizes post-cutoff Spot microsecond timestamps to milliseconds', () => {
    const open = 1735689600000000;
    const result = importBinanceSpotKlineCsv({
      ...metadata,
      csvText: row(open, open + 299999999),
      archivePath: 'data/spot/monthly/klines/BTCUSDT/5m/BTCUSDT-5m-2025-01.zip',
    });
    expect(result.timestampUnit).toBe('microseconds');
    expect(result.candles[0].openTime).toBe(1735689600000);
  });

  it('rejects checksum mismatch', () => {
    expect(() => importBinanceSpotKlineCsv({ ...metadata, csvText: row(1735689300000, 1735689599999), checksumText: '0'.repeat(64) })).toThrow(/checksum/i);
  });

  it('rejects malformed OHLC and duplicate/out-of-order rows', () => {
    expect(() => importBinanceSpotKlineCsv({ ...metadata, csvText: row(1735689300000, 1735689599999, '110') })).toThrow(/OHLCV/i);
    expect(() => importBinanceSpotKlineCsv({ ...metadata, csvText: [row(1735689300000, 1735689599999), row(1735689300000, 1735689599999)].join('\n') })).toThrow(/chronological/i);
  });

  it('reports gaps without silently fabricating candles', () => {
    const result = importBinanceSpotKlineCsv({
      ...metadata,
      csvText: [row(1735688400000, 1735688699999), row(1735689000000, 1735689299999)].join('\n'),
    });
    expect(result.quality.gapCount).toBe(1);
    expect(result.quality.warnings).toHaveLength(1);
  });

  it('rejects mixed timestamp units', () => {
    expect(() => importBinanceSpotKlineCsv({
      ...metadata,
      csvText: [row(1735689300000, 1735689599999), row(1735689600000000, 1735689899999999)].join('\n'),
    })).toThrow(/Mixed/i);
  });
});
