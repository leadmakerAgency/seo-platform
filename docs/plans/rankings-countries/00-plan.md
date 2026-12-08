# Rankings in more than one country: plan

Status: **being built.** Written 2026-12-08 from the code as it was then (migrations up to `0090`).
Phase 0 done (`01-research.md`), phase 1 done (`02-data-model.md`), phase 2 done
(`03-weekly-check.md`). Phases 3 and 4 done and pushed (`04-settings.md`, `05-rankings-tab.md`;
browser check skipped). Phase 5 done and pushed (`06-research.md`, migration `0094`). Phase 6
done and pushed (`07-overview-report.md`, migration `0095`). Phase 7 built (`08-clean-up.md`):
`0096` applied, `0097` (drops the old columns) applied after the deploy.

## What we're building

Today each client is checked from **one place** (`rank_settings.location_code`, e.g. "United
States" or "Phoenix, Arizona"). Every tracked keyword is checked there on Google, Bing and Google
Maps once a week.

After this change a client has a list of **search locations** ("markets"):

- **One home location:** today's location. It can't be removed, only changed.
- **Extra locations:** any country DataForSEO supports, either the **whole country or a city or
  region in it**. For example Canada, or Toronto.
- **Keywords pick their locations.** A new keyword is checked in every location by default. The
  team can untick some per keyword, so a US-only service stays US-only.
- **Pages show one location at a time.** A switcher at the top of Rankings (`?market=ca`) changes
  the table, the counts and the charts. The Overview and the monthly report show one block per
  location, home first.

### Your decisions

| Question | Answer |
|---|---|
| Which keywords are checked where | **Per keyword**, every location by default |
| What an extra location is | **A country, or a city or region in it** (same picker as today, after choosing the country) |
| How pages show it | **A location switcher.** The Overview and the report get one block per location |

### Other decisions in this plan (say if you want them different)

- **The keyword limit** (`clients.keywords_target`) keeps counting **keywords**, not keyword ×
  location. The settings card shows the weekly lookups and their cost, so a bigger bill is
  visible before it happens.
- **Google Maps in extra locations is off by default.** The map pack only matters where the
  business serves. It can be turned on per location.
- **Same country twice is allowed** (Phoenix and Tucson). The model treats it as just another
  location, so "more countries" and "more cities" come out of one feature.
- **At most 10 locations per client.**
- **"Find better keywords" and "Already ranks for"** run for the location picked in the
  switcher (phase 5). Until then they keep using the home location.
- **Unchanged:** AI visibility and Backlinks have their own location settings and stay as they
  are.

## How it works today (what this touches)

| Area | Today | File |
|---|---|---|
| Settings | One `location_code` / `location_name`, `country_location_code` (Labs), `bing_location_code`, `language_code`, `engines` on `rank_settings` | `0025`, `update_rank_settings` (`0026`), `setup.ts` |
| Location list | `dfs_locations`, downloaded per country on first use (free call) | `locations.ts` |
| Picker | Searches only the client's own country | `settings-view.tsx` `LocationCard`, `actions.ts` `searchLocations` |
| Weekly check | One `rank_run`, then one `rank_check` per engine, one SERP task per keyword | `tracker.ts` `startRun` |
| Uniqueness | One check per run and engine (`rank_checks_run_engine_idx`) | `0025` |
| Results | `keyword_ranks` keyed by (check, keyword) | `0019` |
| Run end | Summaries, top-10 moves, "dropped out" alert, activity: reads "the" Google check of the run | `dfs_finalize_runs` (`0026`) |
| Start position | First position per keyword and engine | `keyword_first_ranks` (`0029`) |
| Overview | "Where they show up" from the latest full check per engine | `private.rank_place` (`0030`) |
| Dashboard | Google top 10 from the latest full Google check | `dashboard/queries.ts` |
| Rankings page | Latest checks, 100 days of ranks, volumes by `location_code` / `country_location_code` | `rankings/queries.ts` |
| Volumes | `keyword_metrics` per (keyword, location, language, source) | `0025`, `scan.ts`, `research.ts` |
| Research / scan | Labs per country, Ads volume per city | `research.ts`, `scan.ts` |
| Monthly report | Rankings section from the home location | `reports/gather/rankings.ts` |
| Cron | Due runs need `location_code` | `api/cron/rankings`, `dfs_queue_due_runs` |

## Data model (migrations `0091`–`0097`)

### `0091_rank_markets.sql`

**`rank_markets`**: one row per search location.

| Column | What |
|---|---|
| `id` uuid, `client_id` | |
| `slug` text | Short and stable for the URL: `us`, `ca`, `us-tucson`. Unique per client |
| `is_home` boolean | Exactly one per client (partial unique index) |
| `country_iso` char(2) | |
| `location_code`, `location_name` | Google SERP / Ads location: the country itself or a city or region in it |
| `country_location_code` | The country's code, for Labs (volumes, research) |
| `bing_location_code` | Bing city, else the country, else null (no Bing there) |
| `language_code` | Default from the country (see research); can be changed |
| `engines` rank_engine[] | Home: today's engines. Extras: `{google,bing}` |
| `position` smallint | Order in the switcher (home first) |
| `archived_at`, `archived_by` | Removing a location archives it: history stays, checks stop |
| `created_by`, `created_at`, `updated_at` | |

- Check limits: at most 10 live locations per client (in the function).
- RLS: read like `rank_settings` (team members who can see the client). Writes only through
  functions.

**`keyword_markets`**: which locations a keyword is checked in.

- `(keyword_id, market_id)` primary key, plus `client_id` for RLS and indexes.
- FKs cascade with the keyword and the location.
- No row means not checked there.

**`rank_checks.market_id`**: new column, FK to `rank_markets`.

- The unique index becomes `(run_id, market_id, engine)`.
- `rank_checks_latest_idx` becomes `(client_id, market_id, engine, checked_at desc)`.

**Backfill**, in the same migration:

- One home location per `rank_settings` row, copied from its location columns. A row with no
  location gets none, as today.
- Every existing check gets `market_id` = the client's home location.
- Every tracked keyword gets the home location in `keyword_markets`.

**Compatibility for one release:** the location columns on `rank_settings` stay and are kept
equal to the home location by a trigger. Code we haven't moved yet (and a deploy that
overlaps the migration) keeps working. `0097` drops them once nothing reads them.

