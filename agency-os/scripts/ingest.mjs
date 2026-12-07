#!/usr/bin/env node
// Merges what /sync pulled from the connectors (live/inbox/*.json) into the live system of
// record (live/records/*.csv). Everything here stays in live/, which is gitignored.
//
//   node scripts/ingest.mjs --live
//
// - Clients are keyed by name, so the same business seen in Meta and Google Ads is one client.
// - live/client-settings.csv holds what no connector knows (retainer, monthly cap, CPL target,
//   niche). New clients are added to it with blank numbers; set status to "ignore" for an
//   ad account that isn't a client.
// - Rows the agents wrote themselves (no sync_source) are kept; synced rows are replaced.
import fs from 'node:fs';
import path from 'node:path';
import { p, parseCSV, toCSV, LIVE } from './lib.mjs';

if (!LIVE) { console.error('ingest only writes live data: run it with --live (npm run live)'); process.exit(1); }

const inboxDir = p('live', 'inbox');
const recDir = p('live', 'records');
fs.mkdirSync(recDir, { recursive: true });
const files = fs.existsSync(inboxDir) ? fs.readdirSync(inboxDir).filter(f => f.endsWith('.json')).sort() : [];
if (!files.length) { console.error('live/inbox/ is empty. Run /sync in Claude Code first.'); process.exit(1); }

const readCSV = file => (fs.existsSync(file) ? parseCSV(fs.readFileSync(file, 'utf8')) : []);
const read = name => readCSV(path.join(recDir, `${name}.csv`));
const write = (name, rows, cols) => fs.writeFileSync(path.join(recDir, `${name}.csv`), toCSV(rows, cols));
const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const norm = s => slug(s).replace(/-(ltd|limited|corp|group|cyprus|agency|ads?)\b/g, '').replace(/-/g, '');
const hash = s => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36).slice(-6).padStart(6, '0'); };
const n2 = v => (v === '' || v == null || Number.isNaN(Number(v)) ? '' : String(Math.round(Number(v) * 100) / 100));

// --- Read the inbox -------------------------------------------------------------
const inbox = files.map(f => {
  try { return { file: f, ...JSON.parse(fs.readFileSync(path.join(inboxDir, f), 'utf8')) }; }
  catch (e) { console.error(`skipped ${f}: ${e.message}`); return null; }
}).filter(Boolean);
const sources = inbox.map(x => ({ ...x.source, id: x.source?.id || x.file.replace(/\.json$/, ''), name: x.source?.name || x.file, status: x.source?.status || 'connected', rows: {} }));
const syncedIds = new Set(sources.filter(s => s.status === 'connected').map(s => s.id));
const all = key => inbox.flatMap(x => (x.source?.status || 'connected') === 'connected' ? (x[key] || []).map(r => ({ ...r, _src: x.source?.id || x.file })) : []);
for (const x of inbox) {
  const s = sources.find(s => s.id === (x.source?.id || x.file.replace(/\.json$/, '')));
  for (const k of ['clients', 'campaigns', 'leads', 'tickets', 'activity', 'costs', 'invoices']) if (x[k]?.length) s.rows[k] = x[k].length;
}
const currency = (inbox.find(x => x.source?.id === 'meta' && x.currency) || inbox.find(x => x.currency))?.currency || 'USD';

