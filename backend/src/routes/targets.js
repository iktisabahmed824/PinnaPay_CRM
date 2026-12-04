const express = require('express');
const { query, tx } = require('../db');
const { conflict, notFound, wrap } = require('../lib/errors');
const { z, text, uuid, validate } = require('../lib/validate');
const { ownerCondition } = require('../lib/rbac');
const { SqlParams, likePattern } = require('../lib/sql');
const { resolveEmployee } = require('../lib/assignment');
const { sendCsv } = require('../lib/csv');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

// Frontend field -> column (js/targets.js record shape)
const METRIC_COLUMNS = {
  leadsTarget: 'leads_target',
  leadsAchieved: 'leads_achieved',
  merchantsTarget: 'merchants_target',
  merchantsAchieved: 'merchants_achieved',
  dealsTarget: 'deals_target',
  dealsAchieved: 'deals_achieved',
  salesValueTarget: 'sales_value_target',
  salesValueAchieved: 'sales_value_achieved',
};

const monthField = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');

// `actual` = what the CRM itself recorded that month, so achieved values
// no longer have to be typed in by hand:
//   leads     -> leads assigned to the person, created that month
//   merchants -> merchants owned by the person, created that month
//   deals     -> their leads moved to "Closed Won" that month
const SELECT = `
  SELECT t.id, t.user_id AS "userId", u.name AS "employeeName", u.employee_code AS "employeeId",
         to_char(t.month, 'YYYY-MM') AS month,
         t.leads_target AS "leadsTarget", t.leads_achieved AS "leadsAchieved",
         t.merchants_target AS "merchantsTarget", t.merchants_achieved AS "merchantsAchieved",
         t.deals_target AS "dealsTarget", t.deals_achieved AS "dealsAchieved",
         t.sales_value_target AS "salesValueTarget", t.sales_value_achieved AS "salesValueAchieved",
         t.remarks, sb.name AS "setBy", t.updated_at AS "updatedAt",
         json_build_object(
           'leads', (SELECT count(*)::int FROM leads l
                      WHERE l.assigned_to = t.user_id AND l.deleted_at IS NULL
                        AND l.created_at >= t.month AND l.created_at < t.month + interval '1 month'),
           'merchants', (SELECT count(*)::int FROM merchants m
                      WHERE m.owner_agent_id = t.user_id AND m.deleted_at IS NULL
                        AND m.created_at >= t.month AND m.created_at < t.month + interval '1 month'),
           'deals', (SELECT count(DISTINCT la.lead_id)::int FROM lead_activities la
                      JOIN leads l ON l.id = la.lead_id AND l.deleted_at IS NULL
                      WHERE l.assigned_to = t.user_id AND la.message LIKE '% to Closed Won'
                        AND la.created_at >= t.month AND la.created_at < t.month + interval '1 month')
         ) AS actual
    FROM targets t
    JOIN users u ON u.id = t.user_id
    LEFT JOIN users sb ON sb.id = t.set_by`;

async function loadTarget(db, ctx, id) {
  if (!z.string().uuid().safeParse(id).success) throw notFound('Target');
  const sql = new SqlParams();
  const { rows } = await db.query(
    `${SELECT} WHERE t.id = ${sql.param(id)} AND ${ownerCondition(ctx, 't.user_id', sql)}`,
    sql.values
  );
  if (!rows[0]) throw notFound('Target');
  return rows[0];
}

async function assertNoDuplicate(db, userId, month, exceptId = null) {
  const { rows } = await db.query(
    `SELECT 1 FROM targets WHERE user_id = $1 AND month = $2::date AND ($3::uuid IS NULL OR id <> $3)`,
    [userId, `${month}-01`, exceptId]
  );
  if (rows.length) throw conflict('This employee already has a target for this month.');
}

const intMetric = z.coerce.number().int('Must be a whole number').min(0).max(1_000_000).optional();
const moneyMetric = z.coerce.number().min(0).max(1_000_000_000).optional();

const targetSchema = z.object({
  userId: uuid(),
  employeeId: text(40),
  month: monthField,
  leadsTarget: intMetric,
  leadsAchieved: intMetric,
  merchantsTarget: intMetric,
  merchantsAchieved: intMetric,
  dealsTarget: intMetric,
  dealsAchieved: intMetric,
  salesValueTarget: moneyMetric,
  salesValueAchieved: moneyMetric,
  remarks: text(1000),
});

const listQuerySchema = z.object({
  month: monthField.optional(),
  search: text(100),
  userId: z.string().uuid().optional(),
});

