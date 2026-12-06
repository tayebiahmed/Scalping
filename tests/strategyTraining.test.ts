import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthMiddlewares, verifyCsrfOrigin } from '../server/authMiddleware.ts';
import { createAuthRouter } from '../server/authRoutes.ts';
import { PlatformStore } from '../server/platformStore.ts';
import { TrainingCollectorStore } from '../server/trainingCollector.ts';
import { createTrainingRouter } from '../server/trainingRoutes.ts';
import { createDefaultSettings } from '../src/engine/defaultSettings.ts';
import { createInitialPaperPortfolio } from '../src/engine/paperTrading.ts';
import {
  analyzeTrainingRecords,
  filterTrainingRecords,
  MIN_SAMPLE_FOR_RECOMMENDATION,
} from '../src/engine/trainingAnalyzer.ts';
import { generateTrainingRecommendations } from '../src/engine/trainingRecommender.ts';
import type { TrainingRecord } from '../src/engine/trainingTypes.ts';
import type {
  Candle,
  PaperTradePosition,
  TrackedSignalRecord,
} from '../src/engine/types.ts';
import type { PlatformSignal, SignalOutcomeRecord } from '../src/engine/platformTypes.ts';

function makeSyntheticCandles(count = 260, basePrice = 100): Candle[] {
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  const candles: Candle[] = [];
  let price = basePrice;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 7) * 0.006 + (i % 19 === 0 ? 0.015 : 0.0012);
    const o = price;
    const c = Math.max(1, o * (1 + wave));
    const h = Math.max(o, c) * 1.005;
    const l = Math.min(o, c) * 0.995;
    const v = i % 19 === 0 ? 250_000 : 95_000;
    candles.push({
      openTime: start + i * 900_000,
      o,
      h,
      l,
      c,
      v,
      closeTime: start + (i + 1) * 900_000 - 1,
      quoteVol: v * c,
      tradesCount: 1200,
      takerBuyVol: v * 0.62,
    });
    price = c;
  }
  return candles;
}

function makeTrainingRecord(
  idx: number,
  overrides: Partial<TrainingRecord> = {},
  contextOverrides: Partial<TrainingRecord['context']> = {}
): TrainingRecord {
  const now = Date.UTC(2026, 5, 1, 12, 0, 0);
  const entryTime = now - (60 - idx) * 3_600_000;
  const exitTime = entryTime + 1_800_000;
  const isWin = overrides.netPnlPct !== undefined ? overrides.netPnlPct > 0 : idx % 2 === 0;
  const netPnlPct = overrides.netPnlPct ?? (isWin ? 1.8 : -1.0);
  return {
    id: `rec-${idx}`,
    source: 'scalping_auto',
    environment: 'paper',
    symbol: idx % 3 === 0 ? 'SOLUSDT' : idx % 3 === 1 ? 'ETHUSDT' : 'BTCUSDT',
    strategy: 'preExplosion',
    strategyLabelAr: 'ما قبل الانفجار',
    strategyLabelEn: 'Pre-Explosion',
    timeframe: '15m',
    entryTime,
    exitTime,
    entryPrice: 100,
    exitPrice: 100 * (1 + netPnlPct / 100),
    netPnlPct,
    netPnlUsd: netPnlPct,
    exitReason: netPnlPct > 0 ? 'target' : 'stop',
    durationMs: 1_800_000,
    maxProfitPct: netPnlPct > 0 ? netPnlPct + 0.3 : 0.25,
    maxDrawdownPct: netPnlPct > 0 ? 0.35 : Math.abs(netPnlPct),
    lossCategory: netPnlPct <= 0 ? 'tight_stop' : null,
    ingestedAt: entryTime,
    originTable: 'paper_positions',
    ...overrides,
    context: {
      score: isWin ? 78 : 61,
      reliabilityScore: isWin ? 80 : 58,
      mtfAligned: isWin,
      btcRegime: isWin ? 'risk_on' : 'risk_off',
      quoteVolume24hUsd: isWin ? 25_000_000 : 3_000_000,
      spreadPct: isWin ? 0.03 : 0.14,
      volumeRatio: isWin ? 2.1 : 0.9,
      rsi: isWin ? 54 : 74,
      atrPct: 1.4,
      takerBuyPct: isWin ? 62 : 44,
      orderbookImbalancePct: isWin ? 58 : 41,
      hourUtc: isWin ? 14 : 3,
      dayOfWeekUtc: 2,
      ...contextOverrides,
    },
  };
}

