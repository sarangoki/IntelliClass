/**
 * IntelliClass — frontend/js/dashboard.js
 * Shared placeholder dashboard logic.
 * - Requires auth (redirects to login.html if not authenticated).
 * - Calls GET /api/auth/me to fetch and display the current user.
 * - Wires up the logout button.
 *
 * Expects an element with id="userName" and id="userRole".
 */

(function () {
    "use strict";

    const { requireAuth, apiFetch, logout, getStoredUser } = window.IntelliClassAuth;

    if (!requireAuth()) return;

    const userNameEl = document.getElementById("userName");
    const userRoleEl = document.getElementById("userRole");
    const userInfoEl = document.getElementById("userInfo");
    const errorEl    = document.getElementById("dashError");
    const logoutBtn  = document.getElementById("logoutBtn");

    // Optimistic display from stored user
    const storedUser = getStoredUser();
    if (storedUser) {
        renderUser(storedUser);
    } else {
        if (userInfoEl) userInfoEl.textContent = "Loading…";
    }

    // Fetch fresh profile from server
    apiFetch("/auth/me")
        .then((result) => {
            if (result.__unauthorized) {
                logout();
                return;
            }
            if (result.success && result.data) {
                renderUser(result.data);
            } else {
                showError(result.message || "Failed to load profile.");
            }
        })
        .catch(() => showError("Unable to reach the server."));

    // Logout
    if (logoutBtn) {
        logoutBtn.addEventListener("click", function () {
            logout();
        });
    }

    /* ----- helpers ----- */
    function renderUser(u) {
        const fullName = `${u.first_name} ${u.last_name}`.trim();
        if (userNameEl) userNameEl.textContent = fullName || u.username;
        if (userRoleEl) userRoleEl.textContent = u.role;
        if (userInfoEl) {
            userInfoEl.innerHTML = `
                <div><strong>ID:</strong> ${u.id}</div>
                <div><strong>Username:</strong> ${u.username}</div>
                <div><strong>Email:</strong> ${u.email}</div>
                <div><strong>Role:</strong> ${u.role}</div>
            `;
        }
    }

    function showError(msg) {
        if (errorEl) {
            errorEl.textContent = msg;
            errorEl.hidden = false;
        }
    }
})();
