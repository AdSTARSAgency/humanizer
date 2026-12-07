#!/usr/bin/env node
// Writes realistic DEMO records (fictional clients and leads) dated relative to the run date,
// so `npm run demo` always shows a live-looking morning. Replace with real data when you go live.
import { writeRecords, runDate, iso, isoDate, DAY } from './lib.mjs';

const today = runDate();               // 00:00 UTC of the run day
const at = (daysAgo, hh, mm = 0) => new Date(today.getTime() - daysAgo * DAY + (hh * 60 + mm) * 60000);

let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = a => a[Math.floor(rnd() * a.length)];
const between = (a, b) => Math.round(a + rnd() * (b - a));

// --- Clients (fictional) ---------------------------------------------------
const clients = [
  ['C01', 'Brightsmile Dental', 'dental', 'active', 2500, 0, 6000, 88, 210],
  ['C02', 'Glow Med Spa', 'med spa', 'active', 3000, 10, 12000, 92, 340],
  ['C03', 'Northline Kitchens', 'home remodeling', 'active', 3500, 0, 9000, 74, 150],
  ['C04', 'Summit Roofing', 'roofing', 'active', 2500, 0, 8000, 81, 400],
  ['C05', 'Peak Performance Gym', 'fitness', 'active', 1800, 0, 3000, 46, 95],
  ['C06', 'Luna Skincare', 'e-commerce', 'active', 2000, 8, 25000, 90, 280],
  ['C07', 'Casa Verde Restaurant', 'restaurant', 'active', 1500, 0, 2000, 72, 60],
  ['C08', 'Harbor Law Group', 'legal', 'active', 4000, 0, 10000, 84, 500],
  ['C09', 'CoolAir HVAC', 'hvac', 'active', 2500, 0, 7000, 77, 120],
  ['C10', 'SunPath Solar', 'solar', 'onboarding', 3500, 0, 15000, 80, 3],
  ['C11', 'Elevate Coaching', 'coaching', 'active', 2200, 0, 5000, 61, 45],
  ['C12', 'Urban Nest Realty', 'real estate', 'churned', 2000, 0, 4000, 0, 300],
].map(([id, name, niche, status, retainer, pct, cap, health, ageDays]) => ({
  id, name, niche, status, retainer, pct_of_spend: pct, monthly_cap: cap, health,
  start_date: isoDate(at(ageDays, 0)), first_launch_done: status === 'onboarding' ? 'no' : 'yes',
}));
writeRecords('clients', clients);

// --- Campaigns (month-to-date) ---------------------------------------------
const dayOfMonth = today.getUTCDate();
const monthShare = Math.min(1, dayOfMonth / 30);
const campaigns = [];
let cid = 1;
for (const c of clients.filter(c => c.status === 'active')) {
  const platforms = c.niche === 'e-commerce' ? ['Meta', 'Google', 'TikTok'] : ['Meta', 'Google'];
  // Pace most clients normally; push two of them close to their cap.
  const pace = c.id === 'C02' ? 0.93 : Math.min(0.85, monthShare * (0.85 + rnd() * 0.25));
  const total = c.monthly_cap * pace;
  platforms.forEach((pl, i) => {
    const spend = Math.round(total * (i === 0 ? 0.6 : 0.4 / (platforms.length - 1)));
    const target = c.niche === 'e-commerce' ? 0 : between(25, 90);
    const leads = target ? Math.max(1, Math.round(spend / (target * (0.7 + rnd() * 0.7)))) : 0;
    campaigns.push({
      id: `K${String(cid++).padStart(3, '0')}`, client_id: c.id, platform: pl,
      campaign: `${c.name.split(' ')[0]} · ${pl === 'Google' ? 'Search' : 'Lead Gen'}`,
      status: 'active',
      mtd_spend: spend, leads_mtd: leads,
      cpl_target: target, cpl: leads ? Math.round(spend / leads) : '',
      roas: c.niche === 'e-commerce' ? (2 + rnd() * 2.5).toFixed(2) : '',
      frequency: (1.2 + rnd() * 2.6).toFixed(1),
    });
  });
}
writeRecords('campaigns', campaigns);

