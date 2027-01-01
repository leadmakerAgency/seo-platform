# Reviews · 00 · Research

Read on 2026-12-07 from docs.zernio.com (the `/llms/api-v2/reviews.txt` and `/llms/api/reviews.txt`
indexes, the `.mdx` pages they list, `/webhooks/inbox/review-*.mdx`, `/guides/v2-limits.md`),
Google's review policy pages and the FTC Consumer Review rule. **(verify)** marks what phase 1
checks against the live API.

## What the product plan asks for

From `docs/product-plan.md` (frozen):

- **Reviews page:** request after each job (email + SMS, reminder); star rating, where 4–5 go to
  Google and 1–3 alert the owner; AI reply drafts posted to Google; settings.
- **#12 Review requests by email + SMS:** triggers are a CSV upload, a Zapier/webhook from the
  client's job system (Jobber, ServiceTitan, Housecall Pro) or a manual send. Email from our domain
  with the client's name as the sender and reply-to set to the client (Twilio SendGrid). SMS uses
  Twilio (US 10DLC registration). "Send from the client's own Gmail" is phase 3.
- **#13 Hide bad reviews: no.** Review gating is against Google's policy and the FTC rule. Every
  customer sees the Google button; 1–3 stars **also** get a private feedback form and an instant
  owner alert.
- **#14 AI-drafted review replies:** Claude drafts, a VA or manager approves, it posts through the
  aggregator. Sonnet 5.5 for review replies.
- Core tables `review_requests`, `reviews`; work source `review_request`, deliverable
  `review_requests` (monthly target, default 30) already exist since `0018`/`0019`.
- The public review page lives on the client host (`connect.leadmaker.agency`) with the other
  client-facing pages. It is one of the "missing from the mockup" screens, so it is designed here.

## Zernio reviews API

Inbox access is included on usage-based plans; legacy plans need the Inbox add-on (403
`feature_not_available` / "Inbox add-on required"). We show that 403 as "Zernio's Inbox isn't on
this plan".

v2 is current (v1 `inbox/reviews` is legacy until 2027-03-07), so we use v2. Base: **`https://api.zernio.com/v2`**, its own host (checked 2027-01-01:
`https://zernio.com/api/v2` answers 404 `endpoint_not_found`; v1 stays at `https://zernio.com/api/v1`).
Same API key. v2 errors are `{error: {code, type, message, requestId, details, …}}`, where v1 sends
`{error: "text", code, type}`. One account that can't be read makes v2 refuse the whole list (404
`account_not_found`, 422 `platform_not_supported`), so each account is read on its own. Our webhook
is a v1 webhook: its `review.id` is the platform's id (Google's full `accounts/…/reviews/{id}`), not
v2's `{accountId}:{id}`; `zernioReviewId` converts it.

