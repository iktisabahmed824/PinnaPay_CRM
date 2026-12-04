// Tiny helper for building parameterised SQL without string-concatenating values.
//   const sql = new SqlParams();
//   const where = `status = ${sql.param('New')}`;   // -> "status = $1"
//   db.query(`SELECT ... WHERE ${where}`, sql.values);
class SqlParams {
  constructor() {
    this.values = [];
  }

  param(value) {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

// Escape % and _ so user search text is matched literally in ILIKE.
function likePattern(text) {
  return `%${String(text).replace(/[\\%_]/g, ch => `\\${ch}`)}%`;
}

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

module.exports = { SqlParams, likePattern, digitsOnly };
