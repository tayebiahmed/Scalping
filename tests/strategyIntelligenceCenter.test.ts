import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthMiddlewares, verifyCsrfOrigin } from '../server/authMiddleware.ts';
import { createAuthRouter } from '../server/authRoutes.ts';
import { createAdminPlatformRouter } from '../server/platformRoutes.ts';
import { PlatformStore } from '../server/platformStore.ts';
import {
  buildCenterSnapshot,
  buildHistoricalPerformanceReport,
} from '../server/strategyIntelAdapter.ts';
import { createStrategyIntelRouter } from '../server/strategyIntelRoutes.ts';
import { calcIndicators } from '../src/engine/indicators.ts';
import { computeUnifiedScore } from '../src/engine/scoring.ts';
import {
  deduplicateInternalAlerts,
  validateScanCandidate,
} from '../src/engine/strategyConsistency.ts';
import {
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateIgnitionConfluence,
  evaluateMomentum,
  evaluateMultiTimeframe,
  evaluatePreBreakout,
  evaluateScalping,
  evaluateScalpingExplosion,
} from '../src/engine/strategies.ts';
import type {
  AlertLogEntry,
  Candle,
  TrackedSignalRecord,
  UnifiedScanResult,
} from '../src/engine/types.ts';

function makeResult(
  symbol: string,
  overrides?: Partial<UnifiedScanResult>,
  nowMs = Date.now()
): UnifiedScanResult {
  const price = overrides?.price ?? 100;
  const quoteVolume = overrides?.quoteVolume ?? 12_000_000;
  const candles: Candle[] = Array.from({ length: 65 }, (_, idx) => {
    const c = price * (0.94 + idx * 0.001);
    return {
      openTime: nowMs - (65 - idx) * 3600_000,
      closeTime: nowMs - (64 - idx) * 3600_000,
      o: c * 0.996,
      h: c * 1.005,
      l: c * 0.993,
      c,
      v: 150_000,
      quoteVol: 4_000_000,
      tradesCount: 900,
      takerBuyVol: 95_000,
    };
  });
  const ind = calcIndicators(candles);
  const early = evaluateEarlyDetection(candles, '1h', ind, '4h', ind);
  const expl = evaluateExplosion(ind, {
    timeframe: '1h',
    rsiThreshold: 38,
    bbPeriod: 20,
    bbStdDev: 2,
    stochPeriod: 14,
    relVolThreshold: 1.3,
  });
  const preBrk = evaluatePreBreakout(candles, ind, '1h');
  const mom = evaluateMomentum(candles, ind, '1h');
  const scalp = evaluateScalping(ind, '15m');
  const scalpExp = evaluateScalpingExplosion(candles, ind, '15m');
  const brk = evaluateBreakout(candles, ind, '1h');
  const mtf = evaluateMultiTimeframe('1h', '4h', ind, ind);
  const scoreRes = computeUnifiedScore({
    quoteVolume24h: quoteVolume,
    primaryIndicators: ind,
    scalpingExplosion: scalpExp,
    earlyDetection: early,
    explosion: expl,
    preBreakout: preBrk,
    momentum: mom,
    scalping: scalp,
    breakout: brk,
    mtf,
  });
  const ign = evaluateIgnitionConfluence({
    scalpCandles: candles,
    scalpInd: ind,
    primaryInd: ind,
    scalpingExplosion: scalpExp,
    scalping: scalp,
    preBreakout: preBrk,
    earlyDetection: early,
    explosion: expl,
    momentum: mom,
    breakout: brk,
    mtf,
    livePrice: price,
    entryPrice: scoreRes.referenceLevels.entryPrice,
    referenceLevels: scoreRes.referenceLevels,
  });

  return {
    symbol,
    baseAsset: symbol.replace(/USDT$/, ''),
    rank: 1,
    price,
    priceChangePercent: 3.4,
    quoteVolume,
    volume24h: 120_000,
    binanceUrl: `https://www.binance.com/en/trade/${symbol}`,
    updatedAt: nowMs - 60_000,
    sparkline: candles.slice(-20).map((k) => k.c),
    primaryIndicators: ind,
    scalpingExplosion: scalpExp,
    ignition: ign,
    earlyDetection: early,
    explosion: expl,
    preBreakout: preBrk,
    momentum: mom,
    scalping: scalp,
    breakout: brk,
    mtf,
    totalScore: 80,
    grade: scoreRes.grade,
    gradeAr: scoreRes.gradeAr,
    gradeEn: scoreRes.gradeEn,
    riskLevel: 'low',
    riskLevelAr: 'منخفض',
    riskLevelEn: 'Low',
    reliabilityScore: 78,
    scoreBreakdown: scoreRes.scoreBreakdown,
    penalties: scoreRes.penalties,
    appearanceReasonsAr: ['توافق مبكر'],
    appearanceReasonsEn: ['Early alignment'],
    negativeFactorsAr: [],
    negativeFactorsEn: [],
    referenceLevels: {
      ...scoreRes.referenceLevels,
      entryPrice: price,
      stopLoss: price * 0.96,
      invalidationLevel: price * 0.96,
      tp1: price * 1.06,
      tp2: price * 1.1,
      tp3: price * 1.15,
      riskRewardRatio: 1.5,
    },
    unusualVolume: false,
    ...overrides,
  };
}

