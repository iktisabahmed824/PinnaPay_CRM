const { ApiError, unauthorized, forbidden, wrap } = require('../lib/errors');
const { verifyAccessToken } = require('../lib/tokens');
const { loadAuthContext, can } = require('../lib/rbac');

// Reads "Authorization: Bearer <token>", loads the user fresh from the DB
// on every request so role/status/permission changes apply immediately.
const authenticate = wrap(async (req, res, next) => {
  const match = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!match) throw unauthorized();

  let payload;
  try {
    payload = verifyAccessToken(match[1]);
  } catch {
    throw new ApiError(401, 'TOKEN_INVALID', 'Your session has expired. Please sign in again.');
  }

  const ctx = await loadAuthContext(payload.sub);
  if (!ctx) throw new ApiError(401, 'ACCOUNT_DISABLED', 'This account is not active.');

  req.user = ctx;
  next();
});

// Blocks everything until a temporary password has been changed.
function requirePasswordChanged(req, res, next) {
  if (req.user?.mustChangePassword) {
    return next(new ApiError(403, 'PASSWORD_CHANGE_REQUIRED', 'Please change your temporary password first.'));
  }
  next();
}

const requirePermission = (module, action) => (req, res, next) =>
  can(req.user, module, action) ? next() : next(forbidden());

module.exports = { authenticate, requirePasswordChanged, requirePermission };
