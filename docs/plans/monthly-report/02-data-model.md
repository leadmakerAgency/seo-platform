# Monthly report · 02 · Data model

Migrations:
- `0086_report_kinds.sql`: notification kinds `report_ready` and `report_failed`, and the enum
  `report_status`.
- `0087_client_reports.sql`: the table, the bucket and the functions.

Both were applied on 2026-12-08.

## `client_reports` (one per client and month)

| Group | Columns |
|---|---|
| Identity | `client_id`, `month` (first of the month, from 2026), unique `(client_id, month)` |
| Making it | `status`, `requested_by` (null = the monthly job), `requested_at`, `claimed_at`, `attempts`, `gen_error` |
| Snapshot | `data` (jsonb `ReportData`), `data_version`, `data_at` |
| Text | `narrative` `{summary, went_well[], watching[], next_month[{area, text}]}`, `narrative_source` (`ai` / `team`), `narrative_at`, `narrative_by`, `ai_error` |
| Layout | `hidden_sections` (any section key except `summary`) |
| Delivery | `recipients` (≤ 5), `cc` (≤ 5), `message` |
| Approval | `approved_by`, `approved_at`, `view_token` (22 characters; the client link) |
| Sending | `sending_at`, `send_attempts`, `send_error`, `sent_by`, `sent_at`, `sent_to`, `email_message_id`, `pdf_path`, `pdf_bytes`, `viewed_at` |

Section keys are `summary`, `rankings`, `gbp`, `ai`, `traffic`, `backlinks`, `content`, `social`,
`reviews`, `work` and `next` (`private.report_sections()`).

**Access:**
- **RLS:** admins, managers and viewers can select reports for clients they can see. The table has
  no insert, update or delete grants, and anon gets nothing.
- **Bucket `client-reports`:** private, PDF only, at most 20 MB, with no policies. Only the
  service role reads and writes it.

## Functions

### Team

All of these are admin and manager only, for clients they can see
(`private.require_report_manager`).

| Function | Does |
|---|---|
| `request_report(client, month)` | Creates the report as `generating`, or sends a draft or failed one back to `generating` (refresh). The month must be a whole month, can't be in the future, and can't be before the client started. Approved and sent reports must be reopened first. A fresh claim (under 5 minutes) is left alone |
| `report_save_narrative(id, jsonb)` | Draft only. Cleaned by `private.report_clean_narrative`: a summary of up to 2,000 characters, up to 6 points in each list, up to 8 plan areas. Sets `narrative_source = team` |
| `report_set_hidden(id, text[])` | Draft only. Takes known keys only and can never hide the summary |
| `report_set_delivery(id, to[], cc[], message)` | Any status except `sending`. Addresses are lowercased, de-duplicated and checked (`private.review_email_ok`), and CC drops any address already in To |
| `report_approve(id)` | Draft with data and a summary → `approved`. Makes the `view_token` and logs `report.approved` |
| `report_reopen(id)` | `approved`/`sent` (or a `sending` that has gone stale) → `draft`. Drops the token, so the old link stops working, and logs `report.reopened` |
| `report_start_send(id)` | `approved` or `sent` (to send again), or a stale `sending` → `sending`. Needs at least one recipient and returns what the sender needs. A second click while it's sending gets an error |

### Server (service role)

| Function | Does |
|---|---|
| `report_claim(limit, id?)` | Claims `generating` rows, oldest first (`skip locked`, 5-minute lease, attempts + 1). First it gives up on rows that already failed 3 times: they go to `failed` with no data, or back to `draft` |
| `report_store(id, data, version, narrative, ai_error)` | Saves the snapshot → `draft`. **The team's text is never replaced**; Claude's is. The first time, it logs `report.created`, and for the monthly job it notifies the owner (or the admins) with `report_ready` |
| `report_fail(id, error)` | Records the error. On the third try it ends the run and sends `report_failed` |
| `report_finish_send(id, p)` | `sent` (logs `report.sent`) or back to `approved`/`sent` with `send_error`. A failure sends `report_failed` to whoever clicked Send |
| `report_queue_monthly(limit)` | Last month's report for active and onboarding clients that started before this month and don't have one yet |

### Client page (anon)

| Function | Does |
|---|---|
| `report_page_get(token)` | The month, data, text and hidden sections, only for `approved`, `sending` and `sent` reports. The first open after sending sets `viewed_at` |

## Tests (rolled back, 2026-12-08)

Passed:
- **Making a report:** asking twice for the same month gives the same id. Future months,
  mid-month dates and months before the client started are refused, and so is approving while
  it's still generating.
- **The job:** a claim is taken once. Storing it makes a draft with Claude's text.
- **Editing:** the team's edit survives a refresh. Hiding the summary is refused, and so is a bad
  email address. Addresses are de-duplicated and lowercased.
- **Approving and the client link:** an approved report can't be edited. The public read works
  with the right token and returns null for a wrong one.
- **Sending:** sending a draft is refused, and so is a second send while one is going out. A
  failed send goes back to `approved` with the reason, and a resend reaches `sent`. The log shows
  `report.created`, `report.approved` and `report.sent`. Reopening drops the token.
- **Roles:** a viewer can read but not edit or make a report. A VA can't see or approve one.
- **Failures:** after 3 failures a report that already has data goes back to draft, with one
  `report_failed`.
- **Monthly queue:** it picks the active and onboarding clients that started before this month.

Advisors flag only what the other modules already have: security-definer RPCs granted on purpose,
and new unused indexes.

**Note on types:** the type generator now writes `NonNullable<Json>` for required jsonb columns,
which would break existing code. The regenerated file keeps the repo's `Json` (the only diff is
the new report types).

## `0088` service grants

The report job runs as the service role. The AI visibility reads (`aiv_overview` and the rest,
granted to the service role in `0054`) call `private.agency_today()` and
`private.agency_month(date)`, which only signed-in people could run, so the job got "permission
denied". `0088` grants both to the service role. They only return today's date and month in
Phoenix time.

The cron token and schedule come later, as `0089` and `0090` (phase 7).
