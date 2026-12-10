const express = require('express');
const config = require('../config');
const { query, tx } = require('../db');
const { ApiError, badRequest, wrap } = require('../lib/errors');
const { z, validate } = require('../lib/validate');
const { verifyPassword, hashPassword, passwordProblem, burnPasswordCheck } = require('../lib/password');
const { signAccessToken, newRefreshToken, hashToken } = require('../lib/tokens');
const { loadAuthContext, can } = require('../lib/rbac');
const { audit } = require('../lib/audit');
const { authenticate, requirePasswordChanged } = require('../middleware/auth');

const router = express.Router();

function publicUser(ctx) {
  return {
    id: ctx.id,
    name: ctx.name,
    email: ctx.email,
    role: ctx.role,
    scope: ctx.scope,
    mustChangePassword: ctx.mustChangePassword,
    permissionsVersion: ctx.permissionsVersion,
    permissions: ctx.permissions,
    teamAgentIds: ctx.agentIds, // managers: the agents they supervise
  };
}

async function issueTokens(ctx, req, db = { query }) {
  const refreshToken = newRefreshToken();
  await db.query(
    `INSERT INTO user_sessions (user_id, refresh_token_hash, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(days => $5))`,
    [ctx.id, hashToken(refreshToken), req.ip || null, (req.headers['user-agent'] || '').slice(0, 300), config.refreshTokenDays]
  );
  return { accessToken: signAccessToken(ctx), refreshToken, tokenType: 'Bearer', expiresIn: config.accessTokenTtl };
}

const invalidLogin = () => new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');

// POST /api/auth/login  { email, password }
router.post(
  '/login',
  validate(z.object({ email: z.string().trim().min(1).max(254), password: z.string().min(1).max(200) })),
  wrap(async (req, res) => {
    const { email, password } = req.body;
    const { rows } = await query(
      `SELECT id, password_hash, status, failed_login_count, locked_until
         FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email]
    );
    const user = rows[0];

    if (!user) {
      await burnPasswordCheck(password);
      throw invalidLogin();
    }
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw new ApiError(423, 'ACCOUNT_LOCKED', `Too many failed attempts. Try again in ${config.lockMinutes} minutes.`);
    }

    if (!(await verifyPassword(password, user.password_hash))) {
      const fails = user.failed_login_count + 1;
      const lock = fails >= config.maxFailedLogins;
      await query(
        `UPDATE users
            SET failed_login_count = $2,
                locked_until = CASE WHEN $3 THEN now() + make_interval(mins => $4) ELSE locked_until END
          WHERE id = $1`,
        [user.id, lock ? 0 : fails, lock, config.lockMinutes]
      );
      await audit({ ip: req.ip }, lock ? 'auth.locked' : 'auth.login_failed', 'user', user.id);
      throw invalidLogin();
    }

    if (user.status !== 'Active') {
      throw new ApiError(403, 'ACCOUNT_DISABLED', 'This account is not active. Please contact an admin.');
    }

    await query(
      `UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1`,
      [user.id]
    );

    const ctx = await loadAuthContext(user.id);
    const tokens = await issueTokens(ctx, req);
    await audit({ user: ctx, ip: req.ip }, 'auth.login', 'user', ctx.id);
    res.json({ ...tokens, user: publicUser(ctx) });
  })
);

// POST /api/auth/refresh  { refreshToken } -> new token pair (old one is revoked)
router.post(
  '/refresh',
  validate(z.object({ refreshToken: z.string().min(20).max(200) })),
  wrap(async (req, res) => {
    const tokenHash = hashToken(req.body.refreshToken);

    const result = await tx(async db => {
      const { rows } = await db.query(
        `SELECT id, user_id, expires_at, revoked_at FROM user_sessions
          WHERE refresh_token_hash = $1 FOR UPDATE`,
        [tokenHash]
      );
      const session = rows[0];
      if (!session) throw new ApiError(401, 'TOKEN_INVALID', 'Please sign in again.');

      if (session.revoked_at) {
        // A revoked token being reused means it may have been stolen:
        // end every session of this user.
        await db.query(`UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [session.user_id]);
        return { reuse: true };
      }
      if (new Date(session.expires_at) <= new Date()) throw new ApiError(401, 'TOKEN_EXPIRED', 'Please sign in again.');

      const ctx = await loadAuthContext(session.user_id, db);
      if (!ctx) throw new ApiError(401, 'ACCOUNT_DISABLED', 'This account is not active.');

      await db.query(`UPDATE user_sessions SET revoked_at = now() WHERE id = $1`, [session.id]);
      const tokens = await issueTokens(ctx, req, db);
      return { tokens, ctx };
    });

    if (result.reuse) throw new ApiError(401, 'TOKEN_REUSED', 'Session ended for security. Please sign in again.');
    res.json({ ...result.tokens, user: publicUser(result.ctx) });
  })
);

