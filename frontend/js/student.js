/**
 * IntelliClass — frontend/js/student.js
 * Student dashboard logic.
 *
 * - Single-page dashboard with section navigation (Dashboard / Courses / etc.)
 * - All data comes from /api/student/* endpoints via apiFetch().
 * - No data is hardcoded — every value comes from MySQL.
 * - Auth check: must have JWT, must verify with /api/auth/me as role=student.
 */

(function () {
    "use strict";

    const { requireAuth, apiFetch, getStoredUser, logout } = window.IntelliClassAuth;

    /* =========================================================
     *  Section navigation
     * ========================================================= */

    const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    const SECTIONS = ["dashboard", "courses", "attendance", "assignments", "marks",
                      "timetable", "announcements", "messages", "profile"];

    // Tracks which sections have already loaded data so we don't refetch unnecessarily.
    const loadedSections = new Set();

    function showSection(name) {
        if (!SECTIONS.includes(name)) name = "dashboard";

        // Toggle nav active state
        document.querySelectorAll(".nav-item").forEach((el) => {
            el.classList.toggle("active", el.dataset.section === name);
        });

        // Toggle view visibility
        document.querySelectorAll(".view").forEach((el) => {
            el.classList.toggle("active", el.id === `view-${name}`);
        });

        // Lazy-load: only fetch data the first time a section is shown.
        if (!loadedSections.has(name)) {
            loadSection(name);
        }

        // Close mobile sidebar after navigation
        closeSidebar();
    }

    function switchTo(hash) {
        const name = hash.replace(/^#/, "") || "dashboard";
        showSection(name);
    }

    /* =========================================================
     *  Init
     * ========================================================= */

    async function init() {
        // 1) Auth gate — must have a token.
        if (!requireAuth()) return;

        // 2) Verify role via the server (don't trust localStorage only).
        const me = await apiFetch("/auth/me");
        if (me.__unauthorized) {
            // apiFetch already cleared the token — bounce to login.
            window.location.href = "../login.html";
            return;
        }
        if (!me.success || !me.data || me.data.role !== "student") {
            // Not a student — bounce them to the appropriate dashboard or login.
            const role = me.data ? me.data.role : null;
            const map = {
                faculty: "../faculty/dashboard.html",
                admin:   "../admin/dashboard.html",
            };
            window.location.href = map[role] || "../login.html";
            return;
        }

        // 3) Render user identity from server data.
        renderUser(me.data);

        // 4) Wire up navigation & controls
        wireNav();
        wireLogout();
        wireSidebar();
        wireSubmitModal();
        wireEditProfileModal();
        wireChangePasswordModal();
        wireTopbarMsgButton();

        // 5) Initial section from URL hash, default to dashboard
        const startSection = window.location.hash.replace(/^#/, "") || "dashboard";
        showSection(SECTIONS.includes(startSection) ? startSection : "dashboard");

        // 6) Start polling unread message count for the topbar badge.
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
        // Poll every 60 seconds — light load, no WebSockets.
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
     *  Section loaders — one per section
     * ========================================================= */

    async function loadSection(name) {
        try {
            switch (name) {
                case "dashboard":    await loadDashboard();    break;
                case "courses":      await loadCourses();      break;
                case "attendance":   await loadAttendance();   break;
                case "assignments":  await loadAssignments(); break;
                case "marks":        await loadMarks();        break;
                case "timetable":    await loadTimetable();    break;
                case "announcements": await loadAnnouncements(); break;
                case "messages":      initMessages();          break;
                case "profile":      await loadProfile();      break;
            }
            loadedSections.add(name);
        } catch (err) {
            console.error(`loadSection(${name}) failed:`, err);
            toast("Failed to load this section. Please try again.", "error");
        }
    }

    /* ----------- Dashboard ----------- */

    async function loadDashboard() {
        const result = await apiFetch("/student/dashboard");
        if (!result.success) {
            document.getElementById("dashCards").innerHTML =
                `<div class="state-error">${escapeHtml(result.message || "Failed to load dashboard")}</div>`;
            return;
        }

        const { student, summary } = result.data;

        // Welcome line
        const welcome = document.getElementById("dashWelcome");
        if (welcome) welcome.innerHTML = `Welcome back, <strong>${escapeHtml(student.name)}</strong>`;

        // Stat cards
        document.getElementById("statCourses").textContent = summary.courses;

        const attEl = document.getElementById("statAttendance");
        const attSub = document.getElementById("statAttendanceSub");
        if (summary.attendance_percentage === null) {
            attEl.textContent = "—";
            attSub.textContent = "No attendance yet";
            attEl.className = "stat-value att-none";
        } else {
            attEl.textContent = `${summary.attendance_percentage}%`;
            attSub.textContent = `${summary.present_classes}/${summary.total_classes} classes attended`;
            attEl.className = "stat-value " + attendanceColorClass(summary.attendance_percentage);
        }

        document.getElementById("statPending").textContent = summary.pending_assignments;
        const assignSub = document.getElementById("statAssignSub");
        if (assignSub) {
            assignSub.textContent = `${summary.assignments} total assignments`;
        }

        const avgEl = document.getElementById("statAvgMarks");
        if (summary.average_marks_percentage === null) {
            avgEl.textContent = "—";
            avgEl.className = "stat-value att-none";
        } else {
            avgEl.textContent = `${summary.average_marks_percentage}%`;
            avgEl.className = "stat-value " + attendanceColorClass(summary.average_marks_percentage);
        }

        // Recent announcements
        await loadAnnouncementsInto("dashAnnouncements", 3);

        // Fetch notification summary (unread messages, new announcements, graded submissions)
        loadNotificationSummary();
    }

    /* ----------- Notification summary ----------- */
    async function loadNotificationSummary() {
        const result = await apiFetch("/notifications/summary");
        if (!result.success) return;
        const s = result.data;
        // Find the dashboard cards grid (already populated by loadDashboard) and prepend a notification block.
        const dash = document.getElementById("view-dashboard");
        if (!dash) return;
        let notifBlock = document.getElementById("dashNotifSummary");
        if (!notifBlock) {
            notifBlock = document.createElement("div");
            notifBlock.id = "dashNotifSummary";
            notifBlock.className = "notif-summary";
            // Insert after the stat cards grid
            const cardsGrid = document.getElementById("dashCards");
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
                <div class="notif-card-label">New Announcements</div>
                <div class="notif-card-value ${s.new_announcements === 0 ? "is-zero" : ""}">${s.new_announcements ?? 0}</div>
            </div>
            <div class="notif-card">
                <div class="notif-card-label">Pending Assignments</div>
                <div class="notif-card-value ${s.pending_assignments === 0 ? "is-zero" : ""}">${s.pending_assignments ?? 0}</div>
            </div>
            <div class="notif-card">
                <div class="notif-card-label">Graded Submissions</div>
                <div class="notif-card-value ${s.graded_submissions === 0 ? "is-zero" : ""}">${s.graded_submissions ?? 0}</div>
            </div>
        `;
    }

    /* ----------- Courses ----------- */

    async function loadCourses() {
        const grid = document.getElementById("coursesGrid");
        const result = await apiFetch("/student/courses");
        if (!result.success) {
            grid.innerHTML = `<div class="state-error">${escapeHtml(result.message || "Failed to load courses")}</div>`;
            return;
        }
        const courses = result.data || [];
        if (courses.length === 0) {
            grid.innerHTML = `<div class="state-empty">You are not enrolled in any courses yet.</div>`;
            return;
        }
        grid.innerHTML = courses.map((c) => `
            <div class="card course-card" data-course-id="${c.id}">
                <div class="course-code">${escapeHtml(c.course_code)}</div>
                <div class="course-name">${escapeHtml(c.course_name)}</div>
                <div class="course-meta">
                    ${escapeHtml(c.department)} · ${c.credits} credits · Sem ${c.semester}
                    ${c.section ? ` · Sec ${escapeHtml(c.section)}` : ""}
                </div>
                <div class="course-faculty">Faculty: ${escapeHtml(c.faculty_first_name)} ${escapeHtml(c.faculty_last_name)}</div>
            </div>
        `).join("");

        // Click → fetch course detail and show as alert-style modal
        grid.querySelectorAll(".course-card").forEach((card) => {
            card.addEventListener("click", () => showCourseDetail(card.dataset.courseId));
        });
    }

    async function showCourseDetail(courseId) {
        const result = await apiFetch(`/student/courses/${courseId}`);
        if (!result.success) {
            toast(result.message || "Failed to load course", "error");
            return;
        }
        const { course, attendance } = result.data;
        const att = attendance && attendance.percentage !== null
            ? `${attendance.percentage}% (${attendance.present}/${attendance.total_classes})`
            : "No attendance recorded";
        toast(`${course.course_code} — ${course.course_name}\nFaculty: ${course.faculty_first_name} ${course.faculty_last_name}\nAttendance: ${att}\nDescription: ${course.description || "—"}`, "info");
    }

    /* ----------- Attendance ----------- */

    async function loadAttendance() {
        const tbody = document.querySelector("#attendanceTable tbody");
        const loading = document.getElementById("attendanceLoading");
        const empty = document.getElementById("attendanceEmpty");

        const result = await apiFetch("/student/attendance");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="6"><div class="state-error">${escapeHtml(result.message || "Failed to load attendance")}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            empty.hidden = false;
            return;
        }
        tbody.innerHTML = rows.map((r) => {
            const pct = r.percentage === null ? "—" : `${r.percentage}%`;
            const cls = r.percentage === null ? "att-none" : attendanceColorClass(r.percentage);
            return `
                <tr>
                    <td>
                        <div><strong>${escapeHtml(r.course_code)}</strong></div>
                        <div style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(r.course_name)}</div>
                    </td>
                    <td>${r.total_classes}</td>
                    <td>${r.present}</td>
                    <td>${r.absent}</td>
                    <td>${r.late}</td>
                    <td class="${cls}">${pct}</td>
                </tr>
            `;
        }).join("");
    }

    /* ----------- Assignments ----------- */

    let assignmentsCache = [];

    async function loadAssignments() {
        const tbody = document.querySelector("#assignmentsTable tbody");
        const loading = document.getElementById("assignmentsLoading");
        const empty = document.getElementById("assignmentsEmpty");

        const result = await apiFetch("/student/assignments");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="6"><div class="state-error">${escapeHtml(result.message || "Failed to load assignments")}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        assignmentsCache = rows;
        if (rows.length === 0) {
            empty.hidden = false;
            return;
        }
        tbody.innerHTML = rows.map((a) => {
            const status = a.submission_status || "pending";
            const marks = (a.submission_status === "graded" && a.marks !== null)
                ? `${a.marks} / ${a.max_marks}`
                : `— / ${a.max_marks}`;
            const due = formatDate(a.due_date);
            const dueClass = isPastDate(a.due_date) && status === "pending" ? "att-low" : "";
            return `
                <tr>
                    <td>
                        <div><strong>${escapeHtml(a.course_code)}</strong></div>
                        <div style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(a.course_name)}</div>
                    </td>
                    <td>${escapeHtml(a.title)}</td>
                    <td class="${dueClass}">${due}</td>
                    <td><span class="pill pill-${status}">${escapeHtml(status)}</span></td>
                    <td>${marks}</td>
                    <td><button class="btn-link" data-assignment-id="${a.id}">View</button></td>
                </tr>
            `;
        }).join("");

        tbody.querySelectorAll(".btn-link").forEach((btn) => {
            btn.addEventListener("click", () => openSubmitModal(btn.dataset.assignmentId));
        });
    }

    /* ----------- Submit assignment modal ----------- */

    let currentAssignment = null;

    async function openSubmitModal(assignmentId) {
        const modal = document.getElementById("submitModal");
        const title = document.getElementById("submitModalTitle");
        const body = document.getElementById("submitModalBody");

        title.textContent = "Loading…";
        body.innerHTML = `<div class="state-loading">Loading assignment…</div>`;
        modal.hidden = false;

        const result = await apiFetch(`/student/assignments/${assignmentId}`);
        if (!result.success) {
            body.innerHTML = `<div class="state-error">${escapeHtml(result.message || "Assignment not found")}</div>`;
            return;
        }

        currentAssignment = result.data;
        const a = result.data;
        title.textContent = `Submit: ${a.title}`;

        const isGraded = a.submission_status === "graded";
        const existingText = a.submission_text || "";
        const statusPill = a.submission_status
            ? `<span class="pill pill-${a.submission_status}">${escapeHtml(a.submission_status)}</span>`
            : `<span class="pill pill-pending">not submitted</span>`;

        body.innerHTML = `
            <div class="modal-info">
                <div><strong>Course:</strong> ${escapeHtml(a.course_code)} — ${escapeHtml(a.course_name)}</div>
                <div><strong>Due date:</strong> ${formatDateTime(a.due_date)}</div>
                <div><strong>Max marks:</strong> ${a.max_marks}</div>
                <div><strong>Status:</strong> ${statusPill}</div>
                ${a.faculty_first_name ? `<div><strong>Faculty:</strong> ${escapeHtml(a.faculty_first_name)} ${escapeHtml(a.faculty_last_name)}</div>` : ""}
                ${a.description ? `<div style="margin-top:0.5rem"><strong>Description:</strong><br>${escapeHtml(a.description)}</div>` : ""}
                ${isGraded ? `
                    <div style="margin-top:0.5rem"><strong>Marks:</strong> ${a.marks} / ${a.max_marks}</div>
                    ${a.feedback ? `<div><strong>Feedback:</strong> ${escapeHtml(a.feedback)}</div>` : ""}
                ` : ""}
            </div>
            ${isGraded ? `
                <div class="state-empty">This assignment has been graded. Resubmission is disabled.</div>
            ` : `
                <div class="form-group">
                    <label for="submissionText">Your submission</label>
                    <textarea id="submissionText" placeholder="Type your assignment answer here…">${escapeHtml(existingText)}</textarea>
                    <div class="form-hint">Plain text only. File uploads are not yet supported.</div>
                </div>
                <div class="modal-actions">
                    <button type="button" class="btn btn-ghost" id="submitCancel">Cancel</button>
                    <button type="button" class="btn btn-primary" id="submitConfirm">Submit</button>
                </div>
            `}
        `;

        if (!isGraded) {
            document.getElementById("submitCancel").addEventListener("click", closeSubmitModal);
            document.getElementById("submitConfirm").addEventListener("click", confirmSubmit);
        }
    }

    function closeSubmitModal() {
        document.getElementById("submitModal").hidden = true;
        currentAssignment = null;
    }

    async function confirmSubmit() {
        if (!currentAssignment) return;
        const text = (document.getElementById("submissionText").value || "").trim();
        if (!text) {
            toast("Submission text cannot be empty.", "error");
            return;
        }

        const btn = document.getElementById("submitConfirm");
        btn.disabled = true;
        btn.textContent = "Submitting…";

        const result = await apiFetch(`/student/assignments/${currentAssignment.id}/submit`, {
            method: "POST",
            body: JSON.stringify({ submission_text: text }),
        });

        btn.disabled = false;
        btn.textContent = "Submit";

        if (!result.success) {
            toast(result.message || "Submission failed.", "error");
            return;
        }

        toast(result.message || "Submitted", "success");
        closeSubmitModal();

        // Refresh assignments view
        loadedSections.delete("assignments");
        if (document.getElementById("view-assignments").classList.contains("active")) {
            await loadAssignments();
        }
        // Also refresh dashboard (pending counts may have changed)
        loadedSections.delete("dashboard");
        if (document.getElementById("view-dashboard").classList.contains("active")) {
            await loadDashboard();
        }
    }

    /* ----------- Marks ----------- */

    async function loadMarks() {
        const tbody = document.querySelector("#marksTable tbody");
        const loading = document.getElementById("marksLoading");
        const empty = document.getElementById("marksEmpty");

        const result = await apiFetch("/student/marks");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="6"><div class="state-error">${escapeHtml(result.message || "Failed to load marks")}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            empty.hidden = false;
            return;
        }
        tbody.innerHTML = rows.map((m) => {
            const cls = m.percentage === null ? "att-none" : attendanceColorClass(m.percentage);
            return `
                <tr>
                    <td>
                        <div><strong>${escapeHtml(m.course_code)}</strong></div>
                        <div style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(m.course_name)}</div>
                    </td>
                    <td>${escapeHtml(m.assessment_name)}</td>
                    <td><span class="pill pill-pending">${escapeHtml(m.assessment_type)}</span></td>
                    <td>${m.marks_obtained}</td>
                    <td>${m.max_marks}</td>
                    <td class="${cls}">${m.percentage === null ? "—" : m.percentage + "%"}</td>
                </tr>
            `;
        }).join("");
    }

    /* ----------- Timetable ----------- */

    async function loadTimetable() {
        const tbody = document.querySelector("#timetableTable tbody");
        const loading = document.getElementById("timetableLoading");
        const empty = document.getElementById("timetableEmpty");

        const result = await apiFetch("/student/timetable");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="5"><div class="state-error">${escapeHtml(result.message || "Failed to load timetable")}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            empty.hidden = false;
            return;
        }
        // Group by day for visual day separators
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
                    <td>
                        <div><strong>${escapeHtml(t.course_code)}</strong></div>
                        <div style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(t.course_name)}</div>
                    </td>
                    <td>
                        <div>${escapeHtml(t.room_number)}</div>
                        <div style="font-size:0.8rem;color:var(--color-text-soft)">${escapeHtml(t.building)} · Floor ${t.floor}</div>
                    </td>
                    <td>${escapeHtml(t.faculty_first_name)} ${escapeHtml(t.faculty_last_name)}</td>
                </tr>
            `;
        });
        tbody.innerHTML = html;
    }

    /* ----------- Announcements ----------- */

    async function loadAnnouncements() {
        await loadAnnouncementsInto("announcementsList");
    }

    async function loadAnnouncementsInto(targetId, limit) {
        const container = document.getElementById(targetId);
        if (!container) return;

        const result = await apiFetch("/student/announcements");
        if (!result.success) {
            container.innerHTML = `<div class="state-error">${escapeHtml(result.message || "Failed to load announcements")}</div>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) {
            container.innerHTML = `<div class="state-empty">No announcements available.</div>`;
            return;
        }
        const list = limit ? rows.slice(0, limit) : rows;
        container.innerHTML = list.map((a) => `
            <div class="announcement">
                <div class="ann-title">${escapeHtml(a.title)}</div>
                <div class="ann-meta">
                    ${a.course_code ? `Course: ${escapeHtml(a.course_code)} · ` : ""}
                    Published ${formatDate(a.published_at)}
                    ${a.expires_at ? ` · Expires ${formatDate(a.expires_at)}` : ""}
                </div>
                <div class="ann-content">${escapeHtml(a.content)}</div>
            </div>
        `).join("");
    }

    /* ----------- Profile ----------- */

    let currentProfile = null;
    async function loadProfile() {
        const card = document.getElementById("profileCard");
        const result = await apiFetch("/student/profile");
        if (!result.success) {
            card.innerHTML = `<div class="state-error">${escapeHtml(result.message || "Failed to load profile")}</div>`;
            return;
        }
        const p = result.data;
        currentProfile = p;
        card.innerHTML = `
            <div class="profile-row"><div class="profile-label">Name</div><div class="profile-value">${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)}</div></div>
            <div class="profile-row"><div class="profile-label">Student ID</div><div class="profile-value">${escapeHtml(p.student_id)}</div></div>
            <div class="profile-row"><div class="profile-label">Username</div><div class="profile-value">${escapeHtml(p.username)}</div></div>
            <div class="profile-row"><div class="profile-label">Email</div><div class="profile-value">${escapeHtml(p.email)}</div></div>
            <div class="profile-row"><div class="profile-label">Phone</div><div class="profile-value">${escapeHtml(p.phone || "—")}</div></div>
            <div class="profile-row"><div class="profile-label">Department</div><div class="profile-value">${escapeHtml(p.department)}</div></div>
            <div class="profile-row"><div class="profile-label">Program</div><div class="profile-value">${escapeHtml(p.program)}</div></div>
            <div class="profile-row"><div class="profile-label">Semester</div><div class="profile-value">${p.semester}</div></div>
            <div class="profile-row"><div class="profile-label">Section</div><div class="profile-value">${escapeHtml(p.section || "—")}</div></div>
            <div class="profile-row"><div class="profile-label">Admission Year</div><div class="profile-value">${p.admission_year}</div></div>
        `;
    }

    /* =========================================================
     *  Helpers — UI utilities & formatters
     * ========================================================= */

    function escapeHtml(str) {
        if (str === null || str === undefined) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function attendanceColorClass(pct) {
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
        // MySQL TIME comes back as "HH:MM:SS"
        if (!t) return "—";
        // Some drivers return a Date object on TIME fields — handle both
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

    function isPastDate(d) {
        if (!d) return false;
        const date = new Date(d);
        if (isNaN(date.getTime())) return false;
        return date.getTime() < Date.now();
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
        window.addEventListener("hashchange", () => switchTo(window.location.hash));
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
        if (overlay) {
            overlay.addEventListener("click", closeSidebar);
        }
    }

    function closeSidebar() {
        const sidebar = document.getElementById("sidebar");
        const overlay = document.getElementById("sidebarOverlay");
        if (sidebar) sidebar.classList.remove("open");
        if (overlay) overlay.hidden = true;
    }

    function wireSubmitModal() {
        const close = document.getElementById("submitModalClose");
        const modal = document.getElementById("submitModal");
        if (close) close.addEventListener("click", closeSubmitModal);
        if (modal) {
            modal.addEventListener("click", (e) => {
                if (e.target === modal) closeSubmitModal();
            });
        }
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !document.getElementById("submitModal").hidden) {
                closeSubmitModal();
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
            document.getElementById("epProgram").value = currentProfile.program || "";
            document.getElementById("epSemester").value = currentProfile.semester || "";
            document.getElementById("epSection").value = currentProfile.section || "";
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
                program: document.getElementById("epProgram").value.trim(),
                semester: parseInt(document.getElementById("epSemester").value, 10),
                section: document.getElementById("epSection").value.trim()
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