// --- Leads -----------------------------------------------------------------
const first = ['Sarah', 'Mike', 'Priya', 'James', 'Ana', 'Tom', 'Lena', 'Omar', 'Grace', 'Diego', 'Kate', 'Raj', 'Nina', 'Ben', 'Zoe', 'Luis'];
const biz = ['Dental Studio', 'Med Spa', 'Roofing Co', 'Fitness Club', 'Remodeling', 'Law Office', 'Realty', 'HVAC Pros', 'Bakery', 'Auto Detailing', 'Pet Grooming', 'Chiropractic'];
const towns = ['Austin', 'Miami', 'Denver', 'Tampa', 'Phoenix', 'Dallas', 'Orlando', 'Atlanta'];
const leads = [];
let lid = 1;
const addLead = (daysAgo, hh, source, scoreRange, stage) => {
  const name = pick(first), b = `${pick(towns)} ${pick(biz)}`;
  leads.push({
    id: `L${String(lid++).padStart(4, '0')}`, created: iso(at(daysAgo, hh, between(0, 59))),
    name, business: b, niche: b.split(' ').slice(1).join(' ').toLowerCase(), source,
    score: between(...scoreRange), stage, next_step: '', next_date: '',
  });
};
// Older pipeline.
for (let d = 20; d >= 2; d--) for (let k = 0; k < 3; k++) addLead(d, between(8, 20), pick(['meta_lead_form', 'website', 'instagram_dm', 'outbound', 'referral']), [30, 85], pick(['contacted', 'call_booked', 'proposal_sent', 'won', 'lost', 'lost']));
// Last 24h: 20 outbound prospects + 16 inbound (+2 hot ones below).
for (let k = 0; k < 20; k++) addLead(k < 12 ? 1 : 0, k < 12 ? between(8, 22) : between(0, 6), 'outbound', [40, 75], 'new');
for (let k = 0; k < 16; k++) addLead(k < 11 ? 1 : 0, k < 11 ? between(8, 23) : between(0, 6), pick(['meta_lead_form', 'website', 'instagram_dm', 'tiktok_dm']), [35, 78], pick(['new', 'contacted']));
// Three hot ones that replied overnight.
leads.push(
  { id: `L${String(lid++).padStart(4, '0')}`, created: iso(at(0, 1, 12)), name: 'Sarah K.', business: 'Austin Smile Center', niche: 'dental', source: 'instagram_dm', score: 91, stage: 'contacted', next_step: 'Replied: "Can you start next week? Budget ~$8k/mo"', next_date: isoDate(today) },
  { id: `L${String(lid++).padStart(4, '0')}`, created: iso(at(0, 3, 40)), name: 'Mike R.', business: 'Tampa Roof Masters', niche: 'roofing', source: 'meta_lead_form', score: 74, stage: 'call_booked', next_step: 'Call booked Thu 10:00', next_date: isoDate(today) },
);
writeRecords('leads', leads);

// --- Invoices --------------------------------------------------------------
const invoices = [];
let inv = 1040;
const addInv = (client, issuedDaysAgo, amount, status, paidDaysAgo, paidHour = 10, paidAmount) => {
  const issued = at(issuedDaysAgo, 9);
  invoices.push({
    id: `INV-${inv++}`, client_id: client, issued: isoDate(issued), due: isoDate(new Date(issued.getTime() + 14 * DAY)),
    amount, status, paid_date: status === 'sent' ? '' : iso(at(paidDaysAgo, paidHour, between(0, 59))),
    paid_amount: status === 'paid' ? amount : status === 'partial' ? paidAmount : 0,
  });
};
for (const c of clients.filter(c => c.status !== 'churned')) addInv(c.id, 37, c.retainer, 'paid', between(20, 30));
addInv('C01', 8, 2500, 'paid', 1, 14);
addInv('C02', 8, 4140, 'paid', 1, 16);
addInv('C04', 8, 2500, 'paid', 0, 2);
addInv('C08', 8, 4000, 'paid', 1, 11);
addInv('C03', 8, 3500, 'partial', 0, 4, 2000);  // paid part of it -> weird payment
addInv('C06', 8, 3780, 'sent');
addInv('C09', 8, 2500, 'sent');
addInv('C11', 44, 2200, 'sent');  // 30 days past due -> interrupt
addInv('C05', 22, 1800, 'sent');  // 8 days overdue -> reminder agent handles it
writeRecords('invoices', invoices);

