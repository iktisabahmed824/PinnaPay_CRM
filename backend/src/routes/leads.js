const express = require('express');
const { query, tx } = require('../db');
const { ApiError, badRequest, notFound, wrap } = require('../lib/errors');
const { z, text, requiredText, number, integer, email, uuid, oneOf, validate } = require('../lib/validate');
const { ownerCondition } = require('../lib/rbac');
const { SqlParams, likePattern, digitsOnly } = require('../lib/sql');
const { resolveAssignee: resolveOwner, defaultOwner } = require('../lib/assignment');
const { sendCsv } = require('../lib/csv');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

const STATUSES = [
  'New', 'Assigned', 'Contacted', 'Interested', 'Follow-up', 'Negotiation',
  'Application Submitted', 'Closed Won', 'Closed Lost', 'Not Interested',
];
const PRIORITIES = ['Low', 'Medium', 'High'];

// API field name (same as frontend lead object) -> DB column
const FIELD_COLUMNS = {
  business: 'business_name',
  contact: 'contact_name',
  phone: 'phone',
  email: 'email',
  category: 'category',
  city: 'city',
  state: 'state',
  country: 'country',
  website: 'website',
  source: 'source',
  status: 'status',
  priority: 'priority',
  offeredQuantity: 'offered_quantity',
  offeredLease: 'offered_lease',
  offeredRate: 'offered_rate',
  offeredTransactionFee: 'offered_transaction_fee',
  offeredSurcharge: 'offered_surcharge',
  offeredPromotion: 'offered_promotion',
  offeredDetails: 'offered_details',
  currentProvider: 'current_provider',
  currentTransactionFee: 'current_transaction_fee',
  monthlyVolume: 'monthly_volume',
  remarks: 'remarks',
};

const LEAD_SELECT = `
  SELECT l.id, l.code, l.business_name AS business, l.contact_name AS contact, l.phone, l.email,
         l.category, l.city, l.state, l.country, l.website, l.source, l.status, l.priority,
         l.assigned_to AS "agentId", a.name AS agent, l.assigned_at AS "assignedAt",
         l.offered_device_id AS "offeredDeviceId", dm.name AS "offeredDevice",
         l.offered_quantity AS "offeredQuantity", l.offered_lease AS "offeredLease",
         l.offered_rate AS "offeredRate", l.offered_transaction_fee AS "offeredTransactionFee",
         l.offered_surcharge AS "offeredSurcharge", l.offered_promotion AS "offeredPromotion",
         l.offered_details AS "offeredDetails",
         l.current_provider AS "currentProvider", l.current_transaction_fee AS "currentTransactionFee",
         l.monthly_volume AS "monthlyVolume", l.remarks,
         l.converted_merchant_id AS "merchantId",
         (SELECT min(f.due_at) FROM lead_followups f WHERE f.lead_id = l.id AND NOT f.is_done) AS "nextFollowupAt",
         l.created_by AS "createdBy", l.created_at AS created, l.updated_at AS updated
    FROM leads l
    LEFT JOIN users a ON a.id = l.assigned_to
    LEFT JOIN device_models dm ON dm.id = l.offered_device_id`;

const leadFields = {
  business: requiredText(200),
  contact: text(150),
  phone: text(40),
  email: email(),
  category: text(80),
  city: text(100),
  state: text(100),
  country: text(100),
  website: text(300),
  source: text(80),
  status: oneOf(STATUSES),
  priority: oneOf(PRIORITIES),
  agentId: uuid(),
  offeredDeviceId: uuid(),
  offeredDevice: text(120),
  offeredQuantity: integer({ min: 1, max: 10000 }),
  offeredLease: number({ min: 0 }),
  offeredRate: number({ min: 0, max: 100 }),
  offeredTransactionFee: number({ min: 0 }),
  offeredSurcharge: text(200),
  offeredPromotion: text(500),
  offeredDetails: text(4000),
  currentProvider: text(150),
  currentTransactionFee: text(100),
  monthlyVolume: number({ min: 0 }),
  remarks: text(4000),
};

