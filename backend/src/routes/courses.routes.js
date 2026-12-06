// /api/courses - read-only course catalogue, served through the cache.
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { cacheGet, cacheSet } from '../cache.js';
import { requireAuth } from '../auth.js';

export const coursesRouter = Router();

const listSchema = z.object({
  term: z.string().regex(/^[0-9]{4}[FWS]$/).optional(),
  department: z.string().max(80).optional(),
  q: z.string().max(80).optional(),
});

coursesRouter.get('/', requireAuth, async (req, res, next) => {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid query parameters' });
  }
  const { term, department, q } = parsed.data;

  // Cache key includes the filters so different searches do not collide.
  const cacheKey = `catalogue:${term ?? '*'}:${department ?? '*'}:${q ?? '*'}`;

  try {
    const cached = await cacheGet(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json(cached);
    }

    const conditions = [];
    const params = [];
    if (term)       { params.push(term);                conditions.push(`term = $${params.length}`); }
    if (department) { params.push(department);           conditions.push(`department = $${params.length}`); }
    if (q)          { params.push(`%${q}%`);             conditions.push(`(code ILIKE $${params.length} OR title ILIKE $${params.length})`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await query(
      `SELECT id, code, title, department, credits, term, instructor, schedule,
              capacity, enrolled_count, seats_available
         FROM course_availability
         ${where}
         ORDER BY code`,
      params
    );

    const payload = { count: rows.length, courses: rows };
    await cacheSet(cacheKey, payload);
    res.set('X-Cache', 'MISS');
    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

coursesRouter.get('/:code', requireAuth, async (req, res, next) => {
  const code = String(req.params.code).toUpperCase();
  if (!/^[A-Z]{2,4}[0-9]{3}[A-Z]?$/.test(code)) {
    return res.status(400).json({ error: 'invalid course code' });
  }
  try {
    const { rows } = await query(
      `SELECT id, code, title, department, credits, term, instructor, schedule,
              capacity, enrolled_count, seats_available
         FROM course_availability WHERE code = $1`,
      [code]
    );
    if (!rows[0]) return res.status(404).json({ error: 'course not found' });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});
