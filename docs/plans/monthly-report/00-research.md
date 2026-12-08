# Monthly report · 00 · Research

Read on 2026-12-08 from `docs/product-plan.md` (frozen), the mockup's report view
(`V.report`), the database (project `wervcffooayfcqikrplj`) and the code that already exists.

## What the product plan asks for

- **Page 20 · Monthly report:** one report per client per month. It has 11 sections:
  1. Summary
  2. Website rankings
  3. Google Business Profile
  4. AI answers
  5. Traffic and leads
  6. Backlinks
  7. Content
  8. Social
  9. Reviews
  10. Work completed
  11. Next month

  It goes out as a PDF and as an email.
- **How a report is made:** built from stored data. Claude writes the summary and next month's
  plan, a manager checks it, then it is sent as a PDF and an email.
- **Model:** Opus 5.5 writes the report summaries.
- **Call tracking:** "Calls from website" needs call tracking, which we don't have. The
  Business Profile's own call clicks are shown instead.

**Decisions** (2026-12-08):

| Topic | Decision |
|---|---|
| PDF | `@react-pdf/renderer` inside the app (no Chrome on the DigitalOcean buildpack) |
| Data | Stored data, plus Search Console and Business Profile performance read through Zernio when the report is made. Google Analytics, social reach and the geo-grid come later and show "not tracked yet" |
| Sending | A draft is made on the 1st for last month. Claude writes the text, the team edits it, an admin or manager approves and sends it. The email carries the PDF and an online link |

## The mockup

The mockup's report has these parts:
- **Actions:** a month select, Download PDF and Email to client.
- **Cover:** the LeadMaker logo, "// Monthly SEO Report", the client, "October 2026 · Month 1 ·
  Peoria, Arizona · Prepared 1 November 2026", then a menu of chips.

The sections are kept in this order:

| # | Section | Mockup content | What we can fill now |
|---|---|---|---|
| 01 | Summary | Paragraph, 8 KPI tiles, "What went well", "What we are watching" | All of it (Claude writes the text from the facts) |
| 02 | Website rankings | Position bands (Google start and end, Bing end), averages, keyword table | `rank_checks` + `keyword_ranks` (weekly, kept forever) |
| 03 | Google Business Profile | Views (Search, Maps), calls, directions, website clicks, posts, photos, geo-grid, weekly calls, map pack keywords, search terms | Zernio GBP performance and search keywords; map pack from `keyword_ranks` engine `google_maps`; posts from `content_post_targets`. **No geo-grid, no photos** |
| 04 | AI answers | Score, mentions by AI tool, questions table, cited sources | `aiv_overview` for the month and the month before, `aiv_trend`, sources, `aiv_actions` done |
| 05 | Traffic and leads | Clicks, impressions, CTR, visits, calls, forms, weekly clicks, top pages and searches | Search Console through Zernio (not stored). **Visits and forms need Google Analytics: later** |
| 06 | Backlinks | Built against target, linking sites, NAP match, old listings fixed, table | `backlink_submissions` (`live_on`, `submitted_on`), monthly target. **NAP match is not tracked** |
| 07 | Content | Articles: published, keyword, Google position now, clicks | `content_articles` published in the month; position from `keyword_ranks`; clicks from Search Console by page |
| 08 | Social and Google posts | Per channel: posts, reach, engagements, clicks | Post counts from `content_post_targets`. **Reach comes later** (Zernio `/v2/metrics/accounts`, an add-on) |
| 09 | Reviews | Rating, total, requests sent and opened, replied %, private feedback | `reviews`, `review_requests` |
| 10 | Work completed | Date, area, work | `work_items` (the only delivered-work ledger), `wp_changes`, `aiv_actions` |
| 11 | Next month | Six area cards | Claude, from next month's targets (`client_month_plans`, client targets) and what the data shows |

The footer reads "LeadMaker · Lead generation built for growth".

## Data facts that shape the design

