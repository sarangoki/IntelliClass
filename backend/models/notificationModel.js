/**
 * IntelliClass — backend/models/notificationModel.js
 *
 * NOTIFICATION SYSTEM — DERIVED FROM EXISTING DATA.
 *
 * Per the Phase 7 spec, notifications are NOT stored in a new table.
 * Instead, they are computed live from the existing tables:
 *
 *   - messages        (unread messages count)
 *   - announcements   (relevant announcements count)
 *   - assignments     (per-role: pending submissions for students /
 *                      pending grading for faculty)
 *   - submissions     (graded submissions count)
 *   - marks           (for admin system-level counts)
 *
 * No new tables, no schema changes.
 *
 * Role-aware logic:
 *   - STUDENT:  unread_messages, new_announcements, pending_assignments,
 *               graded_submissions (where they are the student)
 *   - FACULTY:  unread_messages, course_announcements, pending_grading
 *   - ADMIN:    unread_messages, total_announcements, system activity counts
 *
 * All queries use parameterized SQL with `?` placeholders.
 */

const { pool } = require("../config/db");

/* =========================================================
 *  Universal: unread messages
 *  (every authenticated user has an inbox)
 * ========================================================= */
async function getUnreadMessages(userId) {
    const [[row]] = await pool.execute(
        `SELECT COUNT(*) AS total FROM messages WHERE receiver_id = ? AND is_read = 0`,
        [userId]
    );
    return Number(row.total || 0);
}

/* =========================================================
 *  STUDENT notifications
 * ========================================================= */
async function getStudentSummary(userId) {
    // Resolve student.id from user_id
    const [stuRows] = await pool.execute(
        `SELECT id FROM students WHERE user_id = ? LIMIT 1`,
        [userId]
    );
    if (stuRows.length === 0) {
        // No student profile — only return the unread count
        return {
            unread_messages: await getUnreadMessages(userId),
            new_announcements: 0,
            pending_assignments: 0,
            graded_submissions: 0,
            _note: "no student profile linked to this user",
        };
    }
    const studentId = stuRows[0].id;

    const conn = await pool.getConnection();
    try {
        // New announcements: global + student-targeted + enrolled-course-targeted
        // (same visibility logic as the student announcements endpoint)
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
            [studentId]
        );

        // Pending assignments: assignments in enrolled courses with no submission
        // from this student
        const [[pendingRow]] = await conn.execute(
            `SELECT COUNT(DISTINCT a.id) AS total
               FROM assignments a
               JOIN enrollments e
                 ON e.course_id = a.course_id
                AND e.status    = 'active'
                AND e.student_id = ?
          LEFT JOIN submissions s
                  ON s.assignment_id = a.id
                 AND s.student_id    = e.student_id
              WHERE s.id IS NULL`,
            [studentId]
        );

        // Graded submissions: submissions for this student with status = 'graded'
        // that have been graded since some reference point. We count all graded
        // submissions the student has — for the dashboard summary this is the
        // total graded count (since the message is informational).
        const [[gradedRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM submissions
              WHERE student_id = ? AND status = 'graded'`,
            [studentId]
        );

        return {
            unread_messages: await getUnreadMessages(userId),
            new_announcements: Number(annRow.total || 0),
            pending_assignments: Number(pendingRow.total || 0),
            graded_submissions: Number(gradedRow.total || 0),
        };
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  FACULTY notifications
 * ========================================================= */
async function getFacultySummary(userId) {
    // Resolve faculty.id from user_id
    const [facRows] = await pool.execute(
        `SELECT id FROM faculty WHERE user_id = ? LIMIT 1`,
        [userId]
    );
    if (facRows.length === 0) {
        return {
            unread_messages: await getUnreadMessages(userId),
            course_announcements: 0,
            pending_grading: 0,
            _note: "no faculty profile linked to this user",
        };
    }
    const facultyId = facRows[0].id;

    const conn = await pool.getConnection();
    try {
        // Course announcements: announcements for the faculty's own courses
        // OR faculty-targeted / global announcements.
        const [[annRow]] = await conn.execute(
            `SELECT COUNT(DISTINCT ann.id) AS total
               FROM announcements ann
          LEFT JOIN courses c ON c.id = ann.course_id
              WHERE ann.is_active = 1
                AND (ann.expires_at IS NULL OR ann.expires_at > NOW())
                AND (
                    (ann.course_id IS NULL AND (ann.target_role IS NULL OR ann.target_role = 'faculty'))
                    OR c.faculty_id = ?
                )`,
            [facultyId]
        );

        // Pending grading: submissions in the faculty's courses with status
        // 'submitted' or 'late' (not yet graded)
        const [[pendingRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM submissions s
               JOIN assignments a ON a.id = s.assignment_id
               JOIN courses     c ON c.id = a.course_id
              WHERE c.faculty_id = ?
                AND s.status IN ('submitted', 'late')`,
            [facultyId]
        );

        return {
            unread_messages: await getUnreadMessages(userId),
            course_announcements: Number(annRow.total || 0),
            pending_grading: Number(pendingRow.total || 0),
        };
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  ADMIN notifications
 * ========================================================= */
async function getAdminSummary() {
    const conn = await pool.getConnection();
    try {
        const [[annRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM announcements
              WHERE is_active = 1
                AND (expires_at IS NULL OR expires_at > NOW())`
        );
        const [[userRow]] = await conn.execute(
            `SELECT
                SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active,
                SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactive
               FROM users`
        );
        const [[ttRow]] = await conn.execute(
            `SELECT COUNT(*) AS total FROM timetable`
        );

        return {
            unread_messages: 0,  // overridden by caller for the actual admin user
            total_announcements: Number(annRow.total || 0),
            active_users: Number(userRow.active || 0),
            inactive_users: Number(userRow.inactive || 0),
            timetable_entries: Number(ttRow.total || 0),
        };
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  Top-level dispatcher
 * ========================================================= */
async function getSummary(userId, role) {
    if (role === "student") {
        return getStudentSummary(userId);
    }
    if (role === "faculty") {
        const fac = await getFacultySummary(userId);
        return fac;
    }
    if (role === "admin") {
        const admin = await getAdminSummary();
        // Override unread_messages with the admin's actual count
        admin.unread_messages = await getUnreadMessages(userId);
        return admin;
    }
    // Fallback: only unread messages
    return { unread_messages: await getUnreadMessages(userId) };
}

module.exports = {
    getSummary,
    getUnreadMessages,
    getStudentSummary,
    getFacultySummary,
    getAdminSummary,
};
