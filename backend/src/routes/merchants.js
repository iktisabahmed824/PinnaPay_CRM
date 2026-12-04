const express = require('express');
const { query, tx } = require('../db');
const { badRequest, conflict, notFound, wrap } = require('../lib/errors');
const { z, text, requiredText, number, email, uuid, oneOf, validate } = require('../lib/validate');
const { ownerCondition } = require('../lib/rbac');
const { SqlParams, likePattern } = require('../lib/sql');
const { resolveAssignee, defaultOwner } = require('../lib/assignment');
const { sendCsv } = require('../lib/csv');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

const STATUSES = ['Active', 'Pending', 'Inactive', 'Suspended', 'Closed'];

// API field (same as frontend merchant object) -> DB column
const FIELD_COLUMNS = {
  business: 'business_name',
  owner: 'owner_name',
  phone: 'phone',
  email: 'email',
  category: 'category',
  address: 'address',
  provider: 'current_provider',
  processor: 'processor',
  rate: 'rate',
  volume: 'monthly_volume',
  ticket: 'avg_ticket',
  mid: 'mid',
  status: 'status',
};

const MERCHANT_SELECT = `
  SELECT m.id, m.code, m.business_name AS business, m.owner_name AS owner, m.phone, m.email,
         m.category, m.address, m.current_provider AS provider, m.processor, m.rate,
         m.monthly_volume AS volume, m.avg_ticket AS ticket, m.mid, m.status,
         m.owner_agent_id AS "agentId", a.name AS agent,
         m.lead_id AS "leadId", l.code AS "leadCode",
         (SELECT COALESCE(sum(da.quantity), 0)::int FROM device_allocations da
            JOIN device_models dm ON dm.id = da.device_model_id AND dm.deleted_at IS NULL
           WHERE da.merchant_id = m.id) AS "deviceUnits",
         m.created_at::date::text AS created, m.created_at AS "createdAt", m.updated_at AS updated
    FROM merchants m
    LEFT JOIN users a ON a.id = m.owner_agent_id
    LEFT JOIN leads l ON l.id = m.lead_id`;

const merchantFields = {
  business: requiredText(200),
  owner: text(150),
  phone: text(40),
  email: email(),
  category: text(80),
  address: text(500),
  provider: text(150),
  processor: text(150),
  rate: number({ min: 0, max: 100 }),
  volume: number({ min: 0 }),
  ticket: number({ min: 0 }),
  mid: text(100),
  status: oneOf(STATUSES),
  agentId: uuid(),
};

const createSchema = z.object({
  ...merchantFields,
  business: requiredText(200).optional(), // may come from the lead
  leadId: uuid(),
  note: text(4000),
});

const updateSchema = z.object({
  ...merchantFields,
  business: requiredText(200).optional(),
});

async function loadMerchant(db, ctx, id) {
  if (!z.string().uuid().safeParse(id).success) throw notFound('Merchant');
  const sql = new SqlParams();
  const { rows } = await db.query(
    `${MERCHANT_SELECT} WHERE m.id = ${sql.param(id)} AND m.deleted_at IS NULL
       AND ${ownerCondition(ctx, 'm.owner_agent_id', sql)}`,
    sql.values
  );
  if (!rows[0]) throw notFound('Merchant');
  return rows[0];
}

async function logActivity(db, merchantId, userId, message) {
  await db.query(
    `INSERT INTO merchant_activities (merchant_id, user_id, message) VALUES ($1, $2, $3)`,
    [merchantId, userId, message]
  );
}

// Fields to copy from a lead when it becomes a merchant (only if not sent).
async function leadDefaults(db, ctx, leadId) {
  const sql = new SqlParams();
  const { rows } = await db.query(
    `SELECT l.id, l.code, l.business_name, l.contact_name, l.phone, l.email, l.category,
            concat_ws(', ', NULLIF(l.city, ''), NULLIF(l.state, ''), NULLIF(l.country, '')) AS address,
            l.current_provider, l.offered_rate, l.monthly_volume, l.assigned_to, l.converted_merchant_id
       FROM leads l
      WHERE l.id = ${sql.param(leadId)} AND l.deleted_at IS NULL
        AND ${ownerCondition(ctx, 'l.assigned_to', sql)}
      FOR UPDATE OF l`,
    sql.values
  );
  const lead = rows[0];
  if (!lead) throw notFound('Lead');
  if (lead.converted_merchant_id) throw conflict('This lead has already been converted to a merchant.');
  return {
    lead,
    defaults: {
      business: lead.business_name,
      owner: lead.contact_name,
      phone: lead.phone,
      email: lead.email,
      category: lead.category,
      address: lead.address || null,
      provider: lead.current_provider,
      rate: lead.offered_rate,
      volume: lead.monthly_volume,
      agentId: lead.assigned_to,
    },
  };
}

