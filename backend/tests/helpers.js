// Shared test setup: wipes the TEST database, runs migrations, starts the app.
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to an empty PostgreSQL database whose name contains "test".');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-0123456789abcdef';
process.env.BCRYPT_ROUNDS = '4';
process.env.NODE_ENV = 'test';
process.env.UPLOADS_DIR = path.join(os.tmpdir(), `pinnapay-test-uploads-${process.pid}`);

const { pool } = require('../src/db');
const app = require('../src/app');
const { migrate } = require('../scripts/migrate');
const { createAdmin } = require('../scripts/create-admin');

const NEW_PASSWORD = 'NewPass12345';
const ctx = { base: null, server: null };

async function startTestApp() {
  const { rows } = await pool.query('SELECT current_database() AS db');
  if (!/test/i.test(rows[0].db)) throw new Error(`Refusing to wipe database "${rows[0].db}" (name must contain "test").`);
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, { log: () => {} });
  ctx.server = app.listen(0);
  ctx.base = `http://127.0.0.1:${ctx.server.address().port}`;
}

async function stopTestApp() {
  ctx.server?.close();
  await pool.end();
}

async function api(method, urlPath, { token, body } = {}) {
  const res = await fetch(ctx.base + (urlPath.startsWith('/uploads') ? '' : '/api') + urlPath, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get('content-type') || '';
  const data = res.status === 204 ? null
    : type.includes('json') ? await res.json()
      : type.startsWith('image/') ? Buffer.from(await res.arrayBuffer())
        : await res.text();
  return { status: res.status, body: data, headers: res.headers };
}

// First login with a temp password, then set NEW_PASSWORD. Returns the login payload.
async function onboard(email, tempPassword) {
  const login = await api('POST', '/auth/login', { body: { email, password: tempPassword } });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const changed = await api('POST', '/auth/change-password', {
    token: login.body.accessToken,
    body: { currentPassword: tempPassword, newPassword: NEW_PASSWORD },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  return changed.body;
}

// Admin + one manager with one agent + one agent outside the team.
async function seedTeam() {
  await createAdmin(pool, { email: 'admin@test.com', name: 'Admin One', password: 'TempPass123' });
  const admin = await onboard('admin@test.com', 'TempPass123');
  const mk = async (name, email, role, extra = {}) => {
    const res = await api('POST', '/users', { token: admin.accessToken, body: { name, email, role, ...extra } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const session = await onboard(email, res.body.tempPassword);
    return { id: res.body.data.id, token: session.accessToken };
  };
  const a1 = await mk('Ali Shah', 'ali@test.com', 'Agent');
  const a2 = await mk('Sara Khan', 'sara@test.com', 'Agent');
  const m1 = await mk('Mona Manager', 'mona@test.com', 'Manager', { assignedAgents: [a1.id] });
  return { admin: { id: admin.user.id, token: admin.accessToken }, a1, a2, m1 };
}

const baseUrl = () => ctx.base;

module.exports = { pool, api, onboard, seedTeam, startTestApp, stopTestApp, createAdmin, baseUrl, NEW_PASSWORD };
