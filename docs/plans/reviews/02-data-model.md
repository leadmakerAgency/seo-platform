# Reviews · 02 · Data model and functions

Migrations `0080`–`0084`. Overview: `01-overview.md`.

## Tables (`0081`)

All four have RLS on with **select only** for the team:
`(select private.is_team_member()) and private.can_see_client(client_id)`. Insert, update and
delete are revoked from `anon` and `authenticated`; every write is a security-definer function.

| Table                                  | Key columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Notes                                                                                                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `review_settings` (one row per client) | `google_review_url`, `facebook_review_url`, `sender_name`, `reply_to_email`, `email_subject`, `email_body`, `sms_body`, `reminder_days` (0–14, default 3), `feedback_email`, `reply_tone`, `reply_signoff`, `auto_draft` (default on), `intake_token` (32 alnum, unique), `reviews_synced_at`, `reviews_imported_at`, `sync_error`                                                                                                                                                                                                                                                                                                     | Bodies must contain `{link}`. Review links are https on Google (`google.com`, `g.page`, `goo.gl`, `maps.app.goo.gl`) or Facebook (`facebook.com`, `fb.com`, `fb.me`) hosts only |
| `review_requests`                      | `token` (22 alnum, unique), `link_base`, `customer_name`, `email` (lowercase), `phone` (E.164), `job_note`, `channels` ⊆ {email, sms}, `source` (manual, csv, intake), `status` (`review_request_status`: queued, sent, failed, cancelled), `send_after`, `claimed_at`, `attempts`, `sent_at`, `email_sent_at`, `sms_sent_at`, provider ids, `last_error`, `reminder_due_at`, `reminder_sent_at`, page answers (`opened_at`, `rating`, `rated_at`, `google_clicked_at`, `facebook_clicked_at`, `feedback`, `contact_ok`, `feedback_at`, `feedback_emailed_at`), `feedback_handled_at/by`, `feedback_note`, `stopped_at`, `page_writes` | A channel needs its address; `sent` needs `sent_at`. Empty `channels` = a link the team shares (created as sent)                                                                |
| `review_opt_outs`                      | PK (`client_id`, `address`), `source` (link, sms_stop, bounce)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | An address here gets nothing more from that client                                                                                                                              |
| `reviews`                              | `zernio_review_id` (unique), `social_account_id`, `zernio_account_id`, `platform` (googlebusiness, facebook), `rating`, `recommendation`, `reviewer_name`, `reviewer_photo_url`, `anonymous`, `body`, `photos`, `posted_at`, `edited_at`, `has_reply`, `reply_text`, `reply_at`, `replied_by`, `draft_text`, `draft_source` (ai, team), `draft_at`, `draft_by`, `posting_at`, `reply_error`, `deleted_at`, `first_seen_at`, `synced_at`                                                                                                                                                                                                | The Zernio mirror plus our draft. Review text is untrusted                                                                                                                      |

Enums (`0080`): `notification_kind` gets `review_low` and `review_feedback`;
`review_request_status`.

## Functions (`0082`)

### Team (granted to `authenticated`)

Each checks `private.require_reviews_worker` (admin, manager, VA on a client they can see) or
`private.require_reviews_admin` (admin, manager).

| Function                                                                                               | Does                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `save_review_settings(client, p jsonb)`                                                                | Validates and upserts the keys present in `p`; history `reviews.settings_updated` (admin, manager)                                                                                                                                                                                    |
| `set_review_intake(client, on) → token`                                                                | A new intake token, or none (admin, manager); history `reviews.intake_changed`                                                                                                                                                                                                        |
| `create_review_requests(client, rows, channels, source, link_base, consent) → {created, ids, skipped}` | Up to 500 rows; consent required; per row `private.review_create_one` (name, valid email/phone, a channel it can use, not stopped, not asked in 90 days, under 300 a day). Skip reasons: `no_name`, `bad_email`, `bad_phone`, `no_contact`, `stopped`, `recent`, `limit`, `duplicate` |
| `cancel_review_request(id)`                                                                            | Queued or failed → cancelled (stays sent if a channel already went out)                                                                                                                                                                                                               |
| `retry_review_request(id)`                                                                             | Failed → queued (not after a stop)                                                                                                                                                                                                                                                    |
| `handle_review_feedback(id, handled, note)`                                                            | Marks private feedback handled or open, with a note                                                                                                                                                                                                                                   |
| `save_review_draft(review, text, source)`                                                              | The review's draft (empty clears it)                                                                                                                                                                                                                                                  |
| `review_claim_reply(review) → {client_id, zernio_review_id, platform, has_reply}`                      | One post or delete at a time per review (2 minutes); the account must be connected                                                                                                                                                                                                    |

### Server (`service_role` only)

| Function                                                                 | Does                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `zernio_store_reviews(client, rows, quiet) → {inserted, updated, fresh}` | Upserts the mirror. Not quiet and newer than 14 days: history `review.received`; a new 1–3 star review with no reply raises alert `review:<id>` and notifies `review_low`. A reply or delete resolves the alert and clears the draft. `fresh` = new reviews wanting a draft |
| `review_finish_reply(review, actor, 'replied'/'deleted', error)`         | Ends the claim; history `review.replied` / `review.reply_deleted`, or stores the error                                                                                                                                                                                      |
| `review_mark_synced(client, full, error)`                                | Sync time, first-import time, last error                                                                                                                                                                                                                                    |
| `review_claim_sends(limit, ids?)`, `review_claim_reminders(limit)`       | Claims due rows (10-minute claim) and returns what the sender needs (`private.review_send_rows`, including the client's time zone and stop state)                                                                                                                           |
| `review_store_send(id, p)`                                               | Outcome of one send: sent / deferred (quiet hours) / retry (15 min × attempts) / failed after 3 or a permanent error; sets the reminder date; records an SMS stop                                                                                                           |
| `review_claim_feedback_emails(limit)`                                    | Private feedback to email to `feedback_email`                                                                                                                                                                                                                               |
| `review_intake_create(token, row, channels, link_base)`                  | The intake route's insert (same rules, `source = intake`)                                                                                                                                                                                                                   |

### Customer page (`anon`, `authenticated`)

`review_page_get`, `review_page_rate`, `review_page_feedback`, `review_page_click`,
`review_page_stop`. Each finds the request with `private.review_page_row` (token format and
`sent_at is not null`), caps page writes at 30, and returns only
`{business, first_name, google, facebook, rating, feedback_sent, stopped, can_stop}`.
`review_page_click` returns the client's saved link, never one from the request.

### Triggers

`review_requests_after_write`: first `sent_at` → work item (`source = review_request`,
`kind = review_requests`, delivered on the Phoenix date); rating → history; feedback → alert
`review_feedback:<id>` (action needed, `?tab=feedback`), `review_feedback` notification and
history; handled → resolves the alert (reopening raises it again).
`reviews_after_delete` resolves `review:<id>`.

## Cron (`0083`, `0084`)

Vault secret `reviews_cron_token`, checked by `verify_reviews_cron_token`. `0084` schedules
`reviews` every 5 minutes: `POST app_base_url + /api/cron/reviews` with the bearer token.
**Apply `0084` with the deploy that ships the route.**
