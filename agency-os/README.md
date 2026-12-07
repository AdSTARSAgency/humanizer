# AdStars Agency OS: 48 AI agents, one human boss

An ad agency run by AI agents on Claude Code. It follows the "AI agents running a zero-human company" layout: an **AI CEO** (The Brain) sits on a **knowledge layer** and a **system of record**, and runs four departments (CMO, CRO, COO, CFO) of twelve agents each, in two sub-teams of six. You read one page at 7:00 and say yes or no to the few things that cross a guardrail.

```mermaid
flowchart TD
  K["Knowledge layer<br/>/company /brand /offer /sales<br/>/operations /finance /compliance /reporting"] --> B
  R["System of record<br/>clients · leads · campaigns · invoices · tickets · costs"] --> B
  Y["The boss (you)"] -. "yes / no" .-> B
  B["The Brain · AI CEO<br/>weekly goals · strategy · what matters today<br/>hands out work · the numbers"]
  B --> CMO["AI CMO · 12 agents<br/>Content & Brand + Ads & Growth"]
  B --> CRO["AI CRO · 12 agents<br/>Sales & Outreach + Client Success"]
  B --> COO["AI COO · 12 agents<br/>Delivery & Operations + Client Support"]
  B --> CFO["AI CFO · 12 agents<br/>Billing & Collections + Finance & Analytics"]
  CMO & CRO & COO & CFO --> I{"Crosses a guardrail?"}
  I -- no --> A["Agents act + log to activity.csv"]
  I -- yes --> M["morning-page.md<br/>'What needs your yes'"] --> Y
```

## Try it in 1 minute

```bash
cd agency-os
npm run demo          # seeds fictional clients/leads, prints the morning status, rebuilds the map
open dashboard/index.html   # the org poster + module walkthrough (or just double-click it)
```

```
$ company status --morning
leads captured       38
calls booked          6
invoices paid         4
tickets answered     31
waiting on you        8
morning-page.md    7:00
```

Then, in Claude Code:

```bash
claude
/morning        # CEO reads the numbers, writes today's plan, hands out tasks
/approve 1 3    # you say yes; the owning agents finish the work
/agency-ceo     # Mondays: weekly goals and department plans
```

## The 48 agents

Four departments, twelve agents each, in two sub-teams of six. The first agent in each sub-team is its manager.

| AI CMO | AI CRO | AI COO | AI CFO |
|---|---|---|---|
| **Content & Brand** | **Sales & Outreach** | **Delivery & Operations** | **Billing & Collections** |
| Content Manager *(mgr)* | Sales Manager *(mgr)* | Operations Manager *(mgr)* | Billing Manager *(mgr)* |
| Trend Researcher | Speed Responder | Job Starter | Invoicer |
| Writer | Call Booker | Project Tracker | Reminder |
| Video Maker *(draft)* | Voice Agent | Vendor Coordinator *(draft)* | Payment Matcher |
| Voiceover | Follow-Up | Quality Check | Refund Desk *(yes)* |
| Publisher | Proposal Writer *(yes)* | SOP Writer | Subscriptions |
| **Ads & Growth** | **Client Success** | **Client Support** | **Finance & Analytics** |
| Growth Manager *(mgr)* | Success Manager *(mgr)* | Support Manager *(mgr)* | Finance Manager *(mgr, draft)* |
| Ad Writer | Onboarding | Chat Agent | Bookkeeper |
| Ad Creative | Check-Ins *(draft)* | Phone Support | Expense Watcher |
| Media Buyer | Upsell Spotter *(draft)* | Ticket Router | Cash Forecaster |
| Budget Guard | Review Requester | Help Center | Tax Prep *(draft)* |
| Lead Capture | Win-Back | Escalation *(yes)* | Morning Reporter |

Each agent has a job, duties, the files it reads and writes, preferred tools, a cadence, and an **autonomy level**:
- **auto** acts alone inside the guardrails (39 agents)
- **draft** prepares work for review, never sends or spends (6)
- **needs yes**: the final step waits for you (3: Proposal Writer, Escalation, Refund Desk)

