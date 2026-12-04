const express = require('express');
const { query } = require('../db');
const { notFound, wrap } = require('../lib/errors');
const { z, requiredText, validate } = require('../lib/validate');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

// Same shape as the frontend announcement object, plus who wrote it and
// whether the current user has read it.
const SELECT = `
  SELECT a.id, a.title, a.message, a.is_pinned AS pinned,
         a.created_by AS "createdById", u.name AS "createdBy",
         a.created_at AS "createdAt", a.updated_at AS "updatedAt",
         (r.user_id IS NOT NULL) AS "isRead"
    FROM announcements a
    LEFT JOIN users u ON u.id = a.created_by
    LEFT JOIN announcement_reads r ON r.announcement_id = a.id AND r.user_id = $1`;

async function loadAnnouncement(userId, id) {
  if (!z.string().uuid().safeParse(id).success) throw notFound('Announcement');
  const { rows } = await query(`${SELECT} WHERE a.id = $2 AND a.deleted_at IS NULL`, [userId, id]);
  if (!rows[0]) throw notFound('Announcement');
  return rows[0];
}

// GET /api/announcements — pinned first, newest first; counts for the cards
router.get(
  '/',
  requirePermission('announcements', 'view'),
  wrap(async (req, res) => {
    const { rows } = await query(
      `${SELECT} WHERE a.deleted_at IS NULL ORDER BY a.is_pinned DESC, a.updated_at DESC`,
      [req.user.id]
    );
    res.json({
      data: rows,
      totalCount: rows.length,
      pinnedCount: rows.filter(a => a.pinned).length,
      unreadCount: rows.filter(a => !a.isRead).length,
    });
  })
);

const schema = z.object({
  title: requiredText(200),
  message: requiredText(10000),
  pinned: z.boolean().optional(),
});

// POST /api/announcements  { title, message, pinned }
router.post(
  '/',
  requirePermission('announcements', 'create'),
  validate(schema),
  wrap(async (req, res) => {
    const { rows } = await query(
      `INSERT INTO announcements (title, message, is_pinned, created_by) VALUES ($1, $2, $3, $4) RETURNING id`,
      [req.body.title, req.body.message, req.body.pinned === true, req.user.id]
    );
    // the author has obviously read it
    await query(`INSERT INTO announcement_reads (announcement_id, user_id) VALUES ($1, $2)`, [rows[0].id, req.user.id]);
    const item = await loadAnnouncement(req.user.id, rows[0].id);
    await audit(req, 'announcement.create', 'announcement', item.id, null, { title: item.title, pinned: item.pinned });
    res.status(201).json({ data: item });
  })
);

// PATCH /api/announcements/:id  { title?, message?, pinned? } — also used for pin/unpin
router.patch(
  '/:id',
  requirePermission('announcements', 'edit'),
  validate(schema.partial()),
  wrap(async (req, res) => {
    const before = await loadAnnouncement(req.user.id, req.params.id);
    const b = req.body;
    await query(
      `UPDATE announcements
          SET title = COALESCE($2, title), message = COALESCE($3, message), is_pinned = COALESCE($4, is_pinned)
        WHERE id = $1`,
      [before.id, b.title ?? null, b.message ?? null, b.pinned ?? null]
    );
    const after = await loadAnnouncement(req.user.id, before.id);
    await audit(req, 'announcement.update', 'announcement', after.id,
      { title: before.title, pinned: before.pinned }, { title: after.title, pinned: after.pinned });
    res.json({ data: after });
  })
);

// DELETE /api/announcements/:id — soft delete
router.delete(
  '/:id',
  requirePermission('announcements', 'delete'),
  wrap(async (req, res) => {
    const item = await loadAnnouncement(req.user.id, req.params.id);
    await query(`UPDATE announcements SET deleted_at = now() WHERE id = $1`, [item.id]);
    await audit(req, 'announcement.delete', 'announcement', item.id, { title: item.title });
    res.status(204).end();
  })
);

// POST /api/announcements/:id/read — mark as read for the current user
router.post(
  '/:id/read',
  requirePermission('announcements', 'view'),
  wrap(async (req, res) => {
    const item = await loadAnnouncement(req.user.id, req.params.id);
    await query(
      `INSERT INTO announcement_reads (announcement_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [item.id, req.user.id]
    );
    res.status(204).end();
  })
);

module.exports = router;
