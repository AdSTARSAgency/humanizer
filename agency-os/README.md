# AdStars Agency OS: 40 AI agents, one human boss

An ad agency run by AI agents on Claude Code. It's modeled on the "40 AI agents running a zero-human company" system: an **AI CEO** (The Brain) sits on a **knowledge layer** and a **system of record**, and runs four departments of ten agents each. You read one page at 7:00 and say yes or no to the few things that cross a guardrail.

```mermaid
flowchart TD
  K["Knowledge layer<br/>/company /brand /offer /sales<br/>/operations /finance /compliance /reporting"] --> B
  R["System of record<br/>clients · leads · campaigns · invoices · tickets"] --> B
  Y["The boss (you)"] -. "yes / no" .-> B
  B["The Brain · AI CEO<br/>weekly goals · strategy · what matters today<br/>hands out work · the numbers"]
  B --> CMO["AI CMO · 10 agents<br/>agency growth"]
  B --> CRO["AI CRO · 10 agents<br/>sales & client success"]
  B --> COO["AI COO · 10 agents<br/>campaign delivery"]
  B --> CFO["AI CFO · 10 agents<br/>billing & finance"]
  CMO & CRO & COO & CFO --> I{"Crosses a guardrail?"}
  I -- no --> A["Agents act + log to activity.csv"]
  I -- yes --> M["morning-page.md<br/>'What needs your yes'"] --> Y
```

## Try it in 1 minute

```bash
cd agency-os
npm run demo          # seeds fictional clients/leads, prints the morning status, rebuilds the map
open dashboard/index.html   # the interactive org map (or just double-click it)
```

```
$ company status --morning
leads captured       38
calls booked          6
invoices paid         4
tickets answered     31
waiting on you       11
morning-page.md    7:00
```

Then, in Claude Code:

```bash
claude
/morning        # CEO reads the numbers, writes today's plan, hands out tasks
/approve 1 3    # you say yes; the owning agents finish the work
/agency-ceo     # Mondays: weekly goals and department plans
```

## The 40 agents

| AI CMO: agency growth | AI CRO: sales & client success | AI COO: campaign delivery | AI CFO: billing & finance |
|---|---|---|---|
| Content Manager *(mgr)* | Sales Manager *(mgr)* | Delivery Manager *(mgr)* | Billing Manager *(mgr)* |
| Trend Researcher | Prospector | Campaign Strategist | Invoicer |
| Writer | Speed Responder | Ad Copywriter | Payment Reminder |
| Video Maker | Audit Builder | Creative Producer | Payment Matcher |
| Publisher | Call Booker | Campaign Builder | Ad Spend Reconciler |
| Case Study Builder | Proposal Writer | Media Buyer | Bookkeeper |
| SEO & AI Visibility | Follow-Up | Budget Guard | Expense Watcher |
| Agency Ads Manager | Onboarding | QA & Brand Check | Client Profitability |
| Lead Magnet Maker | Check-Ins & Upsell | Report Builder | Cash Forecaster |
| Lead Capture | Reviews, Referrals & Win-Back | Client Support | Morning Reporter |

Each agent has a job, duties, the files it reads and writes, preferred tools, a cadence, and an **autonomy level**:
- **auto** acts alone inside the guardrails (29 agents)
- **draft** prepares work for review, never sends or spends (8)
- **needs yes**: the final step waits for you (3: Case Study Builder, Proposal Writer, Campaign Builder)

All of it lives in [`org.json`](org.json). `npm run build` turns it into 40 Claude Code subagents in `.claude/agents/` and the dashboard.

## What interrupts the loop

Agents work alone below these lines ([`config/limits.json`](config/limits.json)). At or above them, the item goes on your morning page:

- Hot lead replies (score ≥ 80)
- Client ad spend ≥ 90% of their monthly cap (auto-pause at 100%)
- Ad account disabled or payment failed
- Angry client or churn risk (health < 50)
- Invoice 30+ days late
- Refund or credit ≥ $250
- Proposal ≥ $5,000/month
- First launch for a new client

Full rules, including what agents never do even with a yes: [`knowledge/guardrails.md`](knowledge/guardrails.md).

## Going live

1. **Fill in the knowledge layer.** Search `knowledge/` for `TODO(you)`: goals, prices, brand colors, target niches, your accountant. 20 minutes, once.
2. **Set your limits** in `config/limits.json`.
3. **Connect the tools** in Claude (Settings → Connectors): Meta Ads, Google Ads, Gmail, Google Calendar, Google Sheets, your CRM, QuickBooks/Stripe, Canva, Higgsfield, Slack. Agents use whatever is connected and tell you what's missing.
4. **Replace the demo records** in `records/` with your real clients, campaigns and invoices (same columns), or have the agents fill them from the connectors on their first run. Keep this repository **private** once it holds real client data.
5. **Schedule the morning run.** In a Claude Code cloud session, ask Claude to "schedule /morning go every weekday at 6:55". Or use cron on a machine you control:
   ```
   55 6 * * 1-5  cd /path/to/agency-os && claude -p "/morning go"
   ```
6. **Start narrow.** Turn on one department first (CRO is where the money is), watch a week of morning pages, then add the next.

## Files

```
agency-os/
├── org.json                 # the org chart: single source of truth
├── CLAUDE.md                # tells Claude Code it's the AI CEO here
├── knowledge/               # the knowledge layer + guardrails
├── config/limits.json       # guardrail numbers
├── records/*.csv            # system of record (demo data included)
├── scripts/
│   ├── company-status.mjs   # company status --morning → morning-page.md
│   ├── build.mjs            # org.json → .claude/agents/*.md + dashboard
│   └── seed-demo.mjs        # fictional demo data dated to today
├── .claude/agents/          # 40 generated subagents
├── .claude/skills/          # /morning, /approve, /agency-ceo, humanizer
├── dashboard/               # interactive org map (template + built page)
└── work/                    # what the agents produce
```

## Changing the org

Add, remove or rename an agent in `org.json`, change its duties or autonomy, then:

```bash
npm run build   # regenerates subagents and the dashboard
npm run check   # CI-friendly: fails if generated files are stale
```

No dependencies beyond Node 18+.

## Honest limits

- The agents are as good as the connectors you give them. Without Meta Ads connected, the Media Buyer writes recommendations to `work/` instead of changing bids.
- "Zero human" is a direction, not a switch. Keep the approval list, read the morning page, and look at what goes out to clients in the first weeks.
- The demo numbers are made up. Nothing on the dashboard is a real client or a real result.
