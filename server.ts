import express from 'express';
import path from 'path';
import zlib from 'node:zlib';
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

  // Fast gzip compression for JSON payloads >= 1KB
  app.use((req, res, next) => {
    const accept = String(req.headers['accept-encoding'] || '');
    if (!accept.includes('gzip') || req.method === 'HEAD') {
      next();
      return;
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent) return origJson(body);
      const jsonStr = JSON.stringify(body);
      if (!jsonStr || jsonStr.length < 1024) {
        return origJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(jsonStr, 'utf8'), { level: 4 });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return res.end(compressed);
    }) as typeof res.json;
    next();
  });

  // Mount REST API
  app.use('/api', createApiRouter());

  // Error boundary so malformed JSON or internal stack traces never crash or leak
  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (res.headersSent) return;
      if (err instanceof SyntaxError && (err.status === 400 || err.type === 'entity.parse.failed')) {
        res.status(400).json({ error: 'Invalid JSON request format.' });
        return;
      }
      const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
      console.error('[OMNIRADAR API Error]', err.message);
      res.status(status).json({
        error:
          status >= 500 && config.appEnv === 'production'
            ? 'Something went wrong on the server. Please try again.'
            : err.message || 'Unexpected error occurred.',
      });
    }
  );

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
    const browserHost = config.apiHost === '0.0.0.0' || config.apiHost === '::' ? 'localhost' : config.apiHost;
    console.log(`OMNIRADAR running at http://${browserHost}:${config.apiPort}`);
  });
}

// Only start listening if invoked directly as entrypoint (not imported by Vitest)
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectRun) {
  process.on('unhandledRejection', (reason) => {
    console.error('[OMNIRADAR Unhandled Rejection]', reason instanceof Error ? reason.message : reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[OMNIRADAR Uncaught Exception]', err.message);
  });

  startServer().catch((err) => {
    console.error('Failed to start OMNIRADAR server:', err);
    process.exit(1);
  });
}
