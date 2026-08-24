/**
 * IntelliClass — backend/models/messageModel.js
 * Data-access layer for the messaging system.
 *
 * SECURITY:
 *   - The sender is ALWAYS resolved from req.user.userId (verified JWT).
 *   - Body-supplied sender_id is NEVER trusted.
 *   - Every "owned" lookup (inbox, sent, message detail, mark-read, delete)
 *     is scoped to either sender_id or receiver_id matching the JWT user.
 *   - Recipient validation enforces role-pair rules
 *     (student↔faculty, admin→any active user).
 *
 * All queries use parameterized SQL with `?` placeholders.
 *
 * Uses the existing `messages` table from Phase 2 — no schema changes.
 */

const { pool } = require("../config/db");

/* =========================================================
 *  Allowed recipient rules
 *
 *  sender role    →  allowed recipient roles
 *  -------------------------------------------
 *  student        →  faculty
 *  faculty        →  student, faculty
 *  admin          →  student, faculty, admin
 * ========================================================= */
const RECIPIENT_RULES = {
    student: ["faculty"],
    faculty: ["student", "faculty"],
    admin:   ["student", "faculty", "admin"],
};

function canSenderMessageRole(senderRole, receiverRole) {
    const allowed = RECIPIENT_RULES[senderRole] || [];
    return allowed.includes(receiverRole);
}

/* =========================================================
 *  Recipients API
 * ========================================================= */

/**
 * Return the list of users the authenticated user is allowed to message.
 * Excludes password_hash, inactive users, and the sender themselves.
 */
async function getValidRecipients(senderUserId, senderRole) {
    const allowedRoles = RECIPIENT_RULES[senderRole] || [];
    if (allowedRoles.length === 0) return [];

    // Build IN clause safely (roles are static enum values, not user input)
    const placeholders = allowedRoles.map(() => "?").join(",");
    const [rows] = await pool.execute(
        `SELECT u.id, u.username, u.email, u.first_name, u.last_name, u.role,
                u.phone,
                (CASE WHEN u.role = 'student' THEN
                    (SELECT s.department FROM students s WHERE s.user_id = u.id LIMIT 1)
                 WHEN u.role = 'faculty' THEN
                    (SELECT f.department FROM faculty f WHERE f.user_id = u.id LIMIT 1)
                 ELSE NULL END) AS department
           FROM users u
          WHERE u.id <> ?
            AND u.is_active = 1
            AND u.role IN (${placeholders})
       ORDER BY u.role ASC, u.last_name ASC, u.first_name ASC
          LIMIT 200`,
        [senderUserId, ...allowedRoles]
    );
    return rows;
}

/* =========================================================
 *  Find recipient (for validation before insert)
 * ========================================================= */
async function findActiveUserById(userId) {
    const [rows] = await pool.execute(
        `SELECT id, username, email, role, first_name, last_name, is_active
           FROM users
          WHERE id = ? LIMIT 1`,
        [userId]
    );
    return rows[0] || null;
}

/* =========================================================
 *  Send message
 *  Sender is ALWAYS the JWT user. receiver_id comes from body.
 * ========================================================= */
async function sendMessage(senderUserId, { receiverId, subject, message }) {
    const [result] = await pool.execute(
        `INSERT INTO messages (sender_id, receiver_id, subject, message, is_read, sent_at)
         VALUES (?, ?, ?, ?, 0, NOW())`,
        [senderUserId, receiverId, subject, message]
    );
    return result.insertId;
}

/* =========================================================
 *  Inbox — messages where the JWT user is the receiver
 * ========================================================= */
async function getInbox(userId) {
    const [rows] = await pool.execute(
        `SELECT m.id, m.subject, m.message, m.is_read, m.sent_at,
                m.sender_id,
                u.username  AS sender_username,
                u.first_name AS sender_first_name,
                u.last_name  AS sender_last_name,
                u.role      AS sender_role
           FROM messages m
           JOIN users    u ON u.id = m.sender_id
          WHERE m.receiver_id = ?
       ORDER BY m.sent_at DESC, m.id DESC`,
        [userId]
    );
    return rows;
}

