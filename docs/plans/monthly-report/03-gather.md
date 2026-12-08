# Phase 2 · Gathering the month

The report freezes one month into `client_reports.data` (type `ReportData` in
`src/features/reports/types.ts`, version 1). `gatherReport(db, clientId, month)` in
`src/features/reports/gather/` reads every section with the service client, because it runs in
the background job.

## Rules

- **One failing source never fails the report.** Each section is wrapped: on an error it keeps
  its empty shape with `state: "failed"` and the reason in `note`. Only the client itself must
  load.
- **Every section has a state:** `ok`, `no_data`, `not_connected`, `not_tracked` or `failed`.
  `note` is for the team only and never reaches the client or the PDF.
- **Month edges are Phoenix time** (`monthRange` in `gather/shared.ts`: the 1st at 07:00 UTC,
  since Phoenix has no daylight saving).
- **Outside text stays data.** Search terms, queries, page URLs and site names are rendered only
  as text and fenced with `untrusted()` when they go to Claude.

## Sections and sources

| Section | File | Source |
|---|---|---|
| Client (cover) | `stored.ts` `gatherClient` | `clients`, business profile city and region, "Month N" from `started_on`, the owner as account manager |
| Website rankings | `rankings.ts` | Full, finished `rank_checks`. **End** = the last check in the month. **Start** = the last check before the month, else the first in it. Bands (1–3, 4–10, 11–20, 21–50, 51–100, not ranked), average position, map pack and AI Overview counts per engine. Up to 60 keywords with volume (local Google Ads volume, else national Labs volume) |
| Google Business Profile | `google.ts` `gatherGbp` | Zernio performance (`gbpPerformance`, this month and last), search terms, weekly calls and views. Google posts from `content_post_targets`. Map pack keywords come from rankings |
| AI answers | `ai.ts` | `aiv_overview`, `aiv_matrix` by model, `aiv_prompt_table`, `aiv_sources_domains`, fixes done in `aiv_actions`. No project → `not_connected` |
| Traffic and leads | `google.ts` `gatherTraffic` | Zernio Search Console: daily rows for this month and last, top pages and queries, weekly clicks. A note when Google's data isn't final yet. Visits and form leads are `not_tracked` until Google Analytics |
| Backlinks | `stored.ts` | `backlink_submissions` live or submitted in the month, against the month's target |
| Content | `stored.ts` | Articles published in the month, with the target keyword's end position (rankings) and the page's clicks (Search Console), matched by URL |
| Social | `stored.ts` | Posts per platform. Reach is `not_tracked` |
| Reviews | `stored.ts` | New reviews and their average, rating at the start and end, replies, requests sent/opened/rated, Google clicks, private feedback |
| Work completed | `stored.ts` | `work_items` against the month's targets (`client_month_plans`, else the client's targets), plus website changes from `wp_changes` grouped by kind and day (undone pairs left out) |
| Next month | `stored.ts` | Next month's targets |

Zernio errors: 402/403/404 → `not_connected` ("Connect it in Connections"); 429 and 5xx →
`failed` with "Refresh the report in a few minutes".

## The job

`processReports(db, max, id)` in `src/features/reports/process.ts`:

1. `report_claim` takes one `generating` report (5-minute lease, 3 attempts).
2. `gatherReport` freezes the month.
3. `writeNarrative` asks Claude for the text, unless the team already edited it.
4. `report_store` saves the draft; on an error `report_fail` records the reason.

`startReportSoon(id)` runs it with `after()` straight after Make report or Refresh. The cron
(phase 7) picks up anything left.

## Fixes found while testing

- `client_month_progress` and `aiv_overview` need the agency-date helpers, which the service role
  couldn't run. Work progress is now worked out in TypeScript (`monthTargets` plus `work_items`),
  and `0088` grants the two date helpers to the service role.

## Test run (2026-12-08, local, months 2026-11 and 2026-12)

| Client | Result |
|---|---|
| Market Beacon | Rankings ok (20 tracked). AI `no_data` (no checks this month). Others `no_data`/`not_connected` |
| South Africa SDR | Rankings ok. Traffic says "Zernio isn't set up on this server" (no Zernio key locally) |
| Test Client | Work ok, next month ok, no keywords tracked |
| Philippine Leads | Content ok (1 article), work ok (1 of 7 articles, 1 website change) |

Every section read without a permission error. Search Console, Business Profile and Claude can
only be checked on the server, where the Zernio and Anthropic keys are set.
