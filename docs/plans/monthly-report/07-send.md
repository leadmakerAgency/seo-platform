# Phase 6 · Approve and send

## On the report page (admins and managers, `reports.manage`)

- **Approve** (draft): needs numbers and a summary (`report_approve`). The PDF loses its DRAFT
  mark and the send panel appears.
- **Reopen** (approved or sent): back to a draft (`report_reopen`). For a sent report it warns
  that the client's link stops working: reopening clears `view_token`, and the next send makes
  a new one.
- **Send panel** (approved or sent):
  - **To:** up to 5 addresses, with commas between them. Prefilled from the last send, else the
    client's contact email (`client_business_profiles.contact_email`).
  - **CC:** up to 5 (an address in To is dropped from CC).
  - **Message:** optional, up to 1,000 characters. Empty gives the standard note.
  - Replies go to the client's account manager (the line under CC says who).
  - "Email isn't set up" when SendGrid or the sender address is missing.
- Once sent: the **client link** with Copy and Open, who it went to, and when the client first
  opened it. A failed send shows why, and the panel stays so it can be sent again.

## What happens on Send (`sendReport`, `src/features/reports/send.ts`)

1. `report_set_delivery` saves To, CC and the message (cleaned again in the database).
2. `report_start_send` claims it: approved or sent → `sending`. Only one send runs at a time;
   a send stuck for 10 minutes can be started again. It makes the `view_token` (22 characters)
   if there isn't one and counts the attempt.
3. Straight after the response (`after()`), with the service-role client:
   - render the final PDF (no watermark);
   - store it in the private `client-reports` bucket as `<client_id>/<YYYY-MM>-<attempt>.pdf`.
     A storage problem is logged and the email still goes;
   - email it through SendGrid from `REPORTS_EMAIL_FROM` (else `REVIEWS_EMAIL_FROM`), shown as
     "LeadMaker", reply-to the account manager. Subject: "Your {Month YYYY} SEO report · {Client}".
     Text and HTML body with the link. The PDF is attached when it's 10 MB or less, otherwise
     the email says to download it from the link. Click and open tracking are off: the link
     carries the token.
4. `report_finish_send`:
   - **sent:** `sent_at`, `sent_to`, the SendGrid message id, the PDF path and size; activity
     `report.sent`.
   - **failed:** back to approved (or sent, if it went before) with `send_error`; a
     `report_failed` notification to whoever clicked Send.

## The client's page

- `/report/<token>`: the same `ReportDocument` in client mode (no team notes, hidden or empty
  sections left out) plus **Download PDF** (`/report/<token>/pdf`). No sign-in.
- Read through `report_page_get` (anon): only approved, sending or sent reports. The first
  open after sending sets `viewed_at` ("Opened by the client" on the team page). Some mail
  scanners open links before the person does, so treat it as a hint.
- A wrong or old token shows "This report link isn't active".
- The link uses the client host (`ONBOARDING_HOST`, e.g. connect.leadmaker.agency) when set, else
  the app's address. `src/proxy.ts` lets `/report/<token>` and `/report/<token>/pdf` through on
  that host; on the app host `/report` is in `PUBLIC_PATHS`. Both send `no-referrer`,
  `noindex` and `no-store`.

## Setup

- `SENDGRID_API_KEY` (already set for reviews).
- `REPORTS_EMAIL_FROM`: a sender verified in SendGrid (optional; falls back to
  `REVIEWS_EMAIL_FROM`). Encrypted Run Time variable on DigitalOcean.
