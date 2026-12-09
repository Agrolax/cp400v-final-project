-- CP400V Final Project - demonstration seed data.
--
-- The password hashes below are bcrypt hashes of the throwaway demo password
-- "DemoPass123!" and exist only so the marker can log in to the local
-- prototype. They are NOT credentials for any real system. See README.md.

BEGIN;

INSERT INTO students (student_number, email, full_name, password_hash, role) VALUES
  ('169045741', 'student.demo@mylaurier.ca', 'Safdar Shukur',
   '$2b$12$Z0dgmn/odNgzvQVkz/zQHO79FnZEekZzih6ClV19.0qHBnW16gmDC', 'student'),
  ('169045742', 'advisor.demo@wlu.ca',       'Demo Advisor',
   '$2b$12$Z0dgmn/odNgzvQVkz/zQHO79FnZEekZzih6ClV19.0qHBnW16gmDC', 'advisor')
ON CONFLICT (student_number) DO NOTHING;

INSERT INTO courses (code, title, department, credits, term, capacity, instructor, schedule) VALUES
  ('CP400V', 'Cloud Computing',                    'Physics & Computer Science', 0.50, '2026F', 40, 'Dr. A. Rahman',  'Tue 11:30-14:20'),
  ('CP386',  'Operating Systems',                  'Physics & Computer Science', 0.50, '2026F', 60, 'Dr. S. Patel',   'Mon/Wed 13:00-14:20'),
  ('CP421',  'Data Mining',                        'Physics & Computer Science', 0.50, '2026F', 35, 'Dr. L. Chen',    'Thu 09:00-11:50'),
  ('CP312',  'Algorithm Design and Analysis I',    'Physics & Computer Science', 0.50, '2026F', 80, 'Dr. M. Okafor',  'Tue/Thu 08:30-09:50'),
  ('MA122',  'Introductory Linear Algebra',        'Mathematics',                0.50, '2026F', 120,'Dr. R. Singh',   'Mon/Wed/Fri 10:30-11:20'),
  ('BU111',  'Understanding the Business Environment','Business',                0.50, '2026F', 3,  'Dr. K. Boyle',   'Fri 14:30-17:20')
ON CONFLICT (code) DO NOTHING;

-- One existing enrollment so the "My Schedule" view is not empty on first load.
INSERT INTO enrollments (student_id, course_id, status)
SELECT s.id, c.id, 'enrolled'
FROM students s, courses c
WHERE s.student_number = '169045741' AND c.code = 'CP400V'
ON CONFLICT (student_id, course_id) DO NOTHING;

-- BU111 is deliberately seeded near capacity (3 seats) so the capacity-limit
-- and race-condition handling can be demonstrated in the video.

COMMIT;