// --- Clients + the boss's settings ---------------------------------------------
const settingsFile = p('live', 'client-settings.csv');
const SETTINGS_COLS = ['id', 'name', 'status', 'niche', 'retainer', 'pct_of_spend', 'monthly_cap', 'cpl_target', 'health', 'start_date', 'notes'];
const settings = readCSV(settingsFile);
const byExt = new Map();
const clients = new Map();
for (const c of all('clients')) {
  const id = 'c-' + slug(c.name).slice(0, 40);
  byExt.set(c.ext_id, id);
  const prev = clients.get(id);
  const rank = { active: 3, disabled: 2, paused: 1 };
  clients.set(id, {
    id, name: c.name,
    status: !prev || (rank[c.status] || 0) > (rank[prev.status] || 0) ? c.status : prev.status,
    start_date: prev?.start_date || c.start_date || '',
    first_launch_done: prev?.first_launch_done || c.first_launch_done || 'yes',
    currency: prev?.currency || c.currency || '',
    ext_ids: [...(prev?.ext_ids || []), c.ext_id],
  });
}
for (const c of clients.values()) {
  if (!settings.some(s => s.id === c.id)) settings.push({ id: c.id, name: c.name, status: '', niche: '', retainer: '', pct_of_spend: '', monthly_cap: '', cpl_target: '', health: '', start_date: '', notes: `from ${c.ext_ids.map(e => e.split(':')[0]).join(' + ')}` });
}
fs.writeFileSync(settingsFile, toCSV(settings, SETTINGS_COLS));
const setting = id => settings.find(s => s.id === id) || {};
const ignored = new Set(settings.filter(s => s.status === 'ignore').map(s => s.id));

const clientRows = [...clients.values()].filter(c => !ignored.has(c.id)).map(c => {
  const s = setting(c.id);
  // The boss's status wins (e.g. onboarding, churned); a disabled ad account still shows as active client.
  const status = s.status || (c.status === 'paused' ? 'paused' : 'active');
  return {
    id: c.id, name: c.name, niche: s.niche || '', status, retainer: s.retainer || '', pct_of_spend: s.pct_of_spend || '',
    monthly_cap: s.monthly_cap || '', health: s.health || '', start_date: s.start_date || c.start_date, first_launch_done: c.first_launch_done,
    currency: c.currency && c.currency !== currency ? c.currency : '',
    sync_source: c.ext_ids.join(' '),
  };
});
const clientIds = new Set(clientRows.map(c => c.id));
const matchClient = name => {
  if (!name) return '';
  const k = norm(name);
  const hit = clientRows.find(c => norm(c.name) === k) || clientRows.find(c => k && (norm(c.name).includes(k) || k.includes(norm(c.name))));
  return hit?.id || '';
};

// --- Campaigns ----------------------------------------------------------------
const campaignRows = all('campaigns').map(k => ({ ...k, client_id: byExt.get(k.client) || matchClient(k.client) }))
  .filter(k => k.client_id && clientIds.has(k.client_id))
  .map(k => ({
    id: 'K-' + hash(k.client + k.campaign), client_id: k.client_id, platform: k.platform, campaign: k.campaign, status: k.status,
    mtd_spend: n2(k.mtd_spend) || '0', leads_mtd: k.leads_mtd ?? '', cpl_target: setting(k.client_id).cpl_target || '',
    cpl: n2(k.cpl), roas: n2(k.roas), frequency: n2(k.frequency), sync_source: k._src,
  }));

