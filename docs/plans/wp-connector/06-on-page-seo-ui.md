# WP Connector · 06 · The "On-page SEO" page

**Goal:** a client page where the team sees every page and post, spots SEO problems, and fixes them one by one or in bulk, with AI help and full history.

## Route and navigation

- **Route:** `src/app/(app)/clients/[clientSlug]/on-page-seo/page.tsx`, a new client section **"On-page SEO"** (in `src/lib/navigation.ts`, between Rankings and Backlinks).
- **Permissions:** visible to roles that can see the client; editing needs `website.edit` (admin, manager, writer). Add it to `src/lib/roles.ts`.
- **Not connected:** an empty state with "Connect the client's WordPress with the LeadMaker Connector" → Connections, plus the download link.

## Layout

1. **Header:** site name and URL, SEO plugin badge, last sync, **Sync now**.
2. **Health banner** when there are critical flags: "Search engines are discouraged on this site", "Plugin outdated", "Connection needs attention".
3. **Issue strip** (StatStrip, URL filters `?issue=`):
   - All, Missing title, Missing description, Too long, Too short, Duplicates, Noindex on important page, Thin content, No focus keyword.
4. **Filters:** type (Pages / Posts / all), status, search (title or URL), builder; sort by issues, modified date, title.
5. **Table** (cards on phones):
   - Page (title + URL);
   - SEO title (with a character count chip);
   - Meta description (count chip);
   - Focus keyword;
   - Noindex;
   - Issues;
   - Modified.

   Clicking a row opens the **edit sheet**.
6. **The edit sheet:**
   - fields for SEO title, meta description, focus keyword (with suggestions from the client's tracked keywords, Rankings), canonical (advanced) and noindex (with a warning);
   - **a live Google preview** (desktop and mobile widths, truncation at about 580/920 px using a canvas text measure);
   - **"Suggest with AI"**: Claude writes 3 title/meta options from the page's content (`content.get`), the focus keyword, the client's business details and tracked keywords. The reviewer picks one or edits it; nothing is sent without a click;
   - **Save to site** (calls `updatePageSeo`; shows the conflict state when needed), and a link to the live page;
   - **History for this page:** each change with before → after, who, when, and **Undo**.
7. **Bulk:**
   - select rows, then "Suggest with AI for N pages". A review table with per-row accept or edit, then **Apply accepted**. Applied one at a time (each a `wp_changes` row), with a progress bar; failures are listed;
   - **Export CSV** (the same pattern as the Rankings downloads).
8. **Tabs:** Pages (default), **Redirects** (phase 8), **Schema** (phase 8), **History** (all changes, filter by person and date, Undo).

## AI suggestions (`src/features/wp-connector/ai.ts`)

- **Model and limits:** uses the existing Claude helper (`src/lib/ai/claude.ts`) and the AI spend limits (feature `website.seo_suggest`).
- **The prompt:** includes the page title, URL, the first ~2,000 words (text only), the focus keyword or the best tracked keyword matching the page, the business name, city and services, and a limit of 60/155 characters.
- **The output:** structured JSON, with `title`, `description` and `why` for each option.
- **Safety:** treats page content as data, not instructions. The output is validated (length, no quotes problems, no keyword stuffing: the keyword at most once in the title and once in the description).

## Server pieces

- **`queries.ts`:** `getWpPages(clientId, filters)` (paged 200, with server-side filters on `issues`), `getWpChanges`, `getWpConnection`.
- **`actions.ts`:** `updatePageSeo`, `revertChange`, `syncNow`, `suggestSeo(pageIds)`, `applySuggestions(rows)`.

## Checks
- [ ] **Pure:** truncation widths, issue counts, the suggestion validator.
- [ ] **Browser** (you sign in):
  - filters survive a reload; the edit sheet saves and the change shows in history;
  - Undo works; bulk AI on 5 pages, then apply;
  - phone width; dark mode.
- [ ] **Live:** the changed title and meta show in the page HTML after saving.
