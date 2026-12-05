import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthMiddlewares, verifyCsrfOrigin } from '../server/authMiddleware.ts';
import { createAuthRouter } from '../server/authRoutes.ts';
import { createAdminPlatformRouter, createMemberRouter } from '../server/platformRoutes.ts';
import { PlatformStore } from '../server/platformStore.ts';
import { calcIndicators } from '../src/engine/indicators.ts';
import { computeUnifiedScore } from '../src/engine/scoring.ts';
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
import type { Candle, UnifiedScanResult } from '../src/engine/types.ts';

function buildTestPlatformApp(store: PlatformStore) {
  const app = express();
  const mw = createAuthMiddlewares(store);
  app.use(express.json({ limit: '512kb' }));
  app.use('/api', mw.attachAuthContext);
  app.use('/api', verifyCsrfOrigin);
  app.use('/api/auth', createAuthRouter(store));
  app.use('/api/member', createMemberRouter(store));
  app.use('/api/admin', createAdminPlatformRouter(store));
  app.get('/api/protected-scanner-sample', mw.requireAuth, mw.requireActiveAccount, mw.requireAdmin, mw.requireNonDemo, (_req, res) => {
    res.json({ ok: true, secretScanner: true });
  });
  app.get('/api/scanner-reader-sample', mw.requireAuth, mw.requireActiveAccount, mw.requireNonDemo, (req, res) => {
    const authUser = (req as express.Request & { authUser?: { role?: string } }).authUser;
    res.json({ ok: true, role: authUser?.role });
  });
  app.get('/api/stream', mw.requireAuth, mw.requireActiveAccount, mw.requireNonDemo, (_req, res) => {
    res.json({ ok: true, stream: true });
  });
  return app;
}

function makeFakeUnifiedResult(symbol: string, price = 150, score = 84): UnifiedScanResult {
  const candles: Candle[] = Array.from({ length: 65 }, (_, idx) => {
    const step = idx * 0.002;
    const c = price * (0.94 + step);
    return {
      openTime: Date.now() - (65 - idx) * 3600_000,
      o: c * 0.996,
      h: c * 1.006,
      l: c * 0.992,
      c,
      v: idx > 58 ? 220_000 : 100_000,
      closeTime: Date.now() - (64 - idx) * 3600_000,
      quoteVol: 5_000_000,
      tradesCount: idx > 58 ? 2400 : 1100,
      takerBuyVol: idx > 58 ? 140_000 : 58_000,
    };
  });
  const ind = calcIndicators(candles);
  const quoteVolume = 45_000_000;
  const scalpingExplosion = evaluateScalpingExplosion(candles, ind, '5m');
  const earlyDetection = evaluateEarlyDetection(candles, '1h', ind, '4h', ind);
  const explosion = evaluateExplosion(ind, {
    timeframe: '1h',
    rsiThreshold: 55,
    bbPeriod: 20,
    bbStdDev: 2,
    stochPeriod: 14,
    relVolThreshold: 1.5,
  });
  const preBreakout = evaluatePreBreakout(candles, ind, '1h');
  const momentum = evaluateMomentum(candles, ind, '1h');
  const scalping = evaluateScalping(ind, '5m');
  const breakout = evaluateBreakout(candles, ind, '1h');
  const mtf = evaluateMultiTimeframe('1h', '4h', ind, ind);
  const unified = computeUnifiedScore({
    quoteVolume24h: quoteVolume,
    primaryIndicators: ind,
    scalpingExplosion,
    earlyDetection,
    explosion,
    preBreakout,
    momentum,
    scalping,
    breakout,
    mtf,
  });
  const ignition = evaluateIgnitionConfluence({
    scalpCandles: candles,
    scalpInd: ind,
    primaryInd: ind,
    scalpingExplosion,
    scalping,
    preBreakout,
    earlyDetection,
    explosion,
    momentum,
    breakout,
    mtf,
    livePrice: price,
    entryPrice: unified.referenceLevels.entryPrice,
    referenceLevels: unified.referenceLevels,
  });

  return {
    symbol,
    baseAsset: symbol.replace(/USDT$/, ''),
    rank: 1,
    price,
    priceChangePercent: 3.4,
    quoteVolume,
    volume24h: 300_000,
    binanceUrl: `https://www.binance.com/en/trade/${symbol.replace(/USDT$/, '')}_USDT?type=spot`,
    updatedAt: Date.now(),
    sparkline: candles.slice(-20).map((c) => c.c),
    primaryIndicators: ind,
    scalpingExplosion,
    ignition: {
      ...ignition,
      stage: 'ignition_entry',
    },
    earlyDetection: {
      ...earlyDetection,
      classification: 'Near Breakout',
    },
    explosion,
    preBreakout,
    momentum,
    scalping,
    breakout,
    mtf,
    totalScore: score,
    grade: unified.grade,
    gradeAr: unified.gradeAr,
    gradeEn: unified.gradeEn,
    riskLevel: 'low',
    riskLevelAr: unified.riskLevelAr,
    riskLevelEn: unified.riskLevelEn,
    reliabilityScore: 82,
    scoreBreakdown: unified.scoreBreakdown,
    penalties: unified.penalties,
    appearanceReasonsAr: unified.appearanceReasonsAr,
    appearanceReasonsEn: unified.appearanceReasonsEn,
    negativeFactorsAr: unified.negativeFactorsAr,
    negativeFactorsEn: unified.negativeFactorsEn,
    referenceLevels: unified.referenceLevels,
    unusualVolume: true,
  };
}

