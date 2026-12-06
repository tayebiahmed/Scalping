import express, { type NextFunction, type Request, type Response } from 'express';
import { createAuthMiddlewares, type AuthenticatedRequest } from './authMiddleware.ts';
import { binanceService } from './binanceService.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';
import { scannerRunner } from './scannerRunner.ts';
import { storage } from './storage.ts';
import {
  trainingCollectorStore,
  type TrainingCollectionInputs,
  type TrainingCollectorStore,
} from './trainingCollector.ts';
import { runBacktest } from '../src/engine/backtest.ts';
import {
  analyzeTrainingRecords,
  filterTrainingRecords,
} from '../src/engine/trainingAnalyzer.ts';
import { generateTrainingRecommendations } from '../src/engine/trainingRecommender.ts';
import type {
  TrainingEnvironment,
  TrainingRecord,
  TrainingSource,
} from '../src/engine/trainingTypes.ts';
import {
  ALL_TIMEFRAMES,
  type BacktestStrategyId,
  type Candle,
  type PaperPortfolioConfig,
  type ScannerSettings,
  type Timeframe,
} from '../src/engine/types.ts';

export interface TrainingRouterDeps {
  platformStore?: PlatformStore;
  collector?: TrainingCollectorStore;
  getCollectionInputs?: () => TrainingCollectionInputs;
  getSafeConfig?: () => {
    paperConfig: Partial<PaperPortfolioConfig>;
    scannerSettings: Partial<ScannerSettings>;
  };
  fetchClosedKlines?: (
    symbol: string,
    timeframe: Timeframe,
    limit: number
  ) => Promise<Candle[]>;
  rateLimitMaxReadsPerMin?: number;
  rateLimitMaxSimulatesPerMin?: number;
}

const VALID_ENVIRONMENTS = new Set<string>([
  'all',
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

const VALID_PERIODS = new Set<string>(['all', '7d', '30d', '90d']);
const VALID_OUTCOMES = new Set<string>(['all', 'win', 'loss', 'active']);
const VALID_SORTS = new Set<string>([
  'newest',
  'oldest',
  'pnl_desc',
  'pnl_asc',
  'duration_desc',
]);

const VALID_BACKTEST_STRATEGIES = new Set<BacktestStrategyId>([
  'earlyDetection',
  'scalpingExplosion',
  'preExplosion',
  'preBreakout',
  'scalping',
  'momentum',
  'breakout',
  'explosion',
]);

const DISCLAIMER_AR =
  'تنبيه: هذا القسم للقراءة والتحليل والاقتراح فقط. الأداء السابق والمحاكاة التاريخية لا يضمنان النتائج المستقبلية.';
const DISCLAIMER_EN =
  'Notice: Strategy Training is strictly read-only. Past performance and historical simulation do not guarantee future results.';

function isValidSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}USDT$/.test(symbol.trim().toUpperCase());
}

function isValidTimeframe(tf: string): tf is Timeframe {
  return (ALL_TIMEFRAMES as readonly string[]).includes(tf);
}

function mapStrategyForBacktest(raw: string): BacktestStrategyId {
  if (VALID_BACKTEST_STRATEGIES.has(raw as BacktestStrategyId)) {
    return raw as BacktestStrategyId;
  }
  if (raw === 'trendPullbackScalper') return 'scalping';
  if (raw === 'pumpCandidate') return 'preBreakout';
  return 'preExplosion';
}

function createWindowRateLimiter(maxPerMin: number) {
  const buckets = new Map<string, number[]>();
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const key =
      req.authUser?.id ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';
    const now = Date.now();
    const windowStart = now - 60_000;
    const prev = buckets.get(key) || [];
    const fresh = prev.filter((ts) => ts >= windowStart);
    if (fresh.length >= maxPerMin) {
      res.status(429).json({
        ok: false,
        error: 'Rate limit exceeded for training endpoint; please wait a minute.',
      });
      return;
    }
    fresh.push(now);
    buckets.set(key, fresh);
    if (buckets.size > 500) {
      for (const [k, list] of buckets.entries()) {
        if (list.length === 0 || list[list.length - 1] < windowStart) {
          buckets.delete(k);
        }
      }
    }
    next();
  };
}

function defaultGetCollectionInputs(store: PlatformStore): TrainingCollectionInputs {
  const paper = store.getPaperPortfolio();
  const binanceMeta = storage.getBinanceCredentialsMeta();
  return {
    paperPositions: paper.positions,
    trackedSignals: storage.getTrackedSignals(),
    platformSignals: store.listSignals({ isDemo: false }),
    platformOutcomes: store.listRealOutcomes(),
    scanResultsSnapshot: scannerRunner.getResults(),
    btcRegime: scannerRunner.getBtcRegime(),
    // Pass only the boolean testnet flag — never keys or secrets.
    isBinanceTestnet: Boolean(binanceMeta.testnet),
  };
}

