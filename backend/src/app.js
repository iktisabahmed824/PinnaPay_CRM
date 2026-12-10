const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config');
const { query } = require('./db');
const { wrap } = require('./lib/errors');
const { authenticate, requirePasswordChanged } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errors');

const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const leadsRoutes = require('./routes/leads');
const merchantsRoutes = require('./routes/merchants');
const devicesRoutes = require('./routes/devices');
const applicationsRoutes = require('./routes/applications');
const attendanceRoutes = require('./routes/attendance');
const targetsRoutes = require('./routes/targets');
const announcementsRoutes = require('./routes/announcements');
const chatRoutes = require('./routes/chat');
const notificationsRoutes = require('./routes/notifications');
const settingsRoutes = require('./routes/settings');
const reportsRoutes = require('./routes/reports');
const { dashboardRouter, searchRouter } = require('./routes/dashboard');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1); // behind nginx / a load balancer in production
app.use(helmet({
  // cross-origin so a frontend on another port/domain can show uploaded images
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // the frontend pages use inline onclick handlers and inline styles
  contentSecurityPolicy: {
    directives: {
      'script-src': ["'self'", "'unsafe-inline'"],
      'script-src-attr': ["'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'blob:'],
    },
  },
}));
app.use(cors({
  origin(origin, callback) {
    // no Origin header = same-origin, curl, server-to-server
    callback(null, !origin || config.corsOrigins.includes(origin));
  },
}));
app.use(express.json({ limit: '4mb' })); // a 2MB image is ~2.7MB as base64

// Uploaded images (device photos). File names are random UUIDs.
app.use('/uploads', express.static(config.uploadsDir, { fallthrough: false, index: false, dotfiles: 'deny' }));

app.get('/api/health', wrap(async (req, res) => {
  await query('SELECT 1');
  res.json({ ok: true, time: new Date().toISOString() });
}));

// Public + own-account routes (login, refresh, me, change-password)
app.use('/api/auth', authRoutes);

// Everything below needs a signed-in user who has changed the temp password.
app.use('/api', authenticate, requirePasswordChanged);
app.use('/api/users', usersRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/merchants', merchantsRoutes);
app.use('/api/devices', devicesRoutes);
app.use('/api/applications', applicationsRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/targets', targetsRoutes);
app.use('/api/announcements', announcementsRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/reports', reportsRoutes);
app.use('/api/search', searchRouter);
app.use('/api/notifications', notificationsRoutes);

// The frontend (repo root) is served by this same server, so one command
// runs the whole CRM at http://localhost:PORT. Only the frontend folders are
// exposed — never backend/, .git or anything else in the repo.
if (config.serveFrontend) {
  const root = config.frontendDir;
  const staticOptions = { index: false, dotfiles: 'deny', fallthrough: true };
  for (const folder of ['assets', 'css', 'js', 'pages']) {
    app.use(`/${folder}`, express.static(path.join(root, folder), staticOptions));
  }
  app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(root, 'index.html')));
  app.get('/favicon.ico', (req, res) => res.status(204).end()); // the frontend has no favicon
}

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
