const express = require('express');
const { query, tx } = require('../db');
const { badRequest, forbidden, notFound, wrap } = require('../lib/errors');
const { z, requiredText, validate } = require('../lib/validate');
const { can } = require('../lib/rbac');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

// Chat ids follow the frontend:
//   group_main                      -> the company-wide group
//   personal_<userId>_<userId>      -> direct messages (ids sorted)
const GROUP_KEY = 'group_main';
const PERSONAL_RE = /^personal_([0-9a-f-]{36})_([0-9a-f-]{36})$/i;

function personalKey(a, b) {
  const [x, y] = [String(a).toLowerCase(), String(b).toLowerCase()].sort();
  return `personal_${x}_${y}`;
}

// Parse and normalise a chat id; null if it is not a valid one.
function parseChatId(chatId) {
  if (chatId === GROUP_KEY) return { key: GROUP_KEY, type: 'group', participants: null };
  const match = PERSONAL_RE.exec(chatId || '');
  if (!match || match[1].toLowerCase() === match[2].toLowerCase()) return null;
  return { key: personalKey(match[1], match[2]), type: 'direct', participants: [match[1].toLowerCase(), match[2].toLowerCase()] };
}

// Reading: group = everyone with chat access; direct = the two people,
// plus admins (monitoring, read-only — matches the frontend).
function chatFor(ctx, chatId, { forSending = false } = {}) {
  const chat = parseChatId(chatId);
  if (!chat) throw notFound('Chat');
  if (chat.type === 'direct') {
    const isParticipant = chat.participants.includes(ctx.id);
    if (!isParticipant && (forSending || ctx.roleKey !== 'admin')) {
      throw forbidden(forSending ? 'You can only send messages in your own conversations.' : 'This is not your conversation.');
    }
    chat.isParticipant = isParticipant;
  } else {
    chat.isParticipant = true;
  }
  return chat;
}

async function findChannel(db, key) {
  const { rows } = await db.query(`SELECT id FROM chat_channels WHERE key = $1`, [key]);
  return rows[0]?.id || null;
}

