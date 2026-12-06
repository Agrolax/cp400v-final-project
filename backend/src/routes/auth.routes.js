// /api/auth - login and current-user endpoints.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query, writeAudit } from '../db.js';
import { randomBytes } from 'node:crypto';
import { hashPassword, issueToken, requireAuth, verifyPassword } from '../auth.js';
import { config } from '../config.js';
import { logger } from '../logger.js';

export const authRouter = Router();

// A real bcrypt hash of a random value, computed once at startup. It is
// compared against when the submitted identifier matches no account, so a
// request for an unknown user costs the same time as one for a known user.
const DUMMY_HASH = await hashPassword(randomBytes(24).toString('hex'));

// A tighter limit on login than on the rest of the API: this is the control
// against credential-stuffing and brute force discussed in Phase 4.
const loginLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.loginMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'too many login attempts, please wait and try again' },
});

const loginSchema = z.object({
  identifier: z.string().min(3).max(254),   // student number or email
  password: z.string().min(8).max(200),
});

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid credentials payload' });
  }
  const { identifier, password } = parsed.data;

  try {
    const { rows } = await query(
      `SELECT id, student_number, email, full_name, password_hash, role
         FROM students
        WHERE student_number = $1 OR lower(email) = lower($1)
        LIMIT 1`,
      [identifier]
    );

    const student = rows[0];
    // Always run a bcrypt comparison, even when no such account exists, so the
    // response time does not reveal whether an account is registered. The same
    // message is returned either way (no user enumeration).
    const ok = await verifyPassword(password, student?.password_hash ?? DUMMY_HASH);

    if (!student || !ok) {
      await writeAudit({
        action: 'login.failed',
        detail: `identifier=${identifier}`,
        sourceIp: req.ip,
      });
      logger.warn({ identifier }, 'failed login');
      return res.status(401).json({ error: 'invalid credentials' });
    }

    await writeAudit({
      actorId: student.id,
      action: 'login.success',
      sourceIp: req.ip,
    });

    return res.json({
      token: issueToken(student),
      user: {
        id: student.id,
        studentNumber: student.student_number,
        email: student.email,
        fullName: student.full_name,
        role: student.role,
      },
    });
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, student_number, email, full_name, role, created_at
         FROM students WHERE id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'account not found' });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});