const createSchema = z.object({
  ...leadFields,
  note: text(4000),
  allowDuplicate: z.boolean().optional(),
});

const updateSchema = z.object({
  ...leadFields,
  business: requiredText(200).optional(),
  allowDuplicate: z.boolean().optional(),
});

// ---------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------

async function loadLead(db, ctx, id) {
  if (!z.string().uuid().safeParse(id).success) throw notFound('Lead');
  const sql = new SqlParams();
  const { rows } = await db.query(
    `${LEAD_SELECT} WHERE l.id = ${sql.param(id)} AND l.deleted_at IS NULL
       AND ${ownerCondition(ctx, 'l.assigned_to', sql)}`,
    sql.values
  );
  if (!rows[0]) throw notFound('Lead');
  return rows[0];
}

async function logActivity(db, leadId, userId, message) {
  await db.query(`INSERT INTO lead_activities (lead_id, user_id, message) VALUES ($1, $2, $3)`, [leadId, userId, message]);
}

const resolveAssignee = (db, ctx, requested, fallback) => resolveOwner(db, ctx, requested, fallback, 'leads');

async function resolveDevice(db, body) {
  if (body.offeredDeviceId !== undefined) return body.offeredDeviceId;
  if (body.offeredDevice === undefined) return undefined;
  if (body.offeredDevice === null) return null;
  const { rows } = await db.query(
    `SELECT id FROM device_models WHERE lower(name) = lower($1) AND deleted_at IS NULL`,
    [body.offeredDevice]
  );
  if (!rows[0]) throw badRequest(`Unknown POS device "${body.offeredDevice}".`);
  return rows[0].id;
}

// Same business name, or same phone number. Phones are compared on their
// last 10 digits so "+1 415 555 0134" matches "(415) 555-0134".
async function findDuplicate(db, business, phone, exceptId = null) {
  const digits = digitsOnly(phone).slice(-10);
  const { rows } = await db.query(
    `SELECT id, code, business_name AS business FROM leads
      WHERE deleted_at IS NULL AND ($3::uuid IS NULL OR id <> $3)
        AND (lower(business_name) = lower($1)
             OR (length($2) >= 7 AND right(regexp_replace(phone, '\\D', '', 'g'), 10) = $2))
      LIMIT 1`,
    [business || '', digits, exceptId]
  );
  return rows[0] || null;
}

function duplicateError(dup) {
  return new ApiError(409, 'POSSIBLE_DUPLICATE', `Possible duplicate: ${dup.business} (${dup.code}). Send allowDuplicate: true to save anyway.`, { duplicate: dup });
}

async function createLead(db, ctx, body) {
  const assignee = await resolveAssignee(db, ctx, body.agentId, defaultOwner(ctx));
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
  columns.push('assigned_to', 'assigned_at', 'offered_device_id', 'created_by');
  values.push(sql.param(assignee.id), assignee.id ? 'now()' : 'NULL', sql.param(deviceId ?? null), sql.param(ctx.id));

  const { rows } = await db.query(
    `INSERT INTO leads (${columns.join(', ')}) VALUES (${values.join(', ')}) RETURNING id`,
    sql.values
  );
  const leadId = rows[0].id;
  await logActivity(db, leadId, ctx.id, 'Lead created');
  if (assignee.id) await logActivity(db, leadId, ctx.id, `Assigned to ${assignee.name}`);
  if (body.note) {
    await db.query(`INSERT INTO lead_notes (lead_id, body, created_by) VALUES ($1, $2, $3)`, [leadId, body.note, ctx.id]);
  }
  return leadId;
}

