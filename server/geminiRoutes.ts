import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createAuthMiddlewares } from './authMiddleware.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';
import { scannerRunner } from './scannerRunner.ts';
import {
  evaluateCoinProInsights,
  mergeUnifiedStrategyRegistry,
} from '../src/engine/proInsights.ts';

const configuredModel = process.env.GEMINI_MODEL?.trim();
const LEGACY_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
]);
const MODEL = !configuredModel || LEGACY_MODELS.has(configuredModel)
  ? 'gemini-4-hydrogen'
  : configuredModel;
const TEST_COOLDOWN_MS = 30_000;
const lastTestByIp = new Map<string, number>();

function createGeminiClient(apiKey: string) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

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

  router.get('/providers', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const providers = [
      { id: 'gemini', name: 'Google Gemini', envName: 'GEMINI_API_KEY' },
      { id: 'openrouter', name: 'OpenRouter', envName: 'OPENROUTER_API_KEY' },
      { id: 'openai', name: 'OpenAI', envName: 'OPENAI_API_KEY' },
      { id: 'anthropic', name: 'Anthropic', envName: 'ANTHROPIC_API_KEY' },
      { id: 'groq', name: 'Groq', envName: 'GROQ_API_KEY' },
      { id: 'mistral', name: 'Mistral', envName: 'MISTRAL_API_KEY' },
      { id: 'deepseek', name: 'DeepSeek', envName: 'DEEPSEEK_API_KEY' },
    ].map((provider) => ({
      ...provider,
      configured: Boolean(process.env[provider.envName]?.trim()),
      secretSource: 'server_environment' as const,
    }));

    res.json({
      ok: true,
      providers,
      security: {
        valuesReturned: false,
        configurationMode: 'environment_only',
      },
    });
  });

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
      const ai = createGeminiClient(apiKey);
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

  // Read-only AI technical explanation over computed PRO scanner snapshot (never alters scores/grades or executes orders)
  router.post('/explain', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        error: 'GEMINI_API_KEY is not configured on the server',
      });
      return;
    }

    const rawSymbol = typeof req.body?.symbol === 'string' ? req.body.symbol.trim().toUpperCase() : '';
    if (!/^[A-Z0-9]{2,20}USDT$/.test(rawSymbol)) {
      res.status(400).json({ ok: false, error: 'Invalid USDT symbol format' });
      return;
    }
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';

    const scanResults = scannerRunner.getResults();
    const coin = scanResults.find((item) => item.symbol === rawSymbol);
    if (!coin) {
      res.status(404).json({
        ok: false,
        error: `Symbol ${rawSymbol} is not in the active scanner snapshot`,
      });
      return;
    }

    const btcRegime = scannerRunner.getBtcRegime();
    const registry = mergeUnifiedStrategyRegistry(store.listStrategies(), null);
    const insight = evaluateCoinProInsights(coin, btcRegime, registry, Date.now());

    const facts = {
      symbol: insight.symbol,
      grade: insight.grade,
      compositeScore: insight.compositeScore,
      reliabilityScore: insight.reliabilityScore,
      price: insight.price,
      quoteVolume24hUsd: Math.round(insight.quoteVolume),
      spreadPct: insight.spreadPct,
      rsi: Number(insight.rsi.toFixed(1)),
      volumeRatio20: Number(insight.volumeRatio20.toFixed(2)),
      takerBuyPct: Number(insight.takerBuyPct.toFixed(1)),
      btcContext: {
        regime: insight.btcContext.regime,
        trend5m: insight.btcContext.trend5m,
        trend15m: insight.btcContext.trend15m,
        trend1h: insight.btcContext.trend1h,
        change15mPct: insight.btcContext.change15mPct,
        change1hPct: insight.btcContext.change1hPct,
      },
      levels: insight.levels,
      alignedStrategies: insight.alignedStrategies.map((v) => `${v.nameEn}(${v.score})`),
      conflictingStrategies: insight.conflictingStrategies.map((v) => `${v.nameEn}(${v.score})`),
      rejectionReasons: insight.rejectionReasonsEn,
      warnings: insight.warningsEn,
    };

    const prompt = lang === 'ar'
      ? `أنت محلل كمي تشرح بيانات فحص محسوبة مسبقاً لمنصة ScalpingDZ PRO. التزم حرفياً بالأرقام التالية ولا تعدّل الدرجة أو التصنيف ولا تعطِ أوامر تداول أو وعود ربح. قدّم ملخصاً موجزاً (4 إلى 6 نقاط) بالعربية يفسر سبب الدرجة (${insight.grade})، نقاط القوة، نقاط التعارض والمخاطر، وحدود الإبطال:\n${JSON.stringify(facts)}`
      : `You are a quantitative analyst explaining pre-computed ScalpingDZ PRO telemetry. Stick strictly to these metrics, do not alter scores/grades, and do not give financial advice or profit promises. Write a concise 4-6 bullet English breakdown explaining Grade (${insight.grade}), aligned strengths, conflicting risks, and invalidation boundaries:\n${JSON.stringify(facts)}`;

    try {
      const ai = createGeminiClient(apiKey);
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          systemInstruction: 'Strict read-only quantitative telemetry explainer. Keep output under 220 words.',
        },
      });
      const explanation = (response.text || '').trim();
      if (!explanation) {
        res.status(502).json({
          ok: false,
          error: 'Gemini returned an empty explanation',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        symbol: insight.symbol,
        model: MODEL,
        grade: insight.grade,
        explanation,
        generatedAt: Date.now(),
      });
    } catch (error) {
      const diagnostic = classifyGeminiError(error);
      console.error('[gemini] Explain request failed', {
        category: diagnostic.category,
        providerStatus: diagnostic.providerStatus,
        symbol: rawSymbol,
        model: MODEL,
      });
      res.status(diagnostic.httpStatus).json({
        ok: false,
        error: diagnostic.publicMessage,
        diagnostic: diagnostic.category,
      });
    }
  });

  return router;
}