function listFilters(ctx, q, sql) {
  const where = [ownerCondition(ctx, 't.user_id', sql)];
  if (q.month) where.push(`t.month = ${sql.param(`${q.month}-01`)}::date`);
  if (q.userId) where.push(`t.user_id = ${sql.param(q.userId)}::uuid`);
  if (q.search) {
    const p = sql.param(likePattern(q.search));
    where.push(`(u.name ILIKE ${p} OR u.employee_code ILIKE ${p})`);
  }
  return where.join(' AND ');
}

// GET /api/targets?month=YYYY-MM&search=&userId=
router.get(
  '/',
  requirePermission('targets', 'view'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const sql = new SqlParams();
    const where = listFilters(req.user, req.validQuery, sql);
    const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY t.month DESC, u.name`, sql.values);
    res.json({ data: rows, total: rows.length });
  })
);

// GET /api/targets/export — CSV
router.get(
  '/export',
  requirePermission('targets', 'export'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const sql = new SqlParams();
    const where = listFilters(req.user, req.validQuery, sql);
    const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY t.month DESC, u.name`, sql.values);
    await audit(req, 'target.export', 'target', null, null, { count: rows.length });
    sendCsv(res, 'pinnapay-targets', ['employeeName', 'employeeId', 'month', ...Object.keys(METRIC_COLUMNS), 'remarks'], rows);
  })
);

// GET /api/targets/:id
router.get(
  '/:id',
  requirePermission('targets', 'view'),
  wrap(async (req, res) => {
    res.json({ data: await loadTarget({ query }, req.user, req.params.id) });
  })
);

// POST /api/targets — one target per employee per month
router.post(
  '/',
  requirePermission('targets', 'create'),
  validate(targetSchema),
  wrap(async (req, res) => {
    const b = req.body;
    const target = await tx(async db => {
      const employee = await resolveEmployee(db, req.user, { userId: b.userId, employeeCode: b.employeeId });
      await assertNoDuplicate(db, employee.id, b.month);

      const sql = new SqlParams();
      const columns = ['user_id', 'month', 'remarks', 'set_by'];
      const values = [sql.param(employee.id), `${sql.param(`${b.month}-01`)}::date`, sql.param(b.remarks ?? null), sql.param(req.user.id)];
      for (const [field, column] of Object.entries(METRIC_COLUMNS)) {
        if (b[field] === undefined) continue;
        columns.push(column);
        values.push(sql.param(b[field]));
      }
      const { rows } = await db.query(
        `INSERT INTO targets (${columns.join(', ')}) VALUES (${values.join(', ')}) RETURNING id`,
        sql.values
      );
      return loadTarget(db, req.user, rows[0].id);
    });
    await audit(req, 'target.create', 'target', target.id, null, target);
    res.status(201).json({ data: target });
  })
);

// PATCH /api/targets/:id
router.patch(
  '/:id',
  requirePermission('targets', 'edit'),
  validate(targetSchema.partial()),
  wrap(async (req, res) => {
    const b = req.body;
    const result = await tx(async db => {
      const before = await loadTarget(db, req.user, req.params.id);
      let userId = before.userId;
      if (b.userId !== undefined || b.employeeId !== undefined) {
        userId = (await resolveEmployee(db, req.user, { userId: b.userId, employeeCode: b.employeeId })).id;
      }
      const month = b.month ?? before.month;
      if (userId !== before.userId || month !== before.month) await assertNoDuplicate(db, userId, month, before.id);

      const sql = new SqlParams();
      const sets = [`user_id = ${sql.param(userId)}`, `month = ${sql.param(`${month}-01`)}::date`, `set_by = ${sql.param(req.user.id)}`];
      for (const [field, column] of Object.entries(METRIC_COLUMNS)) {
        if (b[field] !== undefined) sets.push(`${column} = ${sql.param(b[field])}`);
      }
      if (b.remarks !== undefined) sets.push(`remarks = ${sql.param(b.remarks)}`);
      await db.query(`UPDATE targets SET ${sets.join(', ')} WHERE id = ${sql.param(before.id)}`, sql.values);

      const { rows } = await db.query(`${SELECT} WHERE t.id = $1`, [before.id]);
      return { before, after: rows[0] };
    });
    await audit(req, 'target.update', 'target', result.after.id, result.before, result.after);
    res.json({ data: result.after });
  })
);

// DELETE /api/targets/:id
router.delete(
  '/:id',
  requirePermission('targets', 'delete'),
  wrap(async (req, res) => {
    const target = await loadTarget({ query }, req.user, req.params.id);
    await query(`DELETE FROM targets WHERE id = $1`, [target.id]);
    await audit(req, 'target.delete', 'target', target.id, target);
    res.status(204).end();
  })
);

module.exports = router;
