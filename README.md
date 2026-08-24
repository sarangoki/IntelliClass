# IntelliClass

**Smart Classroom Management System** — One platform for students, faculty, and administrators.

IntelliClass is a full-stack web application that streamlines classroom activities including attendance, assignments, marks, timetables, announcements, and direct messaging. Built with HTML/CSS/Vanilla JavaScript, Node.js/Express, and MySQL/MariaDB.

---

## Features

### Student
- Dashboard with course, attendance, and assignment summaries
- View enrolled courses with faculty info
- Track attendance with per-course percentages
- Submit text assignments
- View marks and grades
- Weekly timetable
- Course-specific and global announcements
- Message faculty

### Faculty
- Dashboard with teaching summary
- Manage courses and view enrolled students
- Mark attendance (single + bulk, transactional)
- Create and update assignments
- Grade submissions with marks and feedback
- Enter and update marks
- Post course announcements
- Message students and peers

### Admin
- System-wide dashboard with statistics
- User management (activate/deactivate, role changes)
- Course CRUD with faculty assignment
- Enrollment management
- Classroom management
- Timetable management with conflict detection
- Global, role-targeted, and course-specific announcements
- Self-deactivation and last-admin protection

### Communication
- Student ↔ Faculty direct messaging
- Inbox, sent, and message detail views
- Read/unread state tracking
- Unread message badge (polled every 60s)
- Role-aware notification summaries derived from existing data

---

## Technology Stack

| Layer        | Technology                          |
|--------------|-------------------------------------|
| Frontend     | HTML5, CSS3, Vanilla JavaScript     |
| Backend      | Node.js, Express.js                 |
| Database     | MySQL / MariaDB (InnoDB)            |
| Auth         | JWT (jsonwebtoken) + bcrypt (bcryptjs) |
| Driver       | mysql2 (parameterized queries)     |
| Design       | Custom CSS design system (`#F1C27D`) |

---

## Architecture

```
Browser
   ↓
Express server (port 5000)
  ├── /api/*    → REST API (JSON)
  │   ├── /api/auth/*
  │   ├── /api/student/*
  │   ├── /api/faculty/*
  │   ├── /api/admin/*
  │   ├── /api/messages/*
  │   └── /api/notifications/*
  └── /*        → static frontend/ (HTML, CSS, JS)
   ↓
MySQL/MariaDB (intelliclass database — 13 tables)
```

---

## Project Structure

```
IntelliClass/
│
├── frontend/
│   ├── index.html              # Landing page
│   ├── login.html              # Login page
│   ├── student/dashboard.html  # Student dashboard
│   ├── faculty/dashboard.html  # Faculty dashboard
│   ├── admin/dashboard.html    # Admin dashboard
│   ├── css/
│   │   ├── design-system.css   # Centralized design tokens (#F1C27D)
│   │   ├── style.css           # Landing page
│   │   ├── login.css           # Login page
│   │   ├── dashboard.css       # Shared dashboard layout
│   │   ├── student.css         # Student dashboard
│   │   ├── faculty.css         # Faculty dashboard
│   │   ├── admin.css           # Admin dashboard
│   │   └── messages.css        # Shared messaging component
│   └── js/
│       ├── config.js           # API base URL (dev/prod configurable)
│       ├── api.js              # apiFetch() + auth helpers
│       ├── main.js             # Landing page
│       ├── login.js            # Login page
│       ├── student.js          # Student dashboard
│       ├── faculty.js          # Faculty dashboard
│       ├── admin.js            # Admin dashboard
│       └── messages.js         # Shared messaging component
│
├── backend/
│   ├── server.js               # Express entry point
│   ├── config/
│   │   └── db.js               # MySQL connection pool
│   ├── middleware/
│   │   ├── authMiddleware.js   # JWT verification → req.user
│   │   └── roleMiddleware.js   # Role-based access control
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── studentRoutes.js
│   │   ├── facultyRoutes.js
│   │   ├── adminRoutes.js
│   │   ├── messageRoutes.js
│   │   └── notificationRoutes.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── studentController.js
│   │   ├── facultyController.js
│   │   ├── adminController.js
│   │   ├── messageController.js
│   │   └── notificationController.js
│   ├── models/
│   │   ├── userModel.js
│   │   ├── studentModel.js
│   │   ├── facultyModel.js
│   │   ├── adminModel.js
│   │   └── messageModel.js
│   └── utils/
│       ├── jwt.js              # generateToken(), verifyToken()
│       └── password.js         # hashPassword(), comparePassword()
│
├── database/
│   ├── schema.sql              # 13 tables + constraints + triggers
│   └── seed.sql                # Demo data
│
├── docs/
│   ├── DEPLOYMENT.md
│   ├── ARCHITECTURE.md
│   ├── SECURITY.md
│   ├── DEMO_GUIDE.md
│   └── INTERVIEW_GUIDE.md
│
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

---

## Requirements

- **Node.js** v18+ — [https://nodejs.org](https://nodejs.org)
- **MySQL** v8+ or **MariaDB** v10.4+ — [https://www.mysql.com](https://www.mysql.com)
- **Git** — [https://git-scm.com](https://git-scm.com)

---

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/your-username/IntelliClass.git
cd IntelliClass
```