// --- Tickets ---------------------------------------------------------------
const subjects = ['Can we add a Mother\'s Day offer?', 'Where is this week\'s report?', 'New photos for ads', 'Lead quality question', 'Change landing page phone number', 'Pause ads over the holiday', 'How many leads this week?', 'Invoice copy please', 'Approve new creatives', 'Add my manager to Slack'];
const tickets = [];
let tid = 2100;
for (let k = 0; k < 31; k++) {
  tickets.push({
    id: `T${tid++}`, created: iso(at(k < 22 ? 1 : 0, k < 22 ? between(8, 23) : between(0, 6), between(0, 59))),
    client_id: pick(clients.slice(0, 11)).id, channel: pick(['slack', 'whatsapp', 'email']),
    subject: pick(subjects), status: 'answered', sentiment: 'neutral',
  });
}
tickets.push({ id: `T${tid++}`, created: iso(at(0, 5, 20)), client_id: 'C05', channel: 'whatsapp', subject: 'Leads are junk this month. Thinking of cancelling.', status: 'escalated', sentiment: 'negative' });
writeRecords('tickets', tickets);

// --- Activity log (what the agents did) -----------------------------------
const act = [];
const log = (agent, action, ref, n = 1, from = 1) => {
  for (let k = 0; k < n; k++) {
    const yesterday = from && rnd() < 0.7;   // inside the 07:00 -> 07:00 window either way
    act.push({ timestamp: iso(at(yesterday ? 1 : 0, yesterday ? between(8, 23) : between(0, 6), between(0, 59))), agent, action, ref });
  }
};
log('publisher', 'post_published', 'instagram/linkedin/tiktok', 7);
log('ad-creative', 'creative_made', 'client creatives', 18);
log('media-buyer', 'ad_launched', 'client campaigns', 5);
log('media-buyer', 'ad_paused', 'CPA above 1.5x target', 9);
log('media-buyer', 'budget_scaled', 'winners +15%', 4);
log('call-booker', 'call_booked', 'discovery calls', 6);
log('proposal-writer', 'proposal_sent', 'proposals', 3);
log('speed-responder', 'lead_replied', 'avg 2m 40s', 18);
log('success-manager', 'report_sent', 'weekly client reports', 11);
log('invoicer', 'invoice_sent', 'invoices', 2);
log('reminder', 'reminder_sent', 'invoices', 3);
for (const t of tickets.filter(t => t.status === 'answered')) act.push({ timestamp: t.created, agent: 'chat-agent', action: 'ticket_answered', ref: t.id });
act.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
writeRecords('activity', act);

// --- Approvals waiting on the boss ----------------------------------------
writeRecords('approvals', [
  { id: 'A302', created: iso(at(0, 2, 30)), agent: 'quality-check', dept: 'coo', type: 'risky-claim', summary: 'Glow Med Spa: new ad says "guaranteed results in one session"', amount: '', detail: 'Quality Check blocked it (Meta health policy). Approve the rewrite: "See results from your first session".', status: 'pending' },
  { id: 'A303', created: iso(at(1, 15, 10)), agent: 'refund-desk', dept: 'cfo', type: 'refund', summary: 'Casa Verde: credit for 3 days of paused ads', amount: 300, detail: '', status: 'pending' },
  { id: 'A299', created: iso(at(3, 10, 0)), agent: 'content-manager', dept: 'cmo', type: 'publish', summary: 'Glow Med Spa case study (client approved in writing)', amount: '', detail: '', status: 'approved' },
], ['id', 'created', 'agent', 'dept', 'type', 'summary', 'amount', 'detail', 'status']);

// --- Tool and AI-credit budgets (Expense Watcher) --------------------------
const daysLeft = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate() - today.getUTCDate();
writeRecords('costs', [
  { tool: 'Higgsfield', unit: 'credits', budget: 6000, used: 5520, days_left: daysLeft, fallback: 'move static ads to Canva until the 1st' },
  { tool: 'ElevenLabs', unit: 'characters', budget: 500000, used: 310000, days_left: daysLeft, fallback: 'use text-only reels' },
  { tool: 'Claude', unit: 'usage budget', budget: 1200, used: 640, days_left: daysLeft, fallback: 'pause outbound research' },
  { tool: 'Twilio', unit: 'budget', budget: 400, used: 188, days_left: daysLeft, fallback: 'switch callbacks to email' },
]);

console.log(`Seeded demo records for ${isoDate(today)} (fictional data) -> records/*.csv`);
