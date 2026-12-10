# Content upgrade · 00 · Plan

Written 9 December 2026. **Status:** phases 1 to 9 are built (see `02-phase-1.md` and
`03-phases-2-9.md` for what was built, checked and left out); phase 0 is partly done
(`01-zernio-checks.md`); phase 10 is not started.
Earlier plans this builds on: `docs/plans/content/`, `docs/plans/git-cms/`, `docs/plans/wp-connector/`.

## 1. The short version

The Content page works: the team can write, schedule and publish posts and articles, and published
work counts toward the month's targets. What it lacks is everything *around* publishing that
modern content tools have: a plan for the month, a client saying "yes" before something goes out,
a calendar you can work in, help with writing, and numbers that show what a post achieved.

The upgrade has **one preparation phase and nine feature phases**. Each can be pushed on its own.
**Every phase is free at Zernio** (section 1a); the only part with any running cost is optional AI
drafting, which is paid to Anthropic, not Zernio.
The page keeps its five tabs; nearly everything new appears only when it is switched on or needed.

Two facts found during research change the order of work:

1. **Zernio's API version 1, which the whole app uses, is now "legacy". It is supported until
   7 March 2027.** After that it keeps working but without support, and new features only arrive in
   version 2. Moving to version 2 is its own phase (10) and should be done before March.
2. **The page is almost empty today** (1 post, 2 articles, 5 files in the database). Changing the
   shape of the tables is cheap now and gets harder with every client that starts using it.

## 1a. The rule: nothing that costs extra at Zernio

Set by the owner on 9 December 2026, **for the Content page only**: Content must add no extra
cost. The agency pays Zernio only the price per connected account: no add-ons, no metered extras,
no prepaid balance. The cost of Claude (Anthropic) is accepted and needed.

**Scope: this plan changes the Content page and nothing else.** The AI features and every other
cost on other pages (AI visibility, Backlinks, Rankings, Reviews, Reports, On-page SEO) stay
exactly as they are: their code, prompts, models, budgets and settings are not touched. Where the
Content upgrade could reach into another page, it is listed in section 1b and is either avoided or
left as a separate, later choice. Zernio's pricing
pages were read again with that rule in mind (`docs.zernio.com/pricing/*`, 9 December 2026).

**How Zernio charges.** On its current "usage-based" billing (pay per connected account), every
feature is included and there are no add-ons. Add-ons (Analytics, Inbox, Ads) exist only on older
"legacy" plans. Separately, a few things are metered or paid from a prepaid balance.

| Included in the per-account price (safe) | Costs extra (never used) |
|---|---|
| Publishing to Facebook, Instagram, LinkedIn, Google Business, YouTube, TikTok, Pinterest, Threads: unlimited posts, no fee per post | **Anything on X (Twitter):** $0.015 a post, $0.20 a post with a link, $0.005 per read, from a prepaid balance |
| Google offers and events, first comment, threads, labels, edit, take down, retry | Sent direct messages and broadcasts beyond 10,000 a month |
| Post results and best-time data (all `/analytics` routes), Google Business performance and search keywords | Automations (comment-to-message flows) beyond 2,000 runs a month |
| Reading and answering reviews and comments | Ads, the tracking tag for websites, phone/SMS, the Support Assistant, own OAuth apps |
| Webhooks, media upload and conversion, the check ("validate") tools | Auto top-up of the balance |
| WordPress articles through Zernio: unlimited, no fee per article | — |
| Profiles, team members, connect links, health checks, the billing and usage read-outs | — |

**What counts as a connected account** (the fee the agency already accepts): every social account,
and also **each WordPress site connected through Zernio and each Google Search Console site**.
Sites on the LeadMaker Connector or on Git cost nothing at Zernio. A disconnected account stops
being billed by the next day; one that only "needs reconnecting" should be assumed to bill until
it is removed.

**What this changes in the plan**

1. **Post results and best times stay** (Phase 8): they are included, not an add-on, on per-account
   billing. They are built for every platform **except X, for good** (no switch to turn X on).
2. **X is no longer offered in the Content composer.** Today the composer can post to X and warns
   about the cost. That is the one place Content can spend money at Zernio. Phase 1 removes X as a
   post target unless you decide otherwise (D6). Connections is not changed: X accounts stay
   connected and listed as they are. Content never switches on X analytics or X inbox
   (`xCapabilities`), which are off by default.
3. **A guard inside Content's own Zernio file** (`src/lib/zernio/content.ts`, Phase 1): Content's
   calls go through a short list of allowed paths (posts, media, validate, blogs, and from Phase 8
   the analytics reads). Anything else is refused before it leaves the server, so a later Content
   change cannot start spending by accident. A test checks the list. The shared client
   (`src/lib/zernio/client.ts`) and the other pages' Zernio files are left alone.
4. **Phase 0 confirms the billing type with free read-only calls** before anything is built:
   `GET /v1/billing` (`billingSystem` must be the usage-based one, not legacy), `GET /v1/balance`
   (balance may be $0; auto top-up must be off), `GET /v1/user/analytics-access` and
   `/inbox-access`. If the account turned out to be on a legacy plan, results and best times would
   be dropped instead of buying an add-on. These are read-only checks; they change nothing.
5. **Nothing else in the plan touches Zernio's paid side.** The monthly plan, calendar, approval,
   comments, templates, media library, bulk tools, history, tracking tags on links and the
   all-clients page run entirely in our own app and database.

**Outside Zernio, for a complete picture of cost:**

