# Frontend guide — building pages on the API

How the Admin, Manager and Agent pages talk to the backend. Every endpoint already returns only what the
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
| Topbar bell | `GET /notifications` |

Full request/response details: [README.md](README.md).
The admin pages in `js/` are working examples of every endpoint.

## 6. Pages per role

All three dashboards are built: `pages/admin/`, `pages/manager/`,
`pages/agent/`. Manager and agent pages share the same scripts
(`js/manager-*.js`, plus `js/agent-dashboard.js` for the agent home); the
scripts read `session.role` and only change labels and the "assign to"
dropdowns (an agent can only pick themself). Attendance, targets,
announcements, chat and reports use the admin scripts on every role.

`api.homeFor(role)` sends each role to its own dashboard after login.

## 7. Topbar: profile menu and notifications

`js/topbar.js` is loaded automatically by `api.js` on every signed-in page.

- Clicking the profile block / `⌄` in the topbar opens a menu with the
  user's name, **Change Password** (when allowed) and **Sign out**.
- Clicking the bell (`.notification-button`) opens the notification panel
  from `GET /notifications`; it refreshes every 60 s. The red dot
  (`<i>` inside the bell) shows only when there is something not yet seen.
- No extra markup is needed; the dashboards' refresh button
  (`#refreshManager`) gets a bell added next to it.

`api.can(module, action)` gives the same answer as
`PinnaPayPermissions.can` and is available before `permissions.js` loads —
use it when rendering table rows (Edit/Delete buttons).
