// Announcements, team chat, settings, profile, dashboard, reports, search.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, seedTeam, startTestApp, stopTestApp } = require('./helpers');

let t; // admin, a1, a2, m1 (manager of a1)
const s = {};

before(async () => {
  await startTestApp();
  t = await seedTeam();
});
after(stopTestApp);

// ---------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------
test('announcements: create, pin, read state, permissions', async () => {
  const agentCreate = await api('POST', '/announcements', { token: t.a1.token, body: { title: 'x', message: 'y' } });
  assert.equal(agentCreate.status, 403);

  const a = await api('POST', '/announcements', {
    token: t.admin.token, body: { title: 'Holiday on Friday', message: 'Office closed.', pinned: true },
  });
  assert.equal(a.status, 201);
  assert.equal(a.body.data.pinned, true);
  assert.equal(a.body.data.createdBy, 'Admin One');
  s.ann1 = a.body.data.id;

  const b = await api('POST', '/announcements', { token: t.m1.token, body: { title: 'Team target', message: 'Push for 20 leads.' } });
  assert.equal(b.status, 201); // managers can create by default
  s.ann2 = b.body.data.id;

  const missing = await api('POST', '/announcements', { token: t.admin.token, body: { title: 'No message' } });
  assert.equal(missing.status, 400);

  const list = await api('GET', '/announcements', { token: t.a1.token });
  assert.equal(list.body.totalCount, 2);
  assert.equal(list.body.pinnedCount, 1);
  assert.equal(list.body.unreadCount, 2);
  assert.equal(list.body.data[0].id, s.ann1); // pinned first

  const read = await api('POST', `/announcements/${s.ann1}/read`, { token: t.a1.token });
  assert.equal(read.status, 204);
  const after = await api('GET', '/announcements', { token: t.a1.token });
  assert.equal(after.body.unreadCount, 1);

  const mgrEdit = await api('PATCH', `/announcements/${s.ann2}`, { token: t.m1.token, body: { pinned: true } });
  assert.equal(mgrEdit.status, 403); // no edit by default
  const unpin = await api('PATCH', `/announcements/${s.ann1}`, { token: t.admin.token, body: { pinned: false } });
  assert.equal(unpin.body.data.pinned, false);
  assert.equal(unpin.body.data.title, 'Holiday on Friday');

  const del = await api('DELETE', `/announcements/${s.ann2}`, { token: t.admin.token });
  assert.equal(del.status, 204);
  const final = await api('GET', '/announcements', { token: t.a1.token });
  assert.equal(final.body.totalCount, 1);
});

// ---------------------------------------------------------------------
// Team chat
// ---------------------------------------------------------------------
test('chat: group messages and unread counts', async () => {
  const sent = await api('POST', '/chat/group_main/messages', { token: t.a1.token, body: { text: 'Hello team' } });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.data.senderName, 'Ali Shah');
  await api('POST', '/chat/group_main/messages', { token: t.m1.token, body: { text: 'Morning!' } });

  const conv = await api('GET', '/chat/conversations', { token: t.a2.token });
  assert.equal(conv.status, 200);
  assert.equal(conv.body.group.unread, 2);
  assert.equal(conv.body.group.lastMessage.text, 'Morning!');
  assert.equal(conv.body.direct.length, 3); // everyone else

  const msgs = await api('GET', '/chat/group_main/messages', { token: t.a2.token });
  assert.deepEqual(msgs.body.data.map(m => m.text), ['Hello team', 'Morning!']);
  const conv2 = await api('GET', '/chat/conversations', { token: t.a2.token });
  assert.equal(conv2.body.group.unread, 0); // opening marks read

  const aliConv = await api('GET', '/chat/conversations', { token: t.a1.token });
  assert.equal(aliConv.body.group.unread, 1); // own message not counted
});

