const express = require('express');
const { query } = require('../db');
const { wrap } = require('../lib/errors');
const { z, validate } = require('../lib/validate');
const { can, ownerCondition } = require('../lib/rbac');
const { SqlParams, likePattern } = require('../lib/sql');
const { requirePermission } = require('../middleware/auth');

const dashboardRouter = express.Router();
const searchRouter = express.Router();

const LEAD_STATUSES = [
  'New', 'Assigned', 'Contacted', 'Interested', 'Follow-up', 'Negotiation',
  'Application Submitted', 'Closed Won', 'Closed Lost', 'Not Interested',
];
// Same buckets as the admin dashboard donut; anything else counts as Other.
const LEAD_SOURCES = ['Cold Calling', 'Referral', 'Online Form', 'Trade Show'];

const pct = (n, total) => (total ? Math.round((n / total) * 1000) / 10 : 0);

// GET /api/dashboard?months=6 — every figure is limited to the user's data
// scope (admin: all, manager: own + team, agent: own).
dashboardRouter.get(
  '/',
  requirePermission('dashboard', 'view'),
  validate(z.object({ months: z.coerce.number().int().min(1).max(24).optional() }), 'query'),
  wrap(async (req, res) => {
    const ctx = req.user;
    const months = req.validQuery.months || 6;
    const showApps = can(ctx, 'applications', 'view');

    const s = new SqlParams();
    const leadScope = ownerCondition(ctx, 'l.assigned_to', s);
    const merchantScope = ownerCondition(ctx, 'm.owner_agent_id', s);
    const appScope = ownerCondition(ctx, 'a.agent_id', s);
    const targetScope = ownerCondition(ctx, 't.user_id', s);
    const kpis = (await query(
      `SELECT
         (SELECT count(*)::int FROM leads l WHERE l.deleted_at IS NULL AND ${leadScope}) AS leads,
         (SELECT count(*)::int FROM merchants m WHERE m.deleted_at IS NULL AND ${merchantScope}) AS merchants,
         (SELECT count(*)::int FROM applications a WHERE a.deleted_at IS NULL AND ${appScope}
             AND a.status NOT IN ('Approved', 'Activated', 'Rejected')) AS "openApplications",
         (SELECT COALESCE(sum(t.sales_value_achieved), 0) FROM targets t WHERE ${targetScope}) AS "salesValue",
         (SELECT COALESCE(sum(t.sales_value_achieved), 0) FROM targets t WHERE ${targetScope}
             AND t.month = date_trunc('month', CURRENT_DATE)::date) AS "salesValueThisMonth"`,
      s.values
    )).rows[0];
    if (!showApps) kpis.openApplications = null;

    const ls = new SqlParams();
    const leadWhere = `l.deleted_at IS NULL AND ${ownerCondition(ctx, 'l.assigned_to', ls)}`;
    const [statusRows, sourceRows, trendRows] = await Promise.all([
      query(`SELECT l.status, count(*)::int AS n FROM leads l WHERE ${leadWhere} GROUP BY l.status`, ls.values),
      query(`SELECT COALESCE(l.source, 'Other') AS source, count(*)::int AS n FROM leads l WHERE ${leadWhere} GROUP BY 1`, ls.values),
      query(
        `SELECT to_char(mo, 'YYYY-MM') AS month, to_char(mo, 'Mon') AS label,
                (SELECT count(*)::int FROM leads l WHERE ${leadWhere}
                    AND l.created_at >= mo AND l.created_at < mo + interval '1 month') AS count
           FROM generate_series(date_trunc('month', CURRENT_DATE) - make_interval(months => ${Number(months) - 1}),
                                date_trunc('month', CURRENT_DATE), interval '1 month') AS mo
          ORDER BY mo`,
        ls.values
      ),
    ]);

    const totalLeads = kpis.leads;
    const byStatus = Object.fromEntries(statusRows.rows.map(r => [r.status, r.n]));
    const leadStatus = LEAD_STATUSES.map(status => ({ status, count: byStatus[status] || 0, percent: pct(byStatus[status] || 0, totalLeads) }));

    const sourceCounts = Object.fromEntries([...LEAD_SOURCES, 'Other'].map(src => [src, 0]));
    for (const row of sourceRows.rows) {
      const key = LEAD_SOURCES.includes(row.source) ? row.source : 'Other';
      sourceCounts[key] += row.n;
    }
    const leadSources = Object.entries(sourceCounts).map(([source, count]) => ({ source, count, percent: pct(count, totalLeads) }));

    // Agents/managers in scope: leads, closed won, merchants, this month's target.
    const ps = new SqlParams();
    const people = await query(
      `SELECT u.id AS "userId", u.name, r.name AS role, u.email,
              (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id AND l.deleted_at IS NULL) AS leads,
              (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id AND l.deleted_at IS NULL AND l.status = 'Closed Won') AS "closedWon",
              (SELECT count(*)::int FROM merchants m WHERE m.owner_agent_id = u.id AND m.deleted_at IS NULL) AS merchants,
              COALESCE((SELECT sum(t.sales_value_achieved) FROM targets t WHERE t.user_id = u.id), 0) AS "salesValue",
              t.deals_target AS "dealsTarget", t.deals_achieved AS "dealsAchieved",
              t.leads_target AS "leadsTarget", t.leads_achieved AS "leadsAchieved"
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN targets t ON t.user_id = u.id AND t.month = date_trunc('month', CURRENT_DATE)::date
        WHERE u.deleted_at IS NULL AND u.status = 'Active' AND r.key IN ('agent', 'manager')
          AND ${ownerCondition(ctx, 'u.id', ps)}
        ORDER BY leads DESC, u.name`,
      ps.values
    );
    const agentPerformance = people.rows.map(p => {
      const target = p.dealsTarget || p.leadsTarget || 0;
      const achieved = p.dealsTarget ? p.dealsAchieved : p.leadsAchieved || 0;
      return { ...p, targetPercent: target ? Math.round((achieved / target) * 100) : null };
    });

    // Follow-ups due in the next 7 days (overdue ones included), recent lead
    // activity, and the signed-in user's own target this month — the agent
    // and manager dashboards' "my work" panels.
    const fs = new SqlParams();
    const as = new SqlParams();
    const [followups, activity, myTarget] = await Promise.all([
      query(
        `SELECT f.id, f.due_at AS at, f.note, (f.due_at < now()) AS overdue,
                l.id AS "leadId", l.code AS "leadCode", l.business_name AS business, l.phone, a.name AS agent
           FROM lead_followups f
           JOIN leads l ON l.id = f.lead_id AND l.deleted_at IS NULL
           LEFT JOIN users a ON a.id = l.assigned_to
          WHERE NOT f.is_done AND f.due_at < now() + interval '7 days'
            AND ${ownerCondition(ctx, 'l.assigned_to', fs)}
          ORDER BY f.due_at LIMIT 10`,
        fs.values
      ),
      query(
        `SELECT la.message AS text, la.created_at AS at, u.name AS "by",
                l.id AS "leadId", l.code AS "leadCode", l.business_name AS business
           FROM lead_activities la
           JOIN leads l ON l.id = la.lead_id AND l.deleted_at IS NULL
           LEFT JOIN users u ON u.id = la.user_id
          WHERE ${ownerCondition(ctx, 'l.assigned_to', as)}
          ORDER BY la.created_at DESC LIMIT 10`,
        as.values
      ),
      query(
        `SELECT leads_target AS "leadsTarget", leads_achieved AS "leadsAchieved",
                merchants_target AS "merchantsTarget", merchants_achieved AS "merchantsAchieved",
                deals_target AS "dealsTarget", deals_achieved AS "dealsAchieved",
                sales_value_target AS "salesValueTarget", sales_value_achieved AS "salesValueAchieved"
           FROM targets WHERE user_id = $1 AND month = date_trunc('month', CURRENT_DATE)::date`,
        [ctx.id]
      ),
    ]);

    const body = {
      kpis,
      leadStatus,
      leadSources,
      leadTrend: trendRows.rows,
      agentPerformance: agentPerformance.slice(0, 5),
      upcomingFollowups: followups.rows,
      recentActivity: activity.rows,
      myTarget: myTarget.rows[0] || null,
    };
    // manager dashboard: their team
    if (ctx.roleKey === 'manager') {
      body.team = {
        agentsCount: ctx.agentIds.length,
        agents: agentPerformance.filter(p => ctx.agentIds.includes(p.userId)),
      };
    }
    res.json(body);
  })
);

