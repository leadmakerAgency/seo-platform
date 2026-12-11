# Pricing page: what each client costs us

Status: **plan only, nothing built.** Written 11 December 2026.

The goal: one admin page that shows, clearly and without guesswork, how much the agency spends on
each client every month and on what: DataForSEO, Claude (Anthropic), Zernio accounts, paid
backlinks, and the fixed bills (hosting, database, email). Each number on the page must be one we
can stand behind, and each one should say where it comes from.

> Naming: "Pricing" usually means what clients pay *us*. This page is about what we pay, so the
> plan calls it **Costs** in the menu. You decide (D1).

---

## 1. What exists today (checked in the code and the database)

### Costs we already record, per call, with the client

| Service | Where | What's in it | Tied to a client? |
|---|---|---|---|
| DataForSEO | `dfs_calls` (written by `src/lib/dataforseo/client.ts`) | Every API call: `api` (serp_google, serp_bing, serp_maps, labs, google_ads, backlinks, appendix…), `endpoint`, `cost_usd` (DataForSEO's own figure), `ref` (the run id), time | Yes, `client_id`, except shared work (catalog checks, location lists) and free polling |
| Claude | `ai_calls` (written by `src/lib/ai/claude.ts`) | Every call: `feature` (e.g. `content.repurpose`, `ai_visibility.analyze`, `reports.narrative`), model, tokens, cache tokens, web searches, `cost_usd` | Yes, `client_id` |
| Paid backlinks | `backlink_submissions.cost_usd` / `cost_note` | Entered by hand when a link is bought | Yes |
| Run totals | `cost_usd` on `rank_runs`, `rank_scans`, `keyword_research_runs`, `backlink_runs`, `ai_search_runs`, `aiv_runs`, `backlink_strength_checks`… | A copy of the sum per run | Yes |

Spend so far (16 Nov – 11 Dec): DataForSEO about **$2.87**, Claude about **$0.14**. Small, because
there are only 4 clients and most are onboarding. About 10,800 DataForSEO rows are free
"is the task ready?" polls (`tasks_ready`, $0), which the page must leave out of counts.

### Budgets and balances that exist, spread over several pages

`dfs_settings` (one row) holds them all. Each is edited on its own module's settings page:
- **DataForSEO:** monthly budget, low-balance warning, last balance read (daily); card in
  `rankings/components/settings-view.tsx`.
- **Separate caps** for Backlinks, AI search, AI visibility, Claude (`ai_monthly_budget_usd`), plus
  runs-per-client limits. Guard functions: `dfs_backlinks_budget_problem`, `dfs_ai_budget_problem`,
  `dfs_ai_search_budget_problem`, `aiv_budget_problem`.
- **Anthropic credit:** `anthropic_credit_usd` is typed in by hand (no automatic read).

### What is not recorded anywhere

1. **Zernio.** Nothing about what Zernio charges is stored. Today: Market Beacon Report has 6
   accounts connected (Instagram, Facebook, LinkedIn, YouTube, **X**, TikTok), and South Africa SDR has
   Search Console. That's 7 accounts.
2. **Fixed monthly bills:** DigitalOcean (app hosting), Supabase (database), SendGrid (email), the
   domain, the GitHub App. These are not tied to a client.
3. **What we charge clients.** `client_month_plans.package` holds a package name, but no price, so
   there's no margin today.

### Problems found

| # | Problem | Effect | Fix (phase) |
|---|---|---|---|
| P1 | **Deleting a client erases the cost link.** `dfs_calls.client_id` and `ai_calls.client_id` are `ON DELETE SET NULL`. Stefan Novachki and Test Client were deleted on 9 December, and 8 of their paid calls now have no client, with `ref`s pointing at runs that no longer exist | A deleted client's past costs disappear into "shared", so last month's totals change after the fact | Phase 1: a second, permanent client column with no foreign key, kept after a delete. The 8 old rows can't be recovered and are labelled "From deleted clients" |
| P2 | **DataForSEO calls don't say which feature they were for.** Only `api` + `endpoint` + `ref` | "Rankings vs AI visibility vs Backlinks" can't be told apart reliably (the same SERP endpoint serves several features) | Phase 1: a `feature` column set by each caller, like `ai_calls.feature`; backfill old rows through `ref` |
| P3 | **Claude prices are a hand-kept table** (`PRICES` in `claude.ts`) | If Anthropic changes a price or a model is missing, costs are off without anyone noticing (an unknown model falls back to the default model's price) | Phase 0 checks every model in use against current prices; Phase 5 shows a warning when a call used a model missing from the table |
| P4 | **Budgets live on 4 different pages** | Hard to see total exposure in one place | The Costs page shows all of them together, each with a link to where it's changed (D5) |
| P5 | **X is connected for Market Beacon Report.** Zernio charges extra for X (posts $0.015, posts with a link $0.20, reads $0.005) from a prepaid balance | Hidden spend outside the per-account fee | Shown as its own line; Zernio's X spend vs limit is on the page |

---

## 2. Where each number comes from

### Zernio (researched in Zernio's docs, 11 December 2026)

- **Price per connected account, per month**, graduated: the first 2 are covered by a $12 monthly
  credit, accounts 3–10 are $6 each, 11–100 $3 each, 101+ $1 each. Charged **per day**
  (`monthly price × 1 ÷ days in the month`), counted once per UTC day. Billing starts the day an
  account connects and stops by the next UTC day after it's removed.
- Profiles are free. Each posting account counts once (a Facebook Page and its Instagram are 2).
  Google accounts "count once each". The pricing pages don't say clearly whether a **Search
  Console site** or a **WordPress site through Zernio** counts; Phase 0 confirms it from the live
  numbers.
- Metered extras: X calls (above), inbox messages above 10,000 a month, automations above 2,000
  runs. Some are paid from a prepaid balance.
- **The key part: Zernio's API reports spend per client.**
  `GET /v2/usage/spend?groupBy=profile&granularity=day&fromDate=…&toDate=…` returns billed spend
  in USD with each group carrying the profile's `externalId`, which **is our client id**. It also
  has `totals` per product, `lineItems`, and an `unattributed` part.
  - `GET /v2/usage` gives the billed account count and X spend vs limit.
  - `GET /v2/billing/credits` gives the remaining free credit.
  - `GET /v2/billing/invoices` gives the real invoices.
  - These are read-outs, included in the price (no cost to call).
- So we don't have to recalculate Zernio's ladder ourselves: we read Zernio's own split, once a
  day, and store it. With 7 accounts the published prices give roughly **$30 a month** after the
  credit; Phase 0 reads the real figure.

### DataForSEO
- Our own log (`dfs_calls.cost_usd`) is DataForSEO's charged amount per call, so it's exact per
  client.
- A daily balance read already exists. Phase 0 checks whether DataForSEO's account endpoint
  (`appendix/user_data`) also gives a spend total we can compare our log against. If our log and
  their total differ by more than a few cents in a month, the page says so.

### Claude (Anthropic)
- `ai_calls.cost_usd` is computed from tokens × our price table, including cache reads and writes,
  and web searches. It's exact if the table is right (P3).
- Anthropic's Admin API has an official cost report. It needs a separate **admin API key**, so it's
  optional (D6).

### Fixed bills
- Typed in by an admin once (name, amount a month, start and end month), since DigitalOcean,
  Supabase and SendGrid bills aren't read automatically in this plan. They're shown on their own,
  and optionally split across active clients (D3).

### Not counted (said on the page, so nobody assumes otherwise)
- Team time and salaries, card fees, taxes.

---

## 3. The page

Menu: **Costs** (agency section, next to Team). Admins only (D2).

### 3a. `/costs` (overview for one month, the current month by default)

The design stays calm, like the rest of the app: one month switcher, a few tiles, one table,
no colourful dashboards.

1. **Header:** the month switcher (Phoenix month, like the Overview), "Export CSV".
2. **Four tiles:** **This month** (total, with "on track for $X by month end"), **DataForSEO**,
   **Claude**, **Zernio**. Each has a small "vs last month" line. Fixed bills are a fifth tile only
   if any are entered.
3. **Clients table**, sorted by total. One row per client: Total · DataForSEO · Claude · Zernio ·
   Paid links · Share of fixed bills (if D3) · vs last month · (margin if D4).
   - Then grey rows: **Shared** (catalog checks and other work not tied to one client), **From
     deleted clients**, and **Not attributed by Zernio**.
   - The columns add up to the tiles exactly. A footer row shows the sums.
   - Deleted clients stay listed for the months they had costs, with a "Deleted" tag.
4. **Budgets & balances** (a quiet strip below the table):
   - every existing budget as a thin bar (spent / budget), with a "Change" link to its page;
   - the DataForSEO balance and when it was read;
   - the Anthropic credit (typed in), the Zernio free credit left, and the X spend vs its limit.
5. **Last 6 months:** one small stacked bar per month (DataForSEO / Claude / Zernio / fixed), with a
   hover tooltip and a table view.

### 3b. `/costs/[clientSlug]` (one client, one month)

- **Tiles:** total this month, "on track for", average of the last 3 months.
- **By area** (the main table): Rankings (checks, scan, research), AI visibility, Backlinks
  (discovery, AI search, strength checks, paid links), Content, Reviews, Reports, Social & Google
  accounts (Zernio). Each row shows the cost, the number of runs or calls, and a link to that page.
- **Zernio accounts:** platform, name, days billed this month, cost (from Zernio's daily split).
  X is marked "costs extra per post".
- **Most expensive runs this month** (top 10): what, when, cost, a link to the run.
- **Calls log** (collapsed): the raw DataForSEO and Claude rows, filterable, for checking.
- The client's Overview gets a small "Cost this month: $X" line for admins, linking here.

### 3c. Settings (on the Costs page, admins)
- **Fixed bills:** add, edit, end.
- How fixed bills are split (D3).
- Client monthly fees, if D4.

---

## 4. Database changes (from the next free migration number; at the time of writing the last is `0107`)

1. **Permanent client link (fixes P1):**
   - add `client_ref uuid` (no foreign key) to `dfs_calls` and `ai_calls`;
   - a `before insert` trigger copies `client_id` into it;
   - backfill existing rows.
   - Deleted clients are named through `deleted_clients.client_id`. Nothing else changes, and the
     existing `SET NULL` foreign key stays, so deleting still works.
2. **Feature on DataForSEO calls (fixes P2):**
   - add `dfs_calls.feature text` (e.g. `rankings.check`, `rankings.scan`, `rankings.research`,
     `aiv.run`, `backlinks.discovery`, `backlinks.ai_search`, `backlinks.strength`, `catalog.check`,
     `setup.locations`);
   - each caller passes it through `src/lib/dataforseo/client.ts`;
   - backfill from `ref` against the run tables, and from the endpoint where it's unambiguous; the
     rest are labelled `unknown`.
   - A small mapping (feature prefix → page area) lives in code, shared by DataForSEO and Claude.
3. **`vendor_costs`**: daily costs read from outside services.
   - Columns: `vendor` (`zernio`), `day`, `client_ref` (null = unattributed), `product` (accounts, x,
     inbox, …), `amount_usd`, `quantity`, `read_at`.
   - Unique on (vendor, day, client_ref, product), so reading the same day again overwrites it
     instead of doubling it.
4. **`fixed_costs`**: `name`, `amount_usd` (monthly), `starts_month`, `ends_month`,
   `split` (`even_active` | `none`), `note`.
5. **`client_fees`** (only if D4): `client_id`, `amount_usd` (monthly), `from_month`, `to_month`.
6. **Read functions** (security definer, admin only, one place for the sums):
   - `costs_month(p_month)` gives the per-client totals by service plus the shared, deleted and
     unattributed rows, and the tiles;
   - `costs_client_month(p_client, p_month)` gives the client totals by area, plus its accounts and
     its top runs;
   - `costs_history(p_months)` gives the 6-month bars;
   - `costs_forecast(p_month)` gives the pace so far plus the remaining days of Zernio accounts and
     the fixed bills.
   - All sums use the Phoenix month for our logs, and UTC days for Zernio, which is how Zernio bills.
     This is noted on the page.
7. **RLS:** every new table is admin read only. Writes go through RPCs or the service role (the
   Zernio sync). Existing tables are unchanged.
8. **Indexes:** `(client_ref, created_at)` on `dfs_calls` and `ai_calls`, and
   `(created_at) where cost_usd > 0`. This matters because the free polls are about 99% of
   `dfs_calls` rows.
9. **Tests:** rolled-back SQL tests.
   - Sums: totals match the raw rows, a deleted client keeps its costs, and free polls are left out.
   - Zernio reads: reading the same day twice doesn't double it.
   - Fixed bills: the split is even across active clients that month.
   - Access: a manager sees nothing.
   - Then `get_advisors` and regenerated types.

---

## 5. Background job

**Zernio costs, once a day.** Run inside the existing hourly `/api/cron/zernio-sync`, gated to one
run a day (as is done for the DataForSEO balance), so no new cron entry or token is needed.

1. Read `GET /v2/usage/spend?groupBy=profile&granularity=day&period=current` and store it in
   `vendor_costs`. On the 1st to 3rd of a month, also read `period=previous`, so last month's last
   days are final.
2. Read `/v2/usage` (account count, X spend vs limit) and `/v2/billing/credits`, and store them in
   the settings row for the balances strip.
3. If Zernio says `incomplete` or `supported: false`, keep the last good numbers and show "Zernio
   figures as of …".

It never calls anything that costs money. It reads only billing and usage read-outs.

**Warnings** (Phase 6, uses the existing notifications bell):
- the month is "on track" to pass the total of the budgets;
- one client costs more than twice its 3-month average;
- X spend appears;
- a Claude call used a model missing from the price table.

---

## 6. Build phases (each pushed only when you say "Push it")

| # | Phase | What it does | Done when |
|---|---|---|---|
| 0 | **Checks** (no code) | Call Zernio `/v2/usage`, `/v2/usage/spend?groupBy=profile` and `/v2/billing/credits` once (free read-outs) and confirm: the per-client split matches our client ids, Search Console counts as an account, and the day amounts. Check DataForSEO `user_data` for a spend total. Check every Claude model in `ai_calls` against current Anthropic prices | A short findings note added to this plan; prices fixed if wrong |
| 1 | **Data** | Permanent client link, DataForSEO `feature` + every caller passing it + backfill, `vendor_costs`, `fixed_costs`, read functions, indexes, tests, types | Tests pass; this month's totals equal the raw rows |
| 2 | **Zernio sync** | The daily read in `zernio-sync`, stored per client and day | Real Zernio figures stored for Market Beacon Report and South Africa SDR |
| 3 | **Costs page** | `/costs`: month switcher, tiles, clients table with the shared, deleted and unattributed rows, totals that add up, 6-month bars, CSV export, menu item (admins only) | Typecheck, lint, build; the numbers match the SQL |
| 4 | **Client page** | `/costs/[clientSlug]`: by area, Zernio accounts, top runs, calls log; "Cost this month" on the Overview for admins | Same checks |
| 5 | **Budgets, balances, fixed bills** | The budgets & balances strip with links; fixed bills settings and the split; missing-model price warning | Same checks |
| 6 | **Forecast & warnings** | "On track for", the notifications above | Forecast checked by hand for one month |
| 7 | **Optional extras** (only if you choose them) | Client fees and margin (D4); Anthropic cost report through an admin key (D6); per-client monthly caps that pause a client's paid runs (D7) | — |
| 8 | **Docs** | `docs/architecture.md`, `CLAUDE.md` rule: "every paid call must pass a client and a feature" | — |

Phases 1–3 alone already answer "what does each client cost us", for DataForSEO, Claude and Zernio.

---

## 7. Decisions for you (my recommendation first)

| # | Question | Recommendation |
|---|---|---|
| D1 | Menu name | **"Costs"** (clearer than "Pricing", which sounds like what clients pay). Or keep "Pricing" |
| D2 | Who can see it | **Admins only.** Or admins and managers |
| D3 | Fixed bills (hosting, database, email) | **Enter them and show them separately, with an optional even split across active clients** (a switch per bill) |
| D4 | Add what each client pays us, to show profit per client | **Yes, but later** (Phase 7), admin only |
| D5 | Budgets | **Show them all on Costs, read-only, with links** to where each one is changed today. Or move all budget settings onto Costs |
| D6 | Anthropic's official cost report (needs an Anthropic admin key added to DigitalOcean) | **Not now.** Our own log is exact if the price table is right, and Phase 0 checks it |
| D7 | A monthly cost cap per client that pauses that client's paid runs | **Later**, once there's a few months of real numbers |
| D8 | X for Market Beacon Report | Not a build decision: it's on the page either way. Worth knowing it's the only account that costs extra per post |

---

## 8. Built (11 December 2026)

Decisions taken: D1 "Costs", D2 admins only, D3 fixed bills with an optional even split, D4 later,
D5 read-only budgets with links, D6 no Anthropic admin key, D7 later.

What changed from the plan after Phase 0:

- **Zernio API v1, not v2.** `/v2/usage` doesn't exist; `GET /v1/usage` gives both the snapshot
  (cents) and, with `range=custom&groupBy=profile`, the per-client split (USD). The keys are only
  on DigitalOcean, so the first real read happens after deploy; the parser is forgiving and stores
  any error on the page.
- **DataForSEO feature from a trigger**, not caller changes: `dfs_calls.feature` comes from the
  run table the `ref` points at (`private.dfs_feature_for`), and old rows were backfilled.
- **Claude prices fixed:** cache reads for Opus 5.5 ($0.20) and Sonnet 5.5 ($0.10) aren't 10% of
  input; Fable 5.2 added. Unknown models are listed on the page.
- **No separate "From deleted clients" row.** Deleted clients keep their own row (from
  `client_ref`, named from `deleted_clients`). About 8 calls from before this change lost their
  client on 9 December and stay in Shared.
- **Client pages use the client id** (`/costs/[clientId]`) so deleted clients open too.
- Migrations: `0108_costs_kinds`, `0109_costs`, `0110_costs_budgets`.