### 2. Install npm dependencies

```bash
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and set your values:

```env
PORT=5000
NODE_ENV=development

FRONTEND_ORIGIN=http://localhost:5500
FRONTEND_URL=http://localhost:5500

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_database_password
DB_NAME=intelliclass

JWT_SECRET=replace_with_a_long_random_secret
JWT_EXPIRES_IN=1d
```

> **Never commit the `.env` file.** It is already in `.gitignore`.

### 4. Set up the database

**Create the database and tables:**

```bash
# Linux/macOS
mysql -u root -p < database/schema.sql

# Windows
mysql -u root -p < database\schema.sql
```

**Load demo data (optional):**

```bash
# Linux/macOS
mysql -u root -p intelliclass < database/seed.sql

# Windows
mysql -u root -p intelliclass < database\seed.sql
```

### 5. Start the application

**Development mode (with auto-restart):**

```bash
npm run dev
```

**Production mode:**

```bash
NODE_ENV=production npm start
```

### 6. Open the application

Navigate to: **http://localhost:5000/**

---

## Environment Variables

| Variable          | Description                                      | Required |
|-------------------|--------------------------------------------------|----------|
| `PORT`            | Express server port (default: 5000)             | No       |
| `NODE_ENV`        | `development` or `production`                    | No       |
| `FRONTEND_ORIGIN` | CORS origin for development                      | No       |
| `FRONTEND_URL`    | CORS origin for production (required in prod)    | Yes*     |
| `DB_HOST`         | MySQL host                                       | Yes      |
| `DB_PORT`         | MySQL port (default: 3306)                      | No       |
| `DB_USER`         | MySQL username                                   | Yes      |
| `DB_PASSWORD`     | MySQL password                                   | Yes      |
| `DB_NAME`         | Database name (default: intelliclass)            | Yes      |
| `JWT_SECRET`      | Secret for signing JWTs (≥ 32 chars recommended)  | Yes      |
| `JWT_EXPIRES_IN`  | JWT lifetime (default: 1d)                       | No       |

\* `FRONTEND_URL` is required in production mode.

---

## Database Setup

### Create from scratch

```bash
mysql -u root -p < database/schema.sql
```

This creates the `intelliclass` database with 13 tables, foreign keys, UNIQUE constraints, CHECK constraints, and triggers.

### Load demo data

```bash
mysql -u root -p intelliclass < database/seed.sql
```

Demo data includes: 1 admin, 2 faculty, 6 students, 3 courses, 2 classrooms, enrollments, attendance, assignments, submissions, marks, timetable, announcements, and messages.

### Verify

```sql
USE intelliclass;
SHOW TABLES;
SELECT COUNT(*) FROM users;
```

---

## Demo Accounts

All demo accounts use the password: **`Password123!`**

| Role    | Email                              |
|---------|------------------------------------|
| Admin   | `admin@intelliclass.edu`          |
| Faculty | `alice.faculty@intelliclass.edu`   |
| Faculty | `bob.faculty@intelliclass.edu`     |
| Student | `sara.student@intelliclass.edu`    |
| Student | `omar.student@intelliclass.edu`   |

> **DEMO ONLY** — Do not use these credentials in production.

---

## API Documentation

### Health

| Method | Endpoint           | Auth | Description              |
|--------|--------------------|------|--------------------------|
| GET    | `/api/health`      | No   | API status               |
| GET    | `/api/health/db`   | No   | Database connectivity    |

### Authentication (`/api/auth`)

| Method | Endpoint             | Auth | Description              |
|--------|----------------------|------|--------------------------|
| POST   | `/api/auth/register` | No   | Register student/faculty |
| POST   | `/api/auth/login`    | No   | Login → JWT + user       |
| GET    | `/api/auth/me`       | Yes  | Current user profile     |
| GET    | `/api/auth/test`     | Yes  | Any authenticated role   |
| GET    | `/api/auth/test/student`  | Yes | Student only            |
| GET    | `/api/auth/test/faculty`  | Yes | Faculty only            |
| GET    | `/api/auth/test/admin`    | Yes | Admin only              |

### Student (`/api/student`) — Student role only

| Method | Endpoint                                    | Description              |
|--------|---------------------------------------------|--------------------------|
| GET    | `/api/student/profile`                      | Student profile          |
| GET    | `/api/student/dashboard`                    | Dashboard summary        |
| GET    | `/api/student/courses`                       | Enrolled courses         |
| GET    | `/api/student/courses/:courseId`            | Course detail            |
| GET    | `/api/student/attendance`                   | Attendance summary       |
| GET    | `/api/student/attendance/:courseId`         | Attendance history       |
| GET    | `/api/student/assignments`                  | Assignments              |
| GET    | `/api/student/assignments/:assignmentId`    | Assignment detail        |
| POST   | `/api/student/assignments/:assignmentId/submit` | Submit assignment   |
| GET    | `/api/student/marks`                        | Marks                    |
| GET    | `/api/student/marks/:courseId`              | Marks by course          |
| GET    | `/api/student/timetable`                    | Weekly timetable        |
| GET    | `/api/student/announcements`                | Relevant announcements   |

### Faculty (`/api/faculty`) — Faculty role only

| Method | Endpoint                                            | Description              |
|--------|-----------------------------------------------------|--------------------------|
| GET    | `/api/faculty/profile`                              | Faculty profile          |
| GET    | `/api/faculty/dashboard`                            | Dashboard summary        |
| GET    | `/api/faculty/courses`                              | Taught courses           |
| GET    | `/api/faculty/courses/:courseId`                    | Course detail            |
| GET    | `/api/faculty/courses/:courseId/students`           | Enrolled students        |
| GET    | `/api/faculty/courses/:courseId/attendance`         | Attendance records       |
| POST   | `/api/faculty/courses/:courseId/attendance`         | Mark attendance (bulk)   |
| PUT    | `/api/faculty/courses/:courseId/attendance/:id`     | Update attendance        |
| GET    | `/api/faculty/courses/:courseId/assignments`         | Course assignments       |
| POST   | `/api/faculty/courses/:courseId/assignments`        | Create assignment        |
| GET    | `/api/faculty/assignments/:assignmentId`           | Assignment detail        |
| PUT    | `/api/faculty/assignments/:assignmentId`           | Update assignment        |
| GET    | `/api/faculty/assignments/:assignmentId/submissions`| View submissions        |
| PUT    | `/api/faculty/submissions/:submissionId/grade`     | Grade submission         |
| GET    | `/api/faculty/courses/:courseId/marks`             | Course marks             |
| POST   | `/api/faculty/courses/:courseId/marks`             | Create mark              |
| PUT    | `/api/faculty/marks/:markId`                       | Update mark              |
| GET    | `/api/faculty/timetable`                           | Faculty timetable        |
| GET    | `/api/faculty/announcements`                       | Relevant announcements   |
| POST   | `/api/faculty/courses/:courseId/announcements`     | Create announcement      |

### Admin (`/api/admin`) — Admin role only

| Method | Endpoint                                            | Description              |
|--------|-----------------------------------------------------|--------------------------|
| GET    | `/api/admin/profile`                               | Admin profile            |
| GET    | `/api/admin/dashboard`                             | System statistics        |
| GET    | `/api/admin/users`                                 | List users (filtered)    |
| GET    | `/api/admin/users/:userId`                         | User detail              |
| PUT    | `/api/admin/users/:userId/status`                  | Activate/deactivate      |
| PUT    | `/api/admin/users/:userId/role`                    | Change role              |
| GET    | `/api/admin/students`                              | List students            |
| GET    | `/api/admin/students/:studentId`                   | Student detail           |
| GET    | `/api/admin/faculty`                               | List faculty             |
| GET    | `/api/admin/faculty/:facultyId`                    | Faculty detail           |
| GET    | `/api/admin/courses`                               | List courses             |
| POST   | `/api/admin/courses`                               | Create course            |
| GET    | `/api/admin/courses/:courseId`                     | Course detail            |
| PUT    | `/api/admin/courses/:courseId`                     | Update course            |
| DELETE | `/api/admin/courses/:courseId`                     | Delete (if safe)         |
| GET    | `/api/admin/courses/:courseId/students`            | Enrolled students        |
| POST   | `/api/admin/courses/:courseId/students/:studentId` | Enroll student           |
| DELETE | `/api/admin/courses/:courseId/students/:studentId` | Remove enrollment        |
| GET    | `/api/admin/classrooms`                            | List classrooms          |
| POST   | `/api/admin/classrooms`                            | Create classroom         |
| GET    | `/api/admin/classrooms/:classroomId`              | Classroom detail         |
| PUT    | `/api/admin/classrooms/:classroomId`              | Update classroom         |
| DELETE | `/api/admin/classrooms/:classroomId`              | Delete (if safe)         |
| GET    | `/api/admin/timetable`                             | List timetable           |
| POST   | `/api/admin/timetable`                             | Create entry             |
| PUT    | `/api/admin/timetable/:timetableId`               | Update entry             |
| DELETE | `/api/admin/timetable/:timetableId`               | Delete entry             |
| GET    | `/api/admin/announcements`                         | List announcements       |
| POST   | `/api/admin/announcements`                        | Create announcement      |
| PUT    | `/api/admin/announcements/:announcementId`         | Update announcement      |
| DELETE | `/api/admin/announcements/:announcementId`        | Delete announcement      |

### Messaging (`/api/messages`) — Any authenticated role

| Method | Endpoint                    | Description              |
|--------|-----------------------------|--------------------------|
| GET    | `/api/messages/recipients`  | Valid recipients         |
| GET    | `/api/messages/inbox`       | Received messages        |
| GET    | `/api/messages/sent`        | Sent messages            |
| GET    | `/api/messages/unread-count`| Unread count             |
| GET    | `/api/messages/:messageId`  | Message detail           |
| POST   | `/api/messages`             | Send message             |
| PUT    | `/api/messages/:messageId/read` | Mark as read         |
| DELETE | `/api/messages/:messageId`  | Not available (shared)   |

### Notifications (`/api/notifications`) — Any authenticated role

| Method | Endpoint                     | Description              |
|--------|------------------------------|--------------------------|
| GET    | `/api/notifications/summary`  | Role-aware summary       |

---

## Authentication

IntelliClass uses **JWT (JSON Web Tokens)** with **bcrypt** password hashing.

- **Login:** Email + password → `bcrypt.compare()` → if match, sign JWT `{ userId, role }` with `JWT_SECRET`
- **Protected routes:** `authMiddleware` verifies the Bearer token and sets `req.user`
- **Role middleware:** `roleMiddleware("student"|"faculty"|"admin")` enforces role-based access
- **Token payload:** Minimal — only `{ userId, role }`. No sensitive data in the token.
- **Storage:** Frontend stores JWT in `localStorage` (development). Production should use httpOnly cookies.

---

## Roles

| Role    | Access                                          |
|---------|-------------------------------------------------|
| Student | Student APIs only; message faculty              |
| Faculty | Faculty APIs only; message students + faculty   |
| Admin   | Admin APIs only; message any active user        |

Cross-role access returns HTTP `403 Forbidden`.

---

## Security

- **bcrypt** password hashing (cost factor 10) — plaintext never stored
- **JWT** from environment variable — never hardcoded
- **RBAC** — role middleware on every module route
- **Parameterized SQL** — all queries use `?` placeholders (SQL injection prevention)
- **IDOR protection** — every resource ownership-checked against JWT identity
- **Destructive-op protection** — courses/classrooms/enrollments with academic records cannot be deleted
- **Admin self-protection** — cannot deactivate self or remove last active admin
- **Input validation** — backend validates all inputs (email, role, status, marks ranges, dates)
- **CORS** — `FRONTEND_URL` required in production (no wildcard)
- **Security headers** — X-Content-Type-Options, X-Frame-Options, Referrer-Policy
- **Error handling** — stack traces never exposed in production

See [docs/SECURITY.md](docs/SECURITY.md) for full details.

---

## UI/UX

- **Primary brand color:** `#F1C27D` (warm tan)
- **Design system:** Centralized CSS variables (`frontend/css/design-system.css`)
- **Typography:** Inter / system-ui font stack
- **Responsive:** Works from 320px to 1440px+
- **Accessibility:** Visible focus states, keyboard navigation, aria-labels, semantic HTML5
- **Components:** Reusable buttons, cards, tables, forms, modals, toasts, badges, skeletons, empty/error states
- **Status badges:** Color + text (never color alone)

