import express, { type Request } from 'express';
import {
  clearSessionCookie,
  createAuthMiddlewares,
  isHttpsRequest,
  setSessionCookie,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import { PlatformStore, platformStore } from './platformStore.ts';
import {
  isChatIdAuthorized,
  isValidChatId,
  isValidTelegramBotToken,
} from './telegramService.ts';

function stripQuotes(val?: string | null): string {
  if (!val) return '';
  let s = val.trim();
  while (
    s.length >= 2 &&
    ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function resolvePublicBaseUrl(req: Request): string | null {
  const candidates = [
    process.env.APP_BASE_URL,
    process.env.APP_URL,
    process.env.PUBLIC_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.RAILWAY_PUBLIC_DOMAIN,
  ];

  for (const raw of candidates) {
    const cleaned = stripQuotes(raw);
    if (!cleaned) continue;
    const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    try {
      const parsed = new URL(withScheme);
      if (parsed.hostname) return parsed.origin;
    } catch {
      // Try next candidate
    }
  }

  // Fallback safely to validated proxy/host headers when APP_BASE_URL isn't explicitly set
  const rawHostHeader = String(
    req.headers['x-forwarded-host'] || req.headers.host || ''
  )
    .split(',')[0]
    .trim();

  if (
    rawHostHeader &&
    rawHostHeader.length <= 253 &&
    /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHostHeader)
  ) {
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    try {
      return new URL(`${proto}://${rawHostHeader}`).origin;
    } catch {
      return null;
    }
  }

  return null;
}

const RESEND_SANDBOX_FROM = 'ScalpingDZ <onboarding@resend.dev>';

const UNVERIFIED_CONSUMER_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'yandex.com',
  'mail.ru',
]);

function extractEmailDomain(fromHeader: string): string {
  const match = fromHeader.match(/<([^>]+)>/);
  const address = (match ? match[1] : fromHeader).trim().toLowerCase();
  const atIdx = address.lastIndexOf('@');
  return atIdx >= 0 ? address.slice(atIdx + 1).trim() : '';
}

async function sendRecoveryEmailWithResend(params: {
  apiKey: string;
  configuredFrom: string;
  to: string;
  html: string;
}): Promise<{ ok: boolean; fromUsed: string; status?: number; detail?: string }> {
  const domain = extractEmailDomain(params.configuredFrom);
  const isConsumerDomain = !domain || UNVERIFIED_CONSUMER_EMAIL_DOMAINS.has(domain);

  const candidates = isConsumerDomain
    ? [RESEND_SANDBOX_FROM]
    : params.configuredFrom === RESEND_SANDBOX_FROM
      ? [RESEND_SANDBOX_FROM]
      : [params.configuredFrom, RESEND_SANDBOX_FROM];

  if (params.configuredFrom && isConsumerDomain) {
    console.warn(
      `[auth] AUTH_EMAIL_FROM uses consumer webmail domain "${domain}" which Resend cannot verify; using "${RESEND_SANDBOX_FROM}" for delivery.`
    );
  }

  let lastStatus = 0;
  let lastDetail = '';

  for (let i = 0; i < candidates.length; i++) {
    const fromSender = candidates[i];
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromSender,
        to: params.to,
        subject: 'ScalpingDZ — Password recovery',
        html: params.html,
      }),
    });

    if (response.ok) {
      return { ok: true, fromUsed: fromSender, status: response.status };
    }

    lastStatus = response.status;
    lastDetail = await response.text().catch(() => '');
    const canRetryFallback =
      i + 1 < candidates.length && (response.status === 403 || response.status === 422);
    if (canRetryFallback) {
      console.warn(
        `[auth] Resend rejected sender "${fromSender}" (HTTP ${response.status}); retrying with "${candidates[i + 1]}".`
      );
      continue;
    }
    return { ok: false, fromUsed: fromSender, status: lastStatus, detail: lastDetail };
  }

  return { ok: false, fromUsed: candidates[candidates.length - 1] || '', status: lastStatus, detail: lastDetail };
}

