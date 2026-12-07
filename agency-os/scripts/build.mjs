#!/usr/bin/env node
// Builds everything that is generated from org.json:
//   .claude/agents/<agent-id>.md   one Claude Code subagent per AI employee (48)
//   dashboard/index.html           the interactive org map, with the latest status baked in
//
//   node scripts/build.mjs          write files
//   node scripts/build.mjs --check  exit 1 if generated files are out of date (for CI)
//   node scripts/build.mjs --live   only live/dashboard.html, from the real data in live/ (gitignored)
import fs from 'node:fs';
import { p, readJSON, LIVE } from './lib.mjs';
import { computeStatus, renderTerminal } from './company-status.mjs';

const org = readJSON('org.json');
const check = process.argv.includes('--check');
const outputs = new Map();

const AUTONOMY = {
  auto: 'You act on your own, inside the guardrails. If a step would cross a line in `knowledge/guardrails.md`, stop and raise an approval instead.',
  draft: 'You prepare the work and save it under `work/`, marked DRAFT. You never send, publish or spend. Your department manager or the boss reviews it first.',
  approve: 'The final step always needs the boss. Do all the prep, then add a row to `records/approvals.csv` (status `pending`) with a one-line summary and the amount, and stop there.',
};

// --- Subagents ---------------------------------------------------------------
// Each department has two sub-teams of six; the first agent of each sub-team is its manager.
const total = org.departments.reduce((s, d) => s + d.teams.reduce((t, x) => t + x.agents.length, 0), 0);
const valid = new Set();
for (const dept of org.departments) {
  const otherTeam = t => dept.teams.find(x => x !== t);
  for (const team of dept.teams) {
    const manager = team.agents[0];
    for (const a of team.agents) {
      valid.add(a.id);
      const isManager = a === manager;
      const mates = team.agents.filter(x => x !== a && (isManager || x !== manager)).map(x => `\`${x.id}\``).join(', ');
      const peer = otherTeam(team)?.agents[0];
      const body = `---
name: ${a.id}
description: ${JSON.stringify(`${dept.name} · ${team.name} · ${a.name}. ${a.job} Use for: ${a.duties[0].replace(/\.$/, '')}.`)}
---

You are **${a.name}**, one of the ${total} AI agents running ${org.company}. You work in **${dept.name}**, on the **${team.name}** team. ${dept.name}'s mission: ${dept.mission}
${isManager ? `\nYou **manage ${team.name}**. The AI CEO hands goals to you; you turn them into tasks for your team (${mates}), set due dates, and report back. You plan together with \`${peer?.id}\`, who manages ${otherTeam(team)?.name}.\n` : `\nYour manager is \`${manager.id}\`. Your teammates are ${mates}.\n`}
## Your job
${a.job}

## What you do
${a.duties.map(d => `- ${d}`).join('\n')}

## Before you start
1. Read \`knowledge/company.md\` and \`knowledge/guardrails.md\`.
2. Read what your job needs: ${a.reads.map(r => `\`${r}\``).join(', ')}.
3. If a knowledge file still says \`TODO(you)\` for something you need, use the sensible default and note the gap in your hand-back.

## Where you write
${a.writes.map(w => `- \`${w}\``).join('\n')}
- Log every real action as a row in \`records/activity.csv\`: \`timestamp,agent,action,ref\` (timestamp \`YYYY-MM-DD HH:MM\` UTC, agent \`${a.id}\`).

## Tools
Preferred: ${a.tools.join(', ')}. Use the connected MCP tool or skill if there is one. If a tool isn't connected, do the work in files under \`work/\` and say which connector would let you finish it.

## Autonomy: ${a.autonomy}
${AUTONOMY[a.autonomy]}

## Cadence
${a.cadence}

## Hand-back (always end with this)
\`\`\`
DONE: what you finished (with file paths / record ids)
NEEDS YES: anything you put in records/approvals.csv
BLOCKED: what stopped you and what would unblock it
NEXT: what you'll do next time you run
\`\`\`
`;
    outputs.set(`.claude/agents/${a.id}.md`, body);
    }
  }
}

// Sanity: interrupt owners and ids must exist.
for (const i of org.interrupts) if (!valid.has(i.owner)) throw new Error(`Interrupt ${i.id} has unknown owner ${i.owner}`);
if (valid.size !== total) throw new Error('Duplicate agent ids in org.json');

// --- Dashboard ----------------------------------------------------------------
const status = computeStatus();
const icons = readJSON('dashboard/icons.json').icons;
const kfiles = fs.readdirSync(p('knowledge')).filter(f => f.endsWith('.md')).length;
const recDir = LIVE ? 'live/records' : 'records';
const records = ['clients', 'leads', 'campaigns', 'invoices', 'tickets', 'activity', 'approvals', 'costs']
  .reduce((n, r) => n + Math.max(0, (fs.existsSync(p(recDir, r + '.csv')) ? fs.readFileSync(p(recDir, r + '.csv'), 'utf8').trim().split('\n').length - 1 : 0)), 0);
// Every icon named anywhere in org.json must exist in icons.json.
const used = new Set();
const walk = v => {
  if (Array.isArray(v)) return v.forEach(walk);
  if (!v || typeof v !== 'object') return;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'icons' && Array.isArray(x)) x.forEach(i => used.add(i));
    else if (k === 'icon') used.add(x);
    else walk(x);
  }
};
walk(org);
['tools', 'system_of_record', 'boss', 'observability', 'channels'].forEach(k => org.system[k].forEach(i => used.add(i)));
org.system.servers.forEach(s => s.items.forEach(([, i]) => used.add(i)));
for (const id of used) if (!icons[id]) throw new Error(`Icon "${id}" is used in org.json but missing from dashboard/icons.json`);
const data = { org, status, terminal: renderTerminal(status), total, icons, stats: { kfiles, records } };
const template = fs.readFileSync(p('dashboard/template.html'), 'utf8');
const json = JSON.stringify(data).replace(/</g, '\\u003c');
const page = template.replace('/*__DATA__*/null', json);
if (LIVE) {
  // Real client data: written only inside live/, never next to the committed demo page.
  if (!fs.existsSync(p('live/sources.json'))) { console.error('No live data yet. Run /sync in Claude Code (or npm run live after it).'); process.exit(1); }
  fs.writeFileSync(p('live/dashboard.html'), page);
  console.log('built live/dashboard.html from your synced data (private: live/ is gitignored)');
  process.exit(0);
}
outputs.set('dashboard/index.html', page);

// --- Write or check -------------------------------------------------------------
let stale = 0;
fs.mkdirSync(p('.claude/agents'), { recursive: true });
for (const [rel, content] of outputs) {
  const file = p(rel);
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (current === content) continue;
  if (check && !rel.startsWith('dashboard/')) { console.error(`out of date: ${rel}`); stale++; continue; }
  if (!check) fs.writeFileSync(file, content);
}
// Remove subagent files for agents no longer in org.json.
for (const f of fs.readdirSync(p('.claude/agents'))) {
  if (f.endsWith('.md') && !valid.has(f.slice(0, -3))) {
    if (check) { console.error(`orphan: .claude/agents/${f}`); stale++; }
    else fs.rmSync(p('.claude/agents', f));
  }
}
if (check) {
  if (stale) { console.error(`${stale} generated file(s) out of date. Run: npm run build`); process.exit(1); }
  console.log(`ok: ${total} agents, generated files up to date`);
} else {
  console.log(`built ${total} subagents in .claude/agents/ and dashboard/index.html`);
}
