/**
 * IntelliClass — backend/controllers/facultyController.js
 * All endpoints for the authenticated FACULTY member.
 *
 * SECURITY:
 *   - Every handler runs behind authMiddleware + roleMiddleware("faculty")
 *     so req.user.userId is guaranteed to be a verified faculty identity.
 *   - For :courseId / :assignmentId / :submissionId / :markId / :attendanceId,
 *     the model ALWAYS verifies ownership via the faculty → course chain.
 *   - Unknown IDs return 404 (not 403) to avoid leaking existence of resources.
 *   - Body fields like faculty_id, created_by, course_id are IGNORED — the
 *     authenticated identity is the only source of truth.
 */

const facultyModel = require("../models/facultyModel");

/* =========================================================
 *  Helpers
 * ========================================================= */

const isPositiveInt = (n) => Number.isInteger(Number(n)) && Number(n) > 0;

const ALLOWED_ATTENDANCE_STATUSES = ["present", "absent", "late"];
const ALLOWED_ASSESSMENT_TYPES = ["internal", "assignment", "model_exam", "final", "other"];
const ALLOWED_ANNOUNCEMENT_ROLES = [null, "", "student", "faculty", "admin"];

const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function safeProfile(f) {
    if (!f) return null;
    return {
        id: f.id,
        faculty_id: f.faculty_id,
        user_id: f.user_id,
        username: f.username,
        email: f.email,
        first_name: f.first_name,
        last_name: f.last_name,
        phone: f.phone,
        profile_image: f.profile_image,
        department: f.department,
        designation: f.designation,
        specialization: f.specialization,
    };
}

/* =========================================================
 *  Profile
 * ========================================================= */
