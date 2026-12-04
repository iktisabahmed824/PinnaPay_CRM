const { Pool, types } = require('pg');
const config = require('./config');

// NUMERIC -> JS number (CRM amounts are well inside double precision)
types.setTypeParser(1700, value => (value === null ? null : Number(value)));
// DATE -> plain 'YYYY-MM-DD' string (no timezone shifting)
types.setTypeParser(1082, value => value);

const pool = new Pool({ connectionString: config.databaseUrl, ssl: config.databaseSsl, max: 10 });

function query(text, params) {
  return pool.query(text, params);
}

// Run fn(client) inside one transaction; rolls back on any error.
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, tx };
