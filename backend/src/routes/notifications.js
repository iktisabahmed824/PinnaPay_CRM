const express = require('express');
const { query } = require('../db');
const { wrap } = require('../lib/errors');
const { can, ownerCondition } = require('../lib/rbac');
const { SqlParams } = require('../lib/sql');

const router = express.Router();

// GET /api/notifications — the topbar bell, for whoever is signed in.
// Each item has a stable id, so the browser can remember which ones the
// user has already seen. Only modules the user may view are included.
router.get(
  '/',
  wrap(async (req, res) => {
    const ctx = req.user;
    const items = [];

    if (can(ctx, 'announcements', 'view')) {
      const { rows } = await query(
        `SELECT a.id, a.title, a.message, a.updated_at AS at, u.name AS "by"
           FROM announcements a
           LEFT JOIN users u ON u.id = a.created_by
           LEFT JOIN announcement_reads r ON r.announcement_id = a.id AND r.user_id = $1
          WHERE a.deleted_at IS NULL AND r.user_id IS NULL
          ORDER BY a.is_pinned DESC, a.updated_at DESC LIMIT 10`,
        [ctx.id]
      );
      for (const a of rows) {
        items.push({
          id: `announcement:${a.id}:${new Date(a.at).getTime()}`,
          type: 'announcement',
          title: a.title,
          text: a.by ? `Announcement from ${a.by}` : 'New announcement',
          at: a.at,
          link: 'announcements.html',
        });
      }
    }

    if (can(ctx, 'leads', 'view')) {
      const sql = new SqlParams();
      const { rows } = await query(
        `SELECT f.id, f.due_at AS at, f.note, (f.due_at < now()) AS overdue,
                l.id AS "leadId", l.business_name AS business
           FROM lead_followups f
           JOIN leads l ON l.id = f.lead_id AND l.deleted_at IS NULL
          WHERE NOT f.is_done AND f.due_at < now() + interval '1 day'
            AND ${ownerCondition(ctx, 'l.assigned_to', sql)}
          ORDER BY f.due_at LIMIT 10`,
        sql.values
      );
      for (const f of rows) {
        items.push({
          id: `followup:${f.id}`,
          type: f.overdue ? 'followup-overdue' : 'followup',
          title: `${f.overdue ? 'Overdue follow-up' : 'Follow-up due'}: ${f.business || 'Lead'}`,
          text: f.note || '',
          at: f.at,
          link: `lead-details.html?id=${encodeURIComponent(f.leadId)}`,
        });
      }
    }

    if (can(ctx, 'chat', 'view')) {
      const { rows } = await query(
        `SELECT count(*)::int AS unread, max(m.id)::text AS "lastId", max(m.created_at) AS at
           FROM chat_messages m
           JOIN chat_channels c ON c.id = m.channel_id
           LEFT JOIN chat_members cm ON cm.channel_id = c.id AND cm.user_id = $1::uuid
          WHERE m.deleted_at IS NULL
            AND m.sender_id IS DISTINCT FROM $1::uuid
            AND m.id > COALESCE(cm.last_read_message_id, 0)
            AND m.created_at > (SELECT created_at FROM users WHERE id = $1::uuid)
            AND (c.type = 'group' OR c.key LIKE '%' || $1::text || '%')`,
        [ctx.id]
      );
      const chat = rows[0];
      if (chat && chat.unread > 0) {
        items.push({
          id: `chat:${chat.lastId}`,
          type: 'chat',
          title: `${chat.unread} unread message${chat.unread === 1 ? '' : 's'}`,
          text: 'Team Chat',
          at: chat.at,
          link: 'chat.html',
        });
      }
    }

    items.sort((a, b) => new Date(b.at) - new Date(a.at));
    res.json({ data: items, count: items.length });
  })
);

module.exports = router;
