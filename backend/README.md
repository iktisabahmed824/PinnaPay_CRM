# PinnaPay CRM — Backend API

Node.js + Express + PostgreSQL. Lives in `backend/` inside the frontend repo
and also serves the frontend (repo root), so the whole CRM runs at one address.

## Setup (first time)

1. `cp .env.example .env` and set your PostgreSQL password in `DATABASE_URL`
2. `npm install`
3. `npm start` (or `npm run dev` to restart on code changes)

On start the server:
- creates the database if it does not exist,
- applies any new migrations (`db/migrations/*.sql`),
- with `SEED_DEMO=true`, fills an **empty** database with demo users and data,
- serves the frontend at http://localhost:4000 (`SERVE_FRONTEND=false` to turn off).

Without demo data, create the first admin yourself:

```bash
npm run create-admin -- --email you@pinnapay.com --name "Your Name"
```

It prints a temporary password. Every API call except `/api/auth/*` returns
`PASSWORD_CHANGE_REQUIRED` until it is changed; the frontend shows the
"Set your new password" page.

Other scripts: `npm run migrate`, `npm run seed:demo`, `npm test`.

## Tests

The tests wipe and rebuild the database they are given, so use a separate
one whose name contains `test`:

```bash
TEST_DATABASE_URL=postgres://USER:PASS@localhost:5432/pinnapay_test npm test
```

## How access works

- **Roles:** Admin, Manager, Agent. No Super Admin; all admins are equal.
- **Permissions:** 13 modules × 5 actions (`view create edit delete export`),
  the same grid as the frontend User Management page.
- **Role defaults:** Manager has applications (view/create/edit, own team
  only) and attendance (view/export, own records only) but no user
  management. Agent has attendance view (own records only) but no
  applications, user management or reports. Only admin sees everyone's
  attendance.
- **Per-user toggles:** the admin can switch any grid cell on or off for one
  manager/agent. Only differences from the role default are stored, so
  "reset" returns to the default. `users.*` and `settings` create/edit/delete
  can never be given to a manager or agent.
- **Data scope:** Admin sees everything, a manager sees their own records plus
  their assigned agents', an agent sees only their own.
- Checked on every request from the database, so changes apply immediately.

## Frontend connection

`js/api.js` (in the repo root) is the frontend's client: it signs in, keeps
and refreshes the tokens, redirects to the login / password pages, and fills
`pinnapay_demo_session` (name, role, permissions, `teamAgentIds`) so the
existing pages keep reading the signed-in user from it. Every page loads it
first. Opened from VS Code Live Server (port 5500) it calls
`http://localhost:4000/api` instead of the same origin.

## Conventions

- Send `Authorization: Bearer <accessToken>`. Access tokens last 15 minutes;
  get a new pair with `POST /api/auth/refresh`.
- JSON field names match the frontend objects (`business`, `contact`,
  `offeredDevice`, ...). Empty strings from forms are stored as null; numbers
  like `"2.6%"` or `"$25,000"` are accepted.
- Errors: `{ "error": { "code": "...", "message": "...", "details": ... } }`

## Endpoints (so far)

### Auth
| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/login` | `{ email, password }` → tokens + user + permissions. Locks after 5 failures for 15 min |
| POST | `/api/auth/refresh` | `{ refreshToken }` → new pair; reusing an old token ends all sessions |
| POST | `/api/auth/logout` | `{ refreshToken }` |
| GET | `/api/auth/me` | current user, role, scope, permission grid |
| POST | `/api/auth/change-password` | `{ currentPassword, newPassword }` (min 10 chars, letter + number) |

### Users (admin)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/users?search=&role=&status=` | list |
| GET | `/api/users/lookup` | any signed-in user: id, name, role, employeeCode of active users |
| GET | `/api/users/role-defaults` | default permission grid per role + admin-only cells |
| GET | `/api/users/:id` | user + permission grids |
| POST | `/api/users` | `{ name, email, role, permissions?, assignedAgents? }` → returns `tempPassword` once |
| PATCH | `/api/users/:id` | role change resets toggles and team links |
| DELETE | `/api/users/:id` | soft delete |
| POST | `/api/users/:id/reset-password` | `{ password? }` admin-chosen or generated temp password, also unlocks |
| GET | `/api/users/:id/permissions` | `permissions`, `roleDefaults`, `overridden`, `adminOnly` grids |
| PUT | `/api/users/:id/permissions` | `{ permissions: { leads: { delete: true } } }` |
| POST | `/api/users/:id/permissions/reset` | back to role defaults |
| PUT | `/api/users/:id/agents` | `{ agentIds: [...] }` manager's team |

