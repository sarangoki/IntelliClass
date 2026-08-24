/**
 * IntelliClass — backend/routes/messageRoutes.js
 *
 * All messaging endpoints. Every route requires authMiddleware.
 * Role is NOT restricted — student, faculty, and admin can all use messaging.
 * Sender identity always comes from req.user.userId (verified JWT).
 */

const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const ctrl = require("../controllers/messageController");

router.use(authMiddleware);

/* Recipients list (role-aware) */
router.get("/recipients",     ctrl.getRecipients);

/* Inbox + sent + unread count */
router.get("/inbox",           ctrl.getInbox);
router.get("/sent",            ctrl.getSent);
router.get("/unread-count",   ctrl.getUnreadCount);

/* Single message: view, mark-read, delete */
router.get("/:messageId",           ctrl.getMessage);
router.put("/:messageId/read",     ctrl.markAsRead);
router.delete("/:messageId",       ctrl.deleteMessage);

/* Send new message (POST on the collection) */
router.post("/",                   ctrl.sendMessage);

module.exports = router;
