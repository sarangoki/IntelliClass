# IntelliClass — Interview Guide

Technical Q&A based on the actual implementation. Use these answers during project presentations or job interviews.

---

## Q: What is IntelliClass?

IntelliClass is a Smart Classroom Management System — a full-stack web application that handles the complete academic workflow for students, faculty, and administrators. It covers course management, attendance tracking, assignments, grading, marks, timetables, announcements, and direct messaging — all in one platform.

## Q: What problem does it solve?

Educational institutions typically use multiple disconnected tools (spreadsheets for attendance, email for announcements, paper for assignments). IntelliClass consolidates the entire classroom workflow into a single, role-based system where:

- Students see their courses, submit assignments, check grades, and message faculty
- Faculty manage attendance, create assignments, grade submissions, and post announcements
- Admins manage users, courses, classrooms, and the timetable

The key value is **integration** — when a faculty member grades an assignment, the student sees the grade immediately. When admin creates a timetable, both faculty and students see it. No manual sync.

## Q: What is the architecture?

Classic 3-tier:

```
Frontend (HTML/CSS/Vanilla JS)
    ↓  REST API (JSON over HTTP)
Backend (Node.js/Express.js)
    ↓  mysql2 parameterized queries
Database (MySQL/MariaDB — 13 tables)
```

The Express server serves both the REST API (`/api/*`) and the static frontend files (`/*`). This means a single deployment serves the entire application.

## Q: Why did you choose Vanilla JavaScript (not React/Vue/Angular)?

1. **No build step** — the frontend runs directly in the browser. No Webpack, no Babel, no compilation. This simplifies deployment and debugging.
2. **Small footprint** — no framework runtime to download. The entire JS bundle is under 100KB.
3. **Learning clarity** — the code demonstrates fundamental DOM manipulation, event handling, and fetch API usage without framework abstractions.
4. **Sufficient for the scope** — the application is a dashboard with forms and tables, not a highly interactive SPA with complex state management. Vanilla JS handles this well.

## Q: Why Node.js/Express?

1. **Single language** — JavaScript on both frontend and backend reduces context switching.
2. **Non-blocking I/O** — Express handles many concurrent connections efficiently, ideal for a REST API.
3. **Rich ecosystem** — `mysql2` for parameterized queries, `bcryptjs` for password hashing, `jsonwebtoken` for JWT — all battle-tested npm packages.
4. **Simple mental model** — Express middleware chain (`authMiddleware → roleMiddleware → controller`) is easy to understand and debug.

## Q: Why MySQL/MariaDB?

1. **Relational data** — classroom management is inherently relational (students ↔ courses ↔ faculty ↔ assignments). A relational database with foreign keys enforces data integrity at the database level.
2. **ACID transactions** — role transitions (student → faculty) require atomic multi-table updates. MySQL's InnoDB engine provides this.
3. **Constraints** — CHECK constraints (marks ≤ max_marks), UNIQUE constraints (one enrollment per student+course), and triggers (no self-messaging) are all enforced at the DB level.
4. **Wide adoption** — MySQL/MariaDB is the most common open-source database in educational and small-business environments.

## Q: How does JWT authentication work?

1. **Login:** User submits email + password. The backend finds the user, runs `bcrypt.compare(password, hash)`, and if it matches, generates a JWT containing `{ userId, role }` signed with `JWT_SECRET`.

2. **Storage:** The frontend stores the JWT in `localStorage` under the key `intelliclass_token`.

3. **Subsequent requests:** The frontend's `apiFetch()` helper automatically attaches `Authorization: Bearer <token>` to every request.

4. **Verification:** The `authMiddleware` runs `jwt.verify(token, JWT_SECRET)` on every protected route. If valid, it sets `req.user = { userId, role }`. If invalid/expired, it returns HTTP `401`.

5. **Logout:** The frontend simply removes the token from `localStorage` and redirects to the login page. JWT is stateless — no server-side session to invalidate.

## Q: How is role-based access implemented?

Two composable middleware functions:

```javascript
// authMiddleware: verifies JWT, sets req.user
router.get("/dashboard", authMiddleware, roleMiddleware("student"), controller);

// roleMiddleware: checks req.user.role
function roleMiddleware(...allowedRoles) {
    return (req, res, next) => {
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({ success: false, message: "Access denied" });
        }
        next();
    };
}
```

- `/api/student/*` → `authMiddleware` + `roleMiddleware("student")`
- `/api/faculty/*` → `authMiddleware` + `roleMiddleware("faculty")`
- `/api/admin/*` → `authMiddleware` + `roleMiddleware("admin")`
- `/api/messages/*` → `authMiddleware` only (all roles can message)

A student token accessing `/api/faculty/dashboard` receives HTTP `403`.

## Q: How do you prevent SQL injection?

Every single database query uses `mysql2`'s `pool.execute()` with `?` placeholders:

```javascript
// GOOD — parameterized
const [rows] = await pool.execute(
    "SELECT * FROM users WHERE email = ? AND is_active = ?",
    [email, 1]
);
```

