/**
 * IntelliClass — frontend/js/config.js
 *
 * Centralized API configuration.
 *
 * In development, the API is at http://localhost:5000/api.
 * In production, set window.INTELLICLASS_API_BASE before this script
 * loads, OR change the PRODUCTION_API_BASE constant below to match
 * your deployed backend domain.
 *
 * Usage:
 *   <script src="js/config.js"></script>
 *   <script src="js/api.js"></script>
 *
 * api.js reads IntelliClassConfig.API_BASE.
 */

(function () {
    "use strict";

    // ----- Development API base -----
    const DEV_API_BASE = "http://localhost:5000/api";

    // ----- Production API base -----
    // Change this to your production backend URL, e.g.:
    //   "https://api.intelliclass.example.com/api"
    // Or set window.INTELLICLASS_API_BASE in a <script> tag before
    // config.js loads (useful for per-environment overrides without
    // rebuilding).
    const PRODUCTION_API_BASE = "https://your-backend-domain.com/api";

    // Determine which base to use.
    // 1. If window.INTELLICLASS_API_BASE is set, use it (highest priority).
    // 2. If the page is served over http:// (dev), use DEV_API_BASE.
    // 3. Otherwise (https:// production), use PRODUCTION_API_BASE.
    let apiBase;
    if (typeof window !== "undefined" && window.INTELLICLASS_API_BASE) {
        apiBase = window.INTELLICLASS_API_BASE;
    } else if (typeof window !== "undefined" && window.location && window.location.protocol === "http:") {
        apiBase = DEV_API_BASE;
    } else {
        apiBase = PRODUCTION_API_BASE;
    }

    // Strip trailing slash for consistency
    if (apiBase.endsWith("/")) {
        apiBase = apiBase.slice(0, -1);
    }

    window.IntelliClassConfig = {
        API_BASE: apiBase,
        // Token storage keys (shared across all pages)
        TOKEN_KEY: "intelliclass_token",
        USER_KEY: "intelliclass_user",
        // Polling interval for unread message badge (milliseconds)
        UNREAD_POLL_INTERVAL: 60000,
    };
})();