test('chat: direct messages, privacy and admin monitoring', async () => {
  const ids = [t.a1.id, t.a2.id].sort();
  const chatId = `personal_${ids[0]}_${ids[1]}`;
  const reversed = `personal_${ids[1]}_${ids[0]}`;

  const empty = await api('GET', `/chat/${chatId}/messages`, { token: t.a1.token });
  assert.deepEqual(empty.body.data, []);

  const dm = await api('POST', `/chat/${reversed}/messages`, { token: t.a1.token, body: { text: 'Can you cover my call?' } });
  assert.equal(dm.status, 201);
  assert.equal(dm.body.chatId, chatId); // normalised order

  const sara = await api('GET', '/chat/conversations', { token: t.a2.token });
  const withAli = sara.body.direct.find(d => d.userId === t.a1.id);
  assert.equal(withAli.chatId, chatId);
  assert.equal(withAli.unread, 1);
  assert.equal(withAli.lastMessage.text, 'Can you cover my call?');
  assert.equal(sara.body.direct[0].userId, t.a1.id); // recent chats first

  const outsider = await api('GET', `/chat/${chatId}/messages`, { token: t.m1.token });
  assert.equal(outsider.status, 403);

  const admin = await api('GET', '/chat/conversations', { token: t.admin.token });
  assert.equal(admin.body.monitored.length, 1);
  assert.equal(admin.body.monitored[0].chatId, chatId);
  const monitor = await api('GET', `/chat/${chatId}/messages`, { token: t.admin.token });
  assert.equal(monitor.status, 200);
  assert.equal(monitor.body.monitoring, true);
  const adminPost = await api('POST', `/chat/${chatId}/messages`, { token: t.admin.token, body: { text: 'hi' } });
  assert.equal(adminPost.status, 403); // monitoring is read-only

  const selfChat = await api('POST', `/chat/personal_${t.a1.id}_${t.a1.id}/messages`, { token: t.a1.token, body: { text: 'me' } });
  assert.equal(selfChat.status, 404);

  // deleting: others can't, sender can
  const otherDelete = await api('DELETE', `/chat/messages/${dm.body.data.id}`, { token: t.a2.token });
  assert.equal(otherDelete.status, 403);
  const ownDelete = await api('DELETE', `/chat/messages/${dm.body.data.id}`, { token: t.a1.token });
  assert.equal(ownDelete.status, 204);
  const afterDelete = await api('GET', `/chat/${chatId}/messages`, { token: t.a2.token });
  assert.equal(afterDelete.body.data.length, 0);
});

