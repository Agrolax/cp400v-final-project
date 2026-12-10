// /api/enrollments - the write path of the prototype.
//
// This is where persistence, transactions, authorisation and cache
// invalidation all meet, so it is the endpoint worth demonstrating on video.
import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction, writeAudit } from '../db.js';
import { cacheInvalidatePrefix } from '../cache.js';
import { requireAuth, requireRole } from '../auth.js';
import { logger } from '../logger.js';

export const enrollmentsRouter = Router();

/** A student's own schedule. An advisor may request any student's schedule. */
enrollmentsRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT e.id, e.status, e.grade, e.enrolled_at,
              c.code, c.title, c.credits, c.term, c.instructor, c.schedule
         FROM enrollments e
         JOIN courses c ON c.id = e.course_id
        WHERE e.student_id = $1
        ORDER BY c.code`,
      [req.user.id]
    );
    return res.json({ count: rows.length, enrollments: rows });
  } catch (err) {
    return next(err);
  }
});

const enrollSchema = z.object({
  courseCode: z.string().regex(/^[A-Za-z]{2,4}[0-9]{3}[A-Za-z]?$/),
});

enrollmentsRouter.post('/', requireAuth, requireRole('student'), async (req, res, next) => {
  const parsed = enrollSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'a valid courseCode is required' });
  }
  const courseCode = parsed.data.courseCode.toUpperCase();

  try {
    const result = await withTransaction(async (client) => {
      // SELECT ... FOR UPDATE takes a row lock on the course for the life of
      // the transaction. Two simultaneous requests for the last seat are
      // therefore serialised, and the second one sees the updated count.
      const course = await client.query(
        `SELECT id, code, capacity FROM courses WHERE code = $1 FOR UPDATE`,
        [courseCode]
      );
      if (!course.rows[0]) {
        return { status: 404, body: { error: 'course not found' } };
      }
      const { id: courseId, capacity } = course.rows[0];

      const taken = await client.query(
        `SELECT COUNT(*)::int AS n FROM enrollments
          WHERE course_id = $1 AND status = 'enrolled'`,
        [courseId]
      );
      if (taken.rows[0].n >= capacity) {
        return {
          status: 409,
          body: { error: `${courseCode} is full`, seatsAvailable: 0 },
        };
      }

      const existing = await client.query(
        `SELECT id, status FROM enrollments WHERE student_id = $1 AND course_id = $2`,
        [req.user.id, courseId]
      );

      if (existing.rows[0]) {
        if (existing.rows[0].status === 'enrolled') {
          return { status: 409, body: { error: `already enrolled in ${courseCode}` } };
        }
        // Re-enrolling after a drop reuses the row.
        await client.query(
          `UPDATE enrollments SET status = 'enrolled', enrolled_at = now() WHERE id = $1`,
          [existing.rows[0].id]
        );
      } else {
        await client.query(
          `INSERT INTO enrollments (student_id, course_id, status)
           VALUES ($1, $2, 'enrolled')`,
          [req.user.id, courseId]
        );
      }

      return {
        status: 201,
        body: { message: `enrolled in ${courseCode}`, seatsAvailable: capacity - taken.rows[0].n - 1 },
      };
    });

    if (result.status === 201) {
      // Seat counts changed, so every cached catalogue page is now stale.
      await cacheInvalidatePrefix('catalogue:');
      await writeAudit({
        actorId: req.user.id,
        action: 'enrollment.created',
        detail: courseCode,
        sourceIp: req.ip,
      });
      logger.info({ studentId: req.user.id, courseCode }, 'enrollment created');
    }

    return res.status(result.status).json(result.body);
  } catch (err) {
    return next(err);
  }
});

enrollmentsRouter.delete('/:courseCode', requireAuth, requireRole('student'), async (req, res, next) => {
  const parsed = enrollSchema.safeParse({ courseCode: req.params.courseCode });
  if (!parsed.success) {
    return res.status(400).json({ error: 'a valid courseCode is required' });
  }
  const courseCode = parsed.data.courseCode.toUpperCase();

  try {
    const { rowCount } = await query(
      `UPDATE enrollments e
          SET status = 'dropped'
         FROM courses c
        WHERE c.id = e.course_id
          AND c.code = $1
          AND e.student_id = $2
          AND e.status = 'enrolled'`,
      [courseCode, req.user.id]
    );
    if (rowCount === 0) {
      return res.status(404).json({ error: `no active enrollment in ${courseCode}` });
    }
    await cacheInvalidatePrefix('catalogue:');
    await writeAudit({
      actorId: req.user.id,
      action: 'enrollment.dropped',
      detail: courseCode,
      sourceIp: req.ip,
    });
    return res.json({ message: `dropped ${courseCode}` });
  } catch (err) {
    return next(err);
  }
});

/**
 * Advisor-only roster view. Demonstrates role-based authorisation: a student
 * token receives 403 from this route even though it is authenticated.
 */
enrollmentsRouter.get('/roster/:courseCode', requireAuth, requireRole('advisor'), async (req, res, next) => {
  const parsed = enrollSchema.safeParse({ courseCode: req.params.courseCode });
  if (!parsed.success) {
    return res.status(400).json({ error: 'a valid courseCode is required' });
  }
  try {
    const { rows } = await query(
      `SELECT s.student_number, s.full_name, e.status, e.enrolled_at
         FROM enrollments e
         JOIN students s ON s.id = e.student_id
         JOIN courses  c ON c.id = e.course_id
        WHERE c.code = $1
        ORDER BY s.student_number`,
      [parsed.data.courseCode.toUpperCase()]
    );
    return res.json({ count: rows.length, roster: rows });
  } catch (err) {
    return next(err);
  }
});
