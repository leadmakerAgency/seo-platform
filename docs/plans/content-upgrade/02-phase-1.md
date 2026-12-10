# Content upgrade · 02 · Phase 1: foundations (built 9 December 2026)

Status: built, not pushed. Migration `0102_content_foundations.sql` is applied to the database.

## What changed for the team

| Change | Where |
|---|---|
| **Drafts save by themselves** 15 seconds after the last change, and again when leaving the page through a link. Closing the tab with unsaved changes asks first. A line under the buttons says "Saving…", "All changes saved" or "Unsaved changes". Scheduled posts never save by themselves: saving one sends it to Zernio, so that stays a click | `components/post-editor.tsx`, `savePost(…, { quiet })` |
| **Posts list:** search (text or internal name), a platform filter, a count on every status filter, 50 a page with Previous / Next | `components/views.tsx`, `components/list-tools.tsx`, `getPostsPage` |
| **Articles list:** the same status filters with counts, search by title or keyword, 50 a page, undated drafts first then newest date | same, `getArticlesPage` |
| **Month strip:** "Needs attention" opens the list that holds the problem (posts or articles) and also counts scheduled posts on an account that needs reconnecting; "Google posts" opens published Google posts only; small hints say what is behind a number (for example "2 articles with SEO fields to paste") | `ProgressStrip`, `content_summary` |
| **X (Twitter) is no longer offered** as a place to post. Connections is unchanged | `getContentBase`, `BLOCKED_PLATFORMS`, database check |
| **Google images are checked before sending:** JPEG or PNG only, at least 400 × 300 | `checkTarget` |

## Under the hood

- **One call for the page header:** `content_summary(client, month)` replaces six separate
  queries (filter counts, the month's progress, what needs attention). It runs with the caller's
  own rights, so row level security decides what is counted.
- **Indexes:** search (`pg_trgm`) on post text, post names and article titles; "published in this
  range" on posts and articles; which posts use a file (`media_ids`); one redundant index dropped.
- **No paid Zernio usage from Content:**
  - `src/lib/zernio/content-guard.ts` lists the only Zernio paths Content may call; every call in
    `src/lib/zernio/content.ts` goes through it and anything else is refused before it is sent.
  - A post body naming X is refused in `createPost` / `updatePost`.
  - The database refuses a post target on X (`content_post_targets_platform_check`).
  - The shared Zernio client and the other pages' Zernio files were not changed.
- **Event kinds** in `content_events` are now checked by shape, so later phases add theirs
  without rewriting the constraint.
- **Article webhooks:** `blog.article.published` / `blog.article.failed` are handled
  (`processArticleEvent`: find our article, read it back from Zernio, store). **Not yet switched
  on:** the events are not added to the webhook subscription (`WEBHOOK_EVENTS`), because whether
  Zernio accepts those names on our account could not be tried without the Zernio key on this
  computer. Until then the hourly check keeps doing the job, as before.

## Checks run

| Check | Result |
|---|---|
| Lint, typecheck, production build | Pass |
| `content_summary` as the service role | Correct numbers for a real client |
| Search, platform filter, sorting and paging queries against the database | Run without error; a page past the end falls back to page 1 (found and fixed here) |
| Anonymous visitors cannot call `content_summary` | Confirmed |
| Supabase advisors after the migration | Nothing new: only "index not used yet" notes, expected for new indexes |

## Not checked, be aware

- **Not seen in a browser while signed in.** The local app needs a login that was not available
  here, so autosave, the new lists and the strip were checked by the build and by running their
  queries, not by clicking through them. Worth a five-minute look after the push: write a draft,
  wait 15 seconds, reload; search and page the lists.
- **The database has no posts today** (0 posts, 1 article), so paging and the platform filter were
  tested for correct queries, not against hundreds of rows.
- **`database.types.ts`:** the entry for `content_summary` was added in the exact form the
  generator writes, because the full file (312 KB) could not be regenerated through the tool
  from this session. Regenerating it the usual way should produce no difference.

## Moved out of Phase 1

- **Splitting the two large editors and `actions.ts` into smaller files.** It changes no
  behaviour and could not be clicked through here, so it is done at the start of the phase that
  next rebuilds each one (the calendar and composer in Phase 2/4, the article editor in Phase 6),
  where it can be tested together with real changes. New code in this phase went into new files.

## After the push

1. Nothing to click: the migration is already applied and is additive.
2. Once `ZERNIO_API_KEY` is available for the remaining Phase 0 reads, add the two article events
   to the subscription and click **Register webhook** in Connections.
