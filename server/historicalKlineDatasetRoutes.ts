import express, { type Request, type Response } from 'express';
import { createAuthMiddlewares } from './authMiddleware.ts';
import { acquireBinanceSpotKlineArchive } from '../src/engine/historicalKlineArchiveAcquirer.ts';
import { importBinanceSpotKlineCsv } from '../src/engine/historicalKlineImporter.ts';
import { extractBinanceKlineCsvZip } from '../src/engine/historicalKlineZipExtractor.ts';
import { listHistoricalKlineDatasets, persistHistoricalKlineDataset, verifyHistoricalKlineDataset } from './historicalKlineDatasetStore.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';

const VALID_INTERVALS = new Set(['3m', '5m', '15m']);
export function createHistoricalKlineDatasetRouter(store: PlatformStore = platformStore) {
  const router = express.Router();
  const mw = createAuthMiddlewares(store);
  router.use(mw.requireAuth, mw.requireActiveAccount, mw.requireAdmin, mw.requireNonDemo);

  router.get('/', async (_req: Request, res: Response) => {
    try {
      const datasets = await listHistoricalKlineDatasets();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, datasets });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Dataset listing failed';
      res.status(503).json({ ok: false, error: message });
    }
  });

  router.get('/:datasetId/verify', async (req: Request, res: Response) => {
    try {
      const verification = await verifyHistoricalKlineDataset(req.params.datasetId);
      res.setHeader('Cache-Control', 'no-store');
      if (!verification) {
        res.status(404).json({ ok: false, error: 'Historical dataset was not found' });
        return;
      }
      res.json({ ok: true, verification });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Historical dataset verification failed';
      res.status(503).json({ ok: false, error: message });
    }
  });
  router.post('/import-month', async (req: Request, res: Response) => {
    const body = req.body as { symbol?: unknown; interval?: unknown; year?: unknown; month?: unknown } | null;
    const symbol = typeof body?.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
    const interval = typeof body?.interval === 'string' ? body.interval.trim() : '';
    const year = body?.year;
    const month = body?.month;
    if (!/^[A-Z0-9]{3,30}$/.test(symbol) || !VALID_INTERVALS.has(interval) ||
        !Number.isInteger(year) || !Number.isInteger(month)) {
      res.status(400).json({ ok: false, error: 'Provide symbol, interval (3m/5m/15m), year and month' });
      return;
    }
    try {
      const acquired = await acquireBinanceSpotKlineArchive({
        symbol, interval: interval as '3m' | '5m' | '15m', year: year as number, month: month as number,
      });
      const csvFilename = acquired.archivePath.split('/').pop()!.replace(/\.zip$/i, '.csv');
      const extracted = extractBinanceKlineCsvZip({ archiveBytes: acquired.archiveBytes, expectedCsvFilename: csvFilename });
      const imported = importBinanceSpotKlineCsv({
        csvText: extracted.csvText, archiveBytes: acquired.archiveBytes, checksumText: acquired.checksumText,
        interval: acquired.interval, symbol: acquired.symbol, archivePath: acquired.archivePath,
        retrievedAt: acquired.retrievedAt, parserVersion: 'binance-spot-kline-importer-v1',
      });
      let persisted: Awaited<ReturnType<typeof persistHistoricalKlineDataset>>;
      try {
        persisted = await persistHistoricalKlineDataset(imported, {
          provider: acquired.provider, archiveUrl: acquired.archiveUrl, checksumUrl: acquired.checksumUrl,
          archivePath: acquired.archivePath, archiveBytes: acquired.archiveBytes, retrievedAt: acquired.retrievedAt,
          archiveByteLength: acquired.archiveByteLength, zipMemberName: extracted.filename,
          zipMemberCrc32: extracted.crc32, zipExpandedBytes: extracted.expandedBytes,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Historical dataset persistence failed';
        res.status(503).json({ ok: false, error: message });
        return;
      }
      res.status(persisted.created ? 201 : 200).json({
        ok: true, persisted, quality: imported.quality,
        provenance: {
          provider: acquired.provider, archivePath: acquired.archivePath, archiveSha256: acquired.archiveSha256,
          normalizedDataHash: imported.normalizedDataHash, retrievedAt: acquired.retrievedAt,
          zipMemberName: extracted.filename, zipMemberCrc32: extracted.crc32, zipExpandedBytes: extracted.expandedBytes,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Historical dataset import failed';
      res.status(422).json({ ok: false, error: message });
    }
  });
  return router;
}
