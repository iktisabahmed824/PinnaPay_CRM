// Fills an empty database with realistic demo data so every page has
// something to show. Safe to run more than once: it does nothing if leads
// already exist (use --force to add the demo set anyway).
//
//   npm run seed:demo
//
// Demo logins (no forced password change, so the demo starts straight away):
//   admin@pinnapay.com    Admin@12345
//   manager@pinnapay.com  Manager@12345
//   ali@pinnapay.com      Agent@12345   (also muzammil@, saad@, sara@)
const { hashPassword } = require('../src/lib/password');

const DEMO_USERS = [
  { key: 'admin', name: 'Administrator', email: 'admin@pinnapay.com', role: 'admin', password: 'Admin@12345', code: 'PP-001' },
  { key: 'manager', name: 'Hamza Qureshi', email: 'manager@pinnapay.com', role: 'manager', password: 'Manager@12345', code: 'PP-002' },
  { key: 'ali', name: 'Ali Shah', email: 'ali@pinnapay.com', role: 'agent', password: 'Agent@12345', code: 'PP-011' },
  { key: 'muzammil', name: 'Muzammil Khan', email: 'muzammil@pinnapay.com', role: 'agent', password: 'Agent@12345', code: 'PP-012' },
  { key: 'saad', name: 'Saad Ahmed', email: 'saad@pinnapay.com', role: 'agent', password: 'Agent@12345', code: 'PP-013' },
  { key: 'sara', name: 'Sara Malik', email: 'sara@pinnapay.com', role: 'agent', password: 'Agent@12345', code: 'PP-014' },
];

// [business, contact, phone, category, city, source, agent, status, priority, daysAgo, device, rate, volume, provider]
const LEADS = [
  ['Sunrise Cafe', 'Michael Brown', '+1 415 555 0134', 'Cafe', 'San Jose', 'Cold Calling', 'ali', 'Closed Won', 'High', 150, 'Clover Flex', 2.6, 25000, 'Square'],
  ['Market Basket Mini Mart', 'Sarah Wilson', '+1 415 555 0188', 'Mini Mart', 'San Francisco', 'Referral', 'muzammil', 'Closed Won', 'Medium', 120, 'Clover Mini', 2.5, 42000, 'Clover'],
  ['Oak & Stone Restaurant', 'David Miller', '+1 408 555 0112', 'Restaurant', 'Fremont', 'Online Form', 'saad', 'Closed Won', 'High', 95, 'Clover Duo Station', 2.9, 58000, 'Toast'],
  ['Corner Stop', 'Jessica Lee', '+1 916 555 0199', 'Convenience Store', 'Sacramento', 'Trade Show', null, 'New', 'Low', 2, null, null, 18000, 'Ingenico'],
  ['Golden Wok', 'Kevin Chen', '+1 619 555 0147', 'Restaurant', 'San Diego', 'Cold Calling', 'ali', 'Negotiation', 'High', 12, 'Clover Solo Station', 2.7, 36000, 'Square'],
  ['Bean There Coffee', 'Emily Davis', '+1 213 555 0121', 'Cafe', 'Los Angeles', 'Referral', 'ali', 'Interested', 'Medium', 20, 'Clover Flex', 2.65, 15000, 'Square'],
  ['Fresno Fresh Market', 'Carlos Ruiz', '+1 559 555 0173', 'Mini Mart', 'Fresno', 'Cold Calling', 'muzammil', 'Follow-up', 'Medium', 8, 'Clover Mini', 2.55, 30000, 'Heartland'],
  ['Taco Fiesta', 'Maria Lopez', '+1 213 555 0190', 'Restaurant', 'Los Angeles', 'Online Form', 'saad', 'Contacted', 'Medium', 5, null, null, 22000, 'Clover'],
  ['Bay Bagels', 'Tom Harris', '+1 408 555 0165', 'Cafe', 'San Jose', 'Trade Show', 'muzammil', 'Application Submitted', 'High', 30, 'Clover Flex', 2.6, 19000, 'Square'],
  ['Pacific Pizza Co', 'Nina Patel', '+1 916 555 0108', 'Restaurant', 'Sacramento', 'Cold Calling', 'saad', 'Closed Lost', 'Low', 60, 'Clover Duo Station', 2.8, 27000, 'Toast'],
  ['Mission Mart', 'Raj Singh', '+1 415 555 0156', 'Mini Mart', 'San Francisco', 'Referral', 'sara', 'Interested', 'High', 15, 'Clover Mini', 2.5, 33000, 'Worldpay'],
  ['Sunset Bakery', 'Laura King', '+1 619 555 0182', 'Cafe', 'San Diego', 'Cold Calling', 'sara', 'Not Interested', 'Low', 45, null, null, 12000, 'Square'],
  ['Valley Liquor', 'Omar Haddad', '+1 559 555 0139', 'Convenience Store', 'Fresno', 'Cold Calling', 'ali', 'Assigned', 'Medium', 1, null, null, 26000, 'First Data'],
  ['Harbor Grill', 'Steve Adams', '+1 619 555 0114', 'Restaurant', 'San Diego', 'Online Form', 'muzammil', 'Negotiation', 'High', 25, 'Clover Kiosk', 2.75, 64000, 'Toast'],
];

