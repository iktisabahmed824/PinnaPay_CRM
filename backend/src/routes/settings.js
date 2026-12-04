const express = require('express');
const { query, tx } = require('../db');
const { wrap } = require('../lib/errors');
const { z, validate } = require('../lib/validate');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

const TIMEZONES = new Set(Intl.supportedValuesOf('timeZone').concat('UTC'));

// CRM-wide settings. Keys are the frontend settings form field names.
// (The form's adminName/adminUsername are the admin's own profile:
//  PATCH /api/auth/profile.)
const settingsSchema = z.object({
  companyName: z.string().trim().min(1, 'Required').max(120),
  contactEmail: z.union([z.literal(''), z.string().trim().email('Invalid email').max(254)]),
  contactPhone: z.string().trim().max(40),
  timezone: z.string().refine(tz => TIMEZONES.has(tz), 'Unknown timezone'),
  currency: z.enum(['USD', 'PKR', 'CAD']),
  refresh: z.enum(['manual', '60', '300']),
  notifications: z.boolean(),
  compact: z.boolean(),
}).partial().strict();

async function readSettings() {
  const { rows } = await query(`SELECT key, value FROM settings ORDER BY key`);
  return Object.fromEntries(rows.map(row => [row.key, row.value]));
}

// GET /api/settings
router.get(
  '/',
  requirePermission('settings', 'view'),
  wrap(async (req, res) => {
    res.json({ data: await readSettings() });
  })
);

// PUT /api/settings  { companyName, timezone, ... } — only the keys sent are changed
router.put(
  '/',
  requirePermission('settings', 'edit'),
  validate(settingsSchema),
  wrap(async (req, res) => {
    const before = await readSettings();
    await tx(async db => {
      for (const [key, value] of Object.entries(req.body)) {
        await db.query(
          `INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [key, JSON.stringify(value), req.user.id]
        );
      }
    });
    const after = await readSettings();
    await audit(req, 'settings.update', 'settings', null, before, after);
    res.json({ data: after });
  })
);

module.exports = router;
