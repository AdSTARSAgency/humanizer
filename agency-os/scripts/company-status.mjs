#!/usr/bin/env node
// company status --morning
// Reads the system of record (records/*.csv) and the guardrails (config/limits.json),
// prints the terminal summary, finds everything that needs the boss, and writes morning-page.md.
//
//   node scripts/company-status.mjs --morning            # today, writes morning-page.md
//   node scripts/company-status.mjs --date 2026-12-08    # a specific day
//   node scripts/company-status.mjs --json               # machine-readable, no file written
import fs from 'node:fs';
import { readRecords, readJSON, p, parseTs, money, runDate, isoDate, DAY } from './lib.mjs';

export function computeStatus(today = runDate()) {
  const limits = readJSON('config/limits.json');
  const clients = readRecords('clients');
  const leads = readRecords('leads');
  const campaigns = readRecords('campaigns');
  const invoices = readRecords('invoices');
  const tickets = readRecords('tickets');
  const activity = readRecords('activity');
  const approvals = readRecords('approvals');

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
    calls_booked: count('call_booked'),
    proposals_sent: count('proposal_sent'),
    invoices_paid: paid.length,
    cash_in: paid.reduce((s, i) => s + Number(i.amount), 0),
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
  const add = (type, title, detail, owner) => interrupts.push({ type, title, detail, owner });

  for (const l of leads) {
    const ageH = (end - parseTs(l.created)) / 3600000;
    if (Number(l.score) >= limits.hot_lead_score && ['new', 'contacted'].includes(l.stage) && ageH <= 48)
      add('hot-lead', `Hot lead: ${l.name}, ${l.business} (score ${l.score})`, l.next_step || 'Replied and is ready to talk.', 'speed-responder');
  }
  for (const c of clients.filter(c => c.status === 'active')) {
    const spend = campaigns.filter(k => k.client_id === c.id).reduce((s, k) => s + Number(k.mtd_spend), 0);
    const pct = Math.round((spend / Number(c.monthly_cap)) * 100);
    if (pct >= limits.spend_cap_warn_pct)
      add('spend-cap', `${c.name}: ad spend at ${pct}% of monthly cap`, `${money(spend)} of ${money(c.monthly_cap)}. ${pct >= limits.spend_cap_pause_pct ? 'Budget Guard paused delivery.' : 'Raise the cap or let Budget Guard pause at 100%.'}`, 'budget-guard');
    if (Number(c.health) < limits.churn_health_below) {
      const complaint = tickets.find(t => t.client_id === c.id && t.sentiment === 'negative' && t.status !== 'answered');
      add('angry-client', `${c.name}: churn risk (health ${c.health}/100)`,
        (complaint ? `They wrote on ${complaint.channel}: "${complaint.subject}" ` : 'Check-Ins flagged low results or low engagement. ') + 'A call from you this week helps.', 'check-ins');
    }
  }
  for (const k of campaigns.filter(k => ['payment_failed', 'account_disabled'].includes(k.status)))
    add('account-issue', `${clientName(k.client_id)}: ${k.platform} ${k.status.replace('_', ' ')}`, 'Ads stopped delivering. The client needs to update the card or appeal.', 'budget-guard');
  for (const i of invoices.filter(i => i.status !== 'paid')) {
    const late = Math.floor((end - parseTs(i.due)) / DAY);
    if (late >= limits.invoice_late_days)
      add('late-invoice', `${i.id} from ${clientName(i.client_id)} is ${late} days late`, `${money(i.amount)}. Reminders stopped at day 30; your call: phone them, pause work or write it off.`, 'payment-reminder');
  }
  const flagged = new Set(interrupts.map(x => x.title.split(':')[0]));
  for (const t of tickets.filter(t => t.sentiment === 'negative' && t.status !== 'answered' && !flagged.has(clientName(t.client_id))))
    add('angry-client', `${clientName(t.client_id)} is unhappy (${t.channel})`, `"${t.subject}"`, 'client-support');
  for (const a of approvals.filter(a => a.status === 'pending'))
    add(a.type, a.summary, a.amount ? `Amount: ${money(a.amount)}` : 'Ready when you say yes.', a.agent);

  // Most urgent first: money walking in, money at risk, clients at risk, then sign-offs.
  const order = ['hot-lead', 'account-issue', 'angry-client', 'spend-cap', 'late-invoice', 'first-launch', 'big-proposal', 'refund'];
  const rank = t => (order.indexOf(t) + 1) || order.length + 1;
  interrupts.sort((a, b) => rank(a.type) - rank(b.type));

  // --- Watch list -----------------------------------------------------------
  const ar = invoices.filter(i => i.status !== 'paid');
  const pipeline = leads.filter(l => ['call_booked', 'proposal_sent'].includes(l.stage));
  const activeClients = clients.filter(c => c.status === 'active');
  const watch = {
    active_clients: activeClients.length,
    onboarding: clients.filter(c => c.status === 'onboarding').length,
    mrr: activeClients.reduce((s, c) => s + Number(c.retainer), 0),
    ad_spend_mtd: campaigns.reduce((s, k) => s + Number(k.mtd_spend), 0),
    ar_open: ar.reduce((s, i) => s + Number(i.amount), 0),
    ar_count: ar.length,
    pipeline_calls: pipeline.filter(l => l.stage === 'call_booked').length,
    pipeline_proposals: pipeline.filter(l => l.stage === 'proposal_sent').length,
  };

  return { date: isoDate(today), window: { start: start.toISOString(), end: end.toISOString() }, numbers, interrupts, watch };
}

