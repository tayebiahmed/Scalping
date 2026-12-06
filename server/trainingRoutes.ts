import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import {
  analyzeTrainingDataset,
} from '../src/engine/trainingAnalyzer.ts';
import {
  evaluateAppliedRecommendationsImpact,
  generateTrainingRecommendations,
  simulateRecommendationComparison,
} from '../src/engine/trainingRecommender.ts';
import type {
  TrainingEnvironment,
  TrainingSource,
} from '../src/engine/trainingTypes.ts';
import type {
  BacktestStrategyId,
  Candle,
  ExplosionConfig,
  PaperPortfolioConfig,
  ScannerSettings,
  Timeframe,
} from '../src/engine/types.ts';
import { ALL_TIMEFRAMES } from '../src/engine/types.ts';
import {
  createAuthMiddlewares,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import { binanceService } from './binanceService.ts';
import { binanceSpotTrader } from './binanceSpotTrader.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';
import { scannerRunner } from './scannerRunner.ts';
import { storage } from './storage.ts';
import {
  trainingCollector,
  type TrainingCollectionInput,
  type TrainingCollectorStore,
} from './trainingCollector.ts';

const VALID_ENVIRONMENTS = new Set<string>([
  'all_isolated',
  'live_real',
  'live_testnet',
  'paper',
  'signal_tracking',
]);

const VALID_SOURCES = new Set<string>([
  'all',
  'pump',
  'scalping_auto',
  'scalping_pinned',
  'telegram_signal',
  'pre_explosion',
  'whale_wall',
  'manual',
  'paper',
  'live_testnet',
  'live_real',
]);

const VALID_BACKTEST_STRATEGIES = new Set<string>([
  'preExplosion',
  'scalpingExplosion',
  'earlyDetection',
  'preBreakout',
  'explosion',
  'momentum',
  'scalping',
  'breakout',
]);

function isValidSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}USDT$/.test(symbol.trim().toUpperCase());
}

function isValidTimeframe(tf: string): tf is Timeframe {
  return (ALL_TIMEFRAMES as readonly string[]).includes(tf);
}

function createSlidingRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    const key =
      authReq.authUser?.id || authReq.actorIpHash || req.ip || 'anonymous';
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        ok: false,
        error: 'Rate limit exceeded for training analytics. Please retry shortly.',
      });
      return;
    }
    timestamps.push(now);
    buckets.set(key, timestamps);
    if (buckets.size > 500) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((ts) => ts <= cutoff)) buckets.delete(k);
      }
    }
    next();
  };
}

export interface TrainingRouterDeps {
  store?: PlatformStore;
  collector?: TrainingCollectorStore;
  getCollectionInput?: () => TrainingCollectionInput;
  getConfigs?: () => {
    paperConfig: PaperPortfolioConfig;
    scannerSettings: ScannerSettings;
    explosionConfig: ExplosionConfig;
  };
  fetchCandles?: (
    symbol: string,
    timeframe: Timeframe,
    limit: number
  ) => Promise<Candle[]>;
}

