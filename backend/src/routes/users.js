const express = require('express');
const { query, tx } = require('../db');
const { badRequest, conflict, notFound, wrap } = require('../lib/errors');
const { z, text, requiredText, email, oneOf, validate } = require('../lib/validate');
const { hashPassword, generateTempPassword, passwordProblem } = require('../lib/password');
const { MODULES, ACTIONS, rowsToMatrix, loadPermissionRows } = require('../lib/rbac');
const { SqlParams, likePattern } = require('../lib/sql');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

const ROLES = ['Admin', 'Manager', 'Agent'];
const STATUSES = ['Active', 'Inactive'];

// { leads: { view: true }, ... } — partial matrices are allowed
const matrixSchema = z.record(z.enum(MODULES), z.record(z.enum(ACTIONS), z.boolean()));

const USER_SELECT = `
  SELECT u.id, u.name, u.email, u.phone, u.employee_code AS "employeeCode",
         r.name AS role, r.key AS "roleKey", u.status,
         u.must_change_password AS "mustChangePassword",
         u.locked_until AS "lockedUntil", u.last_login_at AS "lastLoginAt",
         u.dialpad_user_id AS "dialpadUserId", u.zkteco_user_id AS "zktecoUserId",
         u.permissions_version AS "permissionsVersion",
         u.created_at AS "createdAt", u.updated_at AS "updatedAt",
         (SELECT count(*)::int FROM user_effective_permissions e
           WHERE e.user_id = u.id AND e.action = 'view' AND e.is_granted) AS "modulesCount",
         COALESCE((SELECT array_agg(ma.agent_id) FROM manager_agents ma WHERE ma.manager_id = u.id), '{}') AS "assignedAgents",
         COALESCE((SELECT array_agg(ma.manager_id) FROM manager_agents ma WHERE ma.agent_id = u.id), '{}') AS "managerIds"
    FROM users u JOIN roles r ON r.id = u.role_id`;

async function findUser(db, id) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const { rows } = await db.query(`${USER_SELECT} WHERE u.id = $1 AND u.deleted_at IS NULL`, [id]);
  return rows[0] || null;
}

async function roleIdFor(db, roleName) {
  const { rows } = await db.query(`SELECT id FROM roles WHERE name = $1`, [roleName]);
  return rows[0].id;
}

// All admins are equal; never allow the last active admin to disappear.
async function assertAnotherActiveAdmin(db, userId) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.key = 'admin' AND u.status = 'Active' AND u.deleted_at IS NULL AND u.id <> $1`,
    [userId]
  );
  if (rows[0].n === 0) throw badRequest('This is the last active admin. Add or activate another admin first.');
}

async function assertEmailFree(db, emailValue, exceptId = null) {
  const { rows } = await db.query(
    `SELECT 1 FROM users WHERE email = $1 AND deleted_at IS NULL AND ($2::uuid IS NULL OR id <> $2)`,
    [emailValue, exceptId]
  );
  if (rows.length) throw conflict('This email already exists.');
}

async function setManagerAgents(db, managerId, agentIds, actorId) {
  const unique = [...new Set(agentIds)];
  if (unique.length) {
    const { rows } = await db.query(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
        WHERE u.id = ANY($1::uuid[]) AND r.key = 'agent' AND u.deleted_at IS NULL`,
      [unique]
    );
    if (rows.length !== unique.length) throw badRequest('Only existing agents can be assigned to a manager.');
  }
  await db.query(`DELETE FROM manager_agents WHERE manager_id = $1`, [managerId]);
  if (unique.length) {
    await db.query(
      `INSERT INTO manager_agents (manager_id, agent_id, assigned_by)
       SELECT $1, unnest($2::uuid[]), $3`,
      [managerId, unique, actorId]
    );
  }
}

// Store only the differences from the role default as overrides.
async function applyPermissionMatrix(db, user, matrix, actorId) {
  if (user.roleKey === 'admin') throw badRequest('Admins always have full access; their permissions cannot be changed.');

  const { rows } = await db.query(
    `SELECT p.id, p.module, p.action, p.is_admin_only, (rp.permission_id IS NOT NULL) AS role_default
       FROM permissions p
       LEFT JOIN role_permissions rp ON rp.permission_id = p.id
            AND rp.role_id = (SELECT role_id FROM users WHERE id = $1)`,
    [user.id]
  );

  const locked = [];
  for (const perm of rows) {
    const wanted = matrix[perm.module]?.[perm.action];
    if (wanted === undefined) continue;

    if (wanted && perm.is_admin_only) {
      locked.push(`${perm.module}.${perm.action}`);
      continue;
    }
    if (wanted === perm.role_default) {
      await db.query(`DELETE FROM user_permission_overrides WHERE user_id = $1 AND permission_id = $2`, [user.id, perm.id]);
    } else {
      await db.query(
        `INSERT INTO user_permission_overrides (user_id, permission_id, is_granted, set_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, permission_id)
         DO UPDATE SET is_granted = EXCLUDED.is_granted, set_by = EXCLUDED.set_by, set_at = now()`,
        [user.id, perm.id, wanted, actorId]
      );
    }
  }
  if (locked.length) {
    throw badRequest('These permissions are admin-only and cannot be given to a manager or agent.', { locked });
  }
}

