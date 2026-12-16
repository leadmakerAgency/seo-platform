# Keyword placement: where each tracked keyword appears on the client's site

Status: **built 16 December 2026** with the recommended decisions D1–D10 (section 13 lists what
changed on the way).

## What this feature is, in one paragraph

Every tracked keyword gets an answer to "where is it on the site?". The app reads the client's
live pages and the articles written in the app, finds each tracked keyword in them, and shows the
result in three places: on the Rankings page (per keyword: which pages and articles contain it),
on a new "On the site" tab (per page: which keywords it contains), and in the article editor
(every tracked keyword marked in yellow while you write, with a list of the ones used and the ones
still missing). It also records the one page each keyword is meant for, so the team can follow the
"one keyword, one page" rule from the keyword playbook and get a warning when two pages compete.

It costs nothing to run: pages are read with plain web requests. No DataForSEO, no Claude.

---

## 1. What exists today (checked in the code and the database)

| Area | What is there | What is missing |
|---|---|---|
| Tracked keywords | `keywords` (phrase, topic, tracked, archived). One phrase per client. Changed only through `add_keywords` / `replace_keyword` / `archive_keyword` / `track_candidate` | No link from a keyword to a page. No record of where a keyword is used |
| Ranking page | Each weekly check stores the URL that ranks (`keyword_ranks.url`). Shown as "Ranking page" in the Keywords table | This is the page Google chose, not the page we intended, and not where the keyword is written |
| Article editor | Tiptap 3.33 (`article-editor.tsx`), body saved as HTML in `content_articles.body_html`. The editor already receives the client's tracked keywords for the Focus keyword picker. One check: "Focus keyword in the title or first paragraph" (exact text only) | No highlighting. No list of keywords used. Only the focus keyword is looked at |
| Article ↔ keyword | `content_articles.keyword_id` and `focus_keyword`; `content_ideas.keyword_id` | One keyword per article. Other keywords inside the text are invisible |
| WordPress Connector sites | `wp_pages` holds every page and post: URL, title, SEO title, meta description, focus keyword, word count, modified time. Synced every 6 hours | **No page text is stored.** The plugin's `content.get` returns raw text only for normal pages; for Elementor, Divi, Bricks, Beaver, Oxygen and WPBakery it returns nothing |
| Git sites | We commit article Markdown. Pages built outside the app are not read | Same gap |
| Other sites | Only the domain is known (`clients.website`) | Nothing is read |
| Safe page reader | `src/features/backlinks/ai-search/fetcher.ts`: refuses private addresses, 8 seconds, 1.5 MB, one request a second per site, HTML only, detects pages that need JavaScript | Built for other people's sites: it keeps only 14,000 characters and doesn't keep headings apart |
| Text matching | `matchBrands` (AI visibility) finds brand names in text | Not built for phrases, word forms or counting |
| Tests | The repo has no unit-test runner | The matcher needs one (section 9) |

Live numbers today: 6 clients, all with a website; 21 tracked keywords (20 on one client);
2 articles; 1 WordPress Connector site (6 pages) and 1 Git site. So the first scan is tiny, and
the design below is sized for roughly 100 clients × 500 pages × 60 keywords.

**Why read the live page instead of asking WordPress:** the live page is the only source that
works for every kind of site and for page builders, and it is exactly what Google reads. The
WordPress inventory is still used to discover pages and to know when one changed.

---

## 2. What "the keyword is present" means

This is the heart of the feature, so the rules are fixed here and tested before anything else is
built. They follow how Yoast SEO matches a focus phrase (all the important words in one sentence,
in any order; word forms such as "quote" and "quotes" count), with stricter labels.

### 2a. Three levels

| Level | Rule | Example for the keyword "car insurance phoenix" |
|---|---|---|
| **Exact** | The words appear together, in order. Case, accents, punctuation and plural endings are ignored | "the best **car insurance Phoenix** drivers can get", "Car-Insurance, Phoenix" |
| **Close** | Every important word appears in the same sentence or heading, any order, with common word forms | "**insurance** for your **car** in **Phoenix**" |
| Not present | Some words are missing | "car insurance in Arizona" |

