/**
 * IntelliClass — frontend/js/faculty.js
 * Faculty dashboard logic.
 *
 * Sections: Dashboard / Courses / Attendance / Assignments / Submissions / Marks
 *          / Timetable / Announcements / Profile
 *
 * All data comes from /api/faculty/* endpoints via apiFetch().
 * Auth check: must have JWT, must verify with /api/auth/me as role=faculty.
 */

(function () {
    "use strict";

    const { requireAuth, apiFetch, getStoredUser, logout } = window.IntelliClassAuth;

    const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    const SECTIONS = ["dashboard", "courses", "attendance", "assignments",
                      "submissions", "marks", "timetable", "announcements", "messages", "profile"];

    const loadedSections = new Set();

    // Cache of courses for the authenticated faculty — used to populate dropdowns.
    let myCourses = [];

    /* =========================================================
     *  Section navigation
     * ========================================================= */
    function showSection(name) {
        if (!SECTIONS.includes(name)) name = "dashboard";

        document.querySelectorAll(".nav-item").forEach((el) => {
            el.classList.toggle("active", el.dataset.section === name);
        });
        document.querySelectorAll(".view").forEach((el) => {
            el.classList.toggle("active", el.id === `view-${name}`);
        });

        if (!loadedSections.has(name)) {
            loadSection(name);
        }
        closeSidebar();
    }

    /* =========================================================
     *  Init
     * ========================================================= */
    async function init() {
        if (!requireAuth()) return;

        const me = await apiFetch("/auth/me");
        if (me.__unauthorized) {
            window.location.href = "../login.html";
            return;
        }
        if (!me.success || !me.data || me.data.role !== "faculty") {
            const role = me.data ? me.data.role : null;
            const map = {
                student: "../student/dashboard.html",
                admin:   "../admin/dashboard.html",
            };
            window.location.href = map[role] || "../login.html";
            return;
        }

        renderUser(me.data);

        wireNav();
        wireLogout();
        wireSidebar();
        wireModals();
        wireEditProfileModal();
        wireChangePasswordModal();

        // Pre-load courses so all dropdowns can use them.
        await preloadCourses();
        wireAttendanceSection();
        wireAssignmentSection();
        wireSubmissionsSection();
        wireMarksSection();
        wireAnnouncementSection();
        wireTopbarMsgButton();

        const startSection = window.location.hash.replace(/^#/, "") || "dashboard";
        showSection(SECTIONS.includes(startSection) ? startSection : "dashboard");

        startUnreadBadgePolling();
    }

    /* =========================================================
     *  Messages section (uses shared IntelliClassMessages component)
     * ========================================================= */
    function initMessages() {
        const container = document.getElementById("messagesContainer");
        if (!container || !window.IntelliClassMessages) return;
        window.IntelliClassMessages.init(container);
    }

    /* =========================================================
     *  Topbar messages button + unread badge polling
     * ========================================================= */
    function wireTopbarMsgButton() {
        const btn = document.getElementById("topbarMsgBtn");
        if (btn) {
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                window.location.hash = "messages";
                showSection("messages");
            });
        }
    }

    let unreadTimer = null;
    async function refreshTopbarBadge() {
        if (!window.IntelliClassAuth) return;
        const result = await window.IntelliClassAuth.apiFetch("/messages/unread-count");
        if (!result.success) return;
        const count = result.data?.unread || 0;
        const badge = document.getElementById("topbarUnreadBadge");
        if (!badge) return;
        if (count > 0) {
            badge.textContent = count > 99 ? "99+" : String(count);
            badge.hidden = false;
        } else {
            badge.hidden = true;
        }
    }
    function startUnreadBadgePolling() {
        if (unreadTimer) clearInterval(unreadTimer);
        refreshTopbarBadge();
        unreadTimer = setInterval(refreshTopbarBadge, 60000);
    }

    function renderUser(user) {
        const fullName = `${user.first_name} ${user.last_name}`.trim();
        const nameEl = document.getElementById("userName");
        if (nameEl) nameEl.textContent = fullName || user.username;
        const roleEl = document.getElementById("userRole");
        if (roleEl) roleEl.textContent = user.role;
    }

    /* =========================================================
     *  Section dispatcher
     * ========================================================= */
    async function loadSection(name) {
        try {
            switch (name) {
                case "dashboard":     await loadDashboard();     break;
                case "courses":       await loadCourses();       break;
                case "attendance":    /* loaded on demand via Load Students */ break;
                case "assignments":   /* form + table loaded on demand */ break;
                case "submissions":   /* loaded on demand */ break;
                case "marks":         /* loaded on demand */ break;
                case "timetable":     await loadTimetable();     break;
                case "announcements": await loadAnnouncements(); break;
                case "messages":      initMessages();            break;
                case "profile":       await loadProfile();       break;
            }
            loadedSections.add(name);
        } catch (err) {
            console.error(`loadSection(${name}) failed:`, err);
            toast("Failed to load this section.", "error");
        }
    }

    /* =========================================================
     *  Courses preload + dropdowns
     * ========================================================= */
    async function preloadCourses() {
        const result = await apiFetch("/faculty/courses");
        if (!result.success) {
            myCourses = [];
            return;
        }
        myCourses = result.data || [];

        // Populate all course dropdowns
        const dropdowns = ["attCourse", "asgCourse", "asgListCourse",
                           "subCourse", "markCourse", "markListCourse",
                           "annCourse"];
        dropdowns.forEach((id) => {
            const sel = document.getElementById(id);
            if (!sel) return;
            // Preserve the placeholder option
            const placeholder = sel.querySelector('option[value=""]');
            sel.innerHTML = "";
            if (placeholder) sel.appendChild(placeholder);
            myCourses.forEach((c) => {
                const opt = document.createElement("option");
                opt.value = c.id;
                opt.textContent = `${c.course_code} — ${c.course_name}`;
                sel.appendChild(opt);
            });
        });
    }

    /* =========================================================
     *  Dashboard
     * ========================================================= */
    async function loadDashboard() {
        const result = await apiFetch("/faculty/dashboard");
        if (!result.success) {
            document.getElementById("dashAssignments").innerHTML =
                `<div class="state-error">${escapeHtml(result.message || "Failed to load dashboard")}</div>`;
            return;
        }
        const { faculty, summary, recent_assignments, recent_announcements } = result.data;

        const welcome = document.getElementById("dashWelcome");
        if (welcome) welcome.innerHTML = `Welcome, <strong>${escapeHtml(faculty.name)}</strong>`;

        document.getElementById("statCourses").textContent = summary.courses;
        document.getElementById("statStudents").textContent = summary.students;
        document.getElementById("statAssignments").textContent = summary.assignments;
        document.getElementById("statPending").textContent = summary.pending_submissions;

        const attEl = document.getElementById("statAttendance");
        if (summary.average_attendance === null) {
            attEl.textContent = "—";
            attEl.className = "stat-value att-none";
        } else {
            attEl.textContent = `${summary.average_attendance}%`;
            attEl.className = "stat-value " + colorClass(summary.average_attendance);
        }

        // Recent assignments
        const assignEl = document.getElementById("dashAssignments");
        if (!recent_assignments || recent_assignments.length === 0) {
            assignEl.innerHTML = `<div class="state-empty">No assignments created yet.</div>`;
        } else {
            assignEl.innerHTML = `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Title</th><th>Course</th><th>Due</th><th>Submissions</th><th>Graded</th></tr></thead>
                <tbody>
                ${recent_assignments.map((a) => `
                    <tr>
                        <td><strong>${escapeHtml(a.title)}</strong></td>
                        <td>${escapeHtml(a.course_code || "—")}</td>
                        <td>${formatDateTime(a.due_date)}</td>
                        <td>${a.submission_count || 0}</td>
                        <td>${a.graded_count || 0}</td>
                    </tr>
                `).join("")}
                </tbody></table></div>`;
        }

        // Recent announcements
        const annEl = document.getElementById("dashAnnouncements");
        if (!recent_announcements || recent_announcements.length === 0) {
            annEl.innerHTML = `<div class="state-empty">No announcements yet.</div>`;
        } else {
            annEl.innerHTML = recent_announcements.map((a) => `
                <div class="announcement">
                    <div class="ann-title">${escapeHtml(a.title)}</div>
                    <div class="ann-meta">
                        ${a.course_code ? `Course: ${escapeHtml(a.course_code)} · ` : ""}
                        Published ${formatDate(a.published_at)}
                    </div>
                    <div class="ann-content">${escapeHtml(a.content)}</div>
                </div>
            `).join("");
        }

        // Fetch notification summary (unread messages, course announcements, pending grading)
        loadNotificationSummary();
    }

    /* ----------- Notification summary ----------- */
    async function loadNotificationSummary() {
        const result = await apiFetch("/notifications/summary");
        if (!result.success) return;
        const s = result.data;
        const dash = document.getElementById("view-dashboard");
        if (!dash) return;
        let notifBlock = document.getElementById("dashNotifSummary");
        if (!notifBlock) {
            notifBlock = document.createElement("div");
            notifBlock.id = "dashNotifSummary";
            notifBlock.className = "notif-summary";
            const cardsGrid = dash.querySelector(".cards-grid");
            if (cardsGrid && cardsGrid.nextSibling) {
                cardsGrid.parentNode.insertBefore(notifBlock, cardsGrid.nextSibling);
            } else if (cardsGrid) {
                cardsGrid.parentNode.appendChild(notifBlock);
            }
        }
        notifBlock.innerHTML = `
            <div class="notif-card">
                <div class="notif-card-label">Unread Messages</div>
                <div class="notif-card-value ${s.unread_messages === 0 ? "is-zero" : ""}">${s.unread_messages ?? 0}</div>
            </div>
            <div class="notif-card">
                <div class="notif-card-label">Course Announcements</div>
                <div class="notif-card-value ${s.course_announcements === 0 ? "is-zero" : ""}">${s.course_announcements ?? 0}</div>
            </div>
            <div class="notif-card">
                <div class="notif-card-label">Pending Grading</div>
                <div class="notif-card-value ${s.pending_grading === 0 ? "is-zero" : ""}">${s.pending_grading ?? 0}</div>
            </div>
        `;
    }

    /* =========================================================
     *  Courses
     * ========================================================= */
    async function loadCourses() {
        const grid = document.getElementById("coursesGrid");
        // Use already-cached courses if available
        if (myCourses.length === 0) {
            const result = await apiFetch("/faculty/courses");
            if (!result.success) {
                grid.innerHTML = `<div class="state-error">${escapeHtml(result.message || "Failed to load courses")}</div>`;
                return;
            }
            myCourses = result.data || [];
        }

        if (myCourses.length === 0) {
            grid.innerHTML = `<div class="state-empty">No courses assigned to you.</div>`;
            return;
        }

        grid.innerHTML = myCourses.map((c) => `
            <div class="card course-card">
                <div class="course-code">${escapeHtml(c.course_code)}</div>
                <div class="course-name">${escapeHtml(c.course_name)}</div>
                <div class="course-meta">
                    <span><strong>${c.student_count}</strong> students</span>
                    <span><strong>${c.credits}</strong> credits</span>
                    <span>Sem <strong>${c.semester}</strong></span>
                    ${c.section ? `<span>Sec <strong>${escapeHtml(c.section)}</strong></span>` : ""}
                    <span>${escapeHtml(c.department)}</span>
                </div>
            </div>
        `).join("");
    }

    /* =========================================================
     *  Attendance
     * ========================================================= */
    function wireAttendanceSection() {
        const loadBtn = document.getElementById("loadAttBtn");
        const saveBtn = document.getElementById("saveAttBtn");

        if (loadBtn) {
            loadBtn.addEventListener("click", loadAttendanceForCourse);
        }
        if (saveBtn) {
            saveBtn.addEventListener("click", saveAttendanceBulk);
        }

        // Default date = today
        const dateInput = document.getElementById("attDate");
        if (dateInput && !dateInput.value) {
            const today = new Date();
            dateInput.value = today.toISOString().slice(0, 10);
        }
    }

    async function loadAttendanceForCourse() {
        const courseId = document.getElementById("attCourse").value;
        const date = document.getElementById("attDate").value;
        const tbody = document.querySelector("#attTable tbody");
        const loading = document.getElementById("attLoading");
        const empty = document.getElementById("attEmpty");
        const saveBtn = document.getElementById("saveAttBtn");

        if (!courseId || !date) {
            toast("Please select a course and a date.", "error");
            return;
        }

        loading.hidden = false;
        empty.hidden = true;
        tbody.innerHTML = "";
        saveBtn.disabled = true;

        // 1) Fetch enrolled students
        const studentsResult = await apiFetch(`/faculty/courses/${courseId}/students`);
        if (!studentsResult.success) {
            loading.hidden = true;
            tbody.innerHTML = `<tr><td colspan="4"><div class="state-error">${escapeHtml(studentsResult.message)}</div></td></tr>`;
            return;
        }
        const students = studentsResult.data || [];
        if (students.length === 0) {
            loading.hidden = true;
            empty.hidden = false;
            empty.textContent = "No students enrolled in this course.";
            return;
        }

        // 2) Fetch existing attendance for this course (all dates)
        const attResult = await apiFetch(`/faculty/courses/${courseId}/attendance`);
        const existingMap = new Map(); // student_id → {status, remarks, id}
        if (attResult.success) {
            (attResult.data || []).forEach((r) => {
                if (r.attendance_date === date) {
                    existingMap.set(r.student_id, {
                        status: r.status,
                        remarks: r.remarks || "",
                        id: r.id,
                    });
                }
            });
        }

        // 3) Render the table
        tbody.innerHTML = students.map((s) => {
            const existing = existingMap.get(s.student_id);
            const status = existing ? existing.status : "present";
            const remarks = existing ? existing.remarks : "";
            return `
                <tr data-student-id="${s.student_id}" data-existing-id="${existing ? existing.id : ""}">
                    <td>${escapeHtml(s.student_code)}</td>
                    <td>${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)}</td>
                    <td>
                        <div class="att-status-group" data-status="${status}">
                            ${["present","absent","late"].map((st) => `
                                <label class="${status === st ? `is-selected ${st}` : ""}" data-status="${st}">
                                    <input type="radio" name="att-${s.student_id}" value="${st}" ${status === st ? "checked" : ""}>
                                    ${st}
                                </label>
                            `).join("")}
                        </div>
                    </td>
                    <td><input type="text" class="att-remarks-input" value="${escapeHtml(remarks)}" placeholder="optional"></td>
                </tr>
            `;
        }).join("");

        // Wire status-group clicks (toggle radio + visual state)
        tbody.querySelectorAll(".att-status-group label").forEach((lbl) => {
            lbl.addEventListener("click", function () {
                const group = this.closest(".att-status-group");
                const newStatus = this.dataset.status;
                group.querySelectorAll("label").forEach((l) => {
                    l.classList.remove("is-selected", "present", "absent", "late");
                });
                this.classList.add("is-selected", newStatus);
                group.dataset.status = newStatus;
                // Sync the underlying radio
                const radio = this.querySelector("input[type=radio]");
                if (radio) radio.checked = true;
            });
        });

        loading.hidden = true;
        saveBtn.disabled = false;
        toast(`Loaded ${students.length} students for ${formatDate(date)}.`, "info");
    }

    async function saveAttendanceBulk() {
        const courseId = document.getElementById("attCourse").value;
        const date = document.getElementById("attDate").value;
        const saveBtn = document.getElementById("saveAttBtn");

        if (!courseId || !date) {
            toast("Please select a course and date first.", "error");
            return;
        }

        const rows = document.querySelectorAll("#attTable tbody tr");
        if (rows.length === 0) {
            toast("No students to save attendance for.", "error");
            return;
        }

        const records = [];
        rows.forEach((tr) => {
            const studentId = Number(tr.dataset.studentId);
            const statusGroup = tr.querySelector(".att-status-group");
            const status = statusGroup ? statusGroup.dataset.status : "present";
            const remarksInput = tr.querySelector(".att-remarks-input");
            const remarks = remarksInput ? remarksInput.value : "";
            records.push({ student_id: studentId, status, remarks });
        });

        saveBtn.disabled = true;
        saveBtn.textContent = "Saving…";

        const result = await apiFetch(`/faculty/courses/${courseId}/attendance`, {
            method: "POST",
            body: JSON.stringify({
                attendance_date: date,
                records,
            }),
        });

        saveBtn.disabled = false;
        saveBtn.textContent = "Save Attendance";

        if (!result.success) {
            toast(result.message || "Failed to save attendance.", "error");
            return;
        }

        const s = result.data || {};
        toast(`Saved. ${s.inserted || 0} new, ${s.updated || 0} updated${s.skipped ? `, ${s.skipped} skipped` : ""}.`, "success");

        // Reload to refresh existing-IDs
        await loadAttendanceForCourse();
    }

    /* =========================================================
     *  Assignments
     * ========================================================= */
    function wireAssignmentSection() {
        const createBtn = document.getElementById("createAsgBtn");
        const listCourseSel = document.getElementById("asgListCourse");

        if (createBtn) createBtn.addEventListener("click", createAssignment);
        if (listCourseSel) listCourseSel.addEventListener("change", loadAssignmentsForCourse);
    }

    async function createAssignment() {
        const courseId = document.getElementById("asgCourse").value;
        const title = document.getElementById("asgTitle").value.trim();
        const description = document.getElementById("asgDesc").value.trim();
        const dueInput = document.getElementById("asgDue").value; // YYYY-MM-DDTHH:MM (datetime-local)
        const maxMarks = document.getElementById("asgMax").value;

        if (!courseId) { toast("Please select a course.", "error"); return; }
        if (!title) { toast("Title is required.", "error"); return; }
        if (!dueInput) { toast("Due date is required.", "error"); return; }
        if (!maxMarks || Number(maxMarks) <= 0) { toast("Max marks must be positive.", "error"); return; }

        // Convert datetime-local → "YYYY-MM-DD HH:MM:SS"
        const dueDate = dueInput.replace("T", " ") + ":00";

        const btn = document.getElementById("createAsgBtn");
        btn.disabled = true; btn.textContent = "Creating…";

        const result = await apiFetch(`/faculty/courses/${courseId}/assignments`, {
            method: "POST",
            body: JSON.stringify({ title, description, due_date: dueDate, max_marks: Number(maxMarks) }),
        });

        btn.disabled = false; btn.textContent = "Create Assignment";

        if (!result.success) {
            toast(result.message || "Failed to create assignment.", "error");
            return;
        }

        toast("Assignment created.", "success");
        // Clear form
        document.getElementById("asgTitle").value = "";
        document.getElementById("asgDesc").value = "";
        document.getElementById("asgDue").value = "";
        document.getElementById("asgMax").value = "";

        // If the same course is selected in the list dropdown, refresh
        const listSel = document.getElementById("asgListCourse");
        if (listSel.value === courseId) await loadAssignmentsForCourse();
    }

    async function loadAssignmentsForCourse() {
        const courseId = document.getElementById("asgListCourse").value;
        const tbody = document.querySelector("#asgTable tbody");
        const loading = document.getElementById("asgLoading");
        const empty = document.getElementById("asgEmpty");

        if (!courseId) {
            tbody.innerHTML = "";
            empty.hidden = false;
            empty.textContent = "Select a course above to view its assignments.";
            return;
        }

        loading.hidden = false;
        empty.hidden = true;
        tbody.innerHTML = "";

        const result = await apiFetch(`/faculty/courses/${courseId}/assignments`);
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="6"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            empty.hidden = false;
            empty.textContent = "No assignments created for this course yet.";
            return;
        }
        tbody.innerHTML = rows.map((a) => `
            <tr data-assignment-id="${a.id}">
                <td><strong>${escapeHtml(a.title)}</strong><br><span style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(a.description || "")}</span></td>
                <td>${formatDateTime(a.due_date)}</td>
                <td>${a.max_marks}</td>
                <td>${a.submission_count || 0}</td>
                <td>${a.graded_count || 0}</td>
                <td>
                    <button class="btn-link" data-action="edit">Edit</button>
                </td>
            </tr>
        `).join("");

        tbody.querySelectorAll(".btn-link[data-action='edit']").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                openEditAssignmentModal(tr.dataset.assignmentId);
            });
        });
    }

    async function openEditAssignmentModal(assignmentId) {
        const modal = document.getElementById("asgModal");
        const title = document.getElementById("asgModalTitle");
        const body = document.getElementById("asgModalBody");

        title.textContent = "Loading…";
        body.innerHTML = `<div class="state-loading">Loading assignment…</div>`;
        modal.hidden = false;

        const result = await apiFetch(`/faculty/assignments/${assignmentId}`);
        if (!result.success) {
            body.innerHTML = `<div class="state-error">${escapeHtml(result.message || "Assignment not found")}</div>`;
            return;
        }
        const a = result.data;
        title.textContent = `Edit: ${a.title}`;

        // Convert due_date to datetime-local format "YYYY-MM-DDTHH:MM"
        const dueLocal = a.due_date
            ? new Date(a.due_date).toISOString().slice(0, 16)
            : "";

        body.innerHTML = `
            <div class="modal-info">
                <div><strong>Course:</strong> ${escapeHtml(a.course_code)} — ${escapeHtml(a.course_name)}</div>
                <div><strong>Created:</strong> ${formatDateTime(a.created_at)}</div>
            </div>
            <div class="form-group">
                <label for="editAsgTitle">Title</label>
                <input type="text" id="editAsgTitle" value="${escapeHtml(a.title)}">
            </div>
            <div class="form-group">
                <label for="editAsgDesc">Description</label>
                <textarea id="editAsgDesc">${escapeHtml(a.description || "")}</textarea>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label for="editAsgDue">Due Date</label>
                    <input type="datetime-local" id="editAsgDue" value="${dueLocal}">
                </div>
                <div class="form-group">
                    <label for="editAsgMax">Max Marks</label>
                    <input type="number" id="editAsgMax" min="1" step="0.5" value="${a.max_marks}">
                </div>
            </div>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="editAsgCancel">Cancel</button>
                <button type="button" class="btn btn-primary" id="editAsgSave">Save Changes</button>
            </div>
        `;

        document.getElementById("editAsgCancel").addEventListener("click", () => closeModal("asgModal"));
        document.getElementById("editAsgSave").addEventListener("click", () => saveAssignmentEdit(assignmentId));
    }

    async function saveAssignmentEdit(assignmentId) {
        const title = document.getElementById("editAsgTitle").value.trim();
        const description = document.getElementById("editAsgDesc").value.trim();
        const dueLocal = document.getElementById("editAsgDue").value;
        const maxMarks = document.getElementById("editAsgMax").value;

        if (!title) { toast("Title cannot be empty.", "error"); return; }
        if (!dueLocal) { toast("Due date is required.", "error"); return; }
        if (!maxMarks || Number(maxMarks) <= 0) { toast("Max marks must be positive.", "error"); return; }

        const dueDate = dueLocal.replace("T", " ") + ":00";

        const btn = document.getElementById("editAsgSave");
        btn.disabled = true; btn.textContent = "Saving…";

        const result = await apiFetch(`/faculty/assignments/${assignmentId}`, {
            method: "PUT",
            body: JSON.stringify({
                title,
                description,
                due_date: dueDate,
                max_marks: Number(maxMarks),
            }),
        });

        btn.disabled = false; btn.textContent = "Save Changes";

        if (!result.success) {
            toast(result.message || "Failed to update assignment.", "error");
            return;
        }

        toast("Assignment updated.", "success");
        closeModal("asgModal");
        await loadAssignmentsForCourse();
    }

    /* =========================================================
     *  Submissions
     * ========================================================= */
    function wireSubmissionsSection() {
        const subCourseSel = document.getElementById("subCourse");
        const subAssignSel = document.getElementById("subAssignment");
        const loadBtn = document.getElementById("loadSubsBtn");

        if (subCourseSel) {
            subCourseSel.addEventListener("change", async function () {
                const courseId = this.value;
                subAssignSel.innerHTML = '<option value="">— Select assignment —</option>';
                if (!courseId) return;
                const result = await apiFetch(`/faculty/courses/${courseId}/assignments`);
                if (result.success) {
                    (result.data || []).forEach((a) => {
                        const opt = document.createElement("option");
                        opt.value = a.id;
                        opt.textContent = `${a.title} (due ${formatDate(a.due_date)})`;
                        subAssignSel.appendChild(opt);
                    });
                }
            });
        }
        if (loadBtn) loadBtn.addEventListener("click", loadSubmissions);
    }

    async function loadSubmissions() {
        const assignmentId = document.getElementById("subAssignment").value;
        const tbody = document.querySelector("#subTable tbody");
        const loading = document.getElementById("subLoading");
        const empty = document.getElementById("subEmpty");

        if (!assignmentId) {
            toast("Please select a course and assignment.", "error");
            return;
        }

        loading.hidden = false;
        empty.hidden = true;
        tbody.innerHTML = "";

        const result = await apiFetch(`/faculty/assignments/${assignmentId}/submissions`);
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="6"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            empty.hidden = false;
            empty.textContent = "No submissions for this assignment yet.";
            return;
        }
        tbody.innerHTML = rows.map((s) => `
            <tr data-submission-id="${s.id}">
                <td>
                    <strong>${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)}</strong><br>
                    <span style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(s.student_code)} · ${escapeHtml(s.email)}</span>
                </td>
                <td>${formatDateTime(s.submitted_at)}</td>
                <td><span class="pill pill-${s.status}">${escapeHtml(s.status)}</span></td>
                <td>${s.marks !== null ? s.marks : "—"}</td>
                <td>${escapeHtml(s.feedback || "—")}</td>
                <td><button class="btn-link" data-action="grade">Grade</button></td>
            </tr>
        `).join("");

        tbody.querySelectorAll(".btn-link[data-action='grade']").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                openGradeModal(tr.dataset.submissionId);
            });
        });
    }

    async function openGradeModal(submissionId) {
        const modal = document.getElementById("gradeModal");
        const title = document.getElementById("gradeModalTitle");
        const body = document.getElementById("gradeModalBody");

        title.textContent = "Loading…";
        body.innerHTML = `<div class="state-loading">Loading submission…</div>`;
        modal.hidden = false;

        // We need the assignment's max_marks. The submissions endpoint already includes
        // it via JOIN in the model — but to be safe, we re-fetch the assignment detail.
        // However, the submissions list response doesn't include max_marks directly.
        // So we look up the submission's assignment via the row that opened the modal.
        const tr = document.querySelector(`tr[data-submission-id="${submissionId}"]`);
        const assignmentId = document.getElementById("subAssignment").value;

        const [subResult, assignResult] = await Promise.all([
            apiFetch(`/faculty/assignments/${assignmentId}/submissions`),
            apiFetch(`/faculty/assignments/${assignmentId}`),
        ]);

        if (!subResult.success || !assignResult.success) {
            body.innerHTML = `<div class="state-error">Failed to load submission.</div>`;
            return;
        }

        const sub = (subResult.data || []).find((s) => Number(s.id) === Number(submissionId));
        const assignment = assignResult.data;

        if (!sub) {
            body.innerHTML = `<div class="state-error">Submission not found.</div>`;
            return;
        }

        title.textContent = `Grade: ${assignment.title}`;
        body.innerHTML = `
            <div class="modal-info">
                <div><strong>Student:</strong> ${escapeHtml(sub.first_name)} ${escapeHtml(sub.last_name)} (${escapeHtml(sub.student_code)})</div>
                <div><strong>Submitted:</strong> ${formatDateTime(sub.submitted_at)}</div>
                <div><strong>Status:</strong> <span class="pill pill-${sub.status}">${escapeHtml(sub.status)}</span></div>
                <div><strong>Max marks:</strong> ${assignment.max_marks}</div>
                <div style="margin-top:0.5rem"><strong>Submission text:</strong><br>${escapeHtml(sub.submission_text || "(empty)")}</div>
                ${sub.marks !== null ? `<div style="margin-top:0.5rem"><strong>Current marks:</strong> ${sub.marks}</div>` : ""}
                ${sub.feedback ? `<div><strong>Current feedback:</strong> ${escapeHtml(sub.feedback)}</div>` : ""}
            </div>
            <div class="form-group">
                <label for="gradeMarks">Marks (0 – ${assignment.max_marks})</label>
                <input type="number" id="gradeMarks" min="0" max="${assignment.max_marks}" step="0.5" value="${sub.marks !== null ? sub.marks : 0}">
            </div>
            <div class="form-group">
                <label for="gradeFeedback">Feedback</label>
                <textarea id="gradeFeedback" placeholder="Optional feedback for the student">${escapeHtml(sub.feedback || "")}</textarea>
            </div>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="gradeCancel">Cancel</button>
                <button type="button" class="btn btn-primary" id="gradeSave">Save Grade</button>
            </div>
        `;

        document.getElementById("gradeCancel").addEventListener("click", () => closeModal("gradeModal"));
        document.getElementById("gradeSave").addEventListener("click", () => saveGrade(submissionId, Number(assignment.max_marks)));
    }

    async function saveGrade(submissionId, maxMarks) {
        const marks = Number(document.getElementById("gradeMarks").value);
        const feedback = document.getElementById("gradeFeedback").value.trim();

        if (!Number.isFinite(marks) || marks < 0) {
            toast("Marks must be a non-negative number.", "error");
            return;
        }
        if (marks > maxMarks) {
            toast(`Marks cannot exceed max_marks (${maxMarks}).`, "error");
            return;
        }

        const btn = document.getElementById("gradeSave");
        btn.disabled = true; btn.textContent = "Saving…";

        const result = await apiFetch(`/faculty/submissions/${submissionId}/grade`, {
            method: "PUT",
            body: JSON.stringify({ marks, feedback }),
        });

        btn.disabled = false; btn.textContent = "Save Grade";

        if (!result.success) {
            toast(result.message || "Failed to grade submission.", "error");
            return;
        }

        toast("Submission graded.", "success");
        closeModal("gradeModal");
        await loadSubmissions();
    }

    /* =========================================================
     *  Marks
     * ========================================================= */
    function wireMarksSection() {
        const courseSel = document.getElementById("markCourse");
        const studentSel = document.getElementById("markStudent");
        const createBtn = document.getElementById("createMarkBtn");
        const listCourseSel = document.getElementById("markListCourse");

        if (courseSel) {
            courseSel.addEventListener("change", async function () {
                const courseId = this.value;
                studentSel.innerHTML = '<option value="">— Select student —</option>';
                if (!courseId) return;
                const result = await apiFetch(`/faculty/courses/${courseId}/students`);
                if (result.success) {
                    (result.data || []).forEach((s) => {
                        const opt = document.createElement("option");
                        opt.value = s.student_id;
                        opt.textContent = `${s.student_code} — ${s.first_name} ${s.last_name}`;
                        studentSel.appendChild(opt);
                    });
                }
            });
        }
        if (createBtn) createBtn.addEventListener("click", createMark);
        if (listCourseSel) listCourseSel.addEventListener("change", loadMarksForCourse);
    }

    async function createMark() {
        const courseId = document.getElementById("markCourse").value;
        const studentId = document.getElementById("markStudent").value;
        const assessmentType = document.getElementById("markType").value;
        const assessmentName = document.getElementById("markName").value.trim();
        const marksObtained = document.getElementById("markObtained").value;
        const maxMarks = document.getElementById("markMax").value;
        const remarks = document.getElementById("markRemarks").value.trim();

        if (!courseId || !studentId) { toast("Please select a course and student.", "error"); return; }
        if (!assessmentName) { toast("Assessment name is required.", "error"); return; }
        if (!Number.isFinite(Number(marksObtained)) || Number(marksObtained) < 0) {
            toast("Marks obtained must be ≥ 0.", "error"); return;
        }
        if (!Number.isFinite(Number(maxMarks)) || Number(maxMarks) <= 0) {
            toast("Max marks must be > 0.", "error"); return;
        }
        if (Number(marksObtained) > Number(maxMarks)) {
            toast("Marks obtained cannot exceed max marks.", "error"); return;
        }

        const btn = document.getElementById("createMarkBtn");
        btn.disabled = true; btn.textContent = "Adding…";

        const result = await apiFetch(`/faculty/courses/${courseId}/marks`, {
            method: "POST",
            body: JSON.stringify({
                student_id: Number(studentId),
                assessment_type: assessmentType,
                assessment_name: assessmentName,
                marks_obtained: Number(marksObtained),
                max_marks: Number(maxMarks),
                remarks: remarks || null,
            }),
        });

        btn.disabled = false; btn.textContent = "Add Mark";

        if (!result.success) {
            toast(result.message || "Failed to add mark.", "error");
            return;
        }

        toast("Mark added.", "success");
        // Clear form
        document.getElementById("markName").value = "";
        document.getElementById("markObtained").value = "";
        document.getElementById("markMax").value = "";
        document.getElementById("markRemarks").value = "";

        const listSel = document.getElementById("markListCourse");
        if (listSel.value === courseId) await loadMarksForCourse();
    }

    async function loadMarksForCourse() {
        const courseId = document.getElementById("markListCourse").value;
        const tbody = document.querySelector("#markTable tbody");
        const loading = document.getElementById("markLoading");
        const empty = document.getElementById("markEmpty");

        if (!courseId) {
            tbody.innerHTML = "";
            empty.hidden = false;
            empty.textContent = "Select a course above to view marks.";
            return;
        }

        loading.hidden = false;
        empty.hidden = true;
        tbody.innerHTML = "";

        const result = await apiFetch(`/faculty/courses/${courseId}/marks`);
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="7"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            empty.hidden = false;
            empty.textContent = "No marks recorded for this course yet.";
            return;
        }
        tbody.innerHTML = rows.map((m) => `
            <tr data-mark-id="${m.id}">
                <td>${escapeHtml(m.first_name)} ${escapeHtml(m.last_name)}<br><span style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(m.student_code)}</span></td>
                <td>${escapeHtml(m.assessment_name)}</td>
                <td><span class="pill pill-other">${escapeHtml(m.assessment_type)}</span></td>
                <td>${m.marks_obtained}</td>
                <td>${m.max_marks}</td>
                <td>${escapeHtml(m.remarks || "—")}</td>
                <td><button class="btn-link" data-action="edit">Edit</button></td>
            </tr>
        `).join("");

        tbody.querySelectorAll(".btn-link[data-action='edit']").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                openEditMarkModal(tr.dataset.markId);
            });
        });
    }

    async function openEditMarkModal(markId) {
        const modal = document.getElementById("markModal");
        const body = document.getElementById("markModalBody");

        body.innerHTML = `<div class="state-loading">Loading mark…</div>`;
        modal.hidden = false;

        // We need to find the row from the loaded table to get the current values.
        const tr = document.querySelector(`tr[data-mark-id="${markId}"]`);
        if (!tr) {
            body.innerHTML = `<div class="state-error">Mark not found.</div>`;
            return;
        }
        // Use cells: 0 student, 1 assessment_name, 2 type, 3 obtained, 4 max, 5 remarks
        const cells = tr.querySelectorAll("td");
        const obtained = cells[3].textContent.trim();
        const max = cells[4].textContent.trim();
        const remarks = cells[5].textContent.trim() === "—" ? "" : cells[5].textContent.trim();

        body.innerHTML = `
            <div class="form-group">
                <label for="editMarkName">Assessment Name</label>
                <input type="text" id="editMarkName" value="${escapeHtml(cells[1].textContent.trim())}">
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label for="editMarkType">Assessment Type</label>
                    <select id="editMarkType">
                        <option value="internal">Internal</option>
                        <option value="assignment">Assignment</option>
                        <option value="model_exam">Model Exam</option>
                        <option value="final">Final</option>
                        <option value="other">Other</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="editMarkObtained">Marks Obtained</label>
                    <input type="number" id="editMarkObtained" min="0" step="0.5" value="${obtained}">
                </div>
                <div class="form-group">
                    <label for="editMarkMax">Max Marks</label>
                    <input type="number" id="editMarkMax" min="1" step="0.5" value="${max}">
                </div>
            </div>
            <div class="form-group">
                <label for="editMarkRemarks">Remarks</label>
                <input type="text" id="editMarkRemarks" value="${escapeHtml(remarks)}">
            </div>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="editMarkCancel">Cancel</button>
                <button type="button" class="btn btn-primary" id="editMarkSave">Save Changes</button>
            </div>
        `;
        // Set type after rendering
        const typeSel = document.getElementById("editMarkType");
        const typeText = cells[2].textContent.trim();
        for (const opt of typeSel.options) {
            if (opt.value === typeText || opt.textContent === typeText) {
                opt.selected = true; break;
            }
        }

        document.getElementById("editMarkCancel").addEventListener("click", () => closeModal("markModal"));
        document.getElementById("editMarkSave").addEventListener("click", () => saveMarkEdit(markId));
    }

    async function saveMarkEdit(markId) {
        const assessmentName = document.getElementById("editMarkName").value.trim();
        const assessmentType = document.getElementById("editMarkType").value;
        const marksObtained = Number(document.getElementById("editMarkObtained").value);
        const maxMarks = Number(document.getElementById("editMarkMax").value);
        const remarks = document.getElementById("editMarkRemarks").value.trim();

        if (!assessmentName) { toast("Assessment name cannot be empty.", "error"); return; }
        if (!Number.isFinite(marksObtained) || marksObtained < 0) { toast("Marks obtained must be ≥ 0.", "error"); return; }
        if (!Number.isFinite(maxMarks) || maxMarks <= 0) { toast("Max marks must be > 0.", "error"); return; }
        if (marksObtained > maxMarks) { toast("Marks obtained cannot exceed max marks.", "error"); return; }

        const btn = document.getElementById("editMarkSave");
        btn.disabled = true; btn.textContent = "Saving…";

        const result = await apiFetch(`/faculty/marks/${markId}`, {
            method: "PUT",
            body: JSON.stringify({
                assessment_type: assessmentType,
                assessment_name: assessmentName,
                marks_obtained: marksObtained,
                max_marks: maxMarks,
                remarks: remarks || null,
            }),
        });

        btn.disabled = false; btn.textContent = "Save Changes";

        if (!result.success) {
            toast(result.message || "Failed to update mark.", "error");
            return;
        }

        toast("Mark updated.", "success");
        closeModal("markModal");
        await loadMarksForCourse();
    }

    /* =========================================================
     *  Timetable
     * ========================================================= */
    async function loadTimetable() {
        const tbody = document.querySelector("#ttTable tbody");
        const loading = document.getElementById("ttLoading");
        const empty = document.getElementById("ttEmpty");

        const result = await apiFetch("/faculty/timetable");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="5"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            empty.hidden = false;
            return;
        }

        let lastDay = 0;
        let html = "";
        rows.forEach((t) => {
            if (t.day_of_week !== lastDay) {
                html += `<tr><td colspan="5" style="background:var(--color-bg-alt);font-weight:700;color:var(--color-primary)">${escapeHtml(DAY_NAMES[t.day_of_week] || "Day " + t.day_of_week)}</td></tr>`;
                lastDay = t.day_of_week;
            }
            html += `
                <tr>
                    <td>${escapeHtml(DAY_NAMES[t.day_of_week] || "—")}</td>
                    <td>${formatTime(t.start_time)} – ${formatTime(t.end_time)}</td>
                    <td><strong>${escapeHtml(t.course_code)}</strong><br><span style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(t.course_name)}</span></td>
                    <td>${escapeHtml(t.room_number)}</td>
                    <td>${escapeHtml(t.building)} · Floor ${t.floor}</td>
                </tr>
            `;
        });
        tbody.innerHTML = html;
    }

    /* =========================================================
     *  Announcements
     * ========================================================= */
    function wireAnnouncementSection() {
        const createBtn = document.getElementById("createAnnBtn");
        if (createBtn) createBtn.addEventListener("click", createAnnouncement);
    }

    async function createAnnouncement() {
        const courseId = document.getElementById("annCourse").value;
        const title = document.getElementById("annTitle").value.trim();
        const content = document.getElementById("annContent").value.trim();
        const targetRole = document.getElementById("annTarget").value;
        const expiresLocal = document.getElementById("annExpires").value;

        if (!courseId) { toast("Please select a course.", "error"); return; }
        if (!title) { toast("Title is required.", "error"); return; }
        if (!content) { toast("Content is required.", "error"); return; }

        const payload = {
            title,
            content,
            target_role: targetRole || null,
        };
        if (expiresLocal) {
            payload.expires_at = expiresLocal.replace("T", " ") + ":00";
        }

        const btn = document.getElementById("createAnnBtn");
        btn.disabled = true; btn.textContent = "Posting…";

        const result = await apiFetch(`/faculty/courses/${courseId}/announcements`, {
            method: "POST",
            body: JSON.stringify(payload),
        });

        btn.disabled = false; btn.textContent = "Post Announcement";

        if (!result.success) {
            toast(result.message || "Failed to create announcement.", "error");
            return;
        }

        toast("Announcement posted.", "success");
        document.getElementById("annTitle").value = "";
        document.getElementById("annContent").value = "";
        document.getElementById("annExpires").value = "";
        await loadAnnouncements();
    }

    async function loadAnnouncements() {
        const container = document.getElementById("annList");
        if (!container) return;
        const result = await apiFetch("/faculty/announcements");
        if (!result.success) {
            container.innerHTML = `<div class="state-error">${escapeHtml(result.message)}</div>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            container.innerHTML = `<div class="state-empty">No announcements yet.</div>`;
            return;
        }
        container.innerHTML = rows.map((a) => `
            <div class="announcement">
                <div class="ann-title">${escapeHtml(a.title)}</div>
                <div class="ann-meta">
                    ${a.course_code ? `Course: ${escapeHtml(a.course_code)} · ` : ""}
                    ${a.target_role ? `Target: ${escapeHtml(a.target_role)} · ` : ""}
                    Published ${formatDate(a.published_at)}
                    ${a.expires_at ? ` · Expires ${formatDate(a.expires_at)}` : ""}
                </div>
                <div class="ann-content">${escapeHtml(a.content)}</div>
            </div>
        `).join("");
    }

    /* =========================================================
     *  Profile
     * ========================================================= */
    let currentProfile = null;
    async function loadProfile() {
        const card = document.getElementById("profileCard");
        const result = await apiFetch("/faculty/profile");
        if (!result.success) {
            card.innerHTML = `<div class="state-error">${escapeHtml(result.message)}</div>`;
            return;
        }
        const p = result.data;
        currentProfile = p;
        card.innerHTML = `
            <div class="profile-row"><div class="profile-label">Name</div><div class="profile-value">${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)}</div></div>
            <div class="profile-row"><div class="profile-label">Faculty ID</div><div class="profile-value">${escapeHtml(p.faculty_id)}</div></div>
            <div class="profile-row"><div class="profile-label">Username</div><div class="profile-value">${escapeHtml(p.username)}</div></div>
            <div class="profile-row"><div class="profile-label">Email</div><div class="profile-value">${escapeHtml(p.email)}</div></div>
            <div class="profile-row"><div class="profile-label">Phone</div><div class="profile-value">${escapeHtml(p.phone || "—")}</div></div>
            <div class="profile-row"><div class="profile-label">Department</div><div class="profile-value">${escapeHtml(p.department)}</div></div>
            <div class="profile-row"><div class="profile-label">Designation</div><div class="profile-value">${escapeHtml(p.designation || "—")}</div></div>
            <div class="profile-row"><div class="profile-label">Specialization</div><div class="profile-value">${escapeHtml(p.specialization || "—")}</div></div>
        `;
    }

    /* =========================================================
     *  Helpers
     * ========================================================= */
    function escapeHtml(str) {
        if (str === null || str === undefined) return "";
        return String(str)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    function colorClass(pct) {
        if (pct === null || pct === undefined) return "att-none";
        if (pct >= 75) return "att-good";
        if (pct >= 50) return "att-medium";
        return "att-low";
    }

    function formatDate(d) {
        if (!d) return "—";
        const date = new Date(d);
        if (isNaN(date.getTime())) return "—";
        return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    }

    function formatDateTime(d) {
        if (!d) return "—";
        const date = new Date(d);
        if (isNaN(date.getTime())) return "—";
        return date.toLocaleString(undefined, {
            year: "numeric", month: "short", day: "numeric",
            hour: "2-digit", minute: "2-digit",
        });
    }

    function formatTime(t) {
        if (!t) return "—";
        if (typeof t === "string") {
            const parts = t.split(":");
            if (parts.length < 2) return t;
            let h = parseInt(parts[0], 10);
            const m = parts[1];
            const suffix = h >= 12 ? "PM" : "AM";
            h = h % 12 || 12;
            return `${h}:${m} ${suffix}`;
        }
        if (t instanceof Date) {
            return t.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
        }
        return String(t);
    }

    let toastTimer = null;
    function toast(message, type) {
        const el = document.getElementById("toast");
        if (!el) return;
        el.textContent = message;
        el.className = "toast" + (type ? ` is-${type}` : "");
        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.hidden = true; }, 4000);
    }

    function closeModal(id) {
        const m = document.getElementById(id);
        if (m) m.hidden = true;
    }

    /* =========================================================
     *  Event wiring
     * ========================================================= */
    function wireNav() {
        document.querySelectorAll(".nav-item").forEach((el) => {
            el.addEventListener("click", (e) => {
                e.preventDefault();
                const name = el.dataset.section;
                window.location.hash = name;
                showSection(name);
            });
        });
        window.addEventListener("hashchange", () => {
            const name = window.location.hash.replace(/^#/, "");
            showSection(name);
        });
    }

    function wireLogout() {
        const btn = document.getElementById("logoutBtn");
        if (btn) btn.addEventListener("click", () => logout());
    }

    function wireSidebar() {
        const toggle = document.getElementById("sidebarToggle");
        const sidebar = document.getElementById("sidebar");
        const overlay = document.getElementById("sidebarOverlay");
        if (toggle) {
            toggle.addEventListener("click", () => {
                sidebar.classList.toggle("open");
                overlay.hidden = !sidebar.classList.contains("open");
            });
        }
        if (overlay) overlay.addEventListener("click", closeSidebar);
    }

    function closeSidebar() {
        const sidebar = document.getElementById("sidebar");
        const overlay = document.getElementById("sidebarOverlay");
        if (sidebar) sidebar.classList.remove("open");
        if (overlay) overlay.hidden = true;
    }

    function wireModals() {
        // Grade modal
        const gradeClose = document.getElementById("gradeModalClose");
        const gradeModal = document.getElementById("gradeModal");
        if (gradeClose) gradeClose.addEventListener("click", () => closeModal("gradeModal"));
        if (gradeModal) gradeModal.addEventListener("click", (e) => {
            if (e.target === gradeModal) closeModal("gradeModal");
        });

        // Assignment modal
        const asgClose = document.getElementById("asgModalClose");
        const asgModal = document.getElementById("asgModal");
        if (asgClose) asgClose.addEventListener("click", () => closeModal("asgModal"));
        if (asgModal) asgModal.addEventListener("click", (e) => {
            if (e.target === asgModal) closeModal("asgModal");
        });

        // Mark modal
        const markClose = document.getElementById("markModalClose");
        const markModal = document.getElementById("markModal");
        if (markClose) markClose.addEventListener("click", () => closeModal("markModal"));
        if (markModal) markModal.addEventListener("click", (e) => {
            if (e.target === markModal) closeModal("markModal");
        });

        // ESC key closes any open modal
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                ["gradeModal", "asgModal", "markModal"].forEach((id) => {
                    const m = document.getElementById(id);
                    if (m && !m.hidden) closeModal(id);
                });
            }
        });
    }

    function wireEditProfileModal() {
        const btn = document.getElementById("editProfileBtn");
        const closeBtn = document.getElementById("editProfileModalClose");
        const cancelBtn = document.getElementById("editProfileCancelBtn");
        const saveBtn = document.getElementById("editProfileSaveBtn");
        const modal = document.getElementById("editProfileModal");

        if (btn) btn.addEventListener("click", () => {
            if (!currentProfile) return;
            document.getElementById("epFirstName").value = currentProfile.first_name || "";
            document.getElementById("epLastName").value = currentProfile.last_name || "";
            document.getElementById("epPhone").value = currentProfile.phone || "";
            document.getElementById("epDepartment").value = currentProfile.department || "";
            document.getElementById("epDesignation").value = currentProfile.designation || "";
            document.getElementById("epSpecialization").value = currentProfile.specialization || "";
            modal.hidden = false;
        });

        const closeModal = () => { modal.hidden = true; };
        if (closeBtn) closeBtn.addEventListener("click", closeModal);
        if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
        if (modal) modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
        
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !modal.hidden) closeModal();
        });

        if (saveBtn) saveBtn.addEventListener("click", async () => {
            saveBtn.disabled = true;
            saveBtn.textContent = "Saving...";
            const payload = {
                first_name: document.getElementById("epFirstName").value.trim(),
                last_name: document.getElementById("epLastName").value.trim(),
                phone: document.getElementById("epPhone").value.trim(),
                department: document.getElementById("epDepartment").value.trim(),
                designation: document.getElementById("epDesignation").value.trim(),
                specialization: document.getElementById("epSpecialization").value.trim()
            };
            const res = await apiFetch("/auth/profile", {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            saveBtn.disabled = false;
            saveBtn.textContent = "Save Changes";
            if (res.success) {
                toast("Profile updated successfully", "success");
                closeModal();
                await loadProfile();
            } else {
                toast(res.message || "Failed to update profile", "error");
            }
        });
    }

    function wireChangePasswordModal() {
        const btn = document.getElementById("changePasswordBtn");
        const closeBtn = document.getElementById("changePasswordModalClose");
        const cancelBtn = document.getElementById("changePasswordCancelBtn");
        const saveBtn = document.getElementById("changePasswordSaveBtn");
        const modal = document.getElementById("changePasswordModal");

        if (btn) btn.addEventListener("click", () => {
            document.getElementById("cpCurrent").value = "";
            document.getElementById("cpNew").value = "";
            document.getElementById("cpConfirm").value = "";
            modal.hidden = false;
        });

        const closeModal = () => { modal.hidden = true; };
        if (closeBtn) closeBtn.addEventListener("click", closeModal);
        if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
        if (modal) modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
        
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !modal.hidden) closeModal();
        });

        if (saveBtn) saveBtn.addEventListener("click", async () => {
            const current = document.getElementById("cpCurrent").value;
            const newPass = document.getElementById("cpNew").value;
            const confirm = document.getElementById("cpConfirm").value;
            
            if (!current || !newPass || !confirm) {
                toast("All fields are required.", "error");
                return;
            }
            if (newPass !== confirm) {
                toast("New passwords do not match.", "error");
                return;
            }
            if (newPass.length < 8) {
                toast("Password must be at least 8 characters.", "error");
                return;
            }

            saveBtn.disabled = true;
            saveBtn.textContent = "Saving...";
            
            const res = await apiFetch("/auth/password", {
                method: "PUT",
                body: JSON.stringify({ current_password: current, new_password: newPass })
            });
            
            saveBtn.disabled = false;
            saveBtn.textContent = "Save Changes";
            
            if (res.success) {
                toast("Password updated successfully", "success");
                closeModal();
            } else {
                toast(res.message || "Failed to update password", "error");
            }
        });
    }

    /* =========================================================
     *  Boot
     * ========================================================= */
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
