import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createAuthMiddlewares, verifyCsrfOrigin } from './server/authMiddleware.ts';
import { createAuthRouter } from './server/authRoutes.ts';
import { createMemberRouter, createAdminPlatformRouter } from './server/platformRoutes.ts';
import { createStrategyIntelRouter } from './server/strategyIntelRoutes.ts';
import { trainingRoutes } from './server/trainingRoutes.ts';
import { platformStore } from './server/platformStore.ts';
import { scheduler } from './server/scheduler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  await platformStore.initialize();

  const app = express();
  const mw = createAuthMiddlewares(platformStore);

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Attach auth context and CSRF verification to /api
  app.use('/api', mw.attachAuthContext);
  app.use('/api', verifyCsrfOrigin);

  // Mount API routers
  app.use('/api/auth', createAuthRouter(platformStore));
  app.use('/api/member', createMemberRouter(platformStore));
  app.use('/api/admin/strategy-intelligence', createStrategyIntelRouter(platformStore));
  app.use('/api/admin/strategy-intel-center', createStrategyIntelRouter(platformStore));
  app.use('/api/strategy-intelligence', createStrategyIntelRouter(platformStore));
  app.use('/api/admin', createAdminPlatformRouter(platformStore));
  app.use('/api/training', trainingRoutes);

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'healthy',
      timestamp: Date.now(),
      scheduler: scheduler.getStatus(),
    });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const server = http.createServer(app);

  server.listen(port, '0.0.0.0', () => {
    console.log(`[server] Server running at http://0.0.0.0:${port} (${isProduction ? 'production' : 'development'})`);
    try {
      scheduler.start();
    } catch (err: any) {
      console.warn('[scheduler] Background scheduler start skipped or warning:', err?.message || err);
    }
  });

  return { app, server };
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