| Part | Cost |
|---|---|
| AI drafting (Phase 6) | Uses Claude, an accepted cost. It runs through the existing helper (`src/lib/ai/claude.ts`) and stops at the existing shared monthly AI budget, both used as they are and not changed. Roughly $0.01 for a set of posts, $0.03–$0.06 for an article draft. Content gets its own daily cap per client so it cannot use up the budget the other pages rely on. It is the only phase with a running cost (D5) |
| Approval emails (Phase 5b) | Sent through the email sender the app already uses for monthly reports and review requests. No new service |
| Database and file storage | The existing Supabase project. The new tables are small; version history is capped; unused article images get cleaned up, which lowers storage |

## 1b. Where Content touches other pages, and what the plan does about it

| Place | What the plan does |
|---|---|
| AI on other pages (AI visibility, Backlinks, Rankings, Reviews, Reports, On-page SEO) | **Not touched.** No change to their files, prompts, models, feature names, limits or budgets |
| `src/lib/ai/claude.ts` and the shared AI budget (`dfs_settings`, `dfs_ai_budget_problem`) | **Used, not changed.** Content adds its own feature names (`content.*`) in the call log and its own daily cap |
| Shared Zernio client and other pages' Zernio files (`client.ts`, `reviews.ts`, `analytics.ts`, `schemas.ts`) | **Not changed.** The guard and the move to API v2 are done only in `src/lib/zernio/content.ts` and `content-schemas.ts` |
| Connections page | **Not changed.** X and WordPress-through-Zernio accounts stay as they are; only the Content composer stops offering X |
| Client portal (`/c/<token>`) | **Added to, not changed:** one new section "Content to approve" with its own two database functions. Existing requests and their functions stay as they are |
| Overview and `work_items` | **Not changed.** Counting of articles and Google posts stays as it is. A target for social posts (D2) would touch the Overview, so it is left out of this plan |
| Monthly report | **Not changed by default.** Showing post results in the report is a separate yes (D13); without it, results show only on the Content page |
| Client delete (`request_client_delete`) | New content tables are removed with the client automatically. Waiting approvals of a client being deleted are ignored by Content's own job, so the delete functions are not edited |
| Notifications bell, navigation, roles | Small additions only (new notification kinds, one menu entry for the all-clients Content page, one new permission). Nothing existing is altered |
| Zernio webhook handler (`features/connections/webhooks`) | One added branch that passes the new article and results events to Content, as it already does for post events. Existing branches are not edited |
| Cron jobs | Content's own job (`content-publish`) gains the approval and cleanup steps. The results sync is added to it too, not to other pages' jobs |

## 2. How the research was done

- **The code:** `src/features/content/`, the three routes under `clients/[clientSlug]/content/`,
  `src/features/git-sites/`, `src/features/wp-connector/` (publishing parts),
  `src/lib/zernio/content.ts`, the `content-publish` and `zernio-sync` cron routes, the report's
  content sections (`src/features/reports/gather/stored.ts`) and the client portal.
- **The database** (read-only queries on `wervcffooayfcqikrplj`): columns, checks, indexes, policies,
  functions, triggers, buckets and cron jobs of the six `content_*` tables.
  The Supabase advisors were **not** run for this plan; Phase 1 runs them.
- **Other tools** (their own product and help pages, plus review themes on G2): Buffer, Later,
  Hootsuite, Sprout Social, Planable, ContentStudio, CoSchedule, SocialPilot, Agorapulse, Sendible,
  Metricool, Loomly.
- **Zernio's API docs** (`docs.zernio.com`, read 9 December 2026). Anything marked *(check in
  Phase 0)* was read in the docs but not yet tried against our account.

## 3. What exists today, and where it is weak

### 3.1 What works well (keep it)

- **Safe sending.** One send at a time (`content_claim_send`), a retry-safe key per version
  (`sendKey`), results stored only by service-role functions, webhooks treated as a hint and the
  post read back from Zernio.
- **Safe writing.** The tables are read-only to the team (one `select` policy each); every write
  goes through a function that checks the role and the client. The upgrade keeps this rule.
- **Three ways to publish an article** (Zernio WordPress, LeadMaker Connector, Git sites) behind one
  editor.
- **Counting.** Published articles and Google posts become `work_items` by trigger, so the Overview
  and the monthly report already agree with the Content page.

### 3.2 Front end

| # | Weakness | Where |
|---|---|---|
| F1 | The post composer never autosaves and does not warn before leaving with unsaved changes (the article editor does both). A closed tab loses the post | `components/post-editor.tsx` |
| F2 | Posts list: no search, no paging (first 300 only), no filter by platform or person, no multi-select. The filter counts are never filled (`counts={{}}`) | `page.tsx`, `views.tsx` |
| F3 | Articles list: no filters, no search, first 300 only, sorted by last edit instead of date | `views.tsx`, `queries.ts` |
| F4 | Calendar: nothing can be dragged; no filters; a day shows 4 items then "N more" jumps to the week view; drafts without a date are invisible; no picture of the post; a click always leaves the page | `views.tsx` |
| F5 | Month strip: "Needs attention" always opens the *posts* list even when the failure is an article; "Google posts this month" opens all published posts, not Google ones | `views.tsx` `ProgressStrip` |
| F6 | "Needs attention" only knows failures. It misses: SEO fields still to paste, scheduled posts on an account that needs reconnecting, a month running behind its target | `queries.ts` `getContentBase` |
| F7 | Media: only a type filter, done in the browser; first 500 files; no search, tags or bulk upload feedback | `components/media-library.tsx` |
| F8 | Two very large components (about 1,200 lines each) hold writing, publishing, checks and preview together. New features would make them unmanageable | `post-editor.tsx`, `article-editor.tsx` |
| F9 | Google posts can only be a plain update with a button. Offers and events, the two kinds local businesses use most, are missing | `constants.ts`, `post-editor.tsx` |
| F10 | The local check lets a WebP or GIF image through for Google Business, which only takes JPEG or PNG of at least 400×300. The error only appears when Zernio answers | `constants.ts` `checkTarget` |

