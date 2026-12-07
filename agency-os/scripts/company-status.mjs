#!/usr/bin/env node
// company status --morning
// Reads the system of record (records/*.csv) and the guardrails (config/limits.json),
// prints the terminal summary, finds everything that needs the boss, and writes morning-page.md.
//
//   node scripts/company-status.mjs --morning            # today, writes morning-page.md
//   node scripts/company-status.mjs --date 2026-12-08    # a specific day
//   node scripts/company-status.mjs --json               # machine-readable, no file written
import fs from 'node:fs';
import { readRecords, readJSON, readSources, dataDir, LIVE, CURRENCY, parseTs, money, runDate, isoDate, DAY } from './lib.mjs';

// The sample's eight interrupts, in the order the boss should look at them, plus the
// approval gates of agents whose final step always needs a yes.
const ORDER = ['hot-lead', 'angry-client', 'spend-cap', 'risky-claim', 'late-invoice', 'weird-payment', 'refund', 'credits-low', 'first-launch', 'big-proposal'];

export function computeStatus(today = runDate()) {
  const limits = readJSON('config/limits.json');
  const clients = readRecords('clients');
  const leads = readRecords('leads');
  const campaigns = readRecords('campaigns');
  const invoices = readRecords('invoices');
  const tickets = readRecords('tickets');
  const activity = readRecords('activity');
  const approvals = readRecords('approvals');
  const costs = readRecords('costs');
  // Live data: which sources synced. A number whose source didn't sync is null ("not synced"), not 0.
  const sources = readSources();
  const synced = id => !LIVE || (sources?.sources || []).some(s => s.id === id && s.status === 'connected');
  const num = v => (v === '' || v == null ? NaN : Number(v));

  // Report window: yesterday 07:00 -> today 07:00 (UTC).
  const end = new Date(today.getTime() + 7 * 3600000);
  const start = new Date(end.getTime() - DAY);
  const inWindow = s => { if (!s) return false; const t = parseTs(s); return t >= start && t < end; };
  const count = action => activity.filter(a => a.action === action && inWindow(a.timestamp)).length;
  const clientName = id => clients.find(c => c.id === id)?.name ?? id;

  const newLeads = leads.filter(l => inWindow(l.created));
  const paid = invoices.filter(i => i.status === 'paid' && inWindow(i.paid_date));
  const numbers = {
    leads_captured: newLeads.length,
    leads_inbound: newLeads.filter(l => l.source !== 'outbound').length,
    leads_outbound: newLeads.filter(l => l.source === 'outbound').length,
    leads_overnight: newLeads.filter(l => parseTs(l.created) >= today).length,
    calls_booked: count('call_booked'),
    proposals_sent: count('proposal_sent'),
    invoices_paid: synced('billing') ? paid.length : null,
    cash_in: synced('billing') ? paid.reduce((s, i) => s + Number(i.amount), 0) : null,
    tickets_answered: tickets.filter(t => t.status === 'answered' && inWindow(t.created)).length,
    posts_published: count('post_published'),
    creatives_made: count('creative_made'),
    ads_launched: count('ad_launched'),
    ads_paused: count('ad_paused'),
    budgets_scaled: count('budget_scaled'),
    reports_sent: count('report_sent'),
    invoices_sent: count('invoice_sent'),
    reminders_sent: count('reminder_sent'),
    lead_replies: count('lead_replied'),
  };

  // --- Interrupts: things that need the boss --------------------------------
  const interrupts = [];
  const add = (type, title, detail, owner, dept) => interrupts.push({ type, title, detail, owner, dept });

  for (const l of leads) {
    const ageH = (end - parseTs(l.created)) / 3600000;
    if (Number(l.score) >= limits.hot_lead_score && ['new', 'contacted'].includes(l.stage) && ageH <= 48)
      add('hot-lead', `Hot lead: ${l.name}, ${l.business} (score ${l.score})`, l.next_step || 'Replied and is ready to talk.', 'speed-responder', 'cro');
  }
  for (const c of clients.filter(c => c.status === 'active')) {
    const spend = campaigns.filter(k => k.client_id === c.id).reduce((s, k) => s + (Number(k.mtd_spend) || 0), 0);
    const cap = num(c.monthly_cap); // in the client's own billing currency
    const pct = Math.round((spend / cap) * 100);
    if (cap > 0 && pct >= limits.spend_cap_warn_pct)
      add('spend-cap', `${c.name}: ad spend at ${pct}% of monthly cap`, `${money(spend)} of ${money(c.monthly_cap)}. ${pct >= limits.spend_cap_pause_pct ? 'Budget Guard paused delivery.' : 'Raise the cap or let Budget Guard pause at 100%.'}`, 'budget-guard', 'cmo');
    if (num(c.health) < limits.churn_health_below) {
      const complaint = tickets.find(t => t.client_id === c.id && t.sentiment === 'negative' && t.status !== 'answered');
      add('angry-client', `${c.name}: churn risk (health ${c.health}/100)`,
        (complaint ? `They wrote on ${complaint.channel}: "${complaint.subject}" ` : 'Results or replies are slipping. ') + 'A call from you this week helps.', 'escalation', 'coo');
    }
  }
  const flagged = new Set(interrupts.map(x => x.title.split(':')[0]));
  for (const t of tickets.filter(t => t.sentiment === 'negative' && t.status !== 'answered' && !flagged.has(clientName(t.client_id))))
    add('angry-client', `${clientName(t.client_id)} is unhappy (${t.channel})`, `"${t.subject}"`, 'escalation', 'coo');
  for (const k of campaigns.filter(k => ['payment_failed', 'account_disabled'].includes(k.status)))
    add('spend-cap', `${clientName(k.client_id)}: ${k.platform} ${k.status.replace('_', ' ')}`, 'Ads stopped delivering. The client needs to update the card or appeal.', 'budget-guard', 'cmo');
  for (const i of invoices.filter(i => i.status !== 'paid' && i.due)) {
    const late = Math.floor((end - parseTs(i.due)) / DAY);
    if (late >= limits.invoice_late_days)
      add('late-invoice', `${i.id} from ${clientName(i.client_id)} is ${late} days late`, `${money(i.amount)}. Reminders stopped at day 30; your call: phone them, pause work or write it off.`, 'reminder', 'cfo');
    if (i.status === 'partial')
      add('weird-payment', `${clientName(i.client_id)} paid ${money(i.paid_amount)} of ${money(i.amount)} on ${i.id}`, 'Partial payment with no note. Ask, or accept it and invoice the rest.', 'payment-matcher', 'cfo');
  }
  for (const c of costs.filter(c => num(c.budget) > 0)) {
    const pct = Math.round((Number(c.used) / Number(c.budget)) * 100);
    if (pct >= limits.credits_warn_pct)
      add('credits-low', `${c.tool} at ${pct}% of this month's ${c.unit}`, `${c.used} of ${c.budget} used, ${c.days_left} days left in the month. Top up, or ${c.fallback}.`, 'expense-watcher', 'cfo');
  }
  for (const a of approvals.filter(a => a.status === 'pending'))
    add(a.type, a.summary, a.amount ? `Amount: ${money(a.amount)}` : (a.detail || 'Ready when you say yes.'), a.agent, a.dept || '');

  const rank = t => (ORDER.indexOf(t) + 1) || ORDER.length + 1;
  interrupts.sort((a, b) => rank(a.type) - rank(b.type));

  // --- Watch list -----------------------------------------------------------
  const ar = invoices.filter(i => i.status !== 'paid');
  const pipeline = leads.filter(l => ['call_booked', 'proposal_sent'].includes(l.stage));
  const activeClients = clients.filter(c => c.status === 'active');
  const paidAll = invoices.filter(i => i.status === 'paid');
  const onTime = paidAll.filter(i => parseTs(i.paid_date) <= new Date(parseTs(i.due).getTime() + DAY));
  const mrr = activeClients.reduce((s, c) => s + (Number(c.retainer) || 0), 0);
  const arOpen = ar.reduce((s, i) => s + Number(i.amount) - Number(i.paid_amount || 0), 0);
  const watch = {
    active_clients: activeClients.length,
    onboarding: clients.filter(c => c.status === 'onboarding').length,
    churned: clients.filter(c => c.status === 'churned').length,
    retention_pct: Math.round(100 * (1 - clients.filter(c => c.status === 'churned').length / Math.max(1, clients.length))),
    mrr,
    // Only spend in the main currency; accounts billed in another currency are listed per client.
    ad_spend_mtd: campaigns.filter(k => !clients.find(c => c.id === k.client_id)?.currency).reduce((s, k) => s + (Number(k.mtd_spend) || 0), 0),
    clients_missing_settings: activeClients.filter(c => !(num(c.monthly_cap) > 0) || c.retainer === '').map(c => c.name),
    ar_open: arOpen,
    ar_count: ar.length,
    paid_on_time_pct: paidAll.length ? Math.round((100 * onTime.length) / paidAll.length) : 0,
    expected_90: arOpen + mrr * 3,
    pipeline_calls: pipeline.filter(l => l.stage === 'call_booked').length,
    pipeline_proposals: pipeline.filter(l => l.stage === 'proposal_sent').length,
  };

  // A few real rows for the dashboard's module scenes (names come from records, never invented here).
  const inbound = newLeads.filter(l => l.source !== 'outbound').sort((a, b) => b.created.localeCompare(a.created));
  const samples = {
    hot_leads: leads.filter(l => Number(l.score) >= limits.hot_lead_score && ['new', 'contacted'].includes(l.stage)).slice(0, 3)
      .map(l => ({ name: l.name, business: l.business, source: l.source, created: l.created, note: l.next_step })),
    overnight_leads: inbound.filter(l => parseTs(l.created) >= today).slice(0, 3)
      .map(l => ({ name: l.name, business: l.business, source: l.source, created: l.created })),
    clients: clients.map(c => {
      const ks = campaigns.filter(k => k.client_id === c.id);
      const spend = ks.reduce((s, k) => s + (Number(k.mtd_spend) || 0), 0);
      const leadsMtd = ks.reduce((s, k) => s + (Number(k.leads_mtd) || 0), 0);
      const issue = ks.find(k => ['payment_failed', 'account_disabled'].includes(k.status))?.status || '';
      return { name: c.name, status: c.status, currency: c.currency || '', platforms: [...new Set(ks.map(k => k.platform))], active_campaigns: ks.filter(k => k.status === 'active').length,
        spend: Math.round(spend * 100) / 100, leads: leadsMtd, cpl: leadsMtd ? Math.round((spend / leadsMtd) * 100) / 100 : null, cap: num(c.monthly_cap) || null, retainer: num(c.retainer) || null, issue };
    }).sort((a, b) => b.spend - a.spend || (b.issue ? 1 : 0) - (a.issue ? 1 : 0) || a.name.localeCompare(b.name)),
    costs: costs.map(c => ({ tool: c.tool, unit: c.unit, used: num(c.used), budget: num(c.budget) })),
    open_invoice: ar.filter(i => i.status === 'sent').sort((a, b) => a.due.localeCompare(b.due)).map(i => ({ id: i.id, client: clientName(i.client_id), amount: Number(i.amount), due: i.due }))[0] || null,
  };

  const data = LIVE
    ? { mode: 'live', currency: CURRENCY, synced_at: sources?.synced_at || null, sources: (sources?.sources || []).map(({ id, name, status, synced_at, note, rows }) => ({ id, name, status, synced_at, note, rows })), extras: sources?.extras || {} }
    : { mode: 'demo', currency: CURRENCY, synced_at: null, sources: [], extras: {} };
  return { date: isoDate(today), window: { start: start.toISOString(), end: end.toISOString() }, numbers, interrupts, watch, samples, data };
}