function listFilters(ctx, q, sql) {
  const where = ['m.deleted_at IS NULL', ownerCondition(ctx, 'm.owner_agent_id', sql)];
  if (q.search) {
    const p = sql.param(likePattern(q.search));
    where.push(`(m.business_name ILIKE ${p} OR m.owner_name ILIKE ${p} OR m.phone ILIKE ${p}
                 OR m.email::text ILIKE ${p} OR m.code ILIKE ${p} OR m.mid ILIKE ${p})`);
  }
  if (q.status) where.push(`m.status = ${sql.param(q.status)}`);
  if (q.category) where.push(`m.category = ${sql.param(q.category)}`);
  if (q.agentId === 'unassigned') where.push('m.owner_agent_id IS NULL');
  else if (q.agentId) where.push(`m.owner_agent_id = ${sql.param(q.agentId)}::uuid`);
  return where.join(' AND ');
}

const listQuerySchema = z.object({
  search: text(100),
  status: oneOf(STATUSES),
  category: text(80),
  agentId: z.union([z.literal('unassigned'), z.string().uuid()]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

// GET /api/merchants?search=&status=&category=&agentId=&page=&pageSize=
router.get(
  '/',
  requirePermission('merchants', 'view'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const q = req.validQuery;
    const page = q.page || 1;
    const pageSize = q.pageSize || 50;
    const sql = new SqlParams();
    const where = listFilters(req.user, q, sql);

    const [list, stats] = await Promise.all([
      query(
        `SELECT *, count(*) OVER()::int AS _total FROM (${MERCHANT_SELECT} WHERE ${where}) t
          ORDER BY "createdAt" DESC
          LIMIT ${sql.param(pageSize)} OFFSET ${sql.param((page - 1) * pageSize)}`,
        sql.values
      ),
      (() => {
        const s = new SqlParams();
        return query(
          `SELECT status, count(*)::int AS n FROM merchants m
            WHERE m.deleted_at IS NULL AND ${ownerCondition(req.user, 'm.owner_agent_id', s)}
            GROUP BY status`,
          s.values
        );
      })(),
    ]);

    const total = list.rows[0]?._total ?? 0;
    list.rows.forEach(row => delete row._total);
    const byStatus = Object.fromEntries(STATUSES.map(st => [st, 0]));
    stats.rows.forEach(row => { byStatus[row.status] = row.n; });
    res.json({ data: list.rows, total, page, pageSize, stats: byStatus });
  })
);

// GET /api/merchants/export — CSV
router.get(
  '/export',
  requirePermission('merchants', 'export'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const sql = new SqlParams();
    const where = listFilters(req.user, req.validQuery, sql);
    const { rows } = await query(`SELECT * FROM (${MERCHANT_SELECT} WHERE ${where}) t ORDER BY "createdAt" DESC`, sql.values);
    await audit(req, 'merchant.export', 'merchant', null, null, { count: rows.length });
    sendCsv(res, 'pinnapay-merchants',
      ['code', 'business', 'owner', 'phone', 'email', 'category', 'address', 'provider', 'processor',
        'rate', 'volume', 'ticket', 'mid', 'agent', 'status', 'deviceUnits', 'leadCode', 'created'],
      rows);
  })
);

// GET /api/merchants/:id — merchant + notesHistory + activityHistory + devices
router.get(
  '/:id',
  requirePermission('merchants', 'view'),
  wrap(async (req, res) => {
    const merchant = await loadMerchant({ query }, req.user, req.params.id);
    const [notes, activity, devices] = await Promise.all([
      query(`SELECT n.id, n.body AS text, n.created_at AS at, u.name AS "by"
               FROM merchant_notes n LEFT JOIN users u ON u.id = n.created_by
              WHERE n.merchant_id = $1 ORDER BY n.created_at DESC`, [merchant.id]),
      query(`SELECT a.id, a.message, a.created_at AS at, u.name AS "by"
               FROM merchant_activities a LEFT JOIN users u ON u.id = a.user_id
              WHERE a.merchant_id = $1 ORDER BY a.created_at DESC`, [merchant.id]),
      query(`SELECT dm.id AS "deviceId", dm.name, dm.model, dm.type, dm.image_url AS "imageUrl",
                    da.quantity, da.allocated_at AS "allocatedAt"
               FROM device_allocations da JOIN device_models dm ON dm.id = da.device_model_id
              WHERE da.merchant_id = $1 AND dm.deleted_at IS NULL ORDER BY dm.name`, [merchant.id]),
    ]);
    res.json({
      data: { ...merchant, notesHistory: notes.rows, activityHistory: activity.rows, devices: devices.rows },
    });
  })
);

// POST /api/merchants — optionally from a lead: { leadId } copies its details
router.post(
  '/',
  requirePermission('merchants', 'create'),
  validate(createSchema),
  wrap(async (req, res) => {
    const merchant = await tx(async db => {
      let body = req.body;
      let lead = null;
      if (body.leadId) {
        const fromLead = await leadDefaults(db, req.user, body.leadId);
        lead = fromLead.lead;
        const merged = { ...fromLead.defaults };
        // a field sent empty ('' -> null) keeps the lead's value
        for (const [key, value] of Object.entries(body)) if (value !== undefined && value !== null) merged[key] = value;
        body = merged;
      }
      if (!body.business) throw badRequest('Business name is required.', [{ field: 'business', message: 'Required' }]);

      const owner = await resolveAssignee(db, req.user, body.agentId, defaultOwner(req.user), 'merchants');

      const sql = new SqlParams();
      const columns = [];
      const values = [];
      for (const [field, column] of Object.entries(FIELD_COLUMNS)) {
        if (body[field] !== undefined && body[field] !== null) {
          columns.push(column);
          values.push(sql.param(body[field]));
        }
      }
      columns.push('owner_agent_id', 'lead_id', 'created_by');
      values.push(sql.param(owner.id), sql.param(lead?.id ?? null), sql.param(req.user.id));

      const { rows } = await db.query(
        `INSERT INTO merchants (${columns.join(', ')}) VALUES (${values.join(', ')}) RETURNING id, code`,
        sql.values
      );
      const { id, code } = rows[0];

      await logActivity(db, id, req.user.id, lead ? `Merchant created from lead ${lead.code}` : 'Merchant created');
      if (body.note) {
        await db.query(`INSERT INTO merchant_notes (merchant_id, body, created_by) VALUES ($1, $2, $3)`, [id, body.note, req.user.id]);
      }
      if (lead) {
        await db.query(`UPDATE leads SET converted_merchant_id = $2 WHERE id = $1`, [lead.id, id]);
        await db.query(
          `INSERT INTO lead_activities (lead_id, user_id, message) VALUES ($1, $2, $3)`,
          [lead.id, req.user.id, `Converted to merchant ${code}`]
        );
      }
      return loadMerchant(db, req.user, id);
    });

    await audit(req, 'merchant.create', 'merchant', merchant.id, null, { code: merchant.code, business: merchant.business, leadId: merchant.leadId });
    res.status(201).json({ data: merchant });
  })
);

// PATCH /api/merchants/:id
router.patch(
  '/:id',
  requirePermission('merchants', 'edit'),
  validate(updateSchema),
  wrap(async (req, res) => {
    const body = req.body;
    const result = await tx(async db => {
      const before = await loadMerchant(db, req.user, req.params.id);

      const sql = new SqlParams();
      const sets = [];
      for (const [field, column] of Object.entries(FIELD_COLUMNS)) {
        if (body[field] === undefined) continue;
        if (field === 'status' && body.status === null) continue;
        sets.push(`${column} = ${sql.param(body[field])}`);
      }
      let owner = null;
      if (body.agentId !== undefined && body.agentId !== before.agentId) {
        owner = await resolveAssignee(db, req.user, body.agentId, before.agentId, 'merchants');
        sets.push(`owner_agent_id = ${sql.param(owner.id)}`);
      }
      if (sets.length) {
        await db.query(`UPDATE merchants SET ${sets.join(', ')} WHERE id = ${sql.param(before.id)}`, sql.values);
      }

      const statusChanged = body.status && body.status !== before.status;
      if (statusChanged) await logActivity(db, before.id, req.user.id, `Status changed from ${before.status} to ${body.status}`);
      if (owner) await logActivity(db, before.id, req.user.id, owner.id ? `Assigned to ${owner.name}` : 'Unassigned');
      if (sets.length && !statusChanged && !owner) await logActivity(db, before.id, req.user.id, 'Merchant updated');

      const { rows } = await db.query(`${MERCHANT_SELECT} WHERE m.id = $1`, [before.id]);
      return { before, after: rows[0] };
    });

    await audit(req, 'merchant.update', 'merchant', result.after.id, result.before, result.after);
    res.json({ data: result.after });
  })
);

// DELETE /api/merchants/:id — soft delete; its device allocations are released
router.delete(
  '/:id',
  requirePermission('merchants', 'delete'),
  wrap(async (req, res) => {
    await tx(async db => {
      const merchant = await loadMerchant(db, req.user, req.params.id);
      await db.query(`UPDATE merchants SET deleted_at = now() WHERE id = $1`, [merchant.id]);
      await db.query(`DELETE FROM device_allocations WHERE merchant_id = $1`, [merchant.id]);
      await audit(req, 'merchant.delete', 'merchant', merchant.id, { code: merchant.code, business: merchant.business }, null, db);
    });
    res.status(204).end();
  })
);

// POST /api/merchants/:id/notes  { text }
router.post(
  '/:id/notes',
  requirePermission('merchants', 'edit'),
  validate(z.object({ text: requiredText(4000) })),
  wrap(async (req, res) => {
    const note = await tx(async db => {
      const merchant = await loadMerchant(db, req.user, req.params.id);
      const { rows } = await db.query(
        `INSERT INTO merchant_notes (merchant_id, body, created_by) VALUES ($1, $2, $3)
         RETURNING id, body AS text, created_at AS at`,
        [merchant.id, req.body.text, req.user.id]
      );
      await logActivity(db, merchant.id, req.user.id, 'Merchant note added');
      return { ...rows[0], by: req.user.name };
    });
    res.status(201).json({ data: note });
  })
);

module.exports = router;
