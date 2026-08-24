-- =========================================================
-- root — database/schema.sql
-- Phase 2: Complete relational schema.
--
-- Engine : InnoDB (all tables)
-- Charset: utf8mb4 / utf8mb4_unicode_ci
-- Notes  : Designed to be re-runnable on a fresh MySQL 8+ install.
--          Uses DROP TABLE IF EXISTS for development convenience.
-- =========================================================

CREATE DATABASE IF NOT EXISTS intelliclass;
USE intelliclass;
-- ---------------------------------------------------------
-- Drop in reverse dependency order so re-runs stay clean.
-- ---------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS announcements;
DROP TABLE IF EXISTS timetable;
DROP TABLE IF EXISTS classrooms;
DROP TABLE IF EXISTS marks;
DROP TABLE IF EXISTS submissions;
DROP TABLE IF EXISTS assignments;
DROP TABLE IF EXISTS attendance;
DROP TABLE IF EXISTS enrollments;
DROP TABLE IF EXISTS courses;
DROP TABLE IF EXISTS faculty;
DROP TABLE IF EXISTS students;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- =========================================================
-- 1. users
--    Central identity table for students, faculty, admins.
-- =========================================================
CREATE TABLE users (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username        VARCHAR(50)  NOT NULL,
    email           VARCHAR(150) NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    role            VARCHAR(20)  NOT NULL DEFAULT 'student'
                    COMMENT 'student | faculty | admin',
    first_name      VARCHAR(60)  NOT NULL,
    last_name       VARCHAR(60)  NOT NULL,
    phone           VARCHAR(20)  NULL,
    profile_image   VARCHAR(255) NULL,
    is_active       TINYINT(1)   NOT NULL DEFAULT 1,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                                           ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_username (username),
    UNIQUE KEY uq_users_email    (email),
    KEY idx_users_role (role),
    CONSTRAINT chk_users_role CHECK (role IN ('student', 'faculty', 'admin'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 2. students
--    Academic profile linked to a user (role='student').
-- =========================================================
CREATE TABLE students (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id         BIGINT UNSIGNED NOT NULL,
    student_id      VARCHAR(30)  NOT NULL COMMENT 'Official registration number',
    department      VARCHAR(80)  NOT NULL,
    program         VARCHAR(80)  NOT NULL,
    semester        TINYINT UNSIGNED NOT NULL,
    section         VARCHAR(10)  NULL,
    admission_year  YEAR NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                                           ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_students_user_id   (user_id),
    UNIQUE KEY uq_students_student_id (student_id),
    KEY idx_students_department (department),
    KEY idx_students_program    (program),
    CONSTRAINT fk_students_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_students_semester CHECK (semester BETWEEN 1 AND 12)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 3. faculty
--    Faculty profile linked to a user (role='faculty').
-- =========================================================
CREATE TABLE faculty (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id         BIGINT UNSIGNED NOT NULL,
    faculty_id      VARCHAR(30)  NOT NULL COMMENT 'Official employee number',
    department      VARCHAR(80)  NOT NULL,
    designation     VARCHAR(80)  NULL,
    specialization  VARCHAR(120) NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                                           ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_faculty_user_id   (user_id),
    UNIQUE KEY uq_faculty_faculty_id (faculty_id),
    KEY idx_faculty_department (department),
    CONSTRAINT fk_faculty_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 4. courses
--    A course is taught by one faculty member.
-- =========================================================
CREATE TABLE courses (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    course_code  VARCHAR(20)  NOT NULL,
    course_name  VARCHAR(150) NOT NULL,
    description  TEXT NULL,
    credits      DECIMAL(4,1) NOT NULL DEFAULT 1.0,
    department   VARCHAR(80)  NOT NULL,
    semester     TINYINT UNSIGNED NOT NULL,
    section      VARCHAR(10)  NULL,
    faculty_id   BIGINT UNSIGNED NOT NULL,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                                          ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_courses_code (course_code),
    KEY idx_courses_faculty_id (faculty_id),
    KEY idx_courses_department (department),
    KEY idx_courses_semester   (semester),
    CONSTRAINT fk_courses_faculty
        FOREIGN KEY (faculty_id) REFERENCES faculty(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_courses_credits   CHECK (credits > 0),
    CONSTRAINT chk_courses_semester_t CHECK (semester BETWEEN 1 AND 12)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 5. enrollments
--    Many-to-many between students and courses.
-- =========================================================
CREATE TABLE enrollments (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id   BIGINT UNSIGNED NOT NULL,
    course_id    BIGINT UNSIGNED NOT NULL,
    enrolled_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status       VARCHAR(20)  NOT NULL DEFAULT 'active'
                 COMMENT 'active | completed | dropped',
    PRIMARY KEY (id),
    UNIQUE KEY uq_enrollments_student_course (student_id, course_id),
    KEY idx_enrollments_course (course_id),
    KEY idx_enrollments_status (status),
    CONSTRAINT fk_enrollments_student
        FOREIGN KEY (student_id) REFERENCES students(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_enrollments_course
        FOREIGN KEY (course_id) REFERENCES courses(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_enrollments_status CHECK (status IN ('active','completed','dropped'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 6. attendance
--    Per-date attendance for a student in a course.
-- =========================================================
CREATE TABLE attendance (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id      BIGINT UNSIGNED NOT NULL,
    course_id       BIGINT UNSIGNED NOT NULL,
    attendance_date DATE NOT NULL,
    status          VARCHAR(15) NOT NULL DEFAULT 'present'
                    COMMENT 'present | absent | late',
    remarks         VARCHAR(255) NULL,
    created_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_attendance_student_course_date (student_id, course_id, attendance_date),
    KEY idx_attendance_course (course_id),
    KEY idx_attendance_date   (attendance_date),
    KEY idx_attendance_status (status),
    CONSTRAINT fk_attendance_student
        FOREIGN KEY (student_id) REFERENCES students(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_attendance_course
        FOREIGN KEY (course_id) REFERENCES courses(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_attendance_status CHECK (status IN ('present','absent','late'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 7. assignments
--    A course has many assignments; created by faculty.
-- =========================================================
CREATE TABLE assignments (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    course_id    BIGINT UNSIGNED NOT NULL,
    title        VARCHAR(200) NOT NULL,
    description  TEXT NULL,
    due_date     DATETIME NOT NULL,
    max_marks    DECIMAL(6,2) NOT NULL,
    created_by   BIGINT UNSIGNED NOT NULL COMMENT 'faculty.user_id or users.id',
    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
                                          ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_assignments_course  (course_id),
    KEY idx_assignments_due     (due_date),
    KEY idx_assignments_creator (created_by),
    CONSTRAINT fk_assignments_course
        FOREIGN KEY (course_id) REFERENCES courses(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_assignments_creator
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_assignments_max_marks CHECK (max_marks > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 8. submissions
--    One submission per student per assignment (no versioning).
-- =========================================================
CREATE TABLE submissions (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    assignment_id   BIGINT UNSIGNED NOT NULL,
    student_id      BIGINT UNSIGNED NOT NULL,
    submission_text TEXT NULL,
    file_path       VARCHAR(255) NULL,
    submitted_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status          VARCHAR(20)  NOT NULL DEFAULT 'submitted'
                    COMMENT 'pending | submitted | late | graded',
    marks           DECIMAL(6,2) NULL,
    feedback        TEXT NULL,
    updated_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
                                           ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_submissions_student_assignment (student_id, assignment_id),
    KEY idx_submissions_assignment (assignment_id),
    KEY idx_submissions_status     (status),
    CONSTRAINT fk_submissions_assignment
        FOREIGN KEY (assignment_id) REFERENCES assignments(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_submissions_student
        FOREIGN KEY (student_id) REFERENCES students(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_submissions_status CHECK (status IN ('pending','submitted','late','graded'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 9. marks
--    Multiple assessment rows per student per course.
-- =========================================================
CREATE TABLE marks (
    id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id       BIGINT UNSIGNED NOT NULL,
    course_id       BIGINT UNSIGNED NOT NULL,
    assessment_type VARCHAR(30) NOT NULL
                     COMMENT 'internal | assignment | model_exam | final | other',
    assessment_name VARCHAR(150) NOT NULL,
    marks_obtained  DECIMAL(6,2) NOT NULL,
    max_marks       DECIMAL(6,2) NOT NULL,
    remarks         VARCHAR(255) NULL,
    created_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
                                           ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_marks_student (student_id),
    KEY idx_marks_course  (course_id),
    KEY idx_marks_type     (assessment_type),
    CONSTRAINT fk_marks_student
        FOREIGN KEY (student_id) REFERENCES students(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_marks_course
        FOREIGN KEY (course_id) REFERENCES courses(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_marks_type        CHECK (assessment_type IN ('internal','assignment','model_exam','final','other')),
    CONSTRAINT chk_marks_max         CHECK (max_marks > 0),
    CONSTRAINT chk_marks_obtained    CHECK (marks_obtained >= 0),
    CONSTRAINT chk_marks_range       CHECK (marks_obtained <= max_marks)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 10. classrooms
-- =========================================================
CREATE TABLE classrooms (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    room_number VARCHAR(30) NOT NULL,
    building   VARCHAR(80) NOT NULL,
    floor      TINYINT NOT NULL,
    capacity   INT UNSIGNED NOT NULL,
    room_type  VARCHAR(30) NOT NULL DEFAULT 'classroom'
               COMMENT 'classroom | lab | seminar_hall',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                                        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_classrooms_room (room_number, building),
    KEY idx_classrooms_type (room_type),
    CONSTRAINT chk_classrooms_capacity CHECK (capacity > 0),
    CONSTRAINT chk_classrooms_floor    CHECK (floor >= -5 AND floor <= 50),
    CONSTRAINT chk_classrooms_type    CHECK (room_type IN ('classroom','lab','seminar_hall'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 11. timetable
--     Weekly recurring slots for a course in a classroom.
-- =========================================================
CREATE TABLE timetable (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    course_id     BIGINT UNSIGNED NOT NULL,
    classroom_id  BIGINT UNSIGNED NOT NULL,
    day_of_week   TINYINT NOT NULL
                  COMMENT '1=Mon ... 6=Sat',
    start_time    TIME NOT NULL,
    end_time      TIME NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                                        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_timetable_slot (classroom_id, day_of_week, start_time),
    UNIQUE KEY uq_timetable_course_slot (course_id, day_of_week, start_time),
    KEY idx_timetable_course   (course_id),
    KEY idx_timetable_classroom (classroom_id),
    KEY idx_timetable_day      (day_of_week),
    CONSTRAINT fk_timetable_course
        FOREIGN KEY (course_id) REFERENCES courses(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_timetable_classroom
        FOREIGN KEY (classroom_id) REFERENCES classrooms(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_timetable_day   CHECK (day_of_week BETWEEN 1 AND 6),
    CONSTRAINT chk_timetable_times CHECK (end_time > start_time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 12. announcements
--     Global, course-specific, or role-specific.
-- =========================================================
CREATE TABLE announcements (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title        VARCHAR(200) NOT NULL,
    content      TEXT NOT NULL,
    created_by   BIGINT UNSIGNED NOT NULL,
    course_id    BIGINT UNSIGNED NULL,
    target_role  VARCHAR(20) NULL
                 COMMENT 'student | faculty | admin | NULL = all',
    published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at   TIMESTAMP NULL,
    is_active    TINYINT(1) NOT NULL DEFAULT 1,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                                         ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_announcements_course  (course_id),
    KEY idx_announcements_creator (created_by),
    KEY idx_announcements_role    (target_role),
    KEY idx_announcements_active  (is_active),
    CONSTRAINT fk_announcements_creator
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_announcements_course
        FOREIGN KEY (course_id) REFERENCES courses(id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_announcements_role CHECK (
        target_role IS NULL OR target_role IN ('student','faculty','admin')
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =========================================================
-- 13. messages
--     Direct student <-> faculty (or admin) messaging.
-- =========================================================
CREATE TABLE messages (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    sender_id   BIGINT UNSIGNED NOT NULL,
    receiver_id BIGINT UNSIGNED NOT NULL,
    subject     VARCHAR(200) NOT NULL,
    message     TEXT NOT NULL,
    is_read     TINYINT(1) NOT NULL DEFAULT 0,
    sent_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_messages_sender   (sender_id),
    KEY idx_messages_receiver (receiver_id),
    KEY idx_messages_read     (is_read),
    KEY idx_messages_thread   (sender_id, receiver_id),
    CONSTRAINT fk_messages_sender
        FOREIGN KEY (sender_id) REFERENCES users(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_messages_receiver
        FOREIGN KEY (receiver_id) REFERENCES users(id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------
-- Trigger: prevent a user from messaging themselves.
-- MariaDB does not allow column references in table-level
-- CHECK clauses, so we enforce this rule via a BEFORE INSERT
-- trigger instead.
-- ---------------------------------------------------------
DELIMITER //
CREATE TRIGGER trg_messages_no_self_insert
BEFORE INSERT ON messages
FOR EACH ROW
BEGIN
    IF NEW.sender_id = NEW.receiver_id THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Sender and receiver cannot be the same user';
    END IF;
END//
CREATE TRIGGER trg_messages_no_self_update
BEFORE UPDATE ON messages
FOR EACH ROW
BEGIN
    IF NEW.sender_id = NEW.receiver_id THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Sender and receiver cannot be the same user';
    END IF;
END//
DELIMITER ;

-- =========================================================
-- End of schema
-- =========================================================
