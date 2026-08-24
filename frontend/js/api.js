/**
 * IntelliClass — frontend/js/api.js
 * Reusable helper for authenticated API requests from the frontend.
 *
 * - Auto-attaches the Bearer token from localStorage.
 * - Auto-redirects to /login.html on 401.
 * - Returns parsed JSON { success, message, data, ...errors }.
 *
 * Requires: js/config.js loaded BEFORE this file (provides window.IntelliClassConfig).
 */

// Read config from config.js (falls back to hardcoded dev URL if config.js wasn't loaded)
const TOKEN_KEY = (window.IntelliClassConfig && IntelliClassConfig.TOKEN_KEY) || "intelliclass_token";
const USER_KEY  = (window.IntelliClassConfig && IntelliClassConfig.USER_KEY)  || "intelliclass_user";
const API_BASE  = (window.IntelliClassConfig && IntelliClassConfig.API_BASE)  || "http://localhost:5000/api";

/* ----- Token storage ----- */
function getToken() {
    return localStorage.getItem(TOKEN_KEY);
}

function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
}

function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
}

function getStoredUser() {
    try {
        return JSON.parse(localStorage.getItem(USER_KEY) || "null");
    } catch {
        return null;
    }
}

function setStoredUser(user) {
    if (user) {
        localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
        localStorage.removeItem(USER_KEY);
    }
}

/* ----- isLoggedIn / requireAuth (call from page scripts) ----- */
function isLoggedIn() {
    return !!getToken();
}

/** Redirects to login.html if no token is present. */
function requireAuth() {
    if (!isLoggedIn()) {
        window.location.href = "login.html";
        return false;
    }
    return true;
}

/* ----- apiFetch ----- */
async function apiFetch(path, options = {}) {
    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {}),
    };

    const token = getToken();
    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    let response;
    try {
        response = await fetch(`${API_BASE}${path}`, { ...options, headers });
    } catch (err) {
        return {
            success: false,
            message: "Network error — unable to reach the server.",
        };
    }

    let payload = null;
    try {
        payload = await response.json();
    } catch {
        payload = { success: false, message: "Invalid server response." };
    }

    // Auto-logout on 401 — token is missing, malformed, or expired
    if (response.status === 401) {
        clearToken();
        // Don't redirect from API helper itself — let the page decide.
        // But mark it so pages can react.
        payload.__unauthorized = true;
    }

    return payload;
}

/* ----- Auth helpers ----- */
async function login(email, password) {
    const result = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
    });
    if (result.success && result.data && result.data.token) {
        setToken(result.data.token);
        setStoredUser(result.data.user);
    }
    return result;
}

function logout() {
    clearToken();
    window.location.href = "/login.html";
}

/* ----- Export via window for vanilla JS usage ----- */
window.IntelliClassAuth = {
    TOKEN_KEY,
    USER_KEY,
    getToken,
    setToken,
    clearToken,
    getStoredUser,
    setStoredUser,
    isLoggedIn,
    requireAuth,
    apiFetch,
    login,
    logout,
};