describe('SCALPINGDZ Strategy Intelligence Center — Read-Only Consistency & RBAC', () => {
  it('preserves original engine outputs untouched & handles missing sub-engine / confidence as null (never 0%)', () => {
    const now = 1_750_000_000_000;
    const raw = makeResult('SOLUSDT', { updatedAt: now - 120_000 }, now);
    delete raw.preExplosion;
    delete raw.investmentOutlook;
    raw.ignition.orderbookBuyPct = null;

    const beforeSnapshot = JSON.stringify(raw);
    const validated = validateScanCandidate(raw, { nowMs: now });
    expect(JSON.stringify(raw)).toBe(beforeSnapshot);
    expect(validated.preExplosionConfidencePct).toBeNull();
    expect(validated.preExplosionScore).toBeNull();
    expect(validated.prePumpHorizons).toBeNull();
    expect(validated.indicators.orderbookBuyPct).toBeNull();
    expect(validated.consistencyChecks.some((c) => c.code === 'MISSING_CONFIDENCE_OR_SUBENGINE')).toBe(
      true
    );
  });

  it('detects stale & expired signals accurately from timestamps without fabricating countdowns', () => {
    const now = 1_750_000_000_000;
    const staleResult = makeResult('ADAUSDT', { updatedAt: now - 12 * 3600_000 }, now);
    staleResult.earlyDetection.confirmationStatus = 'pending';

    const validated = validateScanCandidate(staleResult, { nowMs: now });
    expect(validated.freshnessStatus).toBe('stale');
    expect(validated.lifecycleStage).toBe('expired_signal');
    expect(validated.tier).toBe('REJECT');
    expect(validated.confirmationTimestamp).toBeNull();
    expect(validated.consistencyChecks.some((c) => c.code === 'STALE_SIGNAL')).toBe(true);
    expect(validated.consistencyChecks.some((c) => c.code === 'EXPIRED_SIGNAL')).toBe(true);
  });

  it('flags invalid SL/TP ordering and R:R discrepancies without modifying source values, while respecting valid conditional pending entries', () => {
    const now = 1_750_000_000_000;
    const broken = makeResult('DOGEUSDT', { price: 0.2 }, now);
    broken.referenceLevels.entryPrice = 0.2;
    broken.referenceLevels.stopLoss = 0.22;
    broken.referenceLevels.tp1 = 0.19;
    broken.referenceLevels.riskRewardRatio = 3.2;

    const auditedBroken = validateScanCandidate(broken, { nowMs: now });
    expect(auditedBroken.sourceLevels.stopLoss).toBe(0.22);
    expect(auditedBroken.sourceLevels.riskRewardRatio).toBe(3.2);
    expect(auditedBroken.levelsAudit.levelsAuditPassed).toBe(false);
    expect(auditedBroken.hasCriticalDiscrepancy).toBe(true);
    expect(auditedBroken.tier).toBe('REJECT');
    expect(auditedBroken.consistencyChecks.some((c) => c.code === 'INVALID_SL_ORDER')).toBe(true);

    const pendingAbove = makeResult('XRPUSDT', { price: 1.0 }, now);
    pendingAbove.referenceLevels = {
      closedCandlePrice: 1.0,
      entryPrice: 1.05,
      watchZoneLow: 1.03,
      watchZoneHigh: 1.05,
      stopLoss: 1.0,
      invalidationLevel: 1.0,
      tp1: 1.15,
      tp2: 1.25,
      tp3: 1.35,
      riskRewardRatio: 2.0,
      upperRef1: 1.15,
      upperRef2: 1.25,
      lowerRef1: 1.0,
    };

    const auditedPending = validateScanCandidate(pendingAbove, { nowMs: now });
    expect(auditedPending.levelsAudit.levelsAuditPassed).toBe(true);
    expect(auditedPending.levelsAudit.entryRelationToPrice).toBe('conditional_breakout_above');
    expect(auditedPending.levelsAudit.computedRrTp1).toBe(2.0);
    expect(
      auditedPending.consistencyChecks.some((c) => c.code === 'PENDING_ENTRY_ABOVE_PRICE')
    ).toBe(true);
    expect(auditedPending.hasCriticalDiscrepancy).toBe(false);
  });

  it('catches MTF conflicts, unusual volume without CVD/taker support, suspicious 0%/100% OB imbalance, and leveraged tokens', () => {
    const now = 1_750_000_000_000;
    const tricky = makeResult('BTCUPUSDT', { price: 25, unusualVolume: true }, now);
    tricky.earlyDetection.mtfAligned = false;
    tricky.ignition.takerBuyPct = 42;
    tricky.ignition.orderbookBuyPct = 100;

    const v = validateScanCandidate(tricky, { nowMs: now });
    expect(v.spotEligibility).toBe('leveraged_token_excluded');
    expect(v.tier).toBe('REJECT');
    expect(v.consistencyChecks.some((c) => c.code === 'NON_SPOT_ELIGIBLE')).toBe(true);
    expect(v.consistencyChecks.some((c) => c.code === 'MTF_CONFLICT')).toBe(true);
    expect(
      v.consistencyChecks.some((c) => c.code === 'UNUSUAL_VOLUME_WEAK_CONFIRMATION')
    ).toBe(true);
    expect(
      v.consistencyChecks.some((c) => c.code === 'SUSPICIOUS_ORDERBOOK_IMBALANCE')
    ).toBe(true);
  });

  it('deduplicates repeated internal alerts and keeps bot tokens / chat IDs completely absent', () => {
    const deduped = deduplicateInternalAlerts([
      {
        id: '1',
        dedupKey: 'unusual_volume_detected:SOLUSDT',
        category: 'unusual_volume_detected',
        severity: 'info',
        symbol: 'SOLUSDT',
        strategyId: 'whaleOrderFlow',
        timestamp: 1000,
        titleAr: 'old',
        titleEn: 'old',
        messageAr: 'm1',
        messageEn: 'm1',
      },
      {
        id: '2',
        dedupKey: 'unusual_volume_detected:SOLUSDT',
        category: 'unusual_volume_detected',
        severity: 'info',
        symbol: 'SOLUSDT',
        strategyId: 'whaleOrderFlow',
        timestamp: 2000,
        titleAr: 'new',
        titleEn: 'new',
        messageAr: 'm2',
        messageEn: 'm2',
      },
    ]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].id).toBe('2');

    const alertLogs: AlertLogEntry[] = [
      {
        id: 'a1',
        timestamp: 1_750_000_000_000,
        symbol: 'ETHUSDT',
        strategy: 'earlyDetection',
        alertType: 'Near Breakout',
        score: 79,
        price: 3200,
        timeframe: '1h',
        statusAtAlert: 'Near Breakout',
        currentStatus: 'Near Breakout',
        telegramSent: true,
        telegramMessageId: 445,
        telegramMessageIdsByChat: { '99887766': 445 },
        deduplicated: false,
        rateLimited: false,
        reasonSummary: 'Strong setup',
      },
    ];

    const snap = buildCenterSnapshot({
      nowMs: 1_750_000_050_000,
      results: [makeResult('ETHUSDT', { price: 3200 }, 1_750_000_050_000)],
      alertLogs,
      signalHistory: [],
      trackedSignals: [],
      paperPositions: [],
      platformSignals: [],
      platformSignalEvents: [],
      platformOutcomes: [],
    });

    const serialized = JSON.stringify(snap);
    expect(serialized).not.toContain('99887766');
    expect(snap.deliveryAudit[0].deliveryOutcome).toBe('delivered');
    expect(snap.strategyCatalog.length).toBeGreaterThanOrEqual(10);
  });

  it('prevents survivorship bias and enforces Insufficient Evidence below minimum sample size', () => {
    const now = 1_750_000_000_000;
    const tracked: TrackedSignalRecord[] = [
      {
        id: 't1',
        symbol: 'BTCUSDT',
        baseAsset: 'BTC',
        strategy: 'earlyDetection',
        timeframe: '1h',
        source: 'scanner',
        score: 82,
        reliabilityScore: 80,
        alertType: 'Breakout',
        alertTypeAr: 'اختراق',
        entryPrice: 100,
        stopLoss: 96,
        tp1: 106,
        tp2: 110,
        tp3: 115,
        riskRewardRatio: 1.5,
        currentPrice: 107,
        highestPrice: 108,
        lowestPrice: 99,
        currentPnlPct: 6,
        maxGainPct: 8,
        status: 'tp1_hit',
        createdAt: now - 3600_000,
        updatedAt: now - 600_000,
        tp1HitAt: now - 600_000,
        closedAt: now - 600_000,
      },
      {
        id: 't2',
        symbol: 'ETHUSDT',
        baseAsset: 'ETH',
        strategy: 'earlyDetection',
        timeframe: '1h',
        source: 'scanner',
        score: 76,
        reliabilityScore: 74,
        alertType: 'Near Breakout',
        alertTypeAr: 'قرب اختراق',
        entryPrice: 100,
        stopLoss: 96,
        tp1: 106,
        tp2: 110,
        tp3: 115,
        riskRewardRatio: 1.5,
        currentPrice: 96,
        highestPrice: 101.2,
        lowestPrice: 95.5,
        currentPnlPct: -4,
        maxGainPct: 1.2,
        status: 'sl_hit',
        createdAt: now - 7200_000,
        updatedAt: now - 1200_000,
        slHitAt: now - 1200_000,
        closedAt: now - 1200_000,
      },
      {
        id: 't3',
        symbol: 'SOLUSDT',
        baseAsset: 'SOL',
        strategy: 'earlyDetection',
        timeframe: '1h',
        source: 'scanner',
        score: 75,
        reliabilityScore: 73,
        alertType: 'Early Watch',
        alertTypeAr: 'مراقبة مبكرة',
        entryPrice: 100,
        stopLoss: 96,
        tp1: 106,
        tp2: 110,
        tp3: 115,
        riskRewardRatio: 1.5,
        currentPrice: 101,
        highestPrice: 102,
        lowestPrice: 99,
        currentPnlPct: 1,
        maxGainPct: 2,
        status: 'active',
        createdAt: now - 1800_000,
        updatedAt: now - 300_000,
      },
    ];

    const perf = buildHistoricalPerformanceReport({
      trackedSignals: tracked,
      paperPositions: [],
      platformOutcomes: [],
      excludedDemoCount: 4,
      minSampleSize: 5,
      period: 'all',
      nowMs: now,
    });

    const trackedBlock = perf.bySource.find((b) => b.sourceName === 'tracked_signals')!;
    expect(trackedBlock.totalHistoricalSignals).toBe(3);
    expect(trackedBlock.closedOutcomesCount).toBe(2);
    expect(trackedBlock.openUnresolvedCount).toBe(1);
    expect(trackedBlock.winRatePct).toBe(50.0);
    expect(trackedBlock.sampleSufficient).toBe(false);
    expect(perf.excludedDemoCount).toBe(4);
  });
});

