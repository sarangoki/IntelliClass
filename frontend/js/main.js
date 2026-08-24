/**
 * IntelliClass — frontend/js/main.js
 * Entry point for the landing page.
 * Wires up the mobile navigation toggle and footer year stamp.
 */

(function () {
    "use strict";

    /**
     * Mobile navigation toggle.
     * Toggles the .active class on the #navLinks menu.
     * Also updates aria-expanded for accessibility.
     */
    function initNavToggle() {
        const navToggle = document.getElementById("navToggle");
        const navLinks = document.getElementById("navLinks");

        if (!navToggle || !navLinks) return;

        navToggle.addEventListener("click", function () {
            const isActive = navLinks.classList.toggle("active");
            navToggle.setAttribute("aria-expanded", isActive ? "true" : "false");
        });

        // Close mobile menu when a link is clicked
        navLinks.querySelectorAll("a").forEach(function (link) {
            link.addEventListener("click", function () {
                navLinks.classList.remove("active");
                navToggle.setAttribute("aria-expanded", "false");
            });
        });

        // Close mobile menu on Escape key
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && navLinks.classList.contains("active")) {
                navLinks.classList.remove("active");
                navToggle.setAttribute("aria-expanded", "false");
            }
        });
    }

    /**
     * Update footer year automatically.
     */
    function initYearStamp() {
        const yearEl = document.getElementById("year");
        if (yearEl) {
            yearEl.textContent = new Date().getFullYear();
        }
    }

    /**
     * Initialize all UI handlers once DOM is ready.
     */
    document.addEventListener("DOMContentLoaded", function () {
        initNavToggle();
        initYearStamp();
    });

})();
