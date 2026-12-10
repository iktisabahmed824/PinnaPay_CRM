const express = require('express');
const { query, tx } = require('../db');
const { conflict, forbidden, notFound, wrap } = require('../lib/errors');
const { z, text, uuid, oneOf, validate } = require('../lib/validate');
// Attendance is personal: admins see everyone, managers and agents only
// their own records (not their team's).
function ownerCondition(ctx, column, sql) {
  if (ctx.roleKey === 'admin') return 'TRUE';
  return `${column} = ${sql.param(ctx.id)}::uuid`;
}

async function resolveAttendanceEmployee(db, ctx, who) {
  const employee = await resolveEmployee(db, ctx, who);
  if (ctx.roleKey !== 'admin' && employee.id !== ctx.id) {
    throw forbidden('You can only manage your own attendance.');
  }
  return employee;
}
const { SqlParams, likePattern } = require('../lib/sql');
const { resolveEmployee } = require('../lib/assignment');
const { gridToCsv, sendCsvText } = require('../lib/csv');
const { audit } = require('../lib/audit');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();

const STATUSES = ['Present', 'Late', 'Absent', 'Leave'];

const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
// "09:00" or "09:00:00" from <input type="time">; '' means not recorded
const timeField = z.preprocess(
  v => (v === '' ? null : v),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Use HH:MM (24-hour)').nullable().optional()
);

const SELECT = `
  SELECT ar.id, ar.user_id AS "userId", u.name AS employee, u.employee_code AS "employeeId",
         ar.work_date::text AS date, to_char(ar.check_in, 'HH24:MI') AS "checkIn",
         to_char(ar.check_out, 'HH24:MI') AS "checkOut", ar.status, ar.remarks,
         ar.worked_minutes AS "workedMinutes", ar.source, e.name AS "editedBy",
         ar.created_at AS "createdAt", ar.updated_at AS "updatedAt"
    FROM attendance_records ar
    JOIN users u ON u.id = ar.user_id
    LEFT JOIN users e ON e.id = ar.edited_by`;

// Same text the frontend shows: "8h 30m", or "-" when a time is missing.
function withHours(row) {
  const m = row.workedMinutes;
  return { ...row, workingHours: m === null ? '-' : `${Math.floor(m / 60)}h ${m % 60}m` };
}

async function loadRecord(db, ctx, id) {
  if (!z.string().uuid().safeParse(id).success) throw notFound('Attendance record');
  const sql = new SqlParams();
  const { rows } = await db.query(
    `${SELECT} WHERE ar.id = ${sql.param(id)} AND ${ownerCondition(ctx, 'ar.user_id', sql)}`,
    sql.values
  );
  if (!rows[0]) throw notFound('Attendance record');
  return rows[0];
}

async function assertNoDuplicate(db, userId, date, exceptId = null) {
  const { rows } = await db.query(
    `SELECT 1 FROM attendance_records WHERE user_id = $1 AND work_date = $2 AND ($3::uuid IS NULL OR id <> $3)`,
    [userId, date, exceptId]
  );
  if (rows.length) throw conflict('Attendance already exists for this employee and date.');
}

function listFilters(ctx, q, sql) {
  const where = [ownerCondition(ctx, 'ar.user_id', sql)];
  if (q.search) {
    const p = sql.param(likePattern(q.search));
    where.push(`(u.name ILIKE ${p} OR u.employee_code ILIKE ${p})`);
  }
  if (q.date) where.push(`ar.work_date = ${sql.param(q.date)}::date`);
  if (q.from) where.push(`ar.work_date >= ${sql.param(q.from)}::date`);
  if (q.to) where.push(`ar.work_date <= ${sql.param(q.to)}::date`);
  if (q.status) where.push(`ar.status = ${sql.param(q.status)}`);
  if (q.userId) where.push(`ar.user_id = ${sql.param(q.userId)}::uuid`);
  if (q.userIds && q.userIds.length) where.push(`ar.user_id = ANY(${sql.param(q.userIds)}::uuid[])`);
  return where.join(' AND ');
}

const listQuerySchema = z.object({
  search: text(100),
  date: dateField.optional(),
  from: dateField.optional(),
  to: dateField.optional(),
  status: oneOf(STATUSES),
  userId: z.string().uuid().optional(),
  // several people at once: "id1,id2,id3"
  userIds: z.preprocess(
    v => (typeof v === 'string' && v.trim() ? v.split(',').map(x => x.trim()) : undefined),
    z.array(z.string().uuid('Invalid user id')).max(500).optional()
  ),
  statsDate: dateField.optional(), // day the summary cards are for (frontend: today)
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(500).optional(),
});

