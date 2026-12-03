import express from 'express';
import {
  clearSessionCookie,
  createAuthMiddlewares,
  setSessionCookie,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import { PlatformStore, platformStore } from './platformStore.ts';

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
        needsAdminSetup: !store.hasAnyAdmin(),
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

  // First-run initial admin claim (permanently locks once one admin account exists)
  router.post('/bootstrap-admin', mw.rateLimitAuth, (req: AuthenticatedRequest, res) => {
    if (store.hasAnyAdmin()) {
      res.status(403).json({
        ok: false,
        error: 'Administrator already initialized. Please sign in.',
      });
      return;
    }

    const displayName = String(req.body?.displayName || 'Administrator').trim();
    const username = String(req.body?.username || '').trim();
    const email = String(req.body?.email || '').trim();
    const password = String(req.body?.password || '');

    const created = store.bootstrapFirstAdmin({
      displayName,
      username,
      email,
      password,
    });
    if (!created.ok) {
      res.status(400).json({ ok: false, error: created.error });
      return;
    }

    const { rawToken } = store.createSession(created.user.id, 'admin');
    setSessionCookie(req, res, rawToken);

    res.status(201).json({
      ok: true,
      user: created.user,
      sessionToken: rawToken,
    });
  });

  // Private Admin / Member Login (generic invalid credentials message, no public signup)
  router.post('/login', mw.rateLimitAuth, (req: AuthenticatedRequest, res) => {
    const identifier = String(req.body?.identifier || req.body?.username || req.body?.email || '');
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
  router.post('/demo-login', mw.rateLimitAuth, (req: AuthenticatedRequest, res) => {
    const demoCfg = store.getDemoConfig();
    if (!demoCfg.enabled) {
      res.status(403).json({
        ok: false,
        error: 'Demo mode is currently disabled by administrator',
      });
      return;
    }

    const { rawToken } = store.createSession('usr-demo-guest', 'demo', 6 * 3_600_000);
    setSessionCookie(req, res, rawToken, 6 * 3600);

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

  return router;
}
