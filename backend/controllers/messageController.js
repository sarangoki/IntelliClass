/**
 * IntelliClass — backend/controllers/messageController.js
 * All endpoints for the messaging system.
 *
 * SECURITY:
 *   - Every handler runs behind authMiddleware (no role restriction — student,
 *     faculty, and admin can all use messaging).
 *   - Sender is ALWAYS taken from req.user.userId (verified JWT).
 *   - Body-supplied sender_id is ignored.
 *   - Recipient validation: enforces role-pair rules (student→faculty,
 *     faculty→student/faculty, admin→any active user).
 *   - Message detail, mark-read, delete all verify the JWT user is either
 *     the sender or receiver (ownership check). Unknown IDs return 404
 *     to avoid leaking existence of other users' messages.
 *
 * Uses the existing `messages` table from Phase 2.
 */

const messageModel = require("../models/messageModel");

/* =========================================================
 *  Helpers
 * ========================================================= */

const isPositiveInt = (n) => Number.isInteger(Number(n)) && Number(n) > 0;

const MAX_SUBJECT_LENGTH = 200;
const MAX_MESSAGE_LENGTH = 10000;
const MIN_MESSAGE_LENGTH = 1;

/* =========================================================
 *  Recipients list
 *  GET /api/messages/recipients
 * ========================================================= */