// GET /api/attendance?search=&date=&from=&to=&status=&userId=&statsDate=
router.get(
  '/',
  requirePermission('attendance', 'view'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const q = req.validQuery;
    const page = q.page || 1;
    const pageSize = q.pageSize || 100;
    const sql = new SqlParams();
    const where = listFilters(req.user, q, sql);
    const { rows } = await query(
      `${SELECT.replace('SELECT ar.id', 'SELECT count(*) OVER()::int AS _total, ar.id')}
        WHERE ${where} ORDER BY ar.work_date DESC, u.name
        LIMIT ${sql.param(pageSize)} OFFSET ${sql.param((page - 1) * pageSize)}`,
      sql.values
    );
    const total = rows[0]?._total ?? 0;
    rows.forEach(row => delete row._total);

    // summary cards: people in scope + status counts for one day
    const s = new SqlParams();
    const day = s.param(q.statsDate || null);
    const stats = await query(
      `SELECT
         (SELECT count(*)::int FROM users u WHERE u.deleted_at IS NULL AND u.status = 'Active'
             AND ${ownerCondition(req.user, 'u.id', s)}) AS "totalEmployees",
         count(*) FILTER (WHERE ar.status = 'Present')::int AS present,
         count(*) FILTER (WHERE ar.status = 'Late')::int AS late,
         count(*) FILTER (WHERE ar.status = 'Absent')::int AS absent,
         count(*) FILTER (WHERE ar.status = 'Leave')::int AS leave
       FROM attendance_records ar
      WHERE ar.work_date = COALESCE(${day}::date, CURRENT_DATE)
        AND ${ownerCondition(req.user, 'ar.user_id', s)}`,
      s.values
    );
    res.json({ data: rows.map(withHours), total, page, pageSize, stats: { date: q.statsDate || null, ...stats.rows[0] } });
  })
);

// GET /api/attendance/export — CSV
router.get(
  '/export',
  requirePermission('attendance', 'export'),
  validate(listQuerySchema, 'query'),
  wrap(async (req, res) => {
    const sql = new SqlParams();
    const where = listFilters(req.user, req.validQuery, sql);
    const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY u.name, ar.work_date DESC`, sql.values);
    await audit(req, 'attendance.export', 'attendance', null, null, { count: rows.length });
    const people = [...new Set(rows.map(r => r.employee))];
    const file = people.length === 1
      ? `pinnapay-attendance-${people[0].replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}`
      : 'pinnapay-attendance';
    // Excel-friendly column titles; one row per person per day
    const grid = [
      ['Employee', 'Employee ID', 'Date', 'Check In', 'Check Out', 'Working Hours', 'Status', 'Remarks', 'Source'],
      ...rows.map(withHours).map(r => [
        r.employee, r.employeeId, r.date, r.checkIn || '-', r.checkOut || '-', r.workingHours, r.status, r.remarks, r.source,
      ]),
    ];
    sendCsvText(res, file, gridToCsv(grid));
  })
);

const recordSchema = z.object({
  userId: uuid(),
  employeeId: text(40), // employee code, alternative to userId
  date: dateField,
  status: z.enum(STATUSES),
  checkIn: timeField,
  checkOut: timeField,
  remarks: text(1000),
});

// POST /api/attendance
router.post(
  '/',
  requirePermission('attendance', 'create'),
  validate(recordSchema),
  wrap(async (req, res) => {
    const b = req.body;
    const record = await tx(async db => {
      const employee = await resolveAttendanceEmployee(db, req.user, { userId: b.userId, employeeCode: b.employeeId });
      await assertNoDuplicate(db, employee.id, b.date);
      const { rows } = await db.query(
        `INSERT INTO attendance_records (user_id, work_date, status, check_in, check_out, remarks, edited_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [employee.id, b.date, b.status, b.checkIn ?? null, b.checkOut ?? null, b.remarks ?? null, req.user.id]
      );
      return loadRecord(db, req.user, rows[0].id);
    });
    await audit(req, 'attendance.create', 'attendance', record.id, null, record);
    res.status(201).json({ data: withHours(record) });
  })
);

// PATCH /api/attendance/:id
router.patch(
  '/:id',
  requirePermission('attendance', 'edit'),
  validate(recordSchema.partial()),
  wrap(async (req, res) => {
    const b = req.body;
    const result = await tx(async db => {
      const before = await loadRecord(db, req.user, req.params.id);
      let userId = before.userId;
      if (b.userId !== undefined || b.employeeId !== undefined) {
        userId = (await resolveAttendanceEmployee(db, req.user, { userId: b.userId, employeeCode: b.employeeId })).id;
      }
      const date = b.date ?? before.date;
      if (userId !== before.userId || date !== before.date) await assertNoDuplicate(db, userId, date, before.id);

      const sql = new SqlParams();
      const sets = [`user_id = ${sql.param(userId)}`, `work_date = ${sql.param(date)}`, `edited_by = ${sql.param(req.user.id)}`];
      if (b.status) sets.push(`status = ${sql.param(b.status)}`);
      if (b.checkIn !== undefined) sets.push(`check_in = ${sql.param(b.checkIn)}`);
      if (b.checkOut !== undefined) sets.push(`check_out = ${sql.param(b.checkOut)}`);
      if (b.remarks !== undefined) sets.push(`remarks = ${sql.param(b.remarks)}`);
      await db.query(`UPDATE attendance_records SET ${sets.join(', ')} WHERE id = ${sql.param(before.id)}`, sql.values);

      const { rows } = await db.query(`${SELECT} WHERE ar.id = $1`, [before.id]);
      return { before, after: rows[0] };
    });
    await audit(req, 'attendance.update', 'attendance', result.after.id, result.before, result.after);
    res.json({ data: withHours(result.after) });
  })
);

// DELETE /api/attendance/:id
router.delete(
  '/:id',
  requirePermission('attendance', 'delete'),
  wrap(async (req, res) => {
    const record = await loadRecord({ query }, req.user, req.params.id);
    await query(`DELETE FROM attendance_records WHERE id = $1`, [record.id]);
    await audit(req, 'attendance.delete', 'attendance', record.id, record);
    res.status(204).end();
  })
);

module.exports = router;
