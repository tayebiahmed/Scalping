import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuthMiddlewares, verifyCsrfOrigin } from '../server/authMiddleware.ts';
import { createAuthRouter } from '../server/authRoutes.ts';
import { PlatformStore } from '../server/platformStore.ts';

describe('Admin Login Sync & Password Recovery Flow', () => {
  let tmpDir: string;
  let store: PlatformStore;
  let server: http.Server;
  let baseUrl: string;

  const prevEnv = {
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    ADMIN_USERNAME: process.env.ADMIN_USERNAME,
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    ADMIN_SYNC_PASSWORD: process.env.ADMIN_SYNC_PASSWORD,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    AUTH_EMAIL_FROM: process.env.AUTH_EMAIL_FROM,
    APP_BASE_URL: process.env.APP_BASE_URL,
    APP_URL: process.env.APP_URL,
    PUBLIC_URL: process.env.PUBLIC_URL,
  };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-recovery-'));
    process.env.ADMIN_EMAIL = 'admin@scalping.enzonic.dev';
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'InitialStrongPassword1!';
    delete process.env.ADMIN_SYNC_PASSWORD;
    delete process.env.APP_BASE_URL;
    delete process.env.APP_URL;
    delete process.env.PUBLIC_URL;

    store = new PlatformStore(path.join(tmpDir, 'platform.json'));
    await store.initialize();

    const app = express();
    const mw = createAuthMiddlewares(store);
    app.use(express.json());
    app.use('/api', mw.attachAuthContext);
    app.use('/api', verifyCsrfOrigin);
    app.use('/api/auth', createAuthRouter(store));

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
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('derives public base URL from proxy headers when APP_BASE_URL is unset and completes 8-char password reset', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.AUTH_EMAIL_FROM = 'ScalpingDZ <no-reply@scalping.enzonic.dev>';
    delete process.env.APP_BASE_URL;
    delete process.env.APP_URL;
    delete process.env.PUBLIC_URL;

    let capturedResetLink = '';
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.resend.com/emails') {
        const parsed = JSON.parse(String(init?.body || '{}')) as { html?: string };
        const m = String(parsed.html || '').match(/https:\/\/scalping\.enzonic\.dev\/reset-password\?token=([A-Za-z0-9_-]+)/);
        if (m) capturedResetLink = m[0];
        return new Response(JSON.stringify({ id: 'email-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    });

    try {
      const forgotRes = await originalFetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'scalping.enzonic.dev',
        },
        body: JSON.stringify({ email: 'admin@scalping.enzonic.dev' }),
      });
      expect(forgotRes.status).toBe(200);
      expect(capturedResetLink).toContain('https://scalping.enzonic.dev/reset-password?token=');
    } finally {
      fetchSpy.mockRestore();
    }

    const token = new URL(capturedResetLink).searchParams.get('token')!;
    expect(token.length).toBeGreaterThanOrEqual(32);

    // Must accept 8-char password matching LoginView validation
    const resetRes = await originalFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: 'NewPass8' }),
    });
    expect(resetRes.status).toBe(200);

    // Token cannot be reused
    const reuseRes = await originalFetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: 'Another8' }),
    });
    expect(reuseRes.status).toBe(400);

    // New password authenticates cleanly
    const loginRes = await originalFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'admin@scalping.enzonic.dev',
        password: 'NewPass8',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as { ok: boolean; sessionToken?: string };
    expect(loginBody.ok).toBe(true);
    expect(loginBody.sessionToken).toBeTruthy();
  });

  it('syncs ADMIN_PASSWORD for unlogged-in admin on startup while preserving logged-in passwords', async () => {
    const subDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-sync-'));
    try {
      const dbPath = path.join(subDir, 'state.json');
      process.env.ADMIN_EMAIL = 'owner@test.dev';
      process.env.ADMIN_USERNAME = 'admin';
      process.env.ADMIN_PASSWORD = 'OldBrokenPassword1!';
      const s1 = new PlatformStore(dbPath);
      await s1.initialize();

      // Admin has never logged in (lastLoginAt === null); updating ADMIN_PASSWORD unlocks it
      process.env.ADMIN_PASSWORD = 'NewDeployPassword1!';
      const s2 = new PlatformStore(dbPath);
      await s2.initialize();
      const loginOk = s2.authenticateUser('owner@test.dev', 'NewDeployPassword1!');
      expect(loginOk.ok).toBe(true);

      // Once logged in (lastLoginAt !== null), changing ADMIN_PASSWORD without ADMIN_SYNC_PASSWORD preserves active password
      process.env.ADMIN_PASSWORD = 'DifferentPassword2!';
      const s3 = new PlatformStore(dbPath);
      await s3.initialize();
      expect(s3.authenticateUser('owner@test.dev', 'NewDeployPassword1!').ok).toBe(true);
      expect(s3.authenticateUser('owner@test.dev', 'DifferentPassword2!').ok).toBe(false);

      // Setting ADMIN_SYNC_PASSWORD=true explicitly syncs ADMIN_PASSWORD for an existing logged-in admin
      process.env.ADMIN_SYNC_PASSWORD = 'true';
      const s4 = new PlatformStore(dbPath);
      await s4.initialize();
      expect(s4.authenticateUser('owner@test.dev', 'DifferentPassword2!').ok).toBe(true);
      expect(s4.authenticateUser('owner@test.dev', 'NewDeployPassword1!').ok).toBe(false);
    } finally {
      delete process.env.ADMIN_SYNC_PASSWORD;
      fs.rmSync(subDir, { recursive: true, force: true });
    }
  });

  it('automatically falls back to onboarding@resend.dev when AUTH_EMAIL_FROM is a gmail.com address or rejected with 403', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.ADMIN_EMAIL = 'admin@scalping.enzonic.dev';

    const sentFroms: string[] = [];
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.resend.com/emails') {
        const parsed = JSON.parse(String(init?.body || '{}')) as { from?: string };
        sentFroms.push(String(parsed.from || ''));
        if (parsed.from?.includes('unverified.example')) {
          return new Response(JSON.stringify({ message: 'domain not verified' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ id: 'email-fallback' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    });

    try {
      // Case 1: gmail.com configured in AUTH_EMAIL_FROM -> skips gmail.com and sends via onboarding@resend.dev directly
      process.env.AUTH_EMAIL_FROM = 'owner@gmail.com';
      const res1 = await originalFetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'scalping.enzonic.dev',
        },
        body: JSON.stringify({ email: 'admin@scalping.enzonic.dev' }),
      });
      expect(res1.status).toBe(200);
      expect(sentFroms).toEqual(['ScalpingDZ <onboarding@resend.dev>']);

      // Case 2: unverified custom domain gets 403 -> retries via onboarding@resend.dev
      sentFroms.length = 0;
      process.env.AUTH_EMAIL_FROM = 'ScalpingDZ <no-reply@unverified.example>';
      const res2 = await originalFetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'scalping.enzonic.dev',
        },
        body: JSON.stringify({ email: 'admin@scalping.enzonic.dev' }),
      });
      expect(res2.status).toBe(200);
      expect(sentFroms).toEqual([
        'ScalpingDZ <no-reply@unverified.example>',
        'ScalpingDZ <onboarding@resend.dev>',
      ]);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('delivers password recovery link via Telegram admin chat when Resend fails and returns 503 if all channels fail', async () => {
    const prevBot = process.env.TELEGRAM_BOT_TOKEN;
    const prevChat = process.env.TELEGRAM_DEFAULT_CHAT_ID;
    const prevAllowed = process.env.TELEGRAM_ALLOWED_CHAT_IDS;
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.AUTH_EMAIL_FROM = 'owner@gmail.com';
    process.env.ADMIN_EMAIL = 'admin@scalping.enzonic.dev';
    process.env.TELEGRAM_BOT_TOKEN = '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890';
    process.env.TELEGRAM_DEFAULT_CHAT_ID = '987654321';
    delete process.env.TELEGRAM_ALLOWED_CHAT_IDS;

    let tgDeliveredLink = '';
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === 'https://api.resend.com/emails') {
        return new Response(JSON.stringify({ message: 'You can only send testing emails to your own email address' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('https://api.telegram.org/bot')) {
        const parsed = JSON.parse(String(init?.body || '{}')) as { chat_id?: string; text?: string };
        expect(parsed.chat_id).toBe('987654321');
        const m = String(parsed.text || '').match(/https:\/\/scalping\.enzonic\.dev\/reset-password\?token=([A-Za-z0-9_-]+)/);
        if (m) tgDeliveredLink = m[0];
        return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    });

    try {
      const resTg = await originalFetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '10.10.10.1',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'scalping.enzonic.dev',
        },
        body: JSON.stringify({ email: 'admin@scalping.enzonic.dev' }),
      });
      expect(resTg.status).toBe(200);
      expect(tgDeliveredLink).toContain('https://scalping.enzonic.dev/reset-password?token=');

      // Verify Telegram-delivered token actually resets password
      const token = new URL(tgDeliveredLink).searchParams.get('token')!;
      const resetRes = await originalFetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '10.10.10.1',
        },
        body: JSON.stringify({ token, password: 'TgResetPass8!' }),
      });
      expect(resetRes.status).toBe(200);

      // When both Resend and Telegram fail/are absent, real admin reset returns 503 instead of silent 200
      delete process.env.TELEGRAM_BOT_TOKEN;
      delete process.env.TELEGRAM_DEFAULT_CHAT_ID;
      const resFail = await originalFetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '10.10.10.2',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'scalping.enzonic.dev',
        },
        body: JSON.stringify({ email: 'admin@scalping.enzonic.dev' }),
      });
      expect(resFail.status).toBe(503);
    } finally {
      fetchSpy.mockRestore();
      if (prevBot === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = prevBot;
      if (prevChat === undefined) delete process.env.TELEGRAM_DEFAULT_CHAT_ID;
      else process.env.TELEGRAM_DEFAULT_CHAT_ID = prevChat;
      if (prevAllowed === undefined) delete process.env.TELEGRAM_ALLOWED_CHAT_IDS;
      else process.env.TELEGRAM_ALLOWED_CHAT_IDS = prevAllowed;
    }
  });
});

