// PostgreSQL access layer.
//
// Every query in this file is parameterised ($1, $2, ...). The application
// never concatenates user input into SQL, which is the control for injection
// discussed in the security analysis.
import pg from 'pg';
import { config } from './config.js';
import { logger } from './logger.js';

export const pool = new pg.Pool(config.db);

pool.on('error', (err) => {
  // An idle client error must not crash the process; the pool will replace it.
  logger.error({ err }, 'unexpected idle postgres client error');
});

export async function query(text, params) {
  const started = Date.now();
  const result = await pool.query(text, params);
  const durationMs = Date.now() - started;
  if (durationMs > 250) {
    logger.warn({ durationMs, rows: result.rowCount }, 'slow query');
  }
  return result;
}

/**
 * Run a set of statements inside a single transaction. Used by the enrollment
 * endpoint so that the seat check and the insert cannot interleave with a
 * competing request.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Readiness probe: the API is only "ready" when the database answers. */
export async function checkDatabase() {
  const { rows } = await pool.query('SELECT 1 AS ok');
  return rows[0]?.ok === 1;
}

export async function writeAudit({ actorId = null, action, detail = null, sourceIp = null }) {
  try {
    await query(
      `INSERT INTO audit_log (actor_id, action, detail, source_ip)
       VALUES ($1, $2, $3, $4)`,
      [actorId, action, detail, sourceIp]
    );
  } catch (err) {
    // Auditing must never break the user-facing request, but the failure
    // itself is logged so it is visible in monitoring.
    logger.error({ err, action }, 'failed to write audit record');
  }
}

export async function closePool() {
  await pool.end();
}
