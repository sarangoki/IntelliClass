/**
 * IntelliClass — backend/utils/jwt.js
 * JSON Web Token helpers.
 *
 * JWT payload contains ONLY minimal identity information:
 *   { userId, role }
 * It does NOT contain passwords, email, or any sensitive data.
 */

const jwt = require("jsonwebtoken");

/**
 * Generate a signed JWT for a user.
 * @param {{ userId: number, role: string }} payload
 * @returns {string} signed JWT
 */
function generateToken({ userId, role }) {
    const secret = process.env.JWT_SECRET;
    const expiresIn = process.env.JWT_EXPIRES_IN || "1d";

    if (!secret) {
        throw new Error("JWT_SECRET is not configured");
    }

    return jwt.sign({ userId, role }, secret, { expiresIn });
}

/**
 * Verify a JWT and return its decoded payload.
 * @param {string} token
 * @returns {{ userId: number, role: string, iat: number, exp: number }}
 */
function verifyToken(token) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT_SECRET is not configured");
    }
    return jwt.verify(token, secret);
}

module.exports = {
    generateToken,
    verifyToken,
};
