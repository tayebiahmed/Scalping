import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  evaluateHistoricalDatasetReadbackIntegrity,
} from './historicalKlineDatasetStore.ts';
import { serializeHistoricalKlineData, type HistoricalKline } from '../src/engine/historicalKlineImporter.ts';

const archiveBytes = Buffer.from('verified archive fixture');
const archiveSha256 = createHash('sha256').update(archiveBytes).digest('hex');
const candles = [{
  openTime: 1_735_689_000_000,
  closeTime: 1_735_689_299_999,
  sourceOpenTime: 1_735_689_000_000,
  sourceCloseTime: 1_735_689_299_999,
  timestampUnit: 'milliseconds',
  open: 100,
  high: 105,
  low: 99,
  close: 103,
  volume: 12.5,
  quoteAssetVolume: 1280,
  tradeCount: 42,
  takerBuyBaseVolume: 6.2,
  takerBuyQuoteVolume: 635,
}] as HistoricalKline[];
const normalizedDataHash = createHash('sha256')
  .update(serializeHistoricalKlineData(candles))
  .digest('hex');

describe('evaluateHistoricalDatasetReadbackIntegrity', () => {
  it('verifies archive bytes and candles after JSONB key reordering', () => {
    const reorderedCandles = [{
      takerBuyQuoteVolume: 635,
      takerBuyBaseVolume: 6.2,
      tradeCount: 42,
      quoteAssetVolume: 1280,
      volume: 12.5,
      close: 103,
      low: 99,
      high: 105,
      open: 100,
      timestampUnit: 'milliseconds',
      sourceCloseTime: 1_735_689_299_999,
      sourceOpenTime: 1_735_689_000_000,
      closeTime: 1_735_689_299_999,
      openTime: 1_735_689_000_000,
    }];
    const result = evaluateHistoricalDatasetReadbackIntegrity({
      datasetId: 'dataset-fixture',
      archiveBytes,
      archiveSha256,
      normalizedDataHash,
      candles: reorderedCandles,
      quality: { rowCount: 1 },
    });
    expect(result.verified).toBe(true);
    expect(result.checks).toEqual({
      archiveSha256: true,
      normalizedDataHash: true,
      candleCountMatchesQuality: true,
    });
  });

  it('detects archive corruption, candle corruption and quality-count mismatch', () => {
    const archiveCorrupt = evaluateHistoricalDatasetReadbackIntegrity({
      datasetId: 'dataset-fixture',
      archiveBytes: Buffer.from('altered archive'),
      archiveSha256,
      normalizedDataHash,
      candles,
      quality: { rowCount: 1 },
    });
    expect(archiveCorrupt.verified).toBe(false);
    expect(archiveCorrupt.checks.archiveSha256).toBe(false);

    const candlesCorrupt = evaluateHistoricalDatasetReadbackIntegrity({
      datasetId: 'dataset-fixture',
      archiveBytes,
      archiveSha256,
      normalizedDataHash,
      candles: [{ ...candles[0], close: 104 }],
      quality: { rowCount: 1 },
    });
    expect(candlesCorrupt.checks.normalizedDataHash).toBe(false);

    const countMismatch = evaluateHistoricalDatasetReadbackIntegrity({
      datasetId: 'dataset-fixture',
      archiveBytes,
      archiveSha256,
      normalizedDataHash,
      candles,
      quality: { rowCount: 2 },
    });
    expect(countMismatch.checks.candleCountMatchesQuality).toBe(false);
  });

  it('fails closed for malformed persisted JSON', () => {
    const result = evaluateHistoricalDatasetReadbackIntegrity({
      datasetId: 'dataset-fixture',
      archiveBytes,
      archiveSha256,
      normalizedDataHash,
      candles: '{not-json',
      quality: '{not-json',
    });
    expect(result.verified).toBe(false);
    expect(result.candleCount).toBe(0);
  });
});