### 3.3 Back end

| # | Weakness | Where |
|---|---|---|
| B1 | Everything calls Zernio API v1 (legacy, supported until 7 March 2027) | `src/lib/zernio/` |
| B2 | WordPress articles sent through Zernio are checked by polling once an hour. Zernio now sends `blog.article.published` and `blog.article.failed` webhooks; `docs/plans/content/00-research.md` still says there are none | `server.ts` `reconcileContent` |
| B3 | Nothing is known about a post after it goes out. The monthly report literally stores `reach: "not_tracked"` | `reports/gather/stored.ts` `gatherSocial` |
| B4 | `actions.ts` is 992 lines covering posts, media, articles and settings | `actions.ts` |
| B5 | No AI help anywhere in Content, although the app already has a logged, budget-checked Claude helper used by Reviews, Reports and On-page SEO | `src/lib/ai/claude.ts` |
| B6 | Zernio's posting caps (25 posts an hour per account, daily caps per platform) are not checked before scheduling many posts at once. Harmless today; it matters once bulk tools exist | `actions.ts` `sendPost` |
| B7 | The page loads its header data with 10 separate queries on every tab change | `queries.ts` `getContentBase` |

### 3.4 Supabase

| # | Weakness | Detail |
|---|---|---|
| S1 | **No plan data.** Nothing stores what is *meant* to be delivered this month, only what was. | No table |
| S2 | **No approval, comment or owner fields** on posts or articles | `content_posts`, `content_articles` |
| S3 | **No versions.** `content_events` records that an edit happened, not what the text was. Nothing can be restored | `content_events` |
| S4 | **Media use is counted in the app** by loading up to 2,000 posts. `media_ids` is a plain list of ids with no index and no link the database understands | `content_posts.media_ids`, `getMedia` |
| S5 | **No search index** on post text or article titles | — |
| S6 | **Missing index** for "published in this date range" (`client_id, published_at`), which the calendar and lists use for sent posts. One redundant index (`content_post_targets_post_idx` repeats the start of the unique index) | indexes |
| S7 | **Images inside article bodies are never cleaned up.** The public `content-inline` bucket has no table behind it, so a removed image or a deleted draft leaves its file for ever | bucket `content-inline` |
| S8 | **Social posts count nowhere.** `clients` has targets for articles and Google posts only; other platforms appear only as a count in the report | `clients`, `work_items` |
| S9 | `content_events.kind` is a fixed list in a check; every new kind of event needs it widened | constraint |

## 4. What other tools do (what is worth copying)

- **The top three things agencies value** (from vendor pages and review themes): client approval
  with no login, a calendar you can drag things around in, and reporting the client can read.
- **Approval:** the low-friction tools (Metricool, ContentStudio, SocialPilot) send the client one
  private link, list everything waiting, and allow "approve all". Statuses are simple: waiting,
  approved, changes asked. Editing after approval asks again. Tools differ on what happens when
  the client is silent: SocialPilot can publish anyway; Metricool holds the post.
- **Their own warning:** approvals become the bottleneck where the agency chases the client. So:
  reminders, a clear "waiting on client" number, and a way for a manager to publish anyway.
- **Organising:** one flat list of labels (content pillars) is the common denominator. No tool
  found tracks "delivered against this client's monthly target". **That is Shockwave's own edge**,
  and it already half exists.
- **Comments:** one thread per item, with internal notes visibly different from what the client sees.
- **Calm design:** Loomly ships three ready-made workflows instead of a builder; Planable hides the
  approve button completely when approval is off; Hootsuite puts secondary actions behind a card menu.
- **Rarely worth building for a small agency:** multi-level approval chains, evergreen recycling,
  feed/grid views, trend and holiday idea feeds, hashtag suggestion engines, stock photo libraries,
  password-protected links, AI "takeaways" on analytics.

## 5. What Zernio supports (so nothing planned is impossible)

| Need | Zernio | Notes |
|---|---|---|
| Google post kinds | Yes | `topicType` STANDARD, EVENT, OFFER; `event {title, schedule}`; `offer {couponCode, redeemOnlineUrl, termsConditions}`; images JPEG/PNG ≥ 400×300 |
| First comment | Yes | Instagram, Facebook, LinkedIn, YouTube, Threads |
| Threads of posts | Yes | Threads, Bluesky (`threadItems`). Also X, which we do not use |
| Results per post | Yes, included *(billing type confirmed in Phase 0)* | `GET /analytics`: impressions, reach, likes, comments, shares, saves, clicks, views. Included with per-account billing. **Not for Google Business** (location totals only). **Never for X** (reads cost money) |
| Keeping results fresh | Yes | `analytics.synced` webhook + `GET /analytics/delta`; Zernio asks not to poll post by post |
| Best time to post | Yes | `GET /analytics/best-time` (hours in UTC, day 0 = Monday) |
| Article webhooks | Yes | `blog.article.published`, `blog.article.failed` |
| Edit / take down after publishing | Partly | Already used. No editing on Instagram, Threads, TikTok |
| Labels on posts | Yes | Root `tags`, usable as a filter in analytics |
| Bulk CSV, queues, recycling, approval | Yes (free), **not used** | We keep our own database as the source of truth; see section 8 |
| What is billed | Per connected account only | See section 1a. X, sent messages, automations and ads are the paid parts; none are used |
| AI writing, hashtag ideas | No | We use Claude through `src/lib/ai/claude.ts` |
| Link shortening for normal posts | Not found | Tracking links exist only under Ads |
| WordPress SEO fields and categories through Zernio | Still no | Already solved by the LeadMaker Connector |

