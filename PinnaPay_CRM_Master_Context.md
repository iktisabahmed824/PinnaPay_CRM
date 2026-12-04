# PINNAPAY CRM — MASTER PROJECT CONTEXT & DEVELOPMENT HANDOFF

**Document purpose:** Give a coding agent in VS Code/terminal a broad, structured understanding of the PinnaPay CRM project, its business, frontend, modules, design conventions, known requirements, integration discussions, security and backend roadmap. Use this as project context, then verify the current filesystem and code before acting.

**Project stage:** Frontend-first CRM prototype / ongoing development. Existing features, files and localStorage data must be inspected and preserved. The backend and external integrations described as future work are not assumed to exist.

---

# 1. COMPANY, BUSINESS AND CRM PURPOSE

## Company
- Company/project name: **PinnaPay**
- Project: **PinnaPay CRM System**
- Planned domain discussed: `pinnapay.com`
- Planned CRM subdomain: `crm.pinnapay.com` (deployment/configuration not verified)
- Business context: POS/payment-services sales, merchant acquisition/onboarding, POS device sales/leasing, payment processing offers and sales-team operations.
- CRM purpose: centralize prospecting, leads, agent ownership, merchant records, POS equipment, applications, employee attendance, targets/performance and eventually reporting, team collaboration and integrations.
- Main user types discussed: **Admin, Manager, Agent**.
- Sales team size previously discussed in a related workflow: approximately **11–20 sales agents**.
- Sales territories discussed in prior sales conversations include the US and California/Pacific-time markets (Los Angeles, San Diego, San Jose, Sacramento, Fresno). Do not assume this territory is exclusive unless confirmed in project code/requirements.
- Business focus discussed: restaurants/cafés initially, later mini marts and other merchant categories.

## Business model/context
Sales representatives prospect merchants and offer POS/payment solutions. Offers may include:
- POS hardware/device
- Hardware lease/monthly lease
- Processing rates
- Transaction fees
- Surcharges or other fees
- Promotions/free trials
- Existing POS provider and existing processing costs
- Merchant volume and other competitive information

The CRM should help follow a prospect from lead acquisition through outreach, negotiation, application, merchant onboarding and equipment assignment, while tracking the agent's activity and results.

## POS device/products discussed
- Clover Flex
- Clover Duo Station
- Clover Solo Station
- Clover Mini
- Clover Pocket
- Clover Kiosk
- FD150

The device module/catalog may need device inventory, device status, assignment, serial/device identifiers, merchant relationship, lease or offer details, returns and lifecycle history. These capabilities should be checked in actual code; not all are verified implemented.

---

# 2. DEVELOPMENT PRINCIPLES AND USER PREFERENCES

- Build and stabilize the **frontend first**. Backend work is a later milestone unless explicitly requested.
- Current implementation is mainly HTML, CSS, vanilla JavaScript and browser localStorage.
- Work is incremental and module-based.
- The user prefers direct, practical, informal Roman Urdu/Hinglish explanations and “bhai” conversational tone.
- For significant code changes, provide complete files rather than fragmented patches when requested.
- Specify exact file paths and whether each output replaces an entire file.
- Do not routinely offer ZIPs if the user asks to receive code directly.
- Do not clear localStorage or destroy data to troubleshoot.
- Before making changes, inspect the actual files and filesystem; this handoff may not reflect the latest code.
- Verify all HTML IDs/selectors, script loading order, relative paths, event handlers and shared CSS.
- Do not claim that a feature, integration or fix is working until it is tested.
- Prefer a single clean, coherent solution over successive CSS/JS patches.
- Preserve existing modules and data. Use migrations/backups if storage schemas change.

## Design palette and UI
- Orange: `#FE5A01`
- Gold: `#FFB900`
- Navy: `#14213D`
- Clean, professional, restrained design. Avoid overly flashy/AI-looking interfaces.
- Shared sidebar and main layout must look consistent across all modules.
- Buttons, forms, modal controls, filters and table actions should be functional, not decorative.