export function renderTerminal(s) {
  const n = s.numbers;
  const rows = [
    ['leads captured', n.leads_captured],
    ['calls booked', n.calls_booked],
    ['invoices paid', n.invoices_paid],
    ['tickets answered', n.tickets_answered],
    ['waiting on you', s.interrupts.length],
    ['morning-page.md', '7:00'],
  ];
  return ['$ company status --morning', ...rows.map(([k, v]) => `${k.padEnd(18)}${String(v).padStart(5)}`)].join('\n');
}

export function renderMorningPage(s) {
  const n = s.numbers, w = s.watch;
  const day = new Date(s.date + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const lines = [
    `# Your morning page · ${day}`,
    `AI CEO → You · built from records/ at 7:00`,
    ``,
    `| Leads | Calls | Paid | Tickets | Waiting on you |`,
    `|---:|---:|---:|---:|---:|`,
    `| ${n.leads_captured} | ${n.calls_booked} | ${n.invoices_paid} | ${n.tickets_answered} | ${s.interrupts.length} |`,
    ``,
    `## 1 · What came in`,
    `- ${n.leads_captured} new leads (${n.leads_inbound} inbound, ${n.leads_outbound} outbound prospects) · ${n.lead_replies} answered by Speed Responder`,
    `- ${n.calls_booked} discovery calls booked · ${n.proposals_sent} proposals sent`,
    `- ${n.invoices_paid} invoices paid · ${money(n.cash_in)}`,
    ``,
    `## 2 · What went out`,
    `- ${n.posts_published} posts and reels published · ${n.creatives_made} client creatives made`,
    `- ${n.ads_launched} ads launched · ${n.ads_paused} losing ads paused · ${n.budgets_scaled} winners scaled`,
    `- ${n.reports_sent} client reports sent · ${n.tickets_answered} client tickets answered`,
    `- ${n.invoices_sent} invoices sent · ${n.reminders_sent} payment reminder${n.reminders_sent === 1 ? '' : 's'}`,
    ``,
    `## 3 · What needs your yes`,
    ...(s.interrupts.length
      ? s.interrupts.map((x, i) => `${i + 1}. **${x.title}**. ${x.detail} _(from ${x.owner})_`)
      : ['Nothing. The agents have it.']),
    ``,
    `## 4 · Watch list`,
    `- ${w.active_clients} active clients, ${w.onboarding} onboarding · MRR ${money(w.mrr)}`,
    `- Client ad spend managed this month: ${money(w.ad_spend_mtd)}`,
    `- Open invoices: ${w.ar_count} · ${money(w.ar_open)}`,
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
    fs.writeFileSync(p('morning-page.md'), renderMorningPage(s));
    console.log('\nwrote morning-page.md');
  }
}
