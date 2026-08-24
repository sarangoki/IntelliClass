/**
 * IntelliClass — backend/utils/password.js
 * bcryptjs password hashing helpers.
 *
 * Plaintext passwords are NEVER stored or logged.
 * `password_hash` is NEVER returned in API responses.
 */

const bcrypt = require("bcryptjs");

/** bcrypt cost factor — chosen for a balance of security and performance. */
const SALT_ROUNDS = 10;

/**
 * Hash a plaintext password.
 * @param {string} plainPassword
 * @returns {Promise<string>} bcrypt hash
 */
async function hashPassword(plainPassword) {
    if (typeof plainPassword !== "string" || plainPassword.length === 0) {
        throw new Error("Password must be a non-empty string");
    }
    const salt = await bcrypt.genSalt(SALT_ROUNDS);
    return bcrypt.hash(plainPassword, salt);
}

/**
 * Compare a plaintext password against a stored bcrypt hash.
 * @param {string} plainPassword
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
async function comparePassword(plainPassword, hash) {
    if (typeof plainPassword !== "string" || typeof hash !== "string") {
        return false;
    }
    return bcrypt.compare(plainPassword, hash);
}

module.exports = {
    hashPassword,
    comparePassword,
    SALT_ROUNDS,
};
