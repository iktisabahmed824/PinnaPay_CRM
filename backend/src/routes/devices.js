const express = require('express');
const { query, tx } = require('../db');
const { badRequest, conflict, notFound, wrap } = require('../lib/errors');
const { z, text, requiredText, number, oneOf, validate } = require('../lib/validate');
const { ownerCondition } = require('../lib/rbac');
const { SqlParams, likePattern } = require('../lib/sql');
const { saveDataUrlImage, removeUpload } = require('../lib/uploads');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

const STATUSES = ['Active', 'Inactive'];

const DEVICE_SELECT = `
  SELECT d.id, d.name, d.type, d.model, d.description, d.status,
         d.image_url AS "imageUrl", d.default_monthly_lease AS "defaultMonthlyLease",
         d.created_at::date::text AS created, d.created_at AS "createdAt", d.updated_at AS updated
    FROM device_models d`;

const allocationSchema = z.array(z.object({
  merchantId: z.string().uuid('Invalid merchant id'),
  quantity: z.coerce.number().int('Quantity must be a whole number').min(1, 'Quantity must be at least 1').max(100000),
})).max(1000);

const deviceFields = {
  name: requiredText(120),
  type: text(80),
  model: text(80),
  description: text(2000),
  status: oneOf(STATUSES),
  defaultMonthlyLease: number({ min: 0 }),
  imageData: z.string().max(3_000_000).optional(), // data URL from the frontend file picker
  removeImage: z.boolean().optional(),
  allocations: allocationSchema.optional(),
};

const FIELD_COLUMNS = {
  name: 'name', type: 'type', model: 'model', description: 'description',
  status: 'status', defaultMonthlyLease: 'default_monthly_lease',
};

async function loadDevice(db, id) {
  if (!z.string().uuid().safeParse(id).success) throw notFound('Device');
  const { rows } = await db.query(`${DEVICE_SELECT} WHERE d.id = $1 AND d.deleted_at IS NULL`, [id]);
  if (!rows[0]) throw notFound('Device');
  return rows[0];
}

// Allocations the user may see: only to merchants inside their data scope.
async function loadAllocations(db, ctx, deviceIds) {
  if (!deviceIds.length) return [];
  const sql = new SqlParams();
  const { rows } = await db.query(
    `SELECT da.device_model_id AS "deviceId", da.merchant_id AS "merchantId", m.business_name AS merchant,
            m.code AS "merchantCode", da.quantity, da.allocated_at AS "allocatedAt"
       FROM device_allocations da
       JOIN merchants m ON m.id = da.merchant_id AND m.deleted_at IS NULL
      WHERE da.device_model_id = ANY(${sql.param(deviceIds)}::uuid[])
        AND ${ownerCondition(ctx, 'm.owner_agent_id', sql)}
      ORDER BY m.business_name`,
    sql.values
  );
  return rows;
}

async function assertNameFree(db, name, exceptId = null) {
  const { rows } = await db.query(
    `SELECT 1 FROM device_models WHERE lower(name) = lower($1) AND deleted_at IS NULL AND ($2::uuid IS NULL OR id <> $2)`,
    [name, exceptId]
  );
  if (rows.length) throw conflict('This device already exists in the catalogue.');
}

