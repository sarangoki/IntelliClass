/**
 * IntelliClass — backend/routes/studentRoutes.js
 *
 * All STUDENT endpoints. Every route requires:
 *   authMiddleware  →  req.user = { userId, role }
 *   roleMiddleware("student")  →  only student role
 *
 * Identity is always taken from req.user.userId, never from req.body / req.params.
 */

const express = require("express");
const router = express.Router();

const authMiddleware  = require("../middleware/authMiddleware");
const roleMiddleware  = require("../middleware/roleMiddleware");

const ctrl = require("../controllers/studentController");

router.use(authMiddleware, roleMiddleware("student"));

/* Profile & dashboard */
router.get("/profile",    ctrl.getProfile);
router.get("/dashboard",  ctrl.getDashboard);

/* Courses */
router.get("/courses",            ctrl.getCourses);
router.get("/courses/:courseId",  ctrl.getCourseDetail);

/* Attendance */
router.get("/attendance",                  ctrl.getAttendance);
router.get("/attendance/:courseId",         ctrl.getAttendanceByCourse);

/* Assignments */
router.get("/assignments",                            ctrl.getAssignments);
router.get("/assignments/:assignmentId",              ctrl.getAssignmentDetail);
router.post("/assignments/:assignmentId/submit",      ctrl.submitAssignment);

/* Marks */
router.get("/marks",            ctrl.getMarks);
router.get("/marks/:courseId",  ctrl.getMarksByCourse);

/* Timetable */
router.get("/timetable",        ctrl.getTimetable);

/* Announcements */
router.get("/announcements",    ctrl.getAnnouncements);

module.exports = router;
