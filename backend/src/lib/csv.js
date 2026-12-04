// Build a CSV that opens cleanly in Excel and cannot run formulas.
function cell(value) {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join('; ') : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers, rows) {
  return [headers.join(','), ...rows.map(row => headers.map(h => cell(row[h])).join(','))].join('\r\n');
}

// Free-form sheet: an array of rows, each an array of cells (for reports).
function gridToCsv(grid) {
  return grid.map(row => row.map(cell).join(',')).join('\r\n');
}

function sendCsvText(res, filenamePrefix, csvText) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv"`
  );
  res.send(`﻿${csvText}`); // BOM so Excel reads UTF-8
}

function sendCsv(res, filenamePrefix, headers, rows) {
  sendCsvText(res, filenamePrefix, toCsv(headers, rows));
}

module.exports = { toCsv, gridToCsv, sendCsv, sendCsvText };
