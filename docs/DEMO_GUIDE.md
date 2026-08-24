# IntelliClass — Demo Guide

A 5–10 minute demonstration flow for project presentations and interviews.

## Demo Accounts

All demo accounts use the password: **`Password123!`**

| Role    | Email                              |
|---------|------------------------------------|
| Admin   | `admin@intelliclass.edu`          |
| Faculty | `alice.faculty@intelliclass.edu`   |
| Faculty | `bob.faculty@intelliclass.edu`     |
| Student | `sara.student@intelliclass.edu`    |
| Student | `omar.student@intelliclass.edu`   |

## Demo Flow

### 1. Landing Page (30 seconds)

- Open `http://localhost:5000/` in the browser
- Point out the hero section: "One platform for students, faculty, and administrators"
- Scroll through Features, Role Benefits, and How It Works sections
- Mention the `#F1C27D` brand color and responsive design

### 2. Student Login (1 minute)

- Click "Login" → enter `sara.student@intelliclass.edu` / `Password123!`
- Show the show/hide password toggle
- Student redirects to `student/dashboard.html`
- Dashboard shows: 3 courses, 66.67% attendance, 1 pending assignment, 85.67% avg marks

### 3. Student Dashboard (1 minute)

- Show notification summary cards (unread messages, new announcements, pending assignments, graded submissions)
- Click "Courses" — show 3 enrolled courses with faculty info
- Click "Attendance" — show per-course attendance table with color-coded percentages
- Click "Assignments" — show assignment list with submission status badges

### 4. Assignment Submission (1 minute)

- Click "View" on an assignment → modal opens
- Show the assignment details (description, due date, max marks)
- Type a submission in the textarea → click "Submit"
- Show the toast notification "Submission created"
- Show the status changes from "pending" to "submitted"

### 5. Faculty Login (1 minute)

- Logout from student → login as `alice.faculty@intelliclass.edu`
- Faculty dashboard shows: 2 courses, 4 students, 1 assignment, pending grading count

### 6. Faculty — Grade Submission (1 minute)

- Click "Submissions" → select course → select assignment
- Show the submission from Sara
- Click "Grade" → enter marks (e.g., 42 out of 50) + feedback → "Save Grade"
- Show the status changes to "graded"

### 7. Faculty — Mark Attendance (1 minute)

- Click "Attendance" → select course → select date → "Load Students"
- Show the per-student status pills (present / absent / late)
- Change a status → click "Save Attendance"
- Show the toast: "Saved. X new, Y updated"

### 8. Faculty — Post Announcement (30 seconds)

- Click "Announcements" → fill in title + content → "Post Announcement"
- Show the new announcement appears in the list

### 9. Faculty — Message Student (30 seconds)

- Click "Messages" → "Compose" tab
- Select Sara as recipient → type message → "Send Message"
- Switch to "Sent" tab → show the message

### 10. Admin Login (1 minute)

- Logout → login as `admin@intelliclass.edu`
- Admin dashboard shows: 9 users, 2 faculty, 6 students, 3 courses, 2 classrooms

### 11. Admin — Manage Course (1 minute)

- Click "Courses" → show existing courses with student counts
- Click "Create Course" form → fill in details → "Create Course"
- Show the new course appears in the list

### 12. Admin — Timetable (30 seconds)

- Click "Timetable" → show weekly schedule
- Try creating a conflicting entry → show HTTP 409 conflict message
- Show the conflict detection in action

### 13. Return to Student (30 seconds)

- Logout → login as Sara again
- Show the assignment is now "graded" with marks and feedback
- Show the attendance reflects the faculty's changes
- Show the announcement from faculty
- Show the message from faculty in inbox

## Key Talking Points

### Architecture
- "HTML/CSS/Vanilla JS frontend — no framework, no build step"
- "Node.js/Express backend — RESTful API with 70+ endpoints"
- "MySQL/MariaDB database — 13 tables, fully normalized"

### Security
- "JWT authentication with bcrypt password hashing"
- "Role-based access control — student, faculty, admin"
- "IDOR protection — every resource is ownership-checked"
- "SQL injection prevention — all queries parameterized"
- "Destructive operation protection — can't delete courses with academic records"

### Design
- "Centralized design system with #F1C27D brand color"
- "Responsive from 320px to 1440px+"
- "Accessibility: focus states, keyboard navigation, aria-labels"

### Integration
- "Complete Admin → Faculty → Student workflow verified end-to-end"
- "Real data from MySQL — no hardcoded statistics"
- "Notifications derived from existing tables — no extra schema"
