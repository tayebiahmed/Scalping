import type { NextFunction, Request, Response } from 'express';
import type { PlatformUser, SessionRecord } from '../src/engine/platformTypes.ts';
import { hashIpAddress, PlatformStore, platformStore } from './platformStore.ts';

export const SESSION_COOKIE_NAME = 'cs_session';

export interface AuthenticatedRequest extends Request {
  authUser?: PlatformUser;
  authSession?: SessionRecord;
  rawSessionToken?: string;
  actorIpHash?: string;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return proto.split(',').some((p) => p.trim() === 'https');
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawToken: string,
  maxAgeSeconds = 7 * 24 * 3600
): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function verifyCsrfOrigin(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const validHosts = new Set<string>();
  const addHosts = (raw: string | string[] | undefined) => {
    if (!raw) return;
    const str = Array.isArray(raw) ? raw.join(',') : String(raw);
    for (const part of str.split(',')) {
      const clean = part.trim().toLowerCase();
      if (clean) validHosts.add(clean);
    }
  };
  addHosts(req.headers['x-forwarded-host']);
  addHosts(req.headers.host);
  for (const envUrl of [
    process.env.APP_BASE_URL,
    process.env.APP_URL,
    process.env.PUBLIC_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.RAILWAY_PUBLIC_DOMAIN,
  ]) {
    if (!envUrl) continue;
    try {
      const cleaned = envUrl.trim().replace(/^['"]|['"]$/g, '');
      if (!cleaned) continue;
      const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
      validHosts.add(new URL(withScheme).host.toLowerCase());
    } catch {
      // Ignore invalid env URL
    }
  }

  const originHeader = req.headers.origin ? String(req.headers.origin).trim() : '';
  if (originHeader && originHeader !== 'null') {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (validHosts.size > 0 && !validHosts.has(originHost)) {
        res.status(403).json({ ok: false, error: 'Cross-origin request blocked (CSRF)' });
        return;
      }
    } catch {
      res.status(403).json({ ok: false, error: 'Invalid Origin header' });
      return;
    }
  } else if (req.headers.referer) {
    try {
      const refHost = new URL(String(req.headers.referer)).host.toLowerCase();
      if (validHosts.size > 0 && !validHosts.has(refHost)) {
        res.status(403).json({ ok: false, error: 'Cross-origin referer blocked (CSRF)' });
        return;
      }
    } catch {
      res.status(403).json({ ok: false, error: 'Invalid Referer header' });
      return;
    }
  }

  next();
}

export function createAuthMiddlewares(store: PlatformStore = platformStore) {
  const loginAttempts = new Map<string, number[]>();

  const rateLimitAuth = (req: Request, res: Response, next: NextFunction): void => {
    const ip = String(
      req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local'
    )
      .split(',')[0]
      .trim();
    const now = Date.now();
    const windowMs = 5 * 60_000;
    const recent = (loginAttempts.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= 12) {
      res.status(429).json({
        ok: false,
        error: 'Too many authentication attempts. Please wait a few minutes and try again.',
      });
      return;
    }
    recent.push(now);
    loginAttempts.set(ip, recent);
    next();
  };

  const attachAuthContext = (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void => {
    const rawIp = String(
      req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown'
    )
      .split(',')[0]
      .trim();
    req.actorIpHash = hashIpAddress(rawIp);

    const authHeader = String(req.headers.authorization || '').trim();
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const cookies = parseCookies(req.headers.cookie);
    const isSseStream =
      req.method === 'GET' &&
      (req.path === '/stream' || req.path === '/api/stream') &&
      typeof req.query?.token === 'string';
    const streamToken = isSseStream ? String(req.query.token).trim() : '';
    const token = bearerToken || cookies[SESSION_COOKIE_NAME] || streamToken;
    if (token) {
      const found = store.getActiveSessionAndUser(token);
      if (found) {
        req.authUser = found.user;
        req.authSession = found.session;
        req.rawSessionToken = token;
      }
    }
    next();
  };

  const requireAuth = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.authUser || !req.authSession) {
      res.status(401).json({ ok: false, error: 'Authentication required' });
      return;
    }
    next();
  };

  const requireActiveAccount = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required' });
      return;
    }
    if (req.authUser.status !== 'active') {
      res.status(403).json({
        ok: false,
        error: 'Account is not active',
      });
      return;
    }
    if (req.authUser.expiresAt && Date.now() > req.authUser.expiresAt) {
      res.status(403).json({
        ok: false,
        error: 'Membership has expired',
      });
      return;
    }
    next();
  };

  const requireAdmin = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required' });
      return;
    }
    if (req.authUser.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'Administrator permission required' });
      return;
    }
    next();
  };

  const requireMember = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.authUser) {
      res.status(401).json({ ok: false, error: 'Authentication required' });
      return;
    }
    if (
      req.authUser.role !== 'admin' &&
      req.authUser.role !== 'member' &&
      req.authUser.role !== 'demo'
    ) {
      res.status(403).json({ ok: false, error: 'Member access required' });
      return;
    }
    next();
  };

  const requireNonDemo = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (req.authUser?.role === 'demo') {
      res.status(403).json({
        ok: false,
        error: 'Action disabled in Demo Mode',
      });
      return;
    }
    next();
  };

  return {
    rateLimitAuth,
    attachAuthContext,
    requireAuth,
    requireActiveAccount,
    requireAdmin,
    requireMember,
    requireNonDemo,
  };
}

export const authMiddleware = createAuthMiddlewares(platformStore);
