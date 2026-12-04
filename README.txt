PINNAPAY CRM — FRONTEND DEMO V1

PROJECT STRUCTURE
- index.html: main entry point; routes to login or Admin dashboard based on demo session
- pages/login.html: login page
- pages/admin/dashboard.html: Admin dashboard (same approved dashboard direction, separated into its own page)
- css/: shared and page-specific stylesheets
- js/: demo authentication, navigation and dashboard interactions
- assets/pinnapay-logo.png: supplied PinnaPay logo

RUN
1. Extract the ZIP.
2. Open the extracted PinnaPay_CRM_Frontend_v1 folder in VS Code.
3. Install the Live Server extension if needed.
4. Right-click index.html > Open with Live Server.

DEMO
- Login page supports Preview as Admin / Manager / Agent buttons.
- Admin preview is functional. Manager and Agent dashboards are not implemented yet.
- Login form accepts any non-empty email and password and enters Admin preview.
- Session is stored in browser localStorage for the demo.
- Use Sign out in the Admin dashboard to return to login.

IMPORTANT LIMITATIONS
This is a frontend-only demonstration. Authentication is simulated, sample dashboard figures are illustrative, and there is no database or API integration. Frontend role routing is not production security. Production authentication and permissions must be enforced by a backend.
