# Content upgrade · 01 · Phase 0 checks at Zernio

Started 9 December 2026. Read-only; nothing was sent, posted or changed.

## Status: partly done

The live calls to Zernio could **not** be made from this computer: `ZERNIO_API_KEY` is not in
`.env.local` here (it lives only on the host, as it should). What could be checked without the key
was checked in our own database. The remaining calls are listed at the end.

## What our own database shows (checked)

| Question | Finding | What it means |
|---|---|---|
| Do Zernio's analytics routes work on our account without an add-on error? | **Yes.** Two Ranking scans (latest data to 5 December 2026) read Google Search Console through Zernio's `/analytics/...` route and finished "done". A plan without analytics access answers `402 analytics_addon_required` on every analytics route | Post results and best times (Phase 8) are very likely included. The exact billing type is still to be read from `GET /v1/billing` |
| Is anything on X (Twitter) in use? | **No.** No X account is connected for any client, and no post has ever targeted X | Removing X from the Content composer (D6) affects nobody today |
| How many connected accounts are billed? | **2** in total: one Google Search Console site (connected) and one Instagram account (needs reconnecting) | Zernio's first two accounts are free, so the bill today should be $0. Each further social account, Zernio-connected WordPress site or Search Console site adds the per-account price |
| Do webhooks arrive? | **Yes**: `account.connected` (latest 8 December 2026), `account.disconnected`, and the test event | Delivery and signature checking work |
| Have post events ever arrived? | **No** `post.*` event is stored | Expected with one post so far, but Phase 1 must confirm the webhook is subscribed to `post.*`, and add `blog.article.published`, `blog.article.failed` and (Phase 8) `analytics.synced` |
| Is the Content page in real use yet? | 1 post, 2 articles, 5 files | Table changes are cheap now |

## Still to check with the key (all free, read-only)

| Call | What we need from it |
|---|---|
| `GET /v1/billing` | `billingSystem` is the usage-based one (per connected account), not a legacy plan |
| `GET /v1/balance` | Auto top-up is **off**; the balance may be $0 |
| `GET /v1/user/analytics-access` | `hasAccess: true` |
| `GET /v1/analytics?limit=1&platform=instagram` | Field names of a post's results (never called for X) |
| `GET /v1/analytics/best-time?platform=instagram` | Field names; what comes back with little history |
| `GET /v1/webhooks/settings` | Which events our webhook is subscribed to today |

None of these costs anything, sends anything or changes anything.

**How to finish them** (either one):

1. Add `ZERNIO_API_KEY=...` to `.env.local` on this computer (the same value the host has). The six
   calls are then run from a small script that never prints the key, and this file is completed.
2. Or open Zernio's dashboard → Billing and confirm two things by eye: the plan is pay-per-account
   (no "Analytics" or "Inbox" add-on lines), and balance auto top-up is off. The field-name checks
   then move to the start of Phase 8, where they are needed.

## Not done, needs its own yes (D11)

One Google **offer** post and one Google **event** post on LeadMaker's own profile, removed straight
after, to confirm the field shapes before Phase 4. Free, but it publishes something, and no Google
Business Profile is connected yet (none is in `social_accounts`).

## Does this block building?

No. Phases 1–3 (foundations, calendar, monthly plan) use nothing from the open checks. The billing
type must be confirmed before Phase 8, the Google test posts before Phase 4.
