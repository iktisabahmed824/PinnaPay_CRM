const express = require('express');
const { query } = require('../db');
const { forbidden, wrap } = require('../lib/errors');
const { z, validate } = require('../lib/validate');
const { can, ownerCondition, canSeeOwner } = require('../lib/rbac');
const { SqlParams } = require('../lib/sql');
const { gridToCsv, sendCsvText } = require('../lib/csv');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

// Report period, same choices as the frontend Reports page.
// userId: one person's report (admin: anyone; manager: self or a team agent)
const periodSchema = z.object({
  period: z.enum(['all', 'today', '7', '30', '90', '365']).optional(),
  userId: z.string().uuid().optional(),
});

async function reportPerson(ctx, userId) {
  if (!userId) return null;
  if (!canSeeOwner(ctx, userId)) throw forbidden('You can only see reports for yourself or your team.');
  const { rows } = await query(
    `SELECT u.id, u.name, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = $1 AND u.deleted_at IS NULL`,
    [userId]
  );
  if (!rows[0]) throw forbidden('You can only see reports for yourself or your team.');
  return rows[0];
}

function periodCondition(period, column) {
  if (!period || period === 'all') return 'TRUE';
  if (period === 'today') return `${column}::date = CURRENT_DATE`;
  return `${column} >= CURRENT_DATE - ${Number(period)}`;
}

const pct = (n, total) => (total ? Math.round((n / total) * 1000) / 10 : 0);

async function buildReport(ctx, period, userId) {
  const showApps = can(ctx, 'applications', 'view');
  const person = await reportPerson(ctx, userId);
  // everyone the user may see, or just the chosen person
  const scope = (column, sql) => (person ? `${column} = ${sql.param(person.id)}::uuid` : ownerCondition(ctx, column, sql));

  const ls = new SqlParams();
  const leadWhere = `l.deleted_at IS NULL AND ${scope('l.assigned_to', ls)} AND ${periodCondition(period, 'l.created_at')}`;
  const ms = new SqlParams();
  const merchantWhere = `m.deleted_at IS NULL AND ${scope('m.owner_agent_id', ms)} AND ${periodCondition(period, 'm.created_at')}`;
  const as = new SqlParams();
  const appWhere = `a.deleted_at IS NULL AND ${scope('a.agent_id', as)} AND ${periodCondition(period, 'a.created_at')}`;

  const [leadStatus, merchants, apps, agents] = await Promise.all([
    query(`SELECT l.status, count(*)::int AS count FROM leads l WHERE ${leadWhere} GROUP BY l.status ORDER BY count DESC, l.status`, ls.values),
    query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE m.status = 'Active')::int AS active
         FROM merchants m WHERE ${merchantWhere}`,
      ms.values
    ),
    showApps
      ? query(`SELECT a.status, count(*)::int AS count FROM applications a WHERE ${appWhere} GROUP BY a.status ORDER BY count DESC, a.status`, as.values)
      : Promise.resolve({ rows: null }),
    query(
      `SELECT u.id AS "userId", u.name, count(*)::int AS total,
              count(*) FILTER (WHERE l.status = 'Closed Won')::int AS converted
         FROM leads l JOIN users u ON u.id = l.assigned_to
        WHERE ${leadWhere}
        GROUP BY u.id, u.name
        ORDER BY converted DESC, total DESC, u.name`,
      ls.values
    ),
  ]);

  const totalLeads = leadStatus.rows.reduce((sum, r) => sum + r.count, 0);
  const converted = leadStatus.rows.find(r => r.status === 'Closed Won')?.count || 0;
  const totalApps = apps.rows ? apps.rows.reduce((sum, r) => sum + r.count, 0) : null;
  const m = merchants.rows[0];

  return {
    period: period || 'all',
    person,
    kpis: {
      leads: totalLeads,
      merchants: m.total,
      applications: totalApps,
      conversionRate: pct(converted, totalLeads),
    },
    leadStatus: leadStatus.rows.map(r => ({ ...r, percent: pct(r.count, totalLeads) })),
    applicationStatus: apps.rows ? apps.rows.map(r => ({ ...r, percent: pct(r.count, totalApps) })) : null,
    merchants: { total: m.total, active: m.active, other: m.total - m.active },
    agents: agents.rows.map(a => ({ ...a, rate: pct(a.converted, a.total) })),
  };
}

// GET /api/reports?period=all|today|7|30|90|365
router.get(
  '/',
  requirePermission('reports', 'view'),
  validate(periodSchema, 'query'),
  wrap(async (req, res) => {
    res.json(await buildReport(req.user, req.validQuery.period, req.validQuery.userId));
  })
);

// GET /api/reports/export?period= — same sections as the frontend CSV
router.get(
  '/export',
  requirePermission('reports', 'export'),
  validate(periodSchema, 'query'),
  wrap(async (req, res) => {
    const r = await buildReport(req.user, req.validQuery.period, req.validQuery.userId);
    const grid = [
      ['PINNAPAY CRM REPORT'],
      ['Generated', new Date().toISOString()],
      ['Period', r.period],
      ...(r.person ? [['Report For', `${r.person.name} (${r.person.role})`]] : []),
      [],
      ['OVERVIEW'],
      ['Metric', 'Value'],
      ['Total Leads', r.kpis.leads],
      ['Total Merchants', r.kpis.merchants],
      ...(r.kpis.applications !== null ? [['Total Applications', r.kpis.applications]] : []),
      ['Conversion Rate', `${r.kpis.conversionRate}%`],
      [],
      ['LEAD STATUS'],
      ['Status', 'Count'],
      ...r.leadStatus.map(s => [s.status, s.count]),
    ];
    if (r.applicationStatus) {
      grid.push([], ['APPLICATION STATUS'], ['Status', 'Count'], ...r.applicationStatus.map(s => [s.status, s.count]));
    }
    grid.push(
      [], ['MERCHANTS'], ['Total', r.merchants.total], ['Active', r.merchants.active], ['Other', r.merchants.other],
      [], ['AGENT PERFORMANCE'], ['Agent', 'Leads', 'Converted', 'Conversion Rate'],
      ...r.agents.map(a => [a.name, a.total, a.converted, `${a.rate}%`])
    );
    await audit(req, 'report.export', 'report', null, null, { period: r.period, userId: r.person?.id || null });
    const file = r.person ? `PinnaPay_Report_${r.person.name.replace(/[^A-Za-z0-9]+/g, '_')}` : 'PinnaPay_Report';
    sendCsvText(res, file, gridToCsv(grid));
  })
);

module.exports = router;
