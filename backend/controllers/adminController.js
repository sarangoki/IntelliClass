/**
 * IntelliClass — backend/controllers/adminController.js
 * All endpoints for the authenticated ADMIN.
 *
 * SECURITY:
 *   - Every handler runs behind authMiddleware + roleMiddleware("admin")
 *     so req.user.userId is guaranteed to be a verified admin identity.
 *   - Self-deactivation protection: an admin cannot deactivate their own account.
 *   - Last-admin protection: an admin cannot remove the last active admin
 *     (via role change or deactivation).
 *   - Destructive-operation protection: courses, classrooms, enrollments
 *     cannot be deleted if they have dependent academic records.
 *   - Timetable conflict detection: classroom + course overlaps return 409.
 *   - Body-supplied admin_id / created_by are ignored — JWT identity is the
 *     only source of truth.
 */

const adminModel = require("../models/adminModel");
const userModel = require("../models/userModel");
const { hashPassword } = require("../utils/password");

/* =========================================================
 *  Helpers
 * ========================================================= */

const isPositiveInt = (n) => Number.isInteger(Number(n)) && Number(n) > 0;

const ALLOWED_ROLES = ["student", "faculty", "admin"];
const ALLOWED_ROOM_TYPES = ["classroom", "lab", "seminar_hall"];
const ALLOWED_TARGET_ROLES = [null, "", "student", "faculty", "admin"];
const ALLOWED_ASSESSMENT_TYPES = ["internal", "assignment", "model_exam", "final", "other"];

const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}(:\d{2})?$/;

/* =========================================================
 *  Profile + Dashboard
 * ========================================================= */
