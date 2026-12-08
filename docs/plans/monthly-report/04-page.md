# Phase 3 · The team page

`/clients/<slug>/report?month=YYYY-MM` (`src/app/(app)/clients/[clientSlug]/report/page.tsx`).
Logic lives in `src/features/reports/` (`queries.ts`, `actions.ts`, `schemas.ts`,
`constants.ts`, `components/`).

## Who sees what

- **Read:** admin, manager and viewer (nav item `report`, RLS on `client_reports`).
- **Change** (make, refresh, hide, edit text, approve, send): the new permission
  `reports.manage` (admin, manager), checked again by every RPC.

## Layout

- **Header:** the client, "Monthly report", previous/next month, the month, a status tag
  (Not made yet, Making, Draft, Approved, Sending, Sent, Didn't finish) and **Refresh data** on a
  draft.
- **Month:** `?month=` when it's valid and not before the client's first month (or January
  2026). Otherwise the newest month that has a report, else last month.
- **History strip:** the last 12 months, each with its status dot.
- **This month:** a note that the month isn't over and the full report is made on the 1st.
- **Body:**
  - No report → "No report for October 2026 yet" and **Make report**.
  - Making (no numbers yet) → a spinner panel; the page refreshes itself every 5 seconds while
    a report is making or sending.
  - Didn't finish / made by an older version → the reason and **Refresh data**.
  - Otherwise the report itself (`ReportDocument`, the same component the client page uses),
    with a facts line (numbers read, who wrote the text, approved, sent, opened).

## `ReportDocument`

- Cover (LeadMaker logo, "Monthly SEO report", client, month, "Month N", city, date prepared,
  section chips), 11 numbered sections, footer "LeadMaker · Lead generation built for growth".
- **Team mode:** every section, each with **Hide from report** / **Show in report** (draft only,
  never the summary), a state tag when it has nothing (Nothing this month, Not connected, Not
  tracked yet, Couldn't read) and the reason as a "Team only" note. Hidden sections are dimmed
  and unnumbered.
- **Client mode:** only sections that aren't hidden and have data or "nothing this month"; those
  with nothing get a plain line for the client. No team notes.
- Figures are tiles in one hairline panel; changes are shown as text with an arrow (never colour
  alone). Ranking bands are one stacked bar per engine in one hue (darker = better) with a
  legend; weekly calls and clicks are simple columns with the peak labelled and every value on
  hover and in the label for screen readers.

## Activity and notifications

- Activity wording: `report.created` ("made the October 2026 report draft"), `report.approved`,
  `report.reopened`, `report.sent`.
- Bell: `report_ready` ("The monthly report for X is ready to check") and `report_failed` ("…
  wasn't emailed. Try again"), both opening the client's report page.
