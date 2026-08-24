/**
 * IntelliClass — backend/server.js
 * Entry point for the Express API server.
 *
 * Phase 9: Production-ready with env validation, static frontend
 * serving, security headers, graceful startup, and NODE_ENV handling.
 *
 * Architecture:
 *   Browser
 *     ↓
 *   Express server (this file)
 *     ├── /api/*  → REST API (auth, student, faculty, admin, messages, notifications)
 *     └── /*      → static frontend/ files (HTML, CSS, JS, assets)
 *     ↓
 *   MySQL/MariaDB (intelliclass database)
 */

const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

const { pool } = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const studentRoutes = require("./routes/studentRoutes");
const facultyRoutes = require("./routes/facultyRoutes");
const adminRoutes = require("./routes/adminRoutes");
const messageRoutes = require("./routes/messageRoutes");
const notificationRoutes = require("./routes/notificationRoutes");

/* =========================================================
 *  Environment validation
 *  Fail fast with a clear message if required vars are missing.
 * ========================================================= */

const isProduction = process.env.NODE_ENV === "production";

const REQUIRED_ENV_VARS = [
    "DB_HOST",
    "DB_USER",
    "DB_NAME",
    "JWT_SECRET",
];

if (isProduction) {
    REQUIRED_ENV_VARS.push("DB_PASSWORD", "FRONTEND_URL");
}

const missingVars = REQUIRED_ENV_VARS.filter((v) => !process.env[v]);
if (missingVars.length > 0) {
    console.error("========================================");
    console.error("INTELLICLASS — MISSING ENVIRONMENT VARIABLES");
    console.error("The following required variables are not set:");
    missingVars.forEach((v) => console.error(`  - ${v}`));
    console.error("");
    console.error("Check your .env file or deployment environment configuration.");
    console.error("========================================");
    process.exit(1);
}

// Warn if JWT_SECRET is too short
if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 16) {
    console.warn("WARNING: JWT_SECRET is shorter than 16 characters. Use a strong, long secret in production.");
}

const app = express();

/* =========================================================
 *  Security headers (lightweight — no external dependency)
 * ========================================================= */
app.use((req, res, next) => {
    // Hide Express framework identification
    res.removeHeader("X-Powered-By");
    // Basic security headers
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
});

/* =========================================================
 *  CORS
 *  - Development: FRONTEND_ORIGIN or "*" (flexible)
 *  - Production: FRONTEND_URL must be set (no wildcard)
 * ========================================================= */
const frontendOrigin = isProduction
    ? (process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN)
    : (process.env.FRONTEND_ORIGIN || "*");

const corsOptions = {
    origin: frontendOrigin || "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: false,
};

if (isProduction && (!frontendOrigin || frontendOrigin === "*")) {
    console.warn("WARNING: Production CORS is set to '*'. Set FRONTEND_URL to restrict origins.");
}

app.use(cors(corsOptions));

/* =========================================================
 *  Body parsing
 * ========================================================= */
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

/* =========================================================
 *  Static frontend serving
 *  In production, Express serves frontend/ directly so the
 *  entire app runs from one server (no separate frontend hosting).
 *  In development, you can still open frontend/ files directly
 *  via a static file server (e.g., VS Code Live Server) — CORS
 *  is configured to allow localhost.
 * ========================================================= */
const frontendPath = path.join(__dirname, "..", "frontend");
app.use(express.static(frontendPath));

/* =========================================================
 *  Health endpoints
 * ========================================================= */

/**
 * GET /api/health
 * Returns basic API status.
 */
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "IntelliClass API is running",
        data: {
            version: "9.0.0",
            environment: process.env.NODE_ENV || "development",
            timestamp: new Date().toISOString(),
        },
    });
});

/**
 * GET /api/health/db
 * Verifies actual database connectivity.
 * Does NOT expose DB credentials, queries, or connection strings.
 */
app.get("/api/health/db", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT 1 AS database_test");
        res.status(200).json({
            success: true,
            message: "Database connection successful",
            data: rows[0],
        });
    } catch (err) {
        console.error("IntelliClass DB health check failed:", err.message);
        // In production, don't expose the raw error message
        const message = isProduction
            ? "Database connection failed"
            : `Database connection failed: ${err.message}`;
        res.status(503).json({
            success: false,
            message,
        });
    }
});

/* =========================================================
 *  API route mounting
 * ========================================================= */
app.use("/api/auth", authRoutes);
app.use("/api/student", studentRoutes);
app.use("/api/faculty", facultyRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/notifications", notificationRoutes);

/* =========================================================
 *  SPA fallback — serve index.html for non-API, non-file routes
 *  (enables client-side navigation without 404s)
 * ========================================================= */
app.get("*", (req, res, next) => {
    // Skip API routes — they should have been handled above
    if (req.path.startsWith("/api/")) {
        return next();
    }
    // For any other path, try to serve the file; if not found, serve index.html
    res.sendFile(path.join(frontendPath, "index.html"), (err) => {
        if (err) {
            next();
        }
    });
});

/* =========================================================
 *  404 Handler — for unmatched API routes
 * ========================================================= */
app.use("/api/*", (req, res) => {
    res.status(404).json({
        success: false,
        message: "Resource not found",
    });
});

/* =========================================================
 *  Global Error Handler
 *  In production, never expose stack traces or SQL errors.
 * ========================================================= */
app.use((err, req, res, next) => {
    console.error("IntelliClass API error:", err.message || err);

    // Don't leak error details in production
    const message = isProduction
        ? "Internal server error"
        : (err.message || "Internal server error");

    res.status(err.status || 500).json({
        success: false,
        message,
    });
});

/* =========================================================
 *  Graceful server startup
 * ========================================================= */
const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
    console.log("========================================");
    console.log(`  IntelliClass API — port ${PORT}`);
    console.log(`  Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`  Health: http://localhost:${PORT}/api/health`);
    console.log(`  Frontend: http://localhost:${PORT}/`);
    console.log("========================================");
});

// Handle unhandled rejections — don't crash silently
process.on("unhandledRejection", (err) => {
    console.error("Unhandled promise rejection:", err.message || err);
});

process.on("uncaughtException", (err) => {
    console.error("Uncaught exception:", err.message || err);
    // In production, exit so the process manager (PM2, systemd, Docker) can restart
    if (isProduction) {
        server.close(() => process.exit(1));
    }
});

// Graceful shutdown on SIGTERM/SIGINT
process.on("SIGTERM", () => {
    console.log("SIGTERM received — shutting down gracefully...");
    server.close(() => {
        console.log("Server closed.");
        process.exit(0);
    });
});

process.on("SIGINT", () => {
    console.log("\nSIGINT received — shutting down gracefully...");
    server.close(() => {
        console.log("Server closed.");
        process.exit(0);
    });
});

module.exports = app;
