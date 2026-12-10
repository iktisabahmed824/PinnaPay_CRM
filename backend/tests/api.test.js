// Auth, users/permissions and leads — end-to-end against a real test database.
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/pinnapay_test npm test
// The database name must contain "test": its public schema is wiped first.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool, api, onboard, startTestApp, stopTestApp, createAdmin, baseUrl, NEW_PASSWORD } = require('./helpers');

before(startTestApp);
after(stopTestApp);

const s = {}; // shared state between the ordered tests below

test('health check', async () => {
  const res = await api('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('admin first login: wrong password, forced password change', async () => {
  await createAdmin(pool, { email: 'admin@test.com', name: 'Admin One', password: 'TempPass123' });

  const wrong = await api('POST', '/auth/login', { body: { email: 'admin@test.com', password: 'nope' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');

  const unknown = await api('POST', '/auth/login', { body: { email: 'ghost@test.com', password: 'nope' } });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.error.code, 'INVALID_CREDENTIALS');

  const login = await api('POST', '/auth/login', { body: { email: 'ADMIN@test.com', password: 'TempPass123' } });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.mustChangePassword, true);
  assert.equal(login.body.user.role, 'Admin');

  const blocked = await api('GET', '/leads', { token: login.body.accessToken });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

  const me = await api('GET', '/auth/me', { token: login.body.accessToken });
  assert.equal(me.status, 200);

  const weak = await api('POST', '/auth/change-password', {
    token: login.body.accessToken, body: { currentPassword: 'TempPass123', newPassword: 'short' },
  });
  assert.equal(weak.status, 400);

  const changed = await api('POST', '/auth/change-password', {
    token: login.body.accessToken, body: { currentPassword: 'TempPass123', newPassword: NEW_PASSWORD },
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.user.mustChangePassword, false);
  s.admin = changed.body.accessToken;
  s.adminId = changed.body.user.id;

  const ok = await api('GET', '/leads', { token: s.admin });
  assert.equal(ok.status, 200);
});

test('admin creates manager and agents, assigns a team', async () => {
  const mk = async (name, email, role, extra = {}) => {
    const res = await api('POST', '/users', { token: s.admin, body: { name, email, role, ...extra } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.ok(res.body.tempPassword.length >= 12);
    return res.body;
  };
  const a1 = await mk('Ali Shah', 'ali@test.com', 'Agent');
  const a2 = await mk('Sara Khan', 'sara@test.com', 'Agent');
  const m1 = await mk('Mona Manager', 'mona@test.com', 'Manager', { assignedAgents: [a1.data.id] });
  assert.deepEqual(m1.data.assignedAgents, [a1.data.id]);

  // role defaults: manager has applications (view/create/edit), no attendance / users
  assert.equal(m1.data.permissions.applications.view, true);
  assert.equal(m1.data.permissions.applications.create, true);
  assert.equal(m1.data.permissions.applications.delete, false);
  assert.equal(a1.data.permissions.applications.view, false);
  assert.equal(m1.data.permissions.attendance.view, true);   // own records only
  assert.equal(m1.data.permissions.attendance.export, true);
  assert.equal(m1.data.permissions.attendance.create, false);
  assert.equal(a1.data.permissions.attendance.view, true);   // own records only
  assert.equal(a1.data.permissions.attendance.export, false);
  assert.equal(m1.data.permissions.reports.view, true);
  // agent also has no reports
  assert.equal(a1.data.permissions.reports.view, false);
  assert.equal(a1.data.permissions.leads.create, true);

  const dup = await api('POST', '/users', { token: s.admin, body: { name: 'X', email: 'ALI@test.com', role: 'Agent' } });
  assert.equal(dup.status, 409);

  s.a1Id = a1.data.id;
  s.a2Id = a2.data.id;
  s.m1Id = m1.data.id;
  s.a1 = (await onboard('ali@test.com', a1.tempPassword)).accessToken;
  s.a2 = (await onboard('sara@test.com', a2.tempPassword)).accessToken;
  s.m1 = (await onboard('mona@test.com', m1.tempPassword)).accessToken;
});

test('agents cannot use user management, but can read the lookup list', async () => {
  const list = await api('GET', '/users', { token: s.a1 });
  assert.equal(list.status, 403);
  const lookup = await api('GET', '/users/lookup', { token: s.a1 });
  assert.equal(lookup.status, 200);
  assert.ok(lookup.body.data.some(u => u.name === 'Sara Khan'));
});

test('agent creates a lead: auto-assigned, form values parsed', async () => {
  const res = await api('POST', '/leads', {
    token: s.a1,
    body: {
      business: 'Sunrise Cafe', contact: 'Michael Brown', phone: '+1 415 555 0134', email: '',
      category: 'Cafe', status: 'Interested', priority: 'High',
      offeredDevice: 'Clover Flex', offeredQuantity: '2', offeredRate: '2.6%', monthlyVolume: '$25,000',
      note: 'Interested in Clover Flex pricing.',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const lead = res.body.data;
  assert.match(lead.code, /^L-\d+$/);
  assert.equal(lead.agentId, s.a1Id);
  assert.equal(lead.agent, 'Ali Shah');
  assert.equal(lead.offeredDevice, 'Clover Flex');
  assert.equal(lead.offeredQuantity, 2);
  assert.equal(lead.offeredRate, 2.6);
  assert.equal(lead.monthlyVolume, 25000);
  assert.equal(lead.email, null);
  s.lead1 = lead.id;

  const other = await api('POST', '/leads', { token: s.a1, body: { business: 'Corner Stop', agentId: s.a2Id } });
  assert.equal(other.status, 403);

  const badDevice = await api('POST', '/leads', { token: s.a1, body: { business: 'X Cafe', offeredDevice: 'iPhone' } });
  assert.equal(badDevice.status, 400);

  const invalid = await api('POST', '/leads', { token: s.a1, body: { phone: '123' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
  assert.ok(invalid.body.error.details.some(d => d.field === 'business'));
});

test('duplicate lead warning and override', async () => {
  const dup = await api('POST', '/leads', { token: s.a1, body: { business: 'Other Name', phone: '(415) 555-0134' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'POSSIBLE_DUPLICATE');
  assert.equal(dup.body.error.details.duplicate.business, 'Sunrise Cafe');

  const forced = await api('POST', '/leads', {
    token: s.a1, body: { business: 'Other Name', phone: '(415) 555-0134', allowDuplicate: true },
  });
  assert.equal(forced.status, 201);
  s.lead2 = forced.body.data.id;
});

test('data scope: manager sees team leads, other agent sees nothing', async () => {
  const mine = await api('GET', '/leads', { token: s.m1 });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.total, 2);

  const other = await api('GET', '/leads', { token: s.a2 });
  assert.equal(other.body.total, 0);
  const peek = await api('GET', `/leads/${s.lead1}`, { token: s.a2 });
  assert.equal(peek.status, 404);

  const all = await api('GET', '/leads?search=sunrise', { token: s.admin });
  assert.equal(all.body.total, 1);
});

test('manager can only assign within their team and can update status', async () => {
  const outside = await api('PATCH', `/leads/${s.lead1}`, { token: s.m1, body: { agentId: s.a2Id } });
  assert.equal(outside.status, 403);

  const status = await api('PATCH', `/leads/${s.lead1}`, { token: s.m1, body: { status: 'Negotiation' } });
  assert.equal(status.status, 200);
  assert.equal(status.body.data.status, 'Negotiation');

  const detail = await api('GET', `/leads/${s.lead1}`, { token: s.a1 });
  assert.ok(detail.body.data.activity.some(a => a.text === 'Status changed from Interested to Negotiation'));
});

test('per-user toggles: admin grants and revokes, locked ones refused', async () => {
  const before = await api('DELETE', `/leads/${s.lead2}`, { token: s.a1 });
  assert.equal(before.status, 403);

  const grant = await api('PUT', `/users/${s.a1Id}/permissions`, {
    token: s.admin, body: { permissions: { leads: { delete: true } } },
  });
  assert.equal(grant.status, 200);
  assert.equal(grant.body.data.permissions.leads.delete, true);
  assert.equal(grant.body.data.overridden.leads.delete, true);
  assert.equal(grant.body.data.roleDefaults.leads.delete, false);

  const del = await api('DELETE', `/leads/${s.lead2}`, { token: s.a1 });
  assert.equal(del.status, 204);

  const revokeView = await api('PUT', `/users/${s.a1Id}/permissions`, {
    token: s.admin, body: { permissions: { leads: { view: false } } },
  });
  assert.equal(revokeView.status, 200);
  const hidden = await api('GET', '/leads', { token: s.a1 });
  assert.equal(hidden.status, 403);

  const reset = await api('POST', `/users/${s.a1Id}/permissions/reset`, { token: s.admin });
  assert.equal(reset.body.data.permissions.leads.view, true);
  assert.equal(reset.body.data.permissions.leads.delete, false);
  assert.equal(reset.body.data.overridden.leads.delete, false);

  const locked = await api('PUT', `/users/${s.a1Id}/permissions`, {
    token: s.admin, body: { permissions: { users: { view: true } } },
  });
  assert.equal(locked.status, 400);
  assert.deepEqual(locked.body.error.details.locked, ['users.view']);

  const adminToggle = await api('PUT', `/users/${s.adminId}/permissions`, {
    token: s.admin, body: { permissions: { leads: { view: false } } },
  });
  assert.equal(adminToggle.status, 400);

  // applications is OFF by default for agents but the admin may switch it on
  const apps = await api('PUT', `/users/${s.a1Id}/permissions`, {
    token: s.admin, body: { permissions: { applications: { view: true } } },
  });
  assert.equal(apps.body.data.permissions.applications.view, true);
});

test('notes and follow-ups', async () => {
  const note = await api('POST', `/leads/${s.lead1}/notes`, { token: s.a1, body: { text: 'Called, wants a demo.' } });
  assert.equal(note.status, 201);

  const fu = await api('POST', `/leads/${s.lead1}/followups`, {
    token: s.a1, body: { at: '2026-12-10T15:00:00Z', note: 'Demo call' },
  });
  assert.equal(fu.status, 201);

  const done = await api('PATCH', `/leads/${s.lead1}/followups/${fu.body.data.id}`, { token: s.a1, body: { done: true } });
  assert.equal(done.status, 200);
  assert.equal(done.body.data.done, true);

  const detail = await api('GET', `/leads/${s.lead1}`, { token: s.a1 });
  assert.equal(detail.body.data.notes.length, 2); // initial note + this one
  assert.equal(detail.body.data.followups.length, 1);
  assert.ok(detail.body.data.activity.some(a => a.text === 'Follow-up completed'));
});

test('export CSV (permission + formula injection guard) and import', async () => {
  const noExport = await api('GET', '/leads/export', { token: s.m1 });
  assert.equal(noExport.status, 403);

  await api('POST', '/leads', { token: s.admin, body: { business: '=HYPERLINK("http://evil")', phone: '999' } });
  const csv = await api('GET', '/leads/export', { token: s.admin });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.body, /Sunrise Cafe/);
  assert.match(csv.body, /"'=HYPERLINK\(""http:\/\/evil""\)"/);

  const imported = await api('POST', '/leads/import', {
    token: s.admin,
    body: { rows: [{ business: 'Import One', phone: '111 222' }, { business: 'sunrise cafe' }, { phone: 'no name' }] },
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.created, 1);
  assert.equal(imported.body.skipped.length, 2);
});

test('account lockout after repeated failures, unlocked by admin reset', async () => {
  for (let i = 0; i < 5; i += 1) {
    const res = await api('POST', '/auth/login', { body: { email: 'sara@test.com', password: 'wrong-pass-1' } });
    assert.equal(res.status, 401);
  }
  const locked = await api('POST', '/auth/login', { body: { email: 'sara@test.com', password: NEW_PASSWORD } });
  assert.equal(locked.status, 423);

  const reset = await api('POST', `/users/${s.a2Id}/reset-password`, { token: s.admin });
  assert.equal(reset.status, 200);
  const relogin = await api('POST', '/auth/login', { body: { email: 'sara@test.com', password: reset.body.tempPassword } });
  assert.equal(relogin.status, 200);
  assert.equal(relogin.body.user.mustChangePassword, true);
});

test('deactivated user is cut off immediately', async () => {
  const agentToken = (await api('POST', '/auth/login', { body: { email: 'ali@test.com', password: NEW_PASSWORD } })).body.accessToken;
  const off = await api('PATCH', `/users/${s.a1Id}`, { token: s.admin, body: { status: 'Inactive' } });
  assert.equal(off.status, 200);
  const res = await api('GET', '/leads', { token: agentToken });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'ACCOUNT_DISABLED');
  await api('PATCH', `/users/${s.a1Id}`, { token: s.admin, body: { status: 'Active' } });
});

test('admins cannot lock themselves out', async () => {
  const demote = await api('PATCH', `/users/${s.adminId}`, { token: s.admin, body: { role: 'Agent' } });
  assert.equal(demote.status, 400);
  const del = await api('DELETE', `/users/${s.adminId}`, { token: s.admin });
  assert.equal(del.status, 400);
});

test('refresh token rotation and reuse detection', async () => {
  const login = await api('POST', '/auth/login', { body: { email: 'ali@test.com', password: NEW_PASSWORD } });
  const first = login.body.refreshToken;

  const r1 = await api('POST', '/auth/refresh', { body: { refreshToken: first } });
  assert.equal(r1.status, 200);
  assert.notEqual(r1.body.refreshToken, first);

  const reuse = await api('POST', '/auth/refresh', { body: { refreshToken: first } });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.body.error.code, 'TOKEN_REUSED');

  // reuse ended every session, including the rotated one
  const after = await api('POST', '/auth/refresh', { body: { refreshToken: r1.body.refreshToken } });
  assert.equal(after.status, 401);

  const logoutLogin = await api('POST', '/auth/login', { body: { email: 'ali@test.com', password: NEW_PASSWORD } });
  const out = await api('POST', '/auth/logout', { body: { refreshToken: logoutLogin.body.refreshToken } });
  assert.equal(out.status, 204);
  const dead = await api('POST', '/auth/refresh', { body: { refreshToken: logoutLogin.body.refreshToken } });
  assert.equal(dead.status, 401);
});

test('role change resets toggles and team links', async () => {
  const res = await api('PATCH', `/users/${s.a1Id}`, { token: s.admin, body: { role: 'Manager' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.role, 'Manager');
  assert.equal(res.body.data.permissions.applications.view, true);  // manager default
  assert.equal(res.body.data.permissions.applications.delete, false);
  assert.equal(res.body.data.permissions.reports.view, true);       // manager default

  const manager = await api('GET', `/users/${s.m1Id}`, { token: s.admin });
  assert.deepEqual(manager.body.data.assignedAgents, []);
});

test('changing your own password needs the "Change Own Password" toggle', async () => {
  // Sara: agent, temp password was reset earlier -> forced change is always allowed
  const reset = await api('POST', `/users/${s.a2Id}/reset-password`, { token: s.admin, body: { password: 'GivenByAdmin1' } });
  assert.equal(reset.body.tempPassword, 'GivenByAdmin1');
  const forced = await onboard('sara@test.com', 'GivenByAdmin1');
  assert.equal(forced.user.permissions.password.edit, false);

  // voluntary change without the toggle -> refused
  const denied = await api('POST', '/auth/change-password', {
    token: forced.accessToken, body: { currentPassword: NEW_PASSWORD, newPassword: 'Another12345' },
  });
  assert.equal(denied.status, 403);

  // admin switches it on -> allowed
  await api('PUT', `/users/${s.a2Id}/permissions`, { token: s.admin, body: { permissions: { password: { edit: true } } } });
  const allowed = await api('POST', '/auth/change-password', {
    token: forced.accessToken, body: { currentPassword: NEW_PASSWORD, newPassword: 'Another12345' },
  });
  assert.equal(allowed.status, 200);

  // admins can always change their own
  const adminChange = await api('POST', '/auth/change-password', {
    token: s.admin, body: { currentPassword: NEW_PASSWORD, newPassword: 'AdminChanged123' },
  });
  assert.equal(adminChange.status, 200);
  s.admin = adminChange.body.accessToken;
  const back = await api('POST', '/auth/change-password', {
    token: s.admin, body: { currentPassword: 'AdminChanged123', newPassword: NEW_PASSWORD },
  });
  assert.equal(back.status, 200);
  s.admin = back.body.accessToken;

  // a weak admin-chosen reset password is refused
  const weak = await api('POST', `/users/${s.a2Id}/reset-password`, { token: s.admin, body: { password: 'short' } });
  assert.equal(weak.status, 400);
});

test('unknown route and bad JSON', async () => {
  const missing = await api('GET', '/nothing-here', { token: s.admin });
  assert.equal(missing.status, 404);

  const res = await fetch(`${baseUrl()}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad',
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, 'INVALID_JSON');
});