async function permissionPayload(db, userId) {
  const rows = await loadPermissionRows(db, userId);
  return {
    permissions: rowsToMatrix(rows, 'is_granted'),
    roleDefaults: rowsToMatrix(rows, 'role_default'),
    overridden: rowsToMatrix(rows, 'is_overridden'),
    adminOnly: rowsToMatrix(rows, 'is_admin_only'),
  };
}

// ---------------------------------------------------------------------
// GET /api/users/lookup — id, name, role of active users (for dropdowns,
// chat, assignment). Any signed-in user may call it.
// ---------------------------------------------------------------------
router.get(
  '/lookup',
  wrap(async (req, res) => {
    const { rows } = await query(
      `SELECT u.id, u.name, r.name AS role, u.employee_code AS "employeeCode" FROM users u JOIN roles r ON r.id = u.role_id
        WHERE u.deleted_at IS NULL AND u.status = 'Active' ORDER BY u.name`
    );
    res.json({ data: rows });
  })
);

// GET /api/users/role-defaults — default grid per role + which cells are
// admin-only (for the "new user" form and "reset to defaults").
router.get(
  '/role-defaults',
  requirePermission('users', 'view'),
  wrap(async (req, res) => {
    const { rows } = await query(
      `SELECT r.name AS role, p.module, p.action, p.is_admin_only,
              (rp.permission_id IS NOT NULL) AS granted
         FROM roles r CROSS JOIN permissions p
         LEFT JOIN role_permissions rp ON rp.role_id = r.id AND rp.permission_id = p.id`
    );
    const data = {};
    for (const role of ROLES) data[role] = rowsToMatrix(rows.filter(r => r.role === role), 'granted');
    res.json({ data, adminOnly: rowsToMatrix(rows.filter(r => r.role === 'Admin'), 'is_admin_only') });
  })
);

// GET /api/users?search=&role=&status=
router.get(
  '/',
  requirePermission('users', 'view'),
  validate(z.object({ search: text(100), role: oneOf(ROLES), status: oneOf(STATUSES) }), 'query'),
  wrap(async (req, res) => {
    const { search, role, status } = req.validQuery;
    const sql = new SqlParams();
    const where = ['u.deleted_at IS NULL'];
    if (search) {
      const p = sql.param(likePattern(search));
      where.push(`(u.name ILIKE ${p} OR u.email::text ILIKE ${p} OR u.employee_code ILIKE ${p})`);
    }
    if (role) where.push(`r.name = ${sql.param(role)}`);
    if (status) where.push(`u.status = ${sql.param(status)}`);

    const { rows } = await query(`${USER_SELECT} WHERE ${where.join(' AND ')} ORDER BY u.created_at`, sql.values);
    res.json({ data: rows });
  })
);

// GET /api/users/:id
router.get(
  '/:id',
  requirePermission('users', 'view'),
  wrap(async (req, res) => {
    const user = await findUser({ query }, req.params.id);
    if (!user) throw notFound('User');
    res.json({ data: { ...user, ...(await permissionPayload({ query }, user.id)) } });
  })
);

const createSchema = z.object({
  name: requiredText(120),
  email: z.preprocess(v => (typeof v === 'string' ? v.trim() : v), z.string().email('Invalid email').max(254)),
  role: z.enum(ROLES),
  status: oneOf(STATUSES),
  phone: text(40),
  employeeCode: text(40),
  dialpadUserId: text(100),
  zktecoUserId: text(100),
  password: z.string().max(128).optional(), // optional admin-chosen temporary password
  permissions: matrixSchema.optional(),
  assignedAgents: z.array(z.string().uuid()).max(500).optional(),
});