function listFilters(ctx, q, sql) {
  const where = ['l.deleted_at IS NULL', ownerCondition(ctx, 'l.assigned_to', sql)];
  if (q.search) {
    const p = sql.param(likePattern(q.search));
    where.push(`(l.business_name ILIKE ${p} OR l.contact_name ILIKE ${p} OR l.phone ILIKE ${p}
                 OR l.email::text ILIKE ${p} OR l.code ILIKE ${p} OR l.city ILIKE ${p})`);
  }
  if (q.status) where.push(`l.status = ${sql.param(q.status)}`);
  if (q.priority) where.push(`l.priority = ${sql.param(q.priority)}`);
  if (q.category) where.push(`l.category = ${sql.param(q.category)}`);
  if (q.source) where.push(`l.source = ${sql.param(q.source)}`);
  if (q.agentId === 'unassigned') where.push('l.assigned_to IS NULL');
  else if (q.agentId) where.push(`l.assigned_to = ${sql.param(q.agentId)}::uuid`);
  return where.join(' AND ');
}

const listQuerySchema = z.object({
  search: text(100),
  status: oneOf(STATUSES),
  priority: oneOf(PRIORITIES),
  category: text(80),
  source: text(80),
  agentId: z.union([z.literal('unassigned'), z.string().uuid()]).optional(),
  page: integer({ min: 1 }),
  pageSize: integer({ min: 1, max: 200 }),
});

// ---------------------------------------------------------------------
// routes
// ---------------------------------------------------------------------

// GET /api/leads?search=&status=&priority=&agentId=&page=&pageSize=
router.get(
  '/',
  requirePermission('leads', 'view'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const q = req.validQuery;
    const page = q.page || 1;
    const pageSize = q.pageSize || 50;
    const sql = new SqlParams();
    const where = listFilters(req.user, q, sql);

    const { rows } = await query(
      `SELECT *, count(*) OVER()::int AS _total FROM (${LEAD_SELECT} WHERE ${where}) t
        ORDER BY created DESC
        LIMIT ${sql.param(pageSize)} OFFSET ${sql.param((page - 1) * pageSize)}`,
      sql.values
    );
    const total = rows[0]?._total ?? 0;
    rows.forEach(row => delete row._total);
    res.json({ data: rows, total, page, pageSize });
  })
);

// GET /api/leads/export — CSV of the leads this user can see
router.get(
  '/export',
  requirePermission('leads', 'export'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const sql = new SqlParams();
    const where = listFilters(req.user, req.validQuery, sql);
    const { rows } = await query(`SELECT * FROM (${LEAD_SELECT} WHERE ${where}) t ORDER BY created DESC`, sql.values);

    const headers = ['code', 'business', 'contact', 'phone', 'email', 'category', 'city', 'state', 'country',
      'website', 'source', 'agent', 'status', 'priority', 'offeredDevice', 'offeredQuantity', 'offeredLease',
      'offeredRate', 'offeredTransactionFee', 'offeredSurcharge', 'offeredPromotion', 'currentProvider',
      'currentTransactionFee', 'monthlyVolume', 'remarks', 'created'];
    await audit(req, 'lead.export', 'lead', null, null, { count: rows.length });
    sendCsv(res, 'pinnapay-leads', headers, rows);
  })
);

