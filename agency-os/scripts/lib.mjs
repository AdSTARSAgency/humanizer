// Shared helpers: tiny CSV reader/writer and date utilities. No dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const p = (...parts) => path.join(ROOT, ...parts);

export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header = [], ...body] = rows;
  return body.map(r => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

export function toCSV(rows, columns) {
  const cols = columns ?? Object.keys(rows[0] ?? {});
  const esc = v => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n') + '\n';
}

export function readRecords(name) {
  const file = p('records', `${name}.csv`);
  if (!fs.existsSync(file)) return [];
  return parseCSV(fs.readFileSync(file, 'utf8'));
}

export function writeRecords(name, rows, columns) {
  fs.writeFileSync(p('records', `${name}.csv`), toCSV(rows, columns));
}

export const readJSON = rel => JSON.parse(fs.readFileSync(p(rel), 'utf8'));

export const DAY = 86400000;
export const iso = d => d.toISOString().slice(0, 16).replace('T', ' ');
export const isoDate = d => d.toISOString().slice(0, 10);
export const parseTs = s => new Date(s.includes(' ') ? s.replace(' ', 'T') + ':00Z' : s + 'T00:00:00Z');
export const money = n => '$' + Math.round(n).toLocaleString('en-US');

// "Today" for the run: --date YYYY-MM-DD, else AGENCY_TODAY, else the real date (UTC).
export function runDate(argv = process.argv) {
  const i = argv.indexOf('--date');
  const s = i > -1 ? argv[i + 1] : process.env.AGENCY_TODAY;
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`Bad --date "${s}", use YYYY-MM-DD`);
  return s ? new Date(s + 'T00:00:00Z') : new Date(isoDate(new Date()) + 'T00:00:00Z');
}
