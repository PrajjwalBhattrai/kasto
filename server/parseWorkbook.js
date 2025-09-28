#!/usr/bin/env node
// parseWorkbook.js
// Run this as a sandboxed child process. It will read the provided workbook path
// and emit a JSON object of the form: { success: true, sheets: { SheetName: [ [row...], ... ] } }
// If parsing fails, it will emit { success: false, error: 'message' } to stdout.

const fs = require('fs');
const path = require('path');
try {
  const XLSX = require('xlsx');
  const argv = process.argv.slice(2);
  if (!argv[0]) {
    console.error(JSON.stringify({ success: false, error: 'no file path provided' }));
    process.exit(1);
  }
  const filePath = String(argv[0]);
  if (!fs.existsSync(filePath)) {
    console.log(JSON.stringify({ success: false, error: 'file not found' }));
    process.exit(0);
  }

  // Defensive read: use try/catch and limit how much we materialize
  try {
    const wb = XLSX.readFile(filePath, { cellDates: false, cellNF: false, cellText: true });
    const sheets = {};
    Object.keys(wb.Sheets || {}).forEach(name => {
      try {
        const ws = wb.Sheets[name];
        // convert to AoA (array of arrays) with header as first row
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false });
        // sanitize each cell to simple types
        const sanitized = aoa.map(row => Array.isArray(row) ? row.map(cell => {
          if (cell === null || typeof cell === 'undefined') return '';
          if (['string','number','boolean'].includes(typeof cell)) return cell;
          try { return String(cell); } catch (e) { return ''; }
        }) : []);
        sheets[name] = sanitized;
      } catch (e) {
        // If a sheet fails to parse, skip it but keep process alive
      }
    });
    // Emit as a single JSON line
    console.log(JSON.stringify({ success: true, sheets }));
    process.exit(0);
  } catch (e) {
    console.log(JSON.stringify({ success: false, error: e && e.message ? e.message : String(e) }));
    process.exit(0);
  }
} catch (e) {
  // If xlsx isn't available, exit with error JSON (caller will fallback)
  try { console.log(JSON.stringify({ success: false, error: 'xlsx module missing' })); } catch (e2) {}
  process.exit(0);
}
