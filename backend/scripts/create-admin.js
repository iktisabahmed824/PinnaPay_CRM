// Creates the first admin account (or another one).
//   npm run create-admin -- --email you@pinnapay.com --name "Your Name"
// Prints a temporary password; the admin must change it on first login.
const { hashPassword, generateTempPassword } = require('../src/lib/password');

async function createAdmin(db, { email, name, password }) {
  const tempPassword = password || generateTempPassword();
  const { rows } = await db.query(
    `INSERT INTO users (name, email, role_id, password_hash, must_change_password)
     VALUES ($1, $2, (SELECT id FROM roles WHERE key = 'admin'), $3, TRUE)
     RETURNING id`,
    [name, email, await hashPassword(tempPassword)]
  );
  return { id: rows[0].id, tempPassword };
}

module.exports = { createAdmin };

if (require.main === module) {
  const args = process.argv.slice(2);
  const arg = flag => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const email = arg('--email');
  const name = arg('--name') || 'Administrator';

  if (!email) {
    console.error('Usage: npm run create-admin -- --email you@pinnapay.com --name "Your Name"');
    process.exit(1);
  }

  const { pool } = require('../src/db');
  createAdmin(pool, { email, name })
    .then(({ tempPassword }) => {
      console.log(`Admin created: ${email}`);
      console.log(`Temporary password: ${tempPassword}`);
      console.log('Sign in with it; you will be asked to set a new password.');
    })
    .catch(error => {
      console.error(error.code === '23505' ? 'A user with this email already exists.' : error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
