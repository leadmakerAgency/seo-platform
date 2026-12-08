# Phase 7 · Automatic drafts

## The job

- `0089`: the `reports_cron_token` in Vault and `verify_reports_cron_token` (service role only).
  Applied.
- `0090`: pg_cron job `reports`, every 15 minutes, `POST <app_base_url>/api/cron/reports` with
  the token (30-second timeout). **Apply it with the deploy that ships the route**, so the job
  never calls a missing URL.
- `src/app/api/cron/reports/route.ts`:
  1. checks the token (401 otherwise);
  2. `report_queue_monthly(10)`: a draft of **last month** for each active or onboarding client
     that started before this month and has none (Phoenix time, never before January 2026);
  3. answers straight away, then makes up to 3 queued reports in the background (`after()`,
     about 3 minutes at most): `processReports` claims, gathers, writes the text, stores.

From the 1st, every active client gets last month's draft within a few hours (10 queued and 3
made per run; a run every 15 minutes). A report that fails is tried 3 times (`report_claim`),
then shows "Didn't finish" with the reason and a Refresh button.

## Who hears about it

`report_store` notifies the client's owner, or the admins when the client has none:
"The monthly report for X is ready to check" (`report_ready`), linking to the report page.
Activity: "made the X report draft".

## Search Console delay

Search Console data is about 3 days behind, so a draft made on the 1st can miss the last days of
the month. **Refresh data** (draft only) reads the month again and keeps the team's text.

## Checked

- The route answers 401 without the token or with a wrong one.
- Not run with the real token before the deploy: it would create real drafts for every client.
  After the deploy and `0090`, the first run shows in Supabase → Cron → `reports` and as drafts
  on the report pages.