function defaultGetSafeConfig(store: PlatformStore): {
  paperConfig: Partial<PaperPortfolioConfig>;
  scannerSettings: Partial<ScannerSettings>;
} {
  const paper = store.getPaperPortfolio().config;
  const settings = storage.getSettings();
  return {
    paperConfig: {
      minEntryScore: paper.minEntryScore,
      stopLossPct: paper.stopLossPct,
      targetProfitPct: paper.targetProfitPct,
      respectBtcGuard: paper.respectBtcGuard,
      smartDcaEnabled: paper.smartDcaEnabled,
      positionSizeUsd: paper.positionSizeUsd,
      dailyLossLimitUsd: paper.dailyLossLimitUsd,
      trendPullbackScalperEnabled: paper.trendPullbackScalperEnabled,
    },
    scannerSettings: {
      minScoreFilter: settings.minScoreFilter,
      explosionConfig: settings.explosionConfig,
    },
  };
}

function parseFilters(query: Request['query']): {
  environment: TrainingEnvironment | 'all';
  source: TrainingSource | 'all';
  strategy: string | 'all';
  period: 'all' | '7d' | '30d' | '90d';
  outcome: 'all' | 'win' | 'loss' | 'active';
  symbol: string;
  sort: string;
} {
  const rawEnv = typeof query.environment === 'string' ? query.environment.trim() : 'all';
  const rawSource = typeof query.source === 'string' ? query.source.trim() : 'all';
  const rawPeriod = typeof query.period === 'string' ? query.period.trim() : 'all';
  const rawOutcome = typeof query.outcome === 'string' ? query.outcome.trim() : 'all';
  const rawSort = typeof query.sort === 'string' ? query.sort.trim() : 'newest';
  const rawStrategy =
    typeof query.strategy === 'string' && query.strategy.trim()
      ? query.strategy.trim().slice(0, 64)
      : 'all';
  const rawSymbol =
    typeof query.symbol === 'string'
      ? query.symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)
      : '';

  return {
    environment: VALID_ENVIRONMENTS.has(rawEnv)
      ? (rawEnv as TrainingEnvironment | 'all')
      : 'all',
    source: VALID_SOURCES.has(rawSource)
      ? (rawSource as TrainingSource | 'all')
      : 'all',
    strategy: rawStrategy,
    period: VALID_PERIODS.has(rawPeriod)
      ? (rawPeriod as 'all' | '7d' | '30d' | '90d')
      : 'all',
    outcome: VALID_OUTCOMES.has(rawOutcome)
      ? (rawOutcome as 'all' | 'win' | 'loss' | 'active')
      : 'all',
    symbol: rawSymbol,
    sort: VALID_SORTS.has(rawSort) ? rawSort : 'newest',
  };
}

function sortTrainingRecords(records: TrainingRecord[], sort: string): TrainingRecord[] {
  const copy = [...records];
  if (sort === 'oldest') {
    return copy.sort((a, b) => a.entryTime - b.entryTime);
  }
  if (sort === 'pnl_desc') {
    return copy.sort((a, b) => b.netPnlPct - a.netPnlPct);
  }
  if (sort === 'pnl_asc') {
    return copy.sort((a, b) => a.netPnlPct - b.netPnlPct);
  }
  if (sort === 'duration_desc') {
    return copy.sort((a, b) => b.durationMs - a.durationMs);
  }
  return copy.sort((a, b) => b.entryTime - a.entryTime);
}