### Leads
| Method | Path | Notes |
|---|---|---|
| GET | `/api/leads?search=&status=&priority=&agentId=&page=&pageSize=` | scoped list |
| GET | `/api/leads/:id` | lead + `notes`, `followups`, `activity` |
| POST | `/api/leads` | 409 `POSSIBLE_DUPLICATE` on same name/phone unless `allowDuplicate: true` |
| PATCH | `/api/leads/:id` | logs status changes and reassignments |
| DELETE | `/api/leads/:id` | soft delete |
| POST | `/api/leads/:id/notes` | `{ text }` |
| POST | `/api/leads/:id/followups` | `{ at, note }` |
| PATCH | `/api/leads/:id/followups/:followupId` | `{ done }` |
| GET | `/api/leads/export` | CSV |
| POST | `/api/leads/import` | `{ rows: [...] }` up to 2000, duplicates skipped |

Assignment rules (leads and merchants): an admin can assign to any
manager/agent; a manager to themself or their agents; an agent's records
always stay with the agent.

### Merchants
| Method | Path | Notes |
|---|---|---|
| GET | `/api/merchants?search=&status=&category=&agentId=&page=&pageSize=` | scoped list + `stats` count per status |
| GET | `/api/merchants/:id` | merchant + `notesHistory`, `activityHistory`, `devices` |
| POST | `/api/merchants` | send `leadId` to convert a lead: its details are copied (fields you send win) and the lead is linked |
| PATCH | `/api/merchants/:id` | logs status changes and reassignments |
| DELETE | `/api/merchants/:id` | soft delete, releases its device allocations |
| POST | `/api/merchants/:id/notes` | `{ text }` |
| GET | `/api/merchants/export` | CSV |

### POS devices (catalog)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/devices?search=&status=` | models + `allocations` (only to merchants you can see) + `stats` |
| GET | `/api/devices/:id` | device + allocations + `notes` |
| POST | `/api/devices` | `{ name, type, model, description, status, imageData?, allocations? }` |
| PATCH | `/api/devices/:id` | `removeImage: true` clears the photo; `allocations` replaces the set you can see |
| DELETE | `/api/devices/:id` | soft delete, releases allocations |
| POST | `/api/devices/:id/notes` | `{ text }` |

`imageData` is the data URL the frontend file picker already produces
(PNG/JPG/GIF/WEBP, max 2MB). It is saved under `uploads/` and returned as
`imageUrl` (e.g. `/uploads/devices/<uuid>.png`, served by this API). The 7
seeded models point at the frontend's own `assets/` images.

Allocations are `[{ merchantId, quantity }]`. A manager only sees and
changes allocations to their team's merchants; others are left untouched.
Every change is written to the merchant's activity history.

### Applications
| Method | Path | Notes |
|---|---|---|
| GET | `/api/applications?search=&status=&category=&agentId=&merchantId=&leadId=` | scoped list + `stats` (total, underReview, approved, pendingDocuments) |
| GET | `/api/applications/:id` | + `statusHistory`, `documentTypes` |
| POST | `/api/applications` | optional `code` (custom Application ID); `leadId` fills blanks from the lead and its offer |
| PATCH | `/api/applications/:id` | status changes are recorded in the history |
| DELETE | `/api/applications/:id` | soft delete |
| GET | `/api/applications/export` | CSV |

`documents` is the checklist: `Business License`, `Owner ID`,
`Bank Statement`, `Voided Check`, `Processing Statement`, `Other Documents`.

### Attendance
| Method | Path | Notes |
|---|---|---|
| GET | `/api/attendance?search=&date=&from=&to=&status=&userId=&statsDate=` | records + `stats` for `statsDate` (default today) |
| POST | `/api/attendance` | `{ userId or employeeId (employee code), date, status, checkIn, checkOut, remarks }` |
| PATCH | `/api/attendance/:id` | |
| DELETE | `/api/attendance/:id` | |
| GET | `/api/attendance/export?from=&to=&userIds=id1,id2` | CSV for Excel (check in / check out per day); `userIds` lets admin pick one or many people |

