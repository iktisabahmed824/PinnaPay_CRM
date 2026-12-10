# Frontend guide — building pages on the API

For whoever builds the remaining **Manager** and **Agent** pages. The backend
for all three roles is finished: every endpoint already returns only what the
signed-in user may see, so a manager or agent page uses **the same endpoints
as the admin page** — no special "manager" or "agent" API.

| Role | Sees |
|---|---|
| Admin | everything |
| Manager | own records + records of their assigned agents |
| Agent | only their own records |

Admins can also switch individual permissions on/off per user (User
Management), so always hide buttons the user can't use (see "Permissions").

## 1. Page setup

Every page loads `js/api.js` before any other script:

```html
<script src="../../js/api.js"></script>
<script src="../../js/navigation.js"></script>   <!-- sidebar permissions -->
<script src="../../js/your-page.js"></script>
```

`api.js` sends signed-out users to the login page and keeps the token fresh.

## 2. Calling the API

```js
const api = window.PinnaPayAPI;

const res = await api.get("/leads", { status: "New", page: 1, pageSize: 50 });
res.data;  res.total;                                   // list + count

await api.post("/leads", { business: "Sunrise Cafe", phone: "+1 415 555 0134" });
await api.patch(`/leads/${id}`, { status: "Contacted" });
await api.del(`/leads/${id}`);
await api.download("/leads/export");                    // CSV file

try { ... } catch (error) {
  showToast(api.errorMessage(error));                   // friendly text
}
```

- Field names are the same as the old localStorage objects (`business`,
  `contact`, `offeredDevice`, `agent`...).
- Records have `id` (long, use it in URLs) and `code` (`L-1001`, `M-0001`,
  `APP-1001` — show this to people).
- To assign someone send `agentId`; get the list for dropdowns from
  `api.lookupUsers()` → `[{ id, name, role, employeeCode }]`.

## 3. The signed-in user

```js
const me = api.getSession();
me.name; me.email; me.role;        // "admin" | "manager" | "agent"
me.roleName;                       // "Admin" | "Manager" | "Agent"
me.teamAgentIds;                   // managers: ids of their agents
me.permissions.leads.delete;       // true / false
```

## 4. Permissions

```js
window.PinnaPayPermissions.can("leads", "delete");     // true / false
```

Or mark elements and they are hidden automatically:

```html
<button data-permission-module="leads" data-permission-action="delete">Delete</button>
<body data-module="attendance">   <!-- whole page: "Access denied" without view -->
```

Modules: `dashboard leads merchants devices applications attendance dialpad
targets announcements chat reports users settings` ·
Actions: `view create edit delete export`.

Default access: Manager has no applications, attendance, users. Agent also
has no reports. Settings/users changes are admin-only. The backend refuses
anything not allowed, even if a button is visible.

## 5. Which endpoint for which page

| Page | Endpoints |
|---|---|
| **Dashboard** (all roles) | `GET /dashboard` → `kpis`, `leadStatus`, `leadSources`, `leadTrend`, `agentPerformance`, `upcomingFollowups`, `recentActivity`, `myTarget`; managers also get `team` |
| Leads | `GET/POST /leads`, `GET/PATCH/DELETE /leads/:id`, `POST /leads/:id/notes`, `POST /leads/:id/followups`, `PATCH /leads/:id/followups/:fid`, `GET /leads/export`, `POST /leads/import` |
| Merchants | `GET/POST /merchants`, `GET/PATCH/DELETE /merchants/:id`, `POST /merchants/:id/notes`, `GET /merchants/export`; convert a lead: `POST /merchants { leadId }` |
| POS devices | `GET/POST /devices`, `GET/PATCH/DELETE /devices/:id`, `POST /devices/:id/notes` |
| Applications | `GET/POST /applications`, `GET/PATCH/DELETE /applications/:id`, `GET /applications/export` |
| Attendance | `GET/POST /attendance`, `PATCH/DELETE /attendance/:id`, `GET /attendance/export` |
| Targets | `GET/POST /targets`, `GET/PATCH/DELETE /targets/:id`, `GET /targets/export` |
| Announcements | `GET/POST /announcements`, `PATCH/DELETE /announcements/:id`, `POST /announcements/:id/read` |
| Team chat | `GET /chat/conversations`, `GET/POST /chat/:chatId/messages`, `POST /chat/:chatId/read` |
| Reports | `GET /reports?period=30`, `GET /reports/export` |
| Settings | `GET/PUT /settings`; own name: `PATCH /auth/profile` |
| Users (admin) | `GET/POST /users`, `PATCH/DELETE /users/:id`, `GET/PUT /users/:id/permissions`, `POST /users/:id/reset-password` |
| Search box | `GET /search?q=` |

Full request/response details: [README.md](README.md).
The admin pages in `js/` are working examples of every endpoint.

## 6. Agent dashboard — what to show

From `GET /dashboard` for an agent (all numbers are already their own):

- **My leads**: `kpis.leads`, breakdown in `leadStatus`
- **Follow-ups due**: `upcomingFollowups` (next 7 days, `overdue: true` for late ones)
- **Recent activity**: `recentActivity`
- **My target this month**: `myTarget` (null when none is set)
- **My merchants**: `kpis.merchants`
- **Lead trend**: `leadTrend`

To enable agent login, add the agent dashboard path in `homeFor()` in
`js/api.js` (currently admin → `pages/admin/dashboard.html`,
manager → `pages/manager/dashboard.html`) and remove the
"Agent Dashboard is not available yet" message in `js/auth.js`.

## 7. Pages still missing in the frontend

- **Agent**: all pages (`pages/agent/...`).
- **Manager**: the sidebar links to `pos-devices.html`, `targets.html`,
  `announcements.html`, `chat.html`, `reports.html` in `pages/manager/`, which
  don't exist yet. Copying the admin page and its JS usually works as-is,
  because the API already limits the data to the manager's team.