describe('Strategy Intelligence Center Router — RBAC & Strict 405 Read-Only Enforcement', () => {
  let tmpDir: string;
  let store: PlatformStore;
  let server: http.Server;
  let baseUrl: string;
  let adminCookie = '';
  let memberCookie = '';
  let demoCookie = '';

  async function req(
    method: string,
    urlPath: string,
    opts?: { cookie?: string; body?: unknown }
  ): Promise<{ status: number; cookie?: string; body: Record<string, unknown> }> {
    const headers: Record<string, string> = {};
    if (opts?.cookie) headers.Cookie = opts.cookie;
    if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    const cookieVal = setCookie ? setCookie.split(';')[0] : undefined;
    const body = (await res.json()) as Record<string, unknown>;
    return { status: res.status, cookie: cookieVal, body };
  }

  const previousAdminEnv = {
    username: process.env.ADMIN_USERNAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  };

  beforeAll(async () => {
    process.env.ADMIN_EMAIL = 'intel-admin@local.dev';
    process.env.ADMIN_PASSWORD = 'IntelOnlyAdminPass!2026';
    delete process.env.ADMIN_USERNAME;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'intel-center-test-'));
    store = new PlatformStore(path.join(tmpDir, 'platform-state.json'));
    await store.initialize();

    const app = express();
    const mw = createAuthMiddlewares(store);
    app.use(express.json());
    app.use('/api', mw.attachAuthContext);
    app.use('/api', verifyCsrfOrigin);
    app.use('/api/auth', createAuthRouter(store));
    app.use('/api/admin/strategy-intel-center', createStrategyIntelRouter(store));
    app.use('/api/admin', createAdminPlatformRouter(store));

    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => {
      server.once('listening', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const adminLogin = await req('POST', '/api/auth/login', {
      body: { identifier: 'intel-admin@local.dev', password: 'IntelOnlyAdminPass!2026' },
    });
    if (adminLogin.status !== 200 || !adminLogin.cookie) throw new Error('environment-seeded admin login failed');
    adminCookie = adminLogin.cookie;

    const createdMember = await req('POST', '/api/admin/users', {
      cookie: adminCookie,
      body: {
        displayName: 'Member One',
        username: 'member1',
        email: 'member1@local.dev',
        password: 'MemberPass123!Strong',
        role: 'member',
        status: 'active',
        groupId: 'grp-standard',
      },
    });
    if (createdMember.status !== 201) throw new Error('member create failed');

    const mLogin = await req('POST', '/api/auth/login', {
      body: { identifier: 'member1', password: 'MemberPass123!Strong' },
    });
    if (mLogin.status !== 200 || !mLogin.cookie) throw new Error('member login failed');
    memberCookie = mLogin.cookie;

    const dLogin = await req('POST', '/api/auth/demo-login', { body: {} });
    if (dLogin.status !== 200 || !dLogin.cookie) throw new Error('demo login failed');
    demoCookie = dLogin.cookie;
  });

  afterAll(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (previousAdminEnv.username === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousAdminEnv.username;
    if (previousAdminEnv.email === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEnv.email;
    if (previousAdminEnv.password === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousAdminEnv.password;
  });

  it('rejects unauthenticated (401), member (403), and demo (403) callers', async () => {
    const unauth = await req('GET', '/api/admin/strategy-intel-center/snapshot');
    expect(unauth.status).toBe(401);

    const member = await req('GET', '/api/admin/strategy-intel-center/snapshot', {
      cookie: memberCookie,
    });
    expect(member.status).toBe(403);

    const demo = await req('GET', '/api/admin/strategy-intel-center/snapshot', {
      cookie: demoCookie,
    });
    expect(demo.status).toBe(403);
  });

  it('rejects POST/PUT/PATCH/DELETE with 405 Method Not Allowed even for admin', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await req(method, '/api/admin/strategy-intel-center/snapshot', {
        cookie: adminCookie,
      });
      expect(res.status).toBe(405);
      expect(res.body.ok).toBe(false);
    }
  });

  it('serves read-only snapshot to admin and validates symbol input on deep inspection', async () => {
    const okRes = await req('GET', '/api/admin/strategy-intel-center/snapshot?period=7d', {
      cookie: adminCookie,
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.ok).toBe(true);
    const snap = okRes.body.snapshot as { readOnlyEnforced: boolean; strategyCatalog: unknown[] };
    expect(snap.readOnlyEnforced).toBe(true);
    expect(Array.isArray(snap.strategyCatalog)).toBe(true);

    const badSym = await req('GET', '/api/admin/strategy-intel-center/symbol/BAD$$', {
      cookie: adminCookie,
    });
    expect(badSym.status).toBe(400);
  });
});
