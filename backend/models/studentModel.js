/**
 * IntelliClass — backend/models/studentModel.js
 * Data-access layer for the authenticated STUDENT.
 *
 * SECURITY:
 *   Every function takes a `userId` (the value from req.user.userId — the
 *   verified JWT identity) and resolves the student via the
 *   students.user_id relationship. No user-supplied student_id is ever
 *   trusted for scoping private data.
 *
 * All queries use parameterized SQL with `?` placeholders.
 */

const { pool } = require("../config/db");

/* =========================================================
 *  Core identity resolution
 * ========================================================= */

/**
 * Find the students-table row for the authenticated user.
 * @param {number} userId  - users.id (from JWT)
 * @returns {Promise<object|null>}  students row including user fields
 */
async function findStudentByUserId(userId) {
    const [rows] = await pool.execute(
        `SELECT s.id, s.student_id, s.department, s.program, s.semester,
                s.section, s.admission_year,
                u.id AS user_id, u.username, u.email, u.first_name, u.last_name,
                u.phone, u.profile_image
           FROM students s
           JOIN users u ON u.id = s.user_id
          WHERE s.user_id = ?
          LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
}

/* =========================================================
 *  Profile
 * ========================================================= */

async function getProfile(userId) {
    return findStudentByUserId(userId);
}

/* =========================================================
 *  Dashboard summary
 * ========================================================= */

/**
 * Aggregated dashboard counters in a single round-trip.
 *
 * @param {number} userId
 * @returns {Promise<object>}  { student, summary }
 */
async function getDashboardSummary(userId) {
    const student = await findStudentByUserId(userId);
    if (!student) return null;

    const conn = await pool.getConnection();
    try {
        // Total active enrollments for this student
        const [[courseRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM enrollments
              WHERE student_id = ? AND status = 'active'`,
            [student.id]
        );

        // Total assignments across enrolled courses
        const [[assignRow]] = await conn.execute(
            `SELECT COUNT(DISTINCT a.id) AS total
               FROM assignments a
               JOIN enrollments e
                 ON e.course_id = a.course_id
                AND e.status    = 'active'
                AND e.student_id = ?
              WHERE 1=1`,
            [student.id]
        );

        // Pending assignments = assignments with no submission from this student
        const [[pendingRow]] = await conn.execute(
            `SELECT COUNT(DISTINCT a.id) AS pending
               FROM assignments a
               JOIN enrollments e
                 ON e.course_id = a.course_id
                AND e.status    = 'active'
                AND e.student_id = ?
          LEFT JOIN submissions s
                 ON s.assignment_id = a.id
                AND s.student_id    = e.student_id
              WHERE s.id IS NULL`,
            [student.id]
        );

        // Attendance percentage across all enrolled courses
        const [[attRow]] = await conn.execute(
            `SELECT
                COUNT(*)                       AS total_classes,
                SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN status = 'late'    THEN 1 ELSE 0 END) AS late,
                SUM(CASE WHEN status = 'absent'  THEN 1 ELSE 0 END) AS absent
               FROM attendance
              WHERE student_id = ?`,
            [student.id]
        );

        // Average marks percentage (weighted equally across assessments)
        const [[marksRow]] = await conn.execute(
            `SELECT
                COUNT(*) AS total,
                AVG(marks_obtained / max_marks * 100) AS avg_percentage
               FROM marks
              WHERE student_id = ?`,
            [student.id]
        );

        // Unread announcements: global + student-targeted + enrolled-course-targeted.
        // Same visibility logic as getAnnouncements() — see that function for full rules.
        const [[annRow]] = await conn.execute(
            `SELECT COUNT(DISTINCT ann.id) AS total
               FROM announcements ann
          LEFT JOIN enrollments e
                 ON e.course_id = ann.course_id
                AND e.student_id = ?
                AND e.status    = 'active'
              WHERE ann.is_active = 1
                AND (ann.expires_at IS NULL OR ann.expires_at > NOW())
                AND (
                    (ann.course_id IS NULL AND ann.target_role IS NULL)
                    OR (ann.course_id IS NULL AND ann.target_role = 'student')
                    OR (ann.course_id IS NOT NULL AND e.id IS NOT NULL AND ann.target_role IS NULL)
                    OR (ann.course_id IS NOT NULL AND e.id IS NOT NULL AND ann.target_role = 'student')
                )`,
            [student.id]
        );

        const present = Number(attRow.present || 0);
        const totalClasses = Number(attRow.total_classes || 0);
        const attendancePct =
            totalClasses > 0
                ? Number(((present / totalClasses) * 100).toFixed(2))
                : null;

        return {
            student: {
                name: `${student.first_name} ${student.last_name}`.trim(),
                student_id: student.student_id,
                semester: student.semester,
                section: student.section,
                department: student.department,
            },
            summary: {
                courses: Number(courseRow.total || 0),
                assignments: Number(assignRow.total || 0),
                pending_assignments: Number(pendingRow.pending || 0),
                attendance_percentage: attendancePct,
                total_classes: totalClasses,
                present_classes: present,
                late_classes: Number(attRow.late || 0),
                absent_classes: Number(attRow.absent || 0),
                average_marks_percentage:
                    marksRow.avg_percentage != null
                        ? Number(Number(marksRow.avg_percentage).toFixed(2))
                        : null,
                total_assessments: Number(marksRow.total || 0),
                unread_announcements: Number(annRow.total || 0),
            },
        };
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  Enrolled courses
 * ========================================================= */

async function getEnrolledCourses(userId) {
    const [rows] = await pool.execute(
        `SELECT c.id, c.course_code, c.course_name, c.description, c.credits,
                c.department, c.semester, c.section,
                f.id AS faculty_id,
                u.first_name AS faculty_first_name,
                u.last_name  AS faculty_last_name,
                e.status AS enrollment_status,
                e.enrolled_at
           FROM enrollments e
           JOIN courses  c ON c.id = e.course_id
           JOIN faculty  f ON f.id = c.faculty_id
           JOIN users    u ON u.id = f.user_id
          WHERE e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
            AND e.status     = 'active'
          ORDER BY c.course_code ASC`,
        [userId]
    );
    return rows;
}

/**
 * Verify a course belongs to the student's enrolled set.
 * @returns {Promise<object|null>}  the course row if enrolled, else null
 */
async function findEnrolledCourse(userId, courseId) {
    const [rows] = await pool.execute(
        `SELECT c.id, c.course_code, c.course_name, c.description, c.credits,
                c.department, c.semester, c.section,
                f.id AS faculty_id,
                u.first_name AS faculty_first_name,
                u.last_name  AS faculty_last_name,
                e.status AS enrollment_status, e.enrolled_at
           FROM enrollments e
           JOIN courses  c ON c.id = e.course_id
           JOIN faculty  f ON f.id = c.faculty_id
           JOIN users    u ON u.id = f.user_id
          WHERE e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
            AND e.course_id  = ?
            AND e.status      = 'active'
          LIMIT 1`,
        [userId, courseId]
    );
    return rows[0] || null;
}

/* =========================================================
 *  Attendance
 * ========================================================= */

/**
 * Per-course attendance summary for the authenticated student.
 */
async function getAttendanceSummary(userId) {
    const [rows] = await pool.execute(
        `SELECT c.id AS course_id, c.course_code, c.course_name,
                COUNT(a.id) AS total_classes,
                SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN a.status = 'absent'  THEN 1 ELSE 0 END) AS absent,
                SUM(CASE WHEN a.status = 'late'    THEN 1 ELSE 0 END) AS late
           FROM enrollments e
           JOIN courses     c ON c.id = e.course_id
      LEFT JOIN attendance   a ON a.course_id  = e.course_id
                                 AND a.student_id = e.student_id
          WHERE e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
            AND e.status     = 'active'
       GROUP BY c.id, c.course_code, c.course_name
       ORDER BY c.course_code ASC`,
        [userId]
    );
    return rows;
}

/**
 * Per-course attendance history (newest first) — only if enrolled.
 */
async function getAttendanceHistory(userId, courseId) {
    const [rows] = await pool.execute(
        `SELECT a.id, a.attendance_date, a.status, a.remarks,
                c.course_code, c.course_name
           FROM attendance a
           JOIN courses    c ON c.id = a.course_id
           JOIN enrollments e
             ON e.course_id  = a.course_id
            AND e.student_id = a.student_id
            AND e.status      = 'active'
          WHERE a.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
            AND a.course_id  = ?
          ORDER BY a.attendance_date DESC, a.id DESC`,
        [userId, courseId]
    );
    return rows;
}

/* =========================================================
 *  Assignments
 * ========================================================= */

async function getAssignments(userId) {
    const [rows] = await pool.execute(
        `SELECT a.id, a.title, a.description, a.due_date, a.max_marks,
                a.created_at,
                c.id AS course_id, c.course_code, c.course_name,
                s.id AS submission_id, s.submitted_at, s.status AS submission_status,
                s.marks, s.feedback
           FROM assignments a
           JOIN courses      c ON c.id = a.course_id
           JOIN enrollments  e ON e.course_id = a.course_id
                              AND e.status      = 'active'
           LEFT JOIN submissions s
                  ON s.assignment_id = a.id
                 AND s.student_id    = e.student_id
          WHERE e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
       ORDER BY a.due_date DESC, a.id DESC`,
        [userId]
    );
    return rows;
}

async function getAssignmentDetail(userId, assignmentId) {
    const [rows] = await pool.execute(
        `SELECT a.id, a.title, a.description, a.due_date, a.max_marks,
                a.created_at,
                c.id AS course_id, c.course_code, c.course_name,
                c.description AS course_description,
                f.id AS faculty_id,
                u.first_name AS faculty_first_name,
                u.last_name  AS faculty_last_name,
                s.id AS submission_id, s.submission_text, s.submitted_at,
                s.status AS submission_status, s.marks, s.feedback
           FROM assignments a
           JOIN courses      c ON c.id = a.course_id
           JOIN faculty      f ON f.id = c.faculty_id
           JOIN users        u ON u.id = f.user_id
           JOIN enrollments  e ON e.course_id = a.course_id
                              AND e.status      = 'active'
      LEFT JOIN submissions s
                  ON s.assignment_id = a.id
                 AND s.student_id    = e.student_id
          WHERE a.id = ?
            AND e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
          LIMIT 1`,
        [assignmentId, userId]
    );
    return rows[0] || null;
}

/**
 * Insert or update a student's text submission.
 * Returns { isLate: boolean } so the caller can set the status.
 */
async function upsertSubmission(userId, assignmentId, { submissionText, isLate }) {
    const studentRow = await findStudentByUserId(userId);
    if (!studentRow) return null;

    const status = isLate ? "late" : "submitted";

    // First, try to update an existing submission (UNIQUE student+assignment).
    const [updateResult] = await pool.execute(
        `UPDATE submissions
            SET submission_text = ?, submitted_at = NOW(), status = ?,
                updated_at     = NOW()
          WHERE student_id    = ?
            AND assignment_id  = ?`,
        [submissionText, status, studentRow.id, assignmentId]
    );

    if (updateResult.affectedRows > 0) {
        return { updated: true, status, studentId: studentRow.id };
    }

    // Otherwise insert a new submission. If a concurrent insert happens, the
    // UNIQUE constraint will throw — the controller catches it and retries as update.
    try {
        const [insertResult] = await pool.execute(
            `INSERT INTO submissions
                (assignment_id, student_id, submission_text, submitted_at, status)
             VALUES (?, ?, ?, NOW(), ?)`,
            [assignmentId, studentRow.id, submissionText, status]
        );
        return { inserted: true, status, submissionId: insertResult.insertId, studentId: studentRow.id };
    } catch (err) {
        if (err && err.code === "ER_DUP_ENTRY") {
            // Race: another request created the row between our UPDATE and INSERT.
            // Retry the update once.
            await pool.execute(
                `UPDATE submissions
                    SET submission_text = ?, submitted_at = NOW(), status = ?,
                        updated_at     = NOW()
                  WHERE student_id    = ?
                    AND assignment_id = ?`,
                [submissionText, status, studentRow.id, assignmentId]
            );
            return { updated: true, status, studentId: studentRow.id };
        }
        throw err;
    }
}

/* =========================================================
 *  Marks
 * ========================================================= */

async function getMarks(userId) {
    const [rows] = await pool.execute(
        `SELECT m.id, m.assessment_type, m.assessment_name,
                m.marks_obtained, m.max_marks, m.remarks,
                m.created_at,
                c.id AS course_id, c.course_code, c.course_name
           FROM marks m
           JOIN courses c ON c.id = m.course_id
          WHERE m.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
       ORDER BY c.course_code ASC, m.created_at ASC, m.id ASC`,
        [userId]
    );
    return rows;
}

async function getMarksByCourse(userId, courseId) {
    const [rows] = await pool.execute(
        `SELECT m.id, m.assessment_type, m.assessment_name,
                m.marks_obtained, m.max_marks, m.remarks,
                m.created_at,
                c.id AS course_id, c.course_code, c.course_name
           FROM marks m
           JOIN courses      c ON c.id = m.course_id
           JOIN enrollments  e ON e.course_id = m.course_id
                              AND e.student_id = m.student_id
                              AND e.status      = 'active'
          WHERE m.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
            AND m.course_id  = ?
       ORDER BY m.created_at ASC, m.id ASC`,
        [userId, courseId]
    );
    return rows;
}

/* =========================================================
 *  Timetable
 * ========================================================= */

async function getTimetable(userId) {
    const [rows] = await pool.execute(
        `SELECT t.id, t.day_of_week, t.start_time, t.end_time,
                c.id AS course_id, c.course_code, c.course_name,
                cr.id AS classroom_id, cr.room_number, cr.building, cr.floor,
                f.id AS faculty_id,
                u.first_name AS faculty_first_name,
                u.last_name  AS faculty_last_name
           FROM timetable t
           JOIN courses      c ON c.id = t.course_id
           JOIN classrooms  cr ON cr.id = t.classroom_id
           JOIN faculty      f ON f.id = c.faculty_id
           JOIN users        u ON u.id = f.user_id
           JOIN enrollments  e ON e.course_id = t.course_id
                              AND e.status      = 'active'
          WHERE e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
       ORDER BY t.day_of_week ASC, t.start_time ASC`,
        [userId]
    );
    return rows;
}

/* =========================================================
 *  Announcements
 * ========================================================= */

async function getAnnouncements(userId) {
    const [rows] = await pool.execute(
        `SELECT DISTINCT
                ann.id, ann.title, ann.content,
                ann.target_role, ann.published_at, ann.expires_at, ann.is_active,
                ann.course_id,
                c.course_code, c.course_name,
                u.first_name AS creator_first_name,
                u.last_name  AS creator_last_name
           FROM announcements ann
      LEFT JOIN courses     c ON c.id = ann.course_id
      LEFT JOIN users       u ON u.id = ann.created_by
      LEFT JOIN enrollments e
                  ON e.course_id = ann.course_id
                 AND e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
                 AND e.status      = 'active'
          WHERE ann.is_active = 1
            AND (ann.expires_at IS NULL OR ann.expires_at > NOW())
            AND (
                -- True global announcement: no course, no role restriction
                (ann.course_id IS NULL AND ann.target_role IS NULL)
                -- Global role-targeted at students
                OR (ann.course_id IS NULL AND ann.target_role = 'student')
                -- Course-specific (student enrolled) with no role restriction
                OR (ann.course_id IS NOT NULL AND e.id IS NOT NULL AND ann.target_role IS NULL)
                -- Course-specific (student enrolled) explicitly targeted at students
                OR (ann.course_id IS NOT NULL AND e.id IS NOT NULL AND ann.target_role = 'student')
            )
       ORDER BY ann.published_at DESC, ann.id DESC`,
        [userId]
    );
    return rows;
}

/* =========================================================
 *  Assignment — fetch the assignment row alone (for late check)
 * ========================================================= */

async function findAssignment(assignmentId) {
    const [rows] = await pool.execute(
        `SELECT a.id, a.course_id, a.due_date, a.max_marks, a.title
           FROM assignments a
          WHERE a.id = ?
          LIMIT 1`,
        [assignmentId]
    );
    return rows[0] || null;
}

module.exports = {
    findStudentByUserId,
    getProfile,
    getDashboardSummary,
    getEnrolledCourses,
    findEnrolledCourse,
    getAttendanceSummary,
    getAttendanceHistory,
    getAssignments,
    getAssignmentDetail,
    upsertSubmission,
    getMarks,
    getMarksByCourse,
    getTimetable,
    getAnnouncements,
    findAssignment,
};