All of it lives in [`org.json`](org.json). `npm run build` turns it into 48 Claude Code subagents in `.claude/agents/` and the dashboard.

## What interrupts the loop

Agents work alone below these lines ([`config/limits.json`](config/limits.json)). At or above them, the item goes on your morning page:

| Interrupt | Raised by |
|---|---|
| Ad spend hits your cap (90% of a client's monthly cap; auto-pause at 100%) | Budget Guard |
| Ad makes a risky claim (guarantees, health claims, policy breaks) | Quality Check |
| Hot lead replies (score ≥ 80) | Speed Responder |
| Angry client (negative message or health < 50) | Escalation |
| Invoice 30 days late | Reminder |
| Weird payment (partial, duplicate or unknown) | Payment Matcher |
| Refund over your limit (≥ $250) | Refund Desk |
| Credits running low (a tool budget ≥ 85% used) | Expense Watcher |

Proposals of $5,000/month or more and a client's first launch also wait for you. Full rules, including what agents never do even with a yes: [`knowledge/guardrails.md`](knowledge/guardrails.md).

## Going live: connect your real data

Real data never touches `records/` or git. `/sync` pulls it from your connected tools into `live/`, which is gitignored (this repository is public).

```bash
claude
/sync            # pulls each source into live/inbox/, then runs npm run live
```

| Source | Connector | Becomes |
|---|---|---|
| Meta Ads | Meta Ads connector | clients (one per ad account), campaigns, spend, leads, CPL, disabled accounts |
| Google Ads | Windsor.ai or Supermetrics | campaigns |
| Instagram, Facebook | Meta Ads connector, Windsor.ai | posts published |
| Gmail | Gmail | new leads (scored), client tickets, replies |
| Google Calendar | Google Calendar | calls booked |
| Higgsfield | Higgsfield | credits used this month |
| Invoices | QuickBooks or Stripe | invoices, payments, late and partial payments |

A source that isn't connected shows up red on the dashboard with the fix, and its numbers show a dash, never a made-up zero.

Then:
1. **Fill in `live/client-settings.csv`**: retainer, monthly cap, CPL target and niche per client. No connector knows these, and the spend-cap and churn checks stay off for a client until they're set. Mark ad accounts that aren't clients `ignore`.
2. **Fill in the knowledge layer.** Search `knowledge/` for `TODO(you)`: goals, prices, brand colors, target niches, your accountant.
3. **Set your limits** in `config/limits.json`.
4. **Run the morning** on real data: `/sync`, then `/morning`. In a Claude Code cloud session you can ask Claude to "schedule /sync and /morning every weekday at 6:55".
5. **Start narrow.** Turn on one department first (CRO is where the money is), watch a week of morning pages, then add the next.

```
live/                        # gitignored: real data only
├── inbox/<source>.json      # what each connector returned
├── client-settings.csv      # your numbers per client
├── records/*.csv            # the live system of record
├── sources.json             # what synced, when, what's missing
├── morning-page.md
└── dashboard.html           # the same page, with your data
```

## Files

```
agency-os/
├── org.json                 # the org chart: single source of truth
├── CLAUDE.md                # tells Claude Code it's the AI CEO here
├── knowledge/               # the knowledge layer + guardrails
├── config/limits.json       # guardrail numbers
├── records/*.csv            # system of record: fictional demo data
├── live/                    # your real data (gitignored, created by /sync)
├── scripts/
│   ├── company-status.mjs   # company status --morning → morning-page.md
│   ├── build.mjs            # org.json → .claude/agents/*.md + dashboard
│   ├── seed-demo.mjs        # fictional demo data dated to today
│   ├── ingest.mjs           # live/inbox → live/records (after /sync)
│   └── make-icons.cjs       # rebuilds dashboard/icons.json from Simple Icons
├── .claude/agents/          # 48 generated subagents
├── .claude/skills/          # /sync, /morning, /approve, /agency-ceo, humanizer
├── dashboard/               # the poster + module scenes (template, icons.json, built page)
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
- Brand logos on the dashboard come from [Simple Icons](https://simpleicons.org) (CC0); brands it doesn't carry are shown as letter tiles. Logos show which tool an agent prefers, not a partnership.
