/**
 * IntelliClass — backend/routes/notificationRoutes.js
 *
 * Notification endpoints. Every route requires authMiddleware.
 * Role is NOT restricted — student, faculty, and admin can all fetch
 * their role-aware notification summary.
 */

const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const ctrl = require("../controllers/notificationController");

router.use(authMiddleware);

router.get("/summary", ctrl.getSummary);

module.exports = router;
