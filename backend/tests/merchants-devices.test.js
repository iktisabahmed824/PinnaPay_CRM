// Merchants (incl. lead conversion) and POS devices (catalog, images, allocations).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, seedTeam, startTestApp, stopTestApp } = require('./helpers');

const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let t; // team: admin, a1, a2, m1
const s = {};

before(async () => {
  await startTestApp();
  t = await seedTeam();
});
after(stopTestApp);

test('lead converts to a merchant, copying its details', async () => {
  const lead = await api('POST', '/leads', {
    token: t.a1.token,
    body: {
      business: 'Sunrise Cafe', contact: 'Michael Brown', phone: '+1 415 555 0134', category: 'Cafe',
      city: 'San Jose', state: 'CA', currentProvider: 'Square', offeredRate: '2.6', monthlyVolume: '25000',
    },
  });
  assert.equal(lead.status, 201);
  s.leadId = lead.body.data.id;

  const stranger = await api('POST', '/merchants', { token: t.a2.token, body: { leadId: s.leadId } });
  assert.equal(stranger.status, 404); // not her lead

  const res = await api('POST', '/merchants', {
    token: t.a1.token, body: { leadId: s.leadId, processor: 'Fiserv', status: 'Active', owner: '' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const m = res.body.data;
  assert.match(m.code, /^M-\d{4}$/);
  assert.equal(m.business, 'Sunrise Cafe');
  assert.equal(m.owner, 'Michael Brown'); // '' kept the lead's value
  assert.equal(m.provider, 'Square');
  assert.equal(m.processor, 'Fiserv');
  assert.equal(m.rate, 2.6);
  assert.equal(m.volume, 25000);
  assert.equal(m.address, 'San Jose, CA, USA');
  assert.equal(m.agentId, t.a1.id);
  assert.equal(m.leadCode, lead.body.data.code);
  s.m1 = m.id;

  const leadAfter = await api('GET', `/leads/${s.leadId}`, { token: t.a1.token });
  assert.equal(leadAfter.body.data.merchantId, s.m1);
  assert.ok(leadAfter.body.data.activity.some(a => a.text === `Converted to merchant ${m.code}`));

  const again = await api('POST', '/merchants', { token: t.a1.token, body: { leadId: s.leadId } });
  assert.equal(again.status, 409);
});

test('merchant create without a lead, form values parsed', async () => {
  const res = await api('POST', '/merchants', {
    token: t.a1.token,
    body: { business: 'Market Basket', owner: 'Sarah', email: '', rate: '2.5%', volume: '$42,000', ticket: '22' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.rate, 2.5);
  assert.equal(res.body.data.volume, 42000);
  assert.equal(res.body.data.email, null);
  assert.equal(res.body.data.status, 'Pending');
  s.m2 = res.body.data.id;

  const other = await api('POST', '/merchants', { token: t.a2.token, body: { business: 'Corner Stop', status: 'Active' } });
  assert.equal(other.status, 201);
  s.m3 = other.body.data.id;

  const missing = await api('POST', '/merchants', { token: t.a1.token, body: { owner: 'Nobody' } });
  assert.equal(missing.status, 400);
});

test('merchant scope, status counts and rules', async () => {
  const mgr = await api('GET', '/merchants', { token: t.m1.token });
  assert.equal(mgr.body.total, 2);
  assert.equal(mgr.body.stats.Active, 1);
  assert.equal(mgr.body.stats.Pending, 1);

  const a2 = await api('GET', '/merchants', { token: t.a2.token });
  assert.equal(a2.body.total, 1);
  const peek = await api('GET', `/merchants/${s.m1}`, { token: t.a2.token });
  assert.equal(peek.status, 404);

  const admin = await api('GET', '/merchants?status=Active', { token: t.admin.token });
  assert.equal(admin.body.total, 2);

  const reassign = await api('PATCH', `/merchants/${s.m2}`, { token: t.a1.token, body: { agentId: t.a2.id } });
  assert.equal(reassign.status, 403);

  const status = await api('PATCH', `/merchants/${s.m2}`, { token: t.a1.token, body: { status: 'Active' } });
  assert.equal(status.status, 200);

  const del = await api('DELETE', `/merchants/${s.m2}`, { token: t.a1.token });
  assert.equal(del.status, 403); // agents can't delete by default

  const note = await api('POST', `/merchants/${s.m2}/notes`, { token: t.a1.token, body: { text: 'Install on Monday' } });
  assert.equal(note.status, 201);

  const detail = await api('GET', `/merchants/${s.m2}`, { token: t.a1.token });
  assert.equal(detail.body.data.notesHistory.length, 1);
  const messages = detail.body.data.activityHistory.map(a => a.message);
  assert.ok(messages.includes('Status changed from Pending to Active'));
  assert.ok(messages.includes('Merchant note added'));

  const noExport = await api('GET', '/merchants/export', { token: t.m1.token });
  assert.equal(noExport.status, 403);
  const csv = await api('GET', '/merchants/export', { token: t.admin.token });
  assert.equal(csv.status, 200);
  assert.match(csv.body, /Market Basket/);
});

test('device catalog: seeded models, permissions, duplicate name', async () => {
  const list = await api('GET', '/devices', { token: t.a1.token });
  assert.equal(list.status, 200);
  assert.equal(list.body.stats.total, 7);
  assert.ok(list.body.data.some(d => d.name === 'Clover Flex' && d.imageUrl === 'assets/Clover-Flex.png'));

  const agentCreate = await api('POST', '/devices', { token: t.a1.token, body: { name: 'New POS' } });
  assert.equal(agentCreate.status, 403); // agents can only view devices

  const dup = await api('POST', '/devices', { token: t.m1.token, body: { name: 'clover flex' } });
  assert.equal(dup.status, 409);
});

test('device with image and allocations, scoped per user', async () => {
  const badImage = await api('POST', '/devices', {
    token: t.m1.token, body: { name: 'PAX A920', imageData: `data:image/png;base64,${Buffer.from('hello').toString('base64')}` },
  });
  assert.equal(badImage.status, 400);

  const res = await api('POST', '/devices', {
    token: t.m1.token,
    body: { name: 'PAX A920', type: 'Handheld POS', model: 'A920', imageData: PNG_1PX, allocations: [{ merchantId: s.m1, quantity: 2 }] },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const device = res.body.data;
  assert.match(device.imageUrl, /^\/uploads\/devices\/[0-9a-f-]+\.png$/);
  assert.equal(device.allocatedUnits, 2);
  s.device = device.id;
  s.image = device.imageUrl;

  const img = await api('GET', s.image);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');

  // manager cannot allocate to a merchant outside the team
  const outside = await api('PATCH', `/devices/${s.device}`, {
    token: t.m1.token, body: { allocations: [{ merchantId: s.m3, quantity: 1 }] },
  });
  assert.equal(outside.status, 400);

  // admin adds the other agent's merchant
  const adminSet = await api('PATCH', `/devices/${s.device}`, {
    token: t.admin.token, body: { allocations: [{ merchantId: s.m1, quantity: 2 }, { merchantId: s.m3, quantity: 1 }] },
  });
  assert.equal(adminSet.body.data.allocatedUnits, 3);

  // manager only sees, and only replaces, their own team's allocations
  const mgrView = await api('GET', `/devices/${s.device}`, { token: t.m1.token });
  assert.equal(mgrView.body.data.allocations.length, 1);
  const cleared = await api('PATCH', `/devices/${s.device}`, { token: t.m1.token, body: { allocations: [] } });
  assert.equal(cleared.body.data.allocatedUnits, 0);
  const adminView = await api('GET', `/devices/${s.device}`, { token: t.admin.token });
  assert.equal(adminView.body.data.allocatedUnits, 1);

  const merchant = await api('GET', `/merchants/${s.m1}`, { token: t.a1.token });
  const log = merchant.body.data.activityHistory.map(a => a.message);
  assert.ok(log.includes('PAX A920: 2 units allocated'));
  assert.ok(log.includes('PAX A920 allocation removed'));
});

test('device notes, image removal, delete', async () => {
  const note = await api('POST', `/devices/${s.device}/notes`, { token: t.m1.token, body: { text: 'Batch of 10 arrived' } });
  assert.equal(note.status, 201);
  const detail = await api('GET', `/devices/${s.device}`, { token: t.a1.token });
  assert.equal(detail.body.data.notes.length, 1);

  const removed = await api('PATCH', `/devices/${s.device}`, { token: t.m1.token, body: { removeImage: true } });
  assert.equal(removed.body.data.imageUrl, null);
  await new Promise(resolve => setTimeout(resolve, 100)); // file removal is async
  const gone = await api('GET', s.image);
  assert.equal(gone.status, 404);

  const mgrDelete = await api('DELETE', `/devices/${s.device}`, { token: t.m1.token });
  assert.equal(mgrDelete.status, 403);
  const del = await api('DELETE', `/devices/${s.device}`, { token: t.admin.token });
  assert.equal(del.status, 204);
  const after = await api('GET', `/devices/${s.device}`, { token: t.admin.token });
  assert.equal(after.status, 404);

  const merchant = await api('GET', `/merchants/${s.m3}`, { token: t.admin.token });
  assert.equal(merchant.body.data.devices.length, 0);
});

test('deleting a merchant releases its device allocations', async () => {
  const flex = (await api('GET', '/devices?search=Clover%20Flex', { token: t.admin.token })).body.data[0];
  const set = await api('PATCH', `/devices/${flex.id}`, {
    token: t.admin.token, body: { allocations: [{ merchantId: s.m2, quantity: 3 }] },
  });
  assert.equal(set.body.data.allocatedUnits, 3);

  const del = await api('DELETE', `/merchants/${s.m2}`, { token: t.admin.token });
  assert.equal(del.status, 204);
  const after = await api('GET', `/devices/${flex.id}`, { token: t.admin.token });
  assert.equal(after.body.data.allocatedUnits, 0);
});
