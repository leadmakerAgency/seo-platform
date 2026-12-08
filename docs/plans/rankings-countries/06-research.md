# Phase 5 · Volumes, research and the scan per location

Built 2026-12-08:
- `supabase/migrations/0094_rank_markets_research.sql` is applied to the live database.
- With one location nothing changes on screen.
- The clean-up migration planned as `0094` moved to `0095`, then to `0096` (phase 7).

## Data (`0094`)

| Change | What |
|---|---|
| `keyword_research_runs.market_id`, `rank_scans.market_id` | The location a run is for. Existing rows are the home location's. Null means home: the worker resolves it and saves it on the row (a brand-new client gets its home location on its first run) |
| `keyword_candidates.market_id` | Ideas are per location, since their volumes and positions are. The key is now `(client_id, market_id, keyword_norm)`. A trigger gives rows written without a location the home one |
| `private.rank_market_or_home(client, market)` | The given live location, else home. Another client's or a removed location raises P0002 |
| `request_keyword_research(client, trigger, market?)`, `request_rank_scan(client, market?)` | Take the location. Quotas stay per client per month. Still one research run and one scan at a time per client |
| `dfs_queue_monthly_scans` | The monthly scan is the home location's |
| `rank_scan_previous` | Compares with the same location's previous scan |
| `finish_rank_scan` | `last_scan_id` (the Keywords tab's Keep facts) moves only for home scans. Keeps 6 scans per location. The activity gets `place` for other locations |
| `rank_scan_page` | "Our city check" is the scan's own location's latest Google position |
| `track_keywords_here(client, phrases, source, topic, market?)` | Wraps `add_keywords`. From home: as before, new keywords get every location. From another location: new keywords are checked there and at home, and keywords already tracked get that location added |
| `track_candidate(client, norm, market?)`, `set_candidate_status(…, market?)` | Work on that location's idea. Tracking goes through `track_keywords_here` |

Old calls without a location still work (home).

## Volumes (`volumes.ts`)

`refreshVolumes` runs at the start of every rank run, after the tasks are posted:
- for each location in the run, the keywords checked there with no Google Ads volume for its
  place and language, or one older than 35 days;
- one Ads call per location (at most 1,000 keywords), stored in `keyword_metrics`, zero when
  Google has nothing;
- skipped when the month's budget is used up. A failure is logged and never fails the run.

A new location's first run (Add location with "check all") brings its volumes within minutes.
After that the weekly run refreshes them about once a month. Home gets this too: before, its
volumes came only from research and scans.

Labs national volume and difficulty still come from research and the scan.

## Research (`research.ts`)

Runs for `run.market_id` (`run-market.ts` `loadRunMarket`):
- Labs (ranked keywords, ideas, suggestions, related, competitors) in the location's country and
  language;
- seeds use the location's city ("plumber toronto"); none for a whole country;
- Ads volume for the location's place;
- tracked keywords = the ones checked in that location;
- reuses a scan of the **same location** from the last 14 days;
- ideas saved with `market_id`; the activity names the place for other locations.

## Scan (`scan.ts`)

- **DataForSEO:** the location's country and language.
- **Search Console:** home follows "this country only"; another location always filters to its
  own country (alpha-3 from `src/lib/iso3.ts`).
- **Business Profile:** home only. Another location shows it as skipped ("read for the home
  location only").
- **Volumes and judging:** Ads for the location's place, Labs for its country, the location's
  city and country for the local/brand rules.
- A follow-up scan (a source connected while it ran) keeps the location.
- No location yet: as before, from `rank_settings`.

## Screens

- **The switcher** now shows on Keywords, Ranking now and Find better keywords. It's kept in the
  section tabs' links (not Settings).
- **Find better keywords:** "Keyword research for Toronto". Run, Track, Dismiss, Restore and CSV
  act on that location. Swaps compare the location's weak keywords with its own ideas.
- **Ranking now:** "What this client already ranks for in Toronto". Scan now, Track and CSV act
  on that location; the filter links keep it. While another location's scan runs, the button
  says "A scan for Sydney is running now".
- **Keywords tab:** Keep protection comes from the location's own latest scan.
- **CSV:** the national column is named for the location's country.

## Tests (rolled back, `market-beacon-report`, as an admin, Canada added in the test)

| # | Check | Result |
|---|---|---|
| 1 | Research for Canada, a second one, then without a location | Saved for Canada; the second is refused; no location = home |
| 2 | A scan for another client's location | Refused (P0002) |
| 3 | The same idea at home and in Canada; dismiss in Canada | Two rows; only Canada's is dismissed |
| 4 | Track a Canada idea (new keyword) | Checked at home and in Canada only |
| 4b | Track from Canada a keyword already tracked at home | Canada added, home kept |
| 4c | Track from home | Every location, as before |
| 5 | Scans: previous, finish, activity, request | A Canada scan has no previous home scan; finishing it leaves `last_scan_id`; the activity says "Canada"; a home scan's previous is the home one; a scan asked for Canada is saved for Canada |

Typecheck, lint, `scripts/rankings-csv-check.ts` (6 groups) and `scripts/ranking-scan-check.ts`
(10 groups) pass. Advisors: nothing new beyond the usual "signed-in users can run this" notes on
team functions that check the role themselves.

**Not checked:**
- a real research run and scan for an extra location (no DataForSEO login locally); in the phase 7
  checks;
- the browser.

## Between the migration and the deploy

`0094` is live; the code that uses it isn't deployed yet. Until it is, a research run started on
the live app fails when it updates existing ideas: the old code saves them with the old key.
Scans, checks, tracking and dismissing keep working. Deploying this phase fixes it.
