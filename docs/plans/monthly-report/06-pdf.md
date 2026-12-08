# Phase 5 · The PDF

`@react-pdf/renderer` (4.9) draws the PDF inside the app: no browser, so it runs on the
DigitalOcean buildpack as it is. Code: `src/features/reports/pdf/`.

## Files

- `theme.ts`: the colours (hex, PDF only: react-pdf can't read CSS variables) and the fonts.
  IBM Plex Sans 400/500/600 and Schibsted Grotesk 600/700 are WOFF files in
  `public/fonts/report/` (OFL licences beside them). Very long words (URLs) are split so they
  wrap. The logo is `src/components/brand/leadmaker-logo.png`, passed as bytes.
- `document.tsx`: `ReportPdf`. US Letter. A cover (logo, client, month, "Month N", city, date
  prepared, "In this report", the account manager), then the sections on flowing pages.
- `render.ts`: `renderReportPdf({ data, narrative, hidden, draft })` returns a Buffer;
  `reportFileName(client, month)` gives `<client>-YYYY-MM-seo-report.pdf`.

The figures (tiles, deltas, bands) come from `src/features/reports/figures.ts`, the same code
the web page uses, so the PDF and the page always say the same thing. Like the client page, the
PDF leaves out hidden sections and sections with nothing to show.

## What it looks like

- Stat tiles in a grid, tables with a repeating header row, the rankings band bar with its
  legend, weekly bars with the peak labelled, two-column lists for "went well / watching".
- Section titles keep at least 90pt of content with them, table titles 70pt, so a heading is
  never alone at the bottom of a page.
- Footer on every page: "LeadMaker · Lead generation built for growth" and "Page N of M".
- **DRAFT** watermark on every page until the report is approved.

## Downloads

- Team: `GET /clients/<slug>/report/pdf?month=YYYY-MM` (signed in; RLS decides who can read).
  Rendered each time; DRAFT until approved.
- Client: `GET /report/<token>/pdf` (07-send.md).
- On send, the final PDF is rendered once and stored (07-send.md).

## react-pdf notes (4.9)

- An `Image` with a Windows path is fetched as a URL: pass `{ data: Buffer, format: "png" }`.
- `fixed` elements go first in the `Page`, or they don't repeat.
- A `fixed` element with a `render` function ignores `bottom`: the page numbers use `top: 758`.
- WOFF fonts load (the files in `public/fonts/report/`).

## Checked

A 7-page sample (real rankings plus sample numbers for the other sections, never stored) was
rendered and read back page by page: fonts, the logo, page breaks, long URLs, long tables, the
watermark and the footer.
