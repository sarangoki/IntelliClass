/**
 * IntelliClass — backend/controllers/notificationController.js
 * Returns a role-aware notification summary derived from existing data.
 *
 * SECURITY:
 *   - Every handler runs behind authMiddleware.
 *   - Identity always from req.user.userId.
 *   - No notification table is required — everything is computed from
 *     existing tables (messages, announcements, assignments, submissions).
 */

const notificationModel = require("../models/notificationModel");

exports.getSummary = async (req, res) => {
    try {
        const summary = await notificationModel.getSummary(req.user.userId, req.user.role);
        return res.status(200).json({
            success: true,
            data: summary,
        });
    } catch (err) {
        console.error("notificationController.getSummary:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};
