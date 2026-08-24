/**
 * IntelliClass — backend/controllers/authController.js
 * Auth flow: register, login, me, role test endpoints.
 */

const {
    findUserByEmail,
    findUserByUsername,
    findUserById,
    findUserPasswordHashById,
    createUserWithProfile,
    updateUserWithProfile,
    updateUserPassword,
    toSafeUser,
} = require("../models/userModel");
const { hashPassword, comparePassword } = require("../utils/password");
const { generateToken } = require("../utils/jwt");

/* =========================================================
 *  Constants
 * ========================================================= */

const ALLOWED_PUBLIC_ROLES = ["student", "faculty"];
const ALL_ROLES = ["student", "faculty", "admin"];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

/* =========================================================
 *  Validation helpers
 * ========================================================= */

/**
 * Validate registration payload.
 * Returns { isValid, errors[], normalizedPayload }.
 */
function validateRegistration(body) {
    const errors = [];

    const username = (body.username || "").toString().trim();
    const email = (body.email || "").toString().trim().toLowerCase();
    const password = (body.password || "").toString();
    const firstName = (body.first_name || "").toString().trim();
    const lastName = (body.last_name || "").toString().trim();
    const phone = body.phone ? body.phone.toString().trim() : null;
    const role = (body.role || "").toString().trim().toLowerCase();

    if (!username) errors.push("Username is required");
    if (!email) errors.push("Email is required");
    else if (!EMAIL_REGEX.test(email)) errors.push("Email format is invalid");
    if (!password) errors.push("Password is required");
    else if (password.length < MIN_PASSWORD_LENGTH)
        errors.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    if (!firstName) errors.push("First name is required");
    if (!lastName) errors.push("Last name is required");
    if (!role) errors.push("Role is required");
    else if (!ALL_ROLES.includes(role))
        errors.push("Role must be one of: student, faculty, admin");

    return {
        isValid: errors.length === 0,
        errors,
        normalized: { username, email, password, firstName, lastName, phone, role },
    };
}

function validateLogin(body) {
    const errors = [];
    const email = (body.email || "").toString().trim().toLowerCase();
    const password = (body.password || "").toString();

    if (!email) errors.push("Email is required");
    if (!password) errors.push("Password is required");

    return { isValid: errors.length === 0, errors, normalized: { email, password } };
}

/* =========================================================
 *  Registration
 * ========================================================= */

/**
 * POST /api/auth/register
 *
 * Body: { username, email, password, first_name, last_name, phone?, role }
 * Public admin registration is NOT allowed.
 */
async function register(req, res) {
    try {
        const { isValid, errors, normalized } = validateRegistration(req.body);
        if (!isValid) {
            return res.status(400).json({
                success: false,
                message: "Invalid input",
                errors,
            });
        }

        // Block public admin registration — admins must be seeded or promoted by an admin.
        if (normalized.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Public admin registration is not allowed",
            });
        }

        // Uniqueness checks
        const existingEmail = await findUserByEmail(normalized.email);
        if (existingEmail) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists",
            });
        }
        const existingUsername = await findUserByUsername(normalized.username);
        if (existingUsername) {
            return res.status(409).json({
                success: false,
                message: "This username is already taken",
            });
        }

        // Hash password
        const passwordHash = await hashPassword(normalized.password);

        // Role-specific profile data (optional in this phase — future prompts can require these fields)
        let profile = null;
        if (normalized.role === "student") {
            profile = {
                student_id: `STU${Date.now()}`,
                department: "Unassigned",
                program: "Unassigned",
                semester: 1,
                section: null,
                admission_year: new Date().getFullYear(),
            };
        } else if (normalized.role === "faculty") {
            profile = {
                faculty_id: `FAC${Date.now()}`,
                department: "Unassigned",
                designation: null,
                specialization: null,
            };
        }

        // Insert user + profile in a single transaction
        const { userId } = await createUserWithProfile({
            user: {
                username: normalized.username,
                email: normalized.email,
                password_hash: passwordHash,
                role: normalized.role,
                first_name: normalized.firstName,
                last_name: normalized.lastName,
                phone: normalized.phone,
            },
            profile,
        });

        const safeUser = {
            id: userId,
            username: normalized.username,
            email: normalized.email,
            first_name: normalized.firstName,
            last_name: normalized.lastName,
            role: normalized.role,
        };

        return res.status(201).json({
            success: true,
            message: "Registration successful",
            data: { user: safeUser },
        });
    } catch (err) {
        console.error("authController.register error:", err);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
}

