# PinnaPay_CRM

POS sales CRM for PinnaPay: leads, merchants, POS devices, applications,
attendance, targets, announcements, team chat, reports and user management
with per-user permissions.

```
PinnaPay_CRM/
├── index.html, pages/, css/, js/, assets/   frontend (HTML/CSS/JS)
└── backend/                                 API + database (Node.js, PostgreSQL)
```

The backend also serves the frontend, so the whole CRM runs at one address.

## Run it

### Option 1 — Docker (easiest)

Needs [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up --build
```

Open **http://localhost:4000**. The database, tables and demo data are
created automatically on the first start.

### Option 2 — Node.js + PostgreSQL

Needs [Node.js 20+](https://nodejs.org) and [PostgreSQL](https://www.postgresql.org/download/).

```bash
cd backend
npm install
copy .env.example .env        # macOS/Linux: cp .env.example .env
```

Open `backend/.env` and put your PostgreSQL password in `DATABASE_URL`
(the database itself is created automatically). Then:

```bash
npm start
```

Open **http://localhost:4000**.

## Demo logins

Created on first start while `SEED_DEMO=true`:

| Role | Email | Password |
|---|---|---|
| Admin | admin@pinnapay.com | Admin@12345 |
| Manager | manager@pinnapay.com | Manager@12345 |
| Agent | ali@pinnapay.com (also muzammil@, saad@, sara@) | Agent@12345 |

The **Admin** and **Manager** buttons on the login page sign in with these.
New users created in User Management get a temporary password and must set
their own on first login.

## Before going live

- Set a long random `JWT_SECRET` and turn `SEED_DEMO` off.
- Change or delete the demo accounts.
- Back up the PostgreSQL database and the `uploads/` folder (device photos).

API details, permissions and tests: [backend/README.md](backend/README.md).
Building new pages (manager/agent): [backend/FRONTEND_GUIDE.md](backend/FRONTEND_GUIDE.md).
