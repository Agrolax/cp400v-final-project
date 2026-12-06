// /api/health - liveness and readiness probes.
//
// The distinction matters for the design: a load balancer removes an instance
// from rotation when readiness fails, while an orchestrator restarts a
// container when liveness fails.
import { Router } from 'express';
import os from 'node:os';
import { checkDatabase } from '../db.js';
import { cacheHealthy } from '../cache.js';

export const healthRouter = Router();

const startedAt = Date.now();

// Liveness: is the process itself running? Deliberately does not touch
// dependencies, so a database outage does not cause a restart loop.
healthRouter.get('/live', (_req, res) => {
  res.json({ status: 'alive', uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) });
});

// Readiness: can this instance actually serve traffic?
healthRouter.get('/ready', async (_req, res) => {
  const checks = { database: false, cache: cacheHealthy() };
  try {
    checks.database = await checkDatabase();
  } catch {
    checks.database = false;
  }
  // The cache is a performance optimisation, not a dependency, so a cold cache
  // does not make the instance unready.
  const ready = checks.database;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not-ready', checks });
});

// Identifies which replica answered. Used in the video to show the load
// balancer distributing requests across scaled-out backend containers.
healthRouter.get('/whoami', (_req, res) => {
  res.json({ instance: os.hostname(), pid: process.pid });
});
