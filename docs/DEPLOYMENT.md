# IntelliClass — Deployment Guide

This document covers deploying IntelliClass to a production environment.

## Architecture

```
Browser
   ↓
Express server (port 5000)
  ├── /api/*    → REST API (auth, student, faculty, admin, messages, notifications)
  └── /*        → static frontend/ files (HTML, CSS, JS)
   ↓
MySQL/MariaDB (intelliclass database)
```

**Option B (recommended):** Express serves both the API and the frontend from a single server. This simplifies deployment — no separate frontend hosting needed.

**Option A (alternative):** Serve `frontend/` from a CDN/static host (e.g., Netlify, Vercel, Nginx) and deploy the Express backend separately. In this case, update `frontend/js/config.js` to set `PRODUCTION_API_BASE` to your backend domain.

## Prerequisites

- **Node.js** v18+
- **MySQL** v8+ or **MariaDB** v10.4+
- **Git**

## 1. Environment Variables

Copy `.env.example` to `.env` and configure:

```env
PORT=5000
NODE_ENV=production

# Frontend URL for CORS (your deployed domain)
FRONTEND_ORIGIN=https://your-frontend-domain.com
FRONTEND_URL=https://your-frontend-domain.com

# Database
DB_HOST=your-db-host
DB_PORT=3306
DB_USER=your-db-user
DB_PASSWORD=your-secure-password
DB_NAME=intelliclass

# JWT — generate with: openssl rand -hex 32
JWT_SECRET=your-long-random-secret-at-least-32-chars
JWT_EXPIRES_IN=1d
```

**Never commit `.env` to Git.** It is already in `.gitignore`.

## 2. Database Setup

### Create the database and tables

```bash
mysql -u root -p < database/schema.sql
```

### Load seed data (optional, for demo)

```bash
mysql -u root -p intelliclass < database/seed.sql
```

### Verify

```sql
USE intelliclass;
SHOW TABLES;
SELECT COUNT(*) FROM users;
```

## 3. Backend Deployment

```bash
# Clone the repository
git clone https://github.com/your-username/IntelliClass.git
cd IntelliClass

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with production values

# Initialize database
mysql -u root -p < database/schema.sql
mysql -u root -p intelliclass < database/seed.sql

# Start in production mode
NODE_ENV=production npm start
```

## 4. Frontend Deployment

### Option A: Express serves frontend (recommended)

No separate deployment needed. The Express server serves `frontend/` as static files. Access the app at `http://localhost:5000/` (or your production domain).

### Option B: Separate static hosting

1. Upload `frontend/` to your static host (Netlify, Vercel, Nginx, S3)
2. Edit `frontend/js/config.js` — set `PRODUCTION_API_BASE` to your backend API URL
3. Configure CORS on the backend — set `FRONTEND_URL` to your static host domain

## 5. CORS Configuration

**Development:** `FRONTEND_ORIGIN` can be `*` or `http://localhost:5500`

**Production:** `FRONTEND_URL` must be set to your actual frontend domain. Wildcard `*` is not recommended for authenticated APIs.

## 6. Production JWT Secret

Generate a strong secret:

```bash
openssl rand -hex 32
```

Use this value for `JWT_SECRET` in your `.env` file.

## 7. Database Persistence

### Managed MySQL (recommended for production)

Use a managed MySQL service (AWS RDS, Google Cloud SQL, PlanetScale, or your hosting provider's managed database).

### Self-hosted MySQL

If running MySQL in Docker, use a persistent volume:

```yaml
# docker-compose.yml (if using Docker)
services:
  db:
    image: mysql:8.0
    volumes:
      - db_data:/var/lib/mysql
    environment:
      MYSQL_ROOT_PASSWORD: ${DB_PASSWORD}
      MYSQL_DATABASE: ${DB_NAME}

volumes:
  db_data:
```

## 8. Health Checks

Verify the deployment is healthy:

```bash
# API health
curl https://your-domain.com/api/health

# Database health
curl https://your-domain.com/api/health/db
```

## 9. Deployment on Render / Railway / Heroku

### Render

1. Create a new Web Service
2. **Build Command:** `npm install`
3. **Start Command:** `npm start`
4. **Environment Variables:** Set all variables from `.env.example`
5. **Database:** Use Render's managed PostgreSQL (or connect to external MySQL)

### Railway

1. Create a new project
2. Connect your GitHub repository
3. Railway auto-detects Node.js
4. Set environment variables in the Railway dashboard
5. Add a MySQL plugin or connect to an external database

## 10. Troubleshooting

### MySQL connection refused

- Verify `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` are correct
- Check that MySQL allows connections from your server's IP
- Verify the database `intelliclass` exists: `mysql -u root -p -e "SHOW DATABASES;"`

### Port already in use

- Change `PORT` in `.env` or use: `PORT=5001 npm start`
- Find and kill the process: `lsof -i :5000` (Linux/macOS) or `netstat -ano | findstr :5000` (Windows)

### Missing .env file

- Copy `.env.example` to `.env`: `cp .env.example .env`
- Fill in all required values

### CORS errors in browser

- Set `FRONTEND_URL` in `.env` to your frontend domain
- In development, set `FRONTEND_ORIGIN=http://localhost:5500`

### Invalid JWT

- Ensure `JWT_SECRET` is set and is the same value across restarts
- If you change `JWT_SECRET`, all existing tokens become invalid

### Database not initialized

```bash
mysql -u root -p < database/schema.sql
mysql -u root -p intelliclass < database/seed.sql
```

## 11. Rollback Considerations

- **Database migrations:** The schema is version-controlled via `database/schema.sql`. To rollback, apply a previous version of the schema.
- **Application code:** Use Git to rollback to a previous commit: `git checkout <commit-hash>`
- **Database backups:** Set up regular `mysqldump` backups:
  ```bash
  mysqldump -u root -p intelliclass > backup_$(date +%Y%m%d).sql
  ```