// Direct channels are created when the first message is sent.
async function ensureDirectChannel(db, chat) {
  const existing = await findChannel(db, chat.key);
  if (existing) return existing;

  const { rows: users } = await db.query(
    `SELECT id FROM users WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL AND status = 'Active'`,
    [chat.participants]
  );
  if (users.length !== 2) throw badRequest('That user is not available for chat.');

  await db.query(
    `INSERT INTO chat_channels (type, key) VALUES ('direct', $1) ON CONFLICT (key) DO NOTHING`,
    [chat.key]
  );
  const id = await findChannel(db, chat.key);
  await db.query(
    `INSERT INTO chat_members (channel_id, user_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
    [id, chat.participants]
  );
  return id;
}

async function markRead(db, channelId, userId) {
  await db.query(
    `INSERT INTO chat_members (channel_id, user_id, last_read_message_id)
     VALUES ($1, $2, (SELECT max(id) FROM chat_messages WHERE channel_id = $1))
     ON CONFLICT (channel_id, user_id)
     DO UPDATE SET last_read_message_id = GREATEST(COALESCE(chat_members.last_read_message_id, 0), COALESCE(EXCLUDED.last_read_message_id, 0))`,
    [channelId, userId]
  );
}

const MESSAGE_FIELDS = `m.id::text AS id, m.sender_id AS "senderId", s.name AS "senderName",
                        m.body AS text, m.created_at AS timestamp`;

// Unread = messages from others after my last-read marker. Messages sent
// before my account existed don't count.
const UNREAD_SQL = channelExpr => `(
  SELECT count(*)::int FROM chat_messages um
   WHERE um.channel_id = ${channelExpr} AND um.deleted_at IS NULL
     AND um.sender_id IS DISTINCT FROM $1::uuid
     AND um.id > COALESCE((SELECT last_read_message_id FROM chat_members
                            WHERE channel_id = ${channelExpr} AND user_id = $1::uuid), 0)
     AND um.created_at > (SELECT created_at FROM users WHERE id = $1::uuid))`;

const LAST_MESSAGE_SQL = channelExpr => `
  LEFT JOIN LATERAL (
    SELECT ${MESSAGE_FIELDS} FROM chat_messages m LEFT JOIN users s ON s.id = m.sender_id
     WHERE m.channel_id = ${channelExpr} AND m.deleted_at IS NULL
     ORDER BY m.id DESC LIMIT 1
  ) lm ON TRUE`;

// GET /api/chat/conversations — group + a direct chat with every active
// user; admins also get `monitored` (other people's direct chats).
router.get(
  '/conversations',
  requirePermission('chat', 'view'),
  wrap(async (req, res) => {
    const me = req.user.id;

    const group = await query(
      `SELECT c.id AS "channelId", c.name, ${UNREAD_SQL('c.id')} AS unread, to_jsonb(lm) AS "lastMessage"
         FROM chat_channels c ${LAST_MESSAGE_SQL('c.id')}
        WHERE c.key = '${GROUP_KEY}'`,
      [me]
    );

    const direct = await query(
      `SELECT u.id AS "userId", u.name, r.name AS role,
              'personal_' || least(u.id::text COLLATE "C", $1::uuid::text COLLATE "C")
                    || '_' || greatest(u.id::text COLLATE "C", $1::uuid::text COLLATE "C") AS "chatId",
              COALESCE(${UNREAD_SQL('c.id')}, 0) AS unread,
              to_jsonb(lm) AS "lastMessage"
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN chat_channels c
                ON c.key = 'personal_' || least(u.id::text COLLATE "C", $1::uuid::text COLLATE "C")
                        || '_' || greatest(u.id::text COLLATE "C", $1::uuid::text COLLATE "C")
         ${LAST_MESSAGE_SQL('c.id')}
        WHERE u.id <> $1::uuid AND u.deleted_at IS NULL AND u.status = 'Active'
        ORDER BY (lm.timestamp IS NULL), lm.timestamp DESC, u.name`,
      [me]
    );

    let monitored = [];
    if (req.user.roleKey === 'admin') {
      const result = await query(
        `SELECT c.key AS "chatId",
                json_build_array(
                  json_build_object('id', u1.id, 'name', u1.name),
                  json_build_object('id', u2.id, 'name', u2.name)) AS users,
                to_jsonb(lm) AS "lastMessage"
           FROM chat_channels c
           JOIN users u1 ON u1.id = split_part(substring(c.key FROM 10), '_', 1)::uuid
           JOIN users u2 ON u2.id = split_part(substring(c.key FROM 10), '_', 2)::uuid
           ${LAST_MESSAGE_SQL('c.id')}
          WHERE c.type = 'direct' AND u1.id <> $1 AND u2.id <> $1 AND lm.id IS NOT NULL
          ORDER BY lm.timestamp DESC`,
        [me]
      );
      monitored = result.rows;
    }

    const g = group.rows[0];
    res.json({
      group: { chatId: GROUP_KEY, name: g.name, unread: g.unread, lastMessage: g.lastMessage },
      direct: direct.rows,
      monitored,
    });
  })
);

// GET /api/chat/:chatId/messages?beforeId=&limit= — oldest first.
// Opening a chat marks it read (not for an admin just monitoring).
router.get(
  '/:chatId/messages',
  requirePermission('chat', 'view'),
  validate(z.object({
    beforeId: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  }), 'query'),
  wrap(async (req, res) => {
    const chat = chatFor(req.user, req.params.chatId);
    const channelId = await findChannel({ query }, chat.key);
    if (!channelId) return res.json({ chatId: chat.key, data: [], hasMore: false });

    const limit = req.validQuery.limit || 50;
    const { rows } = await query(
      `SELECT ${MESSAGE_FIELDS} FROM chat_messages m LEFT JOIN users s ON s.id = m.sender_id
        WHERE m.channel_id = $1 AND m.deleted_at IS NULL AND ($2::bigint IS NULL OR m.id < $2)
        ORDER BY m.id DESC LIMIT $3`,
      [channelId, req.validQuery.beforeId ?? null, limit + 1]
    );
    const hasMore = rows.length > limit;
    const data = rows.slice(0, limit).reverse();

    if (chat.isParticipant) await markRead({ query }, channelId, req.user.id);
    res.json({ chatId: chat.key, data, hasMore, monitoring: !chat.isParticipant });
  })
);

// POST /api/chat/:chatId/messages  { text }
router.post(
  '/:chatId/messages',
  requirePermission('chat', 'create'),
  validate(z.object({ text: requiredText(4000) })),
  wrap(async (req, res) => {
    const chat = chatFor(req.user, req.params.chatId, { forSending: true });
    const message = await tx(async db => {
      const channelId = chat.type === 'group' ? await findChannel(db, GROUP_KEY) : await ensureDirectChannel(db, chat);
      const { rows } = await db.query(
        `INSERT INTO chat_messages (channel_id, sender_id, body) VALUES ($1, $2, $3) RETURNING id`,
        [channelId, req.user.id, req.body.text]
      );
      await markRead(db, channelId, req.user.id);
      const full = await db.query(
        `SELECT ${MESSAGE_FIELDS} FROM chat_messages m LEFT JOIN users s ON s.id = m.sender_id WHERE m.id = $1`,
        [rows[0].id]
      );
      return full.rows[0];
    });
    res.status(201).json({ chatId: chat.key, data: message });
  })
);

// POST /api/chat/:chatId/read
router.post(
  '/:chatId/read',
  requirePermission('chat', 'view'),
  wrap(async (req, res) => {
    const chat = chatFor(req.user, req.params.chatId);
    const channelId = await findChannel({ query }, chat.key);
    if (channelId && chat.isParticipant) await markRead({ query }, channelId, req.user.id);
    res.status(204).end();
  })
);

// DELETE /api/chat/messages/:messageId — your own message, or anyone's with chat.delete
router.delete(
  '/messages/:messageId',
  requirePermission('chat', 'view'),
  wrap(async (req, res) => {
    if (!/^\d+$/.test(req.params.messageId)) throw notFound('Message');
    const { rows } = await query(
      `SELECT id, sender_id, body FROM chat_messages WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.messageId]
    );
    const message = rows[0];
    if (!message) throw notFound('Message');
    if (message.sender_id !== req.user.id && !can(req.user, 'chat', 'delete')) throw forbidden();

    await query(`UPDATE chat_messages SET deleted_at = now() WHERE id = $1`, [message.id]);
    if (message.sender_id !== req.user.id) {
      await audit(req, 'chat.delete_message', 'chat_message', message.id, { senderId: message.sender_id, text: message.body });
    }
    res.status(204).end();
  })
);

module.exports = router;