### `0092_rank_markets_functions.sql`

- **`add_rank_market(client, location_code, engines, language, check_all_keywords)`** (rankings
  managers):
  - checks the location is in `dfs_locations` and the 10-location limit;
  - makes the slug and fills `country_location_code` / `bing_location_code` from the cache;
  - with `check_all_keywords` (default on), adds every tracked keyword;
  - logs `rankings.market_added`.
- **`update_rank_market(id, patch)`**: change the place, engines, language or order. Changing the
  place keeps the history: older checks still point at the old place, and the page labels each
  check with the place it ran from (`rank_checks.location` already stores the name).
- **`archive_rank_market(id)`**: not the home location. Stops checks, keeps history.
- **`set_home_market(id)`**: swaps which location is home.
- **`set_keyword_markets(keyword_ids[], market_ids[], mode add|remove|set)`**: per keyword and in
  bulk. A keyword always keeps at least one location.
- **New keywords** (`add_keywords`, `track_phrase`, `track_candidate`) get every live location
  from a trigger on `keywords`; picking locations in the add dialog comes in phase 4.
- **`update_rank_settings`** is unchanged: the mirror trigger copies its location to the home row;
  the other fields stay client-wide (day, pause, terms, Maps business).

### `0093_rank_markets_runs.sql` (phase 2)

- **`dfs_queue_due_runs`**: due when the client has a home location (not `location_code`).
- **`queue_partial_run`** (Check now for some keywords): checks only their locations.
- **`dfs_finalize_runs`**:
  - summaries per check, as today;
  - top-10 moves and the "dropped out of the top 10" alert **per location**. Alert key
    `rankings:drop:<client>:<market>`; the title names the place when the client has more than
    one;
  - the failed-run alert stays per client;
  - the activity entry gets `markets: [{name, top10, moved_in, moved_out}]`.
- **`keyword_first_ranks`**: returns `market_id` too, so "start" is per location.
- **`private.rank_place`**: takes `p_market_id` (home when null), for the Overview.

### `0094_rank_markets_research.sql` (phase 5)

Research runs, scans and keyword ideas get `market_id`. See `06-research.md`.

### `0095_rank_markets_overview.sql` (phase 6)

`client_visibility` gains `markets`: per live location, home first, the Google, Bing and map pack
counts. See `07-overview-report.md`.

### `0096`, `0097` (phase 7)

