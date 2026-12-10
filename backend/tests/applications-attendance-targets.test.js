// Applications, attendance and targets.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, seedTeam, startTestApp, stopTestApp } = require('./helpers');

let t; // admin, a1, a2, m1 (manager of a1)
const s = {};
const thisMonth = new Date().toISOString().slice(0, 7);

before(async () => {
  await startTestApp();
  t = await seedTeam();
});
after(stopTestApp);

// ---------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------
test('applications: off for agents by default, created from a lead by admin', async () => {
  const denied = await api('GET', '/applications', { token: t.a1.token });
  assert.equal(denied.status, 403);

  const lead = await api('POST', '/leads', {
    token: t.a1.token,
    body: { business: 'Oak & Stone', contact: 'David', phone: '408 555 0112', city: 'Fremont', state: 'CA',
      offeredDevice: 'Clover Mini', offeredQuantity: 3, offeredLease: 59.99, offeredRate: 2.75, offeredTransactionFee: 0.1 },
  });
  s.leadId = lead.body.data.id;

  const res = await api('POST', '/applications', {
    token: t.admin.token,
    body: { leadId: s.leadId, status: 'Submitted', documents: ['Owner ID', 'Voided Check'], date: '2026-12-02' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const app = res.body.data;
  assert.match(app.code, /^APP-\d+$/);
  assert.equal(app.business, 'Oak & Stone');
  assert.equal(app.owner, 'David');
  assert.equal(app.address, 'Fremont, CA, USA');
  assert.equal(app.device, 'Clover Mini');
  assert.equal(app.quantity, 3);
  assert.equal(app.lease, 59.99);
  assert.equal(app.rate, 2.75);
  assert.equal(app.agentId, t.a1.id); // follows the lead's agent
  assert.equal(app.date, '2026-12-02');
  assert.deepEqual(app.documents, ['Owner ID', 'Voided Check']);
  s.app1 = app.id;
});

test('applications: custom ID, validation, status history, stats', async () => {
  const custom = await api('POST', '/applications', {
    token: t.admin.token, body: { code: 'APP-777', business: 'Corner Stop', device: 'Clover Flex' },
  });
  assert.equal(custom.status, 201);
  assert.equal(custom.body.data.code, 'APP-777');
  assert.equal(custom.body.data.status, 'Draft');
  s.app2 = custom.body.data.id;

  const dupCode = await api('POST', '/applications', { token: t.admin.token, body: { code: 'APP-777', business: 'X' } });
  assert.equal(dupCode.status, 409);

  const badDoc = await api('POST', '/applications', { token: t.admin.token, body: { business: 'X', documents: ['Passport'] } });
  assert.equal(badDoc.status, 400);

  const review = await api('PATCH', `/applications/${s.app1}`, { token: t.admin.token, body: { status: 'Under Review' } });
  assert.equal(review.status, 200);

  const detail = await api('GET', `/applications/${s.app1}`, { token: t.admin.token });
  assert.deepEqual(detail.body.data.statusHistory.map(h => h.to), ['Submitted', 'Under Review']);
  assert.equal(detail.body.data.statusHistory[1].from, 'Submitted');
  assert.equal(detail.body.data.documentTypes.length, 6);

  const list = await api('GET', '/applications', { token: t.admin.token });
  assert.equal(list.body.total, 2);
  assert.equal(list.body.stats.underReview, 1);

  const search = await api('GET', '/applications?search=clover%20flex', { token: t.admin.token });
  assert.equal(search.body.total, 1);
});

test('applications: when switched on for an agent, only their own show', async () => {
  await api('PUT', `/users/${t.a1.id}/permissions`, {
    token: t.admin.token, body: { permissions: { applications: { view: true, edit: true } } },
  });
  const list = await api('GET', '/applications', { token: t.a1.token });
  assert.equal(list.status, 200);
  assert.equal(list.body.total, 1); // APP-777 is unassigned, so hidden
  const hidden = await api('GET', `/applications/${s.app2}`, { token: t.a1.token });
  assert.equal(hidden.status, 404);

  const docs = await api('PATCH', `/applications/${s.app1}`, {
    token: t.a1.token, body: { documents: ['Owner ID', 'Voided Check', 'Bank Statement'] },
  });
  assert.equal(docs.body.data.documents.length, 3);

  const csv = await api('GET', '/applications/export', { token: t.admin.token });
  assert.match(csv.body, /Oak & Stone/);

  const del = await api('DELETE', `/applications/${s.app2}`, { token: t.admin.token });
  assert.equal(del.status, 204);
});

// ---------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------
test('attendance: admin records by employee code, hours computed, night shift', async () => {
  const cannotAdd = await api('POST', '/attendance', {
    token: t.m1.token, body: { userId: t.m1.id, date: '2026-12-01', status: 'Present' },
  });
  assert.equal(cannotAdd.status, 403); // managers can view/export their own, not add

  await api('PATCH', `/users/${t.a1.id}`, { token: t.admin.token, body: { employeeCode: 'PP-001' } });

  const day = await api('POST', '/attendance', {
    token: t.admin.token,
    body: { employeeId: 'pp-001', date: '2026-12-01', status: 'Present', checkIn: '09:00', checkOut: '17:30' },
  });
  assert.equal(day.status, 201, JSON.stringify(day.body));
  assert.equal(day.body.data.employee, 'Ali Shah');
  assert.equal(day.body.data.employeeId, 'PP-001');
  assert.equal(day.body.data.workedMinutes, 510);
  assert.equal(day.body.data.workingHours, '8h 30m');
  s.att1 = day.body.data.id;

  const night = await api('POST', '/attendance', {
    token: t.admin.token,
    body: { userId: t.a2.id, date: '2026-12-01', status: 'Late', checkIn: '21:00', checkOut: '06:00' },
  });
  assert.equal(night.status, 201);
  assert.equal(night.body.data.workedMinutes, 540); // 21:00 -> 06:00 next day = 9h
  assert.equal(night.body.data.workingHours, '9h 0m');

  const dup = await api('POST', '/attendance', {
    token: t.admin.token, body: { userId: t.a1.id, date: '2026-12-01', status: 'Present' },
  });
  assert.equal(dup.status, 409);

  const badTime = await api('POST', '/attendance', {
    token: t.admin.token, body: { userId: t.a1.id, date: '2026-12-02', status: 'Present', checkIn: '25:00' },
  });
  assert.equal(badTime.status, 400);

  const absent = await api('POST', '/attendance', {
    token: t.admin.token, body: { userId: t.m1.id, date: '2026-12-01', status: 'Absent', checkIn: '' },
  });
  assert.equal(absent.status, 201);
  assert.equal(absent.body.data.workingHours, '-');

  const list = await api('GET', '/attendance?statsDate=2026-12-01', { token: t.admin.token });
  assert.equal(list.body.total, 3);
  assert.equal(list.body.stats.present, 1);
  assert.equal(list.body.stats.late, 1);
  assert.equal(list.body.stats.absent, 1);
  assert.equal(list.body.stats.totalEmployees, 4);
});

test('attendance: managers and agents see only their own; admin reports one, several or all', async () => {
  // manager: only their own record (not their agent Ali's)
  const mgrList = await api('GET', '/attendance', { token: t.m1.token });
  assert.equal(mgrList.status, 200);
  assert.deepEqual(mgrList.body.data.map(r => r.employee), ['Mona Manager']);
  assert.equal(mgrList.body.stats.totalEmployees, 1);
  const peek = await api('GET', `/attendance?userId=${t.a1.id}`, { token: t.m1.token });
  assert.equal(peek.body.total, 0); // filtering for someone else gives nothing

  // agent: only their own
  const aliList = await api('GET', '/attendance', { token: t.a1.token });
  assert.deepEqual(aliList.body.data.map(r => r.employee), ['Ali Shah']);
  const aliExport = await api('GET', '/attendance/export', { token: t.a1.token });
  assert.equal(aliExport.status, 403); // agents can view, not export

  // manager export = own records only
  const mgrCsv = await api('GET', '/attendance/export', { token: t.m1.token });
  assert.equal(mgrCsv.status, 200);
  assert.match(mgrCsv.body, /Mona Manager/);
  assert.doesNotMatch(mgrCsv.body, /Ali Shah|Sara Khan/);

  // even with edit switched on, a manager can only change their own
  await api('PUT', `/users/${t.m1.id}/permissions`, {
    token: t.admin.token, body: { permissions: { attendance: { create: true, edit: true } } },
  });
  const outside = await api('POST', '/attendance', {
    token: t.m1.token, body: { userId: t.a1.id, date: '2026-12-02', status: 'Present' },
  });
  assert.equal(outside.status, 403);
  const notMine = await api('PATCH', `/attendance/${s.att1}`, { token: t.m1.token, body: { checkOut: '18:00' } });
  assert.equal(notMine.status, 404);

  const edit = await api('PATCH', `/attendance/${s.att1}`, { token: t.admin.token, body: { checkOut: '18:00' } });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.data.workingHours, '9h 0m');
  assert.equal(edit.body.data.editedBy, 'Admin One');

  const noDelete = await api('DELETE', `/attendance/${s.att1}`, { token: t.m1.token });
  assert.equal(noDelete.status, 403); // no delete permission

  // admin: everyone, one person, or several (Excel-friendly columns)
  const csv = await api('GET', '/attendance/export', { token: t.admin.token });
  assert.match(csv.body, /Employee,Employee ID,Date,Check In,Check Out,Working Hours,Status/);
  assert.match(csv.body, /Ali Shah,PP-001,2026-12-01,09:00,18:00,9h 0m,Present/);
  assert.match(csv.body, /Sara Khan/);
  const one = await api('GET', `/attendance/export?userIds=${t.a2.id}`, { token: t.admin.token });
  assert.match(one.body, /Sara Khan,.*,21:00,06:00,9h 0m,Late/);
  assert.doesNotMatch(one.body, /Ali Shah|Mona Manager/);
  const two = await api('GET', `/attendance?userIds=${t.a1.id},${t.m1.id}`, { token: t.admin.token });
  assert.deepEqual(two.body.data.map(r => r.employee).sort(), ['Ali Shah', 'Mona Manager']);
  const bad = await api('GET', '/attendance?userIds=nope', { token: t.admin.token });
  assert.equal(bad.status, 400);

  const del = await api('DELETE', `/attendance/${s.att1}`, { token: t.admin.token });
  assert.equal(del.status, 204);
});

// ---------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------
test('targets: manager sets team targets, actuals come from CRM data', async () => {
  const agentCreate = await api('POST', '/targets', { token: t.a1.token, body: { userId: t.a1.id, month: thisMonth } });
  assert.equal(agentCreate.status, 403);

  // this month Ali already has 1 lead (Oak & Stone); close it and convert another
  await api('PATCH', `/leads/${s.leadId}`, { token: t.a1.token, body: { status: 'Closed Won' } });
  const lead2 = await api('POST', '/leads', { token: t.a1.token, body: { business: 'Bean There' } });
  await api('POST', '/merchants', { token: t.a1.token, body: { leadId: lead2.body.data.id } });

  const res = await api('POST', '/targets', {
    token: t.m1.token,
    body: { userId: t.a1.id, month: thisMonth, leadsTarget: '10', merchantsTarget: 2, dealsTarget: 4, salesValueTarget: '15000.50' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const target = res.body.data;
  assert.equal(target.employeeName, 'Ali Shah');
  assert.equal(target.month, thisMonth);
  assert.equal(target.leadsTarget, 10);
  assert.equal(target.salesValueTarget, 15000.5);
  assert.equal(target.leadsAchieved, 0);
  assert.deepEqual(target.actual, { leads: 2, merchants: 1, deals: 1 });
  s.target = target.id;

  const dup = await api('POST', '/targets', { token: t.m1.token, body: { userId: t.a1.id, month: thisMonth } });
  assert.equal(dup.status, 409);

  const outside = await api('POST', '/targets', { token: t.m1.token, body: { userId: t.a2.id, month: thisMonth } });
  assert.equal(outside.status, 403);

  const badMonth = await api('POST', '/targets', { token: t.m1.token, body: { userId: t.a1.id, month: '2026-13' } });
  assert.equal(badMonth.status, 400);
});

test('targets: visibility, edit, export, delete', async () => {
  const own = await api('GET', `/targets?month=${thisMonth}`, { token: t.a1.token });
  assert.equal(own.body.total, 1);
  const other = await api('GET', '/targets', { token: t.a2.token });
  assert.equal(other.body.total, 0);

  const edit = await api('PATCH', `/targets/${s.target}`, { token: t.m1.token, body: { leadsAchieved: 5, remarks: 'Good start' } });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.data.leadsAchieved, 5);
  assert.equal(edit.body.data.setBy, 'Mona Manager');

  const agentEdit = await api('PATCH', `/targets/${s.target}`, { token: t.a1.token, body: { leadsAchieved: 99 } });
  assert.equal(agentEdit.status, 403);

  const csv = await api('GET', '/targets/export', { token: t.m1.token });
  assert.equal(csv.status, 200);
  assert.match(csv.body, /Ali Shah/);

  const mgrDelete = await api('DELETE', `/targets/${s.target}`, { token: t.m1.token });
  assert.equal(mgrDelete.status, 403);
  const del = await api('DELETE', `/targets/${s.target}`, { token: t.admin.token });
  assert.equal(del.status, 204);
});