---

# 3. FRONTEND PROJECT / FILE STRUCTURE

A project structure broadly referenced:

```text
PinnaPay_CRM_Frontend_v1/
├── index.html
├── css/
│   ├── global.css
│   ├── dashboard.css
│   ├── leads.css
│   ├── merchants.css
│   ├── applications.css
│   ├── applications-details.css
│   ├── attendance.css
│   └── targets.css
├── js/
│   ├── navigation.js
│   ├── leads.js
│   ├── leads-form.js
│   ├── leads-table.js
│   ├── leads-import-export.js
│   ├── leads-details.js
│   ├── merchants.js
│   ├── applications.js
│   ├── applications-details.js
│   ├── attendance.js
│   └── targets.js
└── pages/
    └── admin/
        ├── leads.html
        ├── lead-details.html
        ├── merchants.html
        ├── merchant-details.html
        ├── pos-devices.html (verify exact filename)
        ├── applications.html
        ├── applications-details.html
        ├── attendance.html
        └── targets.html
```

This is a conceptual snapshot. Confirm the actual project tree before using these paths.

## Shared layout
Shared files:
- `css/global.css`
- `css/dashboard.css`
- `js/navigation.js`

Common classes:
- `app-shell`
- `sidebar`
- `side-nav`
- `main-area`
- `topbar`

**Do not independently redefine these shared layout classes in a module stylesheet** without understanding and validating the shared layout. Sidebar, navigation, topbar, profile/breadcrumb and main-area widths should be consistent.

---

# 4. LOGIN, USERS AND RBAC (ROLE-BASED ACCESS CONTROL)

## User login and account requirements previously discussed
- Every user should have their own separate login/account.
- There is no shared login for the team.
- **All Admins have equal full permissions.**
- **There is no Super Admin role.** Do not introduce a Super Admin role.
- New-user onboarding discussed: admin creates/adds the user and provides a **temporary password**.
- On the first login, the user **must change their temporary password** before continuing to normal CRM use.
- Authentication and enforced password changes are backend responsibilities for a real production system; frontend mock behavior is not sufficient.
- The exact current login/authentication code and role implementation must be inspected. Do not assume it is complete.

## Roles discussed
At minimum:
1. **Admin**
2. **Manager**
3. **Agent**

Role details/permission matrix should be implemented only after reviewing any existing requirements and actual code. The following is a suggested framework to organize requirements—not a claim that every permission has already been agreed or implemented.

### Admin
Known requirement:
- All Admins have equal full permissions.
- No Super Admin hierarchy.

Admin-level management is expected to include broad CRM administration and access to modules/settings/users, subject to implementation and security design.

### Manager
Manager is a distinct role in the CRM concept. Exact permissions, scope of data and approval authority are not fully confirmed in the available context. Potential manager workflow includes team oversight, targets, performance, team leads, reports and attendance, but confirm before hard-coding permissions.

### Agent
Agents are sales-team members. The CRM needs to support lead assignment, follow-ups, sales activity, applications and performance. Exact access to team data vs own records must be explicitly defined before production implementation.

## RBAC should be more than hiding sidebar items
For a real implementation, permissions should be enforced at:
- Navigation/UI level (which modules appear)
- Page/route level
- Data level (own records/team/all)
- Action level (view, create, edit, delete, assign, export, approve, etc.)
- API/backend level (the backend must independently enforce permissions)

Hiding a button or sidebar link alone is **not security**.

## Suggested permission dimensions for future permission matrix
For each role/module, determine:
- View
- Create
- Edit
- Delete
- Assign/reassign
- Export/import
- Approve/reject
- View own records
- View assigned/team records
- View all records
- Configure module

**Do not guess the final matrix**; inspect prior project requirements and ask the user when important scope is unclear.

