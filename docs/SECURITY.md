# IntelliClass — Security Documentation

## Overview

IntelliClass implements multiple layers of security to protect user data, prevent unauthorized access, and defend against common web vulnerabilities.

## 1. Password Security

- **Algorithm:** bcrypt (via `bcryptjs`)
- **Cost factor:** 10 rounds
- **Storage:** Passwords are NEVER stored in plaintext. Only the bcrypt hash is stored in `users.password_hash`.
- **API responses:** `password_hash` is NEVER included in any API response. The `toSafeUser()` helper strips it from all user objects.
- **Login:** Uses `bcrypt.compare(plaintext, hash)` — constant-time comparison.
- **Registration:** `hashPassword()` is called before any INSERT into the `users` table.

## 2. JWT Authentication

- **Secret:** `JWT_SECRET` comes from the `.env` environment variable. It is NEVER hardcoded in source code.
- **Payload:** Minimal — `{ userId, role }` only. No passwords, emails, or sensitive data in the token.
- **Expiry:** Configurable via `JWT_EXPIRES_IN` (default: `1d`).
- **Verification:** Every protected route runs `authMiddleware` which calls `jwt.verify(token, secret)`. Invalid/expired tokens return HTTP `401`.
- **Storage:** Frontend stores the JWT in `localStorage` under the key `intelliclass_token`. (Note: For production, `httpOnly` cookies with CSRF tokens would be more secure — see Future Improvements.)

## 3. Role-Based Access Control (RBAC)

```
authMiddleware → roleMiddleware("student"|"faculty"|"admin") → controller
```

- Every module route (`/api/student/*`, `/api/faculty/*`, `/api/admin/*`) is mounted behind both `authMiddleware` and `roleMiddleware`.
- A student token receives HTTP `403` when accessing faculty or admin endpoints.
- Messaging and notification endpoints (`/api/messages/*`, `/api/notifications/*`) are accessible to all authenticated roles.

## 4. IDOR (Insecure Direct Object Reference) Prevention

### Student Module
- `:courseId` and `:assignmentId` are validated against the authenticated student's enrollments.
- Unknown IDs return `404` (not `403`) to avoid leaking the existence of resources owned by other students.

### Faculty Module
- Course ownership is verified via `courses.faculty_id → faculty.id → faculty.user_id = req.user.userId`.
- A faculty member cannot access, modify, or grade resources belonging to another faculty's course.
- All nested resources (assignments, submissions, marks, attendance) traverse the ownership chain.

### Admin Module
- Admin can access all resources.
- Self-deactivation protection: an admin cannot deactivate their own account (HTTP `403`).
- Last-admin protection: an admin cannot change their own role or deactivate themselves if they are the last active admin.

### Messaging
- Inbox/sent are scoped to `sender_id = req.user.userId` OR `receiver_id = req.user.userId`.
- Message detail, mark-read, and delete all verify the JWT user is sender or receiver.
- `sender_id` in the request body is IGNORED — the JWT identity is the only source of truth.

## 5. SQL Injection Prevention

- **Every** database query uses `mysql2`'s `pool.execute(sql, [params])` with `?` placeholders.
- **No** string interpolation of user input into SQL.
- **Tested** with payloads: `' OR '1'='1--`, `'; DROP TABLE users; --`, URL-encoded path injection.
- All tests passed — DB remained intact, no data leaked.

### Example (good):
```javascript
const [rows] = await pool.execute(
    "SELECT * FROM users WHERE email = ?",
    [email]
);
```

### Example (bad — NEVER used):
```javascript
// NEVER DO THIS:
const sql = `SELECT * FROM users WHERE email = '${email}'`;
```

## 6. Input Validation

### Backend (authoritative — never rely on frontend alone)
- Email format validation (regex)
- Password minimum length (8 characters)
- Role enum validation (`student`, `faculty`, `admin` only)
- Assessment type validation (`internal`, `assignment`, `model_exam`, `final`, `other`)
- Attendance status validation (`present`, `absent`, `late`)
- Marks range validation (`marks_obtained ≤ max_marks`, no negatives)
- Positive integer validation for all `:id` path parameters
- Date/time format validation for timetable entries

### Frontend (UX improvement only)
- Form fields with `required` attribute
- Client-side validation messages
- Disabled submit buttons during API calls

## 7. CORS Configuration

- **Development:** `FRONTEND_ORIGIN` can be `*` or `http://localhost:5500`
- **Production:** `FRONTEND_URL` must be set to the actual frontend domain. Wildcard `*` triggers a warning in production mode.
- Allowed methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`
- Allowed headers: `Content-Type`, `Authorization`

## 8. HTTP Security Headers

Set via lightweight middleware (no external dependency):
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Powered-By` header removed

## 9. Error Handling

### Production mode (`NODE_ENV=production`)
- Stack traces are NEVER exposed to the client.
- SQL errors are NEVER exposed to the client.
- All unexpected errors return: `{ "success": false, "message": "Internal server error" }`
- Database health check returns a generic message (not the raw error).

### Development mode
- Error messages include more detail for debugging.
- Sensitive values (passwords, JWTs, DB credentials) are NEVER logged.

## 10. Destructive Operation Protection

### Course deletion
- Rejected (HTTP `409`) if the course has any: enrollments, attendance, assignments, marks, timetable entries, or announcements.

### Classroom deletion
- Rejected (HTTP `409`) if referenced by any timetable entry.

### Enrollment removal
- Rejected (HTTP `409`) if the student has attendance, marks, or submissions for that course.

### Role transitions
- `student → faculty`: rejected if the student has marks, attendance, submissions, or enrollments.
- `faculty → student`: rejected if the faculty teaches any courses.
- All transitions run in a database transaction.

## 11. Timetable Conflict Detection

Before creating/updating a timetable entry, the server checks for time overlaps:
```
existing.start_time < new.end_time AND existing.end_time > new.start_time
```
Both classroom conflicts and course conflicts are detected (HTTP `409`).

## 12. Sensitive Data Handling

| Data | Stored | Logged | Returned in API |
|------|--------|--------|-----------------|
| Password (plaintext) | ❌ Never | ❌ Never | ❌ Never |
| password_hash | ✅ bcrypt | ❌ Never | ❌ Never |
| JWT_SECRET | ✅ .env | ❌ Never | ❌ Never |
| DB credentials | ✅ .env | ❌ Never | ❌ Never |
| JWT token | ❌ Not stored server-side | ❌ Never | ✅ On login only |
| User email | ✅ DB | ❌ Never | ✅ To authenticated user |
| User phone | ✅ DB | ❌ Never | ✅ To authenticated user / admin |

## 13. Production Recommendations (Future)

- Switch from `localStorage` to `httpOnly` + `Secure` + `SameSite=Strict` cookies for JWT storage
- Implement CSRF tokens
- Add rate limiting on login endpoint
- Add request size limiting (already set to 1MB)
- Use HTTPS everywhere (configure at the reverse proxy/load balancer level)
- Set up automated security scanning (e.g., npm audit, OWASP ZAP)
