/**
 * IntelliClass — backend/controllers/studentController.js
 * All endpoints for the authenticated STUDENT.
 *
 * SECURITY MODEL:
 *   - Every handler is mounted behind authMiddleware + roleMiddleware("student")
 *     so req.user.userId is guaranteed to be a verified student identity.
 *   - For :courseId / :assignmentId path params, the controller ALWAYS verifies
 *     that the resource belongs to the authenticated student's enrolled set
 *     before returning data. Unknown IDs return 404 (not 403) to avoid
 *     leaking the existence of resources owned by other students.
 */

const studentModel = require("../models/studentModel");

/* =========================================================
 *  Helpers
 * ========================================================= */

function isPositiveInt(n) {
    return Number.isInteger(Number(n)) && Number(n) > 0;
}

function safeProfile(s) {
    if (!s) return null;
    return {
        id: s.id,
        student_id: s.student_id,
        user_id: s.user_id,
        username: s.username,
        email: s.email,
        first_name: s.first_name,
        last_name: s.last_name,
        phone: s.phone,
        profile_image: s.profile_image,
        department: s.department,
        program: s.program,
        semester: s.semester,
        section: s.section,
        admission_year: s.admission_year,
    };
}

/* =========================================================
 *  Profile
 * ========================================================= */
exports.getProfile = async (req, res) => {
    try {
        const s = await studentModel.getProfile(req.user.userId);
        if (!s) {
            return res.status(404).json({
                success: false,
                message: "Student profile not found",
            });
        }
        return res.status(200).json({ success: true, data: safeProfile(s) });
    } catch (err) {
        console.error("studentController.getProfile:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Dashboard summary
 * ========================================================= */
exports.getDashboard = async (req, res) => {
    try {
        const data = await studentModel.getDashboardSummary(req.user.userId);
        if (!data) {
            return res.status(404).json({
                success: false,
                message: "Student profile not found",
            });
        }
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("studentController.getDashboard:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Courses
 * ========================================================= */
exports.getCourses = async (req, res) => {
    try {
        const rows = await studentModel.getEnrolledCourses(req.user.userId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("studentController.getCourses:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getCourseDetail = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        const course = await studentModel.findEnrolledCourse(req.user.userId, courseId);
        if (!course) {
            // 404 — do NOT reveal whether the course exists for another student.
            return res.status(404).json({
                success: false,
                message: "Course not found or not enrolled",
            });
        }

        // Aggregate per-course summary inline.
        const studentRow = await studentModel.findStudentByUserId(req.user.userId);
        const attendanceSummary = studentRow
            ? await studentModel.getAttendanceSummary(req.user.userId)
            : [];
        const courseAttendance = attendanceSummary.find(
            (a) => Number(a.course_id) === Number(courseId)
        );

        return res.status(200).json({
            success: true,
            data: {
                course,
                attendance: courseAttendance || null,
            },
        });
    } catch (err) {
        console.error("studentController.getCourseDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Attendance
 * ========================================================= */
exports.getAttendance = async (req, res) => {
    try {
        const rows = await studentModel.getAttendanceSummary(req.user.userId);
        const data = rows.map((r) => {
            const present = Number(r.present || 0);
            const late = Number(r.late || 0);
            const absent = Number(r.absent || 0);
            const total = Number(r.total_classes || 0);
            // Policy: "present" counts as attended; "late" does NOT count toward attendance %.
            // If your institution counts late as attended, adjust this single line.
            const percentage = total > 0 ? Number(((present / total) * 100).toFixed(2)) : null;
            return {
                course_id: r.course_id,
                course_code: r.course_code,
                course_name: r.course_name,
                total_classes: total,
                present,
                late,
                absent,
                percentage,
            };
        });
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("studentController.getAttendance:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getAttendanceByCourse = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        // Verify enrollment before returning attendance history.
        const enrolled = await studentModel.findEnrolledCourse(req.user.userId, courseId);
        if (!enrolled) {
            return res.status(404).json({
                success: false,
                message: "Course not found or not enrolled",
            });
        }

        const rows = await studentModel.getAttendanceHistory(req.user.userId, courseId);
        return res.status(200).json({
            success: true,
            data: {
                course: {
                    id: enrolled.id,
                    course_code: enrolled.course_code,
                    course_name: enrolled.course_name,
                },
                records: rows,
            },
        });
    } catch (err) {
        console.error("studentController.getAttendanceByCourse:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Assignments
 * ========================================================= */
exports.getAssignments = async (req, res) => {
    try {
        const rows = await studentModel.getAssignments(req.user.userId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("studentController.getAssignments:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getAssignmentDetail = async (req, res) => {
    try {
        const assignmentId = req.params.assignmentId;
        if (!isPositiveInt(assignmentId)) {
            return res.status(400).json({ success: false, message: "Invalid assignment id" });
        }

        const a = await studentModel.getAssignmentDetail(req.user.userId, assignmentId);
        if (!a) {
            return res.status(404).json({
                success: false,
                message: "Assignment not found or not enrolled in its course",
            });
        }
        return res.status(200).json({ success: true, data: a });
    } catch (err) {
        console.error("studentController.getAssignmentDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Assignment submission
 * ========================================================= */
exports.submitAssignment = async (req, res) => {
    try {
        const assignmentId = req.params.assignmentId;
        if (!isPositiveInt(assignmentId)) {
            return res.status(400).json({ success: false, message: "Invalid assignment id" });
        }

        const submissionText = req.body && typeof req.body.submission_text === "string"
            ? req.body.submission_text.trim()
            : "";

        if (submissionText.length === 0) {
            return res.status(400).json({
                success: false,
                message: "submission_text is required",
            });
        }

        // 1) Verify the assignment exists AND the student is enrolled in its course.
        const a = await studentModel.getAssignmentDetail(req.user.userId, assignmentId);
        if (!a) {
            return res.status(404).json({
                success: false,
                message: "Assignment not found or not enrolled in its course",
            });
        }

        // 2) Determine late status from server time (NEVER trust client time).
        const now = new Date();
        const due = new Date(a.due_date);
        const isLate = now > due;

        // 3) Persist insert-or-update.
        const result = await studentModel.upsertSubmission(req.user.userId, assignmentId, {
            submissionText,
            isLate,
        });

        if (!result) {
            return res.status(404).json({
                success: false,
                message: "Student profile not found",
            });
        }

        return res.status(200).json({
            success: true,
            message: result.inserted
                ? "Submission created"
                : "Submission updated",
            data: {
                assignment_id: Number(assignmentId),
                submission_text: submissionText,
                submitted_at: new Date().toISOString(),
                status: result.status,
            },
        });
    } catch (err) {
        console.error("studentController.submitAssignment:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Marks
 * ========================================================= */
exports.getMarks = async (req, res) => {
    try {
        const rows = await studentModel.getMarks(req.user.userId);
        const data = rows.map((m) => {
            const obtained = Number(m.marks_obtained);
            const max = Number(m.max_marks);
            const percentage = max > 0 ? Number(((obtained / max) * 100).toFixed(2)) : null;
            return {
                id: m.id,
                course_id: m.course_id,
                course_code: m.course_code,
                course_name: m.course_name,
                assessment_type: m.assessment_type,
                assessment_name: m.assessment_name,
                marks_obtained: obtained,
                max_marks: max,
                percentage,
                remarks: m.remarks,
                created_at: m.created_at,
            };
        });
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("studentController.getMarks:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getMarksByCourse = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        const enrolled = await studentModel.findEnrolledCourse(req.user.userId, courseId);
        if (!enrolled) {
            return res.status(404).json({
                success: false,
                message: "Course not found or not enrolled",
            });
        }

        const rows = await studentModel.getMarksByCourse(req.user.userId, courseId);
        const data = rows.map((m) => {
            const obtained = Number(m.marks_obtained);
            const max = Number(m.max_marks);
            const percentage = max > 0 ? Number(((obtained / max) * 100).toFixed(2)) : null;
            return {
                id: m.id,
                course_id: m.course_id,
                course_code: m.course_code,
                course_name: m.course_name,
                assessment_type: m.assessment_type,
                assessment_name: m.assessment_name,
                marks_obtained: obtained,
                max_marks: max,
                percentage,
                remarks: m.remarks,
                created_at: m.created_at,
            };
        });
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("studentController.getMarksByCourse:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Timetable
 * ========================================================= */
exports.getTimetable = async (req, res) => {
    try {
        const rows = await studentModel.getTimetable(req.user.userId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("studentController.getTimetable:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Announcements
 * ========================================================= */
exports.getAnnouncements = async (req, res) => {
    try {
        const rows = await studentModel.getAnnouncements(req.user.userId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("studentController.getAnnouncements:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};
