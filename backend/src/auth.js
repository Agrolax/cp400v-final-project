// Authentication and authorisation.
//
// Passwords are stored only as bcrypt hashes. Sessions are stateless JWTs so
// that any backend replica can serve any request - a prerequisite for the
// horizontal scaling described in the design.
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';

export function hashPassword(plaintext) {
  return bcrypt.hash(plaintext, config.auth.bcryptRounds);
}

export function verifyPassword(plaintext, hash) {
  return bcrypt.compare(plaintext, hash);
}

export function issueToken(student) {
  return jwt.sign(
    { sub: String(student.id), role: student.role, sn: student.student_number },
    config.auth.jwtSecret,
    { expiresIn: config.auth.tokenTtl, issuer: 'cp400v-student-service' }
  );
}

/** Express middleware: rejects the request unless a valid bearer token is sent. */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'authentication required' });
  }

  try {
    const payload = jwt.verify(token, config.auth.jwtSecret, {
      issuer: 'cp400v-student-service',
    });
    req.user = { id: Number(payload.sub), role: payload.role, studentNumber: payload.sn };
    return next();
  } catch {
    return res.status(401).json({ error: 'invalid or expired token' });
  }
}

/** Express middleware factory: role-based authorisation. */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'insufficient privileges' });
    }
    return next();
  };
}
