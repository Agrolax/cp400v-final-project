// CP400V Final Project - University Student Service Platform
// Backend API entry point.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';

import { config } from './config.js';
import { logger } from './logger.js';
import { closePool } from './db.js';
import { closeCache, initCache } from './cache.js';
import { authRouter } from './routes/auth.routes.js';
import { coursesRouter } from './routes/courses.routes.js';
import { enrollmentsRouter } from './routes/enrollments.routes.js';
import { healthRouter } from './routes/health.routes.js';

const app = express();

// The API sits behind Nginx, so the client address arrives in X-Forwarded-For.
// Trusting exactly one proxy hop keeps rate limiting keyed on the real client
// without letting a client spoof the header.
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security response headers (HSTS, X-Content-Type-Options, frame-ancestors...).
app.use(helmet({ contentSecurityPolicy: false })); // CSP is set at the Nginx edge.

// Same-origin by default: the browser talks to Nginx, which proxies to the API,
// so no cross-origin access is required. An explicit allow-list can be supplied
// for local development against a separate dev server.
const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins.length ? allowedOrigins : false }));

app.use(express.json({ limit: '32kb' }));   // bound the request body
app.use(pinoHttp({ logger }));

// Baseline rate limit across the whole API.
app.use(
  rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: config.rateLimit.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  })
);

app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/courses', coursesRouter);
app.use('/api/enrollments', enrollmentsRouter);

app.use((_req, res) => res.status(404).json({ error: 'not found' }));

// Central error handler. Internal details are logged but never returned to the
// client, so a stack trace cannot leak through the API.
app.use((err, req, res, _next) => {
  req.log?.error({ err }, 'unhandled request error');
  res.status(500).json({ error: 'internal server error' });
});

const server = app.listen(config.port, '0.0.0.0', async () => {
  await initCache();
  logger.info({ port: config.port, env: config.env }, 'student service api listening');
});

// Graceful shutdown: finish in-flight requests, then release the pool and
// cache. Without this, scaling in or redeploying drops live requests.
async function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  server.close(async () => {
    await closeCache().catch(() => {});
    await closePool().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
