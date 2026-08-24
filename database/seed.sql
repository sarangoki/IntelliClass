-- =========================================================
-- root — database/seed.sql
-- Phase 3: Demo / development data with real bcrypt hashes.
--
-- Demo credentials (ALL accounts share the same demo password):
--   Email:    <name>@root.edu   (see below)
--   Password: Password123!
--
-- The bcrypt hash below corresponds to "Password123!".
-- Replace it with your own hash in production.
--
-- Run AFTER schema.sql has been applied.
-- =========================================================

USE intelliclass;

SET FOREIGN_KEY_CHECKS = 0;

TRUNCATE TABLE messages;
TRUNCATE TABLE announcements;
TRUNCATE TABLE timetable;
TRUNCATE TABLE classrooms;
TRUNCATE TABLE marks;
TRUNCATE TABLE submissions;
TRUNCATE TABLE assignments;
TRUNCATE TABLE attendance;
TRUNCATE TABLE enrollments;
TRUNCATE TABLE courses;
TRUNCATE TABLE faculty;
TRUNCATE TABLE students;
TRUNCATE TABLE users;

SET FOREIGN_KEY_CHECKS = 1;

-- bcrypt hash of "Password123!" (cost factor 10)
-- $2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy

-- ---------------------------------------------------------
-- 1. USERS  (1 admin, 2 faculty, 5 students, 1 inactive student)
-- ---------------------------------------------------------
INSERT INTO users (id, username, email, password_hash, role, first_name, last_name, phone, is_active) VALUES
    (1,  'admin01',     'admin@root.edu',          '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'admin',   'System',   'Admin',    '+15550001', 1),
    (2,  'faculty01',   'alice.faculty@root.edu',  '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'faculty', 'Alice',    'Johnson',  '+15550002', 1),
    (3,  'faculty02',   'bob.faculty@root.edu',    '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'faculty', 'Bob',      'Smith',    '+15550003', 1),
    (4,  'student01',   'sara.student@root.edu',   '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'student', 'Sara',     'Lee',      '+15550004', 1),
    (5,  'student02',   'omar.student@root.edu',   '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'student', 'Omar',     'Garcia',   '+15550005', 1),
    (6,  'student03',   'priya.student@root.edu',  '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'student', 'Priya',    'Patel',    '+15550006', 1),
    (7,  'student04',   'liam.student@root.edu',   '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'student', 'Liam',     'Brown',    '+15550007', 1),
    (8,  'student05',   'emma.student@root.edu',   '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'student', 'Emma',     'Wilson',   '+15550008', 1),
    (9,  'student06',   'inactive.student@root.edu', '$2b$10$IvEbY0UrN.R/YTzGKcYXwO6jRYQ/v6ndWUTKqp71hsWqtj1niQNdy', 'student', 'Inactive', 'User',     '+15550009', 0);

-- ---------------------------------------------------------
-- 2. STUDENTS  (linked to users 4..8)
-- ---------------------------------------------------------
INSERT INTO students (id, user_id, student_id, department, program, semester, section, admission_year) VALUES
    (1, 4, 'STU2021001', 'Computer Science', 'B.Tech CSE', 5, 'A', 2021),
    (2, 5, 'STU2021002', 'Computer Science', 'B.Tech CSE', 5, 'A', 2021),
    (3, 6, 'STU2021003', 'Electronics',      'B.Tech ECE', 5, 'B', 2021),
    (4, 7, 'STU2021004', 'Computer Science', 'B.Tech CSE', 5, 'A', 2021),
    (5, 8, 'STU2021005', 'Information Tech',  'B.Tech IT',  3, 'C', 2022);

-- ---------------------------------------------------------
-- 3. FACULTY  (linked to users 2..3)
-- ---------------------------------------------------------
INSERT INTO faculty (id, user_id, faculty_id, department, designation, specialization) VALUES
    (1, 2, 'FAC2020001', 'Computer Science', 'Associate Professor', 'Algorithms & Data Structures'),
    (2, 3, 'FAC2020002', 'Computer Science', 'Assistant Professor', 'Database Systems');

-- ---------------------------------------------------------
-- 4. COURSES  (3 courses)
-- ---------------------------------------------------------
INSERT INTO courses (id, course_code, course_name, description, credits, department, semester, section, faculty_id) VALUES
    (1, 'CS501', 'Advanced Data Structures', 'Trees, graphs, advanced algorithms and complexity analysis.', 4.0, 'Computer Science', 5, 'A', 1),
    (2, 'CS502', 'Database Management Systems', 'Relational design, SQL, transactions, indexing and optimization.', 4.0, 'Computer Science', 5, 'A', 2),
    (3, 'CS503', 'Operating Systems', 'Processes, threads, memory, file systems and concurrency.', 3.0, 'Computer Science', 5, 'A', 1);

-- ---------------------------------------------------------
-- 5. ENROLLMENTS
-- ---------------------------------------------------------
INSERT INTO enrollments (student_id, course_id, status) VALUES
    (1, 1, 'active'),
    (1, 2, 'active'),
    (1, 3, 'active'),
    (2, 1, 'active'),
    (2, 2, 'active'),
    (3, 2, 'active'),
    (3, 3, 'active'),
    (4, 1, 'active'),
    (4, 3, 'active'),
    (5, 2, 'active');

-- ---------------------------------------------------------
-- 6. ATTENDANCE  (a few records)
-- ---------------------------------------------------------
INSERT INTO attendance (student_id, course_id, attendance_date, status, remarks) VALUES
    (1, 1, '2025-01-06', 'present', NULL),
    (1, 1, '2025-01-08', 'present', NULL),
    (1, 1, '2025-01-10', 'late',    'Arrived 10 min late'),
    (2, 1, '2025-01-06', 'present', NULL),
    (2, 1, '2025-01-08', 'absent',  'Medical leave'),
    (3, 2, '2025-01-07', 'present', NULL),
    (4, 1, '2025-01-06', 'present', NULL);

-- ---------------------------------------------------------
-- 7. ASSIGNMENTS
-- ---------------------------------------------------------
INSERT INTO assignments (id, course_id, title, description, due_date, max_marks, created_by) VALUES
    (1, 1, 'Assignment 1 — Graph Traversals', 'Implement BFS and DFS for a weighted graph.',     '2025-02-15 23:59:00', 100.00, 2),
    (2, 2, 'Assignment 1 — Schema Design',    'Design a normalized schema for a library system.', '2025-02-20 23:59:00', 100.00, 3),
    (3, 2, 'Assignment 2 — SQL Queries',      'Write advanced SQL queries on the provided dataset.', '2025-03-01 23:59:00', 50.00,  3);

-- ---------------------------------------------------------
-- 8. SUBMISSIONS
-- ---------------------------------------------------------
INSERT INTO submissions (assignment_id, student_id, submission_text, file_path, status, marks, feedback) VALUES
    (1, 1, 'BFS/DFS implementation attached.',      'uploads/a1_s1.pdf', 'graded',    92.00, 'Good work, edge cases handled well.'),
    (1, 2, 'Implementation with comments.',         'uploads/a1_s2.pdf', 'graded',    85.00, 'Solid implementation, minor optimization needed.'),
    (2, 1, 'ER diagram and schema attached.',       'uploads/a2_s1.pdf', 'submitted', NULL,  NULL),
    (2, 3, 'Schema for library system.',            'uploads/a2_s3.pdf', 'submitted', NULL,  NULL);

-- ---------------------------------------------------------
-- 9. MARKS  (rows instead of columns for assessments)
-- ---------------------------------------------------------
INSERT INTO marks (student_id, course_id, assessment_type, assessment_name, marks_obtained, max_marks, remarks) VALUES
    (1, 1, 'internal',    'Internal Test 1',    18.00, 20.00, 'Good performance'),
    (1, 1, 'assignment',  'Assignment 1',       92.00, 100.00, NULL),
    (1, 2, 'internal',    'Internal Test 1',    15.00, 20.00, NULL),
    (2, 1, 'internal',    'Internal Test 1',    17.00, 20.00, NULL),
    (2, 1, 'assignment',  'Assignment 1',       85.00, 100.00, NULL),
    (3, 2, 'internal',    'Internal Test 1',    19.00, 20.00, 'Excellent');

-- ---------------------------------------------------------
-- 10. CLASSROOMS  (2 rooms)
-- ---------------------------------------------------------
INSERT INTO classrooms (id, room_number, building, floor, capacity, room_type) VALUES
    (1, 'A101', 'Main Block',  1, 60, 'classroom'),
    (2, 'L201', 'Lab Block',   2, 40, 'lab');

-- ---------------------------------------------------------
-- 11. TIMETABLE  (Mon–Sat slots)
-- ---------------------------------------------------------
INSERT INTO timetable (course_id, classroom_id, day_of_week, start_time, end_time) VALUES
    (1, 1, 1, '09:00:00', '10:00:00'),  -- Mon 09:00–10:00
    (1, 1, 3, '09:00:00', '10:00:00'),  -- Wed 09:00–10:00
    (2, 1, 2, '10:00:00', '11:00:00'),  -- Tue 10:00–11:00
    (2, 1, 4, '10:00:00', '11:00:00'),  -- Thu 10:00–11:00
    (3, 2, 5, '14:00:00', '15:30:00');  -- Fri 14:00–15:30 (lab)

-- ---------------------------------------------------------
-- 12. ANNOUNCEMENTS
-- ---------------------------------------------------------
INSERT INTO announcements (title, content, created_by, course_id, target_role, is_active) VALUES
    ('Welcome to root',
     'Welcome to the root smart classroom platform. Please update your profile after first login.',
     1, NULL, NULL, 1),

    ('CS501 — Assignment 1 Released',
     'Assignment 1 on Graph Traversals is now live. Due Feb 15.',
     2, 1, 'student', 1),

    ('CS502 — Lab Session Rescheduled',
     'This week''s DB lab is moved to Friday 2 PM in Lab Block L201.',
     3, 2, 'student', 1),

    ('Faculty Meeting',
     'Monthly faculty review meeting on Friday at 4 PM in the seminar hall.',
     1, NULL, 'faculty', 1);

-- ---------------------------------------------------------
-- 13. MESSAGES
-- ---------------------------------------------------------
INSERT INTO messages (sender_id, receiver_id, subject, message, is_read) VALUES
    (4, 2, 'Question on Assignment 1',
     'Hello Professor, can I use a non-recursive DFS for the assignment?', 1),
    (2, 4, 'Re: Question on Assignment 1',
     'Yes, non-recursive DFS is acceptable. Make sure to handle disconnected components.', 1),
    (5, 3, 'Project Clarification',
     'Could you clarify the requirements for the schema design assignment?', 0);

-- =========================================================
-- End of seed data
-- =========================================================
