# Architecture

## Layers

```
Browser ──> src/proxy.ts ──> app routes (thin) ──> features/<module> ──> Supabase (RLS)
            refresh session    src/app/(app)/…      queries / actions     Postgres + Auth
            redirect signed-out                      schemas / components
```

- **`src/proxy.ts`** refreshes the Supabase session cookie on every request and sends signed-out
  users to `/login`. It is an optimistic check only.
- **`src/lib/auth.ts`** is the data access layer for the user: `getCurrentMember()` (cached per
  request) and `requirePermission()` for Server Actions.
- **Row level security** in Postgres is the real authorization. Policies call helpers in the
  `private` schema (`private.is_team_member()`, `private.has_role()`), which the API can't call.
- **Server Components read, Server Actions write.** Reads live in `features/*/queries.ts`
  (`server-only`), writes in `features/*/actions.ts`, validated with zod schemas shared with the
  forms. After a write, actions call `refresh()` from `next/cache`.

## Routes

| Route                               | What                                                                                                  | Status      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------- |
| `/login`, `/setup`, `/no-access`    | Sign in, one-time first-admin setup, waiting for access                                               | Built       |
| `/auth/confirm`                     | Email confirmation callback (PKCE `code` or `token_hash`)                                             | Built       |
| `/dashboard`                        | Health tiles, Needs attention, client list                                                            | Built       |
| `/clients/new`                      | Add client: business, location (every country), services, contact, plan, onboarding link (admins, managers) | Built       |
| `/tasks`                            | Task list (tabs, tiles, filters), task panel (`?task=1051`), create/edit, comments                    | Built       |
| `/team`                             | Members, invite links, roles, access, permission matrix, activity log (admin only)                    | Built       |
| `/invite/[token]`                   | A new member's invite: the button signs them in and opens `/welcome`                                  | Built       |
| `/welcome`                          | Invited members set their name and password                                                           | Built       |
| `/tasks/requests`                   | Client requests across all clients: the chase list (admins, managers)                                 | Built       |
| `/clients/[clientSlug]/tasks`       | Tasks that include one client, tick per client                                                        | Built       |
| `/clients/[clientSlug]/requests`    | Things we need from the client, their private link, request panel (`?request=101`)                    | Built       |
| `/clients/[clientSlug]/onboarding`  | Onboarding link, live progress, review & apply details, logins vault (admins, managers; viewers read) | Built       |
| `/onboard/[slug-token]`             | The client onboarding wizard: public, no sign-in, autosaves (also `connect.<domain>/<slug-token>`)    | Built       |
| `/onboard/done`                     | Where Zernio returns the client after an onboarding sign-in (one-time key, not the token)             | Built       |
| `/clients/[clientSlug]/connections` | Client Google Business Profile and social accounts through Zernio (admins, managers)                  | Built       |
| `/integrations/zernio/callback`     | Where Zernio's hosted sign-in returns; checks the attempt, syncs, redirects                           | Built       |
| `/api/webhooks/zernio`              | Zernio webhooks (HMAC-signed, no session)                                                             | Built       |
| `/api/cron/zernio-sync`             | Hourly Zernio health sync, called by pg_cron with a Vault token (no session)                          | Built       |
| `/c/[token]`                        | The client portal: public, no sign-in, the token is the key (noindex, no-referrer)                    | Built       |
| `/clients/[clientSlug]`             | Overview: details, needs attention, where they show up, month work (`?month=2026-10`), tasks, history | Built       |
| `/clients/[clientSlug]/rankings`    | Rankings: tracked keywords (`?tab=keywords&show=top10`), Find better keywords (`?tab=research`), Settings | Built       |
| `/api/webhooks/dataforseo`          | DataForSEO postbacks for SERP tasks (Vault token in the URL, no session)                              | Built       |
| `/api/cron/rankings`                | Every 10 minutes from pg_cron (Vault token): start due checks, recover tasks, research, daily balance | Built       |
| `/clients/[clientSlug]/backlinks`   | Backlinks: places to get listed (`?tab=review|approved|rejected|hidden`), Find places, site strength   | Built       |
| `…/backlinks?mode=&links=weekly`    | Weekly tab under each search: sites a client posts on again and again (`?tab=review|more|approved|paused|rejected|hidden`) | Built |
| `…/backlinks?mode=manual&links=weekly` | The weekly work: the week's posts (plan the week, suggested texts, work view), my sites, catalog, add by hand (`?tab=week|sites|catalog|add&week=`) | Built |
| `…/backlinks?mode=report`           | Link report: every live link in one sheet with what the link checker found, add, import, export (`?week=`, `&view=month&month=`, `&view=all`) | Built |
| `…/backlinks?mode=manual`           | Manual Search: pick from the catalog, add by hand, work every approved place to Live (`?stage=&from=&who=&sheet=`) | Built |
| `/weekly-links`                     | Weekly links of every client in one week: done, goal, who works on it, gone links (`?week=`)          | Built       |
| `/weekly-links/guide`               | How to make weekly links and when a link is good, for VAs; prints as one document                     | Built       |
| `/backlink-catalog`                 | The agency's backlink catalog: edit, check, retire, VA suggestions and problem reports, CSV            | Built       |
| `/api/cron/backlinks`               | Every 15 minutes from pg_cron (Vault token): resume stopped searches, clean up (never starts one)     | Built       |
| `/clients/[clientSlug]/ai-visibility` | AI visibility: questions asked on ChatGPT, Gemini, Google AI Overview / AI Mode, Claude and Perplexity; brands, answers, sources, gap sites, actions (`?tab=&range=&models=&tags=&sheet=`) | Built |
| `/api/cron/ai-visibility`           | Every 10 minutes from pg_cron (Vault token): queue due checks, collect queued answers, read them, daily cleanup | Built |
| `/clients/[clientSlug]/reviews`     | Reviews: Google and Facebook reviews with AI-drafted replies, review requests, private feedback, settings (`?tab=&show=&status=&limit=`) | Built |
| `/r/[token]`, `/r/[token]/stop`     | A customer's review page and its opt-out: public, no sign-in, the token is the key (also on `connect.<domain>`) | Built |
| `/r/[token]/go?to=google\|facebook` | Records the click and redirects (303) to the client's saved review link                              | Built       |
| `/api/cron/reviews`                 | Every 5 minutes from pg_cron (Vault token): send requests, reminders and feedback emails; sync stale clients; auto-drafts | Built |
| `/api/reviews/intake/[token]`       | A client's booking tool adds a finished job's customer (POST JSON; 32-character token, no session)    | Built       |
| `…/backlinks/weekly-report`, `/pdf`, `/xlsx` | The client's weekly work report: make, edit the note, approve, send, files (`?week=`)          | Built       |
| `/report/week/[token]`, `/pdf`, `/xlsx` | A client's weekly work report and its files: public, no sign-in, the token is the key              | Built       |
| `/clients/[clientSlug]/report`      | Monthly report: make, edit the text, hide sections, approve, send, history (`?month=2026-11`)          | Built       |
| `/clients/[clientSlug]/report/pdf`  | The report as a PDF (`?month=`; DRAFT watermark until approved)                                      | Built       |
| `/report/[token]`, `/report/[token]/pdf` | A client's monthly report and its PDF: public, no sign-in, the token is the key (also on `connect.<domain>`) | Built |
| `/api/cron/reports`                 | Every 15 minutes from pg_cron (Vault token): queue last month's drafts, make a few in the background; on Mondays last week's weekly reports | Built       |
| `/api/clients/search?q=`            | Client search in the sidebar (Ctrl/Cmd+K focuses it)                                                  | Built       |
| `/api/notifications`                | Latest notifications for the header bell                                                              | Built       |