async function seedDemo(db, { force = false, log = console.log } = {}) {
  const { rows: existing } = await db.query('SELECT count(*)::int AS n FROM leads');
  if (existing[0].n > 0 && !force) {
    log('Leads already exist — demo data not added (use --force to add it anyway).');
    return false;
  }

  const ids = {};
  for (const u of DEMO_USERS) {
    const found = await db.query('SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL', [u.email]);
    if (found.rows[0]) {
      ids[u.key] = found.rows[0].id;
      continue;
    }
    const { rows } = await db.query(
      `INSERT INTO users (name, email, role_id, password_hash, must_change_password, employee_code, phone)
       VALUES ($1, $2, (SELECT id FROM roles WHERE key = $3), $4, FALSE, $5, '+92 300 0000000') RETURNING id`,
      [u.name, u.email, u.role, await hashPassword(u.password), u.code]
    );
    ids[u.key] = rows[0].id;
  }

  // Hamza manages Ali, Muzammil and Saad; Sara reports to the admin directly.
  for (const agent of ['ali', 'muzammil', 'saad']) {
    await db.query(
      `INSERT INTO manager_agents (manager_id, agent_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [ids.manager, ids[agent]]
    );
  }

  const deviceIds = Object.fromEntries(
    (await db.query('SELECT id, name FROM device_models WHERE deleted_at IS NULL')).rows.map(r => [r.name, r.id])
  );

  const leadIds = {};
  for (const [business, contact, phone, category, city, source, agent, status, priority, daysAgo, device, rate, volume, provider] of LEADS) {
    const created = `now() - interval '${Number(daysAgo)} days'`;
    const { rows } = await db.query(
      `INSERT INTO leads (business_name, contact_name, phone, email, category, city, state, country, source, status, priority,
                          assigned_to, assigned_at, offered_device_id, offered_quantity, offered_rate, monthly_volume,
                          current_provider, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'CA', 'USA', $7, $8, $9, $10, CASE WHEN $10::uuid IS NULL THEN NULL ELSE ${created} END,
               $11, CASE WHEN $11::uuid IS NULL THEN NULL ELSE 1 END, $12, $13, $14, $15, ${created}, ${created})
       RETURNING id`,
      [business, contact, phone, `${contact.split(' ')[0].toLowerCase()}@${business.toLowerCase().replace(/[^a-z]/g, '')}.com`,
       category, city, source, status, priority, agent ? ids[agent] : null, device ? deviceIds[device] : null,
       rate, volume, provider, ids.admin]
    );
    const id = rows[0].id;
    leadIds[business] = id;
    await db.query(
      `INSERT INTO lead_activities (lead_id, user_id, message, created_at) VALUES ($1, $2, 'Lead created', ${created})`,
      [id, ids.admin]
    );
    if (status === 'Closed Won') {
      await db.query(
        `INSERT INTO lead_activities (lead_id, user_id, message, created_at)
         VALUES ($1, $2, 'Status changed from Negotiation to Closed Won', ${created} + interval '7 days')`,
        [id, agent ? ids[agent] : ids.admin]
      );
    }
  }

  await db.query(
    `INSERT INTO lead_notes (lead_id, body, created_by) VALUES
       ($1, 'Interested in reviewing Clover Flex pricing.', $3),
       ($2, 'Owner wants a demo before Friday.', $3)`,
    [leadIds['Bean There Coffee'], leadIds['Golden Wok'], ids.ali]
  );
  await db.query(
    `INSERT INTO lead_followups (lead_id, due_at, note, created_by) VALUES
       ($1, now() + interval '2 days', 'Send revised rate sheet', $3),
       ($2, now() + interval '1 day', 'Call back Thursday afternoon', $4)`,
    [leadIds['Golden Wok'], leadIds['Fresno Fresh Market'], ids.ali, ids.muzammil]
  );

  // The three won leads become merchants.
  const merchants = [
    ['Sunrise Cafe', 'Michael Brown', 'ali', 'Active', 'First Data', 'San Jose, CA, USA', 35, 140],
    ['Market Basket Mini Mart', 'Sarah Wilson', 'muzammil', 'Active', 'Fiserv', 'San Francisco, CA, USA', 22, 110],
    ['Oak & Stone Restaurant', 'David Miller', 'saad', 'Pending', 'Toast', 'Fremont, CA, USA', 65, 85],
  ];
  const merchantIds = {};
  for (const [business, owner, agent, status, processor, address, ticket, daysAgo] of merchants) {
    const lead = (await db.query('SELECT * FROM leads WHERE id = $1', [leadIds[business]])).rows[0];
    const { rows } = await db.query(
      `INSERT INTO merchants (lead_id, business_name, owner_name, phone, email, category, address, current_provider,
                              processor, rate, monthly_volume, avg_ticket, status, owner_agent_id, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, now() - make_interval(days => $16))
       RETURNING id, code`,
      [lead.id, business, owner, lead.phone, lead.email, lead.category, address, lead.current_provider, processor,
       lead.offered_rate, lead.monthly_volume, ticket, status, ids[agent], ids.admin, daysAgo - 10]
    );
    merchantIds[business] = rows[0].id;
    await db.query('UPDATE leads SET converted_merchant_id = $2 WHERE id = $1', [lead.id, rows[0].id]);
    await db.query(
      `INSERT INTO merchant_activities (merchant_id, user_id, message) VALUES ($1, $2, $3)`,
      [rows[0].id, ids[agent], `Merchant created from lead ${lead.code}`]
    );
  }

  const allocations = [
    ['Clover Flex', 'Sunrise Cafe', 2],
    ['Clover Mini', 'Market Basket Mini Mart', 3],
    ['Clover Duo Station', 'Oak & Stone Restaurant', 1],
    ['Clover Flex', 'Oak & Stone Restaurant', 2],
  ];
  for (const [device, merchant, qty] of allocations) {
    await db.query(
      `INSERT INTO device_allocations (device_model_id, merchant_id, quantity, allocated_by) VALUES ($1, $2, $3, $4)`,
      [deviceIds[device], merchantIds[merchant], qty, ids.admin]
    );
  }

  // Applications in different stages
  const apps = [
    ['Oak & Stone Restaurant', 'saad', 'Approved', 80, ['Business License', 'Owner ID', 'Bank Statement', 'Voided Check']],
    ['Bay Bagels', 'muzammil', 'Under Review', 25, ['Business License', 'Owner ID']],
    ['Golden Wok', 'ali', 'Pending Documents', 6, ['Owner ID']],
    ['Harbor Grill', 'muzammil', 'Submitted', 3, ['Business License', 'Owner ID', 'Voided Check']],
  ];
  for (const [business, agent, status, daysAgo, documents] of apps) {
    const lead = (await db.query('SELECT * FROM leads WHERE id = $1', [leadIds[business]])).rows[0];
    const { rows } = await db.query(
      `INSERT INTO applications (lead_id, merchant_id, business_name, owner_name, phone, email, category, address,
                                 application_date, status, agent_id, device_model_id, quantity, rate, documents,
                                 created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_DATE - $9::int, $10, $11, $12, 1, $13, $14, $15,
               now() - make_interval(days => $9))
       RETURNING id`,
      [lead.id, merchantIds[business] || null, business, lead.contact_name, lead.phone, lead.email, lead.category,
       `${lead.city}, CA, USA`, daysAgo, status, ids[agent], lead.offered_device_id, lead.offered_rate, documents, ids.admin]
    );
    await db.query(
      `INSERT INTO application_status_history (application_id, from_status, to_status, changed_by) VALUES ($1, NULL, $2, $3)`,
      [rows[0].id, status, ids[agent]]
    );
  }

  // Attendance for the last 3 days (night shift for the US market)
  const shifts = { ali: ['Present', '21:00', '06:00'], muzammil: ['Late', '21:35', '06:05'], saad: ['Present', '20:55', '05:50'], sara: ['Leave', null, null], manager: ['Present', '20:45', '06:10'] };
  for (let day = 0; day < 3; day += 1) {
    for (const [who, [status, inT, outT]] of Object.entries(shifts)) {
      const finalStatus = day === 2 && who === 'saad' ? 'Absent' : status;
      await db.query(
        `INSERT INTO attendance_records (user_id, work_date, status, check_in, check_out, edited_by)
         VALUES ($1, CURRENT_DATE - $2::int, $3, $4, $5, $6)`,
        [ids[who], day, finalStatus, finalStatus === 'Absent' ? null : inT, finalStatus === 'Absent' ? null : outT, ids.admin]
      );
    }
  }

  // This month's targets
  const targets = [
    ['ali', 20, 8, 5, 2, 6, 3, 15000, 9200],
    ['muzammil', 20, 11, 5, 3, 6, 4, 15000, 12800],
    ['saad', 15, 6, 4, 1, 5, 1, 12000, 4100],
    ['sara', 15, 4, 4, 0, 5, 0, 12000, 1500],
  ];
  for (const [who, lt, la, mt, ma, dt, da, st, sa] of targets) {
    await db.query(
      `INSERT INTO targets (user_id, month, leads_target, leads_achieved, merchants_target, merchants_achieved,
                            deals_target, deals_achieved, sales_value_target, sales_value_achieved, set_by)
       VALUES ($1, date_trunc('month', CURRENT_DATE)::date, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [ids[who], lt, la, mt, ma, dt, da, st, sa, ids.manager]
    );
  }

  await db.query(
    `INSERT INTO announcements (title, message, is_pinned, created_by, created_at, updated_at) VALUES
       ('Welcome to PinnaPay CRM', 'All leads, merchants and applications now live in one place. Please keep your follow-ups updated daily.', TRUE, $1, now() - interval '3 days', now() - interval '3 days'),
       ('New Clover Kiosk pricing', 'Clover Kiosk lease is now available for restaurants with over $50k monthly volume. Check with your manager for the rate sheet.', FALSE, $2, now() - interval '1 day', now() - interval '1 day')`,
    [ids.admin, ids.manager]
  );

  const group = (await db.query(`SELECT id FROM chat_channels WHERE key = 'group_main'`)).rows[0].id;
  const chat = [
    ['manager', 'Good evening team! Let us close Golden Wok and Harbor Grill this week.', 50],
    ['ali', 'On it. Golden Wok owner wants a demo tomorrow.', 45],
    ['muzammil', 'Harbor Grill application is submitted, waiting on documents.', 30],
  ];
  for (const [who, text, minsAgo] of chat) {
    await db.query(
      `INSERT INTO chat_messages (channel_id, sender_id, body, created_at) VALUES ($1, $2, $3, now() - make_interval(mins => $4))`,
      [group, ids[who], text, minsAgo]
    );
  }

  log('Demo data added.');
  log('  admin@pinnapay.com / Admin@12345');
  log('  manager@pinnapay.com / Manager@12345');
  log('  ali@pinnapay.com, muzammil@, saad@, sara@ / Agent@12345');
  return true;
}

module.exports = { seedDemo, DEMO_USERS };

if (require.main === module) {
  const { pool } = require('../src/db');
  seedDemo(pool, { force: process.argv.includes('--force') })
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
