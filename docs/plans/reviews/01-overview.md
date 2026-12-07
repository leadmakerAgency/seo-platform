# Reviews · 01 · Overview and phases

Research and sources: `00-research.md`. Data model and functions: `02-data-model.md`.
Screens: `03-ui.md`.

## Goal

One page per client (`/clients/[clientSlug]/reviews`) where the team:

1. **Sees and answers the client's reviews.** Google Business Profile and Facebook reviews come
   in through Zernio (webhooks plus a sync), Claude (Sonnet 5.5) drafts a reply, a VA or account
   manager edits and approves it, and it is posted through Zernio.
2. **Asks the client's customers for reviews** after each job: one customer, a CSV, or the
   client's job system (Zapier/webhook). Email (Twilio SendGrid) and text (Twilio) with one reminder, or
   a link the team shares by hand. Each one sent is a `review_requests` work item.
3. **Catches unhappy customers without hiding them.** The customer's page shows the Google
   button for every rating; 1–3 stars also get a private feedback form, and the feedback raises a
   Needs attention alert and notifies the account manager (and, if set, emails the business
   owner).
4. **Sets it up once per client:** the Google (and Facebook) review link, who the messages come
   from, the wording, the reminder, how replies should sound.

## Decisions

| Question                | Decision                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where reviews come from | Zernio v2 reviews API, only for the client's connected `googlebusiness` and `facebook` accounts (`social_accounts`). Webhooks `review.*` are hints: we read the review back before storing it                                                                                                                               |
| First import            | The first sync reads up to 2,000 reviews per client quietly (no alerts, no history lines, no AI drafts). After that only reviews newer than 14 days raise anything                                                                                                                                                          |
| Who replies             | Admins, account managers and VAs (VAs: clients in their tasks). Viewers read. Writers don't see the page (as in `navigation.ts`)                                                                                                                                                                                            |
| AI drafts               | Claude Sonnet 5.5, structured output, feature `reviews.reply_draft`, inside the shared monthly AI budget (`dfs_ai_budget_problem`). Review text is untrusted: fenced with `untrusted()` in the prompt, rendered only as plain text. Auto-drafts (setting, on by default) for new reviews with no reply, at most 20 per sync |
| Posting                 | Only a person posts, after a confirm ("This posts publicly on Google"). One post at a time per review (`review_claim_reply`). Google keeps one reply, so editing replaces it                                                                                                                                                |
| Sending                 | SendGrid for email, Twilio for texts, both optional (`SENDGRID_API_KEY` + `REVIEWS_EMAIL_FROM`; `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM`). Without them the request is a link the team shares and it counts when created                                                                                  |
| Who the email is from   | `"<sender name>" <REVIEWS_EMAIL_FROM>`, reply-to the client's email. Sender name defaults to the business name                                                                                                                                                                                                              |
| Customer page           | `/r/<token>` (22-character token, also served on the onboarding host `connect.leadmaker.agency/r/<token>`). The client's business name and colours of LeadMaker's client pages; no Shockwave anywhere. noindex, no-referrer                                                                                                 |
| Gating                  | None. The Google button is on the page for every rating. Low ratings add the private form                                                                                                                                                                                                                                   |
| Limits                  | 500 customers per upload, 300 new requests per client per day, the same email or phone at most once per 90 days per client, never after a stop. Texts only 8:00–21:00 in the client's time zone. One reminder, `reminder_days` (default 3, 0 = off) after sending, only if the customer hasn't rated or opened Google       |
| Work ledger             | A request counts once when it is first sent (or created as a shared link), `kind = review_requests`, `source = review_request`, `source_id = request id`, delivered on the send date (Phoenix). A failed send doesn't count. Review-request tasks stop counting by default                                                  |
| Alerts                  | `review:<id>` (needs a look) for a new 1–3 star review, resolved when it has a reply or is deleted. `review_feedback:<request id>` (action needed) for private feedback, resolved when handled                                                                                                                              |
| Notifications           | `review_low` and `review_feedback` to the client's account manager (admins when there is none)                                                                                                                                                                                                                              |
| History                 | `review.received`, `review.replied`, `review.reply_deleted`, `review_requests.created`, `review_request.rated`, `review_request.feedback`, `review_request.feedback_handled`, `reviews.settings_updated`, `reviews.intake_changed`                                                                                          |

## Phases