// POST /api/users — returns the temporary password ONCE
router.post(
  '/',
  requirePermission('users', 'create'),
  validate(createSchema),
  wrap(async (req, res) => {
    const body = req.body;
    if (body.password !== undefined) {
      const problem = passwordProblem(body.password);
      if (problem) throw badRequest(problem);
    }
    const tempPassword = body.password || generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);

    const created = await tx(async db => {
      await assertEmailFree(db, body.email);
      const roleId = await roleIdFor(db, body.role);
      const { rows } = await db.query(
        `INSERT INTO users (name, email, role_id, status, phone, employee_code, dialpad_user_id, zkteco_user_id,
                            password_hash, must_change_password, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10) RETURNING id`,
        [body.name, body.email, roleId, body.status || 'Active', body.phone ?? null, body.employeeCode ?? null,
         body.dialpadUserId ?? null, body.zktecoUserId ?? null, passwordHash, req.user.id]
      );
      const user = await findUser(db, rows[0].id);

      if (body.permissions && user.roleKey !== 'admin') await applyPermissionMatrix(db, user, body.permissions, req.user.id);
      if (body.assignedAgents?.length) {
        if (user.roleKey !== 'manager') throw badRequest('Only managers can have assigned agents.');
        await setManagerAgents(db, user.id, body.assignedAgents, req.user.id);
      }
      return findUser(db, user.id);
    });

    await audit(req, 'user.create', 'user', created.id, null, { name: created.name, email: created.email, role: created.role });
    res.status(201).json({
      data: { ...created, ...(await permissionPayload({ query }, created.id)) },
      tempPassword,
      message: 'Share this temporary password with the user. They must change it on first login.',
    });
  })
);

const updateSchema = z.object({
  name: requiredText(120).optional(),
  email: z.preprocess(v => (typeof v === 'string' ? v.trim() : v), z.string().email('Invalid email').max(254)).optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(STATUSES).optional(),
  phone: text(40),
  employeeCode: text(40),
  dialpadUserId: text(100),
  zktecoUserId: text(100),
  permissions: matrixSchema.optional(),
  assignedAgents: z.array(z.string().uuid()).max(500).optional(),
});

// PATCH /api/users/:id
router.patch(
  '/:id',
  requirePermission('users', 'edit'),
  validate(updateSchema),
  wrap(async (req, res) => {
    const body = req.body;

    const result = await tx(async db => {
      const before = await findUser(db, req.params.id);
      if (!before) throw notFound('User');

      const isSelf = before.id === req.user.id;
      const roleChanging = body.role !== undefined && body.role !== before.role;
      const deactivating = body.status === 'Inactive' && before.status !== 'Inactive';

      if (isSelf && (roleChanging || deactivating)) throw badRequest('You cannot change your own role or deactivate yourself.');
      if (before.roleKey === 'admin' && (roleChanging || deactivating)) await assertAnotherActiveAdmin(db, before.id);
      if (body.email !== undefined) await assertEmailFree(db, body.email, before.id);

      const columns = {
        name: 'name', email: 'email', status: 'status', phone: 'phone', employeeCode: 'employee_code',
        dialpadUserId: 'dialpad_user_id', zktecoUserId: 'zkteco_user_id',
      };
      const sql = new SqlParams();
      const sets = [];
      for (const [field, column] of Object.entries(columns)) {
        if (body[field] !== undefined) sets.push(`${column} = ${sql.param(body[field])}`);
      }
      if (roleChanging) sets.push(`role_id = ${sql.param(await roleIdFor(db, body.role))}`, 'permissions_version = permissions_version + 1');
      if (sets.length) {
        await db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ${sql.param(before.id)}`, sql.values);
      }

      if (roleChanging) {
        // New role = start again from that role's defaults and team links.
        await db.query(`DELETE FROM user_permission_overrides WHERE user_id = $1`, [before.id]);
        if (body.role !== 'Manager') await db.query(`DELETE FROM manager_agents WHERE manager_id = $1`, [before.id]);
        if (body.role !== 'Agent') await db.query(`DELETE FROM manager_agents WHERE agent_id = $1`, [before.id]);
      }
      if (deactivating) {
        await db.query(`UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [before.id]);
      }

      const current = await findUser(db, before.id);
      if (body.permissions) await applyPermissionMatrix(db, current, body.permissions, req.user.id);
      if (body.assignedAgents !== undefined) {
        if (current.roleKey !== 'manager') throw badRequest('Only managers can have assigned agents.');
        await setManagerAgents(db, current.id, body.assignedAgents, req.user.id);
      }
      return { before, after: await findUser(db, before.id) };
    });

    await audit(req, 'user.update', 'user', result.after.id,
      { name: result.before.name, email: result.before.email, role: result.before.role, status: result.before.status },
      { name: result.after.name, email: result.after.email, role: result.after.role, status: result.after.status });
    res.json({ data: { ...result.after, ...(await permissionPayload({ query }, result.after.id)) } });
  })
);

