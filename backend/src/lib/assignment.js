const { badRequest, forbidden } = require('./errors');
const { canSeeOwner } = require('./rbac');

// Who may own a record (lead, merchant, application):
//   admin   -> any active manager/agent, or nobody
//   manager -> themself or one of their agents
//   agent   -> only themself
// `requested` undefined = keep `fallback`.
async function resolveAssignee(db, ctx, requested, fallback, what = 'records') {
  const target = requested === undefined ? fallback : requested;
  if (target === null || target === undefined) {
    if (ctx.roleKey !== 'admin') throw forbidden(`Only an admin can leave ${what} unassigned.`);
    return { id: null, name: null };
  }
  if (!canSeeOwner(ctx, target)) {
    throw forbidden(ctx.roleKey === 'agent'
      ? `Agents can only keep ${what} assigned to themselves.`
      : `You can only assign ${what} to yourself or your team agents.`);
  }
  const { rows } = await db.query(
    `SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = $1 AND u.deleted_at IS NULL AND u.status = 'Active' AND r.key IN ('manager', 'agent')`,
    [target]
  );
  if (!rows[0]) throw badRequest(`${what[0].toUpperCase()}${what.slice(1)} can only be assigned to an active manager or agent.`);
  return rows[0];
}

// The employee an attendance/target record is about. Accepts the user id or
// the employee code (what the frontend form calls "Employee ID").
// The caller must be able to see that person (own / team / all).
async function resolveEmployee(db, ctx, { userId, employeeCode }) {
  if (!userId && !employeeCode) throw badRequest('Choose an employee.', [{ field: 'userId', message: 'Required' }]);
  const { rows } = await db.query(
    `SELECT id, name, employee_code FROM users
      WHERE deleted_at IS NULL
        AND (($1::uuid IS NOT NULL AND id = $1::uuid) OR ($1::uuid IS NULL AND lower(employee_code) = lower($2)))`,
    [userId || null, employeeCode || null]
  );
  const user = rows[0];
  if (!user) throw badRequest('Employee not found.');
  if (!canSeeOwner(ctx, user.id)) throw forbidden('You can only manage records for yourself or your team.');
  return user;
}

// Default owner when creating: admins create unassigned, others own it.
function defaultOwner(ctx) {
  return ctx.roleKey === 'admin' ? null : ctx.id;
}

module.exports = { resolveAssignee, resolveEmployee, defaultOwner };