## 6. The features, ranked by value

Value is judged for an SEO agency delivering content to many clients. Each feature lists what it
does, why, how it is built, and its cost or risk. Database names are final proposals; the exact
SQL is written in the phase that builds it.

### 1. Monthly plan tied to the targets  *(Phase 3)*

- **What:** for each month, the page shows what must be delivered (the client's targets) and each
  slot's state: idea → being written → waiting on client → scheduled → published. Empty slots are
  visible ("2 articles still to plan"). An idea is one line: a working title, a kind (article,
  Google post, social post), an optional keyword, date, owner and label. "Start writing" turns it
  into a real post or article and links the two.
- **Why:** today the page only shows the past. Managers cannot see on the 10th whether the month
  will be met. No other tool does this against a per-client target.
- **UI:** the first tab becomes **Plan** with a Month list / Calendar switch. The month strip stays
  one row: Articles 2 of 4 · Google posts 5 of 8 · Waiting on client 3 · Needs attention 1, each
  with a thin progress line showing planned against done.
- **Database:** new `content_ideas` (client, month, kind, title, keyword, planned date, owner,
  label, note, linked post or article, archived). Functions `save_content_idea`,
  `delete_content_idea`, `start_content_idea` (creates the draft and links it in one transaction),
  and `content_summary(client, month)` which returns the whole strip in one call (fixes B7, F5, F6).
- **AI (optional, Phase 6):** "Suggest ideas" fills empty slots from tracked keywords that have no
  article yet and from the Ranking scan's quick wins.
- **Cost / risk:** low. No outside calls. Counting stays in `work_items`; the plan never counts.

### 2. Client approval through the client portal  *(Phases 5a and 5b)*

- **What:** per client, approval is Off, Optional or Required, separately for posts and articles.
  The writer clicks **Send for approval** (one item or a whole month). The client gets an email
  with their existing private LeadMaker link and sees a new "Content to approve" section: each item
  as a simple preview (text, image, where and when it goes out), with **Approve**, **Ask for
  changes** (with a note), and **Approve all**. No login. Approved items go out at their planned
  time by themselves.
- **Why:** the number one feature agencies ask for. Today approval happens over email and chat,
  outside the tool, with no record.
- **Rules:**
  - Something waiting for approval is **not** at Zernio yet. Once approved, the `content-publish`
    job (every 5 minutes) sends it. The database refuses to send an unapproved item when approval
    is Required: the check lives inside `content_claim_send`, so no code path can skip it.
  - Editing after approval asks again (the approval remembers which version it covered).
  - Admins and managers can **Publish without approval**, with a confirm; it is written to history.
  - Silence: a reminder email after 2 working days and the day before the planned time. If the time
    passes, the item is held and shows as "Approval overdue" (decision D3).
  - Client's words are untrusted text: shown as text only, fenced in any AI prompt.
- **Database:** enum `content_approval` (none, pending, approved, changes_requested); columns on
  `content_posts` and `content_articles`: `approval`, `approval_requested_at`, `approval_decided_at`,
  `approved_version`, `approval_by_name`; on `content_settings`: `approval_posts`, `approval_articles`
  (off / optional / required), `approval_overdue` (hold / publish). Functions: team
  `request_content_approval(kind, ids)`, `withdraw_content_approval`, `skip_content_approval`;
  portal `portal_content_get(token)` and `portal_content_decide(token, kind, id, decision, note,
  name)`, both token-checked, rate-limited and granted to `anon` like the existing `portal_*`
  functions (no table policies for anon, no service role in the portal). New notification kinds
  `content_approved`, `content_changes_requested`, `content_approval_overdue`. New events
  `approval_requested`, `approved`, `changes_requested`, `approval_skipped` (S9: the kind check
  becomes a lookup table or an enum that is easier to extend).
- **Images for the client:** the portal gets short-lived signed image links made inside the server
  page with the admin client *after* the token is checked, limited to the items being shown.
- **Email:** through the existing SendGrid helper in `src/lib/messaging/`, LeadMaker branding, sent
  only when a person clicks Send for approval (plus the two reminders).
- **Cost / risk:** medium. The largest phase. Risk is a post going out late because nobody
  approved; the strip number, the reminders and the manager override exist for that.

### 3. A calendar you can work in  *(Phase 2)*

- **What:** drag an item to another day (time kept); filters for kind, platform, status and label;
  a small picture on each chip; a "more" popover instead of jumping to the week view; a click opens
  a side panel (preview, status per account, history, Edit, Duplicate, Move, Cancel) without
  leaving the calendar; ideas and drafts show as dashed chips; days still short of the plan are
  easy to spot.
- **Why:** second most valued feature in every tool studied; today the calendar is a read-only
  picture.
- **How:** the calendar becomes a client component fed by the same server query. Dragging calls a
  new `rescheduleContent(kind, id, date)` action: drafts and ideas just move; a scheduled post is
  updated at Zernio (`updatePost`) under the normal send lock, with an optimistic move and a roll
  back on failure. Filters live in the URL like the rest of the app. Keyboard: a "Move to…" menu
  item does what dragging does. Phones keep the agenda list.
- **Database:** `content_labels` (per client, name, colour slot 1–8 using the existing `--series`
  colours) and `label_id` on posts, articles and ideas; `assignee_id` on posts and articles.
- **Cost / risk:** low to medium. Dragging a post that is seconds from publishing is refused (the
  existing "at least 2 minutes ahead" rule).

### 4. AI drafting and repurposing  *(Phase 6)*

- **What**, each a button that fills the editor and never publishes by itself:
  - **Article → posts:** from a finished article, draft a Google post and one post per chosen
    platform, each within its limit, linking to the article. One click makes them drafts on the plan.
  - **Post variants:** rewrite the main text for each selected platform (shorter for X, with a
    button for Google).
  - **Article help:** outline from keyword, first draft from an approved outline, SEO title and meta
    description, excerpt.
  - **Alt text** for an image.
- **Why:** repurposing an article into its posts is the most repeated manual job in content
  delivery, and Google posts are a monthly target.
- **How:** `src/features/content/ai.ts`, calling `claudeJson` with features `content.repurpose`,
  `content.post_variants`, `content.article_outline`, `content.article_draft`, `content.seo_fields`,
  `content.alt_text`. Every call checks `dfs_ai_budget_problem` first and is logged in `ai_calls`.
  Model: Sonnet 5.5 for writing (as Reviews does), Haiku 5.5 for alt text and SEO fields.
  The prompt gets the business profile, the client's **voice notes** (new `content_settings.voice`,
  up to 1,000 characters, plus words to avoid) and the tracked keyword. Article text, website text
  and anything from the client is fenced with `untrusted()`. Output is cleaned by `sanitize.ts`
  like any saved HTML. A daily cap per client (`content_ai_allow(client)`: 40 calls a day) stops a
  stuck button draining the budget.