export function renderTerminal(s) {
  const n = s.numbers;
  const rows = [
    ['leads captured', n.leads_captured],
    ['calls booked', n.calls_booked],
    ['invoices paid', n.invoices_paid ?? '–'],
    ['tickets answered', n.tickets_answered],
    ['waiting on you', s.interrupts.length],
    ['morning-page.md', '7:00'],
  ];
  return ['$ company status --morning', ...rows.map(([k, v]) => `${k.padEnd(18)}${String(v).padStart(5)}`)].join('\n');
}

export function renderMorningPage(s) {
  const n = s.numbers, w = s.watch;
  const day = new Date(s.date + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  const lines = [
    `# Your morning page · ${day}`,
    s.data.mode === 'live'
      ? `AI CEO → You · built from your connected tools (synced ${s.data.synced_at ? s.data.synced_at.slice(0, 16).replace('T', ' ') + ' UTC' : 'never'})`
      : `AI CEO → You · built from records/ at 7:00 (fictional demo data)`,
    ...(s.data.sources.some(x => x.status !== 'connected')
      ? ['', `> Not synced: ${s.data.sources.filter(x => x.status !== 'connected').map(x => `${x.name} (${x.note || x.status})`).join(' · ')}`]
      : []),
    ``,
    `| Leads | Calls | Paid | Tickets | Waiting on you |`,
    `|---:|---:|---:|---:|---:|`,
    `| ${n.leads_captured} | ${n.calls_booked} | ${n.invoices_paid ?? '–'} | ${n.tickets_answered} | ${s.interrupts.length} |`,
    ``,
    `## 1 · What came in`,
    `- ${n.leads_captured} new leads (${n.leads_inbound} inbound, ${n.leads_outbound} outbound prospects) · ${n.lead_replies} answered by Speed Responder`,
    `- ${plural(n.calls_booked, 'discovery call')} booked · ${plural(n.proposals_sent, 'proposal')} sent`,
    n.invoices_paid == null ? `- Invoices: not synced` : `- ${plural(n.invoices_paid, 'invoice')} paid · ${money(n.cash_in)}`,
    ``,
    `## 2 · What went out`,
    `- ${n.posts_published} posts and reels published · ${n.creatives_made} client creatives made`,
    `- ${plural(n.ads_launched, 'ad')} launched · ${n.ads_paused} losing ads paused · ${n.budgets_scaled} winners scaled`,
    `- ${plural(n.reports_sent, 'client report')} sent · ${n.tickets_answered} client tickets answered`,
    `- ${plural(n.invoices_sent, 'invoice')} sent · ${plural(n.reminders_sent, 'payment reminder')}`,
    ``,
    `## 3 · What needs your yes`,
    ...(s.interrupts.length
      ? s.interrupts.map((x, i) => `${i + 1}. **${x.title}**. ${x.detail} _(from ${x.owner})_`)
      : ['Nothing. The agents have it.']),
    ``,
    `## 4 · Watch list`,
    `- ${w.active_clients} active clients, ${w.onboarding} onboarding · MRR ${money(w.mrr)}`,
    `- Client ad spend managed this month: ${money(w.ad_spend_mtd)}`,
    n.invoices_paid == null ? `- Open invoices: not synced` : `- Open invoices: ${w.ar_count} · ${money(w.ar_open)} · ${w.paid_on_time_pct}% of invoices paid on time`,
    ...(w.clients_missing_settings.length ? [`- No cap or retainer set yet for: ${w.clients_missing_settings.join(', ')} (fill in live/client-settings.csv)`] : []),
    `- Pipeline: ${w.pipeline_calls} calls booked, ${w.pipeline_proposals} proposals out`,
    ``,
    `## 5 · Today's plan`,
    `<!-- The AI CEO fills this in (run /morning in Claude Code): what matters most today and which department owns it. -->`,
    ``,
  ];
  return lines.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = computeStatus();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(s, null, 2));
  } else {
    console.log(renderTerminal(s));
    if (s.interrupts.length) {
      console.log('\nwaiting on you:');
      s.interrupts.forEach((x, i) => console.log(`  ${i + 1}. [${x.type}] ${x.title}`));
    }
    fs.writeFileSync(dataDir('morning-page.md'), renderMorningPage(s));
    console.log(`\nwrote ${LIVE ? 'live/' : ''}morning-page.md`);
  }
}
