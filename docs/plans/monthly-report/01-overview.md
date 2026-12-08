# Monthly report · 01 · Overview

One report per client per month. It's made from a **frozen snapshot** of that month's numbers
plus a short text Claude writes. The team checks and edits it, an admin or account manager
approves it, and it's emailed to the client as a PDF with a link to view it online.
Everything the client sees says **LeadMaker**.

## Life of a report

```
(none) ──Make report / the 1st──▶ generating ──gathered──▶ draft ──Approve──▶ approved ──Send──▶ sending ──▶ sent
                                     ▲    │ 3 failures, no data: failed             ▲   │                 │
                                     └────┴── Refresh data (draft or failed) ◀───── Reopen ◀─────────────┘
```

- **generating:** a background job (`processReports`) is gathering the numbers and asking Claude
  for the text.
  - The first time, the page says "Making the report".
  - On a refresh, the old draft stays visible with "Refreshing".
- **draft:** the team can edit the text, hide sections, set recipients, refresh the data, rewrite
  the text and download a PDF marked "Draft".
- **approved:** the report is locked. It has a client link (`/report/<token>`) and can be sent.
  **Reopen** goes back to draft and drops the link.
- **sending → sent:** the PDF is rendered once and stored, then emailed. A failed send goes back
  to **approved** with the reason, and the team can try again.
- **failed:** gathering failed three times before any data was saved. **Make report** tries
  again.

**Who can do what:**
- **Admins and account managers** (`reports.manage`): make, refresh, edit, approve, reopen and
  send.
- **Viewers:** read the report and download the PDF.
- VAs and writers don't see the page (the nav entry is admin, manager and viewer).

## What a snapshot holds (`ReportData`, versioned)

Each section has `state`: `ok`, `no_data`, `not_connected`, `not_tracked` or `failed`, plus a
team-only `note`. One failing source never fails the report.

| Key | From |
|---|---|
| `client` | Name, city, region, website, Month N (from `started_on`), account manager |
| `rankings` | Google, Bing and map pack checks at the start and end of the month: bands, average, keyword table |
| `gbp` | Zernio Business Profile performance for the month and the month before, search terms, Google posts |
| `ai` | AI visibility score, mentions by AI tool and the month before, questions, cited sources, fixes done |
| `traffic` | Search Console totals for the month and the month before, clicks by week, top pages and searches |
| `backlinks` | Links that went live, submitted, the target, the table |
| `content` | Articles published, their keyword, Google position, Search Console clicks |
| `social` | Posts per channel; reach "not tracked yet" |
| `reviews` | New reviews, rating, total, requests sent/opened/clicked, private feedback, replies |
| `work` | Month progress against targets, work items, website changes, AI fixes |
| `next` | Next month's targets |

## Phases

| # | Doc | Phase |
|---|---|---|
| 0 | `00-research.md`, `01-overview.md` | Research and this overview |
| 1 | `02-data-model.md` | `0086` kinds, `0087` table, bucket and functions, `0088` service grants |
| 2 | `03-gather.md` | Gathering every section (`src/features/reports/gather/`), Make report, Refresh |
| 3 | `04-page.md` | Team page: month switcher, status, the 11 sections, hide, notes, empty states |
| 4 | `05-ai-text.md` | Claude text, inline editing, Rewrite |
| 5 | `06-pdf.md` | The react-pdf document and the team download |
| 6 | `07-send.md` | Approve, reopen, send panel, email with PDF, the client page `/report/<token>` |
| 7 | `08-automation.md` | `/api/cron/reports`, `0089` token, `0090` schedule, drafts on the 1st, notifications |
| 8 | `09-checks.md` | Final checks; later: Google Analytics, social reach, geo-grid |