// DELETE /api/users/:id — soft delete; their records stay for history
router.delete(
  '/:id',
  requirePermission('users', 'delete'),
  wrap(async (req, res) => {
    await tx(async db => {
      const user = await findUser(db, req.params.id);
      if (!user) throw notFound('User');
      if (user.id === req.user.id) throw badRequest('You cannot delete your own account.');
      if (user.roleKey === 'admin') await assertAnotherActiveAdmin(db, user.id);

      await db.query(`UPDATE users SET deleted_at = now(), status = 'Inactive' WHERE id = $1`, [user.id]);
      await db.query(`UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
      await db.query(`DELETE FROM manager_agents WHERE manager_id = $1 OR agent_id = $1`, [user.id]);
      await audit(req, 'user.delete', 'user', user.id, { name: user.name, email: user.email, role: user.role }, null, db);
    });
    res.status(204).end();
  })
);

// POST /api/users/:id/reset-password  { password? } — new temporary password
// (admin-chosen or generated), also unlocks the account
router.post(
  '/:id/reset-password',
  requirePermission('users', 'edit'),
  validate(z.object({ password: z.string().max(128).optional() })),
  wrap(async (req, res) => {
    const user = await findUser({ query }, req.params.id);
    if (!user) throw notFound('User');

    if (req.body.password !== undefined) {
      const problem = passwordProblem(req.body.password);
      if (problem) throw badRequest(problem);
    }
    const tempPassword = req.body.password || generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);
    await tx(async db => {
      await db.query(
        `UPDATE users SET password_hash = $2, must_change_password = TRUE, failed_login_count = 0, locked_until = NULL
          WHERE id = $1`,
        [user.id, passwordHash]
      );
      await db.query(`UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
    });
    await audit(req, 'user.reset_password', 'user', user.id);
    res.json({ tempPassword, message: 'Share this temporary password with the user. They must change it on first login.' });
  })
);

// GET /api/users/:id/permissions — toggle grid data for the admin screen
router.get(
  '/:id/permissions',
  requirePermission('users', 'view'),
  wrap(async (req, res) => {
    const user = await findUser({ query }, req.params.id);
    if (!user) throw notFound('User');
    res.json({ data: { userId: user.id, role: user.role, ...(await permissionPayload({ query }, user.id)) } });
  })
);

// PUT /api/users/:id/permissions  { permissions: { leads: { delete: true }, ... } }
router.put(
  '/:id/permissions',
  requirePermission('users', 'edit'),
  validate(z.object({ permissions: matrixSchema })),
  wrap(async (req, res) => {
    const user = await findUser({ query }, req.params.id);
    if (!user) throw notFound('User');
    await tx(db => applyPermissionMatrix(db, user, req.body.permissions, req.user.id));
    await audit(req, 'user.permissions', 'user', user.id, null, req.body.permissions);
    res.json({ data: { userId: user.id, role: user.role, ...(await permissionPayload({ query }, user.id)) } });
  })
);

// POST /api/users/:id/permissions/reset — back to role defaults
router.post(
  '/:id/permissions/reset',
  requirePermission('users', 'edit'),
  wrap(async (req, res) => {
    const user = await findUser({ query }, req.params.id);
    if (!user) throw notFound('User');
    await query(`DELETE FROM user_permission_overrides WHERE user_id = $1`, [user.id]);
    await audit(req, 'user.permissions_reset', 'user', user.id);
    res.json({ data: { userId: user.id, role: user.role, ...(await permissionPayload({ query }, user.id)) } });
  })
);

// PUT /api/users/:id/agents  { agentIds: [...] } — manager's team
router.put(
  '/:id/agents',
  requirePermission('users', 'edit'),
  validate(z.object({ agentIds: z.array(z.string().uuid()).max(500) })),
  wrap(async (req, res) => {
    const user = await tx(async db => {
      const manager = await findUser(db, req.params.id);
      if (!manager) throw notFound('User');
      if (manager.roleKey !== 'manager') throw badRequest('Only managers can have assigned agents.');
      await setManagerAgents(db, manager.id, req.body.agentIds, req.user.id);
      return findUser(db, manager.id);
    });
    await audit(req, 'user.agents', 'user', user.id, null, { agentIds: req.body.agentIds });
    res.json({ data: user });
  })
);

module.exports = router;
