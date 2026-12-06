import type { IncomingMessage, ServerResponse } from 'http';
import { app, ensureServerReady } from '../server.ts';
import { platformStore } from '../server/platformStore.ts';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    const vpath = parsed.searchParams.get('__vpath');
    if (vpath !== null) {
      parsed.searchParams.delete('__vpath');
      const qs = parsed.searchParams.toString();
      const normalizedSub = vpath.replace(/^\/+/, '');
      req.url = `/api/${normalizedSub}${qs ? `?${qs}` : ''}`;
    }

    await ensureServerReady();
    await platformStore.syncFromDatabaseIfStale();
    app(req as unknown as Parameters<typeof app>[0], res as unknown as Parameters<typeof app>[1]);
  } catch (error) {
    console.error(
      '[vercel-api] Request initialization failed:',
      error instanceof Error ? error.message : String(error)
    );
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          ok: false,
          error: 'Platform persistence is temporarily unavailable',
        })
      );
    }
  }
}