// POST /api/auth/logout  { refreshToken }
router.post(
  '/logout',
  validate(z.object({ refreshToken: z.string().max(200).optional() })),
  wrap(async (req, res) => {
    if (req.body.refreshToken) {
      await query(
        `UPDATE user_sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL`,
        [hashToken(req.body.refreshToken)]
      );
    }
    res.status(204).end();
  })
);

// GET /api/auth/me — current user, role and permission matrix
router.get('/me', authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// POST /api/auth/change-password  { currentPassword, newPassword }
// Always allowed while a temporary password must be changed. Otherwise only
// with the "Change Own Password" permission (admins always have it).
// Ends all other sessions.
router.post(
  '/change-password',
  authenticate,
  validate(z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().max(200) })),
  wrap(async (req, res) => {
    if (!req.user.mustChangePassword && !can(req.user, 'password', 'edit')) {
      throw new ApiError(403, 'FORBIDDEN', 'Changing your own password is not enabled for your account. Ask an admin.');
    }
    const { currentPassword, newPassword } = req.body;
    const problem = passwordProblem(newPassword);
    if (problem) throw badRequest(problem);
    if (currentPassword === newPassword) throw badRequest('New password must be different from the current one.');

    const { rows } = await query(`SELECT password_hash FROM users WHERE id = $1`, [req.user.id]);
    if (!(await verifyPassword(currentPassword, rows[0].password_hash))) {
      throw new ApiError(400, 'WRONG_PASSWORD', 'Current password is incorrect.');
    }

    const newHash = await hashPassword(newPassword);
    const tokens = await tx(async db => {
      await db.query(
        `UPDATE users SET password_hash = $2, must_change_password = FALSE, password_changed_at = now()
          WHERE id = $1`,
        [req.user.id, newHash]
      );
      await db.query(`UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [req.user.id]);
      const ctx = await loadAuthContext(req.user.id, db);
      return { tokens: await issueTokens(ctx, req, db), ctx };
    });

    await audit(req, 'auth.password_changed', 'user', req.user.id);
    res.json({ ...tokens.tokens, user: publicUser(tokens.ctx) });
  })
);

// PATCH /api/auth/profile  { name?, phone? } — any user's own profile
// (the settings page "Admin Name" field). Email and role stay admin-managed.
router.patch(
  '/profile',
  authenticate,
  requirePasswordChanged,
  validate(z.object({
    name: z.string().trim().min(1, 'Required').max(120).optional(),
    phone: z.preprocess(v => (v === '' ? null : v), z.string().trim().max(40).nullable().optional()),
  })),
  wrap(async (req, res) => {
    const { name, phone } = req.body;
    await query(
      `UPDATE users SET name = COALESCE($2, name), phone = CASE WHEN $4 THEN $3 ELSE phone END WHERE id = $1`,
      [req.user.id, name ?? null, phone ?? null, phone !== undefined]
    );
    await audit(req, 'auth.profile', 'user', req.user.id, { name: req.user.name }, { name: name ?? req.user.name });
    const ctx = await loadAuthContext(req.user.id);
    res.json({ user: publicUser(ctx) });
  })
);

module.exports = router;
module.exports.publicUser = publicUser;
