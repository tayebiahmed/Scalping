import { platformDatabase } from './platformDatabase.ts';
import type { HistoricalKlineImportResult } from '../src/engine/historicalKlineImporter.ts';

let schemaReady: Promise<void> | null = null;
async function ensureSchema(): Promise<void> {
  if (!platformDatabase) throw new Error('Historical dataset persistence requires PostgreSQL; local fallback is intentionally disabled');
  if (!schemaReady) {
    schemaReady = platformDatabase.query(
      'CREATE TABLE IF NOT EXISTS scalpingdz_historical_datasets (' +
      'dataset_id TEXT PRIMARY KEY, provider TEXT NOT NULL, symbol TEXT NOT NULL, interval TEXT NOT NULL, ' +
      'archive_path TEXT NOT NULL, archive_url TEXT NOT NULL, checksum_url TEXT NOT NULL, retrieved_at TIMESTAMPTZ NOT NULL, ' +
      'parser_version TEXT NOT NULL, archive_sha256 TEXT NOT NULL, normalized_data_hash TEXT NOT NULL, ' +
      'archive_bytes BYTEA NOT NULL, candles JSONB NOT NULL, quality JSONB NOT NULL, metadata JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())'
    ).then(() => platformDatabase!.query(
      'CREATE INDEX IF NOT EXISTS scalpingdz_historical_datasets_symbol_idx ON scalpingdz_historical_datasets (symbol, interval, retrieved_at DESC)'
    )).then(() => undefined).catch((error) => { schemaReady = null; throw error; });
  }
  await schemaReady;
}
export interface HistoricalDatasetProvenance {
  provider: 'binance-spot-public-data'; archiveUrl: string; checksumUrl: string; archivePath: string;
  archiveBytes: Uint8Array; retrievedAt: string; archiveByteLength: number; zipMemberName: string;
  zipMemberCrc32: string; zipExpandedBytes: number;
}
export interface PersistHistoricalDatasetResult {
  datasetId: string; created: boolean; archiveSha256: string; normalizedDataHash: string; candleCount: number;
}
export async function persistHistoricalKlineDataset(
  imported: HistoricalKlineImportResult, provenance: HistoricalDatasetProvenance,
): Promise<PersistHistoricalDatasetResult> {
  await ensureSchema();
  const metadata = {
    provider: provenance.provider, archiveUrl: provenance.archiveUrl, checksumUrl: provenance.checksumUrl,
    archivePath: provenance.archivePath, archiveByteLength: provenance.archiveByteLength,
    zipMemberName: provenance.zipMemberName, zipMemberCrc32: provenance.zipMemberCrc32,
    zipExpandedBytes: provenance.zipExpandedBytes, timestampUnit: imported.timestampUnit, schemaVersion: imported.schemaVersion,
  };
  const inserted = await platformDatabase!.query(
    'INSERT INTO scalpingdz_historical_datasets (' +
    'dataset_id, provider, symbol, interval, archive_path, archive_url, checksum_url, retrieved_at, parser_version, ' +
    'archive_sha256, normalized_data_hash, archive_bytes, candles, quality, metadata) ' +
    'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb) ' +
    'ON CONFLICT (dataset_id) DO NOTHING RETURNING dataset_id',
    [imported.datasetId, provenance.provider, imported.symbol, imported.interval, imported.archivePath,
      provenance.archiveUrl, provenance.checksumUrl, imported.retrievedAt, imported.parserVersion,
      imported.archiveSha256, imported.normalizedDataHash, Buffer.from(provenance.archiveBytes),
      JSON.stringify(imported.candles), JSON.stringify(imported.quality), JSON.stringify(metadata)],
  );
  if (inserted.rowCount === 1) return {
    datasetId: imported.datasetId, created: true, archiveSha256: imported.archiveSha256,
    normalizedDataHash: imported.normalizedDataHash, candleCount: imported.quality.rowCount,
  };
  const existing = await platformDatabase!.query<{ archive_sha256: string; normalized_data_hash: string; symbol: string; interval: string }>(
    'SELECT archive_sha256, normalized_data_hash, symbol, interval FROM scalpingdz_historical_datasets WHERE dataset_id = $1',
    [imported.datasetId],
  );
  const row = existing.rows[0];
  if (!row || row.archive_sha256 !== imported.archiveSha256 || row.normalized_data_hash !== imported.normalizedDataHash ||
      row.symbol !== imported.symbol || row.interval !== imported.interval) {
    throw new Error('Immutable dataset ID collision: stored content does not match the incoming dataset');
  }
  return {
    datasetId: imported.datasetId, created: false, archiveSha256: imported.archiveSha256,
    normalizedDataHash: imported.normalizedDataHash, candleCount: imported.quality.rowCount,
  };
}
export async function listHistoricalKlineDatasets(limit = 100): Promise<Array<Record<string, unknown>>> {
  await ensureSchema();
  const safeLimit = Math.max(1, Math.min(250, Math.floor(limit)));
  const result = await platformDatabase!.query(
    'SELECT dataset_id, provider, symbol, interval, archive_path, retrieved_at, parser_version, ' +
    'archive_sha256, normalized_data_hash, quality, metadata, created_at FROM scalpingdz_historical_datasets ' +
    'ORDER BY retrieved_at DESC, dataset_id ASC LIMIT $1', [safeLimit],
  );
  return result.rows;
}
