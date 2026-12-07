---
name: approve
description: The boss answers the "What needs your yes" list. Takes item numbers from today's morning page (e.g. "/approve 1 3", "/approve all", "no 2", "yes 4 but cap at $10k"), records each decision in records/approvals.csv, and hands the approved work back to the owning agent to finish. Use whenever the boss approves, rejects or changes a pending item.
---

# /approve: the boss says yes or no

## 1. Find the items
Read `morning-page.md`, section `## 3 · What needs your yes`. Numbers in the boss's message refer to that list. If morning-page.md is missing or older than today, run `npm run status` first and show the list instead of guessing.

## 2. Read the boss's answer
- `/approve 1 3` → yes to 1 and 3; the rest stay pending.
- `/approve all` → yes to everything listed.
- `no 2` or `reject 2` → no.
- A condition ("yes 6 but cap at $13k", "call them first") → yes with that condition. Pass it to the agent word for word.
- If an answer is unclear, ask once. Never assume a yes.

## 3. Record each decision
For items that came from `records/approvals.csv`, set `status` to `approved` or `rejected` and add the condition to the summary in brackets. For items raised by the status script (hot lead, spend cap, risky claim, angry client, late invoice, weird payment, refund, credits low), add a new row to `records/approvals.csv` with the decision so there's a record: `id` = next `A###`, `created` = now (UTC, `YYYY-MM-DD HH:MM`), `agent` = owner, `type`, `summary`, `amount`, `status`.

## 4. Hand the work back
For each **approved** item, launch the owner agent (the `from …` agent on the morning page, an id in `.claude/agents/`) with:

> The boss approved: <item>. Condition: <condition or none>. Finish it now and hand back.

For each **rejected** item, tell the owner agent to close it out (e.g. Proposal Writer revises or drops the proposal; Refund Desk tells the client the credit can't be issued, politely, as a draft for the boss).

Rules that hold even with a yes: everything in "Never, even with a yes" in `knowledge/guardrails.md`.

## 5. Confirm
Reply with one line per item: `1 ✓ Sarah K.: Call Booker booking for 10:30 today` / `2 ✗ ...` / `4 ⏸ still pending`. Add any BLOCKED lines from the agents' hand-backs.