async function sendRecoveryLinkViaTelegram(
  resetUrl: string
): Promise<{ ok: boolean; attempted: boolean; detail?: string }> {
  const botToken = stripQuotes(process.env.TELEGRAM_BOT_TOKEN);
  if (!botToken || !isValidTelegramBotToken(botToken)) {
    return { ok: false, attempted: false, detail: 'missing or invalid bot token' };
  }

  const defaultChat = stripQuotes(process.env.TELEGRAM_DEFAULT_CHAT_ID);
  const allowedRaw = stripQuotes(process.env.TELEGRAM_ALLOWED_CHAT_IDS);
  const allowedList = allowedRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const candidateChats = [defaultChat, ...allowedList].filter(
    (id, idx, arr) =>
      id.length > 0 &&
      arr.indexOf(id) === idx &&
      isValidChatId(id) &&
      isChatIdAuthorized(id, allowedRaw || undefined)
  );

  if (candidateChats.length === 0) {
    return { ok: false, attempted: false, detail: 'no valid authorized telegram chat id' };
  }

  const text = [
    '🔐 <b>ScalpingDZ — استعادة كلمة مرور المدير</b>',
    '',
    'تم طلب رابط إعادة تعيين كلمة المرور لحساب المدير:',
    resetUrl,
    '',
    '⏱ الرابط صالح لمدة 20 دقيقة ويُستخدم مرة واحدة فقط.',
  ].join('\n');

  let lastDetail = '';
  for (const chatId of candidateChats) {
    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });
      if (tgRes.ok) {
        return { ok: true, attempted: true };
      }
      lastDetail = await tgRes.text().catch(() => `HTTP ${tgRes.status}`);
    } catch (err) {
      lastDetail = err instanceof Error ? err.message : 'Telegram request error';
    }
  }
  return { ok: false, attempted: true, detail: lastDetail.slice(0, 200) };
}

