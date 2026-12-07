import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createAuthMiddlewares } from './authMiddleware.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';

const configuredModel = process.env.GEMINI_MODEL?.trim();
// Google retired Gemini 2.5 Flash for API requests from 2026-12-01.
// Use Google's moving Flash alias by default and transparently migrate stale
// production overrides without requiring a secret/configuration edit.
const MODEL = !configuredModel || configuredModel === 'gemini-2.5-flash'
  ? 'gemini-flash-latest'
  : configuredModel;
const TEST_COOLDOWN_MS = 30_000;
const lastTestByIp = new Map<string, number>();

type GeminiErrorShape = {
  name?: unknown;
  message?: unknown;
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
};

function classifyGeminiError(error: unknown): {
  httpStatus: number;
  category: string;
  publicMessage: string;
  providerStatus: number | null;
  providerCode: string | null;
} {
  const value = (error && typeof error === 'object' ? error : {}) as GeminiErrorShape;
  const message = typeof value.message === 'string' ? value.message : '';
  const rawStatus = Number(value.status ?? value.statusCode);
  const providerStatus = Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599
    ? rawStatus
    : null;
  const rawCode = typeof value.code === 'string' ? value.code : '';
  const providerCode = /^[A-Z0-9_]{1,40}$/i.test(rawCode) ? rawCode : null;

  if (providerStatus === 429 || /resource_exhausted|quota|rate.?limit/i.test(message)) {
    return { httpStatus: 429, category: 'rate_limited', publicMessage: 'Gemini quota or rate limit reached. Check Google AI Studio usage.', providerStatus, providerCode };
  }
  if (providerStatus === 401 || /api key not valid|invalid api key|unauthorized/i.test(message)) {
    return { httpStatus: 502, category: 'invalid_api_key', publicMessage: 'Google rejected the API key. Verify the Production secret value in the hosting settings.', providerStatus, providerCode };
  }
  if (providerStatus === 403 || /permission.?denied|api.?not.?enabled|forbidden/i.test(message)) {
    return { httpStatus: 502, category: 'permission_denied', publicMessage: 'Google denied access. Check that the Generative Language API is enabled and the key has permission.', providerStatus, providerCode };
  }
  if (providerStatus === 404 || /model.*not found|not found.*model/i.test(message)) {
    return { httpStatus: 502, category: 'model_not_found', publicMessage: 'The configured Gemini model is unavailable. Check GEMINI_MODEL in Production.', providerStatus, providerCode };
  }
  if (providerStatus === 400) {
    return { httpStatus: 502, category: 'bad_request', publicMessage: 'Google rejected the test request. Check the configured Gemini model and API access.', providerStatus, providerCode };
  }
  if (/fetch failed|enotfound|econnreset|etimedout|eai_again|socket hang up/i.test(message)) {
    return { httpStatus: 502, category: 'network_error', publicMessage: 'The server could not reach Google. Check outbound network access and retry.', providerStatus, providerCode };
  }
  if (providerStatus && providerStatus >= 500) {
    return { httpStatus: 502, category: 'google_service_error', publicMessage: 'Google Gemini is temporarily unavailable. Retry later.', providerStatus, providerCode };
  }
  return { httpStatus: 502, category: 'unknown_provider_error', publicMessage: 'Gemini connection failed. Check the server logs for the diagnostic category.', providerStatus, providerCode };
}

export function createGeminiRouter(store: PlatformStore = platformStore) {
  const router = express.Router();
  const mw = createAuthMiddlewares(store);

  router.use(mw.requireAuth, mw.requireActiveAccount, mw.requireAdmin, mw.requireNonDemo);

  router.get('/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: MODEL,
    });
  });

  router.post('/test', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        connected: false,
        error: 'GEMINI_API_KEY is not configured on the server',
      });
      return;
    }

    const ipKey = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const lastTestAt = lastTestByIp.get(ipKey) || 0;
    if (now - lastTestAt < TEST_COOLDOWN_MS) {
      res.status(429).json({
        ok: false,
        connected: false,
        error: 'Please wait before testing the Gemini connection again',
      });
      return;
    }
    lastTestByIp.set(ipKey, now);

    try {
      const ai = new GoogleGenAI({ apiKey });
      const result = await ai.models.generateContent({
        model: MODEL,
        contents: 'Reply with exactly this text and nothing else: GEMINI_CONNECTION_OK',
      });
      const reply = (result.text || '').trim();
      if (!reply) {
        console.error('[gemini] Empty response from provider', { model: MODEL });
        res.status(502).json({
          ok: false,
          connected: false,
          error: 'Gemini returned an empty response. Check Runtime Logs for [gemini] diagnostics.',
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        connected: true,
        model: MODEL,
        reply: reply.slice(0, 120),
      });
    } catch (error) {
      const diagnostic = classifyGeminiError(error);
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      console.error('[gemini] Provider request failed', {
        category: diagnostic.category,
        providerStatus: diagnostic.providerStatus,
        providerCode: diagnostic.providerCode,
        errorName,
        model: MODEL,
      });
      res.status(diagnostic.httpStatus).json({
        ok: false,
        connected: false,
        error: diagnostic.publicMessage,
        diagnostic: diagnostic.category,
      });
    }
  });

  return router;
}