Exact and close are always shown apart ("3 exact, 2 close"). A page counts as "has the keyword"
with either level. Only **exact** matches are coloured strongly; close matches get a lighter mark.

### 2b. Text clean-up before matching (the same for keywords and pages)

- Lower case; accents folded (é → e); curly quotes and dashes made plain.
- Punctuation becomes a space. "&" equals "and". A hyphen matches both joined and split
  ("e-mail" = "email" = "e mail").
- Possessives dropped ("plumber's" = "plumber").
- Plurals: s / es / ies ↔ singular, per word. For English, a small stemmer adds -ing and -ed
  forms for **close** matches only. Other languages (from the location's language) use plain
  words plus plurals at first.
- Small words (a, the, in, for, of, to, near, me, best…) are ignored for **close** matches, so
  "plumber near me" is close-matched by "plumber" plus the city if the keyword has one. A
  keyword made only of small words is matched exactly, never loosely.
- A match never crosses a paragraph, heading or list-item boundary, and never matches inside
  another word ("seo" does not match "seoul").
- Web addresses, code blocks and image file names inside the text are skipped.

### 2c. Where on the page it was found

Each page is split into zones, because a keyword in the title matters far more than one in a
footer.

| Zone | Source |
|---|---|
| Web address | The path of the URL ("/car-insurance-phoenix") |
| SEO title | `<title>` |
| Meta description | `<meta name="description">` |
| Main heading | `<h1>` |
| Other headings | `<h2>` to `<h6>` |
| Text | The main content, with menu, header, footer, sidebar, scripts and forms removed |
| First 100 words | A yes/no on the start of the text |
| Image descriptions | `alt` text |
| Links pointing here | The clickable text of links on **other** pages of the site that lead to this page |

For every keyword on every page we store: level, a count per zone, and up to three short quotes
(160 characters) showing the keyword in its sentence.

### 2d. Overlapping keywords

"car insurance" sits inside "cheap car insurance phoenix". Each keyword is counted on its own.
In the editor the longest match gets the highlight, and its tooltip names every keyword it
covers.

### 2e. Site-wide matches

A keyword found on more than 80% of pages (usually the brand name, or a service in the menu) is
labelled **"On every page"** and collapsed to one line, so it doesn't bury the useful results.

### 2f. Not a target to maximise

Google's spam rules penalise unnatural repetition, and say it is about pattern, not a count. So
the feature never shows a score that goes up with repetition, never asks for "more", and shows a
quiet note when a keyword is more than about 2.5% of an article's words: "Used a lot. Check it
reads naturally."

---

## 3. Where the text comes from

### 3a. Finding the pages (weekly, and on demand)

In this order, merged into one list per client, with duplicates removed:

1. **Sitemaps.** `robots.txt` → every `Sitemap:` line; then `/sitemap.xml`, `/sitemap_index.xml`,
   `/wp-sitemap.xml`. Sitemap indexes are followed two levels deep. `lastmod` is kept.
2. **WordPress Connector inventory** (`wp_pages`, status published, has a URL). Gives page type,
   modified time and the page's own SEO title when the live read fails.
3. **Articles published from the app** (`coalesce(wp_url, live_url)`), so a new article is known
   the minute it goes live.
4. **Links from the home page**, two clicks deep, same site only. Used when there is no sitemap.
5. **Pages Google already ranks** (`keyword_ranks.url`, ranking scan URLs).
6. **Added by hand** (a team member pastes a URL).

Rules for the list:

- Same site only: the client's domain with and without "www", plus any connected site's domain.
- One row per real page: http/https, "www", trailing slash, upper/lower case host and tracking
  parameters are folded together. A page's `canonical` wins when it points elsewhere on the site.
- Left out by default: addresses with a query string, feeds, `/tag/`, `/category/`, `/author/`,
  `/page/2`, search pages, attachments, cart/checkout/account, PDFs and images. A client setting
  can change the patterns.
- A limit of **500 pages per client** (changeable). When a site has more, the order is: home,
  pages in the menu, target pages, ranking pages, newest first. The page says how many were left
  out.

### 3b. Reading a page

- A new, small reader built on the existing safe fetcher's address checks (private addresses
  refused, again after each redirect; 8 seconds; 1.5 MB; HTML only; one request a second per
  site; at most 3 redirects, same site only).