function makePaperPositionFixture(params: {
  id: string;
  symbol: string;
  stageAtEntry: string;
  timeframe: '5m' | '15m';
  executionMode: 'paper' | 'live_binance';
  entryPrice: number;
  currentPrice: number;
  netPnlUsd: number;
  netPnlPct: number;
  status: 'closed_tp3' | 'closed_sl';
  openedAt: number;
  closedAt: number;
  scoreAtEntry: number;
}): PaperTradePosition {
  return {
    id: params.id,
    symbol: params.symbol,
    baseAsset: params.symbol.replace('USDT', ''),
    timeframe: params.timeframe,
    stageAtEntry: params.stageAtEntry,
    scoreAtEntry: params.scoreAtEntry,
    entryPrice: params.entryPrice,
    initialQty: 1,
    remainingQty: 0,
    initialNotionalUsd: 100,
    stopLoss: params.entryPrice * 0.985,
    currentStopLoss: params.entryPrice * 0.985,
    tp1: params.entryPrice * 1.01,
    tp2: params.entryPrice * 1.015,
    tp3: params.entryPrice * 1.02,
    tp1Hit: params.status === 'closed_tp3',
    tp2Hit: params.status === 'closed_tp3',
    tp3Hit: params.status === 'closed_tp3',
    currentPrice: params.currentPrice,
    realizedPnlUsd: params.netPnlUsd,
    unrealizedPnlUsd: 0,
    netPnlUsd: params.netPnlUsd,
    netPnlPct: params.netPnlPct,
    feesPaidUsd: 0.2,
    status: params.status,
    executionMode: params.executionMode,
    openedAt: params.openedAt,
    updatedAt: params.closedAt,
    closedAt: params.closedAt,
  };
}