One record per employee per day. Times are `HH:MM`; a check-out earlier
than the check-in counts as a night shift ending the next day
(21:00 → 06:00 = 9h). Each record returns `workedMinutes` and
`workingHours` ("8h 30m").

### Targets
| Method | Path | Notes |
|---|---|---|
| GET | `/api/targets?month=YYYY-MM&search=&userId=` | |
| GET | `/api/targets/:id` | |
| POST | `/api/targets` | `{ userId or employeeId, month, leadsTarget, leadsAchieved, ... salesValueAchieved, remarks }` |
| PATCH | `/api/targets/:id` | |
| DELETE | `/api/targets/:id` | |
| GET | `/api/targets/export` | CSV |

One target per employee per month. Each target also returns `actual`:
`{ leads, merchants, deals }` counted from the CRM for that month (leads
created, merchants created, leads moved to Closed Won), so the
"achieved" numbers can be checked against or replaced by real data.
Sales value has no source in the CRM yet, so it stays manual.

### Announcements
| Method | Path | Notes |
|---|---|---|
| GET | `/api/announcements` | pinned first; `totalCount`, `pinnedCount`, `unreadCount`; each has `isRead` |
| POST | `/api/announcements` | `{ title, message, pinned }` |
| PATCH | `/api/announcements/:id` | also pin/unpin: `{ pinned: true }` |
| DELETE | `/api/announcements/:id` | soft delete |
| POST | `/api/announcements/:id/read` | mark read |

### Team chat
Chat ids are the frontend's: `group_main` (company group) and
`personal_<userId>_<userId>` (direct; ids sorted, either order accepted).

| Method | Path | Notes |
|---|---|---|
| GET | `/api/chat/conversations` | `group`, `direct` (one per active user, recent first, `unread`, `lastMessage`), and for admins `monitored` |
| GET | `/api/chat/:chatId/messages?beforeId=&limit=` | oldest first, `hasMore` for paging; opening marks it read |
| POST | `/api/chat/:chatId/messages` | `{ text }` |
| POST | `/api/chat/:chatId/read` | |
| DELETE | `/api/chat/messages/:messageId` | own message, or anyone's with `chat.delete` |

Direct chats are private to the two people. Admins can read (not post in)
other people's direct chats, as the frontend's "Admin monitoring" shows.
For now the frontend should poll `conversations` (e.g. every few seconds);
live push (WebSockets) can come later.

### Settings and profile
| Method | Path | Notes |
|---|---|---|
| GET | `/api/settings` | `{ companyName, contactEmail, contactPhone, timezone, currency, refresh, notifications, compact }` |
| PUT | `/api/settings` | admin only; send just the keys to change |
| PATCH | `/api/auth/profile` | anyone: `{ name, phone }` (the settings "Admin Name") |

### Dashboard, reports, search
| Method | Path | Notes |
|---|---|---|
| GET | `/api/dashboard?months=6` | `kpis`, `leadStatus`, `leadSources`, `leadTrend`, `agentPerformance`, `upcomingFollowups` (next 7 days), `recentActivity`, `myTarget`; managers also get `team` |
| GET | `/api/reports?period=all\|today\|7\|30\|90\|365&userId=` | optional `userId` = single-person report (must be in scope);  `kpis` (with conversion rate), `leadStatus`, `applicationStatus`, `merchants`, `agents` |
| GET | `/api/reports/export?period=&userId=` | CSV with the same sections as the frontend export |
| GET | `/api/search?q=` | top 5 leads, merchants, applications |
| GET | `/api/notifications` | topbar bell: unread announcements, follow-ups due within a day or overdue, unread chat; each item has `id`, `type`, `title`, `text`, `at`, `link` |

All figures follow the user's data scope. Application numbers are `null`
for users without applications access.

## Not built yet (on purpose)

- **Dialpad** call sync and **ZKTeco** attendance machine sync: waiting on
  account/device details. The tables (`calls`, `integration_events`,
  `attendance_punches`, `attendance_sync_runs`) are already in place.
- Live chat push (WebSockets) and file attachments.