## User Management requirements/concepts
Planned or discussed:
- Individual user accounts
- Employee/user identification
- Role assignment (Admin, Manager, Agent)
- Temporary password for new users
- Mandatory password change on first login
- Account status (future design should consider active/disabled)
- Agent identity mapping for external systems (e.g. attendance machine and Dialpad)
- Admins have equal full permissions
- No Super Admin

User Management is planned or a placeholder unless actual implementation confirms otherwise.

---

# 5. DASHBOARD

## Dashboard status
- Dashboard/home page exists or is referenced as `index.html`.
- Dashboard layout is part of the shared CRM shell.
- Exact dashboard widgets, charts, KPIs and role-specific layouts need to be checked in current files and prior design requirements before being considered final.
- A frontend dashboard may currently use placeholder/sample values; verify sources and calculations.

## Dashboard design principle
The CRM should eventually support different dashboard views based on user role (Admin, Manager, Agent), while respecting RBAC and data scope.

### Potential Admin dashboard metrics (ideas to validate, not confirmed final requirements)
- Total leads
- Leads by status
- Total merchants
- Active/pending merchants
- Applications by status
- POS devices/inventory
- Team performance
- Targets vs achievements
- Attendance overview
- Call/activity metrics (after integration)
- Recent CRM activity

### Potential Manager dashboard metrics (ideas to validate)
- Team lead pipeline
- Team merchant conversions
- Team targets and achievement
- Agent comparison/performance
- Attendance overview
- Applications requiring attention
- Follow-up/activity summary

### Potential Agent dashboard metrics (ideas to validate)
- Assigned leads
- Leads by stage/status
- Upcoming follow-ups
- Recently contacted leads
- Personal merchant conversions
- Personal target vs achievement
- Applications in progress
- Activity/call summary (if integrated)

These lists are a planning framework, not a confirmed dashboard specification. **Inspect current dashboard code and the original design conversations before adding/removing widgets.**

## Dashboard data should eventually be live
In a future backend-connected CRM, dashboard metrics should be derived from authorized database records—not static sample data. Role filters and data visibility should apply to every dashboard query.

---

# 6. LEADS MODULE

## Files previously referenced
- `pages/admin/leads.html`
- `pages/admin/lead-details.html`
- `js/leads.js`
- `js/leads-form.js`
- `js/leads-table.js`
- `js/leads-import-export.js`
- `js/leads-details.js`

## Lead statuses
- New
- Assigned
- Contacted
- Interested
- Follow-up
- Negotiation
- Application Submitted
- Closed Won
- Closed Lost
- Not Interested

## Lead fields / offer information discussed
Lead/prospect contact and business information, assignment, status, follow-up and offer details.

Offer fields discussed:
- POS Device
- Device Quantity
- Monthly Lease
- Processing Rate
- Transaction Fee
- Surcharge/Other Fee
- Free Trial/Promotion
- Offer Details
- Agent Remarks

Competitive/current-processing information discussed:
- Current Transaction Fee
- Monthly Processing Volume
- Current POS Provider

## Lead workflow (conceptual)
1. Lead created or imported.
2. Lead assigned to agent.
3. Agent outreach and status updates.
4. Agent records remarks and follow-up.
5. Agent captures current provider, processing economics and proposed offer.
6. Lead progresses to negotiation/application.
7. Lead may ultimately become a merchant.

Automated lead-to-application/merchant conversion is not confirmed.

## Leads data scope
Own/team/all visibility must be determined by RBAC. Do not assume that agents can see all leads.

---

# 7. MERCHANTS MODULE

## Files referenced
- `pages/admin/merchants.html`
- `js/merchants.js`
- `css/merchants.css`
- `pages/admin/merchant-details.html`

## Merchant statuses
- Active
- Pending
- Inactive
- Suspended
- Closed

## Purpose
Maintain merchant/customer records and business relationships after prospecting or onboarding. The merchant record should eventually be the central record for merchant applications, POS devices and merchant lifecycle activity.