All page definitions (title, icon, roles, coming-soon flag, summary) are in `src/lib/navigation.ts`.

## Database (migrations in `supabase/migrations`)

- `team_members`: one row per auth user; `role` (admin, manager, va, writer, viewer) and
  `status`. The first sign-up becomes the active admin (trigger `handle_new_user`); later users
  start as invited viewers.
- `clients`: the SEO clients, with `health` (on_track, needs_look, action_needed; set
  automatically from open alerts), `stage`, `package` and the monthly targets (see "Client
  Overview and the work ledger").
- `alerts`: open problems that feed "Needs attention". Modules write here (a broken connection, a
  failed publish, a client behind on deliverables).
- `activity_log`: append-only record of actions (with `task_id` for task history).
- `tasks`: one task covers many clients. `number` is shown as T-1001. Status, priority, type,
  assignee, `due_on` (a date in America/Phoenix), `repeat`, `steps`.
- `task_clients`: the clients in a task, each ticked off separately (`done_at`, `done_by`).
  Triggers keep the task status in step: first tick → In progress, last tick → Done, untick a
  done task → In progress. A repeating task that becomes Done creates its next copy once.
- `task_comments` (with `mentions`) and `notifications` (assigned, mentioned, commented; written
  by triggers only).
- `task_list` view and `task_counts()` feed the Tasks page; both run with the caller's RLS.
- `client_requests`: things we need from a client (question, code, files, approval, action).
  `number` is shown as R-101. Status open → answered → done (or cancelled; "Ask again" goes back
  to open). Triggers: answered with `auto_complete` goes straight to done; the owner and the task
  assignee are notified when the client answers; a linked task is Waiting on client while it has
  open requests and goes back to In progress when the last one is answered or cancelled.
- `client_request_files` and the private storage bucket `client-uploads` (images and PDF, 10 MB,
  path `<request_id>/<uuid>-<name>`). The team reads them through 10-minute signed URLs.
- `client_portal_links`: one private link per client (`/c/<token>`, 32 random bytes). A new
  token turns the old link off.
- `portal_get`, `portal_respond`, `portal_attach_file`, `portal_remove_file`: the only things the
  portal can call (anon role). Each checks the token first and only touches that client's
  requests; they never return internal notes, team emails or tasks. The Supabase security
  advisor flags them as "callable by anon": that is intended.
- `create_client(p, slug, link_token)`: the Add client page saves the client, the team-approved
  `client_business_profiles` row, `client_onboarding`, the optional onboarding link and the
  `client.created` history line in one transaction (admins and managers; a taken slug gets
  `-2`, `-3`…). Until the client saves their own business details, `onboarding_get` returns
  the team profile (`business_from_profile`) and the wizard saves it as the client's copy on
  first open. Countries are every ISO 3166-1 code (`src/lib/countries.ts`); US, Canadian and
  Australian regions are stored as short codes (`src/lib/regions.ts`).
- `client_health_counts()` gives the dashboard tile counts; `setup_required()` (anon only) tells
  `/setup` whether an admin exists.

## Roles

| Permission                               | Admin | Account manager | VA                                              | Writer                      | Read only |
| ---------------------------------------- | ----- | --------------- | ----------------------------------------------- | --------------------------- | --------- |
| See clients                              | All   | All             | Only clients in their tasks                     | Only clients in their tasks | All       |
| Add and edit clients                     | Yes   | Yes             | –                                               | –                           | –         |
| Create, assign, edit and delete tasks    | Yes   | Yes             | –                                               | –                           | –         |
| Tick clients off, change status, comment | Yes   | Yes             | Their own tasks                                 | Their own tasks             | –         |
| Ask clients for things (client requests) | Yes   | Yes             | Clients in their tasks                          | Clients in their tasks      | – (sees)  |
| Mark done, ask again, cancel, edit       | Yes   | Yes             | Requests they own or created, or on their tasks | Same as VA                  | –         |
| Turn on or replace a client's link       | Yes   | Yes             | – (can copy it)                                 | – (can copy it)             | –         |
| Delete clients, manage the team          | Yes   | –               | –                                               | –                           | –         |

Which pages each role sees is set per page in `navigation.ts`.

## Rendering (Cache Components)

Pages render a static frame (title, section headings) immediately. Each data section is an
async Server Component inside `<Suspense>` with a skeleton that matches its final size. The app
shell (sidebar user menu, breadcrumbs) streams the same way.

## Team and invites

Inviting needs `SUPABASE_SECRET_KEY` on the server (`src/lib/supabase/admin.ts`). An invite
creates the auth user and emails them our own branded invite (`features/team/invite-email.ts`)
through SendGrid, from the reports sender; Supabase sends nothing. Without SendGrid the admin
copies the link instead. The link (`/invite/<member id>.<secret>`) works for 7 days, until a newer
one replaces it or the account is set up; only its hash is kept, in the auth user's
`app_metadata.invite`. Opening it changes nothing (mail scanners open links): the button makes the
Supabase sign-in. The invitee lands on `/welcome`, sets a password and becomes active. The database always keeps one active admin, and admins can't change
their own role or access.

## Connections (Zernio)

Zernio owns the OAuth apps for Google Business Profile, Facebook, Instagram, LinkedIn, YouTube,
X, TikTok, Pinterest and Threads. Each client gets one Zernio profile (`externalId` = our client
id). Zernio is the source of truth; our tables mirror it.

- `zernio_profiles`: one per client. References clients with `ON DELETE RESTRICT`: run
  `offboardClient` (disconnects every account, deletes the Zernio profile) before deleting a
  client, or Zernio keeps billing.
- `social_accounts`: the mirror (no tokens). A composite foreign key to `zernio_profiles` keeps
  an account on the right client; a trigger blocks moving it. Status `connected`,
  `needs_reconnect` or `removed`. Status changes raise or resolve one alert per account
  (`alerts.source_key`), notify the client's owner (or admins) with `connection_lost`, and write
  `connection.*` history.
- `social_connect_attempts`: every Connect click (`oauth`, 30 minutes) and client link (`invite`,
  7 days). The callback only accepts a pending, unexpired attempt started by the same user.
- `zernio_webhook_events`: deliveries keyed by Zernio's event id (dedupe), service role only.
- `src/features/connections/sync.ts`: the one function every path ends in (callback, webhook,
  hourly cron, Check now, stale page load). It reads Zernio and upserts; running it twice changes
  nothing. Browser query parameters are never trusted.
- Secrets: `ZERNIO_API_KEY`, `ZERNIO_WEBHOOK_SECRET` (server only, `src/lib/env.server.ts`).
  The webhook and cron routes skip the session check in the proxy and verify their own secret.

## Client onboarding

A new client gets one private link (`onboarding_links`, one active per client, 22-character
token, never expires, works until it is turned off or replaced). The wizard (`/onboard/<slug>-<token>`; on `ONBOARDING_HOST` the proxy
serves only these routes) saves every answer immediately through token-checked `onboarding_*`
security-definer functions (anon), which validate input, throttle writes per link and recompute the
step statuses in `client_onboarding`.

- Answers: `onboarding_business_details` (as submitted), `onboarding_google_access`,
  `onboarding_website`, `onboarding_social_choices`. The approved profile is
  `client_business_profiles`, written only by **Apply to profile** (`apply_onboarding_profile`).
- Accounts: the wizard starts Zernio's hosted sign-in with the service client after the token
  check; the return URL carries a separate one-time key (hash on `social_connect_attempts`), never
  the token. Connections land in `social_accounts` like any other.
- Logins: `client_logins` stores only a Supabase Vault secret id. `reveal_client_login` checks the
  role (VAs and writers only for clients in their tasks) and logs `vault.viewed`; deleting a row
  deletes its secret.
- Submitting notifies the owner and raises a Needs attention alert; **Mark reviewed** locks the
  answers and can move the client to Active.

## Client portal

Clients never sign in. Each client has one private link, `/c/<token>`, listed on their Client
requests page. The page reads through `portal_get` with a session-less Supabase client
(`src/lib/supabase/public.ts`), so it needs no server secret. Uploads go straight from the
browser to `client-uploads` (a storage policy only allows open "files" requests with room left),
then `portal_attach_file` records them. `/c` is a public path in the proxy, and the route sends
`Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex` (`next.config.ts`).

## Client Overview and the work ledger

Plan: `docs/plans/overview.md`. Migrations `0018`–`0022`.

- **Monthly plan.** `clients` holds the targets (`backlinks_target`, `articles_target`,
  `gbp_posts_target`, `review_requests_target`, `ai_fixes_target`; `keywords_target` is for
  Rankings) and `package`. `client_month_plans` snapshots them per month the first time a month is
  read (`private.ensure_month_plan`). Editing a target changes only the current month; past months
  never change. A client who starts after the 1st gets that month scaled to the days left.
- **`work_items` is the only record of delivered work.** Every count on the Overview and the
  Dashboard is `sum(quantity)` per client, month and `kind`. The unique index on
  `(source, source_id, client_id)` means one piece of work counts once.
  - Tasks feed it by trigger: a task with `counts_as` set adds `units` per client when that client
    is ticked off, and removes it when un-ticked; changing `counts_as`/`units`/title moves the
    rows. VAs and writers can't change `counts_as` (guard trigger).
  - The team logs work by hand (`source = 'manual'`, this or last month, a negative quantity needs
    a note). Logged and removed entries go to `activity_log`.
  - **Contract for the coming pages:** when a backlink goes live, an article is published, a Google
    post is sent, a review request goes out or an AI fix is applied, insert one `work_items` row
    with `source` = `backlink` / `article` / `gbp_post` / `review_request` / `ai_fix` and
    `source_id` = that row's id (service role or a security-definer trigger), and delete it if the
    thing is undone. When a page starts writing its own rows, turn `counts_as` off on the matching
    task type so nothing counts twice.
- **Progress and status.** `client_month_progress(client, month)` returns target, done, expected by
  today and a status (`done`, `on_track`, `behind`; past months `delivered`, `short`). Behind =
  below schedule by more than max(1, 15% of the target), from day 5. `private.check_client_pace`
  raises or clears the `pace:<client_id>` alert for Active clients; `client.health` is always the
  most severe open alert (`private.refresh_client_health`, trigger on `alerts`), with
  `health_reason`. Never set `health` from the app. A daily pg_cron job (`overview-daily`, 07:10
  UTC) re-checks pace and health and creates the month's plans.
- **Where they show up.** `keywords`, `rank_checks` + `keyword_ranks` (engine `google`, `bing`,
  `google_maps`) are written by the Rankings jobs; AI answers come from AI Visibility checks
  (`aiv_runs` / `aiv_chats` / `aiv_mentions`, service role; `private.ai_place` reads them since
  0054 — the old `ai_checks` + `ai_answers` tables are unused and empty). Composite foreign keys keep every rank/answer on its own client's check.
  `client_visibility(client)` returns, per place, the latest check, the previous one and the
  baseline (first check on or after `started_on`): Google top 10, Bing top 10, map pack top 3,
  and AI answers naming the business. Only `status = 'done'` checks count. When a check finishes,
  log `rank.check_finished` / `ai.check_finished` for the history.
- **History.** `client_activity(client, before, limit)` pages `activity_log` for one client.
  Wording for every action is in `src/features/team/activity.ts`.

## Target locations

Plan: `docs/plans/target-locations/00-plan.md`. Migrations `0100`, `0101`.

- **Two kinds of location.** Where the business *is*: `clients.city / region / country_code` and
  the `client_business_profiles` address and `service_areas` (Add client step 2, onboarding, Edit
  details). Where it *wants customers*: chosen by a person on each module's page.
- **Who reads what at run time:**

  | Module | Reads only | Chosen in |
  |---|---|---|
  | Rankings: weekly check, Check now, Find better keywords, Ranking now | `rank_markets` | Rankings → Settings → Where we search from |
  | Backlinks: Find places, Shockwave AI search, Manual search | `backlink_targets` | Backlinks setup → Places |
  | AI visibility: checks and suggested questions | `aiv_projects.countries`, `places`, `aiv_prompts.country` | Setup card, Settings → Target locations |

- **No target, no run.** A new client starts with none in all three; each page shows "Choose a
  target location" and its run functions refuse. Nothing copies the address or another module's
  targets.
- **The address is still used** for the listing kit (name, address, phone), Google Business
  Profile, schema markup, the monthly report header, review reply drafts and how the client is
  listed and filtered.

## Rankings (DataForSEO)

Plan: `docs/plans/rankings/` (00-overview to 04-page-and-polish). Migrations `0024`–`0030`.
Several search locations per client: `docs/plans/rankings-countries/` (below).

- **Settings per client** (`rank_settings`): created on the first visit to the page
  (`ensureRankSettings`, service role) from the client's services and categories. It holds the
  check day, pause, topic and excluded terms, the Maps business, the scan and Search Console
  options. Device mobile, one weekday per client (spread by client id), 09:00 UTC.
- **Search locations** (`rank_markets`, plan `docs/plans/rankings-countries/`, migrations
  `0091`–`0097`):
  - Each client has one home location and up to 9 more. A location is a country or a city in it:
    a DataForSEO location code from the cached `dfs_locations` list (downloaded once a month per
    country, free). Each location has its own engines (Google top 100, Google Maps top 20, Bing
    top 100) and language.
  - The home location is the first one a person adds in Settings (`add_rank_market`). It is never
    made from the client's address. Checks, research and the DataForSEO part of a scan are blocked
    until there is one ("Choose a search location").
  - `keyword_markets` says which locations check each keyword. New keywords get every location.
  - Every `rank_checks`, `keyword_research_runs`, `rank_scans` and `keyword_candidates` row has
    a `market_id`. A run checks only its keywords' locations, and finalize compares each location
    with itself.
  - Managed with `add_rank_market`, `update_rank_market`, `set_home_market` and
    `archive_rank_market` (rankings managers).
  - Rankings pages show one location (`?market=slug`, home by default).
  - The Overview, Dashboard and monthly report show home first, then the other locations:
    - `client_visibility.markets`;
    - "+N locations" on the Dashboard;
    - one report block per location in `rankings.markets`.
- **Tracked keywords** (`keywords`): added only through `add_keywords`, `replace_keyword`,
  `track_candidate`, `archive_keyword` (security definer, admins and managers). Phrases are
  normalized by trigger; at most `clients.keywords_target` active ones. Archiving keeps history.
  New keywords queue a `partial` run so they get a first position within minutes.
- **Checks.** `rank_runs` (one per weekly/manual/new-keywords run) → `rank_checks` (one per
  engine) → `serp_tasks` (one per DataForSEO task id, the ledger) → `keyword_ranks`. Tasks are
  posted to the standard queue with a postback URL; `/api/webhooks/dataforseo` stores the result
  with `dfs_store_rank` (idempotent). The cron route recovers anything missed (`tasks_ready`,
  `task_get` after 2 hours, expired after 24) and `dfs_finalize_runs` writes the summary, the run
  status, the `rank.check_finished` history line and the `rankings:failed:` / `rankings:drop:`
  alerts. Only `full` checks count on the Overview, and "since the start" compares the same
  keywords on both sides (`private.rank_place`: `compared`, `current_compared`).
- **Research** (`keyword_research_runs` → `keyword_candidates`): Labs ranked keywords, ideas,
  suggestions, related and competitor keywords (country level), a relevance gate (topic and
  negative terms), then Google Ads search volume for the client's city (cached 35 days in the
  shared `keyword_metrics`), scored in `src/features/rankings/scoring.ts`. Runs in steps with a
  heartbeat; the cron resumes stale ones. Weak keywords and suggested swaps are computed on the
  page from the same scores; the team decides every swap.