describe('Strategy Training Data Collector, Statistical Analyzer & Recommender', () => {
  it('unifies multi-source records, stays strictly idempotent, and isolates paper/testnet from live_real', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-collect-'));
    try {
      const trainingFile = path.join(tmpDir, 'strategy-training-records.json');
      const collector = new TrainingCollectorStore(trainingFile);

      const now = Date.UTC(2026, 5, 10, 12, 0, 0);
      const paperPositions: PaperTradePosition[] = [
        makePaperPositionFixture({
          id: 'pos-paper-1',
          symbol: 'SOLUSDT',
          stageAtEntry: 'AUTO_SCALP',
          timeframe: '5m',
          executionMode: 'paper',
          entryPrice: 100,
          currentPrice: 102.2,
          netPnlUsd: 2.0,
          netPnlPct: 2.0,
          status: 'closed_tp3',
          openedAt: now - 7_200_000,
          closedAt: now - 3_600_000,
          scoreAtEntry: 76,
        }),
        makePaperPositionFixture({
          id: 'pos-live-testnet',
          symbol: 'ETHUSDT',
          stageAtEntry: 'PINNED_SCALP_BTC',
          timeframe: '5m',
          executionMode: 'live_binance',
          entryPrice: 2000,
          currentPrice: 1970,
          netPnlUsd: -3.4,
          netPnlPct: -1.7,
          status: 'closed_sl',
          openedAt: now - 5_400_000,
          closedAt: now - 4_800_000,
          scoreAtEntry: 63,
        }),
      ];

      const trackedSignals: TrackedSignalRecord[] = [
        {
          id: 'sig-tg-1',
          symbol: 'AVAXUSDT',
          baseAsset: 'AVAX',
          strategy: 'scalpingExplosion',
          timeframe: '15m',
          alertType: 'PRE_EXPLOSION',
          alertTypeAr: 'ما قبل الانفجار',
          source: 'telegram',
          score: 84,
          reliabilityScore: 81,
          entryPrice: 30,
          currentPrice: 31.2,
          stopLoss: 29.1,
          tp1: 31.0,
          tp2: 32.0,
          tp3: 33.0,
          riskRewardRatio: 2.0,
          highestPrice: 31.4,
          lowestPrice: 29.8,
          currentPnlPct: 3.8,
          maxGainPct: 4.6,
          status: 'tp1_hit',
          createdAt: now - 10_000_000,
          updatedAt: now - 2_000_000,
          closedAt: now - 2_000_000,
        },
      ];

      const platformSignals: PlatformSignal[] = [
        {
          id: 'ps-pump-1',
          dedupKey: 'NEARUSDT:pumpCandidate:15m',
          symbol: 'NEARUSDT',
          baseAsset: 'NEAR',
          strategyId: 'pumpCandidate',
          timeframe: '15m',
          detectedAt: now - 12_000_000,
          publishedAt: now - 12_000_000,
          entryPrice: 5,
          currentPrice: 5.2,
          score: 79,
          status: 'published',
          source: 'scanner',
          snapshot: {
            schemaVersion: 1,
            entryPrice: 5,
            tp1: 5.2,
            tp2: 5.4,
            tp3: 5.6,
            stopLoss: 4.85,
            quoteVolume: 18_000_000,
            spreadPct: 0.04,
            rsi: 56,
          },
          isDemo: false,
          visibility: { visibleGroupIds: [], showFullDetails: true },
          createdAt: now - 12_000_000,
          updatedAt: now - 9_000_000,
        },
        {
          id: 'ps-demo-ignore',
          dedupKey: 'DOGEUSDT:preExplosion:5m',
          symbol: 'DOGEUSDT',
          baseAsset: 'DOGE',
          strategyId: 'preExplosion',
          timeframe: '5m',
          detectedAt: now - 12_000_000,
          publishedAt: now - 12_000_000,
          entryPrice: 0.2,
          currentPrice: 0.21,
          score: 88,
          status: 'published',
          source: 'demo',
          snapshot: { schemaVersion: 1, entryPrice: 0.2 },
          isDemo: true,
          visibility: { visibleGroupIds: [], showFullDetails: true },
          createdAt: now - 12_000_000,
          updatedAt: now - 9_000_000,
        },
      ];

      const platformOutcomes: SignalOutcomeRecord[] = [
        {
          id: 'out-1',
          signalId: 'ps-pump-1',
          symbol: 'NEARUSDT',
          strategyId: 'pumpCandidate',
          timeframe: '15m',
          isDemo: false,
          evaluationStatus: 'completed',
          evaluatedAt: now - 9_000_000,
          referencePrice: 5,
          stopLossPrice: 4.85,
          tp1Price: 5.2,
          tp2Price: 5.4,
          tp3Price: 5.6,
          maxFavorableMovePct: 5.1,
          maxAdverseMovePct: -0.4,
          finalReturnPct: 3.9,
          success: true,
          milestoneHit: 'tp1',
          durationSeconds: 3000,
          marketRegime: 'uptrend',
          feePctIncluded: 0.2,
          slippagePctIncluded: 0.05,
          metrics: {},
          createdAt: now - 12_000_000,
          updatedAt: now - 9_000_000,
        },
        {
          id: 'out-demo',
          signalId: 'ps-demo-ignore',
          symbol: 'DOGEUSDT',
          strategyId: 'preExplosion',
          timeframe: '5m',
          isDemo: true,
          evaluationStatus: 'completed',
          evaluatedAt: now - 9_000_000,
          referencePrice: 0.2,
          stopLossPrice: 0.19,
          tp1Price: 0.21,
          tp2Price: 0.22,
          tp3Price: 0.23,
          maxFavorableMovePct: 6,
          maxAdverseMovePct: 0,
          finalReturnPct: 5.0,
          success: true,
          milestoneHit: 'tp1',
          durationSeconds: 1200,
          marketRegime: 'uptrend',
          feePctIncluded: 0.2,
          slippagePctIncluded: 0.05,
          metrics: {},
          createdAt: now - 12_000_000,
          updatedAt: now - 9_000_000,
        },
      ];

      const firstSync = collector.syncIncremental({
        paperPositions,
        trackedSignals,
        platformSignals,
        platformOutcomes,
        isBinanceTestnet: true,
        nowMs: now,
      });

      expect(firstSync.addedCount).toBe(4);
      expect(firstSync.totalRecords).toBe(4);
      expect(fs.existsSync(trainingFile)).toBe(true);

      // Re-syncing the exact same closed items must be strictly idempotent (0 added, 0 updated)
      const secondSync = collector.syncIncremental({
        paperPositions,
        trackedSignals,
        platformSignals,
        platformOutcomes,
        isBinanceTestnet: true,
        nowMs: now + 5000,
      });
      expect(secondSync.addedCount).toBe(0);
      expect(secondSync.updatedCount).toBe(0);
      expect(secondSync.totalRecords).toBe(4);

      const records = collector.getRecords();
      // Demo signal is excluded
      expect(records.some((r) => r.symbol === 'DOGEUSDT')).toBe(false);

      // Strict isolation between paper, live_testnet, signal_tracking, and live_real
      const paperRec = records.find((r) => r.id === 'paper:pos-paper-1')!;
      const testnetRec = records.find((r) => r.id === 'paper:pos-live-testnet')!;
      expect(paperRec.environment).toBe('paper');
      expect(paperRec.source).toBe('scalping_auto');
      expect(testnetRec.environment).toBe('live_testnet');
      expect(testnetRec.source).toBe('scalping_pinned');

      const realOnly = filterTrainingRecords(records, { environment: 'live_real' });
      expect(realOnly.length).toBe(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('computes exact metrics, Wilson CI, diagnostics, winner/loser comparison, and 7d degradation', () => {
    const now = Date.UTC(2026, 5, 15, 12, 0, 0);
    // 10 prior wins (+2%), followed by 6 recent (<7d) losses (-1.5%) -> tests exact metrics & degradation
    const records: TrainingRecord[] = [
      ...Array.from({ length: 10 }, (_, i) =>
        makeTrainingRecord(i, {
          strategy: 'earlyDetection',
          entryTime: now - (20 - i) * 86_400_000,
          exitTime: now - (20 - i) * 86_400_000 + 1_800_000,
          netPnlPct: 2.0,
          exitReason: 'target',
          lossCategory: null,
        })
      ),
      ...Array.from({ length: 6 }, (_, i) =>
        makeTrainingRecord(20 + i, {
          strategy: 'earlyDetection',
          entryTime: now - (6 - i) * 86_400_000,
          exitTime: now - (6 - i) * 86_400_000 + 600_000,
          netPnlPct: -1.5,
          exitReason: 'stop',
          lossCategory: 'tight_stop',
        })
      ),
    ];

    const report = analyzeTrainingRecords(records, { nowMs: now });
    expect(report.closedRecords).toBe(16);
    expect(report.overall.winsCount).toBe(10);
    expect(report.overall.lossesCount).toBe(6);
    // Win rate = 10/16 = 62.5%
    expect(report.overall.winRatePct).toBe(62.5);
    expect(report.overall.winRateCiLow95Pct).toBeLessThan(62.5);
    expect(report.overall.winRateCiHigh95Pct).toBeGreaterThan(62.5);
    // Gross win = 20%, gross loss = 9% -> PF = 2.22, Net = +11%, Expectancy = 11/16 = 0.6875 -> 0.688%
    expect(report.overall.profitFactor).toBe(2.22);
    expect(report.overall.expectancyPct).toBe(0.688);
    // Sample < 30 -> marked insufficient
    expect(report.overall.sufficientSample).toBe(false);
    expect(report.overall.confidenceBadge).toBe('insufficient');

    // Loss diagnostics & condition correlations populated
    expect(report.lossDiagnostics[0].category).toBe('tight_stop');
    expect(report.lossDiagnostics[0].count).toBe(6);

    const scoreFeat = report.winnerVsLoserFeatures.find((f) => f.featureKey === 'score')!;
    expect(scoreFeat.winnersAvg).toBe(78);
    expect(scoreFeat.losersAvg).toBe(61);

    // 7d degradation triggered (prior 100% win rate -> recent 0% win rate)
    const deg = report.degradationAlerts.find((d) => d.strategy === 'earlyDetection')!;
    expect(deg.degraded).toBe(true);
    expect(deg.winRateDeltaPct).toBe(-100);
  });

  it('strictly refuses parameter suggestions when closed trades < 30 (statistical deception guard)', () => {
    const records = Array.from({ length: MIN_SAMPLE_FOR_RECOMMENDATION - 1 }, (_, i) =>
      makeTrainingRecord(i, {
        strategy: 'scalpingExplosion',
        netPnlPct: i % 2 === 0 ? 2.5 : -0.8,
      })
    );

    const paperCfgBefore = createInitialPaperPortfolio().config;
    const settingsBefore = createDefaultSettings();

    const bundle = generateTrainingRecommendations({
      records,
      currentPaperConfig: paperCfgBefore,
      currentSettings: settingsBefore,
    });

    expect(bundle.parameterSuggestions).toEqual([]);
    expect(bundle.strategyVerdicts[0].verdict).toBe('collect_more');
    expect(bundle.strategyVerdicts[0].confidence).toBe('insufficient');
    expect(bundle.disclaimerAr).toContain('لا يضمن');
  });

  it('validates suggestions via 70/30 train/OOS split for N >= 40 and never mutates live/paper config', () => {
    // 44 trades where low scores (< 70) & risk_off BTC consistently lose in both train & OOS
    const records: TrainingRecord[] = Array.from({ length: 44 }, (_, i) => {
      const highQuality = i % 2 === 0;
      return makeTrainingRecord(
        i,
        {
          strategy: 'preExplosion',
          netPnlPct: highQuality ? 2.1 : -1.4,
          exitReason: highQuality ? 'target' : 'stop',
          durationMs: highQuality ? 2_000_000 : 120_000,
          maxProfitPct: highQuality ? 2.3 : 0.2,
          lossCategory: highQuality ? null : 'late_entry',
        },
        {
          score: highQuality ? 78 : 58,
          btcRegime: highQuality ? 'risk_on' : 'risk_off',
          hourUtc: highQuality ? 13 : 2,
        }
      );
    });

    const paperCfg = {
      ...createInitialPaperPortfolio().config,
      minEntryScore: 60,
      respectBtcGuard: false,
    };
    const paperSnapshot = structuredClone(paperCfg);
    const scannerSettings = createDefaultSettings();
    const settingsSnapshot = structuredClone(scannerSettings);

    const bundle = generateTrainingRecommendations({
      records,
      currentPaperConfig: paperCfg,
      currentSettings: scannerSettings,
    });

    expect(bundle.parameterSuggestions.length).toBeGreaterThan(0);
    const scoreSug = bundle.parameterSuggestions.find((s) => s.paramKey === 'minEntryScore');
    expect(scoreSug).toBeDefined();
    expect(scoreSug!.trainSampleCount + scoreSug!.oosSampleCount).toBe(44);
    expect(scoreSug!.afterOos.expectancyPct).toBeGreaterThan(scoreSug!.beforeOos.expectancyPct);

    // Zero automatic mutation of configs
    expect(paperCfg).toEqual(paperSnapshot);
    expect(scannerSettings).toEqual(settingsSnapshot);
  });
});

describe('Strategy Training Protected Admin API Routes', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl = '';
  let store: PlatformStore;
  let trainingCollector: TrainingCollectorStore;
  let adminCookie = '';
  let memberCookie = '';
  let paperCfgState = createInitialPaperPortfolio().config;
  const previousAdminEnv = {
    username: process.env.ADMIN_USERNAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  };

  async function reqJson(
    urlPath: string,
    opts?: { method?: string; cookie?: string; body?: unknown }
  ) {
    const headers: Record<string, string> = {};
    if (opts?.cookie) headers.Cookie = opts.cookie;
    if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: opts?.method || 'GET',
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    const setCookie = res.headers.get('set-cookie');
    return {
      status: res.status,
      cookie: setCookie ? setCookie.split(';')[0] : undefined,
      data: text ? JSON.parse(text) : null,
    };
  }

  beforeAll(async () => {
    process.env.ADMIN_EMAIL = 'train-admin@local.dev';
    process.env.ADMIN_PASSWORD = 'TrainAdminPass!2026';
    delete process.env.ADMIN_USERNAME;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-routes-'));
    store = new PlatformStore(path.join(tmpDir, 'platform-state.json'));
    await store.initialize();

    trainingCollector = new TrainingCollectorStore(path.join(tmpDir, 'training-records.json'));
    const syntheticCandles = makeSyntheticCandles(260, 100);
    const now = Date.UTC(2026, 5, 10, 12, 0, 0);
    const seedPositions: PaperTradePosition[] = Array.from({ length: 36 }, (_, idx) => {
      const win = idx % 2 === 0;
      return makePaperPositionFixture({
        id: `route-pos-${idx}`,
        symbol: idx % 2 === 0 ? 'SOLUSDT' : 'BTCUSDT',
        stageAtEntry: 'AUTO_SCALP',
        timeframe: '15m',
        executionMode: idx < 6 ? 'live_binance' : 'paper',
        entryPrice: 100,
        currentPrice: win ? 102 : 98.8,
        netPnlUsd: win ? 1.8 : -1.2,
        netPnlPct: win ? 1.8 : -1.2,
        status: win ? 'closed_tp3' : 'closed_sl',
        openedAt: now - (40 - idx) * 3_600_000,
        closedAt: now - (40 - idx) * 3_600_000 + 1_800_000,
        scoreAtEntry: win ? 76 : 61,
      });
    });

    const app = express();
    const mw = createAuthMiddlewares(store);
    app.use(express.json({ limit: '512kb' }));
    app.use('/api', mw.attachAuthContext);
    app.use('/api', verifyCsrfOrigin);
    app.use('/api/auth', createAuthRouter(store));
    app.use(
      '/api/training',
      createTrainingRouter({
        platformStore: store,
        collector: trainingCollector,
        getCollectionInputs: () => ({
          paperPositions: seedPositions,
          isBinanceTestnet: true,
          nowMs: now,
        }),
        getSafeConfig: () => ({
          paperConfig: paperCfgState,
          scannerSettings: createDefaultSettings(),
        }),
        fetchClosedKlines: async () => syntheticCandles,
        rateLimitMaxReadsPerMin: 20,
        rateLimitMaxSimulatesPerMin: 3,
      })
    );

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const login = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'train-admin@local.dev', password: 'TrainAdminPass!2026' },
    });
    adminCookie = login.cookie!;

    const memberCreated = store.createUser(
      {
        displayName: 'Member User',
        username: 'train_member',
        email: 'train-member@local.dev',
        password: 'MemberPass!2026',
        role: 'member',
        status: 'active',
        groupId: 'grp-standard',
      },
      { id: 'admin-seed', username: 'admin', ipHash: '127.0.0.1' }
    );
    expect(memberCreated.ok).toBe(true);

    const mLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'train_member', password: 'MemberPass!2026' },
    });
    memberCookie = mLogin.cookie!;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (previousAdminEnv.username === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousAdminEnv.username;
    if (previousAdminEnv.email === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEnv.email;
    if (previousAdminEnv.password === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousAdminEnv.password;
  });

  it('rejects unauthenticated and non-admin callers while serving paginated summary/records/recommendations to Admin', async () => {
    const unauth = await reqJson('/api/training/summary');
    expect(unauth.status).toBe(401);

    const forbidMember = await reqJson('/api/training/summary', { cookie: memberCookie });
    expect(forbidMember.status).toBe(403);

    const summary = await reqJson('/api/training/summary', { cookie: adminCookie });
    expect(summary.status).toBe(200);
    expect(summary.data.ok).toBe(true);
    expect(summary.data.totalStoredRecords).toBe(36);
    expect(summary.data.report.byEnvironment).toBeDefined();

    // Isolated environment filter: 30 paper trades vs 6 live_testnet trades, 0 live_real
    const realOnly = await reqJson('/api/training/summary?environment=live_real', {
      cookie: adminCookie,
    });
    expect(realOnly.status).toBe(200);
    expect(realOnly.data.filteredRecordsCount).toBe(0);

    const page1 = await reqJson('/api/training/records?page=1&limit=10&environment=paper', {
      cookie: adminCookie,
    });
    expect(page1.status).toBe(200);
    expect(page1.data.total).toBe(30);
    expect(page1.data.totalPages).toBe(3);
    expect(page1.data.items.length).toBe(10);

    const recs = await reqJson('/api/training/recommendations?environment=paper', {
      cookie: adminCookie,
    });
    expect(recs.status).toBe(200);
    expect(recs.data.ok).toBe(true);
    expect(recs.data.currentPaperConfig.minEntryScore).toBe(paperCfgState.minEntryScore);
  });

  it('runs POST /api/training/simulate without mutating configs and enforces rate limits (429)', async () => {
    const configBefore = structuredClone(paperCfgState);

    const sim = await reqJson('/api/training/simulate', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        symbol: 'SOLUSDT',
        strategy: 'earlyDetection',
        timeframe: '15m',
        lookbackBars: 240,
        holdingBars: 10,
        baselineMinScore: 60,
        suggestedMinScore: 72,
      },
    });
    expect(sim.status).toBe(200);
    expect(sim.data.ok).toBe(true);
    expect(sim.data.barsCount).toBe(260);
    expect(sim.data.before).toBeDefined();
    expect(sim.data.after).toBeDefined();
    expect(paperCfgState).toEqual(configBefore);

    // Rate limit threshold is 3/min for simulate in this test router -> 2 more succeed, 4th returns 429
    const sim2 = await reqJson('/api/training/simulate', {
      method: 'POST',
      cookie: adminCookie,
      body: { symbol: 'BTCUSDT', strategy: 'scalping', timeframe: '15m' },
    });
    const sim3 = await reqJson('/api/training/simulate', {
      method: 'POST',
      cookie: adminCookie,
      body: { symbol: 'ETHUSDT', strategy: 'scalping', timeframe: '15m' },
    });
    const sim4 = await reqJson('/api/training/simulate', {
      method: 'POST',
      cookie: adminCookie,
      body: { symbol: 'SOLUSDT', strategy: 'scalping', timeframe: '15m' },
    });
    expect(sim2.status).toBe(200);
    expect(sim3.status).toBe(200);
    expect(sim4.status).toBe(429);
  });
});