## Current status
Previously described as a frontend module that was completed, but actual code must be inspected. Do not assume application approval automatically creates a merchant unless verified.

---

# 8. POS DEVICES MODULE

- POS Devices module is present in the CRM navigation/project context.
- Verify actual page filename, functionality and data model.
- Device/product context includes Clover Flex, Clover Duo Station, Clover Solo Station, Clover Mini, Clover Pocket, Clover Kiosk and FD150.
- Business model includes device leasing, merchant offers and processing-rate discussions.

Potential inventory/assignment data for future review:
- Device type
- Device identifier/serial number
- Inventory/status
- Assigned merchant
- Assignment date
- Return date
- Lease/offer details
- Device lifecycle/history

These fields are ideas to verify, not confirmed existing schema.

---

# 9. APPLICATIONS MODULE

## Files
- `pages/admin/applications.html`
- `css/applications.css`
- `js/applications.js`
- `pages/admin/applications-details.html`
- `css/applications-details.css`
- `js/applications-details.js`

## LocalStorage key
`pinnapay_applications_v1`

## Application statuses
- Draft
- Submitted
- Under Review
- Approved
- Rejected
- Pending Documents
- Activated

## Current status
- Standalone frontend module.
- Integration with Leads and Merchants has not been verified.
- Do not assume approval automatically creates a merchant or triggers device assignment.
- Future workflow could link applications to leads and merchant records, but relationships and lifecycle events must be designed and implemented explicitly.

---

# 10. ATTENDANCE MODULE

## Files
- `pages/admin/attendance.html`
- `css/attendance.css`
- `js/attendance.js`

## LocalStorage key
`pinnapay_attendance_v1`

## Frontend features discussed/drafted
- Manual entry
- Add/edit/delete
- Search
- Status filter
- Date filter
- Stats cards
- Table and record count
- Toast feedback
- Duplicate employee/date guard (as described in prior draft)
- Working-hours calculation (as described in prior draft)

## Attendance entry fields
- Employee Name (manual)
- Employee ID (manual)
- Date
- Status: Present, Late, Absent, Leave
- Check In
- Check Out
- Remarks

## ZKTeco/ZKT attendance machine discussion
- User has a ZKTeco/ZKT attendance machine; user referred to “zkteco 50”, exact model still needs confirmation.
- User said their ZKTeco machine is already connected to a ZKTeco application.
- They want CRM attendance integration with this existing machine/application eventually.
- They asked whether attendance records could be kept separate between the existing ZKTeco application and the CRM, rather than necessarily automatically flowing between them.
- They asked whether integration would happen on the backend.
- They subsequently chose to continue completing the frontend first.
- **No verified ZKTeco integration has been implemented.** Current attendance is frontend/manual-entry and localStorage-based unless the current filesystem proves otherwise.

## Future integration considerations
Investigate:
- Exact machine model and firmware
- Existing ZKTeco software and version
- Supported API/protocol or export mechanism
- Whether the software has a local database and what integration access is available
- Network connectivity and access constraints
- Employee ID mapping between machine and CRM
- Duplicate handling and sync reconciliation
- Sync status/error logging
- Data privacy/security

Possible frontend settings later:
- Integration source selector
- Machine/software connection status
- Import/sync controls
- Employee-ID mapping
- Sync history
- Data preview and reconciliation

Do not invent an endpoint, protocol or direct compatibility. Validate the device/software first.

---

# 11. TARGETS & PERFORMANCE MODULE

## Files
- `pages/admin/targets.html`
- `css/targets.css`
- `js/targets.js`

## LocalStorage key
`pinnapay_targets_v1`

## Intended functionality
- Assign monthly targets
- Record achieved values
- Search agent
- Filter by month
- Select metric
- Team summary cards
- Leaderboard
- Employee target table
- Edit/delete
- Modal form

## Metrics
- Leads
- Merchants
- Deals Closed
- Sales Value

