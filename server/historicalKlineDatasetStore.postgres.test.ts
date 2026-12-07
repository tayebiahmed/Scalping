import { createHash, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { platformDatabase } from './platformDatabase.ts';
import {
  persistHistoricalKlineDataset,
  verifyHistoricalKlineDataset,
} from './historicalKlineDatasetStore.ts';
import { serializeHistoricalKlineData, type HistoricalKlineImportResult } from '../src/engine/historicalKlineImporter.ts';

const enabled = process.env.SCALPINGDZ_POSTGRES_INTEGRATION === '1';
const databaseUrl = process.env.DATABASE_URL ?? '';

function assertIsDedicatedLocalTestDatabase(): void {
  const url = new URL(databaseUrl);
  const databaseName = url.pathname.replace(/^\\//, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname) || databaseName !== 'scalpingdz_test') {
    throw new Error('PostgreSQL integration tests require the dedicated local scalpingdz_test database only');
  }
  if (!platformDatabase) throw new Error('PostgreSQL integration test pool is not configured');
}

const candles = [{
  openTime: 1_735_689_000_000,
  closeTime: 1_735_689_299_999,
  sourceOpenTime: 1_735_689_000_000,
  sourceCloseTime: 1_735_689_299_999,
  timestampUnit: 'milliseconds' as const,
  open: 100, high: 105, low: 99, close: 103,
  volume: 12.5, quoteAssetVolume: 1280, tradeCount: 42,
  takerBuyBaseVolume: 6.2, takerBuyQuoteVolume: 635,
}];
const archiveBytes = Buffer.from('postgres-integration-archive-fixture');
const archiveSha256 = createHash('sha256').update(archiveBytes).digest('hex');
const normalizedDataHash = createHash('sha256').update(serializeHistoricalKlineData(candles)).digest('hex');

describe.skipIf(!enabled)('PostgreSQL 17 historical dataset integration', () => {
  afterAll(async () => {
    // The shared CI service is disposable. Do not close the application pool here.
  });

  it('persists, verifies, deduplicates, and detects tampering in the isolated test database', async () => {
    assertIsDedicatedLocalTestDatabase();
    const db = platformDatabase!;
    const datasetId = `integration-test:${randomUUID()}`;
    const imported: HistoricalKlineImportResult = {
      schemaVersion: 1,
      datasetId,
      symbol: 'BTCUSDT',
      interval: '5m',
      archivePath: 'data/spot/monthly/klines/BTCUSDT/5m/BTCUSDT-5m-2024-12.zip',
      retrievedAt: '2026-12-07T00:00:00.000Z',
      parserVersion: 'integration-test-v1',
      archiveSha256,
      normalizedDataHash,
      timestampUnit: 'milliseconds',
      candles,
      quality: {
        rowCount: 1, duplicateCount: 0, gapCount: 0,
        firstOpenTime: candles[0].openTime, lastOpenTime: candles[0].openTime,
        checksumVerified: true, warnings: [],
      },
    };
    const provenance = {
      provider: 'binance-spot-public-data' as const,
      archiveUrl: 'https://data.binance.vision/test-fixture.zip',
      checksumUrl: 'https://data.binance.vision/test-fixture.zip.CHECKSUM',
      archivePath: imported.archivePath,
      archiveBytes,
      retrievedAt: imported.retrievedAt,
      archiveByteLength: archiveBytes.byteLength,
      zipMemberName: 'BTCUSDT-5m-2024-12.csv',
      zipMemberCrc32: '00000000',
      zipExpandedBytes: 128,
    };

    try {
      const first = await persistHistoricalKlineDataset(imported, provenance);
      expect(first.created).toBe(true);
      expect(first.datasetId).toBe(datasetId);

      const readback = await verifyHistoricalKlineDataset(datasetId);
      expect(readback?.verified).toBe(true);
      expect(readback?.candleCount).toBe(1);
      expect(readback?.checks).toEqual({
        archiveSha256: true,
        normalizedDataHash: true,
        candleCountMatchesQuality: true,
      });

      const duplicate = await persistHistoricalKlineDataset(imported, provenance);
      expect(duplicate.created).toBe(false);

      await db.query(
        'UPDATE scalpingdz_historical_datasets SET archive_bytes = $2 WHERE dataset_id = $1',
        [datasetId, Buffer.from('tampered-archive')],
      );
      const tampered = await verifyHistoricalKlineDataset(datasetId);
      expect(tampered?.verified).toBe(false);
      expect(tampered?.checks.archiveSha256).toBe(false);
    } finally {
      await db.query('DELETE FROM scalpingdz_historical_datasets WHERE dataset_id = $1', [datasetId]);
    }
  });
});
