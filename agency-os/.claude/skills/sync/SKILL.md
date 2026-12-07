---
name: sync
description: Pulls real data from the boss's connected tools (Meta Ads, Google Ads, Instagram and Facebook via Windsor.ai, Gmail, Google Calendar, Higgsfield, QuickBooks or Stripe when connected) into the live system of record in live/, then rebuilds the live dashboard. Use before /morning, when the boss says "sync", "refresh the numbers", "pull real data", or when live/ is missing or older than today.
---

# /sync: real data into the system of record

The demo lives in `records/` and is committed. **Real data lives in `live/`, which is gitignored. This repository is public: never copy anything from `live/` into a tracked file, a commit, an issue or a PR.**

```
live/
├── inbox/<source>.json      # what each connector returned, normalized (you write these)
├── client-settings.csv      # the boss's numbers per client: retainer, cap, CPL target (ingest creates it)
├── records/*.csv            # the live system of record (ingest writes it)
├── sources.json             # which sources synced, when, and what's missing
├── morning-page.md          # npm run live:status
└── dashboard.html           # npm run live:build
```

## 1. Pull each source into `live/inbox/<source>.json`

Read-only. Never send, post, pause, edit or pay anything during a sync. Use whatever connector is available for a source; if none is, write the file with `"status": "not_connected"` (or `"needs_signin"`) and a one-line `note` saying what would connect it. Run the sources in parallel when you can.

Every inbox file has this shape. Include only the record types the source has.

```json
{
  "source": { "id": "meta", "name": "Meta Ads", "status": "connected", "synced_at": "2026-12-07T07:00:00Z", "note": "" },
  "currency": "EUR",
  "clients":   [{ "ext_id": "meta:123", "name": "Client name", "status": "active|paused|disabled", "start_date": "YYYY-MM-DD", "first_launch_done": "yes", "currency": "only if it differs from the file currency" }],
  "campaigns": [{ "client": "meta:123", "platform": "Meta", "campaign": "name", "status": "active|paused|account_disabled|payment_failed",
                  "mtd_spend": 0, "leads_mtd": 0, "cpl": 0, "roas": "", "frequency": "" }],
  "leads":     [{ "ext_id": "gmail:<thread id>", "created": "YYYY-MM-DD HH:MM", "name": "", "business": "", "niche": "", "source": "email|meta_lead_form|website|referral|outbound",
                  "score": 0, "stage": "new|contacted|call_booked|proposal_sent|won|lost", "next_step": "", "next_date": "" }],
  "tickets":   [{ "ext_id": "gmail:<thread id>", "created": "YYYY-MM-DD HH:MM", "client_name": "", "channel": "email", "subject": "", "status": "open|answered", "sentiment": "positive|neutral|negative" }],
  "activity":  [{ "timestamp": "YYYY-MM-DD HH:MM", "agent": "publisher", "action": "post_published", "ref": "instagram:<id>" }],
  "costs":     [{ "tool": "Higgsfield", "unit": "credits", "budget": 0, "used": 0, "days_left": 0, "fallback": "" }],
  "invoices":  [{ "id": "INV-1", "client_name": "", "issued": "YYYY-MM-DD", "due": "YYYY-MM-DD", "amount": 0, "status": "sent|paid|partial", "paid_date": "", "paid_amount": "" }]
}
```

Rules:
- Timestamps are UTC, `YYYY-MM-DD HH:MM`. Money is in the account currency, as plain numbers.
- Leave a field empty when the source doesn't say. **Never invent a number**, a name or a score you can't justify from the source.
- `clients.ext_id` is `<source>:<the source's own id>`; campaigns point at it with `client`. Leads, tickets and invoices name the client in `client_name`; ingest matches it to a client.
- Lead `score` (0-100): how ready they are to buy from the agency, judged from their own words: budget, urgency, fit with `knowledge/offer.md`. 80+ means "reply now".

### Where each record comes from
| Source file | Connector (first that works) | Records |
|---|---|---|
| `meta.json` | Meta Ads (`ads_get_ad_accounts`, `ads_get_ad_entities` at campaign level, `date_preset: this_month`) · else Supermetrics `FA` · else Windsor `facebook` | clients (one per ad account that spent this month or is ACTIVE), campaigns. A DISABLED account → a campaign row with status `account_disabled` |
| `google_ads.json` | Windsor `google_ads` · else Supermetrics `AW` | campaigns |
| `social.json` | Windsor `instagram`, `facebook_organic` | activity: `post_published` per post in the last 7 days |
| `gmail.json` | Gmail (`search_threads`, then `get_thread` for anything that looks like a lead or a client request) | leads (new inquiries to the agency), tickets (client requests), activity `lead_replied` |
| `calendar.json` | Google Calendar (`list_events`, past 7 and next 14 days) | activity `call_booked` only for sales calls with a prospect or client (other outside meetings: action `meeting`); move matching leads to `call_booked` |
| `higgsfield.json` | Higgsfield (`balance`, `transactions` for this month) | costs |
| `billing.json` | QuickBooks invoices · else Stripe | invoices |

## 2. Ingest, then status and dashboard
```bash
npm run live            # = ingest + status + dashboard, all inside live/
```
`scripts/ingest.mjs` merges the inbox into `live/records/`, keeps rows agents wrote themselves, and adds new clients to `live/client-settings.csv` with blank numbers.

## 3. Tell the boss
One short block:
- what synced (source, rows) and what didn't (with the fix: "QuickBooks needs you to sign in again in Claude's connector settings")
- clients with an empty monthly cap, retainer or CPL target in `live/client-settings.csv`: spend-cap and churn checks are off for them until it's filled in
- then the terminal summary from `npm run live`