## Draft target-record structure
```json
{
  "id": "record-id",
  "employeeName": "Employee name",
  "employeeId": "Employee ID",
  "month": "YYYY-MM",
  "leadsTarget": 0,
  "leadsAchieved": 0,
  "merchantsTarget": 0,
  "merchantsAchieved": 0,
  "dealsTarget": 0,
  "dealsAchieved": 0,
  "salesValueTarget": 0,
  "salesValueAchieved": 0,
  "remarks": "",
  "updatedAt": "ISO timestamp"
}
```

## Calculation logic as drafted
- Achievement % = achieved / target × 100, when target is positive.
- Remaining = max(target − achieved, 0).
- Status:
  - Completed: ≥ 100%
  - On Track: ≥ 75% and < 100%
  - Behind: < 75%
  - No Target: target = 0
- Leaderboard sorted by achievement percentage.
- Achieved values in current draft are manually entered; automated data source integration has not been verified.

## Current Targets page bug/layout situation
Latest screenshot showed:
- Targets & Performance title and page content rendered.
- Month filter (November 2026 in screenshot).
- Metric filter (Merchants).
- Search field.
- Team summary cards.
- Performance leaderboard.
- Summary values were zero because no records/achievements existed for the selected month.
- Sidebar/layout still differs from the other shared CRM modules.
- Earlier Assign Target button/modal was reported not working.
- JavaScript modal visibility/event wiring was suspected and code was drafted to address it, but the final functionality was not confirmed.
- The latest screenshot showed no topbar/breadcrumb in the visible area/version, raising the possibility of layout CSS overrides or a different page code version.

## Latest repair plan
User was asked to provide:
- `css/global.css`
- `css/dashboard.css`

Before fixing:
1. Inspect the actual shared CSS.
2. Inspect current Targets HTML, CSS and JS.
3. Remove unnecessary module-specific shared-layout overrides.
4. Reuse the common sidebar/topbar.
5. Check all modal IDs and event wiring.
6. Test add/save/edit/delete/filter/leaderboard.
7. Preserve localStorage.
8. Do not modify other modules unnecessarily.

---

# 12. SALES, DIALPAD AND CALL TRACKING

## Sales workflow context
- POS sales to US-based businesses.
- Sales team discussed at approximately 11–20 agents.
- Target businesses included restaurants/cafés and mini marts.
- Sales approach includes POS leasing and processing-rate/fee offers.
- Sales agents call prospects, record call activity, qualify prospects and follow up.

## Dialpad discussion (related Zoho workflow)
- User previously discussed using external Dialpad and connecting it to Zoho CRM.
- Product discussed: **Dialpad Connect**.
- Requirements discussed: call records, talk time/call duration tracking, call logging, monitoring multiple agents.
- This was a separate Zoho CRM discussion, but the business workflow is relevant to PinnaPay CRM.

## Potential future Dialpad integration for PinnaPay
Not implemented/verified:
- Agent mapping
- Caller/contact lookup
- Call log import
- Call duration/talk time
- Call outcome/disposition
- Follow-up task/activity
- Call recording links (only if permitted and available)
- Reporting and agent performance

Integration method, APIs, webhooks, permissions, licensing and access must be validated. Do not assume Dialpad API access.

---

# 13. OTHER MODULES / FUTURE ROADMAP

Navigation or roadmap has included:
- Reports
- Team Chat
- Announcements
- User Management
- Settings

These may be placeholders. Confirm actual implementation.

## Reports
Potential reports:
- Lead pipeline
- Lead conversion
- Merchant onboarding
- Application statuses
- Device/inventory
- Sales performance
- Targets
- Attendance
- Call activity (after integration)

## Team Chat
Potential internal messaging, channels/direct messages. Requires backend/shared persistence for real multi-user use.

## Announcements
Potential admin/management broadcasts. Needs permissions and shared storage/backend.

## User Management
Individual user accounts, employee IDs, roles, onboarding, temporary password and forced first-login password change, account management and external system mapping.