describe('Unified CryptoScanner Platform Auth, RBAC, Isolation & Governance', () => {
  let tmpDir: string;
  let store: PlatformStore;
  let server: http.Server;
  let baseUrl: string;
  let adminCookie = '';
  let memberCookie = '';
  let demoCookie = '';

  const previousAdminEnv = {
    username: process.env.ADMIN_USERNAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  };

  beforeAll(async () => {
    process.env.ADMIN_EMAIL = 'test-admin@local.dev';
    process.env.ADMIN_PASSWORD = 'TestOnlyAdminPass!2026';
    delete process.env.ADMIN_USERNAME;

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-platform-test-'));
    store = new PlatformStore(path.join(tmpDir, 'platform-state.json'));
    await store.initialize();

    const app = buildTestPlatformApp(store);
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
      body: { identifier: 'test-admin@local.dev', password: 'TestOnlyAdminPass!2026' },
    });
    if (login.status !== 200 || !login.cookie) throw new Error('environment-seeded admin login failed');
    adminCookie = login.cookie;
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

  async function reqJson(
    urlPath: string,
    opts?: { method?: string; cookie?: string; body?: unknown; headers?: Record<string, string> }
  ) {
    const headers: Record<string, string> = { ...(opts?.headers || {}) };
    if (opts?.cookie) headers.Cookie = opts.cookie;
    if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: opts?.method || 'GET',
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    const setCookie = res.headers.get('set-cookie');
    const cookieVal = setCookie ? setCookie.split(';')[0] : undefined;
    return {
      status: res.status,
      cookie: cookieVal,
      data: text ? JSON.parse(text) : null,
    };
  }

  it('keeps public administrator bootstrap disabled and authenticates the environment-seeded admin', async () => {
    const session = await reqJson('/api/auth/session');
    expect(session.status).toBe(200);
    expect(session.data.needsAdminSetup).toBe(false);
    expect(session.data.authenticated).toBe(false);

    const bootstrap = await reqJson('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        displayName: 'Unauthorized Setup',
        username: 'attacker',
        email: 'attacker@local.dev',
        password: 'NotAllowedPass!2026',
      },
    });
    expect(bootstrap.status).toBe(404);

    const authenticated = await reqJson('/api/auth/session', { cookie: adminCookie });
    expect(authenticated.status).toBe(200);
    expect(authenticated.data.authenticated).toBe(true);
    expect(authenticated.data.user.role).toBe('admin');
  });

  it('blocks unauthenticated callers on Admin and Member APIs with 401 and blocks cross-origin CSRF POSTs with 403', async () => {
    const unauthAdmin = await reqJson('/api/admin/users');
    expect(unauthAdmin.status).toBe(401);

    const unauthMember = await reqJson('/api/member/signals');
    expect(unauthMember.status).toBe(401);

    const unauthLegacy = await reqJson('/api/protected-scanner-sample');
    expect(unauthLegacy.status).toBe(401);

    const csrfBlocked = await reqJson('/api/admin/users', {
      method: 'POST',
      cookie: adminCookie,
      headers: { Origin: 'https://evil-attacker.example' },
      body: { username: 'bad' },
    });
    expect(csrfBlocked.status).toBe(403);
  });

  it('supports Admin creating Member accounts, group filtering, suspension, expiry & instant session revocation', async () => {
    const created = await reqJson('/api/admin/users', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        displayName: 'Standard Trader',
        username: 'trader1',
        email: 'trader1@local.dev',
        password: 'MemberPass!2026',
        role: 'member',
        status: 'active',
        groupId: 'grp-standard',
      },
    });
    expect(created.status).toBe(201);
    const memberId = created.data.user.id;
    expect(created.data.user.passwordHash).toBeUndefined();

    // Member logs in
    const mLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'trader1', password: 'MemberPass!2026' },
    });
    expect(mLogin.status).toBe(200);
    memberCookie = mLogin.cookie!;

    // Member CANNOT call any admin route
    const forbidAdmin = await reqJson('/api/admin/users', { cookie: memberCookie });
    expect(forbidAdmin.status).toBe(403);

    const forbidLegacy = await reqJson('/api/protected-scanner-sample', { cookie: memberCookie });
    expect(forbidLegacy.status).toBe(403);

    // Admin suspends user -> existing session immediately invalidates
    const susp = await reqJson(`/api/admin/users/${memberId}/suspend`, {
      method: 'POST',
      cookie: adminCookie,
      body: {},
    });
    expect(susp.status).toBe(200);

    const afterSusp = await reqJson('/api/member/signals', { cookie: memberCookie });
    expect(afterSusp.status).toBe(401);

    // Re-activate and login again for remaining tests
    await reqJson(`/api/admin/users/${memberId}/activate`, {
      method: 'POST',
      cookie: adminCookie,
      body: {},
    });
    const mLogin2 = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'trader1', password: 'MemberPass!2026' },
    });
    memberCookie = mLogin2.cookie!;
  });

  it('enforces Signal Lifecycle, Market visibility, and zero Demo contamination in real Member DTOs & Strategy Intelligence', async () => {
    const scanCoinA = makeFakeUnifiedResult('SOLUSDT', 180, 88);
    const scanCoinB = makeFakeUnifiedResult('AVAXUSDT', 42, 79);
    store.syncMarketsFromScanner([scanCoinA, scanCoinB]);

    // Member visibility now requires confirmed Telegram delivery.
    // Seed two delivered alerts so this test exercises real member group/market rules.
    const deliveredAt = Date.now();
    for (const [symbol, score, price] of [
      ['SOLUSDT', 88, 180],
      ['AVAXUSDT', 79, 42],
    ] as const) {
      store.recordTelegramDeliveredSignal(
        {
          symbol,
          strategy: 'earlyDetection',
          alertType: 'PRE-BREAKOUT',
          alertTypeAr: 'فرصة قبل الانفجار',
          score,
          price,
          timeframe: '1h',
          status: 'published',
          statusAr: 'منشورة',
          indicatorsSummary: 'RSI and volume confirmation',
          reason: 'Confirmed scanner setup',
          reasonAr: 'إشارة ماسح مؤكدة',
          riskFactors: 'Market volatility',
          riskFactorsAr: 'تقلبات السوق',
          binanceUrl: `https://www.binance.com/en/trade/${symbol}`,
          entryPrice: price,
          stopLoss: price * 0.98,
          tp1: price * 1.02,
          tp2: price * 1.04,
          tp3: price * 1.06,
          reliabilityScore: score,
        },
        { deliveredAt, deliveredCount: 1 }
      );
    }

    // Also inspect admin signals
    const adminSigs = await reqJson('/api/admin/signals', { cookie: adminCookie });
    expect(adminSigs.status).toBe(200);
    expect(adminSigs.data.signals.length).toBeGreaterThanOrEqual(2);

    const avaxSig = adminSigs.data.signals.find((s: any) => s.symbol === 'AVAXUSDT');
    expect(avaxSig).toBeTruthy();

    // Limit AVAXUSDT signal exclusively to grp-premium so grp-standard member cannot see it
    const restricted = await reqJson(`/api/admin/signals/${avaxSig.id}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: {
        status: 'published',
        visibleGroupIds: ['grp-premium'],
        adminNote: 'CONFIDENTIAL_INTERNAL_NOTE_123',
      },
    });
    expect(restricted.status).toBe(200);

    // Standard member checks /api/member/signals:
    // 1. Sees SOLUSDT (auto-published), does NOT see AVAXUSDT (premium only)
    // 2. NEVER sees Demo signals or adminNote
    const memberSigs = await reqJson('/api/member/signals?includePast=true', {
      cookie: memberCookie,
    });
    expect(memberSigs.status).toBe(200);
    expect(memberSigs.data.isDemo).toBe(false);
    const symbols = memberSigs.data.signals.map((s: any) => s.symbol);
    expect(symbols).toContain('SOLUSDT');
    expect(symbols).not.toContain('AVAXUSDT');
    expect(memberSigs.data.signals.some((s: any) => s.isDemo === true)).toBe(false);
    expect(JSON.stringify(memberSigs.data)).not.toContain('CONFIDENTIAL_INTERNAL_NOTE_123');

    // Demo login sees ONLY isolated Demo records and NEVER leaks SOLUSDT real signal
    const dLogin = await reqJson('/api/auth/demo-login', { method: 'POST', body: {} });
    expect(dLogin.status).toBe(200);
    demoCookie = dLogin.cookie!;
    const demoSigs = await reqJson('/api/member/signals?includePast=true', { cookie: demoCookie });
    expect(demoSigs.status).toBe(200);
    expect(demoSigs.data.isDemo).toBe(true);
    expect(demoSigs.data.signals.every((s: any) => s.isDemo === true)).toBe(true);

    // Strategy Intelligence strictly excludes Demo signals and blocks declaring winner under minSampleSize
    const intel = await reqJson('/api/admin/strategy-intelligence/summary', {
      cookie: adminCookie,
    });
    expect(intel.status).toBe(200);
    expect(intel.data.summary.excludedDemoSignalsCount).toBeGreaterThan(0);
    expect(intel.data.summary.bestStrategyCandidate).toBeNull();
    expect(intel.data.summary.insufficientSampleWarning).toBe(true);
  });

  it('isolates Member Page Editor Draft from Published config until Publish and supports Version Restore', async () => {
    const initial = await reqJson('/api/admin/member-page/config', { cookie: adminCookie });
    expect(initial.status).toBe(200);
    const draftCfg = structuredClone(initial.data.record.draftConfig);
    draftCfg.general.platformNameEn = 'DRAFT ONLY NAME';
    draftCfg.elements.showMacd = false;

    const saved = await reqJson('/api/admin/member-page/draft', {
      method: 'PUT',
      cookie: adminCookie,
      body: { config: draftCfg },
    });
    expect(saved.status).toBe(200);

    // Member still sees previous published title until Publish is clicked!
    const mCfgBefore = await reqJson('/api/member/config', { cookie: memberCookie });
    expect(mCfgBefore.data.config.general.platformNameEn).not.toBe('DRAFT ONLY NAME');
    expect(mCfgBefore.data.config.elements.showMacd).toBe(true);

    const published = await reqJson('/api/admin/member-page/publish', {
      method: 'POST',
      cookie: adminCookie,
      body: { note: 'v2 test release' },
    });
    expect(published.status).toBe(200);
    expect(published.data.record.versions.length).toBeGreaterThanOrEqual(2);

    const mCfgAfter = await reqJson('/api/member/config', { cookie: memberCookie });
    expect(mCfgAfter.data.config.general.platformNameEn).toBe('DRAFT ONLY NAME');
    expect(mCfgAfter.data.config.elements.showMacd).toBe(false);

    // Restore original version
    const originalVersionId = published.data.record.versions[published.data.record.versions.length - 1].versionId;
    const restored = await reqJson('/api/admin/member-page/restore', {
      method: 'POST',
      cookie: adminCookie,
      body: { versionId: originalVersionId },
    });
    expect(restored.status).toBe(200);

    const mCfgRestored = await reqJson('/api/member/config', { cookie: memberCookie });
    expect(mCfgRestored.data.config.general.platformNameEn).not.toBe('DRAFT ONLY NAME');
  });

  it('scrubs sensitive fields from Audit Logs and backup export never leaks password hashes', async () => {
    const audit = await reqJson('/api/admin/audit', { cookie: adminCookie });
    expect(audit.status).toBe(200);
    const rawAuditStr = JSON.stringify(audit.data.logs);
    expect(rawAuditStr).not.toContain('StrongAdminPassword!123');
    expect(rawAuditStr).not.toContain('MemberPass!2026');
    expect(rawAuditStr).not.toContain('scrypt:');

    const backupRes = await fetch(`${baseUrl}/api/admin/data/export`, {
      headers: { Cookie: adminCookie },
    });
    expect(backupRes.status).toBe(200);
    const backupText = await backupRes.text();
    expect(backupText).not.toContain('passwordHash');
    expect(backupText).not.toContain('scrypt:');
  });

  it('seeds admin once, preserves the existing password across restarts, and supports Bearer token sessions', async () => {
    const prevUser = process.env.ADMIN_USERNAME;
    const prevEmail = process.env.ADMIN_EMAIL;
    const prevPass = process.env.ADMIN_PASSWORD;
    const tmpEnvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-env-admin-'));
    try {
      delete process.env.ADMIN_USERNAME;
      process.env.ADMIN_EMAIL = 'owner@domain.com';
      process.env.ADMIN_PASSWORD = 'FirstDeployPassword!9';

      const envStore = new PlatformStore(path.join(tmpEnvDir, 'state.json'));
      await envStore.initialize();
      const app2 = buildTestPlatformApp(envStore);
      const srv2 = await new Promise<http.Server>((resolve) => {
        const s = app2.listen(0, '127.0.0.1', () => resolve(s));
      });
      const addr = srv2.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      const url2 = `http://127.0.0.1:${port}`;

      // 1) Email-only ADMIN_EMAIL + ADMIN_PASSWORD logs in and returns Bearer sessionToken
      const login1 = await fetch(`${url2}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'owner@domain.com', password: 'FirstDeployPassword!9' }),
      });
      expect(login1.status).toBe(200);
      const body1 = await login1.json();
      expect(body1.sessionToken).toBeTruthy();

      // 2) Bearer token authenticates without cookies
      const usersRes = await fetch(`${url2}/api/admin/users`, {
        headers: { Authorization: `Bearer ${body1.sessionToken}` },
      });
      expect(usersRes.status).toBe(200);

      // 3) Restarting with identical env credentials preserves active session
      const envStoreSame = new PlatformStore(path.join(tmpEnvDir, 'state.json'));
      await envStoreSame.initialize();
      expect(envStoreSame.getActiveSessionAndUser(body1.sessionToken)).not.toBeNull();

      // 4) Email may synchronize, but a deployment must not silently replace the stored password.
      process.env.ADMIN_EMAIL = 'newowner@domain.com';
      process.env.ADMIN_PASSWORD = 'UpdatedPassword!2026';
      const envStoreReloaded = new PlatformStore(path.join(tmpEnvDir, 'state.json'));
      await envStoreReloaded.initialize();
      expect(envStoreReloaded.authenticateUser('newowner@domain.com', 'FirstDeployPassword!9').ok).toBe(true);
      expect(envStoreReloaded.authenticateUser('newowner@domain.com', 'UpdatedPassword!2026').ok).toBe(false);
      // Password did not change, so the existing session remains valid.
      expect(envStoreReloaded.getActiveSessionAndUser(body1.sessionToken)).not.toBeNull();

      await new Promise<void>((resolve) => srv2.close(() => resolve()));
    } finally {
      if (prevUser === undefined) delete process.env.ADMIN_USERNAME;
      else process.env.ADMIN_USERNAME = prevUser;
      if (prevEmail === undefined) delete process.env.ADMIN_EMAIL;
      else process.env.ADMIN_EMAIL = prevEmail;
      if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = prevPass;
      fs.rmSync(tmpEnvDir, { recursive: true, force: true });
    }
  });

  it('grants active members read-only scanner access while isolating demo users and scoping ?token= exclusively to GET /api/stream', async () => {
    // Active member can read non-demo scanner endpoints, demo user is blocked (403)
    const memberRead = await reqJson('/api/scanner-reader-sample', { cookie: memberCookie });
    expect(memberRead.status).toBe(200);
    expect(memberRead.data.role).toBe('member');

    const demoRead = await reqJson('/api/scanner-reader-sample', { cookie: demoCookie });
    expect(demoRead.status).toBe(403);

    // Log in member to obtain a Bearer/session token
    const mLogin = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'trader1', password: 'MemberPass!2026' },
    });
    expect(mLogin.status).toBe(200);
    const token = mLogin.data.sessionToken as string;
    expect(token).toBeTruthy();

    // ?token= works for GET /api/stream (EventSource)
    const streamOk = await reqJson(`/api/stream?token=${encodeURIComponent(token)}`);
    expect(streamOk.status).toBe(200);
    expect(streamOk.data.stream).toBe(true);

    // ?token= is ignored on non-stream API endpoints (401 without Cookie/Bearer header)
    const queryBlocked = await reqJson(`/api/scanner-reader-sample?token=${encodeURIComponent(token)}`);
    expect(queryBlocked.status).toBe(401);
  });
});
