-- =====================================================================
-- 002 — "Change Own Password" permission
--
-- A signed-in user may change their own password only when an admin has
-- switched this on for them (User Management). Admins always can.
-- Forgotten passwords are reset by an admin (User Management → Edit).
-- The forced change after a temporary password is always allowed.
-- =====================================================================

INSERT INTO modules (key, name, sort_order) VALUES ('password', 'Change Own Password', 14)
ON CONFLICT (key) DO NOTHING;

-- Only one action makes sense here.
INSERT INTO permissions (module, action) VALUES ('password', 'edit')
ON CONFLICT (module, action) DO NOTHING;

-- Admin default: on. Managers and agents: off until an admin switches it on.
INSERT INTO role_permissions (role_id, permission_id)
SELECT 1, id FROM permissions WHERE module = 'password' AND action = 'edit'
ON CONFLICT DO NOTHING;