- **Money.** Every DataForSEO call goes through `src/lib/dataforseo/client.ts` and writes a
  `dfs_calls` row with the real cost. `dfs_settings` holds the monthly budget, research runs per
  client per month and the low-balance warning; over budget, new checks and research are refused
  in the database. Check now is limited to once a day per client.

## Backlinks (DataForSEO)

Plan: `docs/plans/backlinks/` (00-overview to 07-strategy-brief). Migrations `0031`–`0034`, `0036`–`0038`.

- **Backlink setup** (`12-shared-setup.md`, migration `0051`): the brief and the places are one setup
  above the three tabs, edited in a sheet (`?setup=brief|places`; the old `/backlinks/strategy` URL
  redirects there) and loaded once by `setup.ts` (`backlink_setup` RPC). The tabs stay locked and load
  nothing until it is complete.
- **Strategy brief** (`backlink_briefs`, edited in the setup sheet, migration `0038`): reach
  (local/national/global), buyer (B2B/B2C/both), offering (services/software/products), audience,
  1–5 core + up to 12 adjacent topics, trusted sites, competitors, exclude terms, kinds of sites.
  Saved by `save_backlink_brief` (admins, managers; versioned). Find places needs it (plus a city or
  region place for local clients, a country for national/global) — `private.backlink_brief_missing`.