// ---------------------------------------------------------------------
// Settings + own profile
// ---------------------------------------------------------------------
test('settings: everyone reads, only admins change, values validated', async () => {
  const read = await api('GET', '/settings', { token: t.a1.token });
  assert.equal(read.status, 200);
  assert.equal(read.body.data.companyName, 'PinnaPay');
  assert.equal(read.body.data.refresh, 'manual');

  const agentWrite = await api('PUT', '/settings', { token: t.a1.token, body: { companyName: 'Hacked' } });
  assert.equal(agentWrite.status, 403);

  const bad = await api('PUT', '/settings', { token: t.admin.token, body: { timezone: 'Mars/Base', currency: 'BTC' } });
  assert.equal(bad.status, 400);
  const unknown = await api('PUT', '/settings', { token: t.admin.token, body: { secretKey: 'x' } });
  assert.equal(unknown.status, 400);

  const ok = await api('PUT', '/settings', {
    token: t.admin.token, body: { companyName: 'PinnaPay LLC', timezone: 'Asia/Karachi', refresh: '300', compact: true },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.companyName, 'PinnaPay LLC');
  assert.equal(ok.body.data.timezone, 'Asia/Karachi');
  assert.equal(ok.body.data.compact, true);
  assert.equal(ok.body.data.currency, 'USD'); // untouched
});

test('profile: users rename themselves', async () => {
  const res = await api('PATCH', '/auth/profile', { token: t.a1.token, body: { name: 'Ali S.', phone: '0300 1234567' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.name, 'Ali S.');
  await api('PATCH', '/auth/profile', { token: t.a1.token, body: { name: 'Ali Shah' } });
});

// ---------------------------------------------------------------------
// Dashboard, reports, search
// ---------------------------------------------------------------------
test('dashboard: scoped figures, sources, statuses, trend, manager team', async () => {
  // Ali: 2 leads (one Closed Won), 1 merchant. Sara: 1 lead.
  const l1 = await api('POST', '/leads', { token: t.a1.token, body: { business: 'Sunrise Cafe', source: 'Referral', status: 'Closed Won' } });
  await api('POST', '/leads', { token: t.a1.token, body: { business: 'Corner Stop', source: 'Cold Calling' } });
  await api('POST', '/leads', { token: t.a2.token, body: { business: 'Mini Mart', source: 'Billboard' } });
  await api('POST', '/merchants', { token: t.a1.token, body: { leadId: l1.body.data.id, status: 'Active' } });

  const admin = await api('GET', '/dashboard', { token: t.admin.token });
  assert.equal(admin.status, 200);
  assert.equal(admin.body.kpis.leads, 3);
  assert.equal(admin.body.kpis.merchants, 1);
  assert.equal(admin.body.kpis.openApplications, 0);
  const other = admin.body.leadSources.find(x => x.source === 'Other');
  assert.equal(other.count, 1); // "Billboard" is bucketed as Other
  assert.equal(admin.body.leadStatus.length, 10);
  assert.equal(admin.body.leadStatus.find(x => x.status === 'Closed Won').count, 1);
  assert.equal(admin.body.leadTrend.length, 6);
  assert.equal(admin.body.leadTrend.at(-1).count, 3);
  assert.equal(admin.body.agentPerformance[0].name, 'Ali Shah');
  assert.equal(admin.body.agentPerformance[0].closedWon, 1);

  const mgr = await api('GET', '/dashboard?months=3', { token: t.m1.token });
  assert.equal(mgr.body.kpis.leads, 2); // team only
  assert.equal(mgr.body.kpis.openApplications, 0); // managers have applications by default
  const agentDash = await api('GET', '/dashboard', { token: t.a2.token });
  assert.equal(agentDash.body.kpis.openApplications, null); // agents: no applications access
  assert.equal(mgr.body.leadTrend.length, 3);
  assert.equal(mgr.body.team.agentsCount, 1);
  assert.equal(mgr.body.team.agents[0].merchants, 1);

  const agent = await api('GET', '/dashboard', { token: t.a2.token });
  assert.equal(agent.body.kpis.leads, 1);
  assert.equal(agent.body.team, undefined);
});

test('dashboard: my follow-ups, recent activity and my target (agent view)', async () => {
  const lead = (await api('GET', '/leads?search=Corner', { token: t.a1.token })).body.data[0];
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const later = new Date(Date.now() + 20 * 86400000).toISOString();
  await api('POST', `/leads/${lead.id}/followups`, { token: t.a1.token, body: { at: soon, note: 'Call back' } });
  await api('POST', `/leads/${lead.id}/followups`, { token: t.a1.token, body: { at: later, note: 'Too far ahead' } });
  const month = new Date().toISOString().slice(0, 7);
  await api('POST', '/targets', { token: t.m1.token, body: { userId: t.a1.id, month, leadsTarget: 10, leadsAchieved: 2 } });

  const ali = await api('GET', '/dashboard', { token: t.a1.token });
  assert.equal(ali.body.upcomingFollowups.length, 1); // only the next 7 days
  assert.equal(ali.body.upcomingFollowups[0].note, 'Call back');
  assert.equal(ali.body.upcomingFollowups[0].business, 'Corner Stop');
  assert.ok(ali.body.recentActivity.some(a => a.text === 'Follow-up scheduled'));
  assert.equal(ali.body.myTarget.leadsTarget, 10);

  // another agent sees none of Ali's follow-ups or activity
  const sara = await api('GET', '/dashboard', { token: t.a2.token });
  assert.equal(sara.body.upcomingFollowups.length, 0);
  assert.ok(!sara.body.recentActivity.some(a => a.business === 'Corner Stop'));
  assert.equal(sara.body.myTarget, null);
});

test('reports: conversion, statuses, period filter, permissions, CSV', async () => {
  const agent = await api('GET', '/reports', { token: t.a1.token });
  assert.equal(agent.status, 403); // agents have no reports

  const admin = await api('GET', '/reports?period=30', { token: t.admin.token });
  assert.equal(admin.status, 200);
  assert.equal(admin.body.kpis.leads, 3);
  assert.equal(admin.body.kpis.conversionRate, 33.3);
  assert.equal(admin.body.merchants.active, 1);
  assert.deepEqual(admin.body.applicationStatus, []);
  assert.equal(admin.body.agents[0].name, 'Ali Shah');
  assert.equal(admin.body.agents[0].rate, 50);

  const mgr = await api('GET', '/reports', { token: t.m1.token });
  assert.equal(mgr.body.kpis.leads, 2);
  assert.deepEqual(mgr.body.applicationStatus, []); // managers have applications by default
  const agentReport = await api('GET', '/reports', { token: t.a2.token });
  assert.equal(agentReport.status, 403); // agents: no reports by default

  // one person's report: admin anyone, manager self or team agent only
  const aliOnly = await api('GET', `/reports?userId=${t.a1.id}`, { token: t.admin.token });
  assert.equal(aliOnly.status, 200);
  assert.equal(aliOnly.body.person.name, 'Ali Shah');
  assert.deepEqual(aliOnly.body.agents.map(a => a.name), ['Ali Shah']);
  const mgrAli = await api('GET', `/reports?userId=${t.a1.id}`, { token: t.m1.token });
  assert.equal(mgrAli.status, 200);
  const mgrSara = await api('GET', `/reports?userId=${t.a2.id}`, { token: t.m1.token });
  assert.equal(mgrSara.status, 403); // not in Mona's team
  const aliCsv = await api('GET', `/reports/export?userId=${t.a1.id}`, { token: t.admin.token });
  assert.match(aliCsv.body, /Report For,Ali Shah \(Agent\)/);

  const badPeriod = await api('GET', '/reports?period=forever', { token: t.admin.token });
  assert.equal(badPeriod.status, 400);

  const csv = await api('GET', '/reports/export', { token: t.m1.token });
  assert.equal(csv.status, 200);
  assert.match(csv.body, /PINNAPAY CRM REPORT/);
  assert.match(csv.body, /Ali Shah,2,1,50%/);
});

test('search: only within modules and records the user can see', async () => {
  const admin = await api('GET', '/search?q=stop', { token: t.admin.token });
  assert.equal(admin.body.leads.length, 1);

  const sara = await api('GET', '/search?q=sunrise', { token: t.a2.token });
  assert.equal(sara.body.leads.length, 0);
  assert.equal(sara.body.merchants.length, 0);

  const ali = await api('GET', '/search?q=sunrise', { token: t.a1.token });
  assert.equal(ali.body.leads.length, 1);
  assert.equal(ali.body.merchants.length, 1);
  assert.deepEqual(ali.body.applications, []); // no applications access

  const short = await api('GET', '/search?q=a', { token: t.a1.token });
  assert.equal(short.status, 400);
});

// ---------------------------------------------------------------------
// Notifications (topbar bell)
// ---------------------------------------------------------------------
test('notifications: unread announcements, due follow-ups, unread chat, scoped', async () => {
  const ann = await api('POST', '/announcements', { token: t.admin.token, body: { title: 'Bell check', message: 'Hi all' } });
  const lead = (await api('GET', '/leads?search=Corner', { token: t.a1.token })).body.data[0];
  const overdue = new Date(Date.now() - 3600000).toISOString();
  await api('POST', `/leads/${lead.id}/followups`, { token: t.a1.token, body: { at: overdue, note: 'Missed call' } });

  const ali = await api('GET', '/notifications', { token: t.a1.token });
  assert.equal(ali.status, 200);
  assert.equal(ali.body.count, ali.body.data.length);
  const types = ali.body.data.map(n => n.type);
  assert.ok(ali.body.data.some(n => n.type === 'announcement' && n.title === 'Bell check'));
  assert.ok(ali.body.data.some(n => n.type === 'followup-overdue' && n.title.includes('Corner Stop') && n.link.includes(lead.id)));
  assert.ok(types.includes('chat'), 'Ali has an unread group message from the manager');
  assert.ok(!ali.body.data.some(n => n.text === 'Too far ahead'));

  // the manager sees the team follow-up; another agent does not
  const mona = await api('GET', '/notifications', { token: t.m1.token });
  assert.ok(mona.body.data.some(n => n.type === 'followup-overdue' && n.title.includes('Corner Stop')));
  const sara = await api('GET', '/notifications', { token: t.a2.token });
  assert.ok(!sara.body.data.some(n => n.type.startsWith('followup')));

  // reading the announcement removes it from the bell
  await api('POST', `/announcements/${ann.body.data.id}/read`, { token: t.a1.token });
  const after = await api('GET', '/notifications', { token: t.a1.token });
  assert.ok(!after.body.data.some(n => n.title === 'Bell check'));

  const anon = await api('GET', '/notifications', {});
  assert.equal(anon.status, 401);
});
