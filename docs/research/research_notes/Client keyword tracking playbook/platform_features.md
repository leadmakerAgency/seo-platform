# Shockwave (LeadMaker) platform: client workflow feature map, with depth on keywords

Read from code and docs only, as of 2026-12-13 (migrations up to `0110`). All paths are relative to `C:\Users\novac\OneDrive\Desktop\SEO-Platform\`. Default values come from migrations. Admins can change the live values in the database, and those were **not** checked (no SQL was run). The team-facing app is Shockwave. Everything clients see says LeadMaker ([CLAUDE.md](CLAUDE.md)).

## 1. How tracked keywords get in, how many, and how they are replaced or archived

### Takeaway
Keywords are tracked per client up to a hard cap, `clients.keywords_target`, which defaults to **20** (range 0–500). Only active keywords count against it. They change only through four database functions: `add_keywords` (up to 100 at a time), `replace_keyword`, `archive_keyword` and `track_candidate` (from research or a scan). A new or replacement keyword gets its first check within minutes, and archived keywords keep their history.

### Cited Findings
- `clients.keywords_target smallint not null default 20 check (between 0 and 500)`. Other defaults: `backlinks_target` 20, `articles_target` 8 — [supabase/migrations/0001_base.sql](supabase/migrations/0001_base.sql)
- The Add client form pre-fills "Keywords tracked" with 20 (plus backlinks 20, articles 8, Google posts 8, review requests 30, AI fixes 8). `create_client` falls back to 20 — [src/features/clients/components/new-client-form.tsx](src/features/clients/components/new-client-form.tsx) (lines 147–152); [supabase/migrations/0035_create_client.sql](supabase/migrations/0035_create_client.sql); [src/features/clients/constants.ts](src/features/clients/constants.ts) (`DEFAULT_PLAN`)
- The limit is enforced by the trigger `private.keywords_before_write`. When a client's active, tracked keywords reach `keywords_target`, inserting or un-archiving one fails with "This client tracks N keywords. Raise the limit in Edit details or replace one." The same trigger lower-cases and trims each phrase, and allows 1–80 characters and at most 10 words — [supabase/migrations/0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql) (lines 13–45)
- The limit counts **keywords, not keyword × location**. A client with 3 locations and 20 keywords still uses 20 slots — [docs/plans/rankings-countries/00-plan.md](docs/plans/rankings-countries/00-plan.md) ("Other decisions")
- `add_keywords(client, phrases[], source, topic)`:
  - admins and account managers only (`require_rankings_manager`);
  - 1–100 phrases per call, deduplicated after normalising;
  - a phrase that is already tracked is "skipped";
  - an archived phrase is brought back with its history;
  - logs `keyword.added` and queues a `partial` run for the new keywords.

  — [0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql) (lines 122–203)
- The Add keywords dialog takes one keyword per line or comma-separated, shows "X of Y used, Z left", and says each new keyword is "checked on Google, Maps and Bing within a few minutes, then every week with the rest". With several locations, the dialog can narrow which locations check the new keywords (`set_keyword_markets`) — [src/features/rankings/components/keyword-dialogs.tsx](src/features/rankings/components/keyword-dialogs.tsx); [src/features/rankings/actions.ts](src/features/rankings/actions.ts) (`addKeywords`, lines 74–104)
- `replace_keyword(old_id, new_phrase)`:
  - archives the old keyword with the reason "Replaced by “…”" and sets `replaced_by`;
  - tracks the new phrase (source `research` if it was a research candidate, else `manual`);
  - marks the old phrase's candidate dismissed, logs `keyword.replaced` and queues a partial run;
  - refuses the same phrase, and a phrase that is already tracked.

  — [0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql) (lines 233–282)
- `archive_keyword(id, reason)` sets `archived_at` and a reason (default "Stopped tracking"), puts its research candidate back to `new` and logs `keyword.removed`. The dialog's example reason is "Client no longer offers this" — [0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql) (lines 205–231); [keyword-dialogs.tsx](src/features/rankings/components/keyword-dialogs.tsx)
- `track_candidate(client, keyword_norm, market_id)` tracks a "Find better keywords" suggestion through `track_keywords_here`:
  - in the home location it behaves like Add (all locations);
  - in another location, the new keyword is checked there and at home, and a keyword that is already tracked gets that location added.

  — [supabase/migrations/0094_rank_markets_research.sql](supabase/migrations/0094_rank_markets_research.sql) (lines ~366–400 and `track_candidate`)
- Keyword sources (enum): `manual`, `research`, `onboarding`, `ranked` — [supabase/migrations/0024_rankings_kinds.sql](supabase/migrations/0024_rankings_kinds.sql)
- The Ranking now tab can track selected rows or "Track all N Keep" in bulk, and shows "N of LIMIT tracked keyword slots free" — [src/features/rankings/components/scan-view.tsx](src/features/rankings/components/scan-view.tsx) (lines 205–235)
- Empty state on Keywords: "No keywords tracked yet. Run keyword research to find the {limit} best keywords for this client, or add the ones you already know", with buttons Find keywords and Add keywords — [src/app/(app)/clients/[clientSlug]/rankings/page.tsx](src/app/(app)/clients/[clientSlug]/rankings/page.tsx) (lines 317–340)
- The limit is raised under Overview → Edit details ("Keywords tracked"). Only admins and managers can change keywords (`rankings.manage`). Anyone who can see the client can view Rankings — [src/features/overview/components/edit-client-dialog.tsx](src/features/overview/components/edit-client-dialog.tsx); [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md) ("Everywhere else")

### Inferences
- "20 keywords per client" is the default the product was designed around (mockup, plan, form defaults), but it is a per-client setting. Raising it is one field in Edit details, and the only database ceiling is 500.
- The cap counts active keywords only, so replacing never needs extra room, but adding does. That fits a fixed-size set that gets refined over time.
- Nothing seeds keywords automatically when a client is created: someone has to add, research or scan-track them. The `onboarding` source exists in the enum, but no code path using it was found.

### Gaps
- The live `keywords_target` values per client were not checked, because querying the database was out of scope.
- No code was found that adds keywords from onboarding answers. Searched for the `onboarding` source, and did not trace every onboarding action.

## 2. What engines are checked, how often, from where, and how deep

### Takeaway
Each tracked keyword is checked **weekly, on mobile**, from each of the client's search locations. The engines are chosen per location: Google organic (top 100), Google Maps (top 20) and Bing (top 100). New locations default to Google and Bing, so Maps has to be ticked on. Every client has one fixed weekday at 09:00 UTC (02:00 Phoenix), spread across clients by id. "Check now" can force a full check once every 24 hours.

### Cited Findings
- Engines are `google`, `google_maps` and `bing`, with depths "top 100", "top 20" and "top 100". "Not found" is shown as "Not in the top 100 / top 20", never as 0 — [src/features/rankings/constants.ts](src/features/rankings/constants.ts)
- Every task is posted with `device` mobile and `depth` 100 (20 for Maps). `rank_settings.device` defaults to `mobile` and `depth` to 100. `update_rank_settings` cannot change either one: its editable fields are the check weekday, pause, topic terms, negative terms and the Maps business — [src/features/rankings/tracker.ts](src/features/rankings/tracker.ts) (lines ~186–202); [supabase/migrations/0025_rankings.sql](supabase/migrations/0025_rankings.sql); [supabase/migrations/0097_rank_settings_drop_location.sql](supabase/migrations/0097_rank_settings_drop_location.sql)
- Engines are set per location (`rank_markets.engines`, default `{google,bing}`, 1–3 engines). The Add location dialog also starts with Google and Bing ticked, and Maps can be ticked per location — [supabase/migrations/0091_rank_markets.sql](supabase/migrations/0091_rank_markets.sql); [src/features/rankings/components/locations-card.tsx](src/features/rankings/components/locations-card.tsx) (line 493)
- Plan decision: "Google Maps in extra locations is off by default. The map pack only matters where the business serves" — [docs/plans/rankings-countries/00-plan.md](docs/plans/rankings-countries/00-plan.md)
- Schedule:
  - the weekday is a hash of the client id mod 7, so "300 checks don't all run on the same night";
  - the next run is that weekday at 09:00 UTC (02:00 Phoenix);
  - `dfs_queue_due_runs` queues a full run only when the client is not paused, its stage is `onboarding` or `active`, it has a home location and at least one active keyword, and no full run is already open.

  — [src/features/rankings/setup.ts](src/features/rankings/setup.ts); [supabase/migrations/0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql) (`next_rank_run_at`); [supabase/migrations/0093_rank_markets_runs.sql](supabase/migrations/0093_rank_markets_runs.sql) (`dfs_queue_due_runs`)
- Settings → "When we check": "Every location is checked on the same day, early in the morning, Phoenix time." The weekday can be changed and checks can be paused — [src/features/rankings/components/settings-view.tsx](src/features/rankings/components/settings-view.tsx)
- `request_rank_check` (Check now) allows one manual full check per 24 hours per client. It is refused when no location or no keywords are set, while a check is running, or when the month's DataForSEO budget is used up — [0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql) (lines 408–446); [docs/architecture.md](docs/architecture.md) ("Money")
- What each Google result records:
  - the best organic URL on the client's domain (`rank_group` and `rank_absolute`, ranking page URL and title);
  - the map-pack position inside the Google results (`local_pack_position`);
  - the SERP features, and whether an AI Overview cites the client's domain (`in_ai_overview`).

  Maps matches the listing by place_id, then cid, then domain, and stores rating and review count — [tracker.ts](src/features/rankings/tracker.ts) (`parseResult`, lines 300–380)
- Settings → "The business on Google Maps": the first check that finds the listing by website remembers it, so later checks match it exactly — [settings-view.tsx](src/features/rankings/components/settings-view.tsx); [tracker.ts](src/features/rankings/tracker.ts) (lines ~392–426)
- Pipeline:
  1. `rank_runs` → `rank_checks` (one per engine and location) → `serp_tasks` → `keyword_ranks`.
  2. DataForSEO's standard queue posts results back; a 10-minute cron recovers missed ones and expires tasks after 24 hours.
  3. `dfs_finalize_runs` writes the summaries, sets run status `done`, `partial` or `failed`, and raises alerts.

  — [docs/architecture.md](docs/architecture.md) ("Rankings → Checks"); [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md)
- Alerts:
  - `rankings:failed:<client>` when a run fails or is partial;
  - `rankings:drop:<client>:<market>` when **3 or more keywords dropped out of the Google top 10** in a location.

  — [supabase/migrations/0093_rank_markets_runs.sql](supabase/migrations/0093_rank_markets_runs.sql) (lines ~367–401); [docs/architecture.md](docs/architecture.md)
- Not supported:
  - **geo-grid / grid scans**: no code or migration found for "grid";
  - **desktop checks**: device is fixed to mobile;
  - **Yahoo / DuckDuckGo**: only the three engines above.

  The product plan proposed a geo-grid ("run monthly or on demand for the top 5 keywords") — [docs/product-plan.md](docs/product-plan.md) (row 6, phase 2); repo search for `grid` in `src` and `supabase/migrations` returned nothing.

### Inferences
- The Add keywords dialog says every keyword is checked on Google, Maps **and** Bing. That is only true where Maps is ticked for the location, and new locations default to Google and Bing. A playbook should say: tick Google Maps on the home location for local businesses.
- Weekly is the only automatic cadence. "Check now" (once a day) is for after a fix or a launch, not a routine.

### Gaps
- Whether existing clients' home locations include `google_maps` depends on live data. The backfill copied the old `rank_settings.engines`, whose default was `{google,google_maps,bing}`.

## 3. "Ranking now" (ranking scan) and "Find better keywords" (research runs): what they do, volume and difficulty, scoring

### Takeaway
**Ranking now** lists everything the site already ranks for and gives each keyword a verdict: Keep, Quick win, Brand, Watch or Not useful. Its sources are DataForSEO Labs, Search Console and Business Profile search keywords. It runs monthly plus up to 4 manual scans per client per month. **Find better keywords** is a manual research run: Labs ideas, suggestions, related and competitor keywords, filtered for relevance, priced with local Google Ads volume and scored 0–100. It is capped at `research_runs_per_client_month` (default 4) at about $0.50 a run. Weak tracked keywords and suggested swaps are computed from those scores, and the team decides every swap.

### Cited Findings
- Scan sources:
  - DataForSEO Labs `ranked_keywords`, national, run only after a cheap `domain_rank_overview` says the site ranks;
  - Google Search Console through Zernio (3 months, aggregated per query);
  - Google Business Profile search keywords through Zernio (last 3 full months).

  Each row lists its sources — [docs/architecture.md](docs/architecture.md) ("Ranking scan"); [src/features/rankings/scan.ts](src/features/rankings/scan.ts)
- Scan triggers:
  - Scan now (`request_rank_scan`, 4 a client a month, `dfs_settings.rank_scans_per_client_month` default 4; the monthly scan still runs past the cap);
  - monthly (`dfs_queue_monthly_scans`, onboarding and active clients, every 30 days, home location);
  - when Search Console or Business Profile is first connected.

  A scan needs a website, Search Console or Business Profile — [supabase/migrations/0094_rank_markets_research.sql](supabase/migrations/0094_rank_markets_research.sql); [supabase/migrations/0062_rank_scans.sql](supabase/migrations/0062_rank_scans.sql); [docs/architecture.md](docs/architecture.md)
- Verdict rules (pure function; first match wins):
  - **Not useful**: excluded word, another language, informational with no topic match, or no demand;
  - **Brand**: a brand search;
  - **Keep**: position ≤ 10 with demand, ≥ 10 clicks, or ≥ 50 Maps reach;
  - **Quick win**: position 11–20 with ≥ 20 searches or ≥ 50 impressions a month, or Maps reach 15–49;
  - otherwise **Watch**.

  The position is Search Console's 3-month average when it has ≥ 10 impressions, else DataForSEO's. It also flags "Seen but rarely clicked: improve the title and description" — [src/features/rankings/scan-verdicts.ts](src/features/rankings/scan-verdicts.ts)
- "A tracked keyword judged Keep is never weak and never swapped". The Replace dialog warns when you try to replace a Keep or Quick win keyword — [CLAUDE.md](CLAUDE.md) ("Ranking scan"); [src/features/rankings/components/keywords-view.tsx](src/features/rankings/components/keywords-view.tsx) (line ~33)
- The Overview shows "Ranks for N keywords, N on page 1, N quick wins" from the latest scan — [src/features/overview/components/visibility-panel.tsx](src/features/overview/components/visibility-panel.tsx) (line 51)
- Research run steps, for one search location:
  1. what the site already ranks for (it reuses a scan under 14 days old instead of paying again);
  2. Labs `keyword_ideas` (limit 700);
  3. suggestions (200) and related keywords (depth 2);
  4. the top competitors' ranked keywords (300 each), with Yelp, Angi, BBB and other directories excluded;
  5. a relevance gate: a topic term must appear, no negative term, not another language;
  6. Google Ads search volume for the location (cached 35 days in the shared `keyword_metrics`);
  7. score, then save the best 500 plus every tracked keyword.

  — [src/features/rankings/research.ts](src/features/rankings/research.ts) (`MAX_CANDIDATES = 500`, `NOT_COMPETITORS`, steps 1–7); [docs/architecture.md](docs/architecture.md) ("Research")
- Research is limited to one open run per client and `research_runs_per_client_month` runs a month (default 4, range 0–50; failed runs don't count). It is refused when the DataForSEO budget is used up. The button estimate is $0.50 (`RESEARCH_ESTIMATE_USD`) — [supabase/migrations/0025_rankings.sql](supabase/migrations/0025_rankings.sql) (lines 243–246); [0094_rank_markets_research.sql](supabase/migrations/0094_rank_markets_research.sql) (lines ~124–135); [src/features/rankings/constants.ts](src/features/rankings/constants.ts)
- Research runs only by hand. `request_keyword_research` is called only from `runResearch` in actions.ts. The enum has `setup` and `monthly` triggers, but no scheduler for them was found — [supabase/migrations/0024_rankings_kinds.sql](supabase/migrations/0024_rankings_kinds.sql); [src/features/rankings/actions.ts](src/features/rankings/actions.ts) (grep `request_keyword_research`)
- Relevance terms (Settings → "What counts as relevant"):
  - topic terms come from the client's services, categories and industry;
  - the default negative terms are jobs, job, salary, hiring, career(s), diy, "how to", free, course, training, school, certification and license.

  — [src/features/rankings/setup.ts](src/features/rankings/setup.ts) (`topicTermsFrom`); [0025_rankings.sql](supabase/migrations/0025_rankings.sql) (`negative_terms` default); [settings-view.tsx](src/features/rankings/components/settings-view.tsx)
- Scoring: score = 100 × (0.40 volume + 0.20 intent + 0.20 ease + 0.10 value + 0.10 quick win).
  - Volume: log scale, 1,000+ a month = full marks; national volume at half weight when there is no local figure.
  - Intent: transactional 1, commercial 0.9, informational 0.3, navigational 0.2.
  - Ease: 1 − difficulty/100.
  - Value: CPC/$20.
  - Quick win: position 4–20 = 1, 21–50 = 0.5.

  — [src/features/rankings/scoring.ts](src/features/rankings/scoring.ts)
- A tracked keyword is weak if any of these is true:
  - fewer than 10 local searches a month;
  - informational intent;
  - not in the Google top 100 after 8 or more weekly checks while difficulty is over 40;
  - the same `core_keyword` as a tracked keyword with more searches (duplicate);
  - otherwise, a score under 35.

  — [scoring.ts](src/features/rankings/scoring.ts) (`weakReasons`)
- A suggested swap is the best untracked candidate on the same topic that scores at least 15 points higher. Each candidate is suggested once, and the team clicks Replace or Keep — [scoring.ts](src/features/rankings/scoring.ts) (`suggestSwaps`); [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md)
- Volume and difficulty on screen:
  - the Keywords table has columns "Searches/mo" and "Difficulty";
  - the row sheet shows "Searches a month in the city", "Searches a month, whole country", "Difficulty (0–100)" and a 12-month search trend;
  - difficulty is shown as a word: Easy < 30, Medium < 60, Hard.

  — [keywords-view.tsx](src/features/rankings/components/keywords-view.tsx) (lines 273–275, 485–494); [constants.ts](src/features/rankings/constants.ts) (`difficultyWord`)
- Data behind those columns:
  - local volume = Google Ads `keyword_metrics` for the location's code;
  - national volume and difficulty = Labs `keyword_metrics` for the country.

  Tracked keywords' Ads volumes refresh at the start of each rank run when missing or older than 35 days (one Ads call per location, up to 1,000 keywords) — [src/features/rankings/queries.ts](src/features/rankings/queries.ts) (lines 161–221); [src/features/rankings/volumes.ts](src/features/rankings/volumes.ts)
- Intent labels: Buying (transactional), Comparing (commercial), Researching (informational), Looking for a brand (navigational) — [constants.ts](src/features/rankings/constants.ts)

### Inferences
- Difficulty for a tracked keyword comes only from Labs data stored by a research run or scan, and only if Labs returned that keyword. A manually added keyword can show volume (Ads, refreshed weekly) and still have no difficulty until a research run covers it.
- The built-in replacement loop is: run Find better keywords (4 a month), look at the weak flags and suggested swaps, click Replace. Ranking now protects keywords that already perform (Keep).
- For a location set to a whole country, the "city" volume is really the country's Ads volume, because the location's own code is used.

### Gaps
- The live `research_runs_per_client_month` and `rank_scans_per_client_month` values were not checked.
- How the research tab sorts and presents candidates was not reviewed in depth (`research-view.tsx`, 720 lines).

## 4. Target page mapping, duplicate and cannibalization checks, and what "start position" means

### Takeaway
A tracked keyword **cannot be assigned a target URL**. The platform records whichever client URL ranks best each week ("Ranking page"). Articles and content-plan ideas can be linked to a tracked keyword, and tracked keywords are offered as WordPress focus keywords. There is **no cannibalization check**: the only duplicate checks are a unique phrase per client, a weak flag for two tracked keywords with the same core keyword, and duplicate titles or descriptions in On-page SEO. "Start" is the first position ever recorded for each keyword and engine.

### Cited Findings
- `keywords` has no target or landing-page column. It holds: id, client_id, phrase, tracked, created_by, created_at, archived_at, plus source, topic, notes, archived_reason, archived_by, replaced_by and first_checked_at. A repo search for `target_url`, `target_page`, `landing_page`, `preferred_url` and `cannibal` found nothing in rankings — [supabase/migrations/0019_overview.sql](supabase/migrations/0019_overview.sql) (lines 223–234); [supabase/migrations/0025_rankings.sql](supabase/migrations/0025_rankings.sql) (lines 58–68)
- The ranking page is observed, not assigned. `keyword_ranks.url` and `title` hold the best-ranking organic result on the client's domain (subdomains match). The Keywords table has a "Ranking page" column, and the plan's row sheet has a ranking URL history — [src/features/rankings/tracker.ts](src/features/rankings/tracker.ts) (lines 350–376); [keywords-view.tsx](src/features/rankings/components/keywords-view.tsx) (line 275, ~504); [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md)
- Phrases are unique per client among active keywords (`keywords_client_phrase_uniq` on lower(trim(phrase)) where not archived). `add_keywords` skips duplicates and `replace_keyword` refuses an already-tracked phrase — [0019_overview.sql](supabase/migrations/0019_overview.sql); [0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql)
- Near-duplicates: a tracked keyword with the same `core_keyword` as a tracked keyword with more searches is flagged weak ("Same search as “…”, which gets more searches") — [src/features/rankings/scoring.ts](src/features/rankings/scoring.ts) (`weakReasons`)
- No check exists across clients. Keywords are scoped to one client, and only `keyword_metrics` (volumes) is shared between clients — [0025_rankings.sql](supabase/migrations/0025_rankings.sql) (`keyword_metrics`, "not per client")
- Content links to keywords:
  - `content_articles` has `focus_keyword` and `keyword_id` (FK to `keywords`);
  - the article editor's "Focus keyword" picks from tracked keywords or takes free text;
  - `content_ideas` (the monthly content plan) has `keyword_id`, and the idea form offers "No keyword yet" or a tracked keyword for articles.

  — [supabase/migrations/0059_content.sql](supabase/migrations/0059_content.sql) (lines 124–125); [supabase/migrations/0104_content_upgrade_tables.sql](supabase/migrations/0104_content_upgrade_tables.sql) (`content_ideas`); [src/features/content/components/article-editor.tsx](src/features/content/components/article-editor.tsx) (lines 782–810); [src/features/content/components/plan-board.tsx](src/features/content/components/plan-board.tsx) (lines 739–746)
- On-page SEO (LeadMaker Connector WordPress sites):
  - tracked keywords are "offered as focus keywords" (`getTrackedKeywords`, up to 200);
  - Claude's suggestions get up to 40 tracked keywords as context;
  - issues include `no_focus_keyword`, `duplicate_title` and `duplicate_description`, but not a duplicate focus keyword.

  — [src/features/wp-connector/on-page.ts](src/features/wp-connector/on-page.ts) (lines 256–268); [src/features/wp-connector/ai.ts](src/features/wp-connector/ai.ts) (lines 85–108); [src/features/wp-connector/issues.ts](src/features/wp-connector/issues.ts)
- "Start" / "first rank": `keyword_first_ranks(client)` returns each keyword's earliest position per engine from a completed check ("start"). The table shows "started N" under the position, and the row sheet shows "First check: N" and "first checked {date}" (`keywords.first_checked_at`) — [supabase/migrations/0029_rankings_reads.sql](supabase/migrations/0029_rankings_reads.sql) (lines 1–18; per-location version in 0093); [keywords-view.tsx](src/features/rankings/components/keywords-view.tsx) (lines 307–308, 466–467, 550)
- On the Overview, "since the start" compares like for like: only keywords present in both the baseline (the first full check on or after `started_on`) and the latest check, and only `full` checks count. "Swapping keywords can't fake progress" — [docs/architecture.md](docs/architecture.md) ("Client Overview" and "Rankings → Checks"); [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md)
- A position that was not found is stored as null and shown as "—" with "Not in the top 100", never 0 — [constants.ts](src/features/rankings/constants.ts); [CLAUDE.md](CLAUDE.md)

### Inferences
- A keyword-to-page map, and any cannibalization review (two pages swapping for one keyword), has to live outside the platform or in keyword notes, or be done by eye from the "Ranking page" history. The article's linked keyword is the closest thing to an intended target page.
- Because the baseline is like for like, a replaced keyword drops out of the "since the start" comparison. Frequent swapping shrinks the compared set shown on the Overview.

### Gaps
- `keywords.notes` exists (≤ 500 chars), but no UI to edit it was confirmed (not traced).

## 5. Target locations: how a client's cities and areas are set and how they affect tracking

### Takeaway
Where rankings are checked from is **only** what a person adds in Rankings → Settings → "Where we search from". That is one home location plus up to 9 more, each a country or a city or region in it. The client's address is never used. Every check, research run, scan and keyword idea belongs to one location, and each keyword can be switched on or off per location. Backlinks and AI Visibility have their own separate targets.

### Cited Findings
- "A client is checked from one home location and up to 9 more (a country or a city in it)." Changes go through `add_rank_market`, `update_rank_market`, `set_home_market` and `archive_rank_market`, and the first location added becomes home. Pages show one location at a time (`?market=slug`) — [CLAUDE.md](CLAUDE.md) ("Search locations"); [supabase/migrations/0096_rank_markets_home_setup.sql](supabase/migrations/0096_rank_markets_home_setup.sql) (`add_rank_market`: "up to 10 places", no duplicate location, the first becomes home)
- Each location has its own DataForSEO location code (from the cached `dfs_locations`), country code for Labs, Bing code, language and engines — [supabase/migrations/0091_rank_markets.sql](supabase/migrations/0091_rank_markets.sql)
- `keyword_markets` lists which locations check each keyword. New keywords get every location, and a new extra location can "check all" current keywords (a partial run is queued at once) — [0091_rank_markets.sql](supabase/migrations/0091_rank_markets.sql); [0096_rank_markets_home_setup.sql](supabase/migrations/0096_rank_markets_home_setup.sql)
- "No target, no run":
  - a new client starts with no locations, and checks, research and the DataForSEO part of a scan are blocked ("Choose a search location");
  - the address on Add client and the business profile is only where the business *is*: listings, GBP, schema, the report header and review replies.

  — [docs/architecture.md](docs/architecture.md) ("Target locations"); [docs/plans/target-locations/00-plan.md](docs/plans/target-locations/00-plan.md)
- The Settings copy: "every check runs as a phone in each place. Add every country or city where the client wants customers; the first one is the home location. The client's own address isn't used." It also shows the weekly lookups and the monthly cost estimate for the keywords and locations — [src/features/rankings/components/locations-card.tsx](src/features/rankings/components/locations-card.tsx) (lines 92–130)
- Removing a location archives it: weekly checks there stop and the history stays. Keywords checked only there move to home — [locations-card.tsx](src/features/rankings/components/locations-card.tsx) (line ~283)
- The Overview, Dashboard and monthly report lead with home, then the other locations (one report block per location) — [docs/architecture.md](docs/architecture.md) ("Search locations"); [src/features/reports/gather/rankings.ts](src/features/reports/gather/rankings.ts)
- Other modules' targets: Backlinks uses `backlink_targets` (Backlinks setup → Places). AI Visibility uses `aiv_projects.countries` (1–3) plus places to name in questions. Nothing copies between modules — [CLAUDE.md](CLAUDE.md) ("Target locations")

### Inferences
- Each location multiplies weekly cost: lookups = keywords checked there × engines. Each one also needs its own research run to get local candidates, and research is capped per client per month, not per location.

### Gaps / conflict to verify
- Possible UI gap: in `locations-card.tsx` the Add location dialog renders only when a home location exists (`{home && (<AddLocationDialog …/>)}`, lines 134–141). The clean-up plan says "Add location works with no home: the first one becomes home" ([docs/plans/rankings-countries/08-clean-up.md](docs/plans/rankings-countries/08-clean-up.md), line 35). Since `0101` removed the automatic home from the address ([target-locations/00-plan.md](docs/plans/target-locations/00-plan.md)), a brand-new client may have no way to add a first location from that card. This should be checked in the running app before the playbook tells people to "click Add location".

## 6. Monthly plan and deliverables (`client_month_plans`, `work_items`, "this month's work")

### Takeaway
Each client has monthly targets for five deliverable kinds: backlinks, articles, Google posts, review requests and AI visibility fixes. Each month they are frozen into `client_month_plans`. Delivered work is counted **only** from `work_items` rows: one per piece of work, written by module triggers, task ticks or manual logging. The Overview shows target, done, expected by today and a status. **Keywords are not a deliverable.** `keywords_target` is a tracking cap, not a monthly quota.

### Cited Findings
- Deliverable kinds (`deliverable_kind`): `backlinks`, `articles`, `gbp_posts`, `review_requests`, `ai_fixes`. Work sources: `task`, `manual`, `backlink`, `article`, `gbp_post`, `review_request`, `ai_fix`. Packages: `seo`, `geo`, `seo_geo`, `custom` — [supabase/migrations/0018_overview_kinds.sql](supabase/migrations/0018_overview_kinds.sql)
- Default targets: backlinks 20, articles 8, `gbp_posts_target` 8, `review_requests_target` 30, `ai_fixes_target` 8 (each 0–500; articles 0–200) — [0001_base.sql](supabase/migrations/0001_base.sql); [supabase/migrations/0019_overview.sql](supabase/migrations/0019_overview.sql) (lines 16–22); [docs/plans/overview.md](docs/plans/overview.md) (line 104: "the mockup's numbers")
- Package is a label (SEO / GEO / SEO + GEO / Custom). No code was found that sets targets from the package — [src/features/overview/constants.ts](src/features/overview/constants.ts) (`PACKAGES`); [src/features/clients/schemas.ts](src/features/clients/schemas.ts)
- `client_month_plans (client_id, month, kind, target, prorated)`:
  - `private.ensure_month_plan` creates the rows from the client's targets the first time a month is read;
  - a client who starts after the 1st gets that month scaled to the days left (rounded up, `prorated`);
  - no plans are made for future months;
  - editing a target changes only the current month.

  — [0019_overview.sql](supabase/migrations/0019_overview.sql) (lines 83–133); [docs/architecture.md](docs/architecture.md) ("Monthly plan")
- `work_items`:
  - `kind`, `quantity` (−50 to 50, not 0; a negative needs a note), `delivered_on` (month derived from it), title, url, note, `source`, `source_id`, `task_id`;
  - a unique `(source, source_id, client_id)` means one piece of work counts once;
  - Overview and Dashboard counts are `sum(quantity)` per client, month and kind.

  — [0019_overview.sql](supabase/migrations/0019_overview.sql) (lines 141–166); [docs/architecture.md](docs/architecture.md)
- Feeders:
  - tasks with `counts_as` add `units` per client when ticked;
  - manual logging (this or last month);
  - triggers: a backlink submission reaching Live → `backlinks`; a published article → `articles`; a published Google Business Profile post → `gbp_posts`; the first send of a review request → `review_requests`; an AI Visibility action marked Done → `ai_fixes`.

  Backlink and content tasks now default to `counts_as` none, so nothing counts twice — [docs/architecture.md](docs/architecture.md) (sections "Client Overview", "Manual Search", "Content", "Reviews", "AI Visibility"); [CLAUDE.md](CLAUDE.md) ("Overview / monthly work")
- Progress:
  - `client_month_progress(client, month)` returns target, done, expected by today (target × days elapsed ÷ days in month) and a status: `done`, `on_track` or `behind` (shown "Needs a look"); past months show `delivered` or `short`;
  - Behind = below schedule by more than max(1, 15% of target), checked from day 5;
  - the `pace:<client>` alert feeds client health, and the daily `overview-daily` job runs at 07:10 UTC.

  — [docs/architecture.md](docs/architecture.md) ("Progress and status"); [docs/plans/overview.md](docs/plans/overview.md) (lines 70–77, 145–158); [overview/constants.ts](src/features/overview/constants.ts) (`PROGRESS_META`)
- Overview "This month's work": "November work", "21 days left", ‹ › to step back through months; one row per deliverable with a target above 0, with a progress bar, "14 / 20" and a status tag; clicking a row lists the items behind it. Paused clients show "Paused: no work planned this month" — [docs/plans/overview.md](docs/plans/overview.md) (lines 70–77)
- Overview details list the targets as "20 backlinks", "8 articles", …, "20 keywords tracked" — [src/features/overview/components/details-grid.tsx](src/features/overview/components/details-grid.tsx) (lines 47–65)
- Content plan board: `content_ideas` per client and month (kind, title, optional tracked keyword, planned date, assignee) — [0104_content_upgrade_tables.sql](supabase/migrations/0104_content_upgrade_tables.sql)

### Inferences
- A playbook can describe the month as: set the 5 targets once (Edit details), and modules count delivery automatically. Keyword work (research, swaps, scans) has no monthly counter, so it only shows in history and in the report.

### Gaps
- No "keyword work done" counter exists. Rankings actions are logged in `activity_log` (`keyword.added`, `keyword.replaced`, `rank.check_finished`, and so on) but never counted.

## 7. Other modules in one or two lines each, and how they relate to keywords

### Takeaway
Content links to tracked keywords (focus keyword, plan ideas). On-page SEO offers them as focus keywords. The monthly report shows rankings per location. Backlinks, AI Visibility and Reviews work from their own setup and do not read the tracked keyword list.

### Cited Findings
- **Content**: social posts and Google posts through Zernio; articles to WordPress (Zernio Blogs API or the LeadMaker Connector) or Git-based sites; optional client approval; AI drafts limited to 40 a day per client. Published articles and GBP posts count as `articles` and `gbp_posts`. Articles carry a focus keyword or a linked tracked keyword — [docs/architecture.md](docs/architecture.md) ("Content"); [CLAUDE.md](CLAUDE.md) ("Content upgrade"); section 4 above
- **On-page SEO** (LeadMaker Connector WordPress plugin): syncs pages, finds issues, allows inline and bulk SEO edits with Undo, Claude suggestions, Redirects and Schema. Tracked keywords are offered as focus keywords — [docs/architecture.md](docs/architecture.md) ("WordPress Connector"); [src/features/wp-connector/on-page.ts](src/features/wp-connector/on-page.ts)
- **Backlinks**: one shared setup (strategy brief plus target places) and three tabs.
  - **Standard search / Find places**: DataForSEO SERP footprints × places, up to 60 searches a run, then Claude shortlists up to 30 for Review.
  - **Shockwave AI Search**: a multi-step AI researcher, including competitor backlinks.
  - **Manual search**: the agency's catalog plus a work list (To do → Doing → Submitted → Live). Live counts as `backlinks`.

  Searches come from the brief and places, not from tracked keywords — [docs/architecture.md](docs/architecture.md) ("Backlinks", "Manual Search"); [CLAUDE.md](CLAUDE.md). Note: [docs/plans/backlinks/08-shockwave-ai-search.md](docs/plans/backlinks/08-shockwave-ai-search.md) still says "plan, not built yet", but `src/features/backlinks/ai-search/` exists and migration `0042_ai_search.sql` added its budget, so the code is ahead of that doc.
- **AI Visibility**: up to 50 active questions per client, asked on ChatGPT, Gemini, AI Overview, AI Mode, Claude and Perplexity, weekly by default (admins can choose twice a week or daily). Its target countries (1–3) and places are set on its own setup card. It measures visibility, share of voice, position, sentiment and cited sources. Actions marked Done count as `ai_fixes`, and "Send to Backlinks" passes a cited source to backlink Review. No code reads `keywords` here. Separately, Google rank checks flag whether an AI Overview cites the client (`in_ai_overview`) — [docs/architecture.md](docs/architecture.md) ("AI Visibility"); grep of `src/features/ai-visibility` for `from("keywords")` returned nothing; [tracker.ts](src/features/rankings/tracker.ts)
- **Reviews**: a mirror of GBP and Facebook reviews from Zernio, Claude reply drafts posted by a person, review requests by email or SMS (consent, 90-day dedupe, 300 a day), and a customer page that never gates reviews. Each request sent counts as `review_requests` — [docs/architecture.md](docs/architecture.md) ("Reviews"); [CLAUDE.md](CLAUDE.md)
- **Connections (Zernio)**: Google Business Profile, Facebook, Instagram, LinkedIn, YouTube, X, TikTok, Pinterest and Threads through Zernio OAuth, one Zernio profile per client. **Search Console** is connected through Zernio as `googlesearchconsole`, a data connection rather than a post target. It feeds Ranking now (3 months of queries) and the report's traffic section. Business Profile search keywords also feed Ranking now — [docs/architecture.md](docs/architecture.md) ("Connections", "Ranking scan"); [CLAUDE.md](CLAUDE.md) ("Ranking scan"); [docs/plans/ranking-scan/01-overview.md](docs/plans/ranking-scan/01-overview.md)
- **Monthly report**: a frozen snapshot per client and month, made by the `reports` cron for last month (active and onboarding clients) or by Make report. Sections: summary, rankings (per location), GBP, AI, traffic (Search Console), backlinks, content, social, reviews, work log and next month. Claude Opus writes the summary, a manager approves it, and it goes out as PDF and email branded LeadMaker. Rankings figures: keywords tracked, Google top 3 and top 10, average Google position (start of month vs end), and map pack top 3 — [docs/architecture.md](docs/architecture.md) ("Monthly report"); [src/features/reports/types.ts](src/features/reports/types.ts); [src/features/reports/figures.ts](src/features/reports/figures.ts) (lines 91–140)
- **Overview "Where they show up"**: per location, the latest check, the previous one and the baseline for Google top 10, Bing top 10, map pack top 3, and AI answers naming the business — [docs/architecture.md](docs/architecture.md) ("Where they show up")

### Inferences
- Keyword strategy reaches delivery through Content (articles tied to tracked keywords) and On-page SEO (focus keywords). Backlinks and AI Visibility need their own setup and do not inherit the keyword list.

### Gaps
- Whether GA4 is read anywhere was not confirmed. GA4 strings appear in the onboarding files, but no GA4 reporting code was traced.

## 8. Budgets and limits on keyword checks, research and other spend

### Takeaway
All DataForSEO spend draws on one shared monthly budget, `dfs_settings.monthly_budget_usd`, **default $75 for the whole agency**. When it is used up, new checks, research and scans are refused in the database, and a run that would go past it is stopped before posting. Per-client caps sit on top: Check now once a day, research 4 a month, Scan now 4 a month, backlink runs 4 a month, AI Visibility manual runs 4 a month. Claude, AI search and AI Visibility have their own budgets. A 20-keyword client costs roughly $1 a month for weekly checks on all three engines in one location.

### Cited Findings
- `dfs_settings` defaults: `monthly_budget_usd` $75, `research_runs_per_client_month` 4, `low_balance_usd` $10. Admins edit them on the Rankings Settings "DataForSEO budget" card, which reads: "Shared by every client. When this month's spend reaches the budget, new checks and research wait until next month or until the budget is raised." — [supabase/migrations/0025_rankings.sql](supabase/migrations/0025_rankings.sql) (lines 241–252); [src/features/rankings/components/settings-view.tsx](src/features/rankings/components/settings-view.tsx) (lines 264–298)
- Spend is the sum of `dfs_calls.cost_usd` this agency month (Phoenix time). Every DataForSEO call writes its real cost — [0026_rankings_functions.sql](supabase/migrations/0026_rankings_functions.sql) (`dfs_month_spend`); [docs/architecture.md](docs/architecture.md) ("Money")
- Before posting, the tracker estimates a run's cost (keywords × engine prices) and stops it if the remaining budget can't cover it: "This check needs about $X and only $Y of this month's DataForSEO budget is left" — [src/features/rankings/tracker.ts](src/features/rankings/tracker.ts) (lines 93–104, ~164–167)
- Price per keyword lookup (set a little above actual): Google $0.006, Google Maps $0.0006, Bing $0.0045. Research is estimated at $0.50 a run — [src/features/rankings/constants.ts](src/features/rankings/constants.ts)
- Plan cost model for 20 keywords: about $0.25 per client per week (Google $0.12 + Maps $0.012 + Bing $0.12), about $1.10 a month, and research about $0.50 a run. "At 300 clients with monthly research: about $480 a month" — [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md) ("Cost for 20 keywords")
- Other DataForSEO-related caps:
  - `rank_scans_per_client_month` 4;
  - backlinks: `backlinks_budget_usd` $15 on top of the shared budget, and `backlink_runs_per_client_month` 4;
  - AI search: `ai_search_monthly_budget_usd` $30, `ai_search_max_run_usd` $4, `ai_search_runs_per_client_month` 4;
  - AI Visibility: `aiv_monthly_budget_usd` $40, `aiv_max_run_usd` $5, `aiv_manual_runs_per_client_month` 4, `aiv_prompts_per_client` 50. AI Visibility runs are also refused when the shared DataForSEO budget is used up.

  — [supabase/migrations/0062_rank_scans.sql](supabase/migrations/0062_rank_scans.sql); [supabase/migrations/0032_backlinks.sql](supabase/migrations/0032_backlinks.sql) (lines 237–238); [supabase/migrations/0042_ai_search.sql](supabase/migrations/0042_ai_search.sql) (lines 17–23); [supabase/migrations/0053_ai_visibility.sql](supabase/migrations/0053_ai_visibility.sql) (lines 9–12); [supabase/migrations/0054_ai_visibility_functions.sql](supabase/migrations/0054_ai_visibility_functions.sql) (lines 97–100)
- Claude budget: `ai_monthly_budget_usd` default $20 — [supabase/migrations/0038_backlinks_brief.sql](supabase/migrations/0038_backlinks_brief.sql) (line 76)
- The `/costs` page (admins) breaks spend down by client and feature. Warnings fire for a client over $5 and twice its 3-month average, and for DataForSEO or Claude on pace to pass budget after day 3 — [docs/architecture.md](docs/architecture.md) ("Costs")
- Each location's settings card shows "Each week: N keywords, N locations, N lookups, about $X a month" before you commit — [locations-card.tsx](src/features/rankings/components/locations-card.tsx) (lines 125–130)

### Inferences
- Rough arithmetic from the code's prices, not measured: 20 keywords × (0.006 + 0.0006 + 0.0045) = $0.222 a week ≈ $0.96 a month per location with all three engines; Google and Bing only ≈ $0.91. At the **default** $75 shared budget, weekly checks alone would cover about 75 such clients, before research ($0.50 a run), scans, backlinks and AI Visibility, which all draw on the same pool. The playbook should say admins must raise `monthly_budget_usd` as clients are added. The live value may already differ.
- The main lever on cost is keywords × locations × engines. The keyword cap itself is cheap: 100 keywords is about $4.80 a month per location.

### Gaps
- The live budget values and the actual monthly spend were not read (no SQL).

## 9. Existing docs that already state a recommended workflow or numbers

### Takeaway
The docs fix several working numbers: 20 tracked keywords, weekly mobile checks, 4 research runs a client a month, 4 scans a month, Check now once a day, up to 10 locations, a swap only at +15 score, and a weak flag after 8 weeks out of the top 100. They also fix default monthly deliverables: 20 backlinks, 8 articles, 8 Google posts, 30 review requests, 8 AI fixes. The intended keyword workflow is: research → pick about 20 → weekly checks → weak flags and suggested swaps → the team approves replacements. No single end-to-end "how to run a client" guide was found.

### Cited Findings
- Product plan (frozen reference):
  - the Rankings mockup shows "20 keywords" with Google, Bing, change, start position and ranking page, plus map pack and a 7x7 geo-grid;
  - the Backlinks mockup has 20 listings a month and Content has 8 articles a month;
  - keyword rankings run "weekly, from the client's city, mobile";
  - the geo-grid is recommended "monthly or on demand for the top 5 keywords, not all 20 weekly".

  — [docs/product-plan.md](docs/product-plan.md) (section 1 table; section 2 rows 5–6)
- Rankings plan, decisions: check Google, Maps and Bing weekly on mobile; "The team approves keyword swaps (admins and account managers)". Its empty state was "Run keyword research to pick the first 20 (runs research, then preselects the top 20, which the team confirms)". The shipped empty state says "Run keyword research to find the {limit} best keywords … or add the ones you already know", and no automatic preselection was found — [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md); [rankings/page.tsx](src/app/(app)/clients/[clientSlug]/rankings/page.tsx) (lines 317–340)
- The rankings plan's live test script: "Add 20 keywords, then watch the partial run fill in within minutes … Run research and see candidates and swaps. Replace a keyword; check the history and the next check." — [docs/plans/rankings/00-overview.md](docs/plans/rankings/00-overview.md) ("Verification → Live")
- Overview plan: suggested setup "1. Set the targets in Edit details". Existing clients got Google posts 8, review requests 30, AI fixes 8 ("the mockup's numbers") — [docs/plans/overview.md](docs/plans/overview.md) (lines 104, 265)
- Ranking scan plan: monthly automatic scan plus Scan now (4 a client a month); Search Console window = the last 3 months — [docs/plans/ranking-scan/01-overview.md](docs/plans/ranking-scan/01-overview.md)
- Rankings in several countries plan: at most 10 locations; the keyword limit counts keywords, not keyword × location; Maps off by default in extra locations; research and scans run per location picked in the switcher — [docs/plans/rankings-countries/00-plan.md](docs/plans/rankings-countries/00-plan.md)
- Target locations plan: "Choose a target location" is the first step in each module (Rankings → Settings; Backlinks setup → Places; AI Visibility setup card) — [docs/plans/target-locations/00-plan.md](docs/plans/target-locations/00-plan.md) (line ~89); [docs/architecture.md](docs/architecture.md) ("Target locations")

### Inferences
- The setup order these docs imply for a new client:
  1. Add client with targets (keywords 20 by default).
  2. Onboarding link: connect GBP and Search Console through Zernio, plus the website.
  3. Rankings → Settings: add the home location (tick Maps for local clients), check the topic and negative terms.
  4. Ranking now scan (automatic on Search Console or GBP connect) and Find better keywords.
  5. Track up to the cap.
  6. Weekly checks run on their own.
  7. Each month: review weak keywords and swaps (up to 4 research runs), link articles to tracked keywords, and approve the monthly report.

  This order is an inference from the docs, not a documented procedure.

### Gaps
- No existing guide on how many keywords to track per service or location, or how often to swap, was found beyond the defaults and the weak and swap rules above.