- **Search plan**: `search-plan.ts` builds up to 60 searches from the brief × the ticked places ×
  `backlink_footprints` (which reach/buyer/offering/site type each serves; `{place}`, `{topic}`,
  `{service}`, `{industry}`). The action sends the plan to `request_backlink_discovery(client,
  target_ids, queries, brief_version)`, which checks it and saves the run + its queries in one
  transaction; the job runs them as saved (failed searches retried once).
- **Top 30** (`shortlist.ts`): undecided searched places are re-scored from the brief (topic match,
  site-type weight by reach/buyer, local only for local clients), the best ~80 get a strength check,
  then Claude (`src/lib/ai/claude.ts`, Haiku 5.5, structured output, cost in `ai_calls`, monthly
  `ai_monthly_budget_usd`) reviews them against the brief and picks up to 30 with a reason each.
  `dfs_apply_shortlist` applies it: picks → Review (`pending_review`, `shortlist_rank`), kept →
  More (`reserve`), misfits → Hidden (`ai_rejected` / `competitor`). Review never holds more than 30.
  Without `ANTHROPIC_API_KEY` the rule score × strength picks. `rerank_backlinks` redoes it without
  searches. Basics tab = core listings that fit the brief (`directories.core_reach/buyer/offering`)
  plus the brief's trusted sites (`source` core / brief).

- **Places to be found in** (`backlink_targets`, migration `0036`): the team adds the cities,
  regions or countries where the client wants customers (each a DataForSEO location code from
  `dfs_locations`, with editable search words). Find places searches only these; the client's
  own city is not used. `add_backlink_target` / `update_backlink_target` / `remove_backlink_target`.

- **The library** (`directories`): one row per place you can get listed on, shared by every
  client and holding no client data. `site_key` is the place (the domain; a platform tenant such as
  `peoria.chambermaster.com`; or domain + city path such as `patch.com/arizona/peoria`),
  `rank_target` is what strength is checked on. Seeded with US core listings (Google Business
  Profile, Bing Places, Apple, Yelp, BBB, …; industry ones by `core_industries`) and a blocklist.
  Admins and managers edit (`set_directory`) or block (`block_directory`) a site for everyone.
- **Find places** (`backlink_runs` → `backlink_run_queries` → `backlink_opportunities` +
  `backlink_opportunity_hits`): `request_backlink_discovery(client, target_ids)` (admins, managers and VAs who can see
  the client; each place once a day, at most 60 searches a run via `private.backlink_search_estimate`,
  `backlink_runs_per_client_month`, both budgets) queues a run for the ticked places; the action
  starts it with `after()`. `src/features/backlinks/discovery.ts` builds up to 12 searches per place
  plus 4 industry searches from `backlink_footprints` (`{place}` = the place's search words; no
  search operators: they cost 5x), runs each from its place's location code on Google Live
  (desktop, depth 30) or reuses `serp_result_cache` (same search, same place, within 90 days), adds
  a Maps call per place for competitor domains, classifies every result (`classify.ts`, `site-key.ts`,
  `scoring.ts`, pure) and stores places with `dfs_store_backlink_candidates` (idempotent; never
  changes a place a person decided). Hidden places keep a `filter_reason`.
- **Review**: `review_backlink_opportunities` (approve, reject with a reason, restore), every row
  checked against the caller's clients; one history line per call.
- **Site strength**: `request_strength_check` returns the sites never checked or checked over 30
  days ago (managers can force), then `bulk_ranks` + `bulk_spam_score` (Backlinks API, Live) and
  `dfs_store_strength`. `directories.authority` is DataForSEO's 0–100 conversion of the 0–1000
  Domain Rank. A `40204` answer sets `dfs_settings.backlinks_access = 'denied'` and the button is
  disabled with the reason.