exports.getProfile = async (req, res) => {
    try {
        const u = await adminModel.getProfile(req.user.userId);
        if (!u) {
            return res.status(404).json({ success: false, message: "Admin profile not found" });
        }
        return res.status(200).json({ success: true, data: u });
    } catch (err) {
        console.error("adminController.getProfile:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getDashboard = async (req, res) => {
    try {
        const data = await adminModel.getDashboardSummary();
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("adminController.getDashboard:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Users — list / detail / status / role
 * ========================================================= */
exports.createUser = async (req, res) => {
    try {
        const { username, email, password, first_name, last_name, phone, role, ...profileData } = req.body;

        if (!username || !email || !password || !first_name || !last_name || !role) {
            return res.status(400).json({ success: false, message: "Missing required fields" });
        }
        if (!ALLOWED_ROLES.includes(role)) {
            return res.status(400).json({ success: false, message: "Invalid role" });
        }

        const existingEmail = await userModel.findUserByEmail(email);
        if (existingEmail) return res.status(409).json({ success: false, message: "Email already in use" });
        
        const existingUsername = await userModel.findUserByUsername(username);
        if (existingUsername) return res.status(409).json({ success: false, message: "Username already taken" });

        const password_hash = await hashPassword(password);

        let profile = null;
        if (role === "student") {
            profile = {
                student_id: profileData.student_id || `STU${Date.now()}`,
                department: profileData.department || "Unassigned",
                program: profileData.program || "Unassigned",
                semester: profileData.semester ? parseInt(profileData.semester, 10) : 1,
                section: profileData.section || null,
                admission_year: profileData.admission_year ? parseInt(profileData.admission_year, 10) : new Date().getFullYear(),
            };
        } else if (role === "faculty") {
            profile = {
                faculty_id: profileData.faculty_id || `FAC${Date.now()}`,
                department: profileData.department || "Unassigned",
                designation: profileData.designation || null,
                specialization: profileData.specialization || null,
            };
        }

        const { userId } = await userModel.createUserWithProfile({
            user: { username, email, password_hash, role, first_name, last_name, phone },
            profile
        });

        return res.status(201).json({ success: true, message: "User created successfully", data: { userId } });
    } catch (err) {
        console.error("adminController.createUser:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.listUsers = async (req, res) => {
    try {
        const { role, is_active, search } = req.query || {};
        if (role && !ALLOWED_ROLES.includes(role)) {
            return res.status(400).json({ success: false, message: "Invalid role filter" });
        }
        const rows = await adminModel.listUsers({ role, isActive: is_active, search });
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.listUsers:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getUserDetail = async (req, res) => {
    try {
        const userId = req.params.userId;
        if (!isPositiveInt(userId)) {
            return res.status(400).json({ success: false, message: "Invalid user id" });
        }
        const u = await adminModel.getUserById(userId);
        if (!u) {
            return res.status(404).json({ success: false, message: "User not found" });
        }
        return res.status(200).json({ success: true, data: u });
    } catch (err) {
        console.error("adminController.getUserDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.setUserStatus = async (req, res) => {
    try {
        const userId = req.params.userId;
        if (!isPositiveInt(userId)) {
            return res.status(400).json({ success: false, message: "Invalid user id" });
        }

        const { is_active } = req.body || {};
        let activeValue;
        if (is_active === true || is_active === 1 || is_active === "1" || is_active === "true") {
            activeValue = true;
        } else if (is_active === false || is_active === 0 || is_active === "0" || is_active === "false") {
            activeValue = false;
        } else {
            return res.status(400).json({ success: false, message: "is_active must be a boolean" });
        }

        // Self-deactivation protection
        if (!activeValue && Number(userId) === Number(req.user.userId)) {
            return res.status(403).json({
                success: false,
                message: "Administrators cannot deactivate their own account.",
            });
        }

        // Last-admin protection (if target is admin and we're deactivating)
        const targetUser = await adminModel.getUserById(userId);
        if (!targetUser) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        if (targetUser.role === "admin" && !activeValue) {
            const otherActiveAdmins = await adminModel.countActiveAdmins(userId);
            if (otherActiveAdmins === 0) {
                return res.status(403).json({
                    success: false,
                    message: "Cannot deactivate the last active administrator.",
                });
            }
        }

        const updated = await adminModel.setUserStatus(userId, activeValue);
        if (!updated) {
            return res.status(500).json({ success: false, message: "Failed to update user status" });
        }

        const refreshed = await adminModel.getUserById(userId);
        return res.status(200).json({
            success: true,
            message: `User ${activeValue ? "activated" : "deactivated"}`,
            data: refreshed,
        });
    } catch (err) {
        console.error("adminController.setUserStatus:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.setUserRole = async (req, res) => {
    try {
        const userId = req.params.userId;
        if (!isPositiveInt(userId)) {
            return res.status(400).json({ success: false, message: "Invalid user id" });
        }

        const { role } = req.body || {};
        if (!role || !ALLOWED_ROLES.includes(role)) {
            return res.status(400).json({
                success: false,
                message: "role must be one of: student, faculty, admin",
            });
        }

        // Self-role-change protection
        if (Number(userId) === Number(req.user.userId) && role !== "admin") {
            // Would demote self — check last-admin
            const otherActiveAdmins = await adminModel.countActiveAdmins(userId);
            if (otherActiveAdmins === 0) {
                return res.status(403).json({
                    success: false,
                    message: "Cannot change your own role — you are the last active administrator.",
                });
            }
        }

        const result = await adminModel.changeUserRole(userId, role);

        if (result.error === "not_found") {
            return res.status(404).json({ success: false, message: "User not found" });
        }
        if (result.error === "no_change") {
            return res.status(200).json({
                success: true,
                message: "User already has this role",
                data: { old_role: result.oldRole, new_role: role },
            });
        }
        if (result.error === "last_admin") {
            return res.status(403).json({
                success: false,
                message: "Cannot change role — you are the last active administrator.",
            });
        }
        if (result.error === "has_academic_records") {
            return res.status(409).json({
                success: false,
                message: "Cannot change student → faculty: user has academic records (marks, attendance, submissions, or enrollments). Remove those records first.",
                data: result.detail,
            });
        }
        if (result.error === "has_courses") {
            return res.status(409).json({
                success: false,
                message: "Cannot change faculty → student: user teaches courses. Reassign those courses first.",
                data: result.detail,
            });
        }

        return res.status(200).json({
            success: true,
            message: "Role updated",
            data: { user_id: Number(userId), old_role: result.oldRole, new_role: role },
        });
    } catch (err) {
        console.error("adminController.setUserRole:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Students (admin view)
 * ========================================================= */
exports.listStudents = async (req, res) => {
    try {
        const { department, program, semester, section, search } = req.query || {};
        const rows = await adminModel.listStudents({ department, program, semester, section, search });
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.listStudents:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getStudentDetail = async (req, res) => {
    try {
        const studentId = req.params.studentId;
        if (!isPositiveInt(studentId)) {
            return res.status(400).json({ success: false, message: "Invalid student id" });
        }
        const s = await adminModel.getStudentDetail(studentId);
        if (!s) {
            return res.status(404).json({ success: false, message: "Student not found" });
        }
        return res.status(200).json({ success: true, data: s });
    } catch (err) {
        console.error("adminController.getStudentDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Faculty (admin view)
 * ========================================================= */
exports.listFaculty = async (req, res) => {
    try {
        const { department, designation, search } = req.query || {};
        const rows = await adminModel.listFaculty({ department, designation, search });
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.listFaculty:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getFacultyDetail = async (req, res) => {
    try {
        const facultyId = req.params.facultyId;
        if (!isPositiveInt(facultyId)) {
            return res.status(400).json({ success: false, message: "Invalid faculty id" });
        }
        const f = await adminModel.getFacultyDetail(facultyId);
        if (!f) {
            return res.status(404).json({ success: false, message: "Faculty not found" });
        }
        return res.status(200).json({ success: true, data: f });
    } catch (err) {
        console.error("adminController.getFacultyDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Courses — list / create / detail / update / delete
 * ========================================================= */
exports.listCourses = async (req, res) => {
    try {
        const { department, semester, faculty_id, search } = req.query || {};
        const rows = await adminModel.listCourses({
            department,
            semester,
            facultyId: faculty_id,
            search,
        });
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.listCourses:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getCourseDetail = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }
        const c = await adminModel.getCourseDetail(courseId);
        if (!c) {
            return res.status(404).json({ success: false, message: "Course not found" });
        }
        // Include dependency counts so admin knows whether deletion is safe
        const deps = await adminModel.countCourseDependencies(courseId);
        return res.status(200).json({
            success: true,
            data: { ...c, dependencies: deps },
        });
    } catch (err) {
        console.error("adminController.getCourseDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.createCourse = async (req, res) => {
    try {
        const { course_code, course_name, description, credits, department, semester, section, faculty_id } = req.body || {};

        // Validate
        if (!course_code || typeof course_code !== "string" || course_code.trim().length === 0) {
            return res.status(400).json({ success: false, message: "course_code is required" });
        }
        if (!course_name || typeof course_name !== "string" || course_name.trim().length === 0) {
            return res.status(400).json({ success: false, message: "course_name is required" });
        }
        if (!department || typeof department !== "string" || department.trim().length === 0) {
            return res.status(400).json({ success: false, message: "department is required" });
        }
        const sem = Number(semester);
        if (!Number.isInteger(sem) || sem < 1 || sem > 12) {
            return res.status(400).json({ success: false, message: "semester must be an integer 1-12" });
        }
        const creditsNum = Number(credits);
        if (!Number.isFinite(creditsNum) || creditsNum <= 0) {
            return res.status(400).json({ success: false, message: "credits must be a positive number" });
        }
        if (!isPositiveInt(faculty_id)) {
            return res.status(400).json({ success: false, message: "faculty_id is required" });
        }

        // Check course_code uniqueness
        const existing = await adminModel.findCourseByCode(course_code.trim());
        if (existing) {
            return res.status(409).json({ success: false, message: "course_code already exists" });
        }

        // Verify faculty exists
        const faculty = await adminModel.findFacultyById(faculty_id);
        if (!faculty) {
            return res.status(400).json({ success: false, message: "faculty_id does not reference an existing faculty record" });
        }

        const insertId = await adminModel.createCourse({
            course_code: course_code.trim(),
            course_name: course_name.trim(),
            description: description ? String(description).trim() : null,
            credits: creditsNum,
            department: department.trim(),
            semester: sem,
            section: section ? String(section).trim() : null,
            faculty_id: Number(faculty_id),
        });

        return res.status(201).json({
            success: true,
            message: "Course created",
            data: { id: insertId, course_code: course_code.trim() },
        });
    } catch (err) {
        console.error("adminController.createCourse:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.updateCourse = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        const body = req.body || {};
        // course_code is immutable through this endpoint (matches existing schema UNIQUE protection)
        // faculty_id, if provided, must reference an existing faculty
        if (body.faculty_id !== undefined) {
            if (!isPositiveInt(body.faculty_id)) {
                return res.status(400).json({ success: false, message: "faculty_id must be a positive integer" });
            }
            const faculty = await adminModel.findFacultyById(body.faculty_id);
            if (!faculty) {
                return res.status(400).json({ success: false, message: "faculty_id does not reference an existing faculty record" });
            }
        }
        if (body.credits !== undefined) {
            const c = Number(body.credits);
            if (!Number.isFinite(c) || c <= 0) {
                return res.status(400).json({ success: false, message: "credits must be a positive number" });
            }
            body.credits = c;
        }
        if (body.semester !== undefined) {
            const s = Number(body.semester);
            if (!Number.isInteger(s) || s < 1 || s > 12) {
                return res.status(400).json({ success: false, message: "semester must be 1-12" });
            }
            body.semester = s;
        }

        const updated = await adminModel.updateCourse(courseId, body);
        if (!updated) {
            return res.status(200).json({ success: true, message: "No fields to update" });
        }
        return res.status(200).json({ success: true, message: "Course updated" });
    } catch (err) {
        console.error("adminController.updateCourse:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.deleteCourse = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        // Verify course exists
        const course = await adminModel.getCourseDetail(courseId);
        if (!course) {
            return res.status(404).json({ success: false, message: "Course not found" });
        }

        // Check dependent academic records
        const deps = await adminModel.countCourseDependencies(courseId);
        const totalDeps = deps.enrollments + deps.attendance + deps.assignments + deps.marks + deps.timetable + deps.announcements;
        if (totalDeps > 0) {
            return res.status(409).json({
                success: false,
                message: "Course cannot be deleted because academic records exist. Remove dependent records first.",
                data: deps,
            });
        }

        const deleted = await adminModel.deleteCourse(courseId);
        if (!deleted) {
            return res.status(500).json({ success: false, message: "Failed to delete course" });
        }

        return res.status(200).json({ success: true, message: "Course deleted" });
    } catch (err) {
        console.error("adminController.deleteCourse:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Course enrollments
 * ========================================================= */
exports.getCourseStudents = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }
        const course = await adminModel.getCourseDetail(courseId);
        if (!course) {
            return res.status(404).json({ success: false, message: "Course not found" });
        }
        const rows = await adminModel.getCourseStudents(courseId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.getCourseStudents:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.enrollStudent = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        const studentId = req.params.studentId;
        if (!isPositiveInt(courseId) || !isPositiveInt(studentId)) {
            return res.status(400).json({ success: false, message: "Invalid id" });
        }

        // Course must exist
        const course = await adminModel.getCourseDetail(courseId);
        if (!course) {
            return res.status(404).json({ success: false, message: "Course not found" });
        }

        // Student must exist
        const [studentRows] = await require("../config/db").pool.execute(
            `SELECT id FROM students WHERE id = ? LIMIT 1`,
            [studentId]
        );
        if (studentRows.length === 0) {
            return res.status(404).json({ success: false, message: "Student not found" });
        }

        // Duplicate enrollment?
        const existing = await adminModel.findEnrollment(courseId, studentId);
        if (existing) {
            return res.status(409).json({
                success: false,
                message: `Student is already enrolled (status: ${existing.status})`,
            });
        }

        const insertId = await adminModel.enrollStudent(courseId, studentId);
        return res.status(201).json({
            success: true,
            message: "Student enrolled",
            data: { enrollment_id: insertId, course_id: Number(courseId), student_id: Number(studentId) },
        });
    } catch (err) {
        console.error("adminController.enrollStudent:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.removeEnrollment = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        const studentId = req.params.studentId;
        if (!isPositiveInt(courseId) || !isPositiveInt(studentId)) {
            return res.status(400).json({ success: false, message: "Invalid id" });
        }

        const existing = await adminModel.findEnrollment(courseId, studentId);
        if (!existing) {
            return res.status(404).json({ success: false, message: "Enrollment not found" });
        }

        // Check for dependent academic records
        const deps = await adminModel.countEnrollmentDependencies(courseId, studentId);
        const totalDeps = deps.attendance + deps.marks + deps.submissions;
        if (totalDeps > 0) {
            return res.status(409).json({
                success: false,
                message: "Cannot remove enrollment because academic records exist (attendance, marks, or submissions). Remove those records first.",
                data: deps,
            });
        }

        const deleted = await adminModel.removeEnrollment(courseId, studentId);
        if (!deleted) {
            return res.status(500).json({ success: false, message: "Failed to remove enrollment" });
        }
        return res.status(200).json({ success: true, message: "Enrollment removed" });
    } catch (err) {
        console.error("adminController.removeEnrollment:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Classrooms — list / create / detail / update / delete
 * ========================================================= */
exports.listClassrooms = async (req, res) => {
    try {
        const { room_type, search } = req.query || {};
        if (room_type && !ALLOWED_ROOM_TYPES.includes(room_type)) {
            return res.status(400).json({ success: false, message: "Invalid room_type" });
        }
        const rows = await adminModel.listClassrooms({ roomType: room_type, search });
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.listClassrooms:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getClassroom = async (req, res) => {
    try {
        const classroomId = req.params.classroomId;
        if (!isPositiveInt(classroomId)) {
            return res.status(400).json({ success: false, message: "Invalid classroom id" });
        }
        const c = await adminModel.getClassroom(classroomId);
        if (!c) {
            return res.status(404).json({ success: false, message: "Classroom not found" });
        }
        return res.status(200).json({ success: true, data: c });
    } catch (err) {
        console.error("adminController.getClassroom:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.createClassroom = async (req, res) => {
    try {
        const { room_number, building, floor, capacity, room_type } = req.body || {};

        if (!room_number || typeof room_number !== "string" || room_number.trim().length === 0) {
            return res.status(400).json({ success: false, message: "room_number is required" });
        }
        if (!building || typeof building !== "string" || building.trim().length === 0) {
            return res.status(400).json({ success: false, message: "building is required" });
        }
        const floorNum = Number(floor);
        if (!Number.isInteger(floorNum) || floorNum < -5 || floorNum > 50) {
            return res.status(400).json({ success: false, message: "floor must be an integer between -5 and 50" });
        }
        const capNum = Number(capacity);
        if (!Number.isInteger(capNum) || capNum <= 0) {
            return res.status(400).json({ success: false, message: "capacity must be a positive integer" });
        }
        const rt = room_type || "classroom";
        if (!ALLOWED_ROOM_TYPES.includes(rt)) {
            return res.status(400).json({ success: false, message: "room_type must be one of: classroom, lab, seminar_hall" });
        }

        // Duplicate prevention
        const existing = await adminModel.findClassroomByRoomBuilding(room_number.trim(), building.trim());
        if (existing) {
            return res.status(409).json({ success: false, message: "Classroom already exists (room_number + building must be unique)" });
        }

        const insertId = await adminModel.createClassroom({
            room_number: room_number.trim(),
            building: building.trim(),
            floor: floorNum,
            capacity: capNum,
            room_type: rt,
        });

        return res.status(201).json({
            success: true,
            message: "Classroom created",
            data: { id: insertId },
        });
    } catch (err) {
        console.error("adminController.createClassroom:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.updateClassroom = async (req, res) => {
    try {
        const classroomId = req.params.classroomId;
        if (!isPositiveInt(classroomId)) {
            return res.status(400).json({ success: false, message: "Invalid classroom id" });
        }

        const body = req.body || {};

        if (body.capacity !== undefined) {
            const c = Number(body.capacity);
            if (!Number.isInteger(c) || c <= 0) {
                return res.status(400).json({ success: false, message: "capacity must be a positive integer" });
            }
            body.capacity = c;
        }
        if (body.floor !== undefined) {
            const f = Number(body.floor);
            if (!Number.isInteger(f) || f < -5 || f > 50) {
                return res.status(400).json({ success: false, message: "floor must be an integer between -5 and 50" });
            }
            body.floor = f;
        }
        if (body.room_type !== undefined && !ALLOWED_ROOM_TYPES.includes(body.room_type)) {
            return res.status(400).json({ success: false, message: "room_type must be one of: classroom, lab, seminar_hall" });
        }

        // If room_number + building are both being changed, check uniqueness
        if (body.room_number !== undefined && body.building !== undefined) {
            const existing = await adminModel.findClassroomByRoomBuilding(body.room_number.trim(), body.building.trim());
            if (existing && Number(existing.id) !== Number(classroomId)) {
                return res.status(409).json({ success: false, message: "Classroom already exists (room_number + building must be unique)" });
            }
        }

        const updated = await adminModel.updateClassroom(classroomId, body);
        if (!updated) {
            return res.status(200).json({ success: true, message: "No fields to update" });
        }
        return res.status(200).json({ success: true, message: "Classroom updated" });
    } catch (err) {
        console.error("adminController.updateClassroom:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.deleteClassroom = async (req, res) => {
    try {
        const classroomId = req.params.classroomId;
        if (!isPositiveInt(classroomId)) {
            return res.status(400).json({ success: false, message: "Invalid classroom id" });
        }

        const classroom = await adminModel.getClassroom(classroomId);
        if (!classroom) {
            return res.status(404).json({ success: false, message: "Classroom not found" });
        }

        // Check timetable references
        if (Number(classroom.timetable_count) > 0) {
            return res.status(409).json({
                success: false,
                message: `Cannot delete classroom — it is referenced by ${classroom.timetable_count} timetable entry/entries. Remove those first.`,
                data: { timetable_count: Number(classroom.timetable_count) },
            });
        }

        const deleted = await adminModel.deleteClassroom(classroomId);
        if (!deleted) {
            return res.status(500).json({ success: false, message: "Failed to delete classroom" });
        }
        return res.status(200).json({ success: true, message: "Classroom deleted" });
    } catch (err) {
        console.error("adminController.deleteClassroom:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Timetable — list / create / update / delete
 * ========================================================= */
exports.listTimetable = async (req, res) => {
    try {
        const { course_id, classroom_id, day_of_week } = req.query || {};
        const rows = await adminModel.listTimetable({
            courseId: course_id,
            classroomId: classroom_id,
            dayOfWeek: day_of_week,
        });
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.listTimetable:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.createTimetable = async (req, res) => {
    try {
        const { course_id, classroom_id, day_of_week, start_time, end_time } = req.body || {};

        if (!isPositiveInt(course_id)) {
            return res.status(400).json({ success: false, message: "course_id is required" });
        }
        if (!isPositiveInt(classroom_id)) {
            return res.status(400).json({ success: false, message: "classroom_id is required" });
        }
        const dayNum = Number(day_of_week);
        if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 6) {
            return res.status(400).json({ success: false, message: "day_of_week must be 1-6 (Mon-Sat)" });
        }
        if (!start_time || !TIME_REGEX.test(start_time)) {
            return res.status(400).json({ success: false, message: "start_time is required (HH:MM or HH:MM:SS)" });
        }
        if (!end_time || !TIME_REGEX.test(end_time)) {
            return res.status(400).json({ success: false, message: "end_time is required (HH:MM or HH:MM:SS)" });
        }

        // Normalize to HH:MM:SS
        const normStart = start_time.length === 5 ? `${start_time}:00` : start_time;
        const normEnd = end_time.length === 5 ? `${end_time}:00` : end_time;

        if (normEnd <= normStart) {
            return res.status(400).json({ success: false, message: "end_time must be later than start_time" });
        }

        // Verify course exists
        const course = await adminModel.getCourseDetail(course_id);
        if (!course) {
            return res.status(404).json({ success: false, message: "Course not found" });
        }
        // Verify classroom exists
        const classroom = await adminModel.getClassroom(classroom_id);
        if (!classroom) {
            return res.status(404).json({ success: false, message: "Classroom not found" });
        }

        // Check conflicts
        const conflict = await adminModel.detectTimetableConflict({
            timetableId: null,
            classroomId: classroom_id,
            courseId: course_id,
            dayOfWeek: dayNum,
            startTime: normStart,
            endTime: normEnd,
        });
        if (conflict.classroom_conflict) {
            return res.status(409).json({
                success: false,
                message: `Classroom conflict: ${conflict.classroom_conflict.room_number} is already booked at this time by ${conflict.classroom_conflict.course_code}`,
                data: { conflict_type: "classroom", conflict: conflict.classroom_conflict },
            });
        }
        if (conflict.course_conflict) {
            return res.status(409).json({
                success: false,
                message: `Course conflict: ${conflict.course_conflict.course_code} already has a class at this time in ${conflict.course_conflict.room_number}`,
                data: { conflict_type: "course", conflict: conflict.course_conflict },
            });
        }

        const insertId = await adminModel.createTimetable({
            course_id: Number(course_id),
            classroom_id: Number(classroom_id),
            day_of_week: dayNum,
            start_time: normStart,
            end_time: normEnd,
        });

        return res.status(201).json({
            success: true,
            message: "Timetable entry created",
            data: { id: insertId },
        });
    } catch (err) {
        console.error("adminController.createTimetable:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.updateTimetable = async (req, res) => {
    try {
        const timetableId = req.params.timetableId;
        if (!isPositiveInt(timetableId)) {
            return res.status(400).json({ success: false, message: "Invalid timetable id" });
        }

        const body = req.body || {};
        const existing = await adminModel.findTimetableById(timetableId);
        if (!existing) {
            return res.status(404).json({ success: false, message: "Timetable entry not found" });
        }

        // Resolve final values for conflict check
        const courseId     = body.course_id     !== undefined ? Number(body.course_id)     : Number(existing.course_id);
        const classroomId  = body.classroom_id  !== undefined ? Number(body.classroom_id)  : Number(existing.classroom_id);
        const dayOfWeek    = body.day_of_week    !== undefined ? Number(body.day_of_week)    : Number(existing.day_of_week);
        let startTime      = body.start_time     !== undefined ? body.start_time            : formatTime(existing.start_time);
        let endTime        = body.end_time        !== undefined ? body.end_time              : formatTime(existing.end_time);

        // Validate day_of_week
        if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 6) {
            return res.status(400).json({ success: false, message: "day_of_week must be 1-6 (Mon-Sat)" });
        }
        // Validate time format
        if (!TIME_REGEX.test(startTime)) {
            return res.status(400).json({ success: false, message: "start_time is invalid (HH:MM or HH:MM:SS)" });
        }
        if (!TIME_REGEX.test(endTime)) {
            return res.status(400).json({ success: false, message: "end_time is invalid (HH:MM or HH:MM:SS)" });
        }
        const normStart = startTime.length === 5 ? `${startTime}:00` : startTime;
        const normEnd = endTime.length === 5 ? `${endTime}:00` : endTime;
        if (normEnd <= normStart) {
            return res.status(400).json({ success: false, message: "end_time must be later than start_time" });
        }

        // Verify course + classroom exist (if changed)
        if (body.course_id !== undefined) {
            const course = await adminModel.getCourseDetail(courseId);
            if (!course) return res.status(404).json({ success: false, message: "Course not found" });
        }
        if (body.classroom_id !== undefined) {
            const classroom = await adminModel.getClassroom(classroomId);
            if (!classroom) return res.status(404).json({ success: false, message: "Classroom not found" });
        }

        // Conflict detection (exclude self)
        const conflict = await adminModel.detectTimetableConflict({
            timetableId: Number(timetableId),
            classroomId,
            courseId,
            dayOfWeek,
            startTime: normStart,
            endTime: normEnd,
        });
        if (conflict.classroom_conflict) {
            return res.status(409).json({
                success: false,
                message: `Classroom conflict: ${conflict.classroom_conflict.room_number} is already booked at this time by ${conflict.classroom_conflict.course_code}`,
                data: { conflict_type: "classroom", conflict: conflict.classroom_conflict },
            });
        }
        if (conflict.course_conflict) {
            return res.status(409).json({
                success: false,
                message: `Course conflict: course already has a class at this time in ${conflict.course_conflict.room_number}`,
                data: { conflict_type: "course", conflict: conflict.course_conflict },
            });
        }

        const updated = await adminModel.updateTimetable(timetableId, {
            course_id: courseId,
            classroom_id: classroomId,
            day_of_week: dayOfWeek,
            start_time: normStart,
            end_time: normEnd,
        });

        if (!updated) {
            return res.status(200).json({ success: true, message: "No fields to update" });
        }
        return res.status(200).json({ success: true, message: "Timetable entry updated" });
    } catch (err) {
        console.error("adminController.updateTimetable:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.deleteTimetable = async (req, res) => {
    try {
        const timetableId = req.params.timetableId;
        if (!isPositiveInt(timetableId)) {
            return res.status(400).json({ success: false, message: "Invalid timetable id" });
        }
        const existing = await adminModel.findTimetableById(timetableId);
        if (!existing) {
            return res.status(404).json({ success: false, message: "Timetable entry not found" });
        }
        const deleted = await adminModel.deleteTimetable(timetableId);
        if (!deleted) {
            return res.status(500).json({ success: false, message: "Failed to delete timetable entry" });
        }
        return res.status(200).json({ success: true, message: "Timetable entry deleted" });
    } catch (err) {
        console.error("adminController.deleteTimetable:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Announcements — list / create / update / delete
 * ========================================================= */
exports.listAnnouncements = async (req, res) => {
    try {
        const { target_role, course_id, is_active } = req.query || {};
        if (target_role && !ALLOWED_TARGET_ROLES.includes(target_role)) {
            return res.status(400).json({ success: false, message: "Invalid target_role" });
        }
        const rows = await adminModel.listAnnouncements({
            targetRole: target_role,
            courseId: course_id,
            isActive: is_active,
        });
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("adminController.listAnnouncements:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.createAnnouncement = async (req, res) => {
    try {
        const { title, content, target_role, course_id, published_at, expires_at, is_active } = req.body || {};

        if (!title || typeof title !== "string" || title.trim().length === 0) {
            return res.status(400).json({ success: false, message: "title is required" });
        }
        if (!content || typeof content !== "string" || content.trim().length === 0) {
            return res.status(400).json({ success: false, message: "content is required" });
        }

        const normalizedTarget = target_role === undefined ? null : target_role;
        if (normalizedTarget !== null && normalizedTarget !== "" && !ALLOWED_ROLES.includes(normalizedTarget)) {
            return res.status(400).json({ success: false, message: "target_role must be student, faculty, admin, or null" });
        }

        // If course_id provided, verify it exists
        if (course_id !== undefined && course_id !== null && course_id !== "") {
            if (!isPositiveInt(course_id)) {
                return res.status(400).json({ success: false, message: "course_id must be a positive integer" });
            }
            const course = await adminModel.getCourseDetail(course_id);
            if (!course) {
                return res.status(400).json({ success: false, message: "course_id does not reference an existing course" });
            }
        }

        if (expires_at && !ISO_DATETIME_REGEX.test(expires_at)) {
            return res.status(400).json({ success: false, message: "expires_at must be a valid date/datetime" });
        }
        if (published_at && !ISO_DATETIME_REGEX.test(published_at)) {
            return res.status(400).json({ success: false, message: "published_at must be a valid date/datetime" });
        }

        const insertId = await adminModel.createAnnouncement(req.user.userId, {
            title: title.trim(),
            content: content.trim(),
            target_role: normalizedTarget === "" ? null : normalizedTarget,
            course_id: course_id || null,
            published_at: published_at || null,
            expires_at: expires_at || null,
            is_active,
        });

        return res.status(201).json({
            success: true,
            message: "Announcement created",
            data: { id: insertId, created_by: req.user.userId },
        });
    } catch (err) {
        console.error("adminController.createAnnouncement:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.updateAnnouncement = async (req, res) => {
    try {
        const announcementId = req.params.announcementId;
        if (!isPositiveInt(announcementId)) {
            return res.status(400).json({ success: false, message: "Invalid announcement id" });
        }

        const existing = await adminModel.getAnnouncement(announcementId);
        if (!existing) {
            return res.status(404).json({ success: false, message: "Announcement not found" });
        }

        const body = req.body || {};

        // Validate provided fields
        if (body.title !== undefined && (typeof body.title !== "string" || body.title.trim().length === 0)) {
            return res.status(400).json({ success: false, message: "title cannot be empty" });
        }
        if (body.content !== undefined && (typeof body.content !== "string" || body.content.trim().length === 0)) {
            return res.status(400).json({ success: false, message: "content cannot be empty" });
        }
        if (body.target_role !== undefined && body.target_role !== null && body.target_role !== "" && !ALLOWED_ROLES.includes(body.target_role)) {
            return res.status(400).json({ success: false, message: "target_role must be student, faculty, admin, or null" });
        }
        if (body.course_id !== undefined && body.course_id !== null && body.course_id !== "") {
            if (!isPositiveInt(body.course_id)) {
                return res.status(400).json({ success: false, message: "course_id must be a positive integer" });
            }
            const course = await adminModel.getCourseDetail(body.course_id);
            if (!course) {
                return res.status(400).json({ success: false, message: "course_id does not reference an existing course" });
            }
        }
        if (body.expires_at !== undefined && body.expires_at !== null && body.expires_at !== "" && !ISO_DATETIME_REGEX.test(body.expires_at)) {
            return res.status(400).json({ success: false, message: "expires_at must be a valid date/datetime" });
        }
        if (body.published_at !== undefined && body.published_at !== null && body.published_at !== "" && !ISO_DATETIME_REGEX.test(body.published_at)) {
            return res.status(400).json({ success: false, message: "published_at must be a valid date/datetime" });
        }

        const updated = await adminModel.updateAnnouncement(announcementId, body);
        if (!updated) {
            return res.status(200).json({ success: true, message: "No fields to update" });
        }
        return res.status(200).json({ success: true, message: "Announcement updated" });
    } catch (err) {
        console.error("adminController.updateAnnouncement:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.deleteAnnouncement = async (req, res) => {
    try {
        const announcementId = req.params.announcementId;
        if (!isPositiveInt(announcementId)) {
            return res.status(400).json({ success: false, message: "Invalid announcement id" });
        }
        const existing = await adminModel.getAnnouncement(announcementId);
        if (!existing) {
            return res.status(404).json({ success: false, message: "Announcement not found" });
        }
        const deleted = await adminModel.deleteAnnouncement(announcementId);
        if (!deleted) {
            return res.status(500).json({ success: false, message: "Failed to delete announcement" });
        }
        return res.status(200).json({ success: true, message: "Announcement deleted" });
    } catch (err) {
        console.error("adminController.deleteAnnouncement:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Helper: format MySQL TIME row value to "HH:MM"
 * ========================================================= */
function formatTime(t) {
    if (!t) return "";
    if (t instanceof Date) {
        // mysql2 may return Date for TIME — convert to HH:MM
        return t.toTimeString().slice(0, 5);
    }
    return String(t);
}
