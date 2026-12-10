-- =====================================================================
-- 004 — Managers and agents see their own attendance
--
-- Attendance is personal: the API shows managers and agents only their
-- own records (not their team's). Admins see and export everyone's.
--   Manager: view + export (own records)
--   Agent:   view (own records)
-- Adding / editing / deleting attendance stays with admins unless an admin
-- switches it on for someone.
-- =====================================================================

INSERT INTO role_permissions (role_id, permission_id)
SELECT 2, p.id FROM permissions p
WHERE p.module = 'attendance' AND p.action IN ('view', 'export')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 3, p.id FROM permissions p
WHERE p.module = 'attendance' AND p.action = 'view'
ON CONFLICT DO NOTHING;

-- Per-user overrides that now equal the role default are no longer needed.
DELETE FROM user_permission_overrides o
USING permissions p, users u
WHERE o.permission_id = p.id AND o.user_id = u.id AND o.is_granted = TRUE
  AND p.module = 'attendance'
  AND ((u.role_id = 2 AND p.action IN ('view', 'export'))
    OR (u.role_id = 3 AND p.action = 'view'));