- **Money**: Backlinks spend is the `dfs_calls` rows whose `ref` is a run or a strength check;
  it is capped by `dfs_settings.backlinks_budget_usd` on top of the shared monthly budget.

### Manual Search (catalog and work list)

Plan: `docs/plans/backlinks/09-manual-search.md`; site list: `10-manual-catalog.md`. Migrations
`0045`–`0048`. Code: `src/features/backlinks/manual/`.

- **`backlink_catalog`**: the agency's trusted sites (one per `directories` row, so strength and
  blocking stay shared). Who each suits (`countries`, `reach`, `buyer`, `offering`, `industries`),
  cost (`pricing`, `price_note`), usual link, priority, needs, how-to, warnings, `verified_at`.
  Plays (`kind = 'play'`, site key `play:<slug>`) are tactics where the VA records the real site.
  VA suggestions wait inactive (`suggestion_status = 'pending'`); problem reports sit on the row.
  Managers edit through `save_catalog_site` / `verify_catalog_site` / `review_catalog_suggestion`.
- **Matching** (`manual/match.ts`, read time): the brief's places give the countries (else the
  client's country); reach, buyer and offering come from the brief; industry keywords match the
  client's industry, categories, services and brief topics.
- **`backlink_submissions`**: one per approved opportunity, from any tab (trigger on
  `backlink_opportunities`). To do → Doing → Submitted → Live, or Blocked (reason) / Skipped.
  An opportunity leaving Approved skips its submission. History in `backlink_submission_events`.
- **Work ledger**: entering Live inserts `work_items (kind 'backlinks', source 'backlink',
  source_id = submission id, delivered_on = live_on)`; leaving Live or deleting removes it.
  Backlink tasks now default to `counts_as` none.
- **Follow-ups**: pg_cron `backlinks-follow-ups` (daily 07:00 Phoenix) notifies the assignee
  (`backlink_follow_up`, one per person and client) for due follow-ups and listings waiting 21+
  days in Submitted.
- **Weekly goal**: `weekly_links_summary` (`0137`) is the one read for a client's week and month of
  links. pg_cron `weekly-links-reminders` (Wednesday 07:00 Phoenix) notifies whoever works on a week
  that is under half (`weekly_links_due`); triggers on posts and submissions tell the account manager
  when a counted link is gone (`backlink_gone`). One unread message per person and client.
- **Link quality** (`links/quality.ts`, `0141`): the Link report compares our team with the outside company on staying online,
  clickable, not hidden from Google and on topic, plus average minutes per link (`backlink_posts.minutes`). A link without one
  of the client's weekly sites gets its topic answer from `set_link_topic`.
- **Logins**: `add_backlink_login` lets backlink workers save the directory account to the vault
  for a submission (password only in Vault).

## AI Visibility

Plan: `docs/plans/ai-visibility/` (00 research to 08 checks). Migrations `0052`–`0055`.

- **Setup** (`aiv_projects`, `aiv_brands`, `aiv_topics`, `aiv_prompts`): the setup card asks for
  the target locations (1–3 countries, optional cities to name in questions), then
  `start_aiv_project` fills the brand, description, buyers and competitors from the client profile,
  backlink brief and `client_competitors`. Target locations live in `aiv_projects.countries` /
  `places` and are changed in Settings → Target locations (`save_aiv_project`, which moves the
  questions of a removed country to the first one). Up to 50 active
  questions; platforms `aiv_model` (chatgpt, gemini via LLM Scraper; ai_overview, ai_mode via SERP;
  claude, perplexity via LLM Responses with web search); weekly by default (admins: twice a week,
  daily).
- **Runs** (`aiv_runs`, `aiv_tasks`): `dfs_queue_aiv_runs` (cron) or `request_aiv_run` (Run now);
  stages plan → dispatch → collect → analyse → classify → insights → done in
  `features/ai-visibility/pipeline.ts`. A worker works ≤4 minutes and releases the run while queued
  answers come back; the 10-minute cron claims it again. Caps: `aiv_max_run_usd` per run,
  `aiv_monthly_budget_usd` per month.
- **Answers** (`aiv_chats`, `aiv_mentions`, `aiv_sources`, `aiv_ads`, `aiv_domains`): deterministic
  brand matching plus Haiku's list (positions by first appearance, sentiment for tracked brands);
  sources read vs cited; domain types by rules then Haiku (global cache).
- **Metrics** (security-invoker reads `aiv_overview`, `aiv_trend`, `aiv_matrix`, `aiv_prompt_table`,
  `aiv_sources_*`, `aiv_gap`, `aiv_chats_page`): visibility, share of voice, position, sentiment,
  win rate; filters by date, platform, country, tags (any/all), topics.
- **Actions** (`aiv_actions`): robots.txt AI-crawler checks and Haiku actions from gap sites; Done
  inserts `work_items (kind 'ai_fixes', source 'ai_fix', source_id = action id)`. "Send to
  Backlinks" (`send_aiv_source_to_backlinks`) creates a `pending_review` opportunity with source
  `ai_visibility`, shown in Standard Search Review with a "Cited by AI" badge.

## Content (Zernio posts, WordPress and Git-site articles)

Plan: `docs/plans/content/` (00 research to 09 checks). Migrations `0058`–`0060`.

- **Posts** (`content_posts`, `content_post_targets`): one post, one target per connected account
  with its own text, files and platform options. Schedule, publish now, update, cancel, retry, edit
  published text and take down go through `features/content/actions.ts` → Zernio `/v1/posts`. Files
  live in the `content-media` bucket and are pushed to Zernio's presigned storage at send time
  (reused for 6 days).
- **Articles** (`content_articles`): Tiptap editor (`/content/articles/[id]`), cleaned HTML, sent to
  the client's WordPress through Zernio's Blogs API (publish now or schedule with `publishDate`).
  SEO plugin fields and categories can't be set: a "paste the SEO fields" step follows publishing.
- **WordPress connect:** Connections → Website card (WordPress.com OAuth or an application password
  passed straight to `/v1/connect/wordpress/token`); `setupWordPress` fills `content_settings`.
- **Status:** `post.*` webhooks (read back with `getPost`) and `reconcileContent` in the hourly
  `zernio-sync` cron and on page visits; articles have no webhooks, so scheduled ones are read back.
- **Work ledger:** published articles → `articles`, published Google Business Profile targets →
  `gbp_posts` (triggers), counted on the Overview.

## Git-based sites (Sveltia / Decap CMS on GitHub)

Plan: `docs/plans/git-cms/` (00 research to 09 checks). Migrations `0064`–`0068` (`0068` schedules
the `content-publish` pg_cron job, every 5 minutes).

