# IntelliClass — Architecture

## Overview

IntelliClass is a Smart Classroom Management System built with a classic 3-tier architecture:

```
Frontend (HTML/CSS/Vanilla JS)
        ↓  HTTP / REST API (JSON)
Backend (Node.js / Express.js)
        ↓  mysql2 parameterized queries
Database (MySQL / MariaDB)
```

## Request Flow

```
1. Browser sends HTTP request with Authorization: Bearer <JWT>
   ↓
2. Express receives request
   ↓
3. CORS middleware checks origin
   ↓
4. Security headers middleware (X-Frame-Options, X-Content-Type-Options, etc.)
   ↓
5. Body parser (JSON)
   ↓
6. Route matching (e.g., /api/student/dashboard)
   ↓
7. authMiddleware — verifies JWT, sets req.user = { userId, role }
   ↓
8. roleMiddleware("student") — checks req.user.role
   ↓
9. Controller (e.g., studentController.getDashboard)
   ↓
10. Model (e.g., studentModel.getDashboardSummary)
    ↓
11. mysql2 pool.execute() — parameterized SQL query
    ↓
12. MySQL/MariaDB returns rows
    ↓
13. Controller formats response: { success: true, data: {...} }
    ↓
14. Express sends JSON response to browser
    ↓
15. Frontend apiFetch() parses JSON and updates UI
```

## Role-Based Access Control (RBAC)

```
                    ┌─────────────────────────────────────┐
                    │         Express Server              │
                    │                                     │
                    │  /api/auth/*      (public + auth)   │
                    │  /api/student/*   (student only)    │
                    │  /api/faculty/*   (faculty only)     │
                    │  /api/admin/*     (admin only)       │
                    │  /api/messages/*  (any auth role)    │
                    │  /api/notifications/* (any auth)     │
                    └─────────────────────────────────────┘
                              ↓
                    ┌─────────────────────┐
                    │   MySQL Database    │
                    │                     │
                    │  users (1 table)     │
                    │  ├── students       │
                    │  ├── faculty        │
                    │  ├── courses        │
                    │  ├── enrollments    │
                    │  ├── attendance     │
                    │  ├── assignments    │
                    │  ├── submissions    │
                    │  ├── marks          │
                    │  ├── classrooms     │
                    │  ├── timetable      │
                    │  ├── announcements  │
                    │  └── messages       │
                    └─────────────────────┘
```

## Three Roles

### Student
- Views enrolled courses, attendance, assignments, marks, timetable, announcements
- Submits assignment text
- Messages faculty only
- Cannot access faculty or admin APIs (HTTP 403)

### Faculty
- Views courses they teach
- Marks attendance (single + bulk)
- Creates/updates assignments
- Grades submissions (marks ≤ max_marks, validated server-side)
- Manages marks
- Posts course announcements
- Messages students and other faculty
- Course ownership verified via `faculty.user_id = req.user.userId`

### Admin
- Manages all users (activate/deactivate, role changes)
- Creates courses and assigns faculty
- Manages classrooms and timetable (with conflict detection)
- Posts global/course-specific announcements
- Cannot deactivate self or remove last active admin
- Destructive operations protected (cannot delete course with academic records)

## Database Relationships

```
users (id, username, email, password_hash, role, ...)
  │
  ├── 1:1 → students (user_id FK)
  │         ├── 1:N → enrollments (student_id)
  │         │         └── N:1 → courses (course_id)
  │         ├── 1:N → attendance (student_id, course_id)
  │         ├── 1:N → submissions (student_id)
  │         │         └── N:1 → assignments (assignment_id)
  │         │                   └── N:1 → courses (course_id)
  │         └── 1:N → marks (student_id, course_id)
  │
  ├── 1:1 → faculty (user_id FK)
  │         └── 1:N → courses (faculty_id)
  │                   ├── 1:N → assignments (course_id)
  │                   ├── 1:N → enrollments (course_id)
  │                   ├── 1:N → timetable (course_id)
  │                   │         └── N:1 → classrooms (classroom_id)
  │                   └── 1:N → announcements (course_id, nullable)
  │
  └── 1:N → messages (sender_id, receiver_id)
  └── 1:N → announcements (created_by)
```

## Authentication Flow

```
1. POST /api/auth/login { email, password }
   ↓
2. Find user by email
   ↓
3. bcrypt.compare(password, user.password_hash)
   ↓
4. If match → generate JWT: { userId, role } signed with JWT_SECRET
   ↓
5. Return { success, data: { token, user } }
   ↓
6. Frontend stores token in localStorage
   ↓
7. Every subsequent request: Authorization: Bearer <token>
   ↓
8. authMiddleware: jwt.verify(token, JWT_SECRET) → req.user = { userId, role }
```

## Frontend Architecture

```
frontend/
├── index.html          ← Landing page
├── login.html          ← Login page
├── css/
│   ├── design-system.css  ← Central design tokens (#F1C27D, spacing, etc.)
│   ├── style.css          ← Landing page styles
│   ├── login.css          ← Login page styles
│   ├── dashboard.css      ← Shared dashboard layout
│   ├── student.css        ← Student dashboard
│   ├── faculty.css        ← Faculty dashboard
│   ├── admin.css          ← Admin dashboard
│   └── messages.css       ← Shared messaging component
├── js/
│   ├── config.js          ← API base URL (dev/prod configurable)
│   ├── api.js             ← apiFetch() helper + auth storage
│   ├── main.js            ← Landing page logic
│   ├── login.js           ← Login page logic
│   ├── student.js         ← Student dashboard
│   ├── faculty.js         ← Faculty dashboard
│   ├── admin.js           ← Admin dashboard
│   └── messages.js        ← Shared messaging component
├── student/dashboard.html
├── faculty/dashboard.html
└── admin/dashboard.html
```

## Backend Architecture

```
backend/
├── server.js              ← Entry point (Express app, CORS, static serving)
├── config/
│   └── db.js              ← MySQL connection pool (mysql2/promise)
├── middleware/
│   ├── authMiddleware.js  ← JWT verification → req.user
│   └── roleMiddleware.js  ← Role-based access (student/faculty/admin)
├── routes/
│   ├── authRoutes.js      ← /api/auth/*
│   ├── studentRoutes.js   ← /api/student/*
│   ├── facultyRoutes.js    ← /api/faculty/*
│   ├── adminRoutes.js     ← /api/admin/*
│   ├── messageRoutes.js   ← /api/messages/*
│   └── notificationRoutes.js ← /api/notifications/*
├── controllers/
│   ├── authController.js
│   ├── studentController.js
│   ├── facultyController.js
│   ├── adminController.js
│   ├── messageController.js
│   └── notificationController.js
├── models/
│   ├── userModel.js
│   ├── studentModel.js
│   ├── facultyModel.js
│   ├── adminModel.js
│   └── messageModel.js
└── utils/
    ├── jwt.js             ← generateToken(), verifyToken()
    └── password.js        ← hashPassword(), comparePassword() (bcrypt)
```

## Design Patterns

- **MVC-like:** Routes → Controllers → Models → Database
- **Parameterized queries:** All SQL uses `pool.execute(sql, [params])` with `?` placeholders
- **JWT stateless auth:** No sessions, no Redis — each request is self-contained
- **Role middleware:** Composable — `authMiddleware` + `roleMiddleware("admin")` on every route
- **IDOR protection:** Every `:id` param is verified against the authenticated user's ownership chain
- **Backward-compatible design system:** Phase 8 CSS variables are aliased for older dashboard CSS files