export function createTrainingRouter(deps: TrainingRouterDeps = {}) {
  const router = express.Router();
  const store = deps.platformStore ?? platformStore;
  const collector = deps.collector ?? trainingCollectorStore;
  const getInputs = deps.getCollectionInputs ?? (() => defaultGetCollectionInputs(store));
  const getSafeConfig = deps.getSafeConfig ?? (() => defaultGetSafeConfig(store));
  const fetchClosedKlines =
    deps.fetchClosedKlines ??
    ((symbol: string, timeframe: Timeframe, limit: number) =>
      binanceService.getClosedKlines(symbol, timeframe, limit));

  const mw = createAuthMiddlewares(store);
  const readLimiter = createWindowRateLimiter(deps.rateLimitMaxReadsPerMin ?? 60);
  const simLimiter = createWindowRateLimiter(deps.rateLimitMaxSimulatesPerMin ?? 15);

  // Enforce strict active non-demo Admin access on all Strategy Training endpoints
  router.use(
    mw.attachAuthContext,
    mw.requireAuth,
    mw.requireActiveAccount,
    mw.requireAdmin,
    mw.requireNonDemo
  );

  const syncCollector = () => collector.syncIncremental(getInputs());

  router.get('/summary', readLimiter, (req: Request, res: Response) => {
    const syncStats = syncCollector();
    const filters = parseFilters(req.query);
    const allRecords = collector.getRecords();
    const filtered = filterTrainingRecords(allRecords, {
      environment: filters.environment,
      source: filters.source,
      strategy: filters.strategy,
      period: filters.period,
      outcome: filters.outcome,
      symbol: filters.symbol,
    });

    const report = analyzeTrainingRecords(filtered);
    const safeCfg = getSafeConfig();
    const recommendations = generateTrainingRecommendations({
      records: filtered,
      currentPaperConfig: safeCfg.paperConfig,
      currentSettings: safeCfg.scannerSettings,
      appliedHistory: collector.getAppliedRecommendations(),
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      lastSyncAt: collector.getLastSyncAt(),
      syncStats,
      totalStoredRecords: allRecords.length,
      filteredRecordsCount: filtered.length,
      filters,
      report,
      recommendationsSummary: {
        verdictsCount: recommendations.strategyVerdicts.length,
        suggestionsCount: recommendations.parameterSuggestions.length,
        enableCount: recommendations.strategyVerdicts.filter((v) => v.verdict === 'enable').length,
        pauseCount: recommendations.strategyVerdicts.filter((v) => v.verdict === 'pause').length,
        collectMoreCount: recommendations.strategyVerdicts.filter((v) => v.verdict === 'collect_more').length,
      },
      disclaimerAr: DISCLAIMER_AR,
      disclaimerEn: DISCLAIMER_EN,
    });
  });

  router.get('/records', readLimiter, (req: Request, res: Response) => {
    syncCollector();
    const filters = parseFilters(req.query);
    const rawPage = Number.parseInt(String(req.query.page ?? '1'), 10);
    const rawLimit = Number.parseInt(String(req.query.limit ?? '25'), 10);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, rawLimit) : 25;

    const allRecords = collector.getRecords();
    const filtered = filterTrainingRecords(allRecords, {
      environment: filters.environment,
      source: filters.source,
      strategy: filters.strategy,
      period: filters.period,
      outcome: filters.outcome,
      symbol: filters.symbol,
    });
    const sorted = sortTrainingRecords(filtered, filters.sort);
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    const items = sorted.slice(offset, offset + limit);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      page: safePage,
      limit,
      total,
      totalPages,
      items,
    });
  });

  router.get('/recommendations', readLimiter, (req: Request, res: Response) => {
    syncCollector();
    const filters = parseFilters(req.query);
    const allRecords = collector.getRecords();
    const filtered = filterTrainingRecords(allRecords, {
      environment: filters.environment,
      source: filters.source,
      strategy: filters.strategy,
      period: filters.period,
    });

    const safeCfg = getSafeConfig();
    const bundle = generateTrainingRecommendations({
      records: filtered,
      currentPaperConfig: safeCfg.paperConfig,
      currentSettings: safeCfg.scannerSettings,
      appliedHistory: collector.getAppliedRecommendations(),
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      filteredRecordsCount: filtered.length,
      bundle,
      currentPaperConfig: safeCfg.paperConfig,
    });
  });

  router.post('/simulate', simLimiter, async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawSymbol = String(body.symbol || 'SOLUSDT').trim().toUpperCase();
    const rawTimeframe = String(body.timeframe || '15m').trim();
    const rawStrategy = String(body.strategy || 'preExplosion').trim();

    if (!isValidSymbol(rawSymbol)) {
      res.status(400).json({ ok: false, error: 'Invalid USDT Spot symbol' });
      return;
    }
    if (!isValidTimeframe(rawTimeframe)) {
      res.status(400).json({ ok: false, error: 'Invalid timeframe' });
      return;
    }

    const strategy = mapStrategyForBacktest(rawStrategy);
    const lookbackBars = Math.min(1000, Math.max(150, Number(body.lookbackBars) || 500));
    const holdingBars = Math.min(48, Math.max(1, Number(body.holdingBars) || 12));
    const feePct = Math.min(1, Math.max(0, Number(body.feePct ?? 0.1)));
    const slippagePct = Math.min(1, Math.max(0, Number(body.slippagePct ?? 0.05)));

    const safeCfg = getSafeConfig();
    const baselineMinScore = Math.min(
      100,
      Math.max(20, Number(body.baselineMinScore ?? safeCfg.paperConfig.minEntryScore ?? 64))
    );
    const suggestedMinScore = Math.min(
      100,
      Math.max(20, Number(body.suggestedMinScore ?? baselineMinScore))
    );
    const baselineStopLossPct =
      body.baselineStopLossPct !== undefined && Number(body.baselineStopLossPct) > 0
        ? Math.min(25, Math.max(0.3, Number(body.baselineStopLossPct)))
        : safeCfg.paperConfig.stopLossPct ?? 1.5;
    const suggestedStopLossPct =
      body.suggestedStopLossPct !== undefined && Number(body.suggestedStopLossPct) > 0
        ? Math.min(25, Math.max(0.3, Number(body.suggestedStopLossPct)))
        : baselineStopLossPct;

    try {
      const candles = await fetchClosedKlines(rawSymbol, rawTimeframe, lookbackBars);
      if (!Array.isArray(candles) || candles.length < 90) {
        res.status(400).json({
          ok: false,
          error: 'Not enough closed historical candles returned from Binance for simulation',
        });
        return;
      }

      const explosionCfg = safeCfg.scannerSettings.explosionConfig;
      const before = runBacktest(
        candles,
        {
          symbol: rawSymbol,
          strategy,
          timeframe: rawTimeframe,
          lookbackBars: candles.length,
          holdingBars,
          feePct,
          slippagePct,
          minScore: baselineMinScore,
          stopLossPct: baselineStopLossPct,
          takeProfitPct: safeCfg.paperConfig.targetProfitPct ?? 2,
        },
        explosionCfg
      );

      const after = runBacktest(
        candles,
        {
          symbol: rawSymbol,
          strategy,
          timeframe: rawTimeframe,
          lookbackBars: candles.length,
          holdingBars,
          feePct,
          slippagePct,
          minScore: suggestedMinScore,
          stopLossPct: suggestedStopLossPct,
          takeProfitPct: safeCfg.paperConfig.targetProfitPct ?? 2,
        },
        explosionCfg
      );

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        symbol: rawSymbol,
        strategy,
        timeframe: rawTimeframe,
        barsCount: candles.length,
        before,
        after,
        delta: {
          winRatePct: Number(
            (after.winRateAfterFeesPct - before.winRateAfterFeesPct).toFixed(2)
          ),
          expectancyPct: Number(
            ((after.expectancyPct ?? 0) - (before.expectancyPct ?? 0)).toFixed(2)
          ),
          profitFactor: Number(
            ((after.profitFactor ?? 0) - (before.profitFactor ?? 0)).toFixed(2)
          ),
          netCumulativeReturnPct: Number(
            ((after.netProfitPct ?? 0) - (before.netProfitPct ?? 0)).toFixed(2)
          ),
          maxDrawdownPct: Number((after.maxDrawdownPct - before.maxDrawdownPct).toFixed(2)),
          signalCount: after.signalCount - before.signalCount,
        },
        disclaimerAr: DISCLAIMER_AR,
        disclaimerEn: DISCLAIMER_EN,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Simulation failed';
      res.status(502).json({ ok: false, error: message });
    }
  });

  router.post('/applied-log', simLimiter, (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const suggestionId = String(body.suggestionId || '').trim().slice(0, 80);
    const strategy = String(body.strategy || '').trim().slice(0, 64);
    const paramKey = String(body.paramKey || '').trim().slice(0, 64);
    const note = String(body.note || '').trim().slice(0, 300);

    if (!suggestionId || !strategy || !paramKey) {
      res.status(400).json({
        ok: false,
        error: 'suggestionId, strategy, and paramKey are required',
      });
      return;
    }

    const toSafePrimitive = (val: unknown): string | number | boolean => {
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'boolean') return val;
      return String(val ?? '').slice(0, 120);
    };

    const entry = collector.logManualRecommendationApplied({
      suggestionId,
      strategy,
      paramKey,
      previousValue: toSafePrimitive(body.previousValue),
      appliedValue: toSafePrimitive(body.appliedValue),
      note,
      baselineExpectancyPct: Number(body.baselineExpectancyPct) || 0,
      baselineWinRatePct: Number(body.baselineWinRatePct) || 0,
      baselineClosedCount: Math.max(0, Math.floor(Number(body.baselineClosedCount) || 0)),
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, entry });
  });

  return router;
}