- It identifies itself honestly: `LeadMakerBot/1.0 (+https://shockwave.leadmaker.agency/bot)`,
  with a short public page that says who we are and how to block or allow it. Client-facing, so
  the name is LeadMaker.
- It obeys the site's `robots.txt` for that name and for `*`.
- It sends `If-None-Match` / `If-Modified-Since`, so an unchanged page costs one tiny request.
- Text is kept up to 60,000 characters per page (about 10,000 words). Longer pages are cut and
  marked.
- Page states the team sees: Read · Not changed · Gone (404/410) · Moved (redirects elsewhere) ·
  Blocked (401/403/429, usually a firewall) · Needs JavaScript (the HTML is an empty shell) ·
  Hidden from Google (`noindex`) · Too big · Error (retried later, never treated as gone).
- For a **blocked** or **JavaScript** page on a WordPress Connector site that isn't made with a
  page builder, the text is read through the plugin's existing `content.get` instead.

### 3c. Articles in the app

Articles don't need reading from the web. Their title, SEO title, meta description, slug and
body are matched straight from `content_articles` every time one is saved (about a millisecond
of work), including drafts. A draft is shown as **"In a draft"**, never as "on the site". When
an article is live, its row is linked to the site page with the same address so it is counted
once.

### 3d. When things are re-read

| Trigger | What happens |
|---|---|
| Every week, on the client's ranking-check day | Find pages again; re-read every page (unchanged ones answer "not changed") |
| An article is published or updated on the site | That one address is read as soon as it is live |
| An On-page SEO change is applied | That page is read again |
| The Connector sync sees a page was modified | That page is read at the next run |
| A keyword is added, replaced or brought back | **No pages are read.** The stored text is matched again in the background, in seconds |
| A keyword is archived | Its results are hidden, and removed when the keyword is deleted |
| The client's website address changes | Old pages are marked gone; a fresh find-and-read starts |
| "Scan now" (managers, at most once an hour per client) | Find pages and read them now |

Storing the page text is what makes "add a keyword and see where it already is" instant.

---

## 4. The target page of a keyword

The keyword playbook's first rule is one keyword, one page. Today that lives in a spreadsheet.

- Each keyword can have one **target page**: a page from the site list, an article in the app
  (even a draft), or a typed address for a page that doesn't exist yet ("planned").
- Set from the keyword's detail panel, from a page's panel, or automatically suggested: when an
  article's Focus keyword is a tracked keyword and the keyword has no target, publishing offers
  "Make this article the target page for 'x'?".
- For the target page the panel shows a short checklist, each line a plain yes or no:
  in the SEO title · in the main heading · in the first 100 words · in the text · in the web
  address · in the meta description · other pages link to it with these words.
- Three warnings follow from it (section 6c).

---

## 5. Database

Migrations start at `0111` (the last one today is `0110`). All new tables carry `client_id` with
`on delete cascade`, row level security in the usual pattern (the team reads clients it can see;
writes only through functions), and nothing in storage, so deleting a client needs no new step.

| Object | What it holds |
|---|---|
| `site_pages` | One row per page: client, address, address key (for duplicates), kind (home, page, post, other), where it was found (sitemap, connector, article, link, ranking, manual), SEO title, meta description, main heading, word count, language, canonical, hidden from Google, HTTP status, read state, change fingerprint, `etag`, `last_modified`, first seen, last read, last changed, next read, failures in a row, gone since, linked `article_id`, linked `wp_id` |
| `site_page_texts` | The kept text of a page, split by zone (headings, text, image descriptions, incoming link words). Separate table so page lists stay fast. Only the server reads it |
| `keyword_page_hits` | One row per keyword × page that matches: level (exact or close), counts per zone, in first 100 words, quotes, when matched. Primary key (keyword, page) |
| `keyword_article_hits` | The same for articles in the app (keyword × article), written on save |
| `keyword_placement_events` | A small log: keyword appeared on a page, disappeared from a page, target set or changed. Feeds warnings, the monthly summary and "what changed this week" |
| `keywords` (new columns) | `target_page_id`, `target_article_id`, `target_url` (planned page), `target_set_by`, `target_set_at`. At most one of the three targets is filled |
| `site_scan_settings` | Per client: on/off, page limit, extra leave-out patterns, extra sitemap addresses, last find, last full read, paused reason |
| `site_scan_runs` | One row per run: what started it, state, pages found / read / changed / failed, started, finished, error. Claimed with a heartbeat so a stopped run is picked up again |
| Notification kinds | `keyword_dropped` (a keyword left its target page), `site_unreadable` (the site blocked us or needs JavaScript for most pages) |