- **Search Console isn't stored.** The scan reads it live, so the report must **freeze a
  snapshot** when it's made. Otherwise October's report would change in December.
  - The scan's `rank_scans` rows are pruned to six per client, so they can't be the history.
  - Search Console runs about 3 days behind, so a report made on the 1st can show **Refresh
    data**.
- **Rankings history:** `rank_checks` (`status done`, `scope full`, one per engine per week)
  with `summary` `{top3, top10, top20, top100, keywords, not_found, avg_position,
  in_local_pack, in_ai_overview}`, and `keyword_ranks` per keyword.
  - **Start of the month:** the last full check before day 1, or the first check in the month
    for a new client.
  - **End of the month:** the last full check in the month.
  - A partial check never counts (CLAUDE.md).
- **Business Profile performance:** `GET /v1/analytics/googlebusiness/performance?accountId&
  fromDate&toDate&metrics`.
  - **Returns:** daily `metrics.<NAME>.values[{date, value}]` plus a total.
  - **Metric names:** `BUSINESS_IMPRESSIONS_{DESKTOP,MOBILE}_{MAPS,SEARCH}`, `CALL_CLICKS`,
    `WEBSITE_CLICKS`, `BUSINESS_DIRECTION_REQUESTS`, `BUSINESS_CONVERSATIONS`,
    `BUSINESS_BOOKINGS`.
  - **Limits:** 2–3 days behind and 18 months back at most.
  - **Errors:** 402 `analytics_addon_required` when the add-on is off.
- **Accounts:** the Search Console account is `rank_settings.gsc_account_id`, then
  `social_accounts.zernio_account_id`, picked the same way the scan does. Business Profile is the
  connected `googlebusiness` account.
- **Month work:** `client_month_progress(client, month)` works for past months, with targets in
  `client_month_plans`.
- **Contact and owner:**
  - Client contact: `client_business_profiles.contact_email` / `contact_name`.
  - Account manager: `clients.owner_id` → `team_members(full_name, email)`.
- **Real data today:**
  - Market Beacon Report has weekly checks since 27 Nov.
  - South Africa SDR has Search Console and checks since 8 Dec.
  - Philippine Leads and Test Client have articles and site changes.

  So November 2026 is the first month with something to show; December gets full data.

## PDF engine

- **Choice:** `@react-pdf/renderer` 4.9.2. Its peer is React ^19 and it depends on pdfkit 0.21.
- **Smoke test** (Node 26.13, React 19.3): `renderToBuffer` gave a valid `%PDF` in 49 ms.
  - It's pure JavaScript with no browser, so it runs on the DigitalOcean Node buildpack.
  - It may need `serverExternalPackages` in `next.config.ts` if Turbopack bundles it badly; the
    build check decides.
- **Fonts:** TTFs registered from `public/fonts` (Inter for text). Never load a font from a URL at
  render time.
- **Charts** are plain `View` bars. There's no chart library in the PDF.

## Email

- **Sender:** SendGrid v3 `mail/send` (`src/lib/messaging/email.ts`).
- **Attachments:** `attachments[] {content (base64), filename, type, disposition}`. A whole
  message can be 30 MB at most, and we keep a PDF under 10 MB; above that we send the link only.
- **From and reply-to:** `REPORTS_EMAIL_FROM` falls back to `REVIEWS_EMAIL_FROM` (same verified
  sender). The display name is "LeadMaker" and reply-to is the account manager.
- **One send only:** SendGrid has no idempotency key, so the database claim (`report_start_send`,
  approved → sending once) is what stops a double send.

## Claude

- **Call:** `claudeJson` (`src/lib/ai/claude.ts`) with model `claude-opus-5-5`, feature
  `reports.narrative`, logged to `ai_calls`. The shared budget check is
  `dfs_ai_budget_problem`.
- **Input:** facts only, from the frozen snapshot. Names that come from outside (search terms,
  page titles, review text) are fenced with `untrusted()`.
- **Without Claude:** if there's no key or the budget is used, the report is still made and the
  team writes the text.