export function createAuthRouter(store: PlatformStore = platformStore) {
  const router = express.Router();
  const mw = createAuthMiddlewares(store);

  // Current session & platform onboarding state (public-safe, zero signal/user leakage)
  router.get('/session', (req: AuthenticatedRequest, res) => {
    const demoCfg = store.getDemoConfig();
    if (!req.authUser || !req.authSession) {
      res.json({
        ok: true,
        authenticated: false,
        user: null,
        needsAdminSetup: false,
        demoEnabled: demoCfg.enabled,
        demoBannerTextAr: demoCfg.bannerTextAr,
        demoBannerTextEn: demoCfg.bannerTextEn,
      });
      return;
    }

    res.json({
      ok: true,
      authenticated: true,
      user: req.authUser,
      needsAdminSetup: false,
      demoEnabled: demoCfg.enabled,
      isDemo: req.authUser.role === 'demo',
      demoBannerTextAr: demoCfg.bannerTextAr,
      demoBannerTextEn: demoCfg.bannerTextEn,
    });
  });

  // Explicit sync-admin endpoint active only when ADMIN_SYNC_PASSWORD is true in environment
  router.post('/sync-admin', mw.rateLimitAuth, async (_req, res) => {
    const strip = (s?: string | null): string => {
      if (!s) return '';
      let t = s.trim();
      if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
        t = t.slice(1, -1).trim();
      }
      return t;
    };
    const syncEnabled = ['true', '1', 'yes'].includes(
      strip(process.env.ADMIN_SYNC_PASSWORD || process.env.ADMIN_FORCE_PASSWORD_SYNC).toLowerCase()
    );
    if (!syncEnabled) {
      res.status(403).json({
        ok: false,
        error: 'ADMIN_SYNC_PASSWORD is not enabled in hosting environment variables.',
      });
      return;
    }

    try {
      // Force temporary true override to ensure ensureEnvAdminSeeded syncs the password
      const prevSync = process.env.ADMIN_SYNC_PASSWORD;
      process.env.ADMIN_SYNC_PASSWORD = 'true';
      store['ensureEnvAdminSeeded']();
      if (prevSync === undefined) delete process.env.ADMIN_SYNC_PASSWORD;
      else process.env.ADMIN_SYNC_PASSWORD = prevSync;

      res.json({
        ok: true,
        message: 'Administrator credentials successfully synchronized from environment variables.',
      });
    } catch (error) {
      console.error(
        '[auth] Sync admin failed:',
        error instanceof Error ? error.message : 'unknown error'
      );
      res.status(500).json({ ok: false, error: 'Failed to synchronize credentials.' });
    }
  });

  router.post('/forgot-password', mw.rateLimitAuth, async (req, res) => {
    const generic = {
      ok: true,
      message: 'If an administrator account matches that email, a recovery link will be sent.',
    };
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.json(generic);
      return;
    }
    try {
      const reset = await store.createAdminPasswordReset(email);
      if (!reset) {
        res.json(generic);
        return;
      }

      const apiKey = stripQuotes(process.env.RESEND_API_KEY);
      const configuredFrom = stripQuotes(process.env.AUTH_EMAIL_FROM);
      const baseUrl = resolvePublicBaseUrl(req);
      if (!baseUrl) {
        console.warn('[auth] Password recovery link could not determine public base URL.');
        res.status(503).json({
          ok: false,
          error: 'Recovery delivery unavailable: APP_BASE_URL is missing.',
        });
        return;
      }

      const link = new URL('/reset-password', baseUrl);
      link.searchParams.set('token', reset.rawToken);
      const resetUrl = link.toString();

      let emailDelivered = false;
      let emailErrorDetail = '';
      if (apiKey) {
        const html = `<div style="font-family:Arial,sans-serif;background:#07111f;color:#e5edf7;padding:32px;border-radius:16px"><h2>ScalpingDZ</h2><p>وصلنا طلب لإعادة تعيين كلمة مرور المدير.</p><p><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;background:#10b981;color:#04110e;text-decoration:none;border-radius:8px;font-weight:bold">إعادة تعيين كلمة المرور</a></p><p>الرابط صالح لمدة 20 دقيقة ويُستخدم مرة واحدة فقط.</p><p>إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة.</p></div>`;
        const sendResult = await sendRecoveryEmailWithResend({
          apiKey,
          configuredFrom,
          to: email,
          html,
        });
        emailDelivered = sendResult.ok;
        if (!sendResult.ok) {
          emailErrorDetail = `HTTP ${sendResult.status}: ${String(sendResult.detail || '').slice(0, 160)}`;
          console.error(
            `[auth] Password recovery email provider rejected the request (${emailErrorDetail})`
          );
        }
      } else {
        console.warn(
          `[auth] Password recovery email is not configured (hasKey=false, hasFrom=${Boolean(configuredFrom)}).`
        );
      }

      let telegramDelivered = false;
      let telegramDetail = '';
      if (!emailDelivered) {
        const tgResult = await sendRecoveryLinkViaTelegram(resetUrl);
        telegramDelivered = tgResult.ok;
        if (!tgResult.ok && tgResult.attempted) {
          telegramDetail = tgResult.detail || 'Telegram sendMessage failed';
          console.error(`[auth] Telegram recovery fallback failed: ${telegramDetail}`);
        }
      }

      if (!emailDelivered && !telegramDelivered) {
        console.error(
          `[auth] Password recovery delivery failed across all channels (email=${emailErrorDetail || 'unconfigured'}, telegram=${telegramDetail || 'unconfigured'}).`
        );
        res.status(503).json({
          ok: false,
          error:
            'Recovery delivery failed: Resend rejected the email and Telegram fallback is unavailable.',
        });
        return;
      }
    } catch (error) {
      console.error(
        '[auth] Password recovery request failed:',
        error instanceof Error ? error.message : 'unknown error'
      );
      res.status(503).json({
        ok: false,
        error: 'Password recovery is temporarily unavailable.',
      });
      return;
    }
    res.json(generic);
  });

  router.post('/reset-password', mw.rateLimitAuth, async (req, res) => {
    const token = String(req.body?.token || '').trim();
    const password = String(req.body?.password || '');
    if (password.length < 8 || password.length > 200) {
      res.status(400).json({ ok: false, error: 'Password must be at least 8 characters.' });
      return;
    }
    try {
      const changed = await store.completeAdminPasswordReset(token, password);
      if (!changed) {
        res.status(400).json({
          ok: false,
          error: 'This recovery link is invalid, expired, or already used.',
        });
        return;
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (error) {
      console.error(
        '[auth] Password reset failed:',
        error instanceof Error ? error.message : 'unknown error'
      );
      res.status(503).json({ ok: false, error: 'Password recovery is temporarily unavailable.' });
    }
  });

  // Private Admin / Member Login (generic invalid credentials message, no public signup)
  router.post('/login', mw.rateLimitAuth, (req: AuthenticatedRequest, res) => {
    const identifier = String(
      req.body?.identifier || req.body?.username || req.body?.email || ''
    );
    const password = String(req.body?.password || '');

    if (!identifier.trim() || !password) {
      res.status(400).json({
        ok: false,
        error: 'Invalid credentials',
      });
      return;
    }

    const auth = store.authenticateUser(identifier, password);
    if (!auth.ok) {
      console.warn(
        `[auth] Login failed for identifier "${identifier.trim().slice(0, 40)}" (reason: ${auth.reason})`
      );
      store.addAuditLog({
        actorUserId: null,
        actorUsername: identifier.trim().slice(0, 40) || 'unknown',
        action: 'auth.login_failed',
        targetType: 'auth',
        targetId: 'login',
        summary: `Failed login attempt (${auth.reason})`,
        details: { reason: auth.reason },
        ipHash: req.actorIpHash || 'unknown',
      });

      const statusCode = auth.reason === 'invalid_credentials' ? 401 : 403;
      const msg =
        auth.reason === 'expired'
          ? 'Your membership has expired. Please contact the administrator.'
          : auth.reason === 'inactive'
            ? 'Your account is currently inactive. Please contact the administrator.'
            : 'Invalid username/email or password.';
      res.status(statusCode).json({ ok: false, error: msg });
      return;
    }

    const { rawToken } = store.createSession(auth.user.id, auth.user.role);
    setSessionCookie(req, res, rawToken);

    store.addAuditLog({
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      action: 'auth.login_success',
      targetType: 'user',
      targetId: auth.user.id,
      summary: `${auth.user.username} (${auth.user.role}) signed in`,
      details: { role: auth.user.role },
      ipHash: req.actorIpHash || 'unknown',
    });

    res.json({
      ok: true,
      user: auth.user,
      sessionToken: rawToken,
    });
  });

  // Isolated Demo session entry (when enabled by Admin)
  router.post('/demo-login', mw.rateLimitAuth, (_req: AuthenticatedRequest, res) => {
    const demoCfg = store.getDemoConfig();
    if (!demoCfg.enabled) {
      res.status(403).json({
        ok: false,
        error: 'Demo mode is currently disabled by administrator',
      });
      return;
    }

    const { rawToken } = store.createSession('usr-demo-guest', 'demo', 6 * 3_600_000);
    setSessionCookie(_req, res, rawToken, 6 * 3600);

    res.json({
      ok: true,
      user: {
        id: 'usr-demo-guest',
        displayName: demoCfg.demoDisplayName || 'Demo Member',
        username: demoCfg.demoUsername || 'demo',
        email: 'demo@local',
        role: 'demo',
        status: 'active',
        groupId: 'grp-trial',
        startsAt: null,
        expiresAt: null,
        lastLoginAt: Date.now(),
        adminNotes: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      isDemo: true,
      sessionToken: rawToken,
    });
  });

  // Instant logout & session deletion
  router.post('/logout', (req: AuthenticatedRequest, res) => {
    if (req.rawSessionToken) {
      store.deleteSessionByToken(req.rawSessionToken);
    }
    if (req.authUser) {
      store.addAuditLog({
        actorUserId: req.authUser.id,
        actorUsername: req.authUser.username,
        action: 'auth.logout',
        targetType: 'user',
        targetId: req.authUser.id,
        summary: `${req.authUser.username} logged out`,
        details: {},
        ipHash: req.actorIpHash || 'unknown',
      });
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.use((_req, res) => {
    res.status(404).json({ ok: false, error: 'Auth endpoint not found' });
  });

  return router;
}
