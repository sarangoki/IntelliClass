/**
 * IntelliClass — backend/models/facultyModel.js
 * Data-access layer for the authenticated FACULTY member.
 *
 * SECURITY MODEL:
 *   - Every function takes `userId` (= req.user.userId, the verified JWT identity).
 *   - The faculty record is resolved via `faculty.user_id = userId`.
 *   - All course ownership is verified through `courses.faculty_id = faculty.id`.
 *   - For nested resources (assignments, submissions, marks, attendance), we
 *     traverse the chain: resource → course → faculty → user_id.
 *   - Body-supplied `faculty_id`, `course_id`, `created_by`, `student_id` are
 *     NEVER trusted for scoping.
 *
 * All queries use parameterized SQL with `?` placeholders.
 */

const { pool } = require("../config/db");

/* =========================================================
 *  Identity resolution
 * ========================================================= */

/**
 * Find the faculty-table row for the authenticated user.
 */
async function findFacultyByUserId(userId) {
    const [rows] = await pool.execute(
        `SELECT f.id, f.faculty_id, f.department, f.designation, f.specialization,
                u.id AS user_id, u.username, u.email, u.first_name, u.last_name,
                u.phone, u.profile_image
           FROM faculty f
           JOIN users u ON u.id = f.user_id
          WHERE f.user_id = ?
          LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
}

/* =========================================================
 *  Profile
 * ========================================================= */

async function getProfile(userId) {
    return findFacultyByUserId(userId);
}

/* =========================================================
 *  Dashboard summary
 * ========================================================= */

async function getDashboardSummary(userId) {
    const faculty = await findFacultyByUserId(userId);
    if (!faculty) return null;

    const conn = await pool.getConnection();
    try {
        // Total courses
        const [[courseRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM courses
              WHERE faculty_id = ?`,
            [faculty.id]
        );

        // Total students across all taught courses (distinct)
        const [[studentRow]] = await conn.execute(
            `SELECT COUNT(DISTINCT e.student_id) AS total
               FROM enrollments e
               JOIN courses c ON c.id = e.course_id
              WHERE c.faculty_id = ? AND e.status = 'active'`,
            [faculty.id]
        );

        // Total assignments
        const [[assignRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM assignments a
               JOIN courses c ON c.id = a.course_id
              WHERE c.faculty_id = ?`,
            [faculty.id]
        );

        // Pending submissions = total enrollments × assignments − submissions made.
        // For each assignment in a course I teach, count enrolled students who haven't submitted.
        const [[pendingRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM assignments a
               JOIN courses c ON c.id = a.course_id
               JOIN enrollments e ON e.course_id = a.course_id AND e.status = 'active'
          LEFT JOIN submissions s
                  ON s.assignment_id = a.id
                 AND s.student_id    = e.student_id
              WHERE c.faculty_id = ?
                AND s.id IS NULL`,
            [faculty.id]
        );

        // Average attendance across courses taught
        const [[attRow]] = await conn.execute(
            `SELECT
                COUNT(*) AS total_classes,
                SUM(CASE WHEN att.status = 'present' THEN 1 ELSE 0 END) AS present
               FROM attendance att
               JOIN courses c ON c.id = att.course_id
              WHERE c.faculty_id = ?`,
            [faculty.id]
        );

        // Recent announcements (5)
        const [annRows] = await conn.execute(
            `SELECT DISTINCT ann.id, ann.title, ann.content, ann.published_at,
                    ann.expires_at, ann.is_active,
                    c.course_code, c.course_name
               FROM announcements ann
          LEFT JOIN courses c ON c.id = ann.course_id
              WHERE ann.is_active = 1
                AND (ann.expires_at IS NULL OR ann.expires_at > NOW())
                AND (
                    (ann.course_id IS NULL AND (ann.target_role IS NULL OR ann.target_role = 'faculty'))
                    OR ann.course_id IN (SELECT id FROM courses WHERE faculty_id = ?)
                )
           ORDER BY ann.published_at DESC, ann.id DESC
              LIMIT 5`,
            [faculty.id]
        );

        // Recent assignments (5)
        const [assignRows] = await conn.execute(
            `SELECT a.id, a.title, a.due_date, a.max_marks, a.created_at,
                    c.course_code, c.course_name,
                    (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) AS submission_count,
                    (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') AS graded_count
               FROM assignments a
               JOIN courses c ON c.id = a.course_id
              WHERE c.faculty_id = ?
           ORDER BY a.created_at DESC, a.id DESC
              LIMIT 5`,
            [faculty.id]
        );

        const present = Number(attRow.present || 0);
        const totalClasses = Number(attRow.total_classes || 0);
        const avgAtt = totalClasses > 0
            ? Number(((present / totalClasses) * 100).toFixed(2))
            : null;

        return {
            faculty: {
                name: `${faculty.first_name} ${faculty.last_name}`.trim(),
                faculty_id: faculty.faculty_id,
                department: faculty.department,
                designation: faculty.designation,
            },
            summary: {
                courses: Number(courseRow.total || 0),
                students: Number(studentRow.total || 0),
                assignments: Number(assignRow.total || 0),
                pending_submissions: Number(pendingRow.total || 0),
                average_attendance: avgAtt,
                total_classes: totalClasses,
                present_classes: present,
            },
            recent_assignments: assignRows,
            recent_announcements: annRows,
        };
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  Course ownership helper — used everywhere
 * ========================================================= */

/**
 * Verify that a course belongs to the authenticated faculty.
 * Returns the course row if owned, else null.
 */
async function findOwnedCourse(userId, courseId) {
    const [rows] = await pool.execute(
        `SELECT c.id, c.course_code, c.course_name, c.description, c.credits,
                c.department, c.semester, c.section, c.faculty_id
           FROM courses c
           JOIN faculty f ON f.id = c.faculty_id
          WHERE f.user_id = ? AND c.id = ?
          LIMIT 1`,
        [userId, courseId]
    );
    return rows[0] || null;
}

/* =========================================================
 *  Courses
 * ========================================================= */

async function getCourses(userId) {
    const [rows] = await pool.execute(
        `SELECT c.id, c.course_code, c.course_name, c.description, c.credits,
                c.department, c.semester, c.section,
                (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id AND e.status = 'active') AS student_count
           FROM courses c
           JOIN faculty f ON f.id = c.faculty_id
          WHERE f.user_id = ?
       ORDER BY c.course_code ASC`,
        [userId]
    );
    return rows;
}

async function getCourseDetail(userId, courseId) {
    const course = await findOwnedCourse(userId, courseId);
    if (!course) return null;

    const conn = await pool.getConnection();
    try {
        const [[studentRow]] = await conn.execute(
            `SELECT COUNT(*) AS total FROM enrollments WHERE course_id = ? AND status = 'active'`,
            [courseId]
        );
        const [[assignRow]] = await conn.execute(
            `SELECT COUNT(*) AS total FROM assignments WHERE course_id = ?`,
            [courseId]
        );
        const [[attRow]] = await conn.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present
               FROM attendance WHERE course_id = ?`,
            [courseId]
        );
        const [[marksRow]] = await conn.execute(
            `SELECT COUNT(*) AS total FROM marks WHERE course_id = ?`,
            [courseId]
        );

        return {
            course,
            student_count: Number(studentRow.total || 0),
            assignment_count: Number(assignRow.total || 0),
            attendance_summary: {
                total_classes: Number(attRow.total || 0),
                present: Number(attRow.present || 0),
            },
            marks_count: Number(marksRow.total || 0),
        };
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  Course students
 * ========================================================= */

async function getCourseStudents(userId, courseId) {
    // Verify ownership first (will return null if not owned).
    if (!(await findOwnedCourse(userId, courseId))) return null;

    const [rows] = await pool.execute(
        `SELECT s.id AS student_id, s.student_id AS student_code, s.department,
                s.program, s.semester, s.section,
                u.id AS user_id, u.first_name, u.last_name, u.email, u.phone,
                e.enrolled_at, e.status AS enrollment_status
           FROM enrollments e
           JOIN students s ON s.id = e.student_id
           JOIN users    u ON u.id = s.user_id
          WHERE e.course_id = ? AND e.status = 'active'
       ORDER BY u.last_name ASC, u.first_name ASC`,
        [courseId]
    );
    return rows;
}

/* =========================================================
 *  Attendance — list, mark (single + bulk), update
 * ========================================================= */

async function getCourseAttendance(userId, courseId) {
    if (!(await findOwnedCourse(userId, courseId))) return null;

    const [rows] = await pool.execute(
        `SELECT a.id, a.attendance_date, a.status, a.remarks, a.created_at,
                s.id AS student_id, s.student_id AS student_code,
                u.first_name, u.last_name
           FROM attendance a
           JOIN students s ON s.id = a.student_id
           JOIN users    u ON u.id = s.user_id
          WHERE a.course_id = ?
       ORDER BY a.attendance_date DESC, u.last_name ASC, u.first_name ASC`,
        [courseId]
    );
    return rows;
}

/**
 * Find a single attendance row, joined to course, so we can verify
 * the requesting faculty owns the course.
 */
async function findOwnedAttendance(userId, attendanceId) {
    const [rows] = await pool.execute(
        `SELECT a.id, a.student_id, a.course_id, a.attendance_date, a.status, a.remarks
           FROM attendance a
           JOIN courses  c ON c.id = a.course_id
           JOIN faculty  f ON f.id = c.faculty_id
          WHERE f.user_id = ? AND a.id = ?
          LIMIT 1`,
        [userId, attendanceId]
    );
    return rows[0] || null;
}

/**
 * Find a student that is enrolled in a specific course.
 */
async function findEnrolledStudentInCourse(courseId, studentId) {
    const [rows] = await pool.execute(
        `SELECT s.id, s.student_id AS student_code
           FROM students s
           JOIN enrollments e ON e.student_id = s.id
          WHERE e.course_id = ? AND e.student_id = ? AND e.status = 'active'
          LIMIT 1`,
        [courseId, studentId]
    );
    return rows[0] || null;
}

/**
 * Insert one attendance record. Throws on duplicate (UNIQUE constraint).
 */
async function insertAttendance(courseId, { studentId, attendanceDate, status, remarks }) {
    const [result] = await pool.execute(
        `INSERT INTO attendance (student_id, course_id, attendance_date, status, remarks)
         VALUES (?, ?, ?, ?, ?)`,
        [studentId, courseId, attendanceDate, status, remarks || null]
    );
    return result.insertId;
}

async function updateAttendance(attendanceId, { status, remarks }) {
    // remarks may be null to clear
    const [result] = await pool.execute(
        `UPDATE attendance
            SET status = ?, remarks = ?
          WHERE id = ?`,
        [status, remarks, attendanceId]
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Bulk attendance — transactional
 * ========================================================= */

/**
 * Insert/update attendance for many students on one date.
 * For each record: if a row already exists for (student, course, date), UPDATE it.
 * Otherwise INSERT.
 *
 * @returns {summary: { inserted, updated, skipped, errors: [] }}
 */
async function bulkUpsertAttendance(courseId, attendanceDate, records) {
    const conn = await pool.getConnection();
    let inserted = 0, updated = 0, skipped = 0;
    const errors = [];

    try {
        await conn.beginTransaction();

        for (const rec of records) {
            const { studentId, status, remarks } = rec;

            // 1) Verify student is enrolled in this course
            const [enrollRows] = await conn.execute(
                `SELECT 1 FROM enrollments WHERE course_id = ? AND student_id = ? AND status = 'active' LIMIT 1`,
                [courseId, studentId]
            );
            if (enrollRows.length === 0) {
                errors.push({ student_id: studentId, reason: "not enrolled in course" });
                skipped++;
                continue;
            }

            // 2) Try to find existing row for (student, course, date)
            const [existing] = await conn.execute(
                `SELECT id FROM attendance
                  WHERE student_id = ? AND course_id = ? AND attendance_date = ?
                  LIMIT 1`,
                [studentId, courseId, attendanceDate]
            );

            if (existing.length > 0) {
                // Update
                await conn.execute(
                    `UPDATE attendance SET status = ?, remarks = ? WHERE id = ?`,
                    [status, remarks || null, existing[0].id]
                );
                updated++;
            } else {
                // Insert
                await conn.execute(
                    `INSERT INTO attendance (student_id, course_id, attendance_date, status, remarks)
                     VALUES (?, ?, ?, ?, ?)`,
                    [studentId, courseId, attendanceDate, status, remarks || null]
                );
                inserted++;
            }
        }

        await conn.commit();
        return { inserted, updated, skipped, errors };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  Assignments
 * ========================================================= */

async function getCourseAssignments(userId, courseId) {
    if (!(await findOwnedCourse(userId, courseId))) return null;

    const [rows] = await pool.execute(
        `SELECT a.id, a.title, a.description, a.due_date, a.max_marks,
                a.created_at, a.updated_at,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) AS submission_count,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') AS graded_count,
                (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status != 'graded') AS pending_count
           FROM assignments a
          WHERE a.course_id = ?
       ORDER BY a.due_date DESC, a.id DESC`,
        [courseId]
    );
    return rows;
}

async function createAssignment(userId, courseId, { title, description, dueDate, maxMarks }) {
    if (!(await findOwnedCourse(userId, courseId))) return null;

    const faculty = await findFacultyByUserId(userId);
    if (!faculty) return null;

    const [result] = await pool.execute(
        `INSERT INTO assignments (course_id, title, description, due_date, max_marks, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [courseId, title, description || null, dueDate, maxMarks, faculty.user_id]
    );
    return result.insertId;
}

/**
 * Find an assignment owned by the authenticated faculty (via course).
 */
async function findOwnedAssignment(userId, assignmentId) {
    const [rows] = await pool.execute(
        `SELECT a.id, a.course_id, a.title, a.description, a.due_date,
                a.max_marks, a.created_by, a.created_at, a.updated_at,
                c.course_code, c.course_name, c.faculty_id
           FROM assignments a
           JOIN courses c ON c.id = a.course_id
           JOIN faculty f ON f.id = c.faculty_id
          WHERE f.user_id = ? AND a.id = ?
          LIMIT 1`,
        [userId, assignmentId]
    );
    return rows[0] || null;
}

async function updateAssignment(assignmentId, { title, description, dueDate, maxMarks }) {
    // Build the SET clause dynamically so unspecified fields are left unchanged.
    const sets = [];
    const params = [];

    if (title !== undefined)       { sets.push("title = ?");       params.push(title); }
    if (description !== undefined) { sets.push("description = ?"); params.push(description); }
    if (dueDate !== undefined)      { sets.push("due_date = ?");   params.push(dueDate); }
    if (maxMarks !== undefined)    { sets.push("max_marks = ?");  params.push(maxMarks); }

    if (sets.length === 0) return false;

    params.push(assignmentId);
    const [result] = await pool.execute(
        `UPDATE assignments SET ${sets.join(", ")} WHERE id = ?`,
        params
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Submissions — list & grade
 * ========================================================= */

async function getAssignmentSubmissions(userId, assignmentId) {
    // Verify assignment is owned by the authenticated faculty.
    if (!(await findOwnedAssignment(userId, assignmentId))) return null;

    const [rows] = await pool.execute(
        `SELECT s.id, s.submission_text, s.submitted_at, s.status, s.marks, s.feedback,
                s.updated_at,
                st.id AS student_id, st.student_id AS student_code,
                u.first_name, u.last_name, u.email
           FROM submissions s
           JOIN students   st ON st.id = s.student_id
           JOIN users      u  ON u.id  = st.user_id
          WHERE s.assignment_id = ?
       ORDER BY s.submitted_at DESC`,
        [assignmentId]
    );
    return rows;
}

/**
 * Find a submission owned by the authenticated faculty (via assignment → course).
 */
async function findOwnedSubmission(userId, submissionId) {
    const [rows] = await pool.execute(
        `SELECT sub.id, sub.assignment_id, sub.student_id, sub.status, sub.marks,
                sub.feedback, sub.submitted_at,
                a.max_marks, a.title AS assignment_title,
                c.id AS course_id, c.course_code, c.course_name
           FROM submissions sub
           JOIN assignments a ON a.id = sub.assignment_id
           JOIN courses     c ON c.id = a.course_id
           JOIN faculty     f ON f.id = c.faculty_id
          WHERE f.user_id = ? AND sub.id = ?
          LIMIT 1`,
        [userId, submissionId]
    );
    return rows[0] || null;
}

async function gradeSubmission(submissionId, { marks, feedback }) {
    const [result] = await pool.execute(
        `UPDATE submissions
            SET marks = ?, feedback = ?, status = 'graded', updated_at = NOW()
          WHERE id = ?`,
        [marks, feedback || null, submissionId]
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Marks — list, create, update
 * ========================================================= */

async function getCourseMarks(userId, courseId) {
    if (!(await findOwnedCourse(userId, courseId))) return null;

    const [rows] = await pool.execute(
        `SELECT m.id, m.assessment_type, m.assessment_name, m.marks_obtained,
                m.max_marks, m.remarks, m.created_at,
                s.id AS student_id, s.student_id AS student_code,
                u.first_name, u.last_name
           FROM marks m
           JOIN students s ON s.id = m.student_id
           JOIN users    u ON u.id = s.user_id
          WHERE m.course_id = ?
       ORDER BY u.last_name ASC, u.first_name ASC, m.created_at ASC`,
        [courseId]
    );
    return rows;
}

async function createMark(userId, courseId, { studentId, assessmentType, assessmentName, marksObtained, maxMarks, remarks }) {
    if (!(await findOwnedCourse(userId, courseId))) return { error: "course" };
    if (!(await findEnrolledStudentInCourse(courseId, studentId))) return { error: "enrollment" };

    const [result] = await pool.execute(
        `INSERT INTO marks (student_id, course_id, assessment_type, assessment_name, marks_obtained, max_marks, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [studentId, courseId, assessmentType, assessmentName, marksObtained, maxMarks, remarks || null]
    );
    return { insertId: result.insertId };
}

async function findOwnedMark(userId, markId) {
    const [rows] = await pool.execute(
        `SELECT m.id, m.student_id, m.course_id, m.assessment_type, m.assessment_name,
                m.marks_obtained, m.max_marks, m.remarks
           FROM marks m
           JOIN courses c ON c.id = m.course_id
           JOIN faculty f ON f.id = c.faculty_id
          WHERE f.user_id = ? AND m.id = ?
          LIMIT 1`,
        [userId, markId]
    );
    return rows[0] || null;
}

async function updateMark(markId, { assessmentType, assessmentName, marksObtained, maxMarks, remarks }) {
    const sets = [];
    const params = [];

    if (assessmentType    !== undefined) { sets.push("assessment_type = ?");    params.push(assessmentType); }
    if (assessmentName    !== undefined) { sets.push("assessment_name = ?");    params.push(assessmentName); }
    if (marksObtained     !== undefined) { sets.push("marks_obtained = ?");     params.push(marksObtained); }
    if (maxMarks          !== undefined) { sets.push("max_marks = ?");          params.push(maxMarks); }
    if (remarks           !== undefined) { sets.push("remarks = ?");           params.push(remarks); }

    if (sets.length === 0) return false;

    params.push(markId);
    const [result] = await pool.execute(
        `UPDATE marks SET ${sets.join(", ")} WHERE id = ?`,
        params
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Timetable
 * ========================================================= */

async function getTimetable(userId) {
    const [rows] = await pool.execute(
        `SELECT t.id, t.day_of_week, t.start_time, t.end_time,
                c.id AS course_id, c.course_code, c.course_name,
                cr.id AS classroom_id, cr.room_number, cr.building, cr.floor
           FROM timetable t
           JOIN courses      c ON c.id = t.course_id
           JOIN classrooms  cr ON cr.id = t.classroom_id
           JOIN faculty      f ON f.id = c.faculty_id
          WHERE f.user_id = ?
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
                ann.course_id, c.course_code, c.course_name,
                u.first_name AS creator_first_name, u.last_name AS creator_last_name
           FROM announcements ann
      LEFT JOIN courses c ON c.id = ann.course_id
      LEFT JOIN users   u ON u.id = ann.created_by
          WHERE ann.is_active = 1
            AND (ann.expires_at IS NULL OR ann.expires_at > NOW())
            AND (
                (ann.course_id IS NULL AND (ann.target_role IS NULL OR ann.target_role = 'faculty'))
                OR ann.course_id IN (SELECT id FROM courses WHERE faculty_id = (SELECT id FROM faculty WHERE user_id = ? LIMIT 1))
            )
       ORDER BY ann.published_at DESC, ann.id DESC`,
        [userId]
    );
    return rows;
}

async function createCourseAnnouncement(userId, courseId, { title, content, targetRole, expiresAt, publishedAt }) {
    if (!(await findOwnedCourse(userId, courseId))) return { error: "course" };

    const faculty = await findFacultyByUserId(userId);
    if (!faculty) return { error: "faculty" };

    const [result] = await pool.execute(
        `INSERT INTO announcements
            (title, content, created_by, course_id, target_role, published_at, expires_at, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        [
            title,
            content,
            faculty.user_id,
            courseId,
            targetRole || null,
            publishedAt || null,
            expiresAt || null,
        ]
    );
    return { insertId: result.insertId };
}

module.exports = {
    findFacultyByUserId,
    getProfile,
    getDashboardSummary,
    findOwnedCourse,
    getCourses,
    getCourseDetail,
    getCourseStudents,
    getCourseAttendance,
    findOwnedAttendance,
    findEnrolledStudentInCourse,
    insertAttendance,
    updateAttendance,
    bulkUpsertAttendance,
    getCourseAssignments,
    createAssignment,
    findOwnedAssignment,
    updateAssignment,
    getAssignmentSubmissions,
    findOwnedSubmission,
    gradeSubmission,
    getCourseMarks,
    createMark,
    findOwnedMark,
    updateMark,
    getTimetable,
    getAnnouncements,
    createCourseAnnouncement,
};
