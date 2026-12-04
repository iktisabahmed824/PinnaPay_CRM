const { query } = require('../db');

// Record who changed what. Never throws: a failed audit write must not
// break the user's request, but it is logged to the console.
async function audit(req, action, entityType, entityId, oldData = null, newData = null, db = { query }) {
  try {
    await db.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_data, new_data, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        req.user?.id || null,
        action,
        entityType,
        entityId ? String(entityId) : null,
        oldData ? JSON.stringify(oldData) : null,
        newData ? JSON.stringify(newData) : null,
        req.ip || null,
      ]
    );
  } catch (error) {
    console.error('audit log write failed:', error.message);
  }
}

module.exports = { audit };