exports.getRecipients = async (req, res) => {
    try {
        const rows = await messageModel.getValidRecipients(req.user.userId, req.user.role);
        // Strip any sensitive fields (none should be selected, but defensive)
        const safe = rows.map((u) => ({
            id: u.id,
            username: u.username,
            email: u.email,
            first_name: u.first_name,
            last_name: u.last_name,
            role: u.role,
            department: u.department || null,
        }));
        return res.status(200).json({ success: true, data: safe });
    } catch (err) {
        console.error("messageController.getRecipients:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Send message
 *  POST /api/messages
 *  Body: { receiver_id, subject, message }
 *  Sender always comes from req.user.userId — body sender_id is IGNORED.
 * ========================================================= */
exports.sendMessage = async (req, res) => {
    try {
        const body = req.body || {};

        const receiverId = Number(body.receiver_id);
        const subject = body.subject ? String(body.subject).trim() : "";
        const message = body.message ? String(body.message).trim() : "";

        // --- Validation ---
        if (!isPositiveInt(receiverId)) {
            return res.status(400).json({ success: false, message: "receiver_id is required and must be a positive integer" });
        }
        if (!subject) {
            return res.status(400).json({ success: false, message: "subject is required" });
        }
        if (subject.length > MAX_SUBJECT_LENGTH) {
            return res.status(400).json({ success: false, message: `subject must be ≤ ${MAX_SUBJECT_LENGTH} characters` });
        }
        if (!message) {
            return res.status(400).json({ success: false, message: "message is required" });
        }
        if (message.length > MAX_MESSAGE_LENGTH) {
            return res.status(400).json({ success: false, message: `message must be ≤ ${MAX_MESSAGE_LENGTH} characters` });
        }

        // --- Self-message protection (also enforced by DB trigger, but check early) ---
        if (receiverId === Number(req.user.userId)) {
            return res.status(400).json({ success: false, message: "Cannot send a message to yourself" });
        }

        // --- Recipient validation ---
        const recipient = await messageModel.findActiveUserById(receiverId);
        if (!recipient) {
            return res.status(404).json({ success: false, message: "Recipient not found" });
        }
        if (!recipient.is_active) {
            return res.status(400).json({ success: false, message: "Recipient account is inactive" });
        }

        // --- Role-pair authorization ---
        if (!messageModel.canSenderMessageRole(req.user.role, recipient.role)) {
            return res.status(403).json({
                success: false,
                message: `As a ${req.user.role}, you cannot send messages to a ${recipient.role}`,
            });
        }

        // --- Insert ---
        const messageId = await messageModel.sendMessage(req.user.userId, {
            receiverId,
            subject,
            message,
        });

        return res.status(201).json({
            success: true,
            message: "Message sent",
            data: {
                id: messageId,
                sender_id: req.user.userId,
                receiver_id: receiverId,
                subject,
                sent_at: new Date().toISOString(),
            },
        });
    } catch (err) {
        // Trigger-based self-message rejection surfaces here as SIGNAL SQLSTATE '45000'
        if (err && (err.code === "ER_SIGNAL_EXCEPTION" || (err.sqlMessage || "").includes("Sender and receiver"))) {
            return res.status(400).json({ success: false, message: "Cannot send a message to yourself" });
        }
        console.error("messageController.sendMessage:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Inbox
 *  GET /api/messages/inbox
 * ========================================================= */
exports.getInbox = async (req, res) => {
    try {
        const rows = await messageModel.getInbox(req.user.userId);
        const data = rows.map((m) => ({
            id: m.id,
            subject: m.subject,
            preview: previewText(m.message),
            is_read: Number(m.is_read),
            sent_at: m.sent_at,
            sender: {
                id: m.sender_id,
                username: m.sender_username,
                first_name: m.sender_first_name,
                last_name: m.sender_last_name,
                role: m.sender_role,
            },
        }));
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("messageController.getInbox:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Sent messages
 *  GET /api/messages/sent
 * ========================================================= */
exports.getSent = async (req, res) => {
    try {
        const rows = await messageModel.getSent(req.user.userId);
        const data = rows.map((m) => ({
            id: m.id,
            subject: m.subject,
            preview: previewText(m.message),
            is_read: Number(m.is_read),
            sent_at: m.sent_at,
            receiver: {
                id: m.receiver_id,
                username: m.receiver_username,
                first_name: m.receiver_first_name,
                last_name: m.receiver_last_name,
                role: m.receiver_role,
            },
        }));
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("messageController.getSent:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Unread count
 *  GET /api/messages/unread-count
 * ========================================================= */
exports.getUnreadCount = async (req, res) => {
    try {
        const unread = await messageModel.getUnreadCount(req.user.userId);
        return res.status(200).json({
            success: true,
            data: { unread },
        });
    } catch (err) {
        console.error("messageController.getUnreadCount:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Message detail
 *  GET /api/messages/:messageId
 *  Only the sender or receiver may view.
 * ========================================================= */
exports.getMessage = async (req, res) => {
    try {
        const messageId = req.params.messageId;
        if (!isPositiveInt(messageId)) {
            return res.status(400).json({ success: false, message: "Invalid message id" });
        }

        const m = await messageModel.getMessageDetail(req.user.userId, messageId);
        if (!m) {
            // 404 — do NOT reveal whether the message exists for another user.
            return res.status(404).json({ success: false, message: "Message not found" });
        }

        return res.status(200).json({
            success: true,
            data: {
                id: m.id,
                subject: m.subject,
                message: m.message,
                is_read: Number(m.is_read),
                sent_at: m.sent_at,
                sender: {
                    id: m.sender_id,
                    username: m.sender_username,
                    first_name: m.sender_first_name,
                    last_name: m.sender_last_name,
                    role: m.sender_role,
                },
                receiver: {
                    id: m.receiver_id,
                    username: m.receiver_username,
                    first_name: m.receiver_first_name,
                    last_name: m.receiver_last_name,
                    role: m.receiver_role,
                },
            },
        });
    } catch (err) {
        console.error("messageController.getMessage:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Mark message as read
 *  PUT /api/messages/:messageId/read
 *  Only the RECEIVER may do this.
 * ========================================================= */
exports.markAsRead = async (req, res) => {
    try {
        const messageId = req.params.messageId;
        if (!isPositiveInt(messageId)) {
            return res.status(400).json({ success: false, message: "Invalid message id" });
        }

        // Verify the JWT user is the RECEIVER of this message.
        const msg = await messageModel.findReceivedMessage(req.user.userId, messageId);
        if (!msg) {
            // 404 covers both "doesn't exist" and "you're not the receiver"
            // — avoids leaking existence.
            return res.status(404).json({ success: false, message: "Message not found or you are not the receiver" });
        }

        // Already read? Still return 200 (idempotent).
        if (Number(msg.is_read) === 1) {
            return res.status(200).json({ success: true, message: "Already marked as read" });
        }

        const updated = await messageModel.markAsRead(messageId);
        if (!updated) {
            return res.status(500).json({ success: false, message: "Failed to mark message as read" });
        }

        return res.status(200).json({ success: true, message: "Marked as read" });
    } catch (err) {
        console.error("messageController.markAsRead:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Delete message
 *  DELETE /api/messages/:messageId
 *
 *  The existing schema has a single shared `messages` row — no per-user
 *  deletion flag. Physically deleting the row would remove it from BOTH
 *  the sender's "Sent" view and the receiver's "Inbox" view.
 *
 *  Per the spec, we do NOT introduce destructive behavior. The endpoint
 *  returns a clear, friendly message instead of silently deleting.
 * ========================================================= */
exports.deleteMessage = async (req, res) => {
    try {
        const messageId = req.params.messageId;
        if (!isPositiveInt(messageId)) {
            return res.status(400).json({ success: false, message: "Invalid message id" });
        }

        // Verify ownership (sender or receiver) — otherwise 404.
        const owned = await messageModel.findOwnedMessage(req.user.userId, messageId);
        if (!owned) {
            return res.status(404).json({ success: false, message: "Message not found" });
        }

        // Schema doesn't support per-user deletion without affecting the other party.
        return res.status(200).json({
            success: false,
            message: "Message deletion is not available in the current version. The message is shared between sender and receiver.",
        });
    } catch (err) {
        console.error("messageController.deleteMessage:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Helpers
 * ========================================================= */

/**
 * Build a short preview string for inbox/sent list display.
 */
function previewText(message) {
    if (!message) return "";
    const truncated = message.length > 100 ? message.slice(0, 100) + "…" : message;
    return truncated.replace(/\s+/g, " ").trim();
}