// Replace this device's allocations to merchants the user can see.
// Allocations to merchants outside the user's scope are left untouched.
async function setAllocations(db, ctx, device, allocations) {
  const merged = new Map();
  for (const a of allocations) merged.set(a.merchantId, (merged.get(a.merchantId) || 0) + a.quantity);
  const merchantIds = [...merged.keys()];

  if (merchantIds.length) {
    const sql = new SqlParams();
    const { rows } = await db.query(
      `SELECT m.id FROM merchants m
        WHERE m.id = ANY(${sql.param(merchantIds)}::uuid[]) AND m.deleted_at IS NULL
          AND ${ownerCondition(ctx, 'm.owner_agent_id', sql)}`,
      sql.values
    );
    if (rows.length !== merchantIds.length) throw badRequest('One or more merchants do not exist or are not yours.');
  }

  const previous = await loadAllocations(db, ctx, [device.id]);
  const before = new Map(previous.map(a => [a.merchantId, a.quantity]));
  const firstAllocated = new Map(previous.map(a => [a.merchantId, a.allocatedAt]));

  const del = new SqlParams();
  await db.query(
    `DELETE FROM device_allocations da USING merchants m
      WHERE da.merchant_id = m.id AND da.device_model_id = ${del.param(device.id)}
        AND ${ownerCondition(ctx, 'm.owner_agent_id', del)}`,
    del.values
  );
  for (const [merchantId, quantity] of merged) {
    await db.query(
      `INSERT INTO device_allocations (device_model_id, merchant_id, quantity, allocated_by, allocated_at)
       VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()))`,
      [device.id, merchantId, quantity, ctx.id, firstAllocated.get(merchantId) ?? null]
    );
  }

  // Merchant timeline entries for what actually changed.
  const log = (merchantId, message) => db.query(
    `INSERT INTO merchant_activities (merchant_id, user_id, message) VALUES ($1, $2, $3)`,
    [merchantId, ctx.id, message]
  );
  for (const [merchantId, quantity] of merged) {
    if (before.get(merchantId) !== quantity) {
      await log(merchantId, `${device.name}: ${quantity} unit${quantity === 1 ? '' : 's'} allocated`);
    }
  }
  for (const merchantId of before.keys()) {
    if (!merged.has(merchantId)) await log(merchantId, `${device.name} allocation removed`);
  }
}

async function withAllocations(db, ctx, devices) {
  const allocations = await loadAllocations(db, ctx, devices.map(d => d.id));
  return devices.map(device => {
    const own = allocations.filter(a => a.deviceId === device.id).map(({ deviceId, ...rest }) => rest);
    return { ...device, allocations: own, allocatedUnits: own.reduce((sum, a) => sum + a.quantity, 0) };
  });
}

// GET /api/devices?search=&status=
router.get(
  '/',
  requirePermission('devices', 'view'),
  validate(z.object({ search: text(100), status: oneOf(STATUSES) }), 'query'),
  wrap(async (req, res) => {
    const { search, status } = req.validQuery;
    const sql = new SqlParams();
    const where = ['d.deleted_at IS NULL'];
    if (search) {
      const p = sql.param(likePattern(search));
      where.push(`(d.name ILIKE ${p} OR d.type ILIKE ${p} OR d.model ILIKE ${p} OR d.description ILIKE ${p})`);
    }
    if (status) where.push(`d.status = ${sql.param(status)}`);

    const { rows } = await query(`${DEVICE_SELECT} WHERE ${where.join(' AND ')} ORDER BY d.created_at, d.name`, sql.values);
    const data = await withAllocations({ query }, req.user, rows);
    const counts = await query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'Active')::int AS active,
              count(*) FILTER (WHERE status = 'Inactive')::int AS inactive
         FROM device_models WHERE deleted_at IS NULL`
    );
    res.json({ data, total: data.length, stats: counts.rows[0] });
  })
);

// GET /api/devices/:id — device + allocations + notes
router.get(
  '/:id',
  requirePermission('devices', 'view'),
  wrap(async (req, res) => {
    const device = await loadDevice({ query }, req.params.id);
    const [withAlloc] = await withAllocations({ query }, req.user, [device]);
    const notes = await query(
      `SELECT n.id, n.body AS text, n.created_at AS date, u.name AS "by"
         FROM device_notes n LEFT JOIN users u ON u.id = n.created_by
        WHERE n.device_model_id = $1 ORDER BY n.created_at DESC`,
      [device.id]
    );
    res.json({ data: { ...withAlloc, notes: notes.rows } });
  })
);

// POST /api/devices
router.post(
  '/',
  requirePermission('devices', 'create'),
  validate(z.object(deviceFields)),
  wrap(async (req, res) => {
    const body = req.body;
    const imageUrl = body.imageData ? saveDataUrlImage(body.imageData, 'devices') : null;

    try {
      const device = await tx(async db => {
        await assertNameFree(db, body.name);
        const { rows } = await db.query(
          `INSERT INTO device_models (name, type, model, description, status, default_monthly_lease, image_url, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [body.name, body.type ?? null, body.model ?? null, body.description ?? null, body.status || 'Active',
           body.defaultMonthlyLease ?? null, imageUrl, req.user.id]
        );
        const created = await loadDevice(db, rows[0].id);
        if (body.allocations?.length) await setAllocations(db, req.user, created, body.allocations);
        const [full] = await withAllocations(db, req.user, [created]);
        return full;
      });
      await audit(req, 'device.create', 'device', device.id, null, { name: device.name });
      res.status(201).json({ data: device });
    } catch (error) {
      removeUpload(imageUrl); // don't leave an orphan file behind
      throw error;
    }
  })
);

