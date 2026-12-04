const express = require('express');
const { query, tx } = require('../db');
const { badRequest, conflict, notFound, wrap } = require('../lib/errors');
const { z, text, requiredText, number, integer, email, uuid, oneOf, validate } = require('../lib/validate');
const { ownerCondition } = require('../lib/rbac');
const { SqlParams, likePattern } = require('../lib/sql');
const { resolveAssignee, defaultOwner } = require('../lib/assignment');
const { sendCsv } = require('../lib/csv');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

const STATUSES = ['Draft', 'Submitted', 'Under Review', 'Pending Documents', 'Approved', 'Rejected', 'Activated'];
// Same checklist as the frontend application form
const DOCUMENTS = ['Business License', 'Owner ID', 'Bank Statement', 'Voided Check', 'Processing Statement', 'Other Documents'];

const FIELD_COLUMNS = {
  business: 'business_name',
  owner: 'owner_name',
  phone: 'phone',
  email: 'email',
  category: 'category',
  address: 'address',
  notes: 'notes',
  date: 'application_date',
  status: 'status',
  quantity: 'quantity',
  lease: 'lease',
  rate: 'rate',
  transactionFee: 'transaction_fee',
  surcharge: 'surcharge',
  documents: 'documents',
};

const APP_SELECT = `
  SELECT a.id, a.code, a.business_name AS business, a.owner_name AS owner, a.phone, a.email,
         a.category, a.address, a.notes, a.application_date::text AS date, a.status,
         a.agent_id AS "agentId", u.name AS agent,
         a.device_model_id AS "deviceId", dm.name AS device, a.quantity, a.lease, a.rate,
         a.transaction_fee AS "transactionFee", a.surcharge, a.documents,
         a.lead_id AS "leadId", l.code AS "leadCode", a.merchant_id AS "merchantId", m.code AS "merchantCode",
         a.created_at AS "createdAt", a.updated_at AS "updatedAt"
    FROM applications a
    LEFT JOIN users u ON u.id = a.agent_id
    LEFT JOIN device_models dm ON dm.id = a.device_model_id
    LEFT JOIN leads l ON l.id = a.lead_id
    LEFT JOIN merchants m ON m.id = a.merchant_id`;

const fields = {
  code: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().max(40).regex(/^[A-Za-z0-9-]+$/, 'Letters, numbers and dashes only').optional()),
  business: requiredText(200),
  owner: text(150),
  phone: text(40),
  email: email(),
  category: text(80),
  address: text(500),
  notes: text(4000),
  date: z.preprocess(v => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').nullable().optional()),
  status: oneOf(STATUSES),
  agentId: uuid(),
  deviceId: uuid(),
  device: text(120),
  quantity: integer({ min: 1, max: 100000 }),
  lease: number({ min: 0 }),
  rate: number({ min: 0, max: 100 }),
  transactionFee: number({ min: 0 }),
  surcharge: text(200),
  documents: z.array(z.enum(DOCUMENTS)).max(DOCUMENTS.length).optional(),
  leadId: uuid(),
  merchantId: uuid(),
};

const createSchema = z.object({ ...fields, business: requiredText(200).optional() });
// the application ID and its source lead are fixed once created
const { code: _code, leadId: _leadId, ...updatableFields } = fields;
const updateSchema = z.object({ ...updatableFields, business: requiredText(200).optional() });

async function loadApplication(db, ctx, id) {
  if (!z.string().uuid().safeParse(id).success) throw notFound('Application');
  const sql = new SqlParams();
  const { rows } = await db.query(
    `${APP_SELECT} WHERE a.id = ${sql.param(id)} AND a.deleted_at IS NULL AND ${ownerCondition(ctx, 'a.agent_id', sql)}`,
    sql.values
  );
  if (!rows[0]) throw notFound('Application');
  return rows[0];
}

async function resolveDevice(db, body) {
  if (body.deviceId !== undefined) return body.deviceId;
  if (body.device === undefined) return undefined;
  if (body.device === null) return null;
  const { rows } = await db.query(`SELECT id FROM device_models WHERE lower(name) = lower($1) AND deleted_at IS NULL`, [body.device]);
  if (!rows[0]) throw badRequest(`Unknown POS device "${body.device}".`);
  return rows[0].id;
}

// A linked lead/merchant must be one the user can see.
async function assertVisible(db, ctx, table, ownerColumn, id, what) {
  const sql = new SqlParams();
  const { rows } = await db.query(
    `SELECT t.* FROM ${table} t WHERE t.id = ${sql.param(id)} AND t.deleted_at IS NULL
       AND ${ownerCondition(ctx, `t.${ownerColumn}`, sql)}`,
    sql.values
  );
  if (!rows[0]) throw notFound(what);
  return rows[0];
}

