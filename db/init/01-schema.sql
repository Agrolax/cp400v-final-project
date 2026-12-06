-- CP400V Final Project - University Student Service Platform
-- Schema for the local prototype database (PostgreSQL)
--
-- NOTE: This script is executed automatically by the official postgres image
-- the first time the data volume is initialised (docker-entrypoint-initdb.d).

BEGIN;

CREATE TABLE IF NOT EXISTS students (
    id              SERIAL PRIMARY KEY,
    student_number  VARCHAR(16)  NOT NULL UNIQUE,
    email           VARCHAR(254) NOT NULL UNIQUE,
    full_name       VARCHAR(120) NOT NULL,
    password_hash   VARCHAR(100) NOT NULL,          -- bcrypt hash, never plaintext
    role            VARCHAR(16)  NOT NULL DEFAULT 'student'
                    CHECK (role IN ('student', 'advisor')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS courses (
    id            SERIAL PRIMARY KEY,
    code          VARCHAR(12)  NOT NULL UNIQUE,
    title         VARCHAR(160) NOT NULL,
    department    VARCHAR(80)  NOT NULL,
    credits       NUMERIC(3,2) NOT NULL DEFAULT 0.50,
    term          VARCHAR(16)  NOT NULL,
    capacity      INTEGER      NOT NULL CHECK (capacity > 0),
    instructor    VARCHAR(120) NOT NULL,
    schedule      VARCHAR(120) NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS enrollments (
    id          SERIAL PRIMARY KEY,
    student_id  INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    course_id   INTEGER NOT NULL REFERENCES courses(id)  ON DELETE CASCADE,
    status      VARCHAR(16) NOT NULL DEFAULT 'enrolled'
                CHECK (status IN ('enrolled', 'dropped', 'waitlisted')),
    grade       VARCHAR(4),
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (student_id, course_id)
);

-- Append-only audit trail. Demonstrates the "logging / monitoring" control
-- from Phase 4 inside the prototype itself.
CREATE TABLE IF NOT EXISTS audit_log (
    id          BIGSERIAL PRIMARY KEY,
    actor_id    INTEGER,
    action      VARCHAR(64) NOT NULL,
    detail      TEXT,
    source_ip   VARCHAR(45),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course  ON enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_courses_term        ON courses(term);
CREATE INDEX IF NOT EXISTS idx_audit_occurred      ON audit_log(occurred_at DESC);

-- Seats remaining, computed rather than stored, so it can never drift.
CREATE OR REPLACE VIEW course_availability AS
SELECT c.id,
       c.code,
       c.title,
       c.department,
       c.credits,
       c.term,
       c.instructor,
       c.schedule,
       c.capacity,
       COUNT(e.id) FILTER (WHERE e.status = 'enrolled') AS enrolled_count,
       c.capacity - COUNT(e.id) FILTER (WHERE e.status = 'enrolled') AS seats_available
FROM courses c
LEFT JOIN enrollments e ON e.course_id = c.id
GROUP BY c.id;

COMMIT;
