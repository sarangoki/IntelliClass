/**
 * IntelliClass — backend/routes/facultyRoutes.js
 *
 * All FACULTY endpoints. Every route requires:
 *   authMiddleware  →  req.user = { userId, role }
 *   roleMiddleware("faculty")  →  only faculty role
 *
 * Identity is always taken from req.user.userId, never from req.body / req.params.
 * Course ownership is always verified through faculty.user_id = req.user.userId.
 */

const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");

const ctrl = require("../controllers/facultyController");

router.use(authMiddleware, roleMiddleware("faculty"));

/* Profile & dashboard */
router.get("/profile",     ctrl.getProfile);
router.get("/dashboard",   ctrl.getDashboard);

/* Courses */
router.get("/courses",                    ctrl.getCourses);
router.get("/courses/:courseId",          ctrl.getCourseDetail);
router.get("/courses/:courseId/students",  ctrl.getCourseStudents);

/* Attendance */
router.get("/courses/:courseId/attendance",                ctrl.getCourseAttendance);
router.post("/courses/:courseId/attendance",                ctrl.markAttendance);
router.put("/courses/:courseId/attendance/:attendanceId",   ctrl.updateAttendance);

/* Assignments */
router.get("/courses/:courseId/assignments",     ctrl.getCourseAssignments);
router.post("/courses/:courseId/assignments",    ctrl.createAssignment);
router.get("/assignments/:assignmentId",         ctrl.getAssignmentDetail);
router.put("/assignments/:assignmentId",         ctrl.updateAssignment);

/* Submissions & grading */
router.get("/assignments/:assignmentId/submissions",  ctrl.getAssignmentSubmissions);
router.put("/submissions/:submissionId/grade",         ctrl.gradeSubmission);

/* Marks */
router.get("/courses/:courseId/marks",     ctrl.getCourseMarks);
router.post("/courses/:courseId/marks",    ctrl.createMark);
router.put("/marks/:markId",               ctrl.updateMark);

/* Timetable */
router.get("/timetable",        ctrl.getTimetable);

/* Announcements */
router.get("/announcements",                       ctrl.getAnnouncements);
router.post("/courses/:courseId/announcements",    ctrl.createCourseAnnouncement);

module.exports = router;