`0096` adds `ensure_home_market` (setup makes the home location itself) and lets the first
location added become home. `0097` drops the old location columns from `rank_settings` and the
mirror trigger, after the code that stops using them is deployed. See `08-clean-up.md`.

After each migration: `get_advisors`, regenerate types, rolled-back SQL tests (below).

## Weekly check (`tracker.ts`)

`startRun`:

1. Load the client's live locations and each tracked keyword's locations.
2. For each location, for each engine it has, create one `rank_check`, with `market_id` and
   `location` = that place's name, and post one SERP task per keyword in that location.
   It uses the location's `location_code` (Bing: `bing_location_code`) and `language_code`.
   Maps still uses depth 20.
3. Partial runs check only the keywords' own locations.
4. A location whose Bing code is null skips Bing, as today.

**Unchanged:** tasks, postbacks, `serp_tasks`, `dfs_store_rank` and `keyword_ranks` (each check
belongs to one location).

**Budget:** before posting, `startRun` checks that the month's DataForSEO budget can cover
`keywords × engines` for every location. If not, it fails the run with a clear reason, the same
behaviour as hitting the budget today.

**Maps matching:** the business's Maps listing is matched by its saved id or the website, in any
location. Nothing changes.

## Settings tab: "Where we search from"

The card becomes a list.

**Each row shows:**

- the country name, then the place (Canada · Toronto, Ontario);
- a Home tag on the home row;
- the engines (Google · Bing · Maps toggles), the language, and how many keywords are checked there;
- a menu with Change place, Make home and Remove. Remove isn't offered on the home row and asks
  first ("The history stays; weekly checks stop").

**Adding a location** (the Add location button):

1. Pick the country with the existing `CountryPicker`.
2. If that country's places aren't downloaded yet, `syncCountryLocations` runs in the background
   and the picker shows "Getting the places for Canada…". The page refreshes itself until they're in.
3. Pick the whole country (first option) or type a city or region (today's search, scoped to
   that country).
4. Engines (Google and Bing on, Maps off), the language (defaults from the country), and "Check
   all N keywords here" (on).
5. A cost line: "Adds about 2 × 45 = 90 lookups a week, about $X a month". The cost is the
   client's real average per lookup from `serp_tasks`, else the list price.

**Under the list:** the weekly total. "Each week: 45 keywords, 3 locations, 210 lookups, about
$Y a month."

A country DataForSEO doesn't cover shows "DataForSEO can't check rankings in this country". The
picker only lists countries that have locations.

## Rankings tab

### Location switcher

- Shown only with two or more locations: segmented chips (Home · Canada · UK) next to the
  section tabs, kept in the URL as `?market=ca`. With one location nothing changes on screen.
- Everything below follows the picked location:
  - the summary tiles;
  - "checked weekly on mobile from …";
  - the keyword table and its filters (`top3`, `top10`…);
  - the position chart;
  - the volumes (that location's Ads volume, then its country's Labs volume);
  - the start position;
  - the CSV;
  - "Check now".
- A keyword that isn't checked in the picked location is listed greyed out with "Not checked in
  Canada" and a quick "Check it here" (admins and managers), so nothing seems to vanish.

### Keywords and their locations

- **Add keywords dialog:** a "Check in" row of location chips, all on by default.
- **Keyword detail sheet:** a Locations section. The position per location side by side
  (Google, Bing, Maps), each with its start and change, plus the toggles to add or remove a
  location.
- **Bulk:** select keywords, then "Locations…", then add to / remove from a location.
- **Track from research or scan** (`track_candidate`): goes to the location the research ran
  for, plus the home location.

### Queries (`rankings/queries.ts`)

- `getRankingsData(clientId, city, marketSlug)` resolves the location (home by default), then:
  - filters `rank_checks` by `market_id`;
  - reads the keywords' locations;
  - takes volumes for that location's codes.
- The 100-day rank read is per location, so the row count stays as today.

## Volumes, research and "already ranks for"

- **Volumes:** `keyword_metrics` is already keyed by location and language. Ads volume for an
  extra location is fetched for its keywords when the location is added and then monthly, like
  the home volumes are today (`scan.ts` metrics step, refactored to take a location).
- **Research** (`research.ts`) and **scan** (`scan.ts`): `processResearchRuns` / the scan read
  `params.market_id` instead of `rank_settings`: Labs on its country, Ads on its city, language
  from the location.
  - The research and scan buttons start them for the location in the switcher.
  - The scan's Search Console source filters by country (GSC supports a `country` dimension).
  - The Business Profile source stays home only.
