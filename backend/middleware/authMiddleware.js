/**
 * IntelliClass — backend/middleware/authMiddleware.js
 * Verifies the Bearer JWT on protected routes and attaches
 * the authenticated identity to req.user.
 *
 * Expected header:
 *   Authorization: Bearer <token>
 *
 * On success: req.user = { userId, role }
 */

const { verifyToken } = require("../utils/jwt");

/**
 * Extract the Bearer token from the Authorization header.
 * Returns null if missing or malformed.
 */
function extractBearerToken(authHeader) {
    if (!authHeader || typeof authHeader !== "string") return null;
    const parts = authHeader.split(" ");
    if (parts.length !== 2 || parts[0] !== "Bearer") return null;
    const token = parts[1].trim();
    return token.length > 0 ? token : null;
}

function authMiddleware(req, res, next) {
    const token = extractBearerToken(req.headers.authorization);

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Authentication required",
        });
    }

    try {
        const decoded = verifyToken(token);
        req.user = { userId: decoded.userId, role: decoded.role };
        next();
    } catch (err) {
        // JWT errors: TokenExpiredError, JsonWebTokenError, NotBeforeError
        return res.status(401).json({
            success: false,
            message: "Invalid or expired token",
        });
    }
}

module.exports = authMiddleware;