// GET /api/search?q= — topbar search across the modules the user can open
searchRouter.get(
  '/',
  validate(z.object({ q: z.string().trim().min(2, 'Type at least 2 characters').max(100) }), 'query'),
  wrap(async (req, res) => {
    const ctx = req.user;
    const term = likePattern(req.validQuery.q);
    const results = { leads: [], merchants: [], applications: [] };

    if (can(ctx, 'leads', 'view')) {
      const s = new SqlParams();
      const p = s.param(term);
      results.leads = (await query(
        `SELECT l.id, l.code, l.business_name AS business, l.contact_name AS contact, l.phone, l.status
           FROM leads l
          WHERE l.deleted_at IS NULL AND ${ownerCondition(ctx, 'l.assigned_to', s)}
            AND (l.business_name ILIKE ${p} OR l.contact_name ILIKE ${p} OR l.phone ILIKE ${p}
                 OR l.email::text ILIKE ${p} OR l.code ILIKE ${p})
          ORDER BY l.created_at DESC LIMIT 5`,
        s.values
      )).rows;
    }
    if (can(ctx, 'merchants', 'view')) {
      const s = new SqlParams();
      const p = s.param(term);
      results.merchants = (await query(
        `SELECT m.id, m.code, m.business_name AS business, m.owner_name AS owner, m.phone, m.status
           FROM merchants m
          WHERE m.deleted_at IS NULL AND ${ownerCondition(ctx, 'm.owner_agent_id', s)}
            AND (m.business_name ILIKE ${p} OR m.owner_name ILIKE ${p} OR m.phone ILIKE ${p}
                 OR m.email::text ILIKE ${p} OR m.code ILIKE ${p} OR m.mid ILIKE ${p})
          ORDER BY m.created_at DESC LIMIT 5`,
        s.values
      )).rows;
    }
    if (can(ctx, 'applications', 'view')) {
      const s = new SqlParams();
      const p = s.param(term);
      results.applications = (await query(
        `SELECT a.id, a.code, a.business_name AS business, a.owner_name AS owner, a.status
           FROM applications a
          WHERE a.deleted_at IS NULL AND ${ownerCondition(ctx, 'a.agent_id', s)}
            AND (a.business_name ILIKE ${p} OR a.owner_name ILIKE ${p} OR a.code ILIKE ${p})
          ORDER BY a.created_at DESC LIMIT 5`,
        s.values
      )).rows;
    }
    res.json(results);
  })
);

module.exports = { dashboardRouter, searchRouter };