- **Research quota** (`research_quota`): stays per client per month.

## Overview, Dashboard, monthly report

- **Overview "Where they show up":** one row per location, home first, each with Google top 10,
  Maps top 3 and the change since the start. `rank_place` takes the location. With one location
  it looks exactly as today.
- **Dashboard:** the Google top 10 stays the home location's. A small "+2 locations" note links
  to Rankings.
- **Monthly report:** `gatherReport`'s rankings section gets `markets: [...]`, one block per
  location: tiles, band bar, keyword table. Home stays in today's fields, so the shape is
  additive and `REPORT_DATA_VERSION` doesn't change; already made drafts keep working.
  - The web page and the PDF render one sub-block per extra location, titled with its name
    ("Website rankings · Canada").
  - Claude's text gets the extra locations' numbers too.

## Activity, notifications, alerts

- **Activity:**
  - `rankings.market_added`: "started checking N keywords in Canada";
  - `rankings.market_removed`: "stopped checking Toronto";
  - `rankings.home_changed`;
  - `rank.check_finished` lists the top 10 per location.
- **Alerts:** "dropped out of the top 10" per location. The failed-run alert stays per client.
- **Notifications:** none new.

## Permissions

The same as today's Rankings settings (`private.require_rankings_manager`: admins and the
client's managers). Writers and viewers see the switcher and the locations, read only. RLS on
the new tables mirrors `rank_settings` and `keywords`.

## Cost and limits

- One lookup = one keyword in one location on one engine. Each extra location adds
  `keywords × its engines` lookups a week.
- The weekly budget check and the monthly DataForSEO budget (`dfs_settings`) apply as today.
  The settings card shows the estimate before adding.
- Location lists are downloaded once a month per country (free).

## Phases

Each phase gets its own doc in this folder when it's built and is pushed only when you say "Push it".

| # | Phase | Ends with |
|---|---|---|
| 0 | **Research:** DataForSEO country coverage for Google, Bing, Maps and Labs; the languages endpoint and a default language per country; cost per task; GSC `country` filter | `01-research.md` |
| 1 | **Data model:** `0091`–`0092`, backfill, mirror trigger, types, rolled-back tests (`02-data-model.md`) | Every client has a home location; nothing changes on screen |
| 2 | **Weekly check:** `0093`, `startRun` per location, partial runs, finalize, alerts and activity per location | A test client checked in 2 locations, results stored per location |
| 3 | **Settings:** the locations list, add, change, make home, remove; the cost line | Locations managed from the page |
| 4 | **Rankings tab:** the switcher, per-location queries, keyword locations (add dialog, detail sheet, bulk), CSV | Usable in the browser, light and dark |
| 5 | **Volumes, research, scan** per location | Research run for an extra location |
| 6 | **Overview, Dashboard, monthly report** blocks | Report with two locations checked in the PDF |
| 7 | **Clean-up:** `0096`, then `0097` drops the old columns; docs (`architecture.md`, `CLAUDE.md`); final checks | Build on a clean copy |

## Checks

- **Rolled-back SQL:**
  - the backfill (every client has one home location; checks and keywords linked);
  - one home per client; the 10-location limit;
  - a writer can't add a location and a viewer can't change one;
  - removing home is refused;
  - a keyword keeps at least one location;
  - a partial run posts only the keywords' locations;
  - finalize gives each location its own moves and alert.
- **Tracker:** a real run for a test client in 2 locations (small: 3 keywords). The task count
  is keywords × engines × locations, and each result lands on its location's check.
- **Browser** (you sign in): add Canada, then Toronto; untick a keyword; the switcher, the
  greyed "not checked here" rows, the CSV, the detail sheet. Light and dark.
- **Report:** a draft with two locations, read back in the PDF.
- **Before the push:** open-runs check, lint, typecheck, build on a clean copy.

## Risks

- **Old readers during the deploy.** The mirror columns keep the old code correct until it's all
  moved; `0097` only comes after.
- **`dfs_finalize_runs` picks "the" Google check.** With several locations it must loop per
  location. Phase 2 rewrites it with tests, or a run would compare Canada with the US.
- **Cost surprises.** The estimate on Add, the weekly total and the existing budget stop.
- **Countries with thin Bing or Labs data.** Bing is skipped where there's no code; the volume
  shows "—" when Labs has none, as today for small places.
