/**
 * IntelliClass — frontend/js/login.js
 * Handles the login form submission and post-login redirection.
 */

(function () {
    "use strict";

    const { login, isLoggedIn, getToken } = window.IntelliClassAuth;

    // If already logged in, jump to the appropriate dashboard.
    if (isLoggedIn()) {
        redirectToDashboard(getStoredRole());
        return;
    }

    const form = document.getElementById("loginForm");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const loginBtn = document.getElementById("loginBtn");
    const messageBox = document.getElementById("authMessage");

    // Wire show/hide password toggle
    const passwordToggle = document.getElementById("passwordToggle");
    if (passwordToggle && passwordInput) {
        passwordToggle.addEventListener("click", function () {
            const isPassword = passwordInput.type === "password";
            passwordInput.type = isPassword ? "text" : "password";
            passwordToggle.textContent = isPassword ? "Hide" : "Show";
            passwordToggle.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
        });
    }

    if (!form) return;

    form.addEventListener("submit", async function (e) {
        e.preventDefault();
        hideMessage();

        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (!email || !password) {
            showError("Please enter both your email and password.");
            return;
        }

        setLoading(true);

        const result = await login(email, password);

        setLoading(false);

        if (result.success && result.data && result.data.user) {
            showInfo("Login successful. Redirecting…");
            redirectToDashboard(result.data.user.role);
        } else {
            // Generic error message — backend already obfuscates "no such user" vs "wrong password"
            showError(result.message || "Login failed. Please try again.");
        }
    });

    /* ----- helpers ----- */

    function getStoredRole() {
        const u = window.IntelliClassAuth.getStoredUser();
        return u ? u.role : null;
    }

    function redirectToDashboard(role) {
        const map = {
            student: "student/dashboard.html",
            faculty: "faculty/dashboard.html",
            admin:   "admin/dashboard.html",
        };
        const target = map[role] || "index.html";
        window.location.href = target;
    }

    function setLoading(isLoading) {
        if (isLoading) {
            loginBtn.classList.add("is-loading");
        } else {
            loginBtn.classList.remove("is-loading");
        }
    }

    function showError(msg) {
        showMessage(msg, "is-error");
    }

    function showInfo(msg) {
        showMessage(msg, "is-info");
    }

    function showMessage(msg, type) {
        if (!messageBox) return;
        messageBox.textContent = msg;
        messageBox.className = `auth-message ${type}`;
        messageBox.hidden = false;
    }

    function hideMessage() {
        if (!messageBox) return;
        messageBox.hidden = true;
        messageBox.textContent = "";
        messageBox.className = "auth-message";
    }
})();
