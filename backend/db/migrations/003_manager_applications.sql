-- =====================================================================
-- 003 — Managers get the Applications module by default
--
-- Same as leads and merchants: view, create, edit (their own and their
-- team's applications only — the data scope is unchanged). Delete and
-- export stay off; an admin can switch them on per user.
-- Agents still have no applications unless an admin switches it on.
-- =====================================================================

INSERT INTO role_permissions (role_id, permission_id)
SELECT 2, p.id
FROM permissions p
WHERE p.module = 'applications' AND p.action IN ('view', 'create', 'edit')
ON CONFLICT DO NOTHING;

-- A per-user override that now equals the role default is no longer needed.
DELETE FROM user_permission_overrides o
USING permissions p, users u
WHERE o.permission_id = p.id
  AND o.user_id = u.id
  AND u.role_id = 2
  AND p.module = 'applications' AND p.action IN ('view', 'create', 'edit')
  AND o.is_granted = TRUE;