export function createTrainingRouter(deps?: TrainingRouterDeps) {
  const router = express.Router();
  const store = deps?.store || platformStore;
  const collector = deps?.collector || trainingCollector;
  const mw = createAuthMiddlewares(store);

  const readRateLimit = createSlidingRateLimiter(90, 60_000);
  const simulateRateLimit = createSlidingRateLimiter(15, 60_000);

  // Strict Admin-only RBAC on all Strategy Training endpoints
  router.use(
    mw.requireAuth,
    mw.requireActiveAccount,
    mw.requireAdmin,
    mw.requireNonDemo
  );

  const collectLatest = () => {
    const input: TrainingCollectionInput = deps?.getCollectionInput
      ? deps.getCollectionInput()
      : {
          paperPortfolio: store.getPaperPortfolio(),
          trackedSignals: storage.getTrackedSignals(),
          platformSignals: store.listSignals({ isDemo: false }),
          platformOutcomes: store.listRealOutcomes(),
          auditLogs: store.listAuditLogs(300),
          scanResults: scannerRunner.getResults(),
          btcRegime: scannerRunner.getBtcRegime(),
          binanceTestnetActive: binanceSpotTrader.getCredentials().testnet,
        };
    return collector.collectFromSources(input);
  };

  const resolveConfigs = () => {
    if (deps?.getConfigs) return deps.getConfigs();
    const scannerSettings = storage.getSettings();
    const paperConfig = store.getPaperPortfolio().config;
    return {
      paperConfig,
      scannerSettings,
      explosionConfig: scannerSettings.explosionConfig,
    };
  };

  // GET /api/training/summary
  router.get('/summary', readRateLimit, (req: Request, res: Response) => {
    const syncInfo = collectLatest();

    const rawEnv =
      typeof req.query.environment === 'string'
        ? req.query.environment.trim()
        : 'all_isolated';
    const environment: TrainingEnvironment | 'all_isolated' =
      VALID_ENVIRONMENTS.has(rawEnv)
        ? (rawEnv as TrainingEnvironment | 'all_isolated')
        : 'all_isolated';

    const rawSource =
      typeof req.query.source === 'string' ? req.query.source.trim() : 'all';
    const sourceFilter: TrainingSource | 'all' = VALID_SOURCES.has(rawSource)
      ? (rawSource as TrainingSource | 'all')
      : 'all';

    const rawDays = Number(req.query.days);
    const days =
      Number.isFinite(rawDays) && rawDays > 0
        ? Math.min(3650, Math.round(rawDays))
        : undefined;

    const allRecords = collector.getRecords();
    const summary = analyzeTrainingDataset({
      allRecords,
      environment,
      sourceFilter,
      days,
      lastCollectedAt: syncInfo.collectedAt,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      sync: syncInfo,
      summary,
    });
  });

  // GET /api/training/records (paginated & filterable)
  router.get('/records', readRateLimit, (req: Request, res: Response) => {
    collectLatest();

    const rawEnv =
      typeof req.query.environment === 'string'
        ? req.query.environment.trim()
        : 'all_isolated';
    const environment: TrainingEnvironment | 'all_isolated' =
      VALID_ENVIRONMENTS.has(rawEnv)
        ? (rawEnv as TrainingEnvironment | 'all_isolated')
        : 'all_isolated';

    const rawSource =
      typeof req.query.source === 'string' ? req.query.source.trim() : 'all';
    const source =
      rawSource !== 'all' && VALID_SOURCES.has(rawSource)
        ? (rawSource as TrainingSource)
        : undefined;

    const strategyKey =
      typeof req.query.strategy === 'string' && req.query.strategy.trim() !== 'all'
        ? req.query.strategy.trim().slice(0, 60)
        : undefined;

    const symbol =
      typeof req.query.symbol === 'string' && req.query.symbol.trim()
        ? req.query.symbol.trim().toUpperCase().slice(0, 24)
        : undefined;

    const rawOutcome =
      typeof req.query.outcome === 'string' ? req.query.outcome.trim() : 'all';
    const outcome =
      rawOutcome === 'win' || rawOutcome === 'loss' ? rawOutcome : 'all';

    const rawDays = Number(req.query.days);
    const days =
      Number.isFinite(rawDays) && rawDays > 0
        ? Math.min(3650, Math.round(rawDays))
        : undefined;

    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize) || 25));

    const filtered = collector.getRecords({
      environment,
      source,
      strategyKey,
      symbol,
      outcome,
      days,
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    const items = filtered.slice(offset, offset + pageSize);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      records: items,
      total,
      page: safePage,
      pageSize,
      totalPages,
    });
  });

  // GET /api/training/recommendations
  router.get('/recommendations', readRateLimit, (req: Request, res: Response) => {
    collectLatest();

    const rawEnv =
      typeof req.query.environment === 'string'
        ? req.query.environment.trim()
        : 'all_isolated';
    const environment: TrainingEnvironment | 'all_isolated' =
      VALID_ENVIRONMENTS.has(rawEnv)
        ? (rawEnv as TrainingEnvironment | 'all_isolated')
        : 'all_isolated';

    const allRecords = collector.getRecords();
    const { paperConfig, scannerSettings } = resolveConfigs();

    const recommendations = generateTrainingRecommendations({
      allRecords,
      environment,
      currentPaperConfig: paperConfig,
      currentScannerSettings: scannerSettings,
    });

    const appliedLogs = collector.listAppliedRecommendations();
    const appliedImpacts = evaluateAppliedRecommendationsImpact({
      logs: appliedLogs,
      records: allRecords,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      recommendations,
      appliedImpacts,
      paperConfigSnapshot: {
        minEntryScore: paperConfig.minEntryScore ?? 72,
        stopLossPct: paperConfig.stopLossPct ?? 1.5,
        stopLossEnabled: Boolean(paperConfig.stopLossEnabled),
        targetProfitPct: paperConfig.targetProfitPct ?? 2.0,
        respectBtcGuard: paperConfig.respectBtcGuard !== false,
      },
      scannerConfigSnapshot: {
        btcGuardEnabled: scannerSettings.btcGuardEnabled !== false,
        excludedAssets: scannerSettings.excludedAssets || [],
      },
    });
  });

  // POST /api/training/recommendations/applied
  // Only records that the Admin manually chose to apply/acknowledge a recommendation
  // in order to track future post-apply performance. Never mutates trading settings!
  router.post(
    '/recommendations/applied',
    simulateRateLimit,
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const recommendationId = String(body.recommendationId || '')
        .trim()
        .slice(0, 120);
      const strategyKey = String(body.strategyKey || 'all')
        .trim()
        .slice(0, 60);
      const titleAr = String(body.titleAr || '')
        .trim()
        .slice(0, 180);
      const paramKey = String(body.paramKey || '')
        .trim()
        .slice(0, 60);
      const previousValue = String(body.previousValue || '')
        .trim()
        .slice(0, 120);
      const appliedValue = String(body.appliedValue || '')
        .trim()
        .slice(0, 120);

      if (!recommendationId || !titleAr || !paramKey) {
        res.status(400).json({
          ok: false,
          error: 'Missing required recommendation acknowledgment fields',
        });
        return;
      }

      const allRecords = collector.getRecords();
      const matching =
        strategyKey === 'all'
          ? allRecords
          : allRecords.filter((r) => r.strategyKey === strategyKey);
      const baseMetrics = analyzeTrainingDataset({
        allRecords: matching,
        environment: 'all_isolated',
      }).overall;

      const logged = collector.recordAppliedRecommendation({
        recommendationId,
        strategyKey,
        titleAr,
        paramKey,
        previousValue,
        appliedValue,
        actorUsername: req.authUser?.username || 'admin',
        baselineSnapshot: {
          count: baseMetrics.count,
          winRatePct: baseMetrics.winRatePct,
          expectancyPct: baseMetrics.expectancyPct,
          profitFactor: baseMetrics.profitFactor,
        },
      });

      res.json({
        ok: true,
        logged,
      });
    }
  );

  // POST /api/training/simulate
  // Runs a pure backtest comparison on historical closed Binance candles without applying any changes.
  router.post(
    '/simulate',
    simulateRateLimit,
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const recommendationId = String(body.recommendationId || 'sim')
        .trim()
        .slice(0, 120);
      const symbol = String(body.symbol || 'SOLUSDT')
        .trim()
        .toUpperCase();
      const timeframeRaw = String(body.timeframe || '15m').trim();
      const strategyRaw = String(body.strategy || 'scalpingExplosion').trim();
      const lookbackBars = Math.min(
        800,
        Math.max(150, Number(body.lookbackBars) || 400)
      );
      const baselineMinScore = Math.min(
        95,
        Math.max(30, Number(body.baselineMinScore) || 72)
      );
      const proposedMinScore = Math.min(
        95,
        Math.max(30, Number(body.proposedMinScore) || baselineMinScore)
      );
      const baselineSlPct =
        typeof body.baselineSlPct === 'number' &&
        Number.isFinite(body.baselineSlPct) &&
        body.baselineSlPct > 0
          ? Math.min(20, Math.max(0.4, body.baselineSlPct))
          : undefined;
      const proposedSlPct =
        typeof body.proposedSlPct === 'number' &&
        Number.isFinite(body.proposedSlPct) &&
        body.proposedSlPct > 0
          ? Math.min(20, Math.max(0.4, body.proposedSlPct))
          : undefined;
      const baselineTpPct =
        typeof body.baselineTpPct === 'number' &&
        Number.isFinite(body.baselineTpPct) &&
        body.baselineTpPct > 0
          ? Math.min(40, Math.max(0.5, body.baselineTpPct))
          : undefined;
      const proposedTpPct =
        typeof body.proposedTpPct === 'number' &&
        Number.isFinite(body.proposedTpPct) &&
        body.proposedTpPct > 0
          ? Math.min(40, Math.max(0.5, body.proposedTpPct))
          : undefined;

      if (
        !isValidSymbol(symbol) ||
        !isValidTimeframe(timeframeRaw) ||
        !VALID_BACKTEST_STRATEGIES.has(strategyRaw)
      ) {
        res.status(400).json({
          ok: false,
          error: 'Invalid simulation symbol, timeframe, or strategy',
        });
        return;
      }

      try {
        const candles = deps?.fetchCandles
          ? await deps.fetchCandles(symbol, timeframeRaw, lookbackBars)
          : await binanceService.getClosedKlines(
              symbol,
              timeframeRaw,
              lookbackBars
            );

        if (candles.length < 90) {
          res.status(400).json({
            ok: false,
            error: 'Insufficient closed historical candles for simulation',
          });
          return;
        }

        const { explosionConfig } = resolveConfigs();
        const simulation = simulateRecommendationComparison({
          candles,
          recommendationId,
          symbol,
          timeframe: timeframeRaw,
          strategy: strategyRaw as BacktestStrategyId,
          baselineMinScore,
          proposedMinScore,
          baselineSlPct,
          proposedSlPct,
          baselineTpPct,
          proposedTpPct,
          explosionConfig,
        });

        res.json({
          ok: true,
          simulation,
        });
      } catch (err) {
        res.status(502).json({
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Failed running historical recommendation simulation',
        });
      }
    }
  );

  return router;
}