- **Cost:** nothing at Zernio. Each use is paid to Anthropic, an accepted cost, from the shared AI
  budget the app already has. That budget, the Claude helper and every other page's AI are used as
  they are and not changed; Content only adds its own feature names and its own daily cap. By the prices in `claude.ts`, about $0.01 for
  a set of posts and $0.03–$0.06 for an article draft. 20 clients using it fully stay well under the shared $20 monthly budget, which can
  be raised in settings.
- **Risk:** medium. Generic or wrong text if nobody reads it. AI text always lands as a draft and is
  marked "AI draft" in history until a person edits it. This reverses the earlier decision "No AI
  drafting" (`docs/plans/content/01-overview.md`), so it needs a yes (D5).

### 5. Google Business offers and events, first comment  *(Phase 4)*

- **What:** on a Google account's tab: Update / Offer / Event. Offer: title, dates, coupon code,
  link, terms. Event: title, dates and times, button. Also "First comment" for Instagram, Facebook,
  LinkedIn, YouTube and Threads (where agencies put hashtags and links).
- **Why:** Google posts are a counted deliverable, and offers and events are what local businesses
  actually post. Cheap to add.
- **How:** new fields in `content_post_targets.settings` (already a JSON column), checked in
  `checkTarget`, in `save_content_post` and by Zernio's validate call; `body.ts` maps them to
  `platformSpecificData`. Fix F10 here (JPEG/PNG, 400×300 minimum for Google).