// PATCH /api/devices/:id  (allocations, when sent, replace the visible set)
router.patch(
  '/:id',
  requirePermission('devices', 'edit'),
  validate(z.object({ ...deviceFields, name: requiredText(120).optional() })),
  wrap(async (req, res) => {
    const body = req.body;
    const newImage = body.imageData ? saveDataUrlImage(body.imageData, 'devices') : null;

    try {
      const result = await tx(async db => {
        const before = await loadDevice(db, req.params.id);
        if (body.name !== undefined) await assertNameFree(db, body.name, before.id);

        const sql = new SqlParams();
        const sets = [];
        for (const [field, column] of Object.entries(FIELD_COLUMNS)) {
          if (body[field] === undefined) continue;
          if (field === 'status' && body.status === null) continue;
          sets.push(`${column} = ${sql.param(body[field])}`);
        }
        if (newImage) sets.push(`image_url = ${sql.param(newImage)}`);
        else if (body.removeImage) sets.push('image_url = NULL');
        if (sets.length) {
          await db.query(`UPDATE device_models SET ${sets.join(', ')} WHERE id = ${sql.param(before.id)}`, sql.values);
        }

        const current = await loadDevice(db, before.id);
        if (body.allocations !== undefined) await setAllocations(db, req.user, current, body.allocations);
        const [after] = await withAllocations(db, req.user, [current]);
        return { before, after };
      });

      if (result.before.imageUrl !== result.after.imageUrl) removeUpload(result.before.imageUrl);
      await audit(req, 'device.update', 'device', result.after.id, result.before, result.after);
      res.json({ data: result.after });
    } catch (error) {
      removeUpload(newImage);
      throw error;
    }
  })
);

// DELETE /api/devices/:id — soft delete (old leads/applications keep the reference)
router.delete(
  '/:id',
  requirePermission('devices', 'delete'),
  wrap(async (req, res) => {
    const device = await loadDevice({ query }, req.params.id);
    await tx(async db => {
      await db.query(`UPDATE device_models SET deleted_at = now() WHERE id = $1`, [device.id]);
      await db.query(`DELETE FROM device_allocations WHERE device_model_id = $1`, [device.id]);
    });
    await audit(req, 'device.delete', 'device', device.id, { name: device.name });
    res.status(204).end();
  })
);

// POST /api/devices/:id/notes  { text }
router.post(
  '/:id/notes',
  requirePermission('devices', 'edit'),
  validate(z.object({ text: requiredText(4000) })),
  wrap(async (req, res) => {
    const device = await loadDevice({ query }, req.params.id);
    const { rows } = await query(
      `INSERT INTO device_notes (device_model_id, body, created_by) VALUES ($1, $2, $3)
       RETURNING id, body AS text, created_at AS date`,
      [device.id, req.body.text, req.user.id]
    );
    res.status(201).json({ data: { ...rows[0], by: req.user.name } });
  })
);

module.exports = router;
