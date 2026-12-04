// Creates the database named in DATABASE_URL if it does not exist yet, so a
// fresh PostgreSQL install only needs the right password in backend/.env.
const { Client } = require('pg');

async function ensureDatabase(databaseUrl, { log = console.log, ssl = false } = {}) {
  const url = new URL(databaseUrl);
  const name = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!name) return;

  // Connect to the default "postgres" database to check / create ours.
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = '/postgres';
  const client = new Client({ connectionString: adminUrl.toString(), ssl });
  await client.connect();
  try {
    const { rows } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!rows.length) {
      // identifiers cannot be parameters; quote it safely
      await client.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
      log(`Created database "${name}".`);
    }
  } finally {
    await client.end();
  }
}

module.exports = { ensureDatabase };