- **Cost / risk:** low; these post kinds carry no fee. One real test post per kind in Phase 0 needs
  a yes (it publishes something, on LeadMaker's own profile).

### 6. All clients on one page  *(Phase 9)*

- **What:** a new team page, **Content** in the main menu: every client's month in one table
  (planned / done against target, waiting on client, needs attention, next item due), plus "My
  work" for writers. A click opens that client's Content page.
- **Why:** the agency works for many clients; today a manager must open them one by one.
- **How:** one function `content_overview(month)` (respects `can_see_client`, skips clients being
  deleted), a thin route `/content`, an entry in `src/lib/navigation.ts`.
- **Cost / risk:** low. Read-only.

### 7. Post results  *(Phase 8)*

- **What:** each sent post shows reach, impressions, reactions, comments, shares and clicks per
  account; the posts list gets a sortable "Reach" column; and, only with a separate
  yes (D13), the monthly report's social section shows totals instead of "not tracked".
- **Why:** third most valued feature; it is how the agency shows the client that posting works.
- **How:** new `content_post_metrics` (one row per post target: the numbers and `synced_at`),
  written only by service-role `zernio_store_post_metrics`. Kept fresh by the `analytics.synced`
  webhook plus `GET /analytics/delta` in Content's own `content-publish` job (once an hour), with a
  call budget like the existing reconcile. **X is never read** (reads cost money; there is no switch for it); Google
  Business shows "Google gives no numbers per post". The report code (`gatherSocial`) is not
  changed unless D13 is a yes.
- **Cost / risk:** none at Zernio on per-account billing (section 1a). Phase 0 confirms the billing
  type with a free read. If it were a legacy plan, this feature is dropped; no add-on is bought.

### 8. Templates and saved text  *(Phase 7)*

- **What:** saved pieces: caption templates, hashtag groups, sign-offs, button links, article
  outlines. Per client or for the whole agency. Inserted from a small menu in the composer and the
  article editor. "Save as template" on any post.
- **How:** `content_snippets` (client or null for agency-wide, kind, name, body), functions
  `save_content_snippet` / `delete_content_snippet`; agency-wide ones need admin or manager.
  The existing single `signature` setting moves into it.
- **Cost / risk:** low.

### 9. Media library upgrade  *(Phase 7)*

- **What:** search by name and alt text, tags, sort, "unused" filter, drag-and-drop upload with
  progress for many files, a warning when an image is the wrong shape or type for a chosen platform,
  AI alt text (with feature 4), and cleanup of unused article images.
- **How:** `content_media.tags` with an index; the list and the "used in" numbers come from a
  database function `content_media_page(client, filters, cursor)` (fixes S4, F7); a GIN index on
  `content_posts.media_ids`. A weekly step in `content-publish` removes `content-inline` files
  older than 30 days that no article body mentions (S7).
- **Cost / risk:** low. The cleanup only deletes a file after checking every article of that
  client, and never for a client being deleted (the purge handles those).

### 10. Notes and comments  *(Phase 5a)*

- **What:** one thread per post, article or idea. Internal notes look different from messages the
  client can see. @mention a teammate to notify them. Resolve when done.
- **How:** `content_comments` (item, author team member or client name, visibility internal /
  client, body, resolved); `add_content_comment`, `resolve_content_comment`. The client side writes
  only through `portal_content_decide`. Built with approval because "Ask for changes" is a comment.
- **Cost / risk:** low.

### 11. Many at once: bulk actions, repeat, import  *(Phase 4, import in Phase 9)*

- **What:** tick several posts → move by N days, set label or owner, cancel, delete, send for
  approval. "Repeat" on a post makes dated draft copies (weekly or monthly, up to 12). Import a CSV
  (date, time, text, platforms, image link) as drafts with a preview of what will be created.
- **Why:** a month of Google posts for one client is 4–8 near-identical jobs.
- **How:** `bulk_update_content_posts(ids, patch)`; copies share a `series_id`. Copies are real
  rows in our database, not Zernio "recycling" (which allows only 10 per account and would publish
  things our approval never saw). Import uses our own parser and `save_content_post`, never
  Zernio's bulk endpoint. Bulk scheduling respects Zernio's 25-an-hour cap by spreading sends (B6).
- **Cost / risk:** low to medium (bulk mistakes). Every bulk action shows what it will change first.

### 12. Version history  *(Phase 9)*

- **What:** "History" on a post or article lists saved versions with who and when; compare with
  the current text; restore as a new draft version.
- **How:** `content_versions` (kind, item, version, snapshot, who, when), written inside
  `save_content_post` / `save_content_article`, at most one per 10 minutes per person for articles
  (autosave would flood it), keeping the last 30 per item. Sent versions are always kept.
- **Cost / risk:** low. Article snapshots can be 400 KB each; the cap of 30 bounds it.

### 13. Best time to post  *(Phase 8)*

- **What:** under the time picker, up to three suggested times ("Tue 9:00 · usually your best").
  With too little history, the client's saved usual slots are offered instead.
- **How:** `GET /analytics/best-time` per client, cached for a week in `content_settings.best_times`,
  converted from UTC to the client's time zone (note: Zernio's day 0 is Monday here). Suggestions
  only; nothing is scheduled automatically.
- **Cost / risk:** low; included at Zernio like feature 7, and never asked for X.

### 14. Tracking tags on links (UTM)  *(Phase 9)*

- **What:** per client, a switch that adds `utm_source=<platform>&utm_medium=social&utm_campaign=<label>`
  to links pointing at the client's own website when a post is sent. The composer shows the final link.
- **How:** in `body.ts`, only for the client's own domain, never changing a link that already has
  UTM tags. Settings: `utm_enabled`, `utm_campaign_default`.
- **Cost / risk:** low. Without Google Analytics connected the benefit shows only in the client's
  own analytics, which is why it ranks low.

### Also in Phase 1 (fixes, not features)

The "no paid Zernio usage" guard and X removed as a post target (section 1a, D6); post autosave
and leave warning (F1); search, paging, counts and filters on both lists (F2, F3);
correct strip links and a wider "needs attention" (F5, F6); the Google image check (F10); article
webhooks (B2); the missing and redundant indexes (S6); search indexes (S5); splitting the two big
editors and `actions.ts` into smaller files without changing behaviour (F8, B4).

## 7. Keeping the page calm

1. **Still five tabs:** Plan · Posts · Articles · Media · Settings. Plan replaces Calendar and
   holds both the month list and the calendar. No Results tab, no Approvals tab, no Templates tab.
2. **Off means invisible.** With approval Off there is no approval button, column or strip number.
   With no results yet there is no Reach column. With AI not configured there is no AI button.
3. **One strip, four numbers.** The month strip never grows past four cells; "Waiting on client"
   replaces "Scheduled" only when approval is on.
4. **Look first, edit second.** A click on the calendar or a list opens a side panel; the full
   editor is one more click. Secondary actions (Duplicate, Repeat, Move, Save as template, History)
   sit in one ⋯ menu.
5. **The composer shows options only for what is chosen.** Google offer fields appear only when
   Offer is picked on a Google account; first comment only on platforms that have it. One quiet
   "Draft with AI" menu, not a button per field.
6. **Status is always the same language:** `StatusTag` / `StatusDot` tones only; approval uses the
   existing warning (waiting), success (approved) and danger (changes asked) tones. Label colours
   use the `--series-1…8` tokens and never mean status. No new colours, gradients or boxed icons
   (`docs/design-system.md`).
7. **Every new list has a real empty state** that says what to do next.
8. **Client-facing screens and emails say LeadMaker**, use `LeadMakerMark`, and show only what the
   client must act on.

## 8. Deliberately left out

