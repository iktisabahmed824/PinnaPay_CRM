const path = require('path');

// Existing environment variables win over .env (tests rely on this).
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const env = process.env;

function required(name) {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  accessTokenTtl: env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenDays: Number(env.REFRESH_TOKEN_DAYS || 7),
  corsOrigins: (env.CORS_ORIGINS || 'http://127.0.0.1:5500,http://localhost:5500')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean),
  bcryptRounds: Number(env.BCRYPT_ROUNDS || 12),
  maxFailedLogins: Number(env.MAX_FAILED_LOGINS || 5),
  lockMinutes: Number(env.LOCK_MINUTES || 15),
  uploadsDir: path.resolve(env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads')),
  // serve the frontend from the repo root (set SERVE_FRONTEND=false to disable)
  serveFrontend: env.SERVE_FRONTEND !== 'false',
  frontendDir: path.resolve(env.FRONTEND_DIR || path.join(__dirname, '..', '..')),
};

// Cloud databases (Supabase, Neon, Azure...) need an encrypted connection.
//   DATABASE_SSL=true    -> encrypted (certificate not verified; fine for most hosts)
//   DATABASE_SSL=verify  -> encrypted + certificate verified
//   (unset)              -> plain connection, e.g. local PostgreSQL / Docker
const sslMode = String(env.DATABASE_SSL || '').toLowerCase();
config.databaseSsl = sslMode === 'verify'
  ? { rejectUnauthorized: true }
  : ['true', '1', 'yes', 'require'].includes(sslMode)
    ? { rejectUnauthorized: false }
    : false;
if (config.databaseSsl) {
  // an sslmode=... inside the URL would override the setting above
  const url = new URL(config.databaseUrl);
  url.searchParams.delete('sslmode');
  config.databaseUrl = url.toString();
}

if (config.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters long.');
}

module.exports = config;