exports.getProfile = async (req, res) => {
    try {
        const f = await facultyModel.getProfile(req.user.userId);
        if (!f) {
            return res.status(404).json({ success: false, message: "Faculty profile not found" });
        }
        return res.status(200).json({ success: true, data: safeProfile(f) });
    } catch (err) {
        console.error("facultyController.getProfile:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Dashboard
 * ========================================================= */
exports.getDashboard = async (req, res) => {
    try {
        const data = await facultyModel.getDashboardSummary(req.user.userId);
        if (!data) {
            return res.status(404).json({ success: false, message: "Faculty profile not found" });
        }
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("facultyController.getDashboard:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Courses
 * ========================================================= */
exports.getCourses = async (req, res) => {
    try {
        const rows = await facultyModel.getCourses(req.user.userId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getCourses:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getCourseDetail = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }
        const data = await facultyModel.getCourseDetail(req.user.userId, courseId);
        if (!data) {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }
        return res.status(200).json({ success: true, data });
    } catch (err) {
        console.error("facultyController.getCourseDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getCourseStudents = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }
        const rows = await facultyModel.getCourseStudents(req.user.userId, courseId);
        if (rows === null) {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getCourseStudents:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Attendance — list / mark single / mark bulk / update
 * ========================================================= */
exports.getCourseAttendance = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }
        const rows = await facultyModel.getCourseAttendance(req.user.userId, courseId);
        if (rows === null) {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getCourseAttendance:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.markAttendance = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        // Detect bulk mode: body.records is an array.
        const body = req.body || {};
        const isBulk = Array.isArray(body.records);

        if (isBulk) {
            return handleBulkAttendance(req, res, courseId, body);
        }

        // Single-record mode
        const { student_id, attendance_date, status, remarks } = body;

        // Validation
        if (!isPositiveInt(student_id)) {
            return res.status(400).json({ success: false, message: "student_id is required and must be a positive integer" });
        }
        if (!attendance_date || !DATE_REGEX.test(attendance_date)) {
            return res.status(400).json({ success: false, message: "attendance_date is required (YYYY-MM-DD)" });
        }
        if (!ALLOWED_ATTENDANCE_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `status must be one of: ${ALLOWED_ATTENDANCE_STATUSES.join(", ")}`,
            });
        }

        // Ownership check
        const ownedCourse = await facultyModel.findOwnedCourse(req.user.userId, courseId);
        if (!ownedCourse) {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }

        // Enrollment check
        const enrolled = await facultyModel.findEnrolledStudentInCourse(courseId, student_id);
        if (!enrolled) {
            return res.status(400).json({
                success: false,
                message: "Student is not enrolled in this course",
            });
        }

        // Insert
        let attendanceId;
        try {
            attendanceId = await facultyModel.insertAttendance(courseId, {
                studentId: student_id,
                attendanceDate: attendance_date,
                status,
                remarks,
            });
        } catch (err) {
            // Duplicate attendance for (student, course, date) — UNIQUE constraint.
            if (err && (err.code === "ER_DUP_ENTRY" || err.errno === 1062)) {
                return res.status(409).json({
                    success: false,
                    message: "Attendance already exists for this student on this date. Use PUT to update.",
                });
            }
            throw err;
        }

        return res.status(201).json({
            success: true,
            message: "Attendance marked",
            data: {
                attendance_id: attendanceId,
                student_id: Number(student_id),
                course_id: Number(courseId),
                attendance_date,
                status,
            },
        });
    } catch (err) {
        console.error("facultyController.markAttendance:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

async function handleBulkAttendance(req, res, courseId, body) {
    const { attendance_date, records } = body;

    if (!attendance_date || !DATE_REGEX.test(attendance_date)) {
        return res.status(400).json({ success: false, message: "attendance_date is required (YYYY-MM-DD)" });
    }
    if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({ success: false, message: "records must be a non-empty array" });
    }

    // Validate each record
    const normalizedRecords = [];
    for (let i = 0; i < records.length; i++) {
        const r = records[i];
        if (!isPositiveInt(r.student_id)) {
            return res.status(400).json({ success: false, message: `records[${i}].student_id is invalid` });
        }
        if (!ALLOWED_ATTENDANCE_STATUSES.includes(r.status)) {
            return res.status(400).json({
                success: false,
                message: `records[${i}].status must be one of: ${ALLOWED_ATTENDANCE_STATUSES.join(", ")}`,
            });
        }
        normalizedRecords.push({
            studentId: Number(r.student_id),
            status: r.status,
            remarks: r.remarks || null,
        });
    }

    // Ownership check
    const ownedCourse = await facultyModel.findOwnedCourse(req.user.userId, courseId);
    if (!ownedCourse) {
        return res.status(404).json({ success: false, message: "Course not found or not owned" });
    }

    const result = await facultyModel.bulkUpsertAttendance(courseId, attendance_date, normalizedRecords);

    return res.status(200).json({
        success: true,
        message: "Bulk attendance saved",
        data: result,
    });
}

exports.updateAttendance = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        const attendanceId = req.params.attendanceId;
        if (!isPositiveInt(courseId) || !isPositiveInt(attendanceId)) {
            return res.status(400).json({ success: false, message: "Invalid id" });
        }

        const { status, remarks } = req.body || {};
        if (!ALLOWED_ATTENDANCE_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `status must be one of: ${ALLOWED_ATTENDANCE_STATUSES.join(", ")}`,
            });
        }

        // Ownership: attendance → course → faculty chain
        const attendance = await facultyModel.findOwnedAttendance(req.user.userId, attendanceId);
        if (!attendance) {
            return res.status(404).json({ success: false, message: "Attendance record not found or not owned" });
        }

        // Defensive: confirm the attendance row belongs to the same course as the URL.
        // (findOwnedAttendance already does this implicitly, but this double-checks.)
        if (Number(attendance.course_id) !== Number(courseId)) {
            return res.status(404).json({ success: false, message: "Attendance record not found for this course" });
        }

        const updated = await facultyModel.updateAttendance(attendanceId, {
            status,
            remarks: remarks !== undefined ? remarks : attendance.remarks,
        });

        if (!updated) {
            return res.status(500).json({ success: false, message: "Failed to update attendance" });
        }

        return res.status(200).json({
            success: true,
            message: "Attendance updated",
            data: { attendance_id: Number(attendanceId), status },
        });
    } catch (err) {
        console.error("facultyController.updateAttendance:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Assignments — list / create / detail / update
 * ========================================================= */
exports.getCourseAssignments = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }
        const rows = await facultyModel.getCourseAssignments(req.user.userId, courseId);
        if (rows === null) {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getCourseAssignments:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.createAssignment = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        const { title, description, due_date, max_marks } = req.body || {};

        // Validate
        if (!title || typeof title !== "string" || title.trim().length === 0) {
            return res.status(400).json({ success: false, message: "title is required" });
        }
        if (!due_date || !ISO_DATETIME_REGEX.test(due_date)) {
            return res.status(400).json({ success: false, message: "due_date is required (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)" });
        }
        const maxMarksNum = Number(max_marks);
        if (!Number.isFinite(maxMarksNum) || maxMarksNum <= 0) {
            return res.status(400).json({ success: false, message: "max_marks must be a positive number" });
        }

        const insertId = await facultyModel.createAssignment(req.user.userId, courseId, {
            title: title.trim(),
            description: description ? String(description).trim() : null,
            dueDate: due_date,
            maxMarks: maxMarksNum,
        });

        if (insertId === null) {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }

        return res.status(201).json({
            success: true,
            message: "Assignment created",
            data: { id: insertId, course_id: Number(courseId) },
        });
    } catch (err) {
        console.error("facultyController.createAssignment:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.getAssignmentDetail = async (req, res) => {
    try {
        const assignmentId = req.params.assignmentId;
        if (!isPositiveInt(assignmentId)) {
            return res.status(400).json({ success: false, message: "Invalid assignment id" });
        }
        const a = await facultyModel.findOwnedAssignment(req.user.userId, assignmentId);
        if (!a) {
            return res.status(404).json({ success: false, message: "Assignment not found or not owned" });
        }

        // Get submission stats
        const { pool } = require("../config/db");
        const [[stats]] = await pool.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted_count,
                SUM(CASE WHEN status = 'late'      THEN 1 ELSE 0 END) AS late_count,
                SUM(CASE WHEN status = 'graded'    THEN 1 ELSE 0 END) AS graded_count,
                SUM(CASE WHEN status = 'pending'   THEN 1 ELSE 0 END) AS pending_count
               FROM submissions
              WHERE assignment_id = ?`,
            [assignmentId]
        );

        return res.status(200).json({
            success: true,
            data: {
                ...a,
                submission_stats: stats,
            },
        });
    } catch (err) {
        console.error("facultyController.getAssignmentDetail:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.updateAssignment = async (req, res) => {
    try {
        const assignmentId = req.params.assignmentId;
        if (!isPositiveInt(assignmentId)) {
            return res.status(400).json({ success: false, message: "Invalid assignment id" });
        }

        const { title, description, due_date, max_marks } = req.body || {};

        // Validate fields that ARE provided
        if (title !== undefined && (typeof title !== "string" || title.trim().length === 0)) {
            return res.status(400).json({ success: false, message: "title cannot be empty" });
        }
        if (due_date !== undefined && !ISO_DATETIME_REGEX.test(due_date)) {
            return res.status(400).json({ success: false, message: "due_date is invalid (YYYY-MM-DD or YYYY-MM-DD HH:MM:SS)" });
        }
        if (max_marks !== undefined) {
            const mm = Number(max_marks);
            if (!Number.isFinite(mm) || mm <= 0) {
                return res.status(400).json({ success: false, message: "max_marks must be a positive number" });
            }
        }

        // Ownership check
        const a = await facultyModel.findOwnedAssignment(req.user.userId, assignmentId);
        if (!a) {
            return res.status(404).json({ success: false, message: "Assignment not found or not owned" });
        }

        // Explicitly forbid changing course_id or created_by — ignore them if present in body.
        // (The model.updateAssignment only updates title/description/due_date/max_marks, so
        // this is enforced implicitly, but we document it here.)

        const updated = await facultyModel.updateAssignment(assignmentId, {
            title: title !== undefined ? (typeof title === "string" ? title.trim() : title) : undefined,
            description: description !== undefined ? String(description) : undefined,
            dueDate: due_date,
            maxMarks: max_marks !== undefined ? Number(max_marks) : undefined,
        });

        if (!updated) {
            return res.status(200).json({
                success: true,
                message: "No fields to update",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Assignment updated",
        });
    } catch (err) {
        console.error("facultyController.updateAssignment:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Submissions — list / grade
 * ========================================================= */
exports.getAssignmentSubmissions = async (req, res) => {
    try {
        const assignmentId = req.params.assignmentId;
        if (!isPositiveInt(assignmentId)) {
            return res.status(400).json({ success: false, message: "Invalid assignment id" });
        }
        const rows = await facultyModel.getAssignmentSubmissions(req.user.userId, assignmentId);
        if (rows === null) {
            return res.status(404).json({ success: false, message: "Assignment not found or not owned" });
        }
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getAssignmentSubmissions:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.gradeSubmission = async (req, res) => {
    try {
        const submissionId = req.params.submissionId;
        if (!isPositiveInt(submissionId)) {
            return res.status(400).json({ success: false, message: "Invalid submission id" });
        }

        const { marks, feedback } = req.body || {};

        const marksNum = Number(marks);
        if (!Number.isFinite(marksNum) || marksNum < 0) {
            return res.status(400).json({ success: false, message: "marks must be a non-negative number" });
        }

        // Ownership check via the chain: submission → assignment → course → faculty.
        const sub = await facultyModel.findOwnedSubmission(req.user.userId, submissionId);
        if (!sub) {
            return res.status(404).json({ success: false, message: "Submission not found or not owned" });
        }

        // Read max_marks from the assignment record — NEVER from the request body.
        if (marksNum > Number(sub.max_marks)) {
            return res.status(400).json({
                success: false,
                message: `marks (${marksNum}) cannot exceed assignment max_marks (${sub.max_marks})`,
            });
        }

        const updated = await facultyModel.gradeSubmission(submissionId, {
            marks: marksNum,
            feedback: feedback !== undefined ? String(feedback) : null,
        });

        if (!updated) {
            return res.status(500).json({ success: false, message: "Failed to grade submission" });
        }

        return res.status(200).json({
            success: true,
            message: "Submission graded",
            data: {
                submission_id: Number(submissionId),
                marks: marksNum,
                feedback: feedback !== undefined ? String(feedback) : null,
                status: "graded",
            },
        });
    } catch (err) {
        console.error("facultyController.gradeSubmission:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Marks — list / create / update
 * ========================================================= */
exports.getCourseMarks = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }
        const rows = await facultyModel.getCourseMarks(req.user.userId, courseId);
        if (rows === null) {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getCourseMarks:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.createMark = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        const { student_id, assessment_type, assessment_name, marks_obtained, max_marks, remarks } = req.body || {};

        if (!isPositiveInt(student_id)) {
            return res.status(400).json({ success: false, message: "student_id is required" });
        }
        if (!ALLOWED_ASSESSMENT_TYPES.includes(assessment_type)) {
            return res.status(400).json({
                success: false,
                message: `assessment_type must be one of: ${ALLOWED_ASSESSMENT_TYPES.join(", ")}`,
            });
        }
        if (!assessment_name || typeof assessment_name !== "string" || assessment_name.trim().length === 0) {
            return res.status(400).json({ success: false, message: "assessment_name is required" });
        }
        const obt = Number(marks_obtained);
        const max = Number(max_marks);
        if (!Number.isFinite(obt) || obt < 0) {
            return res.status(400).json({ success: false, message: "marks_obtained must be a non-negative number" });
        }
        if (!Number.isFinite(max) || max <= 0) {
            return res.status(400).json({ success: false, message: "max_marks must be a positive number" });
        }
        if (obt > max) {
            return res.status(400).json({ success: false, message: "marks_obtained cannot exceed max_marks" });
        }

        const result = await facultyModel.createMark(req.user.userId, courseId, {
            studentId: Number(student_id),
            assessmentType: assessment_type,
            assessmentName: assessment_name.trim(),
            marksObtained: obt,
            maxMarks: max,
            remarks: remarks || null,
        });

        if (result.error === "course") {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }
        if (result.error === "enrollment") {
            return res.status(400).json({ success: false, message: "Student is not enrolled in this course" });
        }

        return res.status(201).json({
            success: true,
            message: "Mark created",
            data: { id: result.insertId, course_id: Number(courseId) },
        });
    } catch (err) {
        console.error("facultyController.createMark:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.updateMark = async (req, res) => {
    try {
        const markId = req.params.markId;
        if (!isPositiveInt(markId)) {
            return res.status(400).json({ success: false, message: "Invalid mark id" });
        }

        const { assessment_type, assessment_name, marks_obtained, max_marks, remarks } = req.body || {};

        // Validate provided fields
        if (assessment_type !== undefined && !ALLOWED_ASSESSMENT_TYPES.includes(assessment_type)) {
            return res.status(400).json({
                success: false,
                message: `assessment_type must be one of: ${ALLOWED_ASSESSMENT_TYPES.join(", ")}`,
            });
        }
        if (assessment_name !== undefined && (typeof assessment_name !== "string" || assessment_name.trim().length === 0)) {
            return res.status(400).json({ success: false, message: "assessment_name cannot be empty" });
        }

        // Pre-validate marks range if both are provided
        const obt = marks_obtained !== undefined ? Number(marks_obtained) : undefined;
        const max = max_marks !== undefined ? Number(max_marks) : undefined;

        if (marks_obtained !== undefined && (!Number.isFinite(obt) || obt < 0)) {
            return res.status(400).json({ success: false, message: "marks_obtained must be a non-negative number" });
        }
        if (max_marks !== undefined && (!Number.isFinite(max) || max <= 0)) {
            return res.status(400).json({ success: false, message: "max_marks must be a positive number" });
        }

        // Ownership check
        const mark = await facultyModel.findOwnedMark(req.user.userId, markId);
        if (!mark) {
            return res.status(404).json({ success: false, message: "Mark not found or not owned" });
        }

        // Use existing values where new ones aren't supplied, for the obt > max check.
        const finalObt = obt !== undefined ? obt : Number(mark.marks_obtained);
        const finalMax = max !== undefined ? max : Number(mark.max_marks);
        if (finalObt > finalMax) {
            return res.status(400).json({ success: false, message: "marks_obtained cannot exceed max_marks" });
        }

        const updated = await facultyModel.updateMark(markId, {
            assessmentType: assessment_type,
            assessmentName: assessment_name !== undefined ? assessment_name.trim() : undefined,
            marksObtained: obt,
            maxMarks: max,
            remarks: remarks !== undefined ? (remarks === null ? null : String(remarks)) : undefined,
        });

        if (!updated) {
            return res.status(200).json({ success: true, message: "No fields to update" });
        }

        return res.status(200).json({ success: true, message: "Mark updated" });
    } catch (err) {
        console.error("facultyController.updateMark:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Timetable
 * ========================================================= */
exports.getTimetable = async (req, res) => {
    try {
        const rows = await facultyModel.getTimetable(req.user.userId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getTimetable:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

/* =========================================================
 *  Announcements
 * ========================================================= */
exports.getAnnouncements = async (req, res) => {
    try {
        const rows = await facultyModel.getAnnouncements(req.user.userId);
        return res.status(200).json({ success: true, data: rows });
    } catch (err) {
        console.error("facultyController.getAnnouncements:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};

exports.createCourseAnnouncement = async (req, res) => {
    try {
        const courseId = req.params.courseId;
        if (!isPositiveInt(courseId)) {
            return res.status(400).json({ success: false, message: "Invalid course id" });
        }

        const { title, content, target_role, expires_at, published_at } = req.body || {};

        if (!title || typeof title !== "string" || title.trim().length === 0) {
            return res.status(400).json({ success: false, message: "title is required" });
        }
        if (!content || typeof content !== "string" || content.trim().length === 0) {
            return res.status(400).json({ success: false, message: "content is required" });
        }

        // target_role (optional): null, "", "student", "faculty", "admin"
        const normalizedTarget = target_role === undefined ? null : target_role;
        if (!ALLOWED_ANNOUNCEMENT_ROLES.includes(normalizedTarget)) {
            return res.status(400).json({
                success: false,
                message: "target_role must be one of: student, faculty, admin, or null",
            });
        }

        if (expires_at && !ISO_DATETIME_REGEX.test(expires_at)) {
            return res.status(400).json({ success: false, message: "expires_at must be a valid date/datetime" });
        }
        if (published_at && !ISO_DATETIME_REGEX.test(published_at)) {
            return res.status(400).json({ success: false, message: "published_at must be a valid date/datetime" });
        }

        const result = await facultyModel.createCourseAnnouncement(req.user.userId, courseId, {
            title: title.trim(),
            content: content.trim(),
            targetRole: normalizedTarget === "" ? null : normalizedTarget,
            expiresAt: expires_at || null,
            publishedAt: published_at || null,
        });

        if (result.error === "course") {
            return res.status(404).json({ success: false, message: "Course not found or not owned" });
        }
        if (result.error === "faculty") {
            return res.status(404).json({ success: false, message: "Faculty profile not found" });
        }

        return res.status(201).json({
            success: true,
            message: "Announcement created",
            data: { id: result.insertId, course_id: Number(courseId) },
        });
    } catch (err) {
        console.error("facultyController.createCourseAnnouncement:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};
