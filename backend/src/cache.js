// Redis cache in front of the course catalogue.
//
// This implements the textbook caching pattern at prototype scale. The cache is
// deliberately optional: if Redis is unavailable the application degrades to
// reading the database directly rather than failing, which is the behaviour
// argued for in the failure analysis.
import { createClient } from 'redis';
import { config } from './config.js';
import { logger } from './logger.js';

let client = null;
let healthy = false;

export async function initCache() {
  if (!config.redis.enabled) {
    logger.warn('cache disabled by configuration');
    return;
  }
  client = createClient({
    url: config.redis.url,
    socket: { reconnectStrategy: (retries) => Math.min(retries * 200, 5_000) },
  });
  client.on('error', (err) => {
    if (healthy) logger.error({ err: err.message }, 'redis connection error');
    healthy = false;
  });
  client.on('ready', () => {
    healthy = true;
    logger.info('cache connected');
  });
  try {
    await client.connect();
  } catch (err) {
    logger.error({ err: err.message }, 'cache unavailable at startup - continuing without it');
  }
}

export function cacheHealthy() {
  return healthy;
}

export async function cacheGet(key) {
  if (!healthy) return null;
  try {
    const raw = await client.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    logger.warn({ err: err.message, key }, 'cache read failed');
    return null;
  }
}

export async function cacheSet(key, value, ttlSeconds = config.redis.catalogueTtl) {
  if (!healthy) return;
  try {
    await client.set(key, JSON.stringify(value), { EX: ttlSeconds });
  } catch (err) {
    logger.warn({ err: err.message, key }, 'cache write failed');
  }
}

/** Invalidate catalogue keys after a write that changes seat counts. */
export async function cacheInvalidatePrefix(prefix) {
  if (!healthy) return;
  try {
    for await (const key of client.scanIterator({ MATCH: `${prefix}*`, COUNT: 100 })) {
      await client.del(key);
    }
  } catch (err) {
    logger.warn({ err: err.message, prefix }, 'cache invalidation failed');
  }
}

export async function closeCache() {
  if (client && client.isOpen) await client.quit();
}