/* =========================================================
 *  Login
 * ========================================================= */

/**
 * POST /api/auth/login
 *
 * Body: { email, password }
 * Returns { success, message, data: { token, user } }
 *
 * Returns a generic "Invalid credentials" message for both
 * "no such email" and "wrong password" cases to avoid leaking
 * which emails are registered.
 */
async function login(req, res) {
    try {
        const { isValid, errors, normalized } = validateLogin(req.body);
        if (!isValid) {
            return res.status(400).json({
                success: false,
                message: "Invalid input",
                errors,
            });
        }

        const user = await findUserByEmail(normalized.email);
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials",
            });
        }

        if (!user.is_active) {
            return res.status(403).json({
                success: false,
                message: "Account is disabled",
            });
        }

        const passwordMatches = await comparePassword(normalized.password, user.password_hash);
        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials",
            });
        }

        const token = generateToken({ userId: user.id, role: user.role });

        const safeUser = toSafeUser(user);
        return res.status(200).json({
            success: true,
            message: "Login successful",
            data: { token, user: safeUser },
        });
    } catch (err) {
        console.error("authController.login error:", err);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
}

/* =========================================================
 *  Current user
 * ========================================================= */

/**
 * GET /api/auth/me
 * Protected — returns the authenticated user's safe profile.
 */
async function me(req, res) {
    try {
        const user = await findUserById(req.user.userId);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }
        return res.status(200).json({
            success: true,
            data: toSafeUser(user),
        });
    } catch (err) {
        console.error("authController.me error:", err);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
}

/* =========================================================
 *  Role test endpoints (TEMPORARY — development only)
 * ========================================================= */

async function testAny(req, res) {
    return res.status(200).json({
        success: true,
        message: `Authenticated as ${req.user.role} (id=${req.user.userId})`,
    });
}

async function testStudent(req, res) {
    return res.status(200).json({
        success: true,
        message: "Student-only endpoint access granted",
    });
}

async function testFaculty(req, res) {
    return res.status(200).json({
        success: true,
        message: "Faculty-only endpoint access granted",
    });
}

async function testAdmin(req, res) {
    return res.status(200).json({
        success: true,
        message: "Admin-only endpoint access granted",
    });
}

/**
 * PUT /api/auth/profile
 * Update the authenticated user's profile.
 */
async function updateProfile(req, res) {
    try {
        const userId = req.user.userId;
        const role = req.user.role;
        const { first_name, last_name, phone, ...profileUpdates } = req.body;
        
        const userUpdates = {};
        if (first_name !== undefined) userUpdates.first_name = first_name;
        if (last_name !== undefined) userUpdates.last_name = last_name;
        if (phone !== undefined) userUpdates.phone = phone;

        const pUpdates = Object.keys(profileUpdates).length > 0 ? profileUpdates : null;

        await updateUserWithProfile(userId, role, userUpdates, pUpdates);
        
        const updatedUser = await findUserById(userId);
        
        return res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            data: toSafeUser(updatedUser)
        });
    } catch (err) {
        console.error("authController.updateProfile error:", err);
        return res.status(500).json({
            success: false,
            message: "Internal server error"
        });
    }
}

/**
 * PUT /api/auth/password
 * Update the authenticated user's password.
 */
async function updatePassword(req, res) {
    try {
        const userId = req.user.userId;
        const { current_password, new_password } = req.body;
        
        if (!current_password || !new_password) {
            return res.status(400).json({ success: false, message: "Current and new password are required" });
        }
        
        const oldHash = await findUserPasswordHashById(userId);
        if (!oldHash) return res.status(404).json({ success: false, message: "User not found" });
        
        const isValid = await comparePassword(current_password, oldHash);
        if (!isValid) return res.status(401).json({ success: false, message: "Invalid current password" });
        
        const newHash = await hashPassword(new_password);
        await updateUserPassword(userId, newHash);
        
        return res.status(200).json({ success: true, message: "Password updated successfully" });
    } catch (err) {
        console.error("authController.updatePassword error:", err);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
}

module.exports = {
    register,
    login,
    me,
    testAny,
    testStudent,
    testFaculty,
    testAdmin,
    updateProfile,
    updatePassword,
};
