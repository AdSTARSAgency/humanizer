#!/usr/bin/env node
// Rebuilds dashboard/icons.json from the Simple Icons npm package (CC0).
// Only icons that org.json actually names are kept.
//
//   npm pack simple-icons@15 && tar xzf simple-icons-*.tgz   # gives ./package
//   node scripts/make-icons.cjs ./package
const fs = require('fs');
const path = require('path');

const pkg = process.argv[2];
if (!pkg) { console.error('usage: node scripts/make-icons.cjs <path to extracted simple-icons package>'); process.exit(1); }
const root = path.join(__dirname, '..');
const org = JSON.parse(fs.readFileSync(path.join(root, 'org.json'), 'utf8'));

const keys = new Set();
const walk = v => {
  if (Array.isArray(v)) return v.forEach(walk);
  if (!v || typeof v !== 'object') return;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'icons' && Array.isArray(x)) x.forEach(i => keys.add(i));
    else if (k === 'icon') keys.add(x);
    else walk(x);
  }
};
walk(org);
['tools', 'system_of_record', 'boss', 'observability', 'channels'].forEach(k => org.system[k].forEach(i => keys.add(i)));
org.system.servers.forEach(s => s.items.forEach(([, i]) => keys.add(i)));

const si = require(path.resolve(pkg, 'index.js'));
const bySlug = {};
for (const ic of Object.values(si)) if (ic && ic.slug) bySlug[ic.slug] = ic;

// Letter tiles for brands Simple Icons doesn't carry, and a generic person glyph.
const custom = {
  person: { title: 'You', hex: '111111', path: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-5.3 0-9 2.7-9 6v2h18v-2c0-3.3-3.7-6-9-6Z' },
  higgsfield: { title: 'Higgsfield', hex: 'D7FF3A', letter: 'H', ink: '111111' },
  capcut: { title: 'CapCut', hex: '111111', letter: 'C' },
  manychat: { title: 'ManyChat', hex: '111111', letter: 'm' },
  postiz: { title: 'Postiz', hex: '612BD3', letter: 'P' },
  pandadoc: { title: 'PandaDoc', hex: '248567', letter: 'pd' },
  linkedin: { title: 'LinkedIn', hex: '0A66C2', letter: 'in' },
};

const out = {};
const missing = [];
for (const k of [...keys].sort()) {
  if (custom[k]) { out[k] = custom[k]; continue; }
  const ic = bySlug[k];
  if (!ic) { missing.push(k); continue; }
  out[k] = { title: ic.title, hex: ic.hex, path: ic.path };
}
if (missing.length) { console.error('Not in Simple Icons, add a letter tile in `custom`:', missing.join(', ')); process.exit(1); }
const file = path.join(root, 'dashboard', 'icons.json');
const version = JSON.parse(fs.readFileSync(path.resolve(pkg, 'package.json'), 'utf8')).version;
fs.writeFileSync(file, JSON.stringify({ _source: `Brand glyphs from Simple Icons ${version} (CC0-1.0, https://simpleicons.org). Brand names and logos belong to their owners and are shown only to name the tools each agent uses. Letter tiles stand in for brands Simple Icons does not carry.`, icons: out }));
console.log(`${Object.keys(out).length} icons -> dashboard/icons.json`);
