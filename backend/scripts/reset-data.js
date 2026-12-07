// Wipes all CRM records (demo or test data) but keeps the structure:
// roles, permissions, settings and the POS device catalog stay.
// One admin account is kept and gets a new temporary password.
//
//   npm run reset-data -- --keep-admin admin@pinnapay.com --yes
//   (optional) --remove-device "FD150"   remove a catalog model as well
//
// Set SEED_DEMO=false in .env first, or demo data comes back on next start.
const { hashPassword, generateTempPassword } = require('../src/lib/password');

// Child tables first; TRUNCATE ... CASCADE handles the rest.
const DATA_TABLES = [
  'lead_notes', 'lead_followups', 'lead_activities',
  'merchant_notes', 'merchant_activities',
  'device_allocations', 'device_notes',
  'application_status_history', 'applications',
  'leads', 'merchants',
  'attendance_punches', 'attendance_sync_runs', 'attendance_records',
  'calls', 'integration_events',
  'targets', 'announcement_reads', 'announcements',
  'chat_messages', 'chat_members',
  'user_sessions', 'user_permission_overrides', 'manager_agents',
  'audit_logs',
];

async function resetData(pool, { keepAdmin, removeDevices = [], log = console.log }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const admin = await client.query(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
        WHERE u.email = $1 AND u.deleted_at IS NULL AND r.key = 'admin'`,
      [keepAdmin]
    );
    if (!admin.rows[0]) throw new Error(`No active admin with email ${keepAdmin} — nothing was changed.`);
    const adminId = admin.rows[0].id;

    await client.query(`TRUNCATE ${DATA_TABLES.join(', ')} RESTART IDENTITY CASCADE`);

    // Only the company group chat stays.
    await client.query(`DELETE FROM chat_channels WHERE key <> 'group_main'`);

    // Every other user goes (records pointing at them were removed above).
    const removedUsers = await client.query(`DELETE FROM users WHERE id <> $1`, [adminId]);

    // Device catalog: drop soft-deleted rows and the models asked for.
    await client.query(`DELETE FROM device_models WHERE deleted_at IS NOT NULL`);
    for (const name of removeDevices) {
      const r = await client.query(`DELETE FROM device_models WHERE lower(name) = lower($1)`, [name]);
      log(r.rowCount ? `Removed device model "${name}".` : `Device model "${name}" not found.`);
    }
    await client.query(`UPDATE device_models SET created_by = NULL`);

    // Codes start again at L-1001, M-0001, APP-1001.
    await client.query(`ALTER SEQUENCE lead_code_seq RESTART WITH 1001`);
    await client.query(`ALTER SEQUENCE merchant_code_seq RESTART WITH 1`);
    await client.query(`ALTER SEQUENCE application_code_seq RESTART WITH 1001`);

    const tempPassword = generateTempPassword();
    await client.query(
      `UPDATE users SET password_hash = $2, must_change_password = TRUE, failed_login_count = 0,
                        locked_until = NULL, last_login_at = NULL, created_by = NULL,
                        permissions_version = permissions_version + 1
        WHERE id = $1`,
      [adminId, await hashPassword(tempPassword)]
    );

    await client.query('COMMIT');
    log(`All CRM records deleted. ${removedUsers.rowCount} other user(s) removed.`);
    return { tempPassword };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { resetData };

if (require.main === module) {
  const args = process.argv.slice(2);
  const valuesOf = flag => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]] : []));
  const keepAdmin = valuesOf('--keep-admin')[0];

  if (!keepAdmin || !args.includes('--yes')) {
    console.error('This deletes ALL CRM data. Run:');
    console.error('  npm run reset-data -- --keep-admin admin@pinnapay.com --yes');
    process.exit(1);
  }

  const { pool } = require('../src/db');
  resetData(pool, { keepAdmin, removeDevices: valuesOf('--remove-device') })
    .then(({ tempPassword }) => {
      console.log(`Admin kept: ${keepAdmin}`);
      console.log(`New temporary password: ${tempPassword}`);
      console.log('Sign in with it; you will be asked to set your own password.');
    })
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