## Settings
Potential CRM configuration, user/role settings, integrations, system defaults, data preferences and security.

---

# 14. BACKEND / API / DATABASE DISCUSSION

## Current state
- User requested frontend-first development.
- No production backend has been confirmed.
- Current prototype modules use browser localStorage.
- No verified shared database, API, production authentication or external integration is present in the context.
- Backend planning is future work unless current filesystem proves otherwise.

## Important localStorage limitations
- Browser-specific storage
- Not shared across users or machines
- Not a production database
- Not secure for sensitive records
- No real server-side authorization
- No central multi-user persistence

## Potential production backend architecture (proposal only)
- API server
- Shared database (SQL database choice not yet confirmed)
- Authentication and secure sessions
- Role-based permissions
- User/employee model
- Server-side data validation
- Audit logging
- Leads, merchants, applications and device relationships
- Attendance integration layer
- Dialpad integration layer
- Target/performance data source layer
- Data import/export and sync monitoring
- Backup and recovery
- Migration from localStorage prototypes

## Suggested backend entities (conceptual)
- Users
- Employees
- Roles
- Permissions
- Leads
- Lead activities/follow-ups
- Merchants
- Merchant applications
- POS devices
- Device assignments
- Attendance records
- Attendance-source mappings
- Targets
- Performance records
- Call records
- Announcements
- Messages
- Reports
- Audit logs
- Settings

These are architecture suggestions; they are not a verified schema.

## Suggested future backend roadmap
1. Audit and stabilize the frontend and module data schemas.
2. Finalize user/employee identity model.
3. Finalize role/permission matrix and record visibility.
4. Design database and API.
5. Back up and migrate prototype data.
6. Implement authentication and first-login password change.
7. Implement server-side RBAC and CRUD.
8. Integrate attendance source after validating machine/software.
9. Integrate Dialpad after validating access/API/licensing.
10. Automate target achievement from real module data.
11. Build reports.
12. Add audit, backup, monitoring and production security.

---

# 15. LOCALSTORAGE KEYS — PRESERVE

| Module | Key |
|---|---|
| Leads | `pinnapay_leads_v1` |
| Merchants | `pinnapay_merchants_v1` |
| POS Devices | `pinnapay_pos_devices_v1` |
| Applications | `pinnapay_applications_v1` |
| Attendance | `pinnapay_attendance_v1` |
| Targets | `pinnapay_targets_v1` |

**Never clear, rename, overwrite or migrate these keys without a backup, a migration plan and explicit approval.**

---

# 16. UI, LAYOUT AND FUNCTIONALITY STANDARDS

- Shared sidebar across all pages.
- Shared topbar/profile/breadcrumb behavior where applicable.
- Shared `global.css` and `dashboard.css`.
- Correct active sidebar state.
- Correct relative links from nested page paths.
- Consistent orange/gold/navy palette.
- Responsive behavior should be checked.
- Avoid duplicate sidebar/topbar CSS in module stylesheets.
- Buttons must have functional handlers.
- Modal open/close/save behavior must be verified.
- Form validation and duplicate handling where appropriate.
- Search and filters must actually filter data.
- Empty states should be useful.
- CRUD changes must persist in the intended storage.
- Page refresh should not lose saved data.
- IDs, selectors, script order and paths must be cross-checked.
- Do not claim tests passed without actually testing them.

---

# 17. IMMEDIATE CURRENT PRIORITY

## Targets & Performance
Current priority is to fix and validate Targets page layout/functionality.

Files to inspect:
- `css/global.css`
- `css/dashboard.css`
- `pages/admin/targets.html`
- `css/targets.css`
- `js/targets.js`

Steps:
- Inspect shared layout.
- Compare Targets sidebar/topbar with a working CRM page.
- Identify duplicate/overridden shared layout rules.
- Make Targets reuse the shared layout.
- Confirm breadcrumb/topbar.
- Verify Assign Target modal.
- Verify save, edit, delete.
- Verify filters and leaderboard.
- Verify persistence after reload.
- Preserve records and all other modules.

