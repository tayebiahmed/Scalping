import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createAuthMiddlewares } from './authMiddleware.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';

const MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
const TEST_COOLDOWN_MS = 30_000;
const lastTestByIp = new Map<string, number>();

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
        res.status(502).json({
          ok: false,
          connected: false,
          error: 'Gemini returned an empty response',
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
      const message = error instanceof Error ? error.message : '';
      const isRateLimited = /429|resource_exhausted|quota/i.test(message);
      res.status(isRateLimited ? 429 : 502).json({
        ok: false,
        connected: false,
        error: isRateLimited
          ? 'Gemini quota or rate limit reached; check Google AI Studio usage'
          : 'Gemini connection failed; verify the server key, model availability, and network',
      });
    }
  });

  return router;
}
