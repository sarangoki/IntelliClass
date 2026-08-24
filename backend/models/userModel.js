/**
 * IntelliClass — backend/models/userModel.js
 * Data-access layer for users + students + faculty.
 *
 * Every query uses parameterized SQL to prevent injection.
 * No user input is ever interpolated into a query string.
 */

const { pool } = require("../config/db");

/* ---------- Safe projection ---------- */
/**
 * Columns that are safe to expose via API responses.
 * password_hash is intentionally excluded.
 */
const SAFE_COLUMNS = `
    id, username, email, role, first_name, last_name,
    phone, profile_image, is_active, created_at, updated_at
`;

/* ---------- Lookups ---------- */

async function findUserByEmail(email) {
    const [rows] = await pool.execute(
        `SELECT ${SAFE_COLUMNS}, password_hash FROM users WHERE email = ? LIMIT 1`,
        [email]
    );
    return rows[0] || null;
}

async function findUserByUsername(username) {
    const [rows] = await pool.execute(
        `SELECT id FROM users WHERE username = ? LIMIT 1`,
        [username]
    );
    return rows[0] || null;
}

async function findUserById(id) {
    const [rows] = await pool.execute(
        `SELECT ${SAFE_COLUMNS} FROM users WHERE id = ? LIMIT 1`,
        [id]
    );
    return rows[0] || null;
}

async function findUserPasswordHashById(id) {
    const [rows] = await pool.execute(
        `SELECT password_hash FROM users WHERE id = ? LIMIT 1`,
        [id]
    );
    return (rows[0] && rows[0].password_hash) || null;
}

/* ---------- Inserts (transactional) ---------- */

/**
 * Create a user + (optionally) the linked student/faculty record in one transaction.
 *
 * @param {object} params
 * @param {object} params.user
 * @param {string} params.user.username
 * @param {string} params.user.email
 * @param {string} params.user.password_hash
 * @param {"student"|"faculty"|"admin"} params.user.role
 * @param {string} params.user.first_name
 * @param {string} params.user.last_name
 * @param {string|null} [params.user.phone]
 * @param {object|null} [params.profile]   role-specific profile record
 * @returns {Promise<{ userId: number }>}
 */
async function createUserWithProfile({ user, profile }) {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        const [userResult] = await conn.execute(
            `INSERT INTO users
                (username, email, password_hash, role, first_name, last_name, phone)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                user.username,
                user.email,
                user.password_hash,
                user.role,
                user.first_name,
                user.last_name,
                user.phone || null,
            ]
        );
        const userId = userResult.insertId;

        if (user.role === "student" && profile) {
            await conn.execute(
                `INSERT INTO students
                    (user_id, student_id, department, program, semester, section, admission_year)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [
                    userId,
                    profile.student_id,
                    profile.department,
                    profile.program,
                    profile.semester,
                    profile.section || null,
                    profile.admission_year,
                ]
            );
        } else if (user.role === "faculty" && profile) {
            await conn.execute(
                `INSERT INTO faculty
                    (user_id, faculty_id, department, designation, specialization)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    userId,
                    profile.faculty_id,
                    profile.department,
                    profile.designation || null,
                    profile.specialization || null,
                ]
            );
        }

        await conn.commit();
        return { userId };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

/**
 * Update a user and their role-specific profile in a transaction.
 *
 * @param {number} userId
 * @param {string} role
 * @param {object} userUpdates - { first_name, last_name, phone }
 * @param {object|null} profileUpdates - role-specific fields
 */
async function updateUserWithProfile(userId, role, userUpdates, profileUpdates) {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        await conn.execute(
            `UPDATE users
             SET first_name = COALESCE(?, first_name),
                 last_name = COALESCE(?, last_name),
                 phone = ?
             WHERE id = ?`,
            [
                userUpdates.first_name !== undefined ? userUpdates.first_name : null,
                userUpdates.last_name !== undefined ? userUpdates.last_name : null,
                userUpdates.phone !== undefined ? userUpdates.phone : null, // allow null
                userId
            ]
        );

        if (role === "student" && profileUpdates) {
            await conn.execute(
                `UPDATE students
                 SET department = COALESCE(?, department),
                     program = COALESCE(?, program),
                     semester = COALESCE(?, semester),
                     section = ?
                 WHERE user_id = ?`,
                [
                    profileUpdates.department !== undefined ? profileUpdates.department : null,
                    profileUpdates.program !== undefined ? profileUpdates.program : null,
                    profileUpdates.semester !== undefined ? profileUpdates.semester : null,
                    profileUpdates.section !== undefined ? profileUpdates.section : null,
                    userId
                ]
            );
        } else if (role === "faculty" && profileUpdates) {
            await conn.execute(
                `UPDATE faculty
                 SET department = COALESCE(?, department),
                     designation = ?,
                     specialization = ?
                 WHERE user_id = ?`,
                [
                    profileUpdates.department !== undefined ? profileUpdates.department : null,
                    profileUpdates.designation !== undefined ? profileUpdates.designation : null,
                    profileUpdates.specialization !== undefined ? profileUpdates.specialization : null,
                    userId
                ]
            );
        }

        await conn.commit();
        return true;
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

/* ---------- Helpers ---------- */

async function updateUserPassword(userId, newPasswordHash) {
    await pool.execute(
        `UPDATE users SET password_hash = ? WHERE id = ?`,
        [newPasswordHash, userId]
    );
}

/**
 * Strip password_hash from a user row before returning it.
 * @param {object} user
 * @returns {object}
 */
function toSafeUser(user) {
    if (!user) return null;
    const { password_hash, ...safe } = user;
    return safe;
}

module.exports = {
    findUserByEmail,
    findUserByUsername,
    findUserById,
    findUserPasswordHashById,
    createUserWithProfile,
    updateUserWithProfile,
    updateUserPassword,
    toSafeUser,
};