Functions (same style as Rankings):

- Team: `set_keyword_target`, `clear_keyword_target`, `add_site_page` (by hand),
  `hide_site_page` / `show_site_page`, `request_site_scan`, `save_site_scan_settings`. All check
  `rankings.manage`.
- Reads: `keyword_placement(client)` (per keyword: pages, articles, target, warnings, in one
  call for the Keywords table), `site_pages_list(client, filters)`, `site_page_detail(page)`,
  `keyword_placement_summary(client)` (the Overview line).
- Job (service role only): `site_scan_claim`, `site_scan_store_pages`, `site_scan_store_page`
  (text + hits in one call, writes the events), `site_scan_finish`, `site_rematch_claim`.
- `add_keywords`, `replace_keyword`, `track_candidate` and bring-back queue a re-match.
  `replace_keyword` copies the old keyword's target to the new one.

Sizes: 500 pages × 60,000 characters is about 30 MB of text per large client before Postgres
compresses it. Hits are small. Old events are trimmed after 13 months.

---

## 6. Screens

Everything here is for the team. **Clients never see it** (not in the portal, not in the approval
page, and not in the monthly report unless decided in section 10).

### 6a. Article editor (the yellow marks)

- **How it is drawn:** as editor decorations (a ProseMirror plugin), not as formatting. A
  decoration is paint on top of the text. It is never part of the article, so it is not saved,
  not copied, not sent to WordPress or Git, not shown to the client and not touched by the HTML
  clean-up. Undo, autosave and the AI rewrite are unaffected.
- **Colours:** the Focus keyword in strong yellow; other tracked keywords in light yellow; close
  matches with a dotted yellow underline instead of a fill. Built from the existing warning
  colours, checked for contrast in light and dark mode. Never colour alone: hovering a mark names
  the keyword, and the side panel lists everything.
- **A switch** in the toolbar, "Highlight keywords", on by default and remembered per person.
- **New side panel "Keywords in this article"** (under Checks):
  - the Focus keyword first, with its checklist (title, first paragraph, a heading, text, SEO
    title, meta description, web address) and count;
  - then every other tracked keyword found, with its count; clicking one jumps to the next place
    it appears;
  - then "Not in this article yet", folded closed, as a reminder list (click to copy);
  - the "used a lot" note when it applies.
- **A guard against two pages for one keyword:** when the Focus keyword already has a target
  page that isn't this article, the panel says so and links to that page: "This keyword already
  has a page. Write about a different question and link to it." This is the playbook's rule 3,
  applied at the moment it matters.
- **Title, SEO title and meta description** are plain text boxes, so they get a line under them
  ("Contains: car insurance phoenix") instead of marks.
- **Speed:** matching runs only when the text changes, after a short pause, one paragraph at a
  time. A 5,000-word article with 60 keywords stays instant.
- Works in read-only mode too (published articles, viewers).

The existing check "Focus keyword in the title or first paragraph" moves to the new matcher, so
"Car Insurance in Phoenix" finally counts for "car insurance phoenix" as a close match.

### 6b. Rankings → Keywords

- **New column "On the site"** in the Keywords table: "3 pages", "1 page + 1 draft", "Not yet",
  with a small target mark when the target page has the keyword in its title and main heading.
- **New filters:** Not on the site · No target page · Competing pages · Target page missing it.
- **In the keyword's detail panel, a new section "Where it appears":**
  - the target page with its checklist, and a "Set target page" picker;
  - pages on the site, strongest first (title and main heading matches at the top), each with
    zone tags (Title, Heading, Text ×4, Meta, Address), exact or close, and one quote;
  - articles in the app, with their status (Draft, Scheduled, Live) and a link to the editor;
  - "On every page" collapsed to one line;
  - the ranking page from the last check, marked when it differs from the target.
