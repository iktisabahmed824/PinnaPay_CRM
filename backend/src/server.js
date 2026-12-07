const config = require('./config');
const app = require('./app');
const { pool } = require('./db');
const { migrate } = require('../scripts/migrate');
const { seedDemo } = require('../scripts/seed-demo');
const { ensureDatabase } = require('../scripts/ensure-database');

async function start() {
  // First run on a new machine: create the database if it is missing.
  try {
    await ensureDatabase(config.databaseUrl, { ssl: config.databaseSsl });
  } catch (error) {
    // e.g. no permission to create databases — continue; the real
    // connection below gives the clearer error if something is wrong.
    console.warn('Could not check/create the database:', error.message);
  }

  // Bring the database up to date on every start (set AUTO_MIGRATE=false to skip).
  if (process.env.AUTO_MIGRATE !== 'false') await migrate(pool);
  // Optional demo data for presentations (only added to an empty database).
  if (process.env.SEED_DEMO === 'true') await seedDemo(pool);

  const server = app.listen(config.port, () => {
    console.log(`PinnaPay CRM running at http://localhost:${config.port}`);
  });

  server.on('error', error => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${config.port} is already in use — the CRM is probably already running.`);
      console.error(`Open http://localhost:${config.port}, or stop the other server (Ctrl+C in its terminal), or set another PORT in backend/.env.`);
    } else {
      console.error('Could not start the server:', error.message);
    }
    process.exit(1);
  });

  const shutdown = signal => {
    console.log(`${signal} received, shutting down...`);
    server.close(() => pool.end().finally(() => process.exit(0)));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(error => {
  console.error('Could not start the server:', error.message);
  if (/ECONNREFUSED|password authentication|does not exist/.test(error.message)) {
    console.error('Check DATABASE_URL in backend/.env and that PostgreSQL is running.');
  }
  process.exit(1);
});
