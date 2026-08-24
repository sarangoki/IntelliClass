/**
 * IntelliClass — backend/middleware/roleMiddleware.js
 * Restricts access to specific roles.
 *
 * Usage:
 *   router.get("/foo", authMiddleware, roleMiddleware("admin"), handler);
 *   router.get("/bar", authMiddleware, roleMiddleware("faculty", "admin"), handler);
 *
 * Must run AFTER authMiddleware so req.user is populated.
 * Returns 401 if unauthenticated, 403 if authenticated but wrong role.
 */

function roleMiddleware(...allowedRoles) {
    return function (req, res, next) {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
            });
        }

        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Access denied",
            });
        }

        next();
    };
}

module.exports = roleMiddleware;