- The CSV export gains: pages count, target page, target has it in the title (yes/no).

### 6c. Warnings (shown as tags on the keyword, and as filters)

| Tag | When | What the team should do |
|---|---|---|
| **Not on the site** | No live page has it, exact or close | Add it to its target page, or plan a page |
| **No target page** | The keyword has none | Choose one |
| **Target page missing it** | The target is live and has no exact match in title, main heading or text | Edit the page (On-page SEO for Connector sites) |
| **Competing pages** | Two or more live pages have it, exact, in the SEO title or main heading | Follow playbook rule 5: re-point links, re-angle one page, or merge |
| **Google ranks another page** | The last two checks rank a page that isn't the target | Same as above |
| **Dropped** | It was on its target page at the last read and isn't now | Check who edited the page |

Only **Dropped** sends a notification (to the client's owner and managers, at most one a day per
client, listing every keyword). The rest are quiet tags.

### 6d. Rankings → new tab "On the site"

The same data, turned around: one row per page.

- Columns: page (title and address), kind, keywords found (up to 3 tags, then "+4"), target of
  (the keywords this page is the target for), words, last read, state.
- Filters: Pages with no keyword · Blog articles · Target pages · Could not be read · Hidden
  from Google.
- A page's panel: its keywords by zone, the quotes, and a **text preview with the same yellow
  marks** as the editor (plain text, never the page's own HTML). For Connector sites, a link to
  the page in On-page SEO; for app articles, a link to the editor.
- The header shows: pages found, pages read, last scan, next scan, a "Scan now" button, and a
  clear banner when the site blocks us or needs JavaScript, with what to do about it.
- Scan settings (page limit, patterns to leave out, extra sitemaps, pause) sit in Rankings →
  Settings as one new card.

### 6e. Smaller touches

- **Overview**, in "Where they show up": one line, "14 of 20 keywords are on the site · 3 have
  no target page", linking to the filtered Keywords table.
- **On-page SEO** (Connector sites): a "Keywords" column and, in the page panel, the tracked
  keywords found on that page; the Focus keyword picker lists those first.
- **Content list and plan board:** a small "4 keywords" tag on each article.
- **Notifications bell:** the two new kinds.

---

## 7. The background job

- New route `/api/cron/site-scan`, called by pg_cron every 10 minutes with a Vault token (the
  same pattern as `content-publish` and `reports`), 45 seconds of work per call.
- Each call: finish queued re-matches first (no web requests), then claim clients whose scan is
  due and read their pages, one request a second per site, several clients in parallel. A scan
  that runs out of time continues at the next call from where it stopped.
- 500 pages at one a second is about 9 minutes of reading, spread over about 12 calls. Weekly
  scans are spread across the week by the client's ranking-check day.
- Failures back off: a page that errors is retried after 1 hour, 6 hours, then with the next
  weekly scan. A site that blocks 5 pages in a row stops for the day and raises
  `site_unreadable`.
- Straight after "Scan now", an article going live, or a keyword change, the work also starts in
  the background of that request (`after()`), so the team doesn't wait for the next call.
- Paused clients and clients being deleted are skipped, like every other job.

---

## 8. Safety, privacy and limits

- **Only the client's own site is read**, and only public pages. Private addresses and other
  hosts are refused, again after every redirect.
- **Page text is untrusted.** It is stored and shown as plain text, never as HTML, and never
  placed in a Claude prompt by this feature. If a later phase does that, it goes inside the
  existing `untrusted()` fence.
- **No secrets, no logins, no forms.** The reader only sends GET requests.
- **Polite:** one request a second, honest name, `robots.txt` obeyed, unchanged pages skipped.
- **Costs:** none. If a paid page-rendering service is ever added (section 11), it must go
  through `src/lib/dataforseo/client.ts` with the client and the run, as the Costs rule says.
- **Permissions:** everyone who can open the client sees the results and the highlights.
  Setting targets, adding or hiding pages, scan settings and "Scan now" need `rankings.manage`.
- **What it can't see:** words inside images, text that only appears after JavaScript runs,
  pages behind a login, and anything the site's firewall refuses. Each case is named on the page
  instead of silently showing "not found".

---

## 9. Things that could go wrong, and the answer

| Case | Answer |
|---|---|
| Site made with a page builder | The live page is read, so the builder doesn't matter |
| Site needs JavaScript (some React, Wix or Webflow setups) | State "Needs JavaScript", with a count. Connector fallback where possible. Paid rendering is a later option |
| Firewall blocks us (Cloudflare, Wordfence) | State "Blocked", and the banner gives the name to allow. The `/bot` page explains it for the client's developer |
| Sitemap lists 20,000 pages | The 500-page limit with the priority order; the count left out is shown |
| No sitemap | Links from the home page, two clicks deep |
| The same page under several addresses | Address key + canonical fold them into one |
| A page moved | The redirect is followed on the same site; the row takes the new address and keeps its history |
| A page was deleted | "Gone" after two failed reads in a row; its results are hidden; a target pointing at it raises "Target page missing it" |
| The site is down for a day | Errors never count as gone; nothing is reported as dropped |
| Keyword in the menu or footer | Menu and footer are removed from the text; a keyword on 80%+ of pages is "On every page" |
| Brand keywords | Same "On every page" treatment |
| Misspelled tracked keyword | Matched as written. No guessing |
| City written differently ("AZ" / "Arizona") | Not matched. The keyword list is the place to fix it |
| "near me" keywords | "near" and "me" are small words, so the rest of the phrase decides a close match |
| Several languages on one site | All pages are read; a page's language is kept so a later filter is possible |
| Keyword replaced | The new keyword inherits the target; results are matched again from stored text |
| Client with two connected websites | Both hosts are allowed; pages carry their host |
| A published article edited directly on the site | The weekly read picks up the live text; the app's own copy keeps its own results |
| Highlight leaking into the published article | Impossible by design: decorations are never part of the saved text. A test proves the saved HTML is unchanged |
| Long article slows the editor | Matching is per paragraph, after a pause, only on change |
| Two people's edits | No effect: highlights are local to each browser |
| Client deleted | Every new table cascades |
| Wrong matches destroy trust | A fixed list of test sentences (below) must pass before the feature ships |

**Tests.** The repo has no test runner, so Phase 1 adds one (Node's built-in runner, no new
service) with:

- about 150 fixed sentence/keyword pairs covering every rule in section 2;
- saved copies of real page HTML (a normal WordPress page, an Elementor page, a Git/Astro page,
  a JavaScript shell, a page with a huge menu) with the expected zones;
- a check that an article's saved HTML is byte-for-byte the same with highlighting on and off;
- rolled-back SQL tests for every function (roles, one target per keyword, cascade, the re-match
  queue, the dropped event firing once).

---

## 10. Decisions for you (my recommendation first)

| # | Question | Recommendation |
|---|---|---|
| D1 | Name and place | **"On the site"**: a column and panel on Rankings → Keywords, plus a new Rankings tab. No new item in the client menu |
| D2 | What counts as present | **Exact and close, shown apart.** Or exact only (simpler, but misses "insurance for your car in Phoenix") |
| D3 | What gets highlighted in the editor | **Every tracked keyword, with the Focus keyword stronger.** Or the Focus keyword only |
| D4 | Do drafts count | **Shown as "In a draft", not as on the site** |
| D5 | Target page per keyword | **Build it now.** It is what turns a list of matches into the one-keyword-one-page rule |
| D6 | Page limit and rhythm | **500 pages per client, re-read weekly** and on the events in 3d |
| D7 | Pages that need JavaScript | **Say so and move on** for now. Paid rendering later if a real client needs it |
| D8 | Notifications | **Only "Dropped" and "site can't be read".** Everything else is a quiet tag |
| D9 | Do clients see any of it | **No.** A line in the monthly report ("12 of your 20 keywords now have a page") can come later |
| D10 | Reader's name | **LeadMakerBot**, with a public `/bot` page, obeying robots.txt |

---

## 11. Build phases

Each phase ends with typecheck, lint, the tests, a clean build, and is pushed only when you say
"Push it". Phases 1 and 2 give you the yellow highlight quickly; the site reading follows.

| # | Phase | What you get at the end |
|---|---|---|
| 0 | **Checks before building.** Read the six clients' sitemaps and home pages once (free, public pages) to see sizes, page builders, firewalls and JavaScript sites. Confirm the decisions above | A one-page findings note; the plan adjusted if a real site surprises us |
| 1 | **The matcher.** One shared module (`src/lib/keyword-match/`) used by the browser and the server: clean-up, word forms, exact and close matching, zones, quotes. The test runner and the fixed test list | Tests pass. Nothing visible yet |
| 2 | **Article editor.** Yellow marks, the toolbar switch, the "Keywords in this article" panel, the lines under title / SEO title / meta, the improved Focus keyword check | The highlight works on every article, with no database change |
| 3 | **Database.** Migrations `0111` onward: tables, functions, security, notification kinds, the re-match queue, article results written on save, types regenerated, SQL tests | Article results are stored; the "already has a page" guard works in the editor |
| 4 | **Reading the site.** Page finder, reader, zone extractor, the job route and its schedule, the `/bot` page, the event triggers in 3d | Pages and results fill in for every client |
| 5 | **Rankings → Keywords.** The "On the site" column, the filters, "Where it appears" in the panel, target page picker, CSV columns | The per-keyword answer you asked for |
| 6 | **Rankings → "On the site" tab.** Pages table, page panel with the highlighted preview, scan header, "Scan now", settings card | The per-page view |
| 7 | **Warnings and small touches.** The six tags, the "Dropped" and "can't be read" notifications, the Overview line, On-page SEO and Content list tags | The feature starts telling the team what to fix |
| 8 | **Docs and polish.** `docs/architecture.md`, the `CLAUDE.md` rule, the keyword playbook updated (the spreadsheet step goes away), empty states, mobile check | Done |

**Later, not in this build** (each a separate decision):

- Paid rendering for JavaScript sites.
- A plugin operation that returns a page's rendered text (needs a plugin release, which is your
  step).