| #   | Phase                                                                                                                                                                                                           | Done when                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | **Data model** (`0080`–`0083`): kinds, tables, RLS, team RPCs, service-role store/claim functions, anon page functions, triggers (work items, alerts, notifications, history), the `reviews` cron job and token | Advisors clean; types regenerated                                          |
| 2   | **Zernio reviews:** `src/lib/zernio/reviews.ts` (v2 list/get/reply/delete), `features/reviews/sync.ts` (`syncClientReviews`), webhook events `review.*`, the cron's stale-client sync                           | A client's reviews mirror Zernio; a webhook stores one review              |
| 3   | **Reviews tab:** stats, filters in the URL, review list, AI draft, edit, post, delete reply                                                                                                                     | A reply can be drafted, posted and removed from the page                   |
| 4   | **Requests:** `src/lib/messaging/` (SendGrid, Twilio), `features/reviews/send.ts` (queue, reminders, quiet hours, stops), New request sheet (one customer or CSV), Requests tab                                 | Requests queue, send (or give a link), remind, and count on the Overview   |
| 5   | **Customer page and feedback:** `/r/[token]` (stars, Google/Facebook buttons, private form, thank-you), `/r/[token]/go`, `/r/[token]/stop`, Feedback tab, owner email                                           | A customer can rate, click through and leave feedback; the team is alerted |
| 6   | **Settings and intake:** Settings tab, the job-system intake URL `/api/reviews/intake/<token>`                                                                                                                  | A Zapier POST creates a request                                            |
| 7   | **Wiring and docs:** navigation flipped, notifications bell, activity wording, `CLAUDE.md` rule, `docs/architecture.md` section, as-built below                                                                 | Build passes; checked in the browser                                       |

## As built

All seven phases are built (December 2026). Where the build differs from the plan above or adds
to it:

- **Files.** Database `0080`–`0083` (applied) and `0084` (the cron schedule, applied with the
  deploy). Server: `src/lib/zernio/reviews.ts`, `src/lib/messaging/{email,sms}.ts`,
  `src/features/reviews/{sync,ai,send,queries,actions,page-actions,customer,schemas,templates,constants,search-params}.ts`.
  UI: `features/reviews/components/` (`tabs`, `review-card`, `new-request-sheet`,
  `request-actions`, `feedback-item`, `settings-form` with the intake card, `sync-button`,
  `customer-page`, `bits`). Routes: `app/(app)/clients/[clientSlug]/reviews`,
  `app/(portal)/r/[token]` (+ `/stop`, `/go`), `app/api/cron/reviews`,
  `app/api/reviews/intake/[token]`.
- **Permissions** (`roles.ts`, mirroring the RPC checks): `reviews.reply` and `reviews.request`
  for admins, managers and VAs; `reviews.settings` for admins and managers. Viewers read; the
  Settings tab is hidden from them.
- **Requests tab filters** are all / opened / rated / went to review / not sent. The strip
  counts this month (sent comes from `work_items`); the list filters all time.
- **Intake** accepts JSON or form posts with `name` (or `first_name` + `last_name`), `email`,
  `phone`/`mobile`, `note`/`job`. It sends by whichever channels the server has and the row has
  details for; with neither it creates a link-only request (visible in the Requests tab). Answers
  201, or 404 / 422 / 429 with a `reason`.
- **The stop link** in emails opens `/r/<token>/stop`, which asks for a click: mail scanners
  open links, so a GET never opts anyone out. The customer page has the same button at its foot.
- **Webhooks:** `saveWebhook` adds `review.new`, `review.updated`, `review.deleted` and
  `review.restored`; when Zernio refuses them (403, Inbox not on the plan) it saves the webhook
  without them and the 6-hourly sync carries reviews alone. After deploy an admin clicks
  **Register webhook** on Connections once.
- **Checked** in the browser on Test Client with seeded rows (removed afterwards): the three
  review filters, plain-text rendering of HTML in a review, draft save, the post confirm (posting
  stops with "Zernio isn't set up" locally), a link-only request with phone normalisation, the
  customer page at 2 stars (private form and the Google button both shown), feedback → alert →
  handled, the `/go` redirect (303 to the saved link), settings save, intake on (201, then
  `recent` on a repeat, `no_name`), cancel a failed request. Not checked locally: real Zernio
  calls, SendGrid, Twilio and Claude (no keys on this machine).
- **Before it sends for real:** set `SENDGRID_API_KEY` (Mail Send permission) + `REVIEWS_EMAIL_FROM` (a
  verified SendGrid sender or authenticated domain) and/or `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM` in DigitalOcean.
  Without them the sheet offers only "make the link".
