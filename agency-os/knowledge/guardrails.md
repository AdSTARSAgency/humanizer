# Guardrails: what interrupts the loop

Agents work alone **below** these lines. At or above them they stop, write a row to `records/approvals.csv` (status `pending`), and the item shows up under "What needs your yes" on the morning page. Numbers live in `config/limits.json`.

| Interrupt | Trigger | Who raises it |
|---|---|---|
| Hot lead replies | Lead score ≥ `hot_lead_score` (80) and they replied | Lead Capture / Speed Responder |
| Client spend near cap | Month-to-date spend ≥ `spend_cap_warn_pct` (90%) of client cap; auto-pause at 100% | Budget Guard |
| Ad account issue | Payment failed or account disabled | Budget Guard |
| Angry client / churn risk | Negative message, or health < `churn_health_below` (50) | Client Support / Check-Ins |
| Invoice 30 days late | Past due ≥ `invoice_late_days` (30) | Payment Reminder |
| Refund or credit | Any amount ≥ `refund_limit` ($250) | Billing Manager |
| Big proposal | Monthly value ≥ `proposal_limit` ($5,000) | Proposal Writer |
| First launch | First campaign ever for a client | Campaign Builder |
| New expense | New tool or charge ≥ `new_expense_limit` ($100) | Expense Watcher |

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