/* =========================================================
 *  Sent — messages where the JWT user is the sender
 * ========================================================= */
async function getSent(userId) {
    const [rows] = await pool.execute(
        `SELECT m.id, m.subject, m.message, m.is_read, m.sent_at,
                m.receiver_id,
                u.username  AS receiver_username,
                u.first_name AS receiver_first_name,
                u.last_name  AS receiver_last_name,
                u.role      AS receiver_role
           FROM messages m
           JOIN users    u ON u.id = m.receiver_id
          WHERE m.sender_id = ?
       ORDER BY m.sent_at DESC, m.id DESC`,
        [userId]
    );
    return rows;
}

/* =========================================================
 *  Unread count — only messages where the JWT user is receiver
 * ========================================================= */
async function getUnreadCount(userId) {
    const [[row]] = await pool.execute(
        `SELECT COUNT(*) AS unread
           FROM messages
          WHERE receiver_id = ? AND is_read = 0`,
        [userId]
    );
    return Number(row.unread || 0);
}

/* =========================================================
 *  Find a message owned by the JWT user (as sender OR receiver)
 *  Returns null if not owned — used for IDOR protection.
 * ========================================================= */
async function findOwnedMessage(userId, messageId) {
    const [rows] = await pool.execute(
        `SELECT m.id, m.sender_id, m.receiver_id, m.subject, m.message,
                m.is_read, m.sent_at
           FROM messages m
          WHERE m.id = ?
            AND (m.sender_id = ? OR m.receiver_id = ?)
          LIMIT 1`,
        [messageId, userId, userId]
    );
    return rows[0] || null;
}

/**
 * Find a message where the JWT user is the RECEIVER specifically.
 * Used for mark-as-read (only the receiver can change read state).
 */
async function findReceivedMessage(userId, messageId) {
    const [rows] = await pool.execute(
        `SELECT id, sender_id, receiver_id, is_read
           FROM messages
          WHERE id = ? AND receiver_id = ?
          LIMIT 1`,
        [messageId, userId]
    );
    return rows[0] || null;
}

/**
 * Get full message detail with sender/receiver user info.
 * Caller must verify ownership via findOwnedMessage first.
 */
async function getMessageDetail(userId, messageId) {
    const [rows] = await pool.execute(
        `SELECT m.id, m.subject, m.message, m.is_read, m.sent_at,
                m.sender_id, m.receiver_id,
                su.username  AS sender_username,
                su.first_name AS sender_first_name,
                su.last_name  AS sender_last_name,
                su.role       AS sender_role,
                ru.username  AS receiver_username,
                ru.first_name AS receiver_first_name,
                ru.last_name  AS receiver_last_name,
                ru.role       AS receiver_role
           FROM messages m
           JOIN users su ON su.id = m.sender_id
           JOIN users ru ON ru.id = m.receiver_id
          WHERE m.id = ?
            AND (m.sender_id = ? OR m.receiver_id = ?)
          LIMIT 1`,
        [messageId, userId, userId]
    );
    return rows[0] || null;
}

/* =========================================================
 *  Mark message as read (receiver only)
 * ========================================================= */
async function markAsRead(messageId) {
    const [result] = await pool.execute(
        `UPDATE messages SET is_read = 1 WHERE id = ?`,
        [messageId]
    );
    return result.affectedRows > 0;
}

module.exports = {
    RECIPIENT_RULES,
    canSenderMessageRole,
    getValidRecipients,
    findActiveUserById,
    sendMessage,
    getInbox,
    getSent,
    getUnreadCount,
    findOwnedMessage,
    findReceivedMessage,
    getMessageDetail,
    markAsRead,
};