- Search Console searches per page, to show what each page really gets found for.
- Claude suggesting where a missing keyword would fit naturally in a page.
- Internal link suggestions from the "links pointing here" data.
- A client-facing line in the monthly report.

---

## 12. Files this will touch

- **New:** `src/lib/keyword-match/**`, `src/features/keyword-placement/**` (queries, actions,
  schemas, scanner, extractor, components), `src/app/api/cron/site-scan/route.ts`,
  `src/app/bot/page.tsx`, `supabase/migrations/0111…`, `docs/plans/keyword-placement/`.
- **Changed:** `src/features/content/components/article-editor.tsx` and `constants.ts`
  (highlight, panel, check), `src/features/content/actions.ts` (results on save),
  `src/features/rankings/components/keywords-view.tsx`, `section-tabs.tsx`, `settings-view.tsx`
  and the Rankings page (column, panel, tab), `src/features/rankings/queries.ts`,
  the Overview visibility panel, On-page SEO page table, Content list rows,
  `src/components/layout/notifications-bell.tsx`, `src/proxy.ts` (public `/bot`),
  `src/app/globals.css` (two highlight colours), `src/lib/supabase/database.types.ts`,
  `package.json` (a `test` script), `docs/architecture.md`, `CLAUDE.md`,
  `docs/design-system.md` (the highlight colours).

---

## 13. Built (16 December 2026)

Phase 0 findings: all six client sites are plain HTML with a `<main>` section and a sitemap (7 to
190 pages); none blocks us or needs JavaScript.

What changed from the plan:

- **Migrations:** `0111` kinds, `0112` tables, `0113` functions and the job's token, `0114` the
  schedule (applied with the deploy).
- **Articles** are queued by a database trigger, so every way of saving one (editor, AI, restored
  version, publishing) is covered, not only the Save button.
- **`.html` twins and other copies** are folded through the page's canonical address (Ted Shield had
  13). A canonical that points every page at the home page is ignored as a mistake.
- **Notifications** go to the owner and managers, or to admins when a client has neither.
- **"Make this its target page"** is a button in the article editor instead of a question when
  publishing.
- **The Focus keyword picker** in On-page SEO lists the keywords found on that page first; the page
  list shows them under the title instead of in a column.
- **The plan board** has no keyword tag; the article list does.
- Found while testing on real pages: "mining" was cut to "min" and matched "5 min read". Short words
  now keep their ending, and both cases are in the tests.
