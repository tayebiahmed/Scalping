import express, { type Request, type Response } from 'express';
import { createAuthMiddlewares } from './authMiddleware.ts';
import {
  analyzeStrategyCompatibility,
  type ChronologicalFoldWindow,
  type StrategyCompatibilityObservation,
} from '../src/engine/strategyCompatibility.ts';
import { createEd25519UniverseManifestVerifier } from '../src/engine/universeManifestVerifier.ts';
import { platformStore, type PlatformStore } from './platformStore.ts';

export function parseTrustedUniversePublicKeys(raw: string | undefined): Record<string, string> {
  if (!raw?.trim()) throw new Error('Trusted universe manifest public keys are not configured');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Trusted universe manifest public keys JSON is invalid');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Trusted universe manifest keys must be a JSON object');
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 0 || entries.some(([key, value]) => !key.trim() || typeof value !== 'string' || !value.trim())) {
    throw new Error('Trusted universe manifest keys must contain non-empty key IDs and PEM strings');
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

export function createStrategyCompatibilityRouter(store: PlatformStore = platformStore) {
  const router = express.Router();
  const mw = createAuthMiddlewares(store);
  router.use(mw.requireAuth, mw.requireActiveAccount, mw.requireAdmin, mw.requireNonDemo);

  router.post('/analyze', (req: Request, res: Response) => {
    const body = req.body as {
      observations?: unknown;
      strategyA?: unknown;
      strategyB?: unknown;
      minimumCohortSize?: unknown;
      foldWindows?: unknown;
    } | null;

    if (
      !body ||
      !Array.isArray(body.observations) ||
      body.observations.length === 0 ||
      body.observations.length > 20_000 ||
      typeof body.strategyA !== 'string' ||
      typeof body.strategyB !== 'string' ||
      !Number.isInteger(body.minimumCohortSize) ||
      (body.minimumCohortSize as number) < 1 ||
      (body.foldWindows !== undefined && !Array.isArray(body.foldWindows))
    ) {
      res.status(400).json({ ok: false, error: 'Invalid compatibility analysis request' });
      return;
    }

    let verifyUniverseManifest: ReturnType<typeof createEd25519UniverseManifestVerifier>;
    try {
      const trustedKeys = parseTrustedUniversePublicKeys(process.env.UNIVERSE_MANIFEST_TRUSTED_PUBLIC_KEYS_JSON);
      verifyUniverseManifest = createEd25519UniverseManifestVerifier(trustedKeys);
    } catch {
      res.status(503).json({
        ok: false,
        error: 'Trusted universe manifest verification is not configured correctly',
      });
      return;
    }

    try {
      const report = analyzeStrategyCompatibility(
        body.observations as StrategyCompatibilityObservation[],
        body.strategyA,
        body.strategyB,
        body.minimumCohortSize as number,
        {
          foldWindows: body.foldWindows as ChronologicalFoldWindow[] | undefined,
          verifyUniverseManifest,
        }
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, report });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Compatibility analysis failed';
      res.status(400).json({ ok: false, error: message });
    }
  });

  return router;
}