---

## Deployment

### Local Development

```bash
npm install
npm run dev
```

### Production

```bash
NODE_ENV=production npm start
```

The Express server serves both the API (`/api/*`) and the frontend (`/*`) from a single port. No separate frontend hosting required.

For detailed deployment instructions, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Deploying to Render / Railway

1. **Build Command:** `npm install`
2. **Start Command:** `npm start`
3. Set all environment variables from `.env.example`
4. Use a managed MySQL database (or connect to an external one)
5. Run `database/schema.sql` and `database/seed.sql` on the database

---

## Troubleshooting

| Problem                  | Solution                                                        |
|--------------------------|-----------------------------------------------------------------|
| MySQL connection refused | Verify `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` in `.env`|
| Port already in use      | Change `PORT` in `.env` or kill the process: `lsof -i :5000`  |
| Missing .env             | Copy: `cp .env.example .env` and fill in values                |
| CORS errors              | Set `FRONTEND_URL` to your frontend domain                     |
| Invalid JWT              | Ensure `JWT_SECRET` is set and consistent across restarts      |
| Database not initialized | Run: `mysql -u root -p < database/schema.sql`                 |
| 401 Unauthorized         | Token expired or missing — re-login                            |
| 403 Forbidden            | Wrong role for the endpoint — check user's role                |

---

## Future Improvements

- httpOnly cookie authentication (instead of localStorage)
- Refresh tokens for long-lived sessions
- Real-time messaging via WebSockets
- Email notifications for new messages, announcements, grades
- File upload support for assignment submissions
- Advanced analytics dashboard
- Audit logging for admin operations
- Automated database backups
- CI/CD pipeline with automated testing
- Rate limiting on authentication endpoints
- Multi-tenant support for multiple institutions

---

## Documentation

- [Deployment Guide](docs/DEPLOYMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [Demo Guide](docs/DEMO_GUIDE.md)
- [Interview Guide](docs/INTERVIEW_GUIDE.md)

---

## License

This project is licensed under the MIT License.