| Left out | Why |
|---|---|
| Multi-step approval chains, a separate internal approval gate | Other tools reserve these for enterprise plans. Internal review is covered by owner + comments. Can be added on the same columns later |
| Evergreen recycling (Zernio `recycling`) | Limit of 10 per account, not for YouTube or TikTok, and it would publish text nobody approved. "Repeat" makes normal drafts instead |
| Zernio queues, Zernio approval, Zernio bulk upload | Our database is the source of truth; using theirs would split the state in two |
| Replying to comments and messages | A separate module (an inbox), not content delivery. Zernio supports it; plan it on its own |
| Stock photos, a design editor, Canva | Large surface, little gain; files are uploaded as today. Revisit Canva if the team asks |
| Link shortening with click counts | Not offered by Zernio for normal posts; a second vendor would cost money. Clicks come from post results |
| Posting to X, X results, X comments | The only paid part of Zernio (section 1a). X accounts can stay connected for the record, nothing is sent or read |
| Zernio automations, sent direct messages, ads, tracking tag | Metered or paid; blocked in code by the Phase 1 guard |
| Hashtag suggestions, trend and holiday idea feeds | Rarely used; saved hashtag groups cover it |
| Feed / grid previews (an Instagram grid) | Pretty, rarely used by an SEO agency |
| Pixel-perfect platform mock-ups | The neutral preview stays; it gains the image crop each platform will show. Copying each network's look ages fast |
| Automatic publishing of AI text | AI writes drafts only; a person always sends |
| Counting social posts in `work_items`, a social posts target | It would change the Overview and the report, which are other pages (D2). The Plan tab shows social posts either way |
| Any change to AI or costs on other pages | Out of scope by the owner's rule (section 1a, 1b) |
| Shopify / Wix / Webflow articles | Zernio supports them; no client needs them yet |

## 9. The database changes as a whole

All new tables follow today's rule: **row level security on, one `select` policy for team members
who can see the client (`private.can_see_client`), no insert/update/delete grants, every write
through a `security definer` function with `set search_path = ''` that checks the role and the
client.** Helpers used by policies live in `private`. The portal uses only token-checked functions.
Migration numbers start at the next free one when each phase is built (0102 today; other sessions
may take numbers first).

| Phase | Migration | Adds |
|---|---|---|
| 1 | `content_foundations` | Index `content_posts (client_id, published_at)` and the same on articles; drop `content_post_targets_post_idx`; `pg_trgm` indexes on post `content`/`title` and article `title`; GIN index on `content_posts.media_ids`; `content_summary(client, month)`; `content_posts_page` / `content_articles_page` (filters, search, cursor, counts per filter); event kinds made extendable |
| 2 | `content_labels` | `content_labels`; `label_id` on posts and articles; `assignee_id` on posts and articles; `save_content_label`, `archive_content_label`; `reschedule_content(kind, id, when)`; `save_content_post` / `save_content_article` accept label and owner |
| 3 | `content_plan` | `content_ideas`; `save_content_idea`, `delete_content_idea`, `start_content_idea`; `content_summary` learns planned numbers. No change to `clients` or `work_items` |
| 4 | `content_post_options` | `series_id` on posts; `bulk_update_content_posts`; `repeat_content_post`; wider settings checks for Google offer/event and first comment |
| 5a | `content_comments` | `content_comments`; `add_content_comment`, `resolve_content_comment`; notification kind `content_mention` |
| 5b | `content_approval` (kinds first, then tables and functions, as 0058–0060 did) | Enum `content_approval`; approval columns; settings columns; `request_` / `withdraw_` / `skip_content_approval`; `portal_content_get`, `portal_content_decide`; the approval check inside `content_claim_send`; `content_approval_due()` for the cron; notification kinds; a partial index on `(approval, scheduled_for)` for waiting items |
| 6 | `content_ai` | `content_settings.voice`, `voice_avoid`; `content_ai_allow(client)`; event kind `ai_drafted` |
| 7 | `content_library` | `content_snippets` + functions; `content_media.tags` + GIN index; `content_media_page`; `content_inline_orphans(client)` for the cleanup |
| 8 | `content_metrics` | `content_post_metrics`; `zernio_store_post_metrics` (service role only); `content_settings.best_times`, `usual_slots`; `content_metrics_month(client, month)` for the report |
| 9 | `content_history` | `content_versions` written by the save functions, pruned to 30; `content_overview(month)`; `utm_enabled`, `utm_campaign_default` |

After every migration: `get_advisors` (security and performance) and fix what it finds, then
regenerate `database.types.ts`. `src/lib/roles.ts` gains `content.approve_skip` (admin, manager)
and mirrors the functions. Client delete keeps working: every new table has
`client_id … on delete cascade`, and `request_client_delete` already cancels scheduled content. It is
not edited: Content's own job and the portal functions skip clients being deleted.

## 10. Build phases

Each phase ends with lint, typecheck and build passing, the docs in this folder updated, and is
pushed only when you say "Push it".

