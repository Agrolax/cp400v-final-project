// Centralised configuration. Every value comes from the environment so that no
// secret is ever committed to the repository (Phase 4: secrets and credentials).
import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),

  db: {
    host: process.env.DB_HOST ?? 'db',
    port: Number(process.env.DB_PORT ?? 5432),
    database: required('DB_NAME'),
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    // Connection pooling is itself part of the design: it bounds the number of
    // database connections a scaled-out backend tier can open.
    max: Number(process.env.DB_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  },

  redis: {
    url: process.env.REDIS_URL ?? 'redis://cache:6379',
    // Cached course catalogue TTL, in seconds.
    catalogueTtl: Number(process.env.CACHE_TTL_SECONDS ?? 30),
    enabled: (process.env.CACHE_ENABLED ?? 'true') === 'true',
  },

  auth: {
    jwtSecret: required('JWT_SECRET'),
    tokenTtl: process.env.JWT_TTL ?? '2h',
    bcryptRounds: Number(process.env.BCRYPT_ROUNDS ?? 12),
  },

  rateLimit: {
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000),
    max: Number(process.env.RATE_LIMIT_MAX ?? 120),
    loginMax: Number(process.env.RATE_LIMIT_LOGIN_MAX ?? 5),
  },
};
