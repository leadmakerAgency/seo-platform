# Phase 8 · Checks and what comes later

## Done

- **Database:** `0086`–`0089` applied; advisors show nothing new (the public `report_page_get`
  is meant for anon). Rolled-back SQL tests for roles, one report per month, the claim and
  stale retry, the single send and token access (02-data-model.md).
- **Gather:** real snapshots read for test clients (03-gather.md).
- **Code:** lint, typecheck and `npm run build` pass on a clean copy with only this work.
- **PDF in the production build:** a smoke route in that scratch copy (never committed)
  rendered a real client's report under `next start`: 4 pages, fonts, logo, watermark, footer
  and page numbers. `serverExternalPackages` isn't needed.
- **Email:** the subject, text and HTML were rendered locally; names are escaped.
- **Public routes, signed out:** `/report/<unknown token>` shows "This report link isn't
  active" with `no-referrer`, `noindex` and `no-store`; its PDF answers 404; nothing redirects
  to sign-in.
- **Cron route:** 401 without the token or with a wrong one.

## Still to check

- **In the browser, signed in** (light and dark): make a report, refresh it, edit the text,
  hide a section, approve, reopen, download both PDFs; empty and "not connected" states.
- **Client page** for an approved report, signed out.
- **One real email** to an address the user names: attachment, link, status, activity and the
  notification. SendGrid isn't in `.env.local`, so this runs on the live app after the deploy
  (or locally once the key is added).
- **After the deploy:** apply `0090`, then watch the first `reports` run in Supabase → Cron.

## Later

- **Google Analytics leads** through a service account (`GOOGLE_REPORTING_EMAIL`): the traffic
  section says "not tracked yet" until then.
- **Social reach** through Zernio `/v2/metrics/accounts`: the posts section counts posts only.
- **Geo-grid** map rankings: the Business Profile section shows the map pack keywords only.
- Stored PDFs are kept; a clean-up of old attempts can come later.
