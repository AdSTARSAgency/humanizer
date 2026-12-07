# Guardrails: what interrupts the loop

Agents work alone **below** these lines. At or above them they stop, write a row to `records/approvals.csv` (status `pending`), and the item shows up under "What needs your yes" on the morning page. Numbers live in `config/limits.json`.

## The 8 interrupts

| Interrupt | Trigger | Who raises it |
|---|---|---|
| Ad spend hits your cap | A client's month-to-date spend ≥ `spend_cap_warn_pct` (90%) of their cap; auto-pause at `spend_cap_pause_pct` (100%). Also a failed ad-account payment or a disabled account | Budget Guard (`budget-guard`) |
| Ad makes a risky claim | A guarantee, health claim, before/after promise or personal-attribute line that breaks platform policy or `compliance.md` | Quality Check (`quality-check`) |
| Hot lead replies | Lead score ≥ `hot_lead_score` (80) and they replied | Speed Responder (`speed-responder`) |
| Angry client | A negative message, or client health < `churn_health_below` (50) | Escalation (`escalation`) |
| Invoice 30 days late | Past due ≥ `invoice_late_days` (30) | Reminder (`reminder`) |
| Weird payment | A partial, duplicate or unknown payment | Payment Matcher (`payment-matcher`) |
| Refund over your limit | A refund or credit ≥ `refund_limit` ($250) | Refund Desk (`refund-desk`) |
| Credits running low | A tool or AI-credit budget ≥ `credits_warn_pct` (85%) used this month | Expense Watcher (`expense-watcher`) |

## Also waits for you
- Proposals ≥ `proposal_limit` ($5,000/month): Proposal Writer (`proposal-writer`) preps, you sign off.
- A client's first launch: Media Buyer (`media-buyer`) builds it after Quality Check, you press go.
- A new tool or charge ≥ `new_expense_limit` ($100): Expense Watcher flags it.

## Always need a yes, whatever the amount
- Raising any client's budget or cap
- Publishing anything with a client's name or numbers
- Contracts, cancellations, price changes
- Anything legal, or anything an agent isn't sure about

## Never, even with a yes
- Threaten a client or a lead
- Run ads that break platform policy
- Share one client's data with another
- Pretend to be a human when someone sincerely asks
