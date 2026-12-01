import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { config } from './server/config.ts';
import { getDb } from './server/db/database.ts';
import { startBackgroundScheduler } from './server/engine/scheduler.ts';
import { createApiRouter } from './server/routes/api.ts';

export async function createApp() {
  const app = express();

  // Initialize persistent SQLite database on startup
  getDb();

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Narrow CORS for local or configured origin
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === config.frontendOrigin ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Mount REST API
  app.use('/api', createApiRouter());

  // Error boundary so internal stack traces are never leaked
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[OMNIRADAR API Error]', err.message);
    res.status(500).json({
      error: config.appEnv === 'production' ? 'Internal server error' : err.message,
    });
  });

  return app;
}

async function startServer() {
  const app = await createApp();

  const isProduction = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
  if (isProduction) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Start background scheduler inside backend process (does not rely on browser tabs)
  startBackgroundScheduler();

  app.listen(config.apiPort, config.apiHost, () => {
    console.log(`OMNIRADAR running at http://${config.apiHost}:${config.apiPort}`);
  });
}

// Only start listening if invoked directly as entrypoint (not imported by Vitest)
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start OMNIRADAR server:', err);
    process.exit(1);
  });
}