// --- Leads, tickets, activity, costs, invoices -----------------------------------
const keepAgentRows = rows => rows.filter(r => !r.sync_source || !syncedIds.has(r.sync_source));
const STAGES = ['new', 'contacted', 'call_booked', 'proposal_sent', 'won', 'lost'];
const oldLeads = read('leads');
const leadRows = [
  ...keepAgentRows(oldLeads).filter(r => !all('leads').some(l => l.ext_id && l.ext_id === r.ext_id)),
  ...all('leads').map(l => {
    const prev = oldLeads.find(r => r.ext_id && r.ext_id === l.ext_id);
    // Agents move leads forward (proposal sent, won); a re-sync never moves them back.
    const stage = prev && STAGES.indexOf(prev.stage) > STAGES.indexOf(l.stage) ? prev.stage : l.stage;
    return { id: 'L-' + hash(l.ext_id || l.created + l.name), created: l.created, name: l.name, business: l.business, niche: l.niche || '', source: l.source || 'email',
      score: l.score ?? '', stage: stage || 'new', next_step: prev?.next_step && stage === prev.stage ? prev.next_step : (l.next_step || ''), next_date: l.next_date || '', ext_id: l.ext_id || '', sync_source: l._src };
  }),
];
const ticketRows = [
  ...keepAgentRows(read('tickets')),
  ...all('tickets').map(t => ({ id: 'T-' + hash(t.ext_id || t.created + t.subject), created: t.created, client_id: matchClient(t.client_name), channel: t.channel || 'email',
    subject: t.subject, status: t.status, sentiment: t.sentiment || 'neutral', client_name: t.client_name || '', ext_id: t.ext_id || '', sync_source: t._src })),
];
const seen = new Set();
const activityRows = [...keepAgentRows(read('activity')), ...all('activity').map(a => ({ ...a, sync_source: a._src }))]
  .filter(a => { const k = [a.timestamp, a.agent, a.action, a.ref].join('|'); if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
const costRows = [...keepAgentRows(read('costs')).filter(r => !all('costs').some(c => c.tool === r.tool)), ...all('costs').map(c => ({ ...c, sync_source: c._src }))];
const invoiceRows = [
  ...keepAgentRows(read('invoices')),
  ...all('invoices').map(i => ({ id: i.id, client_id: matchClient(i.client_name), issued: i.issued, due: i.due, amount: i.amount, status: i.status, paid_date: i.paid_date || '', paid_amount: i.paid_amount || '', sync_source: i._src })),
];
const approvals = read('approvals');

write('clients', clientRows, ['id', 'name', 'niche', 'status', 'retainer', 'pct_of_spend', 'monthly_cap', 'health', 'start_date', 'first_launch_done', 'currency', 'sync_source']);
write('campaigns', campaignRows, ['id', 'client_id', 'platform', 'campaign', 'status', 'mtd_spend', 'leads_mtd', 'cpl_target', 'cpl', 'roas', 'frequency', 'sync_source']);
write('leads', leadRows, ['id', 'created', 'name', 'business', 'niche', 'source', 'score', 'stage', 'next_step', 'next_date', 'ext_id', 'sync_source']);
write('tickets', ticketRows, ['id', 'created', 'client_id', 'channel', 'subject', 'status', 'sentiment', 'client_name', 'ext_id', 'sync_source']);
write('activity', activityRows, ['timestamp', 'agent', 'action', 'ref', 'sync_source']);
write('costs', costRows, ['tool', 'unit', 'budget', 'used', 'days_left', 'fallback', 'sync_source']);
write('invoices', invoiceRows, ['id', 'client_id', 'issued', 'due', 'amount', 'status', 'paid_date', 'paid_amount', 'sync_source']);
write('approvals', approvals, ['id', 'created', 'agent', 'dept', 'type', 'summary', 'amount', 'detail', 'status']);

// Extra, source-specific facts the dashboard can show (upcoming calls, channel stats).
const STD = new Set(['file', 'source', 'currency', 'clients', 'campaigns', 'leads', 'tickets', 'activity', 'costs', 'invoices']);
const extras = Object.fromEntries(inbox.map(x => [x.source?.id || x.file, Object.fromEntries(Object.entries(x).filter(([k]) => !STD.has(k)))]).filter(([, v]) => Object.keys(v).length));
const syncedAt = sources.map(s => s.synced_at).filter(Boolean).sort().pop() || new Date().toISOString();
fs.writeFileSync(p('live', 'sources.json'), JSON.stringify({ synced_at: syncedAt, currency, sources, extras }, null, 2));

const missing = settings.filter(s => clientIds.has(s.id) && s.status !== 'ignore' && (!s.monthly_cap || !s.retainer)).length;
console.log(`ingested ${inbox.length} source files → live/records/: ${clientRows.length} clients, ${campaignRows.length} campaigns, ${leadRows.length} leads, ${ticketRows.length} tickets, ${activityRows.length} activity rows`);
for (const s of sources) console.log(`  ${s.status === 'connected' ? '✓' : '✗'} ${s.name}${s.status === 'connected' ? '' : ` (${s.status}): ${s.note || ''}`}`);
if (missing) console.log(`  ${missing} client(s) have no monthly cap or retainer yet: fill them in live/client-settings.csv`);