- **Connecting** (Connections → Website → Git-based site; or the client's onboarding link):
  - the GitHub App install → `/integrations/github/callback`, which checks the one-time state and the person's GitHub access to the installation, with a repo picker at `/integrations/github/pick`;
  - or a fine-grained token, checked first and then stored in Vault.
  - `discoverSite` reads the CMS config (`admin/config.yml`…), picks the blog collection, maps the fields and guesses the post URL pattern. Set up site lets the team fix any of it.
- **Publishing** (`features/git-sites/publish.ts` via `content/actions.ts`):
  - the article HTML → Markdown (turndown), YAML front matter from the field map, and the featured and inline images → the media folder, all in **one commit** (Git Data API, retried from a fresh head if `main` moved; no commit when nothing changed);
  - edits made on the site since our last commit are a conflict, with Overwrite;
  - unpublish = `draft: true`; delete removes the post file.
- **Going live** (`deploy.ts`): Vercel GitHub deployments / Netlify commit statuses, then the page itself (200 + the title). Failed builds, or not live after 30 minutes, mark the article failed.
- **Cron** (`/api/cron/content-publish`, every 5 minutes): due scheduled articles, builds in progress, daily connection health.
- **Webhook:** `/api/webhooks/github` (app uninstalled or repo removed → needs attention).
- **Work ledger:** the same triggers as WordPress; the URL is `coalesce(wp_url, live_url)`.

## WordPress Connector (the LeadMaker Connector plugin)

Plan: `docs/plans/wp-connector/` (00 research to 12 rollout). Migrations `0069`–`0079`.

- **The plugin** (`wordpress-plugin/leadmaker-connector/`, PHP 7.4+, WordPress 6.0+): the client
  uploads it, activates it, and approves the connection. It answers signed requests for an
  allowlist of operations: `site.info`, `content.list/get`, `seo.get/update`,
  `post.publish/update/unpublish/delete`, `media.sideload`, `terms.list`,
  `redirects.list/create/delete`, `schema.get/set/clear`, `connection.disconnect`. Each runs as the
  WordPress user who approved, inside the scopes the site owner leaves on (read, SEO, posts,
  redirects, schema), and lands in the plugin's activity log. SEO fields go through an adapter per
  SEO plugin (Yoast, Rank Math, AIOSEO, SEOPress, The SEO Framework, or our own tags when there is
  none); edits purge the known page caches.
- **Connecting** (Connections → Website → LeadMaker Connector, or the onboarding link):
  - a one-time code `LMC-XXXX-XXXX` (`create_wp_connect_code` / `onboarding_create_wp_connect_code`; hash only, 30 minutes), used by one click (`/wp-admin/admin.php?page=leadmaker-connector&lmc_code=…`) or pasted;
  - the plugin calls `/api/wp/connect` (`wp_connect_preview`, then `wp_finish_connect`); the 32-byte secret goes to Vault (`wp_connection_secrets`) and to a non-autoloaded option on the site.
- **Requests** (`src/lib/wp-connector/client.ts`): HMAC-SHA256 over method, path, time, nonce and
  body hash in `X-LMC-*` headers; the plugin checks a ±5-minute window and remembers nonces. Tried
  in order: `/wp-json/lmc/v1/rpc`, `/?rest_route=/lmc/v1/rpc`, `admin-ajax.php?action=lmc_rpc`;
  the one that answered is kept in `wp_connections.transport`.
- **Events** (`/api/wp/events`, signed): `deactivated` and `update_signature_failed` → needs
  attention; `disconnected` → removed; `activated`, `updated`, `scopes_changed` → the facts are
  refreshed.
- **Inventory and On-page SEO** (`/clients/[slug]/on-page-seo`): pages and posts synced into
  `wp_pages` (`store_wp_pages`, incremental by modified time), issues computed by `issues.ts`;
  inline and bulk edits, Claude suggestions (`ai.ts`, reviewed before sending), Redirects and
  Schema tabs. Every change is a `wp_changes` row (started, then finished or failed) with Undo.
- **Publishing:** Content articles to a connector site go through `features/wp-connector/article.ts`
  (`post.*`, images sideloaded, SEO fields and categories set directly); due scheduled articles are
  sent by the `content-publish` cron.
- **Cron** (`/api/cron/content-publish`, every 5 minutes): due articles, the daily health check
  (`checkWpConnection`) and due page syncs (`runConnectorJobs`).
- **Releases and updates:** `npm run wp:release -- <version>` builds, signs (Ed25519, key only in
  the signer's `.env.local`), uploads to the private `plugin-releases` bucket and writes
  `wp_plugin_releases`. Sites ask `/api/wp/plugin/info` and download through
  `/api/wp/plugin/download`; the plugin verifies the signature before installing. The newest stable
  zip is also at `/downloads/leadmaker-connector.zip`.
- **Client help:** `/connector` (`src/app/connector/page.tsx`, public; also served on the
  onboarding host) is the page the plugin and the onboarding steps link to: install, what
  LeadMaker can change, and the firewall guide.
- **Pilot flag:** `WP_CONNECTOR_ENABLED=1` shows the Connections card and On-page SEO to the whole
  team (admins only until then) and, with a published release, the onboarding offer
  (`connectorOfferReady`).
- **Tests:** `npm run wp:test` (smoke, PHP × WordPress matrix), `wp:test-seo`, `wp:test-redirection`,
  `wp:test-update`, `wp:test-compat`, `wp:pcp`; CI in `.github/workflows/wp-connector.yml`.

## Ranking scan (Rankings → Ranking now)

Plan: `docs/plans/ranking-scan/` (00 research to 08 checks). Migrations `0061`–`0063`.

- **Sources:**
  - DataForSEO Labs `ranked_keywords` (national; after `domain_rank_overview` says the site ranks);
  - Google Search Console through Zernio (`googlesearchconsole`, 3 months, query+page aggregated per query);
  - Google Business Profile search keywords through Zernio (last 3 full months).
  Each row lists its sources.
- **Runs** (`rank_scans`, `rank_scan_keywords`):
  - Triggers: Scan now (`request_rank_scan`, 4 a client a month), monthly (`dfs_queue_monthly_scans` in the rankings cron), and Search Console or Business Profile connected (a trigger on `social_accounts`, which for Search Console also verifies onboarding; Business Profile since `0085`).
  - `processRankScans` in `features/rankings/scan.ts`. Queued scans start at once through `startRankScansSoon()` (after Scan now, and from the Zernio account sync when Google connects), with the 10-minute rankings cron as the fallback. Never queue a scan without starting it, or it waits up to 10 minutes on "Starting".
  - A scan that found Search Console or Business Profile "not connected" while it was connected mid-scan queues a follow-up scan, run in the same pass.
  - Paid gaps (city volume, intent) are cached in `keyword_metrics`.
- **Verdicts:** Keep, Quick win, Brand, Watch, Not useful (`scan-verdicts.ts`). A tracked keyword judged Keep is never weak and never offered as a swap.
- **Reuse:** keyword research reuses a scan under 14 days old instead of paying for `ranked_keywords` again. The Overview shows "Ranks for N keywords".

## Reviews

Plan: `docs/plans/reviews/` (00 research, 01 overview and as built, 02 data model, 03 screens).
Migrations `0080`–`0084`.

- **Mirror:** `reviews` holds the client's Google Business Profile and Facebook reviews from
  Zernio's v2 reviews API (`src/lib/zernio/reviews.ts`, host `api.zernio.com`, not v1's
  `zernio.com/api`). `syncClientReviews` (`features/reviews/sync.ts`)
  reads 20 pages on a client's first import (quiet: no alerts or history) and 2 after; the
  `reviews` cron syncs clients not synced for 6 hours; `review.*` webhooks are hints, read back
  with `getReview`. Everything lands through `zernio_store_reviews`.
- **Replies:** drafts by Claude Sonnet 5.5 (`features/reviews/ai.ts`, automatic for new reviews
  when the setting is on, at most 20 per batch) or the team; a person posts after a confirm
  (`postReviewReply` → `review_claim_reply` → Zernio → `review_finish_reply`). Per platform
  (`features/reviews/reply.ts`): Google keeps one reply, so sending again replaces it, and it can be
  removed; on Facebook every send adds a public comment no app can delete, so an existing reply is
  only edited (`PATCH /v2/comments/{id}`), after reading the live review.
- **Requests:** `create_review_requests` (one customer or a CSV of up to 500, consent required),
  the intake URL, or a link to share. `runReviewQueue` (`features/reviews/send.ts`) claims due
  requests and sends them with Twilio SendGrid (`SENDGRID_API_KEY`, `REVIEWS_EMAIL_FROM`; no
  idempotency key, so the claim is what stops a double send) and Twilio
  (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`), right after creation (`after()`)
  and from the cron; one reminder after `reminder_days`. Links use `https://ONBOARDING_HOST`
  when set (`reviewLinkBase`).
- **Customer page:** `/r/<token>` through the session-less client and `review_page_*`; Google
  and Facebook buttons for every rating, a private form for 1–3 stars, an opt-out. Private
  feedback raises `review_feedback:<id>` (action needed), notifies the account manager and, when
  Settings has an address, is emailed to the business.
- **Ledger and alerts:** each request counts once in `work_items` (`kind = review_requests`)
  when first sent; a new 1–3 star review raises `review:<id>` until it has a reply.

## Monthly report

Plan: `docs/plans/monthly-report/`. One `client_reports` row per client and month (`0087`).

- **Making it:** `request_report` (Make report / Refresh data) or `report_queue_monthly` (the
  `reports` cron, last month for active and onboarding clients) → `report_claim` →
  `processReports` (`features/reports/process.ts`): `gatherReport` reads every section from
  stored data plus Search Console and Business Profile through Zernio into one frozen,
  versioned snapshot (`data`, `REPORT_DATA_VERSION`); Claude Opus 5.5 (`reports/ai.ts`, feature
  `reports.narrative`) writes the summary and next month's plan unless the team edited it;
  `report_store` saves the draft; a monthly-job draft notifies the owner, or the admins when there is none (`report_ready`).
- **Team page:** `/clients/[slug]/report`, the shared `ReportDocument` in team mode; edits,
  hide, approve and reopen through `report_*` functions (`reports.manage`: admins, managers).
- **PDF:** `@react-pdf/renderer` (`features/reports/pdf/`), same figures as the page
  (`reports/figures.ts`).
- **Sending:** `report_set_delivery` → `report_start_send` (one send at a time) →
  `deliverReport` (`reports/send.ts`, after the response): final PDF, stored in the private
  `client-reports` bucket, SendGrid email with the PDF and the link (`REPORTS_EMAIL_FROM`,
  reply-to the account manager) → `report_finish_send`.
- **Client page:** `/report/<token>` through the session-less client and `report_page_get`
  (approved or sent only; reopening clears the token).

## Deleting a client

Plan: `docs/plans/client-delete.md`. Migrations `0098` (notification kinds) and `0099`.

- **Request** (admins, Overview → ⋯ → Delete client): `client_delete_preview` gives the dialog
  its summary (counts, running work, scheduled items, Zernio, Connector sites, GitHub repos).
  `request_client_delete(client, typed name, now)` checks the admin, the name and running work
  (`private.client_busy`), sets `clients.delete_after` (now + 7 days, or now) and stage Churned
  (every queue skips it), cancels queued review requests, writes `deleted_clients` and notifies
  the other admins (`client_deleting`). The action then cancels scheduled posts and unschedules
  articles (`cancelPost`, `unpublishArticle`).
- **Hidden:** the `clients` select policy shows a client with `delete_after` to admins only, the
  update policy refuses edits, and the Dashboard list, health counts, alerts, sidebar search and
  task picker filter it out. Admins see a banner with Restore on its pages and a "Being deleted"
  list on the Dashboard.
- **Restore** (`restore_client`, within the 7 days): clears `delete_after` and puts the old stage
  back. Cancelled content stays cancelled.
- **Purge** (`features/clients/purge.ts`; hourly from `zernio-sync`, or straight after "Delete
  now"): `client_purge_claim` → `offboardZernio` (accounts, then the profile) →
  `tellSiteToDisconnect` per Connector site → storage files from `client_storage_paths` (images
  inside Zernio WordPress articles are kept: the live pages load them) → `delete_client` (Vault
  secrets of Git and Connector sites, tasks linked only to this client, the client row; 73 tables
  cascade; cost logs keep an empty client). A failure → `client_purge_failed` (retried after 20
  hours, `client_delete_failed` notification). The team history keeps `client.deleted`.

## Site sync (articles changed on the client's site)

Plan: `docs/plans/site-sync/00-plan.md`. Migrations `0115` (notification kinds), `0116` (columns,
`content_article_site_result`, 30-day delete), `0117`, `0118` ("many at once", keywords).

- **The check** (`features/content/site-sync/`): `decide.ts` holds the rules (pure, tested);
  `git.ts` reads the branch head and, only when it moved, the post folders at that commit, with the
  commit history for what happened to a missing file; `wordpress.ts` lists a Connector site's posts
  (a missing one is asked for by ID) or reads each article through Zernio ("not found" twice).
- **When:** the `content-publish` cron (Git sites every 5 minutes, Connector hourly or when
  `wp_pages` has news, Zernio daily); opening an article or the Articles tab; Check the site; a 404
  in the keyword reader; a GitHub `push` webhook (the app must subscribe to **Push**).
- **Result:** one function, `content_article_site_result` (gone, hidden, moved, changed,
  not_showing, back…). Gone and hidden set `status = 'cancelled'`, `removed_at` and `removed_from`
  (what's needed to bring it back). Deleted ones are removed here after 30 days
  (`content_articles_expire`). Publishing, keeping or editing it clears the removal.
- **Never by mistake:** three or more and half of a site's articles, or ten, gone at once are only
  a question (`pending_removals` on the connection, or `content_settings` for Zernio). A file no
  commit on the branch ever had is "not showing", not deleted.
- **Delivered work:** removed in the same month leaves the count; earlier months keep it.

## Keyword placement (where each keyword appears)

Plan: `docs/plans/keyword-placement/00-plan.md`. Migrations `0111` (notification kinds), `0112`
(tables), `0113` (functions, token), `0114` (schedule). Free: plain web requests only.

- **Matcher** (`src/lib/keyword-match/`, pure, browser and server): `match.ts` finds **exact**
  (words together, in order; case, accents, plurals, hyphens ignored) and **close** (all important
  words in one sentence, with -ing/-ed forms) matches; `zones.ts` counts them per place (address,
  SEO title, main heading, headings, text, meta, image text, links pointing here); `html.ts` turns
  a page into those zones without menus, headers and footers. Language = the home search location's.
  Tests: `npm test` (Node's runner; `tests/register.mjs` resolves `@/` and drops `server-only`).
- **Article editor:** `KeywordMarks` paints decorations over the text (never saved or published);
  the side panel counts with the same matcher. `content_articles` writes queue the article
  (`keyword_article_queue`), matched after the save into `keyword_article_hits`.
- **The job** (`features/keyword-placement/scan.ts`; `/api/cron/site-scan` every 10 minutes, and
  `placementSoon()` right after a change): 1. queued articles; 2. clients whose keywords changed are
  matched again from stored text (`site_scan_settings.rematch_at`, set by triggers on `keywords` and
  `rank_markets`); 3. clients with pages due. A scan (`site_scan_runs`) first finds pages (sitemaps,
  links, `wp_pages`, published articles, ranking URLs, added by hand; at most `page_limit`), then
  reads each due page (`site_pages.next_read_at`) and stores its text (`site_page_texts`) and
  matches (`keyword_page_hits`). Unchanged pages answer 304. One client is held by `lock_id` for 3
  minutes after its last sign of life, so a stopped worker never blocks it.
- **One row per real page:** `urlKey` folds scheme, "www.", trailing slash and tracking parameters;
  a redirect or canonical to a listed page marks the row `moved`. A page is `gone` after two
  not-founds. Blocked or JavaScript-only pages fall back to the Connector's `content.get`.
- **Target page:** `keywords.target_page_id` / `target_article_id` / `target_url` (one at most), set
  by `set_keyword_target`; a replacement keyword inherits it. Warnings are computed in
  `warnings.ts`; only a keyword leaving its target page (`keyword_dropped`) and an unreadable site
  (`site_unreadable`) notify (owner and managers, else admins).
- **LeadMakerBot:** the reader's name; `/bot` (public, also on the onboarding host) explains it.

## Keyword roles (site page or blog article)

Plan: `docs/plans/keyword-roles/00-plan.md`; research: `docs/research/reports/Site page and blog
keywords.md`. Migrations `0119` (enums, `keyword_serps`, `client_services`, role columns on
`keywords`, `page_type` on `site_pages`, `keyword_role_events`) and `0120` (functions, triggers).
Free except Claude for Mixed keywords (inside the AI budget).

- **Classifier** (`src/lib/keyword-role/`, pure, tested in `tests/keyword-role*.test.mjs`):
  `results.ts` labels each of Google's top 10 (business, listing site, article, forum, video,
  reference, other); `words.ts` reads the wording, brand and topic; `decide.ts` decides in order
  brand → off topic → Google's results → wording → the client's services and cities → DataForSEO
  intent, and writes the reason; `page-type.ts` types the client's pages; `likely.ts` is the quick
  guess shown on research and scan suggestions.
- **Data flow:** the weekly check's `parseResult` keeps the top 10, `dfs_store_rank` stores it in
  `keyword_serps` (home location) and sets `keywords.role_due`. The role job
  (`features/keyword-roles/job.ts`) runs first in `/api/cron/site-scan` (30 seconds of each tick):
  it types untyped pages, then classifies due keywords through `store_keyword_roles` /
  `store_site_page_types` (service role). Claude (`keyword_roles.mixed`, Haiku) only words one
  line of advice for Mixed keywords that have Google results.
- **People:** `set_keyword_role` / `clear_keyword_role` (a manual role is kept; the app's own answer
  stays in `role_auto`), `save_client_services` (Rankings → Settings, "Services and cities") and
  `set_site_page_type`, all through `require_rankings_manager`. Changes are logged in
  `keyword_role_events`.
- **Screens:** Rankings → Keywords ("Belongs on" column, filters, role warnings from
  `features/keyword-roles/warnings.ts`, the panel's Google top 10), On the site (Type column), the
  target picker (pages that fit first), research and scan (likely role), the article editor (article
  keywords first, a warning on site page keywords), Content → Plan ("Article keywords without an
  article"), Overview ("Where keywords belong") and the monthly report ("Your service pages" /
  "Your articles"; older snapshots keep one table). "Weak" no longer counts an on-topic question.

## Costs (admins)

Plan: `docs/plans/pricing/00-plan.md`. Migrations `0108` (notification kinds), `0109`, `0110`.

- **Ledgers:** `dfs_calls` (DataForSEO's own charge per call), `ai_calls` (Claude, priced by
  `PRICES`/`CACHE_READ` in `src/lib/ai/claude.ts`), `backlink_submissions.cost_usd` (paid links,
  by `submitted_on`), `vendor_costs` (Zernio per client, product and month) and `fixed_costs`
  (bills typed in on the page, each optionally split evenly across onboarding and active
  clients). `client_ref` on both call ledgers is the client id kept after a delete (`client_id`
  goes null); triggers fill it and `dfs_calls.feature` (from `ref` via `private.dfs_feature_for`).
  Free polls (`tasks_ready`, $0) get no feature and are left out.
- **Months** are agency months (Phoenix time, `private.month_range`); Zernio's are UTC months
  because Zernio bills UTC days.
- **Reads:** `costs_month(month)` (per client, Shared, fixed split, totals and last month),
  `costs_history(n)`, `costs_client_month(client, month)` (areas, Zernio products and accounts,
  paid links, top runs, latest 200 calls), `costs_client_total` (Overview link), `costs_budgets()`
  (each budget measured by the same functions the budget guards use). All admin-only.
- **Zernio:** `readZernioCosts` (`features/costs/zernio.ts`) runs from the hourly `zernio-sync`
  job at most every 20 hours (or "Refresh Zernio costs"): `GET /v1/usage` snapshot (accounts,
  credit, X spend, cents) and `GET /v1/usage?range=custom&groupBy=profile` (USD, groups by
  `externalId` = our client id). `zernio_costs_store` replaces the month's rows (unknown ids
  become Shared) and the snapshot in `dfs_settings`; failures land in `zernio_costs_error`.
  On the 1st to 3rd, last month is read again.
- **Warnings** (`cost_alerts_run`, hourly, deduped per month in `cost_alerts`): a client over $5
  and twice its 3-month average (`cost_spike`), any X spend (`cost_x_spend`), DataForSEO or
  Claude on pace to pass its budget after day 3 (`cost_over_budget`).
- **Page:** `/costs` (tiles with the month's pace, by-client table that adds up, 6-month chart,
  budgets and balances, fixed bills) and `/costs/[clientId]` (works for deleted clients). CSV
  export is built in the browser.

## Next widgets for the Dashboard (when their modules exist)

- Columns in the client list: change in 30 days (Google top 10 is built).
- "This month" totals: backlinks built, articles published, articles waiting for approval, new
  reviews (`reviews.posted_at`; the Reviews page already counts them per client).
- "Publishing this week" across clients.
- Alerts written automatically by the Connections, Content and Backlinks modules.