| # | Phase | Ends with | Checks before it is called done |
|---|---|---|---|
| 0 | **Checks at Zernio** (needs your yes; all free) | Billing type and field shapes written into `01-zernio-checks.md` | Free reads: `GET /v1/billing` shows usage-based billing, `GET /v1/balance` shows auto top-up off, `GET /v1/user/analytics-access` says yes, `GET /analytics?limit=1` (never with an X account), `best-time`, webhook list shows the `blog.article.*` and `analytics.synced` events. With a separate yes: one Google offer and one Google event on a test location, then taken down |
| 1 | **Foundations** | Same page, faster and safer; lists with search, paging and counts; post autosave; the paid-usage guard | A call to a blocked Zernio path is refused before it is sent (test); X cannot be picked in the composer and a scheduled X post, if any exists, is listed for a decision instead of sent; SQL tests for the new functions as a writer, a viewer and a stranger; a post survives a closed tab; 500 test posts page correctly; an article published on WordPress flips to Published by webhook, not an hour later; advisors clean |
| 2 | **Calendar + labels** | Drag, filters, side panel, labels, owners | Dragging a draft, a scheduled post (Zernio shows the new time) and an article; a failed Zernio update snaps the chip back; filters survive a reload; works by keyboard and on a phone |
| 3 | **Monthly plan** | Plan tab with the month list and target slots | A month with targets 4 and 8 shows the right empty slots; an idea becomes an article and the slot follows it to Published; numbers equal the Overview's for the same month |
| 4 | **Google offers and events, first comment, bulk and repeat** | New post options; multi-select; repeat | Each new option passes Zernio's validate and one real send; bulk move of 10 posts; repeat ×4 makes 4 drafts; 30 posts scheduled in one hour are spread, not rejected |
| 5a | **Comments and owners** | Threads on items, mentions | Internal notes never appear in any portal function's output (SQL test) |
| 5b | **Client approval** | Portal section, emails, reminders, hold or publish rule | As anon: a wrong token gets nothing; a right token sees only that client's waiting items; decide is rate-limited. An unapproved post cannot be claimed for sending when Required. Approve → sent within 5 minutes at the right time. Edit after approval → waiting again. Manager override is logged. Emails say LeadMaker. Client delete withdraws waiting items |
| 6 | **AI drafting** (the only phase with a running cost: Claude, an accepted cost; nothing to Zernio) | Draft with AI menu, voice settings | Budget reached → buttons explain and do nothing; a prompt-injection sentence inside an article is not obeyed; output passes `sanitize.ts`; every call appears in `ai_calls`; the daily cap stops the 41st call |
| 7 | **Templates and media** | Snippets, tags, search, cleanup | Cleanup dry run lists only truly unused files before the real run is enabled; a file used by a scheduled post still cannot be deleted |
| 8 | **Results and best times** | Numbers per post, report section | Numbers match Zernio's dashboard for three posts; the request log shows no call that names an X account; the Zernio balance and invoice are unchanged after a week; the monthly report is byte-for-byte unchanged (D13 not yet decided) |
| 9 | **History, all-clients page, UTM, CSV import** | The remaining four | Restore brings back the exact text; the all-clients page hides clients a writer cannot see; a link with existing UTM tags is untouched; a CSV with a bad row imports the good rows and names the bad one |
| 10 | **Move Content's Zernio calls to API v2** (before 7 March 2027) | `src/lib/zernio/content.ts` and `content-schemas.ts` on v2 | Only Content's calls (posts, media, validate, blogs, results) move; Zernio allows v1 and v2 to be mixed with the same key, and there is no price difference. Every Content schema re-checked because v2 renames `_id` to `id` and rejects unknown fields. Connections and the Ranking scan also use v1 but are outside this plan: they need the same move as their own, separate job. Can run any time after Phase 1 |

Suggested order if time is short: 0 → 1 → 3 → 2 → 5a → 5b → 4, then 7–9 (and 6 only if D5 is yes). Phase 10 has a
date and should not slip past February.

## 11. Decisions needed before building

| # | Decision | Recommendation |
|---|---|---|
| D1 | Build all phases, or stop after some? | Commit to 0–5b now (plan, calendar, Google post kinds, approval), then 7–9. All of those are free. Phase 6 (AI) depends on D5 |
| D2 | Should social posts (Facebook, Instagram, …) get a monthly target and count on the Overview like articles and Google posts? | **Not in this plan**: it would change the Overview and the report, which are other pages. The Plan tab still shows social posts; a target for them can be its own later job |
| D3 | When the client has not answered by the planned time | **Hold** and flag as overdue (default), with "publish anyway" as a per-client choice for clients who agreed to it in writing |
| D4 | Default approval setting for new clients | **Off**. Switch it on per client, for posts and articles separately |
| D5 | AI drafting on the Content page costs a few cents per use, paid to Anthropic from the shared AI budget (nothing to Zernio, and no change to AI on other pages). Build it? | Yes, since the Anthropic cost is accepted: drafts only, a person reads and sends, with Content's own daily cap. Say no and Phase 6 is skipped; every other phase works without it |
| D6 | X (Twitter) is the only place the Content page can spend money at Zernio today ($0.015 a post, $0.20 with a link). Remove X from the Content composer? | **Yes.** Connections is untouched and X accounts stay connected; the composer just stops offering them and Content reads nothing from X. Check first whether any client is sold X posting |
| D7 | May the client see a simple read-only calendar of what is coming, as well as what needs approval? | Not in the first version; only items waiting for them and their last decisions |
| D8 | Who may publish without the client's approval | Admins and managers only, with a confirm and a history entry |
| D9 | Approval emails: from which address, and may reminders go out automatically? | The same sender the monthly report uses; yes to two automatic reminders at most per item |
| D10 | When to move to Zernio v2 | Right after Phase 1, so every later phase is written against v2 once |
| D11 | Phase 0 test posts on a real Google profile (one offer, one event, removed straight after; free) | Yes, on LeadMaker's own profile rather than a client's |
| D12 | For your information, no change planned: WordPress sites connected through Zernio each count as a paid connected account; the LeadMaker Connector does the same job at no Zernio cost | Nothing to build. Prefer the Connector when connecting new WordPress clients |
| D13 | Show post results in the monthly report too (it says "not tracked" today)? This is the one change that would touch another page | Decide after Phase 8 has run for a month. Until then results show only on the Content page and the report stays exactly as it is |
