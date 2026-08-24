/**
 * IntelliClass — frontend/js/admin.js
 * Admin dashboard logic.
 *
 * Sections: Dashboard / Users / Students / Faculty / Courses / Classrooms
 *          / Timetable / Announcements / Profile
 *
 * Auth check: must have JWT, must verify with /api/auth/me as role=admin.
 */

(function () {
    "use strict";

    const { requireAuth, apiFetch, getStoredUser, logout } = window.IntelliClassAuth;

    const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const SECTIONS = ["dashboard", "users", "students", "faculty", "courses",
                      "classrooms", "timetable", "announcements", "messages", "profile"];
    const loadedSections = new Set();

    let allCourses = [];
    let allClassrooms = [];
    let allFaculty = [];

    /* =========================================================
     *  Init
     * ========================================================= */
    function showSection(name) {
        if (!SECTIONS.includes(name)) name = "dashboard";
        document.querySelectorAll(".nav-item").forEach((el) => {
            el.classList.toggle("active", el.dataset.section === name);
        });
        document.querySelectorAll(".view").forEach((el) => {
            el.classList.toggle("active", el.id === `view-${name}`);
        });
        if (!loadedSections.has(name)) loadSection(name);
        closeSidebar();
    }

    async function init() {
        if (!requireAuth()) return;

        const me = await apiFetch("/auth/me");
        if (me.__unauthorized) { window.location.href = "../login.html"; return; }
        if (!me.success || !me.data || me.data.role !== "admin") {
            const role = me.data ? me.data.role : null;
            const map = { student: "../student/dashboard.html", faculty: "../faculty/dashboard.html" };
            window.location.href = map[role] || "../login.html";
            return;
        }

        renderUser(me.data);
        wireNav();
        wireLogout();
        wireSidebar();
        wireModal();
        wireEditProfileModal();
        wireChangePasswordModal();
        wireAddUserModal();
        wireTopbarMsgButton();

        // Pre-load lists needed for dropdowns
        await preloadDropdowns();
        wireUsersSection();
        wireCoursesSection();
        wireClassroomsSection();
        wireTimetableSection();
        wireAnnouncementSection();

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

    async function loadSection(name) {
        try {
            switch (name) {
                case "dashboard":    await loadDashboard();    break;
                case "users":         await loadUsers();        break;
                case "students":      await loadStudents();     break;
                case "faculty":       await loadFaculty();      break;
                case "courses":       await loadCourses();      break;
                case "classrooms":    await loadClassrooms();   break;
                case "timetable":     await loadTimetable();    break;
                case "announcements": await loadAnnouncements(); break;
                case "messages":      initMessages();            break;
                case "profile":       await loadProfile();      break;
            }
            loadedSections.add(name);
        } catch (err) {
            console.error(`loadSection(${name}) failed:`, err);
            toast("Failed to load this section.", "error");
        }
    }

    /* =========================================================
     *  Dropdowns preload
     * ========================================================= */
    async function preloadDropdowns() {
        const [coursesRes, classroomsRes, facultyRes] = await Promise.all([
            apiFetch("/admin/courses"),
            apiFetch("/admin/classrooms"),
            apiFetch("/admin/faculty"),
        ]);
        if (coursesRes.success)    allCourses = coursesRes.data || [];
        if (classroomsRes.success) allClassrooms = classroomsRes.data || [];
        if (facultyRes.success)    allFaculty = facultyRes.data || [];

        // Populate faculty dropdown (in Course form)
        const facSel = document.getElementById("courseFaculty");
        if (facSel) {
            facSel.innerHTML = '<option value="">— Select faculty —</option>';
            allFaculty.forEach((f) => {
                const opt = document.createElement("option");
                opt.value = f.faculty_id;
                opt.textContent = `${f.faculty_code} — ${f.first_name} ${f.last_name} (${f.department})`;
                facSel.appendChild(opt);
            });
        }

        // Populate course dropdown (in Timetable form)
        const ttCourseSel = document.getElementById("ttCourse");
        if (ttCourseSel) {
            ttCourseSel.innerHTML = '<option value="">— Select course —</option>';
            allCourses.forEach((c) => {
                const opt = document.createElement("option");
                opt.value = c.id;
                opt.textContent = `${c.course_code} — ${c.course_name}`;
                ttCourseSel.appendChild(opt);
            });
        }

        // Populate classroom dropdown (in Timetable form)
        const ttCrSel = document.getElementById("ttClassroom");
        if (ttCrSel) {
            ttCrSel.innerHTML = '<option value="">— Select classroom —</option>';
            allClassrooms.forEach((c) => {
                const opt = document.createElement("option");
                opt.value = c.id;
                opt.textContent = `${c.room_number} — ${c.building} (cap ${c.capacity})`;
                ttCrSel.appendChild(opt);
            });
        }

        // Populate course dropdown (in Announcement form)
        const annCourseSel = document.getElementById("annCourse");
        if (annCourseSel) {
            annCourseSel.innerHTML = '<option value="">— None (global) —</option>';
            allCourses.forEach((c) => {
                const opt = document.createElement("option");
                opt.value = c.id;
                opt.textContent = `${c.course_code} — ${c.course_name}`;
                annCourseSel.appendChild(opt);
            });
        }
    }

    /* =========================================================
     *  Dashboard
     * ========================================================= */
    async function loadDashboard() {
        const result = await apiFetch("/admin/dashboard");
        if (!result.success) {
            toast(result.message || "Failed to load dashboard", "error");
            return;
        }
        const { users, academic, recent_users, recent_courses, recent_announcements } = result.data;

        const welcome = document.getElementById("dashWelcome");
        if (welcome) {
            const name = (recent_users.find(u => u.role === "admin") || {}).username || "Admin";
            welcome.innerHTML = `Welcome, <strong>${escapeHtml(name)}</strong>`;
        }

        document.getElementById("statUsers").textContent = users.total;
        document.getElementById("statStudents").textContent = users.students;
        document.getElementById("statFaculty").textContent = users.faculty;
        document.getElementById("statAdmins").textContent = users.admins;
        document.getElementById("statCourses").textContent = academic.courses;
        document.getElementById("statClassrooms").textContent = academic.classrooms;
        document.getElementById("statEnrollments").textContent = academic.enrollments;
        document.getElementById("statActive").textContent = users.active;

        const usersList = document.getElementById("dashRecentUsers");
        if (recent_users.length === 0) {
            usersList.innerHTML = `<div class="state-empty">No users yet.</div>`;
        } else {
            usersList.innerHTML = `<ul class="recent-list">${recent_users.map((u) => `
                <li>
                    <span><strong>${escapeHtml(u.first_name)} ${escapeHtml(u.last_name)}</strong> <span class="recent-meta">@${escapeHtml(u.username)}</span></span>
                    <span><span class="pill pill-${u.role}">${escapeHtml(u.role)}</span> ${u.is_active ? '<span class="pill pill-active">active</span>' : '<span class="pill pill-inactive">inactive</span>'}</span>
                </li>`).join("")}</ul>`;
        }

        const coursesList = document.getElementById("dashRecentCourses");
        if (recent_courses.length === 0) {
            coursesList.innerHTML = `<div class="state-empty">No courses yet.</div>`;
        } else {
            coursesList.innerHTML = `<ul class="recent-list">${recent_courses.map((c) => `
                <li>
                    <span><strong>${escapeHtml(c.course_code)}</strong> — ${escapeHtml(c.course_name)}</span>
                    <span class="recent-meta">${escapeHtml(c.faculty_first_name)} ${escapeHtml(c.faculty_last_name)}</span>
                </li>`).join("")}</ul>`;
        }

        const annList = document.getElementById("dashRecentAnn");
        if (recent_announcements.length === 0) {
            annList.innerHTML = `<div class="state-empty">No announcements yet.</div>`;
        } else {
            annList.innerHTML = recent_announcements.map((a) => `
                <div class="announcement">
                    <div class="ann-title">${escapeHtml(a.title)}</div>
                    <div class="ann-meta">${a.course_code ? `Course: ${escapeHtml(a.course_code)} · ` : ""}Published ${formatDate(a.published_at)}${a.is_active ? "" : " (inactive)"}</div>
                </div>`).join("");
        }

        // Fetch notification summary (unread messages + system counts)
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
                <div class="notif-card-label">Active Announcements</div>
                <div class="notif-card-value ${s.total_announcements === 0 ? "is-zero" : ""}">${s.total_announcements ?? 0}</div>
            </div>
            <div class="notif-card">
                <div class="notif-card-label">Active Users</div>
                <div class="notif-card-value ${s.active_users === 0 ? "is-zero" : ""}">${s.active_users ?? 0}</div>
            </div>
            <div class="notif-card">
                <div class="notif-card-label">Timetable Entries</div>
                <div class="notif-card-value ${s.timetable_entries === 0 ? "is-zero" : ""}">${s.timetable_entries ?? 0}</div>
            </div>
        `;
    }

    /* =========================================================
     *  Users
     * ========================================================= */
    function wireUsersSection() {
        const searchBtn = document.getElementById("userSearchBtn");
        if (searchBtn) searchBtn.addEventListener("click", loadUsers);
        const searchInput = document.getElementById("userSearch");
        if (searchInput) searchInput.addEventListener("keypress", (e) => { if (e.key === "Enter") loadUsers(); });
    }

    async function loadUsers() {
        const tbody = document.querySelector("#usersTable tbody");
        const loading = document.getElementById("usersLoading");
        const empty = document.getElementById("usersEmpty");

        const search = document.getElementById("userSearch").value.trim();
        const role = document.getElementById("userRoleFilter").value;
        const status = document.getElementById("userStatusFilter").value;

        let qs = "";
        if (search) qs += `search=${encodeURIComponent(search)}&`;
        if (role)   qs += `role=${role}&`;
        if (status) qs += `is_active=${status}&`;

        loading.hidden = false;
        empty.hidden = true;
        tbody.innerHTML = "";

        const result = await apiFetch(`/admin/users${qs ? "?" + qs : ""}`);
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="7"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) { empty.hidden = false; return; }

        tbody.innerHTML = rows.map((u) => `
            <tr data-user-id="${u.id}">
                <td>${u.id}</td>
                <td>${escapeHtml(u.first_name)} ${escapeHtml(u.last_name)}<br><span style="font-size:0.78rem;color:var(--color-text-soft)">@${escapeHtml(u.username)}</span></td>
                <td>${escapeHtml(u.email)}</td>
                <td><span class="pill pill-${u.role}">${escapeHtml(u.role)}</span></td>
                <td>${u.is_active ? '<span class="pill pill-active">active</span>' : '<span class="pill pill-inactive">inactive</span>'}</td>
                <td style="font-size:0.82rem;color:var(--color-text-soft)">${formatDate(u.created_at)}</td>
                <td>
                    <button class="btn-link" data-action="view">View</button>
                    ${u.is_active
                        ? `<button class="btn-link danger" data-action="deactivate">Deactivate</button>`
                        : `<button class="btn-link success" data-action="activate">Activate</button>`}
                    <button class="btn-link" data-action="role">Role</button>
                </td>
            </tr>`).join("");

        tbody.querySelectorAll("button[data-action]").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                const userId = tr.dataset.userId;
                const action = btn.dataset.action;
                if (action === "view") viewUser(userId);
                else if (action === "activate" || action === "deactivate") toggleUserStatus(userId, action === "activate");
                else if (action === "role") changeUserRoleModal(userId);
            });
        });
    }

    async function viewUser(userId) {
        const result = await apiFetch(`/admin/users/${userId}`);
        if (!result.success) { toast(result.message || "Failed to load user", "error"); return; }
        const u = result.data;
        const profileInfo = u.student_profile
            ? `<div><strong>Student ID:</strong> ${escapeHtml(u.student_profile.student_id)}</div>
               <div><strong>Department:</strong> ${escapeHtml(u.student_profile.department)}</div>
               <div><strong>Program:</strong> ${escapeHtml(u.student_profile.program)}</div>
               <div><strong>Semester:</strong> ${u.student_profile.semester}</div>`
            : u.faculty_profile
            ? `<div><strong>Faculty ID:</strong> ${escapeHtml(u.faculty_profile.faculty_id)}</div>
               <div><strong>Department:</strong> ${escapeHtml(u.faculty_profile.department)}</div>
               <div><strong>Designation:</strong> ${escapeHtml(u.faculty_profile.designation || "—")}</div>
               <div><strong>Specialization:</strong> ${escapeHtml(u.faculty_profile.specialization || "—")}</div>`
            : `<div>(No role-specific profile)</div>`;
        openModal("User Detail", `
            <div class="modal-info">
                <div><strong>ID:</strong> ${u.id}</div>
                <div><strong>Name:</strong> ${escapeHtml(u.first_name)} ${escapeHtml(u.last_name)}</div>
                <div><strong>Username:</strong> ${escapeHtml(u.username)}</div>
                <div><strong>Email:</strong> ${escapeHtml(u.email)}</div>
                <div><strong>Phone:</strong> ${escapeHtml(u.phone || "—")}</div>
                <div><strong>Role:</strong> <span class="pill pill-${u.role}">${escapeHtml(u.role)}</span></div>
                <div><strong>Status:</strong> ${u.is_active ? "Active" : "Inactive"}</div>
                <div><strong>Created:</strong> ${formatDateTime(u.created_at)}</div>
                ${profileInfo}
            </div>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="modalCloseBtn">Close</button>
            </div>`);
        document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
    }

    async function toggleUserStatus(userId, activate) {
        if (!confirm(`Are you sure you want to ${activate ? "activate" : "deactivate"} this user?`)) return;
        const result = await apiFetch(`/admin/users/${userId}/status`, {
            method: "PUT",
            body: JSON.stringify({ is_active: activate }),
        });
        if (!result.success) { toast(result.message || "Failed to update status", "error"); return; }
        toast(`User ${activate ? "activated" : "deactivated"}.`, "success");
        await loadUsers();
    }

    function changeUserRoleModal(userId) {
        openModal("Change User Role", `
            <div class="modal-info">Select a new role. Role transitions are protected: students with academic records or faculty with courses cannot be transitioned.</div>
            <div class="form-group">
                <label for="newRole">New Role</label>
                <select id="newRole">
                    <option value="student">Student</option>
                    <option value="faculty">Faculty</option>
                    <option value="admin">Admin</option>
                </select>
            </div>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="modalCloseBtn">Cancel</button>
                <button type="button" class="btn btn-primary" id="roleChangeBtn">Change Role</button>
            </div>`);
        document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
        document.getElementById("roleChangeBtn").addEventListener("click", async () => {
            const newRole = document.getElementById("newRole").value;
            const result = await apiFetch(`/admin/users/${userId}/role`, {
                method: "PUT",
                body: JSON.stringify({ role: newRole }),
            });
            if (!result.success) {
                toast(result.message || "Failed to change role", "error");
                return;
            }
            toast("Role updated.", "success");
            closeModal();
            await loadUsers();
            // Dropdowns may be stale now (faculty list changed)
            await preloadDropdowns();
        });
    }

    /* =========================================================
     *  Students
     * ========================================================= */
    async function loadStudents() {
        const tbody = document.querySelector("#studentsTable tbody");
        const loading = document.getElementById("studentsLoading");
        const empty = document.getElementById("studentsEmpty");

        const result = await apiFetch("/admin/students");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="9"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) { empty.hidden = false; return; }

        tbody.innerHTML = rows.map((s) => `
            <tr data-student-id="${s.student_id}">
                <td><strong>${escapeHtml(s.student_code)}</strong></td>
                <td>${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)}</td>
                <td>${escapeHtml(s.email)}</td>
                <td>${escapeHtml(s.department)}</td>
                <td>${escapeHtml(s.program)}</td>
                <td>${s.semester}</td>
                <td>${escapeHtml(s.section || "—")}</td>
                <td>${s.is_active ? '<span class="pill pill-active">active</span>' : '<span class="pill pill-inactive">inactive</span>'}</td>
                <td><button class="btn-link" data-action="view">View</button></td>
            </tr>`).join("");

        tbody.querySelectorAll("button[data-action='view']").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                viewStudent(tr.dataset.studentId);
            });
        });
    }

    async function viewStudent(studentId) {
        const result = await apiFetch(`/admin/students/${studentId}`);
        if (!result.success) { toast(result.message || "Failed to load student", "error"); return; }
        const s = result.data;
        openModal("Student Detail", `
            <div class="modal-info">
                <div><strong>Student ID:</strong> ${escapeHtml(s.student_code)}</div>
                <div><strong>Name:</strong> ${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)}</div>
                <div><strong>Email:</strong> ${escapeHtml(s.email)}</div>
                <div><strong>Department:</strong> ${escapeHtml(s.department)}</div>
                <div><strong>Program:</strong> ${escapeHtml(s.program)}</div>
                <div><strong>Semester:</strong> ${s.semester} · <strong>Section:</strong> ${escapeHtml(s.section || "—")}</div>
                <div><strong>Admission Year:</strong> ${s.admission_year}</div>
                <div><strong>Status:</strong> ${s.is_active ? "Active" : "Inactive"}</div>
                <hr style="margin:0.5rem 0;border:none;border-top:1px solid var(--color-border)">
                <div><strong>Enrolled Courses:</strong> ${s.enrolled_courses}</div>
                <div><strong>Attendance:</strong> ${s.attendance_present}/${s.attendance_total}</div>
                <div><strong>Assignments visible:</strong> ${s.assignments_visible}</div>
                <div><strong>Marks records:</strong> ${s.marks_count}${s.marks_avg_percentage !== null ? ` (avg ${s.marks_avg_percentage}%)` : ""}</div>
            </div>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="modalCloseBtn">Close</button>
            </div>`);
        document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
    }

    /* =========================================================
     *  Faculty
     * ========================================================= */
    async function loadFaculty() {
        const tbody = document.querySelector("#facultyTable tbody");
        const loading = document.getElementById("facultyLoading");
        const empty = document.getElementById("facultyEmpty");

        const result = await apiFetch("/admin/faculty");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="8"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) { empty.hidden = false; return; }

        tbody.innerHTML = rows.map((f) => `
            <tr data-faculty-id="${f.faculty_id}">
                <td><strong>${escapeHtml(f.faculty_code)}</strong></td>
                <td>${escapeHtml(f.first_name)} ${escapeHtml(f.last_name)}</td>
                <td>${escapeHtml(f.email)}</td>
                <td>${escapeHtml(f.department)}</td>
                <td>${escapeHtml(f.designation || "—")}</td>
                <td>${f.course_count}</td>
                <td>${f.is_active ? '<span class="pill pill-active">active</span>' : '<span class="pill pill-inactive">inactive</span>'}</td>
                <td><button class="btn-link" data-action="view">View</button></td>
            </tr>`).join("");

        tbody.querySelectorAll("button[data-action='view']").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                viewFaculty(tr.dataset.facultyId);
            });
        });
    }

    async function viewFaculty(facultyId) {
        const result = await apiFetch(`/admin/faculty/${facultyId}`);
        if (!result.success) { toast(result.message || "Failed to load faculty", "error"); return; }
        const f = result.data;
        const coursesHtml = (f.courses || []).length === 0
            ? `<div>No courses assigned.</div>`
            : `<ul class="recent-list">${f.courses.map((c) => `
                <li><span><strong>${escapeHtml(c.course_code)}</strong> — ${escapeHtml(c.course_name)}</span>
                <span class="recent-meta">${c.student_count} students · ${c.assignment_count} assignments</span></li>`).join("")}</ul>`;
        openModal("Faculty Detail", `
            <div class="modal-info">
                <div><strong>Faculty ID:</strong> ${escapeHtml(f.faculty_code)}</div>
                <div><strong>Name:</strong> ${escapeHtml(f.first_name)} ${escapeHtml(f.last_name)}</div>
                <div><strong>Email:</strong> ${escapeHtml(f.email)}</div>
                <div><strong>Department:</strong> ${escapeHtml(f.department)}</div>
                <div><strong>Designation:</strong> ${escapeHtml(f.designation || "—")}</div>
                <div><strong>Specialization:</strong> ${escapeHtml(f.specialization || "—")}</div>
                <div><strong>Status:</strong> ${f.is_active ? "Active" : "Inactive"}</div>
            </div>
            <div><strong>Courses taught (${(f.courses || []).length}):</strong></div>
            <div style="margin-top:0.5rem">${coursesHtml}</div>
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="modalCloseBtn">Close</button>
            </div>`);
        document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
    }

    /* =========================================================
     *  Courses
     * ========================================================= */
    function wireCoursesSection() {
        const saveBtn = document.getElementById("courseSaveBtn");
        const resetBtn = document.getElementById("courseResetBtn");
        if (saveBtn) saveBtn.addEventListener("click", saveCourse);
        if (resetBtn) resetBtn.addEventListener("click", resetCourseForm);
    }

    async function loadCourses() {
        const tbody = document.querySelector("#coursesTable tbody");
        const loading = document.getElementById("coursesLoading");
        const empty = document.getElementById("coursesEmpty");

        const result = await apiFetch("/admin/courses");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="7"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) { empty.hidden = false; return; }

        tbody.innerHTML = rows.map((c) => `
            <tr data-course-id="${c.id}">
                <td><strong>${escapeHtml(c.course_code)}</strong></td>
                <td>${escapeHtml(c.course_name)}<br><span style="font-size:0.78rem;color:var(--color-text-soft)">${escapeHtml(c.department)} · ${c.credits} cr</span></td>
                <td>${escapeHtml(c.faculty_first_name || "")} ${escapeHtml(c.faculty_last_name || "")}</td>
                <td>${c.semester}</td>
                <td>${c.student_count}</td>
                <td>${c.assignment_count}</td>
                <td>
                    <button class="btn-link" data-action="students">Students</button>
                    <button class="btn-link" data-action="edit">Edit</button>
                    <button class="btn-link danger" data-action="delete">Delete</button>
                </td>
            </tr>`).join("");

        tbody.querySelectorAll("button[data-action]").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                const courseId = tr.dataset.courseId;
                const action = btn.dataset.action;
                if (action === "students") viewCourseStudents(courseId);
                else if (action === "edit") editCourse(courseId);
                else if (action === "delete") deleteCourse(courseId);
            });
        });
    }

    async function viewCourseStudents(courseId) {
        const result = await apiFetch(`/admin/courses/${courseId}/students`);
        if (!result.success) { toast(result.message || "Failed to load students", "error"); return; }
        const rows = result.data || [];
        const list = rows.length === 0
            ? `<div class="state-empty">No students enrolled.</div>`
            : `<ul class="recent-list">${rows.map((s) => `
                <li><span><strong>${escapeHtml(s.student_code)}</strong> — ${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)}</span>
                <span class="recent-meta">${escapeHtml(s.email)} · enrolled ${formatDate(s.enrolled_at)}</span></li>`).join("")}</ul>`;
        openModal("Course Students", `
            <div class="modal-info">${rows.length} student(s) enrolled.</div>
            ${list}
            <div class="modal-actions">
                <button type="button" class="btn btn-ghost" id="modalCloseBtn">Close</button>
            </div>`);
        document.getElementById("modalCloseBtn").addEventListener("click", closeModal);
    }

    async function editCourse(courseId) {
        const result = await apiFetch(`/admin/courses/${courseId}`);
        if (!result.success) { toast(result.message || "Failed to load course", "error"); return; }
        const c = result.data;
        document.getElementById("courseEditId").value = c.id;
        document.getElementById("courseCode").value = c.course_code;
        document.getElementById("courseCode").disabled = true;  // immutable
        document.getElementById("courseName").value = c.course_name;
        document.getElementById("courseDesc").value = c.description || "";
        document.getElementById("courseCredits").value = c.credits;
        document.getElementById("courseSemester").value = c.semester;
        document.getElementById("courseSection").value = c.section || "";
        document.getElementById("courseDept").value = c.department;
        document.getElementById("courseFaculty").value = c.faculty_id;
        document.getElementById("courseFormTitle").textContent = "Edit Course";
        document.getElementById("courseSaveBtn").textContent = "Update Course";
    }

    function resetCourseForm() {
        document.getElementById("courseEditId").value = "";
        document.getElementById("courseCode").value = "";
        document.getElementById("courseCode").disabled = false;
        document.getElementById("courseName").value = "";
        document.getElementById("courseDesc").value = "";
        document.getElementById("courseCredits").value = "";
        document.getElementById("courseSemester").value = "";
        document.getElementById("courseSection").value = "";
        document.getElementById("courseDept").value = "";
        document.getElementById("courseFaculty").value = "";
        document.getElementById("courseFormTitle").textContent = "Create Course";
        document.getElementById("courseSaveBtn").textContent = "Create Course";
    }

    async function saveCourse() {
        const editId = document.getElementById("courseEditId").value;
        const code = document.getElementById("courseCode").value.trim();
        const name = document.getElementById("courseName").value.trim();
        const desc = document.getElementById("courseDesc").value.trim();
        const credits = document.getElementById("courseCredits").value;
        const semester = document.getElementById("courseSemester").value;
        const section = document.getElementById("courseSection").value.trim();
        const dept = document.getElementById("courseDept").value.trim();
        const facultyId = document.getElementById("courseFaculty").value;

        if (!name || !dept || !credits || !semester || !facultyId) {
            toast("All required fields must be filled.", "error"); return;
        }
        if (!editId && !code) { toast("Course code is required.", "error"); return; }

        const payload = {
            course_name: name,
            description: desc || null,
            credits: Number(credits),
            semester: Number(semester),
            section: section || null,
            department: dept,
            faculty_id: Number(facultyId),
        };
        if (!editId) payload.course_code = code;

        const btn = document.getElementById("courseSaveBtn");
        btn.disabled = true; btn.textContent = "Saving…";

        const url = editId ? `/admin/courses/${editId}` : "/admin/courses";
        const method = editId ? "PUT" : "POST";
        const result = await apiFetch(url, { method, body: JSON.stringify(payload) });

        btn.disabled = false; btn.textContent = editId ? "Update Course" : "Create Course";

        if (!result.success) { toast(result.message || "Failed to save course", "error"); return; }
        toast(editId ? "Course updated." : "Course created.", "success");
        resetCourseForm();
        await loadCourses();
        await preloadDropdowns();  // courses dropdown may be stale
    }

    async function deleteCourse(courseId) {
        if (!confirm("Are you sure you want to delete this course?")) return;
        const result = await apiFetch(`/admin/courses/${courseId}`, { method: "DELETE" });
        if (!result.success) {
            toast(result.message || "Failed to delete course", "error");
            return;
        }
        toast("Course deleted.", "success");
        await loadCourses();
        await preloadDropdowns();
    }

    /* =========================================================
     *  Classrooms
     * ========================================================= */
    function wireClassroomsSection() {
        const saveBtn = document.getElementById("crSaveBtn");
        const resetBtn = document.getElementById("crResetBtn");
        if (saveBtn) saveBtn.addEventListener("click", saveClassroom);
        if (resetBtn) resetBtn.addEventListener("click", resetClassroomForm);
    }

    async function loadClassrooms() {
        const tbody = document.querySelector("#classroomsTable tbody");
        const loading = document.getElementById("classroomsLoading");
        const empty = document.getElementById("classroomsEmpty");

        const result = await apiFetch("/admin/classrooms");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="7"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) { empty.hidden = false; return; }

        tbody.innerHTML = rows.map((c) => `
            <tr data-classroom-id="${c.id}">
                <td><strong>${escapeHtml(c.room_number)}</strong></td>
                <td>${escapeHtml(c.building)}</td>
                <td>${c.floor}</td>
                <td>${c.capacity}</td>
                <td><span class="pill pill-${c.room_type}">${escapeHtml(c.room_type)}</span></td>
                <td>${c.timetable_count}</td>
                <td>
                    <button class="btn-link" data-action="edit">Edit</button>
                    <button class="btn-link danger" data-action="delete">Delete</button>
                </td>
            </tr>`).join("");

        tbody.querySelectorAll("button[data-action]").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                const classroomId = tr.dataset.classroomId;
                if (btn.dataset.action === "edit") editClassroom(classroomId);
                else if (btn.dataset.action === "delete") deleteClassroom(classroomId);
            });
        });
    }

    async function editClassroom(classroomId) {
        const result = await apiFetch(`/admin/classrooms/${classroomId}`);
        if (!result.success) { toast(result.message || "Failed to load classroom", "error"); return; }
        const c = result.data;
        document.getElementById("classroomEditId").value = c.id;
        document.getElementById("crRoom").value = c.room_number;
        document.getElementById("crBuilding").value = c.building;
        document.getElementById("crFloor").value = c.floor;
        document.getElementById("crCapacity").value = c.capacity;
        document.getElementById("crType").value = c.room_type;
        document.getElementById("classroomFormTitle").textContent = "Edit Classroom";
        document.getElementById("crSaveBtn").textContent = "Update Classroom";
    }

    function resetClassroomForm() {
        document.getElementById("classroomEditId").value = "";
        document.getElementById("crRoom").value = "";
        document.getElementById("crBuilding").value = "";
        document.getElementById("crFloor").value = "";
        document.getElementById("crCapacity").value = "";
        document.getElementById("crType").value = "classroom";
        document.getElementById("classroomFormTitle").textContent = "Create Classroom";
        document.getElementById("crSaveBtn").textContent = "Create Classroom";
    }

    async function saveClassroom() {
        const editId = document.getElementById("classroomEditId").value;
        const room = document.getElementById("crRoom").value.trim();
        const building = document.getElementById("crBuilding").value.trim();
        const floor = document.getElementById("crFloor").value;
        const capacity = document.getElementById("crCapacity").value;
        const type = document.getElementById("crType").value;

        if (!room || !building || !floor || !capacity) {
            toast("All fields are required.", "error"); return;
        }

        const payload = {
            room_number: room,
            building,
            floor: Number(floor),
            capacity: Number(capacity),
            room_type: type,
        };

        const btn = document.getElementById("crSaveBtn");
        btn.disabled = true; btn.textContent = "Saving…";

        const url = editId ? `/admin/classrooms/${editId}` : "/admin/classrooms";
        const method = editId ? "PUT" : "POST";
        const result = await apiFetch(url, { method, body: JSON.stringify(payload) });

        btn.disabled = false; btn.textContent = editId ? "Update Classroom" : "Create Classroom";

        if (!result.success) { toast(result.message || "Failed to save classroom", "error"); return; }
        toast(editId ? "Classroom updated." : "Classroom created.", "success");
        resetClassroomForm();
        await loadClassrooms();
        await preloadDropdowns();
    }

    async function deleteClassroom(classroomId) {
        if (!confirm("Are you sure you want to delete this classroom?")) return;
        const result = await apiFetch(`/admin/classrooms/${classroomId}`, { method: "DELETE" });
        if (!result.success) { toast(result.message || "Failed to delete classroom", "error"); return; }
        toast("Classroom deleted.", "success");
        await loadClassrooms();
        await preloadDropdowns();
    }

    /* =========================================================
     *  Timetable
     * ========================================================= */
    function wireTimetableSection() {
        const saveBtn = document.getElementById("ttSaveBtn");
        const resetBtn = document.getElementById("ttResetBtn");
        if (saveBtn) saveBtn.addEventListener("click", saveTimetable);
        if (resetBtn) resetBtn.addEventListener("click", resetTimetableForm);
    }

    async function loadTimetable() {
        const tbody = document.querySelector("#ttTable tbody");
        const loading = document.getElementById("ttLoading");
        const empty = document.getElementById("ttEmpty");

        const result = await apiFetch("/admin/timetable");
        loading.hidden = true;

        if (!result.success) {
            tbody.innerHTML = `<tr><td colspan="5"><div class="state-error">${escapeHtml(result.message)}</div></td></tr>`;
            return;
        }
        const rows = result.data || [];
        if (rows.length === 0) { empty.hidden = false; return; }

        let lastDay = 0;
        let html = "";
        rows.forEach((t) => {
            if (t.day_of_week !== lastDay) {
                html += `<tr><td colspan="5" style="background:var(--color-bg-alt);font-weight:700;color:var(--color-primary)">${escapeHtml(DAY_NAMES[t.day_of_week] || "Day " + t.day_of_week)}</td></tr>`;
                lastDay = t.day_of_week;
            }
            html += `
                <tr data-timetable-id="${t.id}">
                    <td>${escapeHtml(DAY_NAMES[t.day_of_week] || "—")}</td>
                    <td>${formatTime(t.start_time)} – ${formatTime(t.end_time)}</td>
                    <td><strong>${escapeHtml(t.course_code)}</strong><br><span style="font-size:0.78rem;color:var(--color-text-soft)">${escapeHtml(t.course_name)}</span></td>
                    <td>${escapeHtml(t.room_number)}<br><span style="font-size:0.78rem;color:var(--color-text-soft)">${escapeHtml(t.building)}</span></td>
                    <td>
                        <button class="btn-link" data-action="edit">Edit</button>
                        <button class="btn-link danger" data-action="delete">Delete</button>
                    </td>
                </tr>`;
        });
        tbody.innerHTML = html;

        tbody.querySelectorAll("button[data-action]").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const tr = e.target.closest("tr");
                const ttId = tr.dataset.timetableId;
                if (btn.dataset.action === "edit") editTimetable(ttId);
                else if (btn.dataset.action === "delete") deleteTimetable(ttId);
            });
        });
    }

    async function editTimetable(ttId) {
        // Fetch existing entry detail (we don't have a /admin/timetable/:id endpoint, so use the list)
        const result = await apiFetch("/admin/timetable");
        if (!result.success) return;
        const t = (result.data || []).find((x) => Number(x.id) === Number(ttId));
        if (!t) { toast("Timetable entry not found.", "error"); return; }
        document.getElementById("ttEditId").value = t.id;
        document.getElementById("ttCourse").value = t.course_id;
        document.getElementById("ttClassroom").value = t.classroom_id;
        document.getElementById("ttDay").value = t.day_of_week;
        document.getElementById("ttStart").value = formatTime(t.start_time).slice(0, 5);
        document.getElementById("ttEnd").value = formatTime(t.end_time).slice(0, 5);
        document.getElementById("ttFormTitle").textContent = "Edit Timetable Entry";
        document.getElementById("ttSaveBtn").textContent = "Update Entry";
    }

    function resetTimetableForm() {
        document.getElementById("ttEditId").value = "";
        document.getElementById("ttCourse").value = "";
        document.getElementById("ttClassroom").value = "";
        document.getElementById("ttDay").value = "1";
        document.getElementById("ttStart").value = "";
        document.getElementById("ttEnd").value = "";
        document.getElementById("ttFormTitle").textContent = "Add Timetable Entry";
        document.getElementById("ttSaveBtn").textContent = "Add Entry";
    }

    async function saveTimetable() {
        const editId = document.getElementById("ttEditId").value;
        const courseId = document.getElementById("ttCourse").value;
        const classroomId = document.getElementById("ttClassroom").value;
        const day = document.getElementById("ttDay").value;
        const start = document.getElementById("ttStart").value;
        const end = document.getElementById("ttEnd").value;

        if (!courseId || !classroomId || !start || !end) {
            toast("All fields are required.", "error"); return;
        }

        const payload = {
            course_id: Number(courseId),
            classroom_id: Number(classroomId),
            day_of_week: Number(day),
            start_time: start,
            end_time: end,
        };

        const btn = document.getElementById("ttSaveBtn");
        btn.disabled = true; btn.textContent = "Saving…";

        const url = editId ? `/admin/timetable/${editId}` : "/admin/timetable";
        const method = editId ? "PUT" : "POST";
        const result = await apiFetch(url, { method, body: JSON.stringify(payload) });

        btn.disabled = false; btn.textContent = editId ? "Update Entry" : "Add Entry";

        if (!result.success) { toast(result.message || "Failed to save timetable entry", "error"); return; }
        toast(editId ? "Timetable entry updated." : "Timetable entry created.", "success");
        resetTimetableForm();
        await loadTimetable();
    }

    async function deleteTimetable(ttId) {
        if (!confirm("Are you sure you want to delete this timetable entry?")) return;
        const result = await apiFetch(`/admin/timetable/${ttId}`, { method: "DELETE" });
        if (!result.success) { toast(result.message || "Failed to delete", "error"); return; }
        toast("Timetable entry deleted.", "success");
        await loadTimetable();
    }

    /* =========================================================
     *  Announcements
     * ========================================================= */
    function wireAnnouncementSection() {
        const saveBtn = document.getElementById("annSaveBtn");
        const resetBtn = document.getElementById("annResetBtn");
        if (saveBtn) saveBtn.addEventListener("click", saveAnnouncement);
        if (resetBtn) resetBtn.addEventListener("click", resetAnnouncementForm);
    }

    async function loadAnnouncements() {
        const container = document.getElementById("annList");
        const result = await apiFetch("/admin/announcements");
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
            <div class="announcement" data-announcement-id="${a.id}">
                <div class="ann-title">${escapeHtml(a.title)} ${a.is_active ? "" : '<span class="pill pill-inactive">inactive</span>'}</div>
                <div class="ann-meta">
                    ${a.course_code ? `Course: ${escapeHtml(a.course_code)} · ` : ""}
                    ${a.target_role ? `Target: ${escapeHtml(a.target_role)} · ` : "Global · "}
                    Published ${formatDate(a.published_at)}
                    ${a.expires_at ? ` · Expires ${formatDate(a.expires_at)}` : ""}
                    · by ${escapeHtml(a.creator_first_name || "")} ${escapeHtml(a.creator_last_name || "")}
                </div>
                <div class="ann-content">${escapeHtml(a.content)}</div>
                <div style="margin-top:0.5rem">
                    <button class="btn-link" data-action="edit">Edit</button>
                    <button class="btn-link danger" data-action="delete">Delete</button>
                </div>
            </div>`).join("");

        container.querySelectorAll("button[data-action]").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                const card = e.target.closest(".announcement");
                const annId = card.dataset.announcementId;
                if (btn.dataset.action === "edit") editAnnouncement(annId);
                else if (btn.dataset.action === "delete") deleteAnnouncement(annId);
            });
        });
    }

    async function editAnnouncement(annId) {
        const result = await apiFetch(`/admin/announcements`);
        if (!result.success) return;
        const a = (result.data || []).find((x) => Number(x.id) === Number(annId));
        if (!a) { toast("Announcement not found.", "error"); return; }
        document.getElementById("annEditId").value = a.id;
        document.getElementById("annTitle").value = a.title;
        document.getElementById("annContent").value = a.content;
        document.getElementById("annTarget").value = a.target_role || "";
        document.getElementById("annCourse").value = a.course_id || "";
        document.getElementById("annPublished").value = a.published_at ? toDatetimeLocal(a.published_at) : "";
        document.getElementById("annExpires").value = a.expires_at ? toDatetimeLocal(a.expires_at) : "";
        document.getElementById("annFormTitle").textContent = "Edit Announcement";
        document.getElementById("annSaveBtn").textContent = "Update Announcement";
    }

    function resetAnnouncementForm() {
        document.getElementById("annEditId").value = "";
        document.getElementById("annTitle").value = "";
        document.getElementById("annContent").value = "";
        document.getElementById("annTarget").value = "";
        document.getElementById("annCourse").value = "";
        document.getElementById("annPublished").value = "";
        document.getElementById("annExpires").value = "";
        document.getElementById("annFormTitle").textContent = "Create Announcement";
        document.getElementById("annSaveBtn").textContent = "Post Announcement";
    }

    async function saveAnnouncement() {
        const editId = document.getElementById("annEditId").value;
        const title = document.getElementById("annTitle").value.trim();
        const content = document.getElementById("annContent").value.trim();
        const targetRole = document.getElementById("annTarget").value;
        const courseId = document.getElementById("annCourse").value;
        const published = document.getElementById("annPublished").value;
        const expires = document.getElementById("annExpires").value;

        if (!title || !content) { toast("Title and content are required.", "error"); return; }

        const payload = { title, content };
        if (targetRole) payload.target_role = targetRole;
        if (courseId) payload.course_id = Number(courseId);
        if (published) payload.published_at = published.replace("T", " ") + ":00";
        if (expires) payload.expires_at = expires.replace("T", " ") + ":00";

        const btn = document.getElementById("annSaveBtn");
        btn.disabled = true; btn.textContent = "Saving…";

        const url = editId ? `/admin/announcements/${editId}` : "/admin/announcements";
        const method = editId ? "PUT" : "POST";
        const result = await apiFetch(url, { method, body: JSON.stringify(payload) });

        btn.disabled = false; btn.textContent = editId ? "Update Announcement" : "Post Announcement";

        if (!result.success) { toast(result.message || "Failed to save announcement", "error"); return; }
        toast(editId ? "Announcement updated." : "Announcement created.", "success");
        resetAnnouncementForm();
        await loadAnnouncements();
    }

    async function deleteAnnouncement(annId) {
        if (!confirm("Are you sure you want to delete this announcement?")) return;
        const result = await apiFetch(`/admin/announcements/${annId}`, { method: "DELETE" });
        if (!result.success) { toast(result.message || "Failed to delete", "error"); return; }
        toast("Announcement deleted.", "success");
        await loadAnnouncements();
    }

    /* =========================================================
     *  Profile
     * ========================================================= */
    let currentProfile = null;
    async function loadProfile() {
        const card = document.getElementById("profileCard");
        const result = await apiFetch("/admin/profile");
        if (!result.success) {
            card.innerHTML = `<div class="state-error">${escapeHtml(result.message)}</div>`;
            return;
        }
        const p = result.data;
        currentProfile = p;
        card.innerHTML = `
            <div class="profile-row"><div class="profile-label">Name</div><div class="profile-value">${escapeHtml(p.first_name)} ${escapeHtml(p.last_name)}</div></div>
            <div class="profile-row"><div class="profile-label">Username</div><div class="profile-value">${escapeHtml(p.username)}</div></div>
            <div class="profile-row"><div class="profile-label">Email</div><div class="profile-value">${escapeHtml(p.email)}</div></div>
            <div class="profile-row"><div class="profile-label">Phone</div><div class="profile-value">${escapeHtml(p.phone || "—")}</div></div>
            <div class="profile-row"><div class="profile-label">Role</div><div class="profile-value"><span class="pill pill-admin">${escapeHtml(p.role)}</span></div></div>
            <div class="profile-row"><div class="profile-label">Status</div><div class="profile-value">${p.is_active ? '<span class="pill pill-active">active</span>' : '<span class="pill pill-inactive">inactive</span>'}</div></div>`;
    }

    /* =========================================================
     *  Helpers
     * ========================================================= */
    function escapeHtml(str) {
        if (str === null || str === undefined) return "";
        return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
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
        return date.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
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
        if (t instanceof Date) return t.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
        return String(t);
    }
    function toDatetimeLocal(d) {
        if (!d) return "";
        const date = new Date(d);
        if (isNaN(date.getTime())) return "";
        // YYYY-MM-DDTHH:MM in local time
        const pad = (n) => String(n).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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
     *  Modal
     * ========================================================= */
    function openModal(title, bodyHtml) {
        document.getElementById("modalTitle").textContent = title;
        document.getElementById("modalBody").innerHTML = bodyHtml;
        document.getElementById("modal").hidden = false;
    }
    function closeModal() {
        document.getElementById("modal").hidden = true;
    }
    function wireModal() {
        const close = document.getElementById("modalClose");
        const modal = document.getElementById("modal");
        if (close) close.addEventListener("click", closeModal);
        if (modal) modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !document.getElementById("modal").hidden) {
                closeModal();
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
                phone: document.getElementById("epPhone").value.trim()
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

    function wireAddUserModal() {
        const btns = document.querySelectorAll(".addUserBtn");
        const closeBtn = document.getElementById("addUserModalClose");
        const cancelBtn = document.getElementById("addUserCancelBtn");
        const saveBtn = document.getElementById("addUserSaveBtn");
        const modal = document.getElementById("addUserModal");
        const roleSelect = document.getElementById("auRole");
        const stuFields = document.getElementById("auStudentFields");
        const facFields = document.getElementById("auFacultyFields");

        const updateRoleFields = () => {
            const role = roleSelect.value;
            stuFields.hidden = (role !== "student");
            facFields.hidden = (role !== "faculty");
        };

        if (roleSelect) roleSelect.addEventListener("change", updateRoleFields);

        btns.forEach(btn => {
            btn.addEventListener("click", () => {
                const defaultRole = btn.dataset.role;
                document.getElementById("auUsername").value = "";
                document.getElementById("auEmail").value = "";
                document.getElementById("auPassword").value = "";
                document.getElementById("auFirstName").value = "";
                document.getElementById("auLastName").value = "";
                document.getElementById("auPhone").value = "";
                document.getElementById("auStuId").value = "";
                document.getElementById("auStuDept").value = "";
                document.getElementById("auFacId").value = "";
                document.getElementById("auFacDept").value = "";
                if (defaultRole) {
                    roleSelect.value = defaultRole;
                    roleSelect.disabled = true;
                } else {
                    roleSelect.value = "student";
                    roleSelect.disabled = false;
                }
                updateRoleFields();
                modal.hidden = false;
            });
        });

        const closeModal = () => { modal.hidden = true; };
        if (closeBtn) closeBtn.addEventListener("click", closeModal);
        if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
        if (modal) modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
        
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !modal.hidden) closeModal();
        });

        if (saveBtn) saveBtn.addEventListener("click", async () => {
            const payload = {
                username: document.getElementById("auUsername").value.trim(),
                email: document.getElementById("auEmail").value.trim(),
                password: document.getElementById("auPassword").value,
                role: roleSelect.value,
                first_name: document.getElementById("auFirstName").value.trim(),
                last_name: document.getElementById("auLastName").value.trim(),
                phone: document.getElementById("auPhone").value.trim()
            };
            if (!payload.username || !payload.email || !payload.password || !payload.first_name || !payload.last_name) {
                toast("Please fill all required fields", "error");
                return;
            }
            if (payload.role === "student") {
                payload.student_id = document.getElementById("auStuId").value.trim();
                payload.department = document.getElementById("auStuDept").value.trim();
            } else if (payload.role === "faculty") {
                payload.faculty_id = document.getElementById("auFacId").value.trim();
                payload.department = document.getElementById("auFacDept").value.trim();
            }

            saveBtn.disabled = true;
            saveBtn.textContent = "Saving...";
            
            const res = await apiFetch("/admin/users", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            
            saveBtn.disabled = false;
            saveBtn.textContent = "Create User";
            
            if (res.success) {
                toast("User created successfully", "success");
                closeModal();
                // refresh current list based on hash
                const hash = window.location.hash;
                if (hash === "#students") await loadStudents();
                else if (hash === "#faculty") await loadFaculty();
                else await performUserSearch();
            } else {
                toast(res.message || "Failed to create user", "error");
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
        if (toggle) toggle.addEventListener("click", () => {
            sidebar.classList.toggle("open");
            overlay.hidden = !sidebar.classList.contains("open");
        });
        if (overlay) overlay.addEventListener("click", closeSidebar);
    }
    function closeSidebar() {
        const sidebar = document.getElementById("sidebar");
        const overlay = document.getElementById("sidebarOverlay");
        if (sidebar) sidebar.classList.remove("open");
        if (overlay) overlay.hidden = true;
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
