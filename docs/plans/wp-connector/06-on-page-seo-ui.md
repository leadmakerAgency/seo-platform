# WP Connector · 06 · The "On-page SEO" page

**Goal:** a client page where the team sees every page and post, spots SEO problems, and fixes them one by one or in bulk, with AI help and full history.

> **As built (phase 6)**
> - **Route and menu:** `/clients/[slug]/on-page-seo`, "On-page SEO" between Rankings and AI visibility, for every role. Editing needs `website.edit` (admin, manager, writer; phase 5). Until `WP_CONNECTOR_ENABLED=1` only admins see the page's content. Without a connected site: an empty state with Connect WordPress and the plugin download.
> - **Database:** `0075_wp_issue_counts` (counts per issue, plus all pages and pages with issues, in one call; security invoker, so RLS applies) and `0076_wp_issue_score` (a stored sort column: important pages hidden from Google first, then the number of issues). Both applied.
> - **Page (`on-page.ts`, `components/on-page/`):**
>   - Header: the site's address, SEO plugin, when the pages were last read, **Sync now** (now allowed for `website.edit` too) and a site picker when a client has several sites.
>   - Banners: whole site hidden from Google, connection needs attention, editing not possible (the client switched "Update SEO" off, or the SEO plugin is one we can't edit).
>   - Issue strip (StatStrip) as filters (`?issue=`), plus search, type and sort (`?q=`, `?type=`, `?sort=`). All in the address, so a reload keeps them. 100 rows a page.
>   - Table in a container query: on narrow screens only the page and its issues; wider adds the SEO title, issues, changed date and the meta description.
>   - **Edit sheet:** SEO title, meta description, focus keyword (tracked keywords offered), canonical and noindex under "Advanced" (a warning when turning noindex on). Only the fields the site's SEO plugin has are shown. Character counts, and a **Google preview** measured in Arial with canvas (desktop only: about 580 px for the title, 920 px for the description). **Save to site** uses `updateWpPageSeo` (phase 5): a conflict shows the site's current values and "Use the site's values". The page's history with **Undo**; after an Undo the fields show the restored values.
>   - **Suggest with AI** (one page) and **bulk** (select up to 20, "Suggest with AI for N"): a review list with three options a page, each editable, then one change per page with a progress bar. Failures and conflicts are listed per page.
>   - **History tab:** the last 200 changes of the site with before → after, who and when, and Undo.
>   - **Download CSV:** every page matching the filter (no paging).
> - **AI (`ai.ts`, `seo-suggest.ts`):** Claude Haiku (`claudeJson`), feature `website.seo_suggest`, stops at the monthly AI budget (`dfs_ai_budget_problem`). The prompt has the page's text (read with `content.get`, at most 2,000 words), the focus keyword or the tracked keyword that best matches the page, and the business details (name, type, city, services, description). Page text is marked as data. Every option is checked: title 20–65 characters, description 60–160, no template variables or web addresses, the keyword at most once in each.
> - **Changed from the plan:** no Redirects and Schema tabs yet (phase 8); the preview is desktop only; one AI request is one page (bulk runs 4 at a time).
> - **Checks:**
>   - `wp-connector-check.ts`: 27 groups (suggestion rules, page text, keyword choice, preview cut).
>   - Browser, signed in, with the Test Client and a local WordPress (Playground, 10 pages, no SEO plugin): counts and filters; edit sheet save → the page's HTML had the new `<title>` and description, issues recalculated; Undo → the original title back and the fields refreshed; History tab; bulk selection and dialog; 1280 px dark mode and the narrow pane.
>   - **Not tested:** the AI itself (no `ANTHROPIC_API_KEY` on this machine; it said so clearly), the CSV download in the browser, a conflict from the page (tested in phase 5), and the live sites.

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
- [x] **Pure:** truncation widths, issue counts, the suggestion validator.
- [x] **Browser** (you signed in; AI not tested locally, see As built):
  - filters survive a reload; the edit sheet saves and the change shows in history;
  - Undo works; bulk AI on 5 pages, then apply;
  - phone width; dark mode.
- [ ] **Live:** the changed title and meta show in the page HTML after saving.