// Fill blanks from the linked lead (its offer becomes the deal information).
function leadDefaults(lead) {
  return {
    business: lead.business_name,
    owner: lead.contact_name,
    phone: lead.phone,
    email: lead.email,
    category: lead.category,
    address: [lead.city, lead.state, lead.country].filter(Boolean).join(', ') || null,
    deviceId: lead.offered_device_id,
    quantity: lead.offered_quantity,
    lease: lead.offered_lease,
    rate: lead.offered_rate,
    transactionFee: lead.offered_transaction_fee,
    surcharge: lead.offered_surcharge,
    agentId: lead.assigned_to,
  };
}

async function recordStatus(db, appId, from, to, userId) {
  await db.query(
    `INSERT INTO application_status_history (application_id, from_status, to_status, changed_by) VALUES ($1, $2, $3, $4)`,
    [appId, from, to, userId]
  );
}

function listFilters(ctx, q, sql) {
  const where = ['a.deleted_at IS NULL', ownerCondition(ctx, 'a.agent_id', sql)];
  if (q.search) {
    const p = sql.param(likePattern(q.search));
    where.push(`(a.code ILIKE ${p} OR a.business_name ILIKE ${p} OR a.owner_name ILIKE ${p} OR a.phone ILIKE ${p}
                 OR u.name ILIKE ${p} OR dm.name ILIKE ${p})`);
  }
  if (q.status) where.push(`a.status = ${sql.param(q.status)}`);
  if (q.category) where.push(`a.category = ${sql.param(q.category)}`);
  if (q.agentId) where.push(`a.agent_id = ${sql.param(q.agentId)}::uuid`);
  if (q.merchantId) where.push(`a.merchant_id = ${sql.param(q.merchantId)}::uuid`);
  if (q.leadId) where.push(`a.lead_id = ${sql.param(q.leadId)}::uuid`);
  return where.join(' AND ');
}