---

# 18. NEXT POSSIBLE DEVELOPMENT PRIORITIES

After Targets is stabilized, possible order (to be agreed):
1. User Management and employee identities
2. RBAC/permission matrix and record-visibility rules
3. Role-specific dashboard and dashboard data sources
4. Reports
5. Announcements
6. Team Chat
7. Settings
8. Backend/API/database planning and migration
9. ZKTeco integration
10. Dialpad integration
11. Automatic performance/target calculations

The order is a suggestion; do not proceed automatically without understanding the user's current priority.

---

# 19. INSTRUCTIONS FOR TERMINAL / IDE AGENT

1. Read this file completely.
2. Inspect the actual filesystem and all relevant source files before changing anything.
3. Treat this file as project context, not proof that a feature is implemented.
4. Distinguish implemented code, confirmed requirements, discussions, assumptions and proposals.
5. Do not invent dashboard widgets, permission rules or business workflows.
6. Inspect existing code and prior project requirements for RBAC/dashboard details before finalizing these features.
7. Do not introduce a Super Admin role; all Admins are equal/full permission as discussed.
8. Preserve individual user accounts and the temporary-password/mandatory-first-login-change onboarding requirement.
9. Do not destroy localStorage data.
10. Do not casually replace modules with new versions.
11. Back up before major replacements where practical.
12. Check IDs, selectors, script order, CSS overrides and navigation paths.
13. Reuse shared layout styles rather than duplicating them.
14. Test real functionality and report the actual test result.
15. Do not claim backend/integration functionality that is not implemented.
16. Validate ZKTeco model/software/API details before designing integration.
17. Validate Dialpad API, permissions and licensing before designing integration.
18. Continue frontend-first unless explicitly instructed otherwise.
19. Provide complete files when the user requests complete code.
20. Explain implementation steps simply and directly.

---

# 20. IMPLEMENTED / DISCUSSED / PLANNED STATUS SNAPSHOT

| Area | Context status |
|---|---|
| Company/project | PinnaPay CRM |
| CRM domain | `pinnapay.com` discussed |
| CRM subdomain | `crm.pinnapay.com` planned/discussed, deployment not verified |
| Frontend | HTML/CSS/JS/localStorage prototype |
| Shared layout | Existing; consistency is a requirement |
| Dashboard | Existing/referenced; exact widgets/role views need inspection |
| Login | Individual accounts requirement discussed; implementation unverified |
| Admin role | Equal full permissions among all Admins |
| Super Admin | No Super Admin role |
| Temporary passwords | New user onboarding discussed |
| First login | Must change temporary password |
| RBAC | Concept discussed/planned; detailed matrix requires verification |
| Leads | Frontend module described as built; inspect code |
| Merchants | Frontend module described as built; inspect code |
| POS Devices | Module/navigation referenced; verify functionality |
| Applications | Standalone frontend; integration not verified |
| Attendance | Frontend/manual entry drafted; machine integration not implemented |
| ZKTeco | Existing user application/machine connection; CRM integration discussed, not implemented |
| Targets | Frontend drafted; sidebar/layout and modal functionality need validation |
| Automatic target sync | Not verified/implemented |
| Reports | Planned/placeholder |
| Team Chat | Planned/placeholder |
| Announcements | Planned/placeholder |
| User Management | Planned/placeholder; identity/RBAC onboarding requirements discussed |
| Settings | Planned/placeholder |
| Dialpad | Discussed; integration in PinnaPay CRM not implemented/verified |
| Backend | No confirmed production backend |
| Shared DB | Not confirmed |
| API | Not confirmed |
| Production authentication | Not confirmed |
| Server-side RBAC | Not confirmed |
| Data migration | Not confirmed |

---

**END OF MASTER CONTEXT**