// POST /api/leads/import  { rows: [ {business, phone, ...}, ... ], skipDuplicates }
router.post(
  '/import',
  requirePermission('leads', 'create'),
  validate(z.object({ rows: z.array(z.record(z.any())).min(1).max(2000), skipDuplicates: z.boolean().optional() })),
  wrap(async (req, res) => {
    const created = [];
    const skipped = [];

    await tx(async db => {
      for (const [index, raw] of req.body.rows.entries()) {
        const parsed = createSchema.safeParse(raw);
        if (!parsed.success) {
          skipped.push({ row: index + 1, reason: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') });
          continue;
        }
        const body = parsed.data;
        if (req.body.skipDuplicates !== false) {
          const dup = await findDuplicate(db, body.business, body.phone);
          if (dup) {
            skipped.push({ row: index + 1, reason: `Duplicate of ${dup.business} (${dup.code})` });
            continue;
          }
        }
        const id = await createLead(db, req.user, body);
        created.push(id);
      }
    });

    await audit(req, 'lead.import', 'lead', null, null, { created: created.length, skipped: skipped.length });
    res.status(201).json({ created: created.length, skipped });
  })
);

// GET /api/leads/:id — lead + notes + follow-ups + activity
router.get(
  '/:id',
  requirePermission('leads', 'view'),
  wrap(async (req, res) => {
    const lead = await loadLead({ query }, req.user, req.params.id);
    const [notes, followups, activity] = await Promise.all([
      query(`SELECT n.id, n.body AS text, n.created_at AS at, u.name AS "by"
               FROM lead_notes n LEFT JOIN users u ON u.id = n.created_by
              WHERE n.lead_id = $1 ORDER BY n.created_at DESC`, [lead.id]),
      query(`SELECT f.id, f.due_at AS at, f.note, f.is_done AS done, f.done_at AS "doneAt", u.name AS "by"
               FROM lead_followups f LEFT JOIN users u ON u.id = f.created_by
              WHERE f.lead_id = $1 ORDER BY f.due_at`, [lead.id]),
      query(`SELECT a.id, a.message AS text, a.created_at AS at, u.name AS "by"
               FROM lead_activities a LEFT JOIN users u ON u.id = a.user_id
              WHERE a.lead_id = $1 ORDER BY a.created_at DESC`, [lead.id]),
    ]);
    res.json({ data: { ...lead, notes: notes.rows, followups: followups.rows, activity: activity.rows } });
  })
);

// POST /api/leads
router.post(
  '/',
  requirePermission('leads', 'create'),
  validate(createSchema),
  wrap(async (req, res) => {
    const body = req.body;
    const lead = await tx(async db => {
      if (!body.allowDuplicate) {
        const dup = await findDuplicate(db, body.business, body.phone);
        if (dup) throw duplicateError(dup);
      }
      const id = await createLead(db, req.user, body);
      return loadLead(db, req.user, id);
    });
    await audit(req, 'lead.create', 'lead', lead.id, null, { code: lead.code, business: lead.business });
    res.status(201).json({ data: lead });
  })
);

// PATCH /api/leads/:id
router.patch(
  '/:id',
  requirePermission('leads', 'edit'),
  validate(updateSchema),
  wrap(async (req, res) => {
    const body = req.body;
    const result = await tx(async db => {
      const before = await loadLead(db, req.user, req.params.id);

      const nameChanged = body.business !== undefined && body.business !== before.business;
      const phoneChanged = body.phone !== undefined && digitsOnly(body.phone) !== digitsOnly(before.phone);
      if (!body.allowDuplicate && (nameChanged || phoneChanged)) {
        const dup = await findDuplicate(db, body.business ?? before.business, body.phone ?? before.phone, before.id);
        if (dup) throw duplicateError(dup);
      }

      const sql = new SqlParams();
      const sets = [];
      for (const [field, column] of Object.entries(FIELD_COLUMNS)) {
        if (body[field] === undefined) continue;
        if (field === 'status' || field === 'priority') {
          if (body[field] === null) continue; // these columns cannot be emptied
        }
        sets.push(`${column} = ${sql.param(body[field])}`);
      }

      let assignee = null;
      if (body.agentId !== undefined && body.agentId !== before.agentId) {
        assignee = await resolveAssignee(db, req.user, body.agentId, before.agentId);
        sets.push(`assigned_to = ${sql.param(assignee.id)}`, 'assigned_at = now()');
      }
      const deviceId = await resolveDevice(db, body);
      if (deviceId !== undefined) sets.push(`offered_device_id = ${sql.param(deviceId)}`);

      if (sets.length) {
        await db.query(`UPDATE leads SET ${sets.join(', ')} WHERE id = ${sql.param(before.id)}`, sql.values);
      }

      if (body.status && body.status !== before.status) {
        await logActivity(db, before.id, req.user.id, `Status changed from ${before.status} to ${body.status}`);
      }
      if (assignee) {
        await logActivity(db, before.id, req.user.id, assignee.id ? `Assigned to ${assignee.name}` : 'Unassigned');
      }
      if (sets.length && !(body.status && body.status !== before.status) && !assignee) {
        await logActivity(db, before.id, req.user.id, 'Lead updated');
      }

      // Re-read with the original scope; reassigning away from yourself
      // can make the lead invisible to you, which is fine.
      const { rows } = await db.query(`${LEAD_SELECT} WHERE l.id = $1`, [before.id]);
      return { before, after: rows[0] };
    });

    await audit(req, 'lead.update', 'lead', result.after.id, result.before, result.after);
    res.json({ data: result.after });
  })
);

// DELETE /api/leads/:id — soft delete
router.delete(
  '/:id',
  requirePermission('leads', 'delete'),
  wrap(async (req, res) => {
    const lead = await loadLead({ query }, req.user, req.params.id);
    await query(`UPDATE leads SET deleted_at = now() WHERE id = $1`, [lead.id]);
    await audit(req, 'lead.delete', 'lead', lead.id, { code: lead.code, business: lead.business });
    res.status(204).end();
  })
);

// POST /api/leads/:id/notes  { text }
router.post(
  '/:id/notes',
  requirePermission('leads', 'edit'),
  validate(z.object({ text: requiredText(4000) })),
  wrap(async (req, res) => {
    const note = await tx(async db => {
      const lead = await loadLead(db, req.user, req.params.id);
      const { rows } = await db.query(
        `INSERT INTO lead_notes (lead_id, body, created_by) VALUES ($1, $2, $3)
         RETURNING id, body AS text, created_at AS at`,
        [lead.id, req.body.text, req.user.id]
      );
      await logActivity(db, lead.id, req.user.id, 'Note added');
      return { ...rows[0], by: req.user.name };
    });
    res.status(201).json({ data: note });
  })
);

// POST /api/leads/:id/followups  { at, note }
router.post(
  '/:id/followups',
  requirePermission('leads', 'edit'),
  validate(z.object({ at: z.coerce.date({ invalid_type_error: 'Invalid date' }), note: text(1000) })),
  wrap(async (req, res) => {
    const followup = await tx(async db => {
      const lead = await loadLead(db, req.user, req.params.id);
      const { rows } = await db.query(
        `INSERT INTO lead_followups (lead_id, due_at, note, created_by) VALUES ($1, $2, $3, $4)
         RETURNING id, due_at AS at, note, is_done AS done`,
        [lead.id, req.body.at, req.body.note ?? null, req.user.id]
      );
      await logActivity(db, lead.id, req.user.id, 'Follow-up scheduled');
      return rows[0];
    });
    res.status(201).json({ data: followup });
  })
);

// PATCH /api/leads/:id/followups/:followupId  { done }
router.patch(
  '/:id/followups/:followupId',
  requirePermission('leads', 'edit'),
  validate(z.object({ done: z.boolean() })),
  wrap(async (req, res) => {
    const followup = await tx(async db => {
      const lead = await loadLead(db, req.user, req.params.id);
      if (!z.string().uuid().safeParse(req.params.followupId).success) throw notFound('Follow-up');
      const { rows } = await db.query(
        `UPDATE lead_followups SET is_done = $3, done_at = CASE WHEN $3 THEN now() END
          WHERE id = $2 AND lead_id = $1
          RETURNING id, due_at AS at, note, is_done AS done, done_at AS "doneAt"`,
        [lead.id, req.params.followupId, req.body.done]
      );
      if (!rows[0]) throw notFound('Follow-up');
      await logActivity(db, lead.id, req.user.id, req.body.done ? 'Follow-up completed' : 'Follow-up reopened');
      return rows[0];
    });
    res.json({ data: followup });
  })
);

module.exports = router;
