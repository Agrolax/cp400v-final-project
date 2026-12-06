// Structured JSON logging to stdout. In the proposed cloud architecture these
// lines are shipped to a managed log service; in the prototype they are
// collected by the Docker logging driver (`docker compose logs`).
import pino from 'pino';
import { config } from './config.js';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: 'student-service-api', env: config.env },
  // Never log credentials or tokens, even if they appear in a request body.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.password',
      'password',
      'password_hash',
      'token',
    ],
    censor: '[redacted]',
  },
});