| Call                                                              | What                                                                                                                                                             |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v2/reviews?accountId=a,b&limit=100&cursor=&include=summary` | Reviews for up to 25 accounts. `{data: Review[], pagination: {nextCursor, hasMore}, summary?}`. Filters `minRating`, `maxRating`, `hasReply`, `platform`         |
| `GET /v2/reviews/{id}`                                            | One review. `id` is `{accountId}:{reviewId}`                                                                                                                     |
| `POST /v2/reviews/{id}/replies` `{text}`                          | Reply. Google: replaces the one reply, no history. Facebook: every call adds a public comment (send an `Idempotency-Key`). ≤ 4000 characters. Returns the review |
| `PATCH /v2/comments/{commentId}` `{text}`                         | Edit a Facebook reply. Id: `{accountId}:{review name}:{comment id}` from `replies[]`. Only comments written through Zernio (else 403 `platform_api_error`)       |
| `DELETE /v2/reviews/{id}/replies`                                 | Delete the reply (Google only; Facebook 422 `platform_not_supported`). Returns the review                                                                        |

**Review object:** `id`, `name`, `accountId`, `platform` (`googlebusiness` / `facebook`),
`locationId`, `rating` (1–5, null for a Facebook recommendation without stars), `recommendation`
(Facebook), `text` (nullable), `createdAt`, `updatedAt`, `reviewer {name, profileImage,
isAnonymous}`, `hasReply`, `reply` (shape not documented: we read `text`/`comment` and
`createdAt`/`updatedAt`/`created` defensively), `replies[]` (Facebook threads), `photos[]`,
`syncedAt`. No review URL in v2.

**Webhooks** (inbox group): `review.new`, `review.updated` (edit, reply added/changed/removed; a
reply from Google's own UI is found by Zernio's periodic check, about 6 hours), `review.deleted`,
`review.restored`. Envelope: `id`, `event`, `review`, `account {id, accountId, platform}`,
`timestamp`. As with posts, the payload is only a hint: we read the review back with
`GET /v2/reviews/{id}` before storing it.

**Limits:** a per-minute budget shared by v1 and v2 (600 units/minute for 3–2,000 accounts; a
list costs 2, a write 2); 429 `rate_limited` with `Retry-After`. The existing client retries GETs
on 429/5xx and never retries writes.

## Sending: email and SMS

- **Email: Twilio SendGrid** v3 Mail Send (`POST https://api.sendgrid.com/v3/mail/send`,
  `Authorization: Bearer <SENDGRID_API_KEY>`, JSON: `personalizations[].to`, `from {email, name}`,
  `reply_to`, `subject`, `content` text/plain then text/html, `custom_args`, `headers`). Success
  is **202 Accepted** with the id in the `X-Message-Id` header; errors are
  `{"errors":[{"message","field"}]}` (400 bad request, 401 key, 403 sender not verified or key
  without Mail Send, 413 too large, 429 rate limit, 5xx). There is **no idempotency key**, so the
  queue's database claim is what keeps a request from going out twice. Click and open tracking
  are turned off per message (`tracking_settings`), because the links carry the customer's
  private token and must not be rewritten. One verified sender or authenticated domain for the
  agency (for example `reviews.leadmaker.agency`), the client's name as the display name
  (`"King Air" <reviews@…>`) and `reply_to` the client's email. `api.eu.sendgrid.com` only for an
  EU-pinned subuser (`SENDGRID_REGION=eu`). Twilio is already the text provider, so one vendor
  covers both.
- **SMS: Twilio** Messaging (`POST /2010-04-01/Accounts/{sid}/Messages.json`, basic auth,
  `From` number or `MessagingServiceSid`). US sending needs an approved A2P 10DLC brand and
  campaign; Twilio handles STOP/HELP replies itself (error 21610 = the number opted out).
- **Quiet hours:** texts only go out 8:00–21:00 in the client's time zone (TCPA practice); outside
  that they wait in the queue. Email goes any time.
- **Consent:** the team confirms, when adding customers, that they are the client's real recent
  customers who agreed to be contacted. Every email has a "don't send me these" link; a stop
  (link or Twilio 21610) is remembered per client and address, and nothing is sent there again.
- Both are optional: without keys the team copies each customer's link and sends it themselves
  ("Share the link"), and everything else works.

## Google and FTC rules we follow

- **No gating.** Google's policy forbids "selectively soliciting positive reviews"; the FTC rule
  (16 CFR 465, in force since October 2024) forbids suppressing negative reviews. So the Google
  button shows for every rating, before and after the stars, and a low rating adds the private
  form instead of replacing the button.
- **No incentives** in requests or replies (Google: no offering anything in exchange for
  reviews). The templates say nothing about rewards, and the AI reply rules forbid it.
- **Replies:** short, personal, never repeat the customer's private details, never argue; for a
  bad review apologise and move the conversation offline (phone or email from the profile).

## Google review link

The direct "write a review" link needs the location's Place ID
(`https://search.google.com/local/writereview?placeid=…`) or the short link Google shows in the
Business Profile ("Ask for reviews": `https://g.page/r/<id>/review`). Zernio's location id is not
a Place ID, so the team pastes the link once in Settings. Only https links on Google hosts
(`google.com`, `g.page`, `goo.gl`, `maps.app.goo.gl`, `search.google.com`) are accepted, and an
optional Facebook reviews link (`facebook.com`).
