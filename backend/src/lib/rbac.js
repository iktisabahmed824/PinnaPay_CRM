const { query } = require('../db');

// Same keys/order as the frontend (js/users.js, js/permissions.js)
const MODULES = [
  'dashboard', 'leads', 'merchants', 'devices', 'applications', 'attendance',
  'dialpad', 'targets', 'announcements', 'chat', 'reports', 'users', 'settings',
  'password', // only "edit": may change their own password (migration 002)
];
const ACTIONS = ['view', 'create', 'edit', 'delete', 'export'];

function emptyMatrix() {
  const matrix = {};
  for (const module of MODULES) {
    matrix[module] = {};
    for (const action of ACTIONS) matrix[module][action] = false;
  }
  return matrix;
}

// rows from user_effective_permissions -> { leads: { view: true, ... }, ... }
function rowsToMatrix(rows, field = 'is_granted') {
  const matrix = emptyMatrix();
  for (const row of rows) {
    if (matrix[row.module]) matrix[row.module][row.action] = row[field] === true;
  }
  return matrix;
}

async function loadPermissionRows(db, userId) {
  const { rows } = await db.query(
    `SELECT module, action, is_granted, role_default, is_overridden, is_admin_only
       FROM user_effective_permissions WHERE user_id = $1`,
    [userId]
  );
  return rows;
}

// Everything a request needs to know about the signed-in user.
// Returns null when the account no longer exists or is not active.
async function loadAuthContext(userId, db = { query }) {
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.email, u.status, u.must_change_password, u.permissions_version,
            r.key AS role_key, r.name AS role_name, r.data_scope
       FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = $1 AND u.deleted_at IS NULL`,
    [userId]
  );
  const user = rows[0];
  if (!user || user.status !== 'Active') return null;

  const permissionRows = await loadPermissionRows(db, userId);

  let agentIds = [];
  if (user.role_key === 'manager') {
    const agents = await db.query(
      `SELECT ma.agent_id FROM manager_agents ma
         JOIN users a ON a.id = ma.agent_id
        WHERE ma.manager_id = $1 AND a.deleted_at IS NULL`,
      [userId]
    );
    agentIds = agents.rows.map(row => row.agent_id);
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role_name,
    roleKey: user.role_key,
    scope: user.data_scope,
    mustChangePassword: user.must_change_password,
    permissionsVersion: user.permissions_version,
    permissions: rowsToMatrix(permissionRows),
    agentIds,
  };
}

function can(ctx, module, action) {
  if (!ctx) return false;
  if (ctx.roleKey === 'admin') return true;
  return ctx.permissions?.[module]?.[action] === true;
}

// User ids whose records this user may see; null = no restriction (admin).
function visibleOwnerIds(ctx) {
  if (ctx.scope === 'all') return null;
  if (ctx.scope === 'team') return [ctx.id, ...ctx.agentIds];
  return [ctx.id];
}

// SQL condition limiting rows to the user's data scope.
function ownerCondition(ctx, column, sql) {
  const ids = visibleOwnerIds(ctx);
  if (ids === null) return 'TRUE';
  return `${column} = ANY(${sql.param(ids)}::uuid[])`;
}

function canSeeOwner(ctx, ownerId) {
  const ids = visibleOwnerIds(ctx);
  return ids === null || (ownerId !== null && ids.includes(ownerId));
}

module.exports = {
  MODULES, ACTIONS, emptyMatrix, rowsToMatrix, loadPermissionRows,
  loadAuthContext, can, visibleOwnerIds, ownerCondition, canSeeOwner,
};
