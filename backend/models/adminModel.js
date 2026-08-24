/**
 * IntelliClass — backend/models/adminModel.js
 * Data-access layer for the authenticated ADMIN.
 *
 * SECURITY MODEL:
 *   - Every function takes `userId` (= req.user.userId, the verified JWT identity).
 *   - Admin identity comes ONLY from the JWT, never from body/params.
 *   - Destructive operations (delete course, delete classroom, remove enrollment)
 *     always check for dependent academic records BEFORE deleting.
 *   - Role transitions verify that no academic records would be orphaned.
 *   - Last-admin protection: count active admins before any role/active change
 *     that could leave the system without an active admin.
 *
 * All queries use parameterized SQL with `?` placeholders.
 */

const { pool } = require("../config/db");

/* =========================================================
 *  Helpers
 * ========================================================= */

const SAFE_USER_COLUMNS = `
    id, username, email, role, first_name, last_name,
    phone, profile_image, is_active, created_at, updated_at
`;

/**
 * Strip password_hash from a user row.
 */
function toSafeUser(u) {
    if (!u) return null;
    const { password_hash, ...safe } = u;
    return safe;
}

/* =========================================================
 *  Profile + Dashboard
 * ========================================================= */

async function getProfile(userId) {
    const [rows] = await pool.execute(
        `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = ? LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
}

async function getDashboardSummary() {
    const conn = await pool.getConnection();
    try {
        const [[usersRow]] = await conn.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN role = 'student' THEN 1 ELSE 0 END) AS students,
                SUM(CASE WHEN role = 'faculty' THEN 1 ELSE 0 END) AS faculty,
                SUM(CASE WHEN role = 'admin'   THEN 1 ELSE 0 END) AS admins,
                SUM(CASE WHEN is_active = 1   THEN 1 ELSE 0 END) AS active,
                SUM(CASE WHEN is_active = 0   THEN 1 ELSE 0 END) AS inactive
               FROM users`
        );
        const [[acadRow]] = await conn.execute(
            `SELECT
                (SELECT COUNT(*) FROM courses)         AS courses,
                (SELECT COUNT(*) FROM enrollments)      AS enrollments,
                (SELECT COUNT(*) FROM classrooms)       AS classrooms,
                (SELECT COUNT(*) FROM assignments)      AS assignments,
                (SELECT COUNT(*) FROM announcements)    AS announcements,
                (SELECT COUNT(*) FROM timetable)        AS timetable_entries,
                (SELECT COUNT(*) FROM marks)            AS marks,
                (SELECT COUNT(*) FROM submissions)      AS submissions,
                (SELECT COUNT(*) FROM attendance)       AS attendance_records
               FROM dual`
        );

        // Recent users (5)
        const [recentUsers] = await conn.execute(
            `SELECT id, username, email, role, first_name, last_name, is_active, created_at
               FROM users
           ORDER BY created_at DESC, id DESC
              LIMIT 5`
        );
        // Recent courses (5)
        const [recentCourses] = await conn.execute(
            `SELECT c.id, c.course_code, c.course_name, c.department, c.semester,
                    u.first_name AS faculty_first_name, u.last_name AS faculty_last_name
               FROM courses c
               JOIN faculty f ON f.id = c.faculty_id
               JOIN users   u ON u.id = f.user_id
           ORDER BY c.created_at DESC, c.id DESC
              LIMIT 5`
        );
        // Recent announcements (5)
        const [recentAnnouncements] = await conn.execute(
            `SELECT ann.id, ann.title, ann.published_at, ann.is_active,
                    c.course_code,
                    u.first_name AS creator_first_name, u.last_name AS creator_last_name
               FROM announcements ann
          LEFT JOIN courses c ON c.id = ann.course_id
          LEFT JOIN users   u ON u.id = ann.created_by
           ORDER BY ann.published_at DESC, ann.id DESC
              LIMIT 5`
        );

        return {
            users: {
                total:    Number(usersRow.total || 0),
                students: Number(usersRow.students || 0),
                faculty:  Number(usersRow.faculty || 0),
                admins:   Number(usersRow.admins || 0),
                active:   Number(usersRow.active || 0),
                inactive: Number(usersRow.inactive || 0),
            },
            academic: {
                courses:           Number(acadRow.courses || 0),
                enrollments:       Number(acadRow.enrollments || 0),
                classrooms:        Number(acadRow.classrooms || 0),
                assignments:       Number(acadRow.assignments || 0),
                announcements:     Number(acadRow.announcements || 0),
                timetable_entries: Number(acadRow.timetable_entries || 0),
                marks:             Number(acadRow.marks || 0),
                submissions:       Number(acadRow.submissions || 0),
                attendance_records: Number(acadRow.attendance_records || 0),
            },
            recent_users: recentUsers,
            recent_courses: recentCourses,
            recent_announcements: recentAnnouncements,
        };
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  User Management
 * ========================================================= */

async function listUsers({ role, isActive, search }) {
    let sql = `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE 1=1`;
    const params = [];

    if (role) {
        sql += ` AND role = ?`;
        params.push(role);
    }
    // is_active may be "1", "0", "true", "false"
    if (isActive === "1" || isActive === "true" || isActive === 1) {
        sql += ` AND is_active = 1`;
    } else if (isActive === "0" || isActive === "false" || isActive === 0) {
        sql += ` AND is_active = 0`;
    }
    if (search) {
        sql += ` AND (username LIKE ? OR email LIKE ? OR first_name LIKE ? OR last_name LIKE ?)`;
        const needle = `%${search}%`;
        params.push(needle, needle, needle, needle);
    }
    sql += ` ORDER BY created_at DESC, id DESC LIMIT 100`;

    const [rows] = await pool.execute(sql, params);
    return rows.map(toSafeUser);
}

async function getUserById(userId) {
    const [rows] = await pool.execute(
        `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = ? LIMIT 1`,
        [userId]
    );
    if (rows.length === 0) return null;
    const user = toSafeUser(rows[0]);

    // Attach role-specific profile.
    if (user.role === "student") {
        const [sRows] = await pool.execute(
            `SELECT s.id, s.student_id, s.department, s.program, s.semester, s.section,
                    s.admission_year, s.created_at
               FROM students s WHERE s.user_id = ? LIMIT 1`,
            [userId]
        );
        user.student_profile = sRows[0] || null;
    } else if (user.role === "faculty") {
        const [fRows] = await pool.execute(
            `SELECT f.id, f.faculty_id, f.department, f.designation, f.specialization, f.created_at
               FROM faculty f WHERE f.user_id = ? LIMIT 1`,
            [userId]
        );
        user.faculty_profile = fRows[0] || null;
    }

    return user;
}

async function setUserStatus(userId, isActive) {
    const [result] = await pool.execute(
        `UPDATE users SET is_active = ? WHERE id = ?`,
        [isActive ? 1 : 0, userId]
    );
    return result.affectedRows > 0;
}

/**
 * Count active admins (excluding a specific user if requested).
 * Used for last-admin protection.
 */
async function countActiveAdmins(excludeUserId = null) {
    if (excludeUserId !== null) {
        const [[row]] = await pool.execute(
            `SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?`,
            [excludeUserId]
        );
        return Number(row.total || 0);
    }
    const [[row]] = await pool.execute(
        `SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1`
    );
    return Number(row.total || 0);
}

/* =========================================================
 *  Role transitions
 *
 *  Strategy:
 *   - student → faculty: REJECT if student has any academic records
 *     (marks, attendance, submissions). Otherwise: delete student row,
 *     insert faculty row, update users.role.
 *   - faculty → student: REJECT if faculty has any courses (since
 *     courses.faculty_id references faculty.id, and assignments/
 *     submissions/marks depend on those). Otherwise: delete faculty
 *     row, insert student row, update users.role.
 *   - other transitions (e.g. student → admin, faculty → admin,
 *     admin → student, admin → faculty): only allowed if the user
 *     has no role-specific profile dependency. For admin → X we also
 *     check last-admin protection.
 *
 *  All in a single transaction — rollback on any error.
 * ========================================================= */

async function countStudentAcademicRecords(studentId) {
    const [[row]] = await pool.execute(
        `SELECT
            (SELECT COUNT(*) FROM marks       m WHERE m.student_id = ?) AS marks,
            (SELECT COUNT(*) FROM attendance  a WHERE a.student_id = ?) AS attendance,
            (SELECT COUNT(*) FROM submissions s WHERE s.student_id = ?) AS submissions
           FROM dual`,
        [studentId, studentId, studentId]
    );
    return {
        marks: Number(row.marks || 0),
        attendance: Number(row.attendance || 0),
        submissions: Number(row.submissions || 0),
    };
}

async function countFacultyAcademicRecords(facultyId) {
    const [[row]] = await pool.execute(
        `SELECT
            (SELECT COUNT(*) FROM courses c WHERE c.faculty_id = ?) AS courses
           FROM dual`,
        [facultyId]
    );
    return { courses: Number(row.courses || 0) };
}

async function findStudentByUserId(userId) {
    const [rows] = await pool.execute(
        `SELECT id, student_id FROM students WHERE user_id = ? LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
}

async function findFacultyByUserId(userId) {
    const [rows] = await pool.execute(
        `SELECT id, faculty_id FROM faculty WHERE user_id = ? LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
}

async function changeUserRole(userId, newRole) {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        // Lock the user row to prevent concurrent modifications
        const [userRows] = await conn.execute(
            `SELECT id, role, is_active FROM users WHERE id = ? FOR UPDATE`,
            [userId]
        );
        if (userRows.length === 0) {
            await conn.rollback();
            return { error: "not_found" };
        }
        const oldRole = userRows[0].role;

        if (oldRole === newRole) {
            await conn.rollback();
            return { error: "no_change", oldRole };
        }

        // If old role is admin, check last-admin protection
        if (oldRole === "admin") {
            const [[adminCountRow]] = await conn.execute(
                `SELECT COUNT(*) AS total FROM users
                  WHERE role = 'admin' AND is_active = 1 AND id <> ?`,
                [userId]
            );
            if (Number(adminCountRow.total || 0) === 0) {
                await conn.rollback();
                return { error: "last_admin" };
            }
        }

        // Inspect + clean up old role-specific profile
        if (oldRole === "student") {
            const [sRows] = await conn.execute(
                `SELECT id FROM students WHERE user_id = ? FOR UPDATE`,
                [userId]
            );
            if (sRows.length > 0) {
                const studentId = sRows[0].id;
                // Reject if student has academic records OR active enrollments
                // (both reference students.id via FK and would block deletion)
                const [[recRow]] = await conn.execute(
                    `SELECT
                        (SELECT COUNT(*) FROM marks        m WHERE m.student_id = ?) AS marks,
                        (SELECT COUNT(*) FROM attendance   a WHERE a.student_id = ?) AS attendance,
                        (SELECT COUNT(*) FROM submissions  s WHERE s.student_id = ?) AS submissions,
                        (SELECT COUNT(*) FROM enrollments  e WHERE e.student_id = ?) AS enrollments
                       FROM dual`,
                    [studentId, studentId, studentId, studentId]
                );
                const totalRecords =
                    Number(recRow.marks || 0) +
                    Number(recRow.attendance || 0) +
                    Number(recRow.submissions || 0) +
                    Number(recRow.enrollments || 0);
                if (totalRecords > 0) {
                    await conn.rollback();
                    return {
                        error: "has_academic_records",
                        detail: {
                            marks: Number(recRow.marks || 0),
                            attendance: Number(recRow.attendance || 0),
                            submissions: Number(recRow.submissions || 0),
                            enrollments: Number(recRow.enrollments || 0),
                        },
                    };
                }
                // Safe to delete the student profile row
                await conn.execute(`DELETE FROM students WHERE id = ?`, [studentId]);
            }
        } else if (oldRole === "faculty") {
            const [fRows] = await conn.execute(
                `SELECT id FROM faculty WHERE user_id = ? FOR UPDATE`,
                [userId]
            );
            if (fRows.length > 0) {
                const facultyId = fRows[0].id;
                const [[courseRow]] = await conn.execute(
                    `SELECT COUNT(*) AS total FROM courses WHERE faculty_id = ?`,
                    [facultyId]
                );
                if (Number(courseRow.total || 0) > 0) {
                    await conn.rollback();
                    return {
                        error: "has_courses",
                        detail: { courses: Number(courseRow.total || 0) },
                    };
                }
                await conn.execute(`DELETE FROM faculty WHERE id = ?`, [facultyId]);
            }
        }

        // Create new role-specific profile (if applicable)
        if (newRole === "student") {
            // Check no student profile already exists (shouldn't after cleanup, but be defensive)
            const [existing] = await conn.execute(
                `SELECT id FROM students WHERE user_id = ?`,
                [userId]
            );
            if (existing.length === 0) {
                await conn.execute(
                    `INSERT INTO students
                        (user_id, student_id, department, program, semester, section, admission_year)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        userId,
                        `STU${Date.now()}`,
                        "Unassigned",
                        "Unassigned",
                        1,
                        null,
                        new Date().getFullYear(),
                    ]
                );
            }
        } else if (newRole === "faculty") {
            const [existing] = await conn.execute(
                `SELECT id FROM faculty WHERE user_id = ?`,
                [userId]
            );
            if (existing.length === 0) {
                await conn.execute(
                    `INSERT INTO faculty
                        (user_id, faculty_id, department, designation, specialization)
                     VALUES (?, ?, ?, ?, ?)`,
                    [
                        userId,
                        `FAC${Date.now()}`,
                        "Unassigned",
                        null,
                        null,
                    ]
                );
            }
        }

        // Update users.role
        await conn.execute(`UPDATE users SET role = ? WHERE id = ?`, [newRole, userId]);

        await conn.commit();
        return { success: true, oldRole, newRole };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

/* =========================================================
 *  Students (admin view)
 * ========================================================= */

async function listStudents({ department, program, semester, section, search }) {
    let sql = `
        SELECT s.id AS student_id, s.student_id AS student_code, s.user_id,
               u.username, u.email, u.first_name, u.last_name, u.phone,
               u.is_active,
               s.department, s.program, s.semester, s.section, s.admission_year
          FROM students s
          JOIN users u ON u.id = s.user_id
         WHERE 1=1`;
    const params = [];

    if (department) { sql += ` AND s.department = ?`; params.push(department); }
    if (program)    { sql += ` AND s.program = ?`;    params.push(program); }
    if (semester !== undefined && semester !== null && semester !== "") {
        sql += ` AND s.semester = ?`; params.push(Number(semester));
    }
    if (section)    { sql += ` AND s.section = ?`;    params.push(section); }
    if (search) {
        sql += ` AND (u.username LIKE ? OR u.email LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR s.student_id LIKE ?)`;
        const needle = `%${search}%`;
        params.push(needle, needle, needle, needle, needle);
    }
    sql += ` ORDER BY s.admission_year DESC, u.last_name ASC, u.first_name ASC LIMIT 100`;

    const [rows] = await pool.execute(sql, params);
    return rows;
}

async function getStudentDetail(studentId) {
    const [rows] = await pool.execute(
        `SELECT s.id AS student_id, s.student_id AS student_code, s.user_id,
                u.username, u.email, u.first_name, u.last_name, u.phone, u.is_active,
                s.department, s.program, s.semester, s.section, s.admission_year,
                s.created_at
           FROM students s
           JOIN users    u ON u.id = s.user_id
          WHERE s.id = ?
          LIMIT 1`,
        [studentId]
    );
    if (rows.length === 0) return null;

    const student = rows[0];
    const conn = await pool.getConnection();
    try {
        const [[courseRow]] = await conn.execute(
            `SELECT COUNT(*) AS total FROM enrollments WHERE student_id = ? AND status = 'active'`,
            [studentId]
        );
        const [[attRow]] = await conn.execute(
            `SELECT COUNT(*) AS total,
                     SUM(CASE WHEN status='present' THEN 1 ELSE 0 END) AS present
               FROM attendance WHERE student_id = ?`,
            [studentId]
        );
        const [[assignRow]] = await conn.execute(
            `SELECT COUNT(*) AS total
               FROM assignments a
               JOIN enrollments e ON e.course_id = a.course_id AND e.student_id = ? AND e.status='active'`,
            [studentId]
        );
        const [[marksRow]] = await conn.execute(
            `SELECT COUNT(*) AS total,
                    AVG(marks_obtained / max_marks * 100) AS avg_percentage
               FROM marks WHERE student_id = ?`,
            [studentId]
        );

        student.enrolled_courses = Number(courseRow.total || 0);
        student.attendance_total = Number(attRow.total || 0);
        student.attendance_present = Number(attRow.present || 0);
        student.assignments_visible = Number(assignRow.total || 0);
        student.marks_count = Number(marksRow.total || 0);
        student.marks_avg_percentage = marksRow.avg_percentage != null
            ? Number(Number(marksRow.avg_percentage).toFixed(2))
            : null;
    } finally {
        conn.release();
    }
    return student;
}

/* =========================================================
 *  Faculty (admin view)
 * ========================================================= */

async function listFaculty({ department, designation, search }) {
    let sql = `
        SELECT f.id AS faculty_id, f.faculty_id AS faculty_code, f.user_id,
               u.username, u.email, u.first_name, u.last_name, u.phone, u.is_active,
               f.department, f.designation, f.specialization,
               (SELECT COUNT(*) FROM courses c WHERE c.faculty_id = f.id) AS course_count
          FROM faculty f
          JOIN users u ON u.id = f.user_id
         WHERE 1=1`;
    const params = [];

    if (department)  { sql += ` AND f.department = ?`;  params.push(department); }
    if (designation) { sql += ` AND f.designation = ?`; params.push(designation); }
    if (search) {
        sql += ` AND (u.username LIKE ? OR u.email LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR f.faculty_id LIKE ?)`;
        const needle = `%${search}%`;
        params.push(needle, needle, needle, needle, needle);
    }
    sql += ` ORDER BY u.last_name ASC, u.first_name ASC LIMIT 100`;

    const [rows] = await pool.execute(sql, params);
    return rows;
}

async function getFacultyDetail(facultyId) {
    const [rows] = await pool.execute(
        `SELECT f.id AS faculty_id, f.faculty_id AS faculty_code, f.user_id,
                u.username, u.email, u.first_name, u.last_name, u.phone, u.is_active,
                f.department, f.designation, f.specialization, f.created_at
           FROM faculty f
           JOIN users  u ON u.id = f.user_id
          WHERE f.id = ?
          LIMIT 1`,
        [facultyId]
    );
    if (rows.length === 0) return null;

    const faculty = rows[0];
    const [courses] = await pool.execute(
        `SELECT c.id, c.course_code, c.course_name, c.semester, c.section,
                (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id AND e.status='active') AS student_count,
                (SELECT COUNT(*) FROM assignments a WHERE a.course_id = c.id) AS assignment_count
           FROM courses c
          WHERE c.faculty_id = ?
       ORDER BY c.course_code ASC`,
        [facultyId]
    );
    faculty.courses = courses;
    return faculty;
}

/* =========================================================
 *  Courses
 * ========================================================= */

async function listCourses({ department, semester, facultyId, search }) {
    let sql = `
        SELECT c.id, c.course_code, c.course_name, c.description, c.credits,
                c.department, c.semester, c.section, c.faculty_id,
                f.faculty_id AS faculty_code,
                u.first_name AS faculty_first_name, u.last_name AS faculty_last_name,
                (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id AND e.status='active') AS student_count,
                (SELECT COUNT(*) FROM assignments a WHERE a.course_id = c.id) AS assignment_count
           FROM courses c
           JOIN faculty f ON f.id = c.faculty_id
           JOIN users   u ON u.id = f.user_id
          WHERE 1=1`;
    const params = [];
    if (department) { sql += ` AND c.department = ?`; params.push(department); }
    if (semester !== undefined && semester !== null && semester !== "") {
        sql += ` AND c.semester = ?`; params.push(Number(semester));
    }
    if (facultyId) { sql += ` AND c.faculty_id = ?`; params.push(Number(facultyId)); }
    if (search) {
        sql += ` AND (c.course_code LIKE ? OR c.course_name LIKE ?)`;
        const needle = `%${search}%`;
        params.push(needle, needle);
    }
    sql += ` ORDER BY c.course_code ASC LIMIT 200`;

    const [rows] = await pool.execute(sql, params);
    return rows;
}

async function getCourseDetail(courseId) {
    const [rows] = await pool.execute(
        `SELECT c.id, c.course_code, c.course_name, c.description, c.credits,
                c.department, c.semester, c.section, c.faculty_id,
                f.faculty_id AS faculty_code,
                u.first_name AS faculty_first_name, u.last_name AS faculty_last_name,
                c.created_at, c.updated_at
           FROM courses c
           JOIN faculty f ON f.id = c.faculty_id
           JOIN users   u ON u.id = f.user_id
          WHERE c.id = ?
          LIMIT 1`,
        [courseId]
    );
    return rows[0] || null;
}

async function findCourseByCode(courseCode) {
    const [rows] = await pool.execute(
        `SELECT id FROM courses WHERE course_code = ? LIMIT 1`,
        [courseCode]
    );
    return rows[0] || null;
}

async function findFacultyById(facultyId) {
    const [rows] = await pool.execute(
        `SELECT f.id, f.faculty_id, u.role, u.is_active
           FROM faculty f
           JOIN users u ON u.id = f.user_id
          WHERE f.id = ? LIMIT 1`,
        [facultyId]
    );
    return rows[0] || null;
}

async function createCourse({ course_code, course_name, description, credits, department, semester, section, faculty_id }) {
    const [result] = await pool.execute(
        `INSERT INTO courses
            (course_code, course_name, description, credits, department, semester, section, faculty_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            course_code, course_name, description || null,
            credits, department, semester, section || null, faculty_id,
        ]
    );
    return result.insertId;
}

async function updateCourse(courseId, fields) {
    const sets = [];
    const params = [];
    const allowed = ["course_name", "description", "credits", "department", "semester", "section", "faculty_id"];
    for (const key of allowed) {
        if (fields[key] !== undefined) {
            sets.push(`${key} = ?`);
            params.push(fields[key]);
        }
    }
    if (sets.length === 0) return false;
    params.push(courseId);
    const [result] = await pool.execute(
        `UPDATE courses SET ${sets.join(", ")} WHERE id = ?`,
        params
    );
    return result.affectedRows > 0;
}

/**
 * Count dependent academic records for a course.
 */
async function countCourseDependencies(courseId) {
    const [[row]] = await pool.execute(
        `SELECT
            (SELECT COUNT(*) FROM enrollments  e WHERE e.course_id = ?) AS enrollments,
            (SELECT COUNT(*) FROM attendance   a WHERE a.course_id = ?) AS attendance,
            (SELECT COUNT(*) FROM assignments  a WHERE a.course_id = ?) AS assignments,
            (SELECT COUNT(*) FROM marks        m WHERE m.course_id = ?) AS marks,
            (SELECT COUNT(*) FROM timetable    t WHERE t.course_id = ?) AS timetable,
            (SELECT COUNT(*) FROM announcements ann WHERE ann.course_id = ?) AS announcements
           FROM dual`,
        [courseId, courseId, courseId, courseId, courseId, courseId]
    );
    return {
        enrollments:   Number(row.enrollments || 0),
        attendance:    Number(row.attendance || 0),
        assignments:    Number(row.assignments || 0),
        marks:          Number(row.marks || 0),
        timetable:      Number(row.timetable || 0),
        announcements:  Number(row.announcements || 0),
    };
}

async function deleteCourse(courseId) {
    const [result] = await pool.execute(
        `DELETE FROM courses WHERE id = ?`,
        [courseId]
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Course enrollments
 * ========================================================= */

async function getCourseStudents(courseId) {
    const [rows] = await pool.execute(
        `SELECT s.id AS student_id, s.student_id AS student_code, s.user_id,
                u.username, u.email, u.first_name, u.last_name, u.phone,
                u.is_active,
                s.department, s.program, s.semester, s.section, s.admission_year,
                e.enrolled_at, e.status AS enrollment_status
           FROM enrollments e
           JOIN students s ON s.id = e.student_id
           JOIN users    u ON u.id = s.user_id
          WHERE e.course_id = ?
       ORDER BY u.last_name ASC, u.first_name ASC`,
        [courseId]
    );
    return rows;
}

async function findEnrollment(courseId, studentId) {
    const [rows] = await pool.execute(
        `SELECT id, status FROM enrollments WHERE course_id = ? AND student_id = ? LIMIT 1`,
        [courseId, studentId]
    );
    return rows[0] || null;
}

async function enrollStudent(courseId, studentId) {
    const [result] = await pool.execute(
        `INSERT INTO enrollments (student_id, course_id, status) VALUES (?, ?, 'active')`,
        [studentId, courseId]
    );
    return result.insertId;
}

/**
 * Count academic records that depend on a (student, course) enrollment.
 */
async function countEnrollmentDependencies(courseId, studentId) {
    const [[row]] = await pool.execute(
        `SELECT
            (SELECT COUNT(*) FROM attendance  a WHERE a.course_id = ? AND a.student_id = ?) AS attendance,
            (SELECT COUNT(*) FROM marks       m WHERE m.course_id = ? AND m.student_id = ?) AS marks,
            (SELECT COUNT(*) FROM submissions s
               JOIN assignments a ON a.id = s.assignment_id
              WHERE a.course_id = ? AND s.student_id = ?) AS submissions
           FROM dual`,
        [courseId, studentId, courseId, studentId, courseId, studentId]
    );
    return {
        attendance:  Number(row.attendance || 0),
        marks:        Number(row.marks || 0),
        submissions:  Number(row.submissions || 0),
    };
}

async function removeEnrollment(courseId, studentId) {
    const [result] = await pool.execute(
        `DELETE FROM enrollments WHERE course_id = ? AND student_id = ?`,
        [courseId, studentId]
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Classrooms
 * ========================================================= */

async function listClassrooms({ roomType, search }) {
    let sql = `
        SELECT c.id, c.room_number, c.building, c.floor, c.capacity, c.room_type,
               c.created_at,
               (SELECT COUNT(*) FROM timetable t WHERE t.classroom_id = c.id) AS timetable_count
          FROM classrooms c
         WHERE 1=1`;
    const params = [];
    if (roomType) { sql += ` AND c.room_type = ?`; params.push(roomType); }
    if (search) {
        sql += ` AND (c.room_number LIKE ? OR c.building LIKE ?)`;
        const needle = `%${search}%`;
        params.push(needle, needle);
    }
    sql += ` ORDER BY c.building ASC, c.room_number ASC`;

    const [rows] = await pool.execute(sql, params);
    return rows;
}

async function getClassroom(classroomId) {
    const [rows] = await pool.execute(
        `SELECT c.id, c.room_number, c.building, c.floor, c.capacity, c.room_type,
                c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM timetable t WHERE t.classroom_id = c.id) AS timetable_count
           FROM classrooms c
          WHERE c.id = ?
          LIMIT 1`,
        [classroomId]
    );
    return rows[0] || null;
}

async function findClassroomByRoomBuilding(roomNumber, building) {
    const [rows] = await pool.execute(
        `SELECT id FROM classrooms WHERE room_number = ? AND building = ? LIMIT 1`,
        [roomNumber, building]
    );
    return rows[0] || null;
}

async function createClassroom({ room_number, building, floor, capacity, room_type }) {
    const [result] = await pool.execute(
        `INSERT INTO classrooms (room_number, building, floor, capacity, room_type)
         VALUES (?, ?, ?, ?, ?)`,
        [room_number, building, floor, capacity, room_type || "classroom"]
    );
    return result.insertId;
}

async function updateClassroom(classroomId, fields) {
    const sets = [];
    const params = [];
    const allowed = ["room_number", "building", "floor", "capacity", "room_type"];
    for (const key of allowed) {
        if (fields[key] !== undefined) {
            sets.push(`${key} = ?`);
            params.push(fields[key]);
        }
    }
    if (sets.length === 0) return false;
    params.push(classroomId);
    const [result] = await pool.execute(
        `UPDATE classrooms SET ${sets.join(", ")} WHERE id = ?`,
        params
    );
    return result.affectedRows > 0;
}

async function deleteClassroom(classroomId) {
    const [result] = await pool.execute(
        `DELETE FROM classrooms WHERE id = ?`,
        [classroomId]
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Timetable
 * ========================================================= */

async function listTimetable({ courseId, classroomId, dayOfWeek }) {
    let sql = `
        SELECT t.id, t.day_of_week, t.start_time, t.end_time,
                t.course_id, c.course_code, c.course_name,
                t.classroom_id, cr.room_number, cr.building, cr.floor,
                f.faculty_id AS faculty_code,
                u.first_name AS faculty_first_name, u.last_name AS faculty_last_name
           FROM timetable t
           JOIN courses      c  ON c.id  = t.course_id
           JOIN classrooms  cr  ON cr.id = t.classroom_id
           JOIN faculty      f  ON f.id  = c.faculty_id
           JOIN users        u  ON u.id  = f.user_id
          WHERE 1=1`;
    const params = [];
    if (courseId)    { sql += ` AND t.course_id = ?`;     params.push(Number(courseId)); }
    if (classroomId) { sql += ` AND t.classroom_id = ?`;  params.push(Number(classroomId)); }
    if (dayOfWeek !== undefined && dayOfWeek !== null && dayOfWeek !== "") {
        sql += ` AND t.day_of_week = ?`; params.push(Number(dayOfWeek));
    }
    sql += ` ORDER BY t.day_of_week ASC, t.start_time ASC`;

    const [rows] = await pool.execute(sql, params);
    return rows;
}

async function findTimetableById(timetableId) {
    const [rows] = await pool.execute(
        `SELECT t.id, t.day_of_week, t.start_time, t.end_time,
                t.course_id, t.classroom_id
           FROM timetable t
          WHERE t.id = ?
          LIMIT 1`,
        [timetableId]
    );
    return rows[0] || null;
}

/**
 * Detect time overlap with an existing timetable slot.
 *
 * Two slots overlap iff:
 *   existing.start_time < new.end_time AND existing.end_time > new.start_time
 *
 * We check BOTH:
 *  1. Classroom conflict (same classroom, same day, overlapping time) — exclude self.
 *  2. Course conflict    (same course, same day, overlapping time) — exclude self.
 *
 * Returns: { classroom_conflict, course_conflict } each containing the conflicting row or null.
 */
async function detectTimetableConflict({ timetableId, classroomId, courseId, dayOfWeek, startTime, endTime }) {
    // Classroom conflict
    const [classroomConflicts] = await pool.execute(
        `SELECT t.id, t.classroom_id, t.course_id, t.start_time, t.end_time,
                c.course_code, cr.room_number
           FROM timetable t
           JOIN courses     c  ON c.id  = t.course_id
           JOIN classrooms  cr ON cr.id = t.classroom_id
          WHERE t.classroom_id = ?
            AND t.day_of_week = ?
            AND t.start_time < ?
            AND t.end_time   > ?
            AND (? IS NULL OR t.id <> ?)
          LIMIT 1`,
        [classroomId, dayOfWeek, endTime, startTime, timetableId || null, timetableId || null]
    );

    // Course conflict
    const [courseConflicts] = await pool.execute(
        `SELECT t.id, t.classroom_id, t.course_id, t.start_time, t.end_time,
                c.course_code, cr.room_number
           FROM timetable t
           JOIN courses     c  ON c.id  = t.course_id
           JOIN classrooms  cr ON cr.id = t.classroom_id
          WHERE t.course_id = ?
            AND t.day_of_week = ?
            AND t.start_time < ?
            AND t.end_time   > ?
            AND (? IS NULL OR t.id <> ?)
          LIMIT 1`,
        [courseId, dayOfWeek, endTime, startTime, timetableId || null, timetableId || null]
    );

    return {
        classroom_conflict: classroomConflicts[0] || null,
        course_conflict:    courseConflicts[0] || null,
    };
}

async function createTimetable({ course_id, classroom_id, day_of_week, start_time, end_time }) {
    const [result] = await pool.execute(
        `INSERT INTO timetable (course_id, classroom_id, day_of_week, start_time, end_time)
         VALUES (?, ?, ?, ?, ?)`,
        [course_id, classroom_id, day_of_week, start_time, end_time]
    );
    return result.insertId;
}

async function updateTimetable(timetableId, fields) {
    const sets = [];
    const params = [];
    const allowed = ["course_id", "classroom_id", "day_of_week", "start_time", "end_time"];
    for (const key of allowed) {
        if (fields[key] !== undefined) {
            sets.push(`${key} = ?`);
            params.push(fields[key]);
        }
    }
    if (sets.length === 0) return false;
    params.push(timetableId);
    const [result] = await pool.execute(
        `UPDATE timetable SET ${sets.join(", ")} WHERE id = ?`,
        params
    );
    return result.affectedRows > 0;
}

async function deleteTimetable(timetableId) {
    const [result] = await pool.execute(
        `DELETE FROM timetable WHERE id = ?`,
        [timetableId]
    );
    return result.affectedRows > 0;
}

/* =========================================================
 *  Announcements
 * ========================================================= */

async function listAnnouncements({ targetRole, courseId, isActive }) {
    let sql = `
        SELECT ann.id, ann.title, ann.content, ann.target_role,
               ann.published_at, ann.expires_at, ann.is_active,
               ann.created_at, ann.updated_at, ann.course_id,
               c.course_code, c.course_name,
               u.first_name AS creator_first_name, u.last_name AS creator_last_name
          FROM announcements ann
     LEFT JOIN courses c ON c.id = ann.course_id
     LEFT JOIN users   u ON u.id = ann.created_by
         WHERE 1=1`;
    const params = [];
    if (targetRole) { sql += ` AND ann.target_role = ?`; params.push(targetRole); }
    if (courseId)    { sql += ` AND ann.course_id = ?`;   params.push(Number(courseId)); }
    if (isActive === "1" || isActive === "true" || isActive === 1) {
        sql += ` AND ann.is_active = 1`;
    } else if (isActive === "0" || isActive === "false" || isActive === 0) {
        sql += ` AND ann.is_active = 0`;
    }
    sql += ` ORDER BY ann.published_at DESC, ann.id DESC LIMIT 200`;

    const [rows] = await pool.execute(sql, params);
    return rows;
}

async function getAnnouncement(announcementId) {
    const [rows] = await pool.execute(
        `SELECT ann.id, ann.title, ann.content, ann.target_role,
                ann.published_at, ann.expires_at, ann.is_active,
                ann.created_at, ann.updated_at, ann.course_id, ann.created_by,
                c.course_code, c.course_name,
                u.first_name AS creator_first_name, u.last_name AS creator_last_name
           FROM announcements ann
      LEFT JOIN courses c ON c.id = ann.course_id
      LEFT JOIN users   u ON u.id = ann.created_by
          WHERE ann.id = ?
          LIMIT 1`,
        [announcementId]
    );
    return rows[0] || null;
}

async function createAnnouncement(adminUserId, { title, content, target_role, course_id, published_at, expires_at, is_active }) {
    const [result] = await pool.execute(
        `INSERT INTO announcements
            (title, content, created_by, course_id, target_role, published_at, expires_at, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            title, content, adminUserId,
            course_id || null,
            target_role || null,
            published_at || null,
            expires_at || null,
            is_active === undefined ? 1 : (is_active ? 1 : 0),
        ]
    );
    return result.insertId;
}

async function updateAnnouncement(announcementId, fields) {
    const sets = [];
    const params = [];
    const allowed = ["title", "content", "target_role", "course_id", "published_at", "expires_at", "is_active"];
    for (const key of allowed) {
        if (fields[key] !== undefined) {
            let v = fields[key];
            // Normalize is_active to integer
            if (key === "is_active") v = v ? 1 : 0;
            // Normalize course_id to null if empty string
            if (key === "course_id" && (v === "" || v === 0)) v = null;
            // Normalize target_role to null if empty string
            if (key === "target_role" && v === "") v = null;
            sets.push(`${key} = ?`);
            params.push(v);
        }
    }
    if (sets.length === 0) return false;
    params.push(announcementId);
    const [result] = await pool.execute(
        `UPDATE announcements SET ${sets.join(", ")} WHERE id = ?`,
        params
    );
    return result.affectedRows > 0;
}

async function deleteAnnouncement(announcementId) {
    const [result] = await pool.execute(
        `DELETE FROM announcements WHERE id = ?`,
        [announcementId]
    );
    return result.affectedRows > 0;
}

module.exports = {
    SAFE_USER_COLUMNS,
    toSafeUser,

    getProfile,
    getDashboardSummary,

    listUsers,
    getUserById,
    setUserStatus,
    countActiveAdmins,
    changeUserRole,
    countStudentAcademicRecords,
    countFacultyAcademicRecords,
    findStudentByUserId,
    findFacultyByUserId,

    listStudents,
    getStudentDetail,

    listFaculty,
    getFacultyDetail,

    listCourses,
    getCourseDetail,
    findCourseByCode,
    findFacultyById,
    createCourse,
    updateCourse,
    countCourseDependencies,
    deleteCourse,

    getCourseStudents,
    findEnrollment,
    enrollStudent,
    countEnrollmentDependencies,
    removeEnrollment,

    listClassrooms,
    getClassroom,
    findClassroomByRoomBuilding,
    createClassroom,
    updateClassroom,
    deleteClassroom,

    listTimetable,
    findTimetableById,
    detectTimetableConflict,
    createTimetable,
    updateTimetable,
    deleteTimetable,

    listAnnouncements,
    getAnnouncement,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
};