const listQuerySchema = z.object({
  search: text(100),
  status: oneOf(STATUSES),
  category: text(80),
  agentId: z.string().uuid().optional(),
  merchantId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

// GET /api/applications?search=&status=&category=&agentId=
router.get(
  '/',
  requirePermission('applications', 'view'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const q = req.validQuery;
    const page = q.page || 1;
    const pageSize = q.pageSize || 50;
    const sql = new SqlParams();
    const where = listFilters(req.user, q, sql);
    const { rows } = await query(
      `${APP_SELECT.replace('SELECT a.id', 'SELECT count(*) OVER()::int AS _total, a.id')}
        WHERE ${where} ORDER BY a.created_at DESC
        LIMIT ${sql.param(pageSize)} OFFSET ${sql.param((page - 1) * pageSize)}`,
      sql.values
    );
    const total = rows[0]?._total ?? 0;
    rows.forEach(row => delete row._total);

    // cards on the Applications page
    const s = new SqlParams();
    const stats = await query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE status = 'Under Review')::int AS "underReview",
              count(*) FILTER (WHERE status IN ('Approved', 'Activated'))::int AS approved,
              count(*) FILTER (WHERE status = 'Pending Documents')::int AS "pendingDocuments"
         FROM applications a WHERE a.deleted_at IS NULL AND ${ownerCondition(req.user, 'a.agent_id', s)}`,
      s.values
    );
    res.json({ data: rows, total, page, pageSize, stats: stats.rows[0] });
  })
);

// GET /api/applications/export — CSV
router.get(
  '/export',
  requirePermission('applications', 'export'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const sql = new SqlParams();
    const where = listFilters(req.user, req.validQuery, sql);
    const { rows } = await query(`${APP_SELECT} WHERE ${where} ORDER BY a.created_at DESC`, sql.values);
    await audit(req, 'application.export', 'application', null, null, { count: rows.length });
    sendCsv(res, 'pinnapay-applications',
      ['code', 'business', 'owner', 'phone', 'email', 'category', 'address', 'date', 'status', 'agent',
        'device', 'quantity', 'lease', 'rate', 'transactionFee', 'surcharge', 'documents', 'leadCode', 'merchantCode', 'notes'],
      rows);
  })
);

// GET /api/applications/:id — with status history
router.get(
  '/:id',
  requirePermission('applications', 'view'),
  wrap(async (req, res) => {
    const app = await loadApplication({ query }, req.user, req.params.id);
    const history = await query(
      `SELECT h.from_status AS "from", h.to_status AS "to", h.created_at AS at, u.name AS "by"
         FROM application_status_history h LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.application_id = $1 ORDER BY h.created_at`,
      [app.id]
    );
    res.json({ data: { ...app, statusHistory: history.rows, documentTypes: DOCUMENTS } });
  })
);

// POST /api/applications — optional leadId fills blanks from the lead and its offer
router.post(
  '/',
  requirePermission('applications', 'create'),
  validate(createSchema),
  wrap(async (req, res) => {
    const app = await tx(async db => {
      let body = req.body;
      if (body.leadId) {
        const lead = await assertVisible(db, req.user, 'leads', 'assigned_to', body.leadId, 'Lead');
        const merged = leadDefaults(lead);
        for (const [key, value] of Object.entries(body)) if (value !== undefined && value !== null) merged[key] = value;
        body = merged;
        if (!body.merchantId && lead.converted_merchant_id) body.merchantId = lead.converted_merchant_id;
      }
      if (!body.business) throw badRequest('Business name is required.', [{ field: 'business', message: 'Required' }]);
      if (body.merchantId) await assertVisible(db, req.user, 'merchants', 'owner_agent_id', body.merchantId, 'Merchant');
      if (body.code) {
        const { rows } = await db.query(`SELECT 1 FROM applications WHERE code = $1`, [body.code]);
        if (rows.length) throw conflict(`Application ID ${body.code} already exists.`);
      }

      const agent = await resolveAssignee(db, req.user, body.agentId, defaultOwner(req.user), 'applications');
      const deviceId = await resolveDevice(db, body);

      const sql = new SqlParams();
      const columns = [];
      const values = [];
      for (const [field, column] of Object.entries(FIELD_COLUMNS)) {
        if (body[field] !== undefined && body[field] !== null) {
          columns.push(column);
          values.push(sql.param(body[field]));
        }
      }
      const extra = {
        code: body.code, agent_id: agent.id, device_model_id: deviceId ?? null,
        lead_id: body.leadId ?? null, merchant_id: body.merchantId ?? null, created_by: req.user.id,
      };
      for (const [column, value] of Object.entries(extra)) {
        if (value === undefined) continue;
        columns.push(column);
        values.push(sql.param(value));
      }

      const { rows } = await db.query(
        `INSERT INTO applications (${columns.join(', ')}) VALUES (${values.join(', ')}) RETURNING id, status`,
        sql.values
      );
      await recordStatus(db, rows[0].id, null, rows[0].status, req.user.id);
      return loadApplication(db, req.user, rows[0].id);
    });

    await audit(req, 'application.create', 'application', app.id, null, { code: app.code, business: app.business });
    res.status(201).json({ data: app });
  })
);

// PATCH /api/applications/:id — status changes go to the status history
router.patch(
  '/:id',
  requirePermission('applications', 'edit'),
  validate(updateSchema),
  wrap(async (req, res) => {
    const body = req.body;
    const result = await tx(async db => {
      const before = await loadApplication(db, req.user, req.params.id);

      const sql = new SqlParams();
      const sets = [];
      for (const [field, column] of Object.entries(FIELD_COLUMNS)) {
        if (body[field] === undefined) continue;
        if (['status', 'date', 'quantity', 'documents'].includes(field) && body[field] === null) continue; // NOT NULL columns
        sets.push(`${column} = ${sql.param(body[field])}`);
      }
      if (body.agentId !== undefined && body.agentId !== before.agentId) {
        const agent = await resolveAssignee(db, req.user, body.agentId, before.agentId, 'applications');
        sets.push(`agent_id = ${sql.param(agent.id)}`);
      }
      const deviceId = await resolveDevice(db, body);
      if (deviceId !== undefined) sets.push(`device_model_id = ${sql.param(deviceId)}`);
      if (body.merchantId !== undefined) {
        if (body.merchantId) await assertVisible(db, req.user, 'merchants', 'owner_agent_id', body.merchantId, 'Merchant');
        sets.push(`merchant_id = ${sql.param(body.merchantId)}`);
      }
      if (sets.length) await db.query(`UPDATE applications SET ${sets.join(', ')} WHERE id = ${sql.param(before.id)}`, sql.values);

      if (body.status && body.status !== before.status) {
        await recordStatus(db, before.id, before.status, body.status, req.user.id);
      }
      const { rows } = await db.query(`${APP_SELECT} WHERE a.id = $1`, [before.id]);
      return { before, after: rows[0] };
    });

    await audit(req, 'application.update', 'application', result.after.id, result.before, result.after);
    res.json({ data: result.after });
  })
);

// DELETE /api/applications/:id — soft delete
router.delete(
  '/:id',
  requirePermission('applications', 'delete'),
  wrap(async (req, res) => {
    const app = await loadApplication({ query }, req.user, req.params.id);
    await query(`UPDATE applications SET deleted_at = now() WHERE id = $1`, [app.id]);
    await audit(req, 'application.delete', 'application', app.id, { code: app.code, business: app.business });
    res.status(204).end();
  })
);

module.exports = router;
