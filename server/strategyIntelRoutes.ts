import express, { type NextFunction, type Request, type Response } from 'express';
import { createAuthMiddlewares } from './authMiddleware.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';
import {
  buildCenterSnapshot,
  buildSymbolDeepAnalysis,
} from './strategyIntelAdapter.ts';

function isValidSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}USDT$/.test(symbol.trim().toUpperCase());
}

const VALID_PERIODS = new Set(['all', '24h', '7d', '30d']);

export function createStrategyIntelRouter(store: PlatformStore = platformStore) {
  const router = express.Router();
  const mw = createAuthMiddlewares(store);

  // Enforce strict admin + non-demo access on all endpoints
  router.use(
    mw.requireAuth,
    mw.requireActiveAccount,
    mw.requireAdmin,
    mw.requireNonDemo
  );

  // Enforce strict READ-ONLY boundary at HTTP method level
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).json({
        ok: false,
        error: 'Read-only integration: mutations and trading actions are disabled',
      });
      return;
    }
    next();
  });

  router.get('/snapshot', (req: Request, res: Response) => {
    const rawPeriod = typeof req.query.period === 'string' ? req.query.period.trim() : 'all';
    const period = VALID_PERIODS.has(rawPeriod)
      ? (rawPeriod as 'all' | '24h' | '7d' | '30d')
      : 'all';

    const snapshot = buildCenterSnapshot({ period });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      snapshot,
    });
  });

  router.get('/symbol/:symbol', async (req: Request, res: Response) => {
    const rawSymbol = String(req.params.symbol || '').trim().toUpperCase();
    if (!isValidSymbol(rawSymbol)) {
      res.status(400).json({ ok: false, error: 'Invalid USDT spot symbol' });
      return;
    }

    const tf = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim() : undefined;
    try {
      const analysis = await buildSymbolDeepAnalysis(rawSymbol, tf);
      if (!analysis) {
        res.status(404).json({
          ok: false,
          error: `Symbol ${rawSymbol} was not found in current scan candidates`,
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        analysis,
      });
    } catch {
      res.status(500).json({
        ok: false,
        error: 'Failed to inspect read-only symbol details',
      });
    }
  });

  return router;
}
