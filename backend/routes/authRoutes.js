/**
 * IntelliClass — backend/routes/authRoutes.js
 * All authentication routes.
 *
 * Public:
 *   POST /api/auth/register
 *   POST /api/auth/login
 *
 * Protected (Bearer token required):
 *   GET  /api/auth/me
 *   GET  /api/auth/test          any authenticated role
 *   GET  /api/auth/test/student   student only
 *   GET  /api/auth/test/faculty   faculty only
 *   GET  /api/auth/test/admin     admin only
 */

const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");

/* ----- Public ----- */
router.post("/register", authController.register);
router.post("/login", authController.login);

/* ----- Protected (any authenticated role) ----- */
router.get("/me", authMiddleware, authController.me);
router.put("/profile", authMiddleware, authController.updateProfile);
router.put("/password", authMiddleware, authController.updatePassword);
router.get("/test", authMiddleware, authController.testAny);

/* ----- Role-restricted (TEMPORARY development endpoints) ----- */
router.get("/test/student", authMiddleware, roleMiddleware("student"), authController.testStudent);
router.get("/test/faculty", authMiddleware, roleMiddleware("faculty"), authController.testFaculty);
router.get("/test/admin",   authMiddleware, roleMiddleware("admin"),   authController.testAdmin);

module.exports = router;