The `mysql2` driver handles escaping internally. User input is NEVER interpolated into the SQL string.

**Tested with payloads:**
- `' OR '1'='1--` in search parameters
- `'; DROP TABLE users; --` in message content
- URL-encoded SQL in path parameters

All tests passed — DB remained intact, no data leaked.

## Q: How do you prevent IDOR?

IDOR (Insecure Direct Object Reference) is prevented by **always** verifying that the authenticated user owns the resource they're requesting.

**Student example:**
- `GET /api/student/courses/999` — the controller first verifies that course 999 is in the student's enrolled set. If not, it returns `404` (not `403`, to avoid leaking whether the course exists for another student).

**Faculty example:**
- `PUT /api/faculty/assignments/5` — the model traverses: assignment 5 → course → faculty → `faculty.user_id = req.user.userId`. If the faculty doesn't own the assignment's course, it returns `404`.

**Messaging example:**
- `GET /api/messages/42` — the query includes `WHERE (sender_id = ? OR receiver_id = ?)` with the JWT user's ID. If the user isn't the sender or receiver, the row doesn't match → `404`.

## Q: How does Faculty ownership work?

The ownership chain is:

```
req.user.userId (JWT)
  → faculty.user_id (1:1 join)
    → faculty.id
      → courses.faculty_id (1:N)
        → assignments.course_id (1:N)
          → submissions.assignment_id (1:N)
```

Every faculty query JOINs through this chain. A faculty member can only see/modify courses where `courses.faculty_id` matches their `faculty.id`, which is resolved from `faculty.user_id = req.user.userId`.

## Q: How does Student data isolation work?

Every student query includes a subquery or JOIN that resolves the student's ID from the JWT:

```sql
WHERE e.student_id = (SELECT id FROM students WHERE user_id = ? LIMIT 1)
```

This ensures Sara can only see her own courses, attendance, marks, and submissions — never Omar's, even if she guesses Omar's student ID.

## Q: How does Admin manage the system?

The admin has access to all resources but with safety guards:

1. **Self-deactivation protection:** `PUT /api/admin/users/:userId/status` with `is_active: false` — if `userId === req.user.userId`, returns `403`.
2. **Last-admin protection:** Before changing an admin's role or deactivating them, the server counts other active admins. If zero others exist, the operation is rejected.
3. **Destructive operation protection:** Deleting a course with enrollments/attendance/marks returns `409`. Deleting a classroom with timetable entries returns `409`.
4. **Role transition safety:** `student → faculty` is rejected if the student has any marks, attendance, submissions, or enrollments (all reference `students.id` via FK). `faculty → student` is rejected if the faculty teaches any courses.

## Q: How does assignment submission work?

1. Faculty creates an assignment (`POST /api/faculty/courses/:courseId/assignments`) — sets `created_by` from JWT.
2. Student sees it in their assignment list (filtered by enrolled courses).
3. Student submits text (`POST /api/student/assignments/:assignmentId/submit`) — server checks enrollment, compares current time to `due_date`, sets status to `submitted` or `late`.
4. Faculty sees the submission in their submissions list.
5. Faculty grades it (`PUT /api/faculty/submissions/:submissionId/grade`) — server validates `marks ≤ max_marks` (read from DB, not body), sets status to `graded`.
6. Student sees the grade on their assignment detail page.

## Q: How does attendance work?

Faculty can mark attendance two ways:
1. **Single record:** `POST /api/faculty/courses/:courseId/attendance` with `{ student_id, attendance_date, status }`
2. **Bulk:** Same endpoint with `{ attendance_date, records: [{ student_id, status }] }` — runs in a transaction, inserts or updates per student.

The `UNIQUE(student_id, course_id, attendance_date)` constraint prevents duplicates. Students see a per-course summary with present/absent/late counts and percentage.

## Q: How does messaging work?

- **Sender:** Always from `req.user.userId` (JWT). Body `sender_id` is ignored.
- **Recipient validation:** Must exist, be active, and match the sender's role-pair rules (student→faculty, faculty→student/faculty, admin→any).
- **Self-message prevention:** Both the controller and a DB trigger reject `sender_id = receiver_id`.
- **Read state:** Only the receiver can mark a message as read (`PUT /api/messages/:id/read`). The sender cannot change the read state.
- **Delete:** Returns "not available" — the schema has a single shared row (no per-user deletion flag), so physically deleting would remove it from both users' views.

## Q: What would you improve in production?

1. **httpOnly cookies** instead of localStorage for JWT storage (XSS-resistant)
2. **Refresh tokens** for long-lived sessions without exposing the main JWT
3. **Real-time messaging** via WebSockets (currently uses 60s polling)
4. **Email notifications** for new messages, announcements, grades
5. **File upload support** for assignment submissions (currently text-only)
6. **Rate limiting** on login endpoint to prevent brute force
7. **Automated CI/CD** pipeline with test + security scanning
8. **Audit logging** for admin operations (who created/deleted what and when)
9. **Database connection pooling tuning** based on production load
10. **CDN** for static assets (CSS/JS) to reduce latency
