/**
 * IntelliClass — backend/routes/adminRoutes.js
 *
 * All ADMIN endpoints. Every route requires:
 *   authMiddleware  →  req.user = { userId, role }
 *   roleMiddleware("admin")  →  only admin role
 *
 * Identity is always taken from req.user.userId, never from req.body / req.params.
 */

const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");

const ctrl = require("../controllers/adminController");

router.use(authMiddleware, roleMiddleware("admin"));

/* Profile + dashboard */
router.get("/profile",   ctrl.getProfile);
router.get("/dashboard", ctrl.getDashboard);

/* Users */
router.post("/users",                       ctrl.createUser);
router.get("/users",                        ctrl.listUsers);
router.get("/users/:userId",                ctrl.getUserDetail);
router.put("/users/:userId/status",         ctrl.setUserStatus);
router.put("/users/:userId/role",           ctrl.setUserRole);

/* Students */
router.get("/students",                ctrl.listStudents);
router.get("/students/:studentId",      ctrl.getStudentDetail);

/* Faculty */
router.get("/faculty",                ctrl.listFaculty);
router.get("/faculty/:facultyId",     ctrl.getFacultyDetail);

/* Courses */
router.get("/courses",                          ctrl.listCourses);
router.post("/courses",                         ctrl.createCourse);
router.get("/courses/:courseId",                 ctrl.getCourseDetail);
router.put("/courses/:courseId",                 ctrl.updateCourse);
router.delete("/courses/:courseId",              ctrl.deleteCourse);

/* Course students / enrollments */
router.get("/courses/:courseId/students",                    ctrl.getCourseStudents);
router.post("/courses/:courseId/students/:studentId",        ctrl.enrollStudent);
router.delete("/courses/:courseId/students/:studentId",       ctrl.removeEnrollment);

/* Classrooms */
router.get("/classrooms",                          ctrl.listClassrooms);
router.post("/classrooms",                          ctrl.createClassroom);
router.get("/classrooms/:classroomId",              ctrl.getClassroom);
router.put("/classrooms/:classroomId",              ctrl.updateClassroom);
router.delete("/classrooms/:classroomId",            ctrl.deleteClassroom);

/* Timetable */
router.get("/timetable",                       ctrl.listTimetable);
router.post("/timetable",                       ctrl.createTimetable);
router.put("/timetable/:timetableId",            ctrl.updateTimetable);
router.delete("/timetable/:timetableId",         ctrl.deleteTimetable);

/* Announcements */
router.get("/announcements",                            ctrl.listAnnouncements);
router.post("/announcements",                            ctrl.createAnnouncement);
router.put("/announcements/:announcementId",              ctrl.updateAnnouncement);
router.delete("/announcements/:announcementId",           ctrl.deleteAnnouncement);

module.exports = router;
