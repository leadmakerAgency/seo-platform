# Phase 1 · Data model

Done 2026-12-08. Migrations `0091_rank_markets.sql` and `0092_rank_markets_functions.sql`,
applied to the live database. Nothing changes on screen yet.

## Tables

| Table | What it holds |
|---|---|
| `rank_markets` | A client's search locations: one **home**, up to 9 more. Each one is a country or a city in it, with its own engines and language. Archived rows keep their history. |
| `keyword_markets` | Which locations each keyword is checked in. No row means it isn't checked there. |
| `rank_checks.market_id` | Every check belongs to one location (NOT NULL). One check per run, location and engine. |

- **Slugs** for the Rankings switcher (`?market=`): the country code first (`ca`), then
  `ca-toronto`, then `ca-toronto-2`. They're unique per client and never reused.
- **Codes:**
  - `country_location_code` is the country, used by Labs for national volume and research.
  - `bing_location_code` is the same place when Bing has it, otherwise Bing's country.
  - Both come from the `dfs_locations` cache.
- **Access:**
  - The team reads both tables like the rest of Rankings (`can_see_client`).
  - Changes go only through the functions below; anon gets nothing.

## Bridge until `0094`

`rank_settings` keeps its location columns, and they stay the source for the home location:

- **Rankings settings:** a trigger copies `rank_settings`' location, language and engines to the
  home row, creating it the first time. A new home picks up every keyword that has no location.
  So **Change location** in today's settings still works.
- **New keywords:** a trigger on `keywords` gives them every live location.
- **Checks:** a check inserted without `market_id` gets the home location; if there's no home, it
  fails with "Pick where this client is checked from first". `tracker.ts` now passes the home
  location explicitly. Phase 2 makes it loop over every location.

## Functions (admins and account managers)

| Function | Does |
|---|---|
| `add_rank_market(client, location_code, engines, language, check_all = true)` | Needs a home location; at most 10 live; no duplicate place. With `check_all`, every tracked keyword is checked there. Logs `rankings.market_added`. |
| `update_rank_market(id, {location_code, engines, language_code, position})` | For the home location it writes `rank_settings`, and the trigger syncs it. Logs `rankings.market_changed` (only when something changed). |
| `archive_rank_market(id)` | Refuses the home location. Keywords checked only there move to home, so none is left with nowhere. Logs `rankings.market_removed`. |
| `set_home_market(id)` | Swaps home and copies the new home's location into `rank_settings`. Logs `rankings.home_changed`. |
| `set_keyword_markets(client, keyword_ids, market_ids, add\|remove\|set)` | 1–500 keywords. A keyword always keeps at least one location. Logs `rankings.keyword_markets_changed`. |

The activity wording is in `src/features/team/activity.ts`. A place reads "Toronto, Canada".

## Backfill

- Each of the 4 configured clients got its current location as home (`mk`, `us`, `au`, `us`).
- All 22 keywords and all 75 past checks were linked to it.
- `rank_checks.market_id` was then made NOT NULL.

## Tests (rolled back, on `market-beacon-report`, signed in as an admin)

| # | Check | Result |
|---|---|---|
| 1 | Add Canada for every keyword | slug `ca`, Labs and Bing 2124, 20 keywords |
| 2 | Add Toronto (1002451) for no keywords | slug `ca-toronto`, Labs 2124, Bing 1002451, 0 keywords |
| 3 | Add Canada again | "This client is already checked from Canada." |
| 4 | Leave a keyword with no location | "A keyword needs at least one location."; set and add work |
| 5 | Remove home / remove Toronto | Home refused; a keyword only in Toronto moves to home |
| 6 | Make Canada home and back | One home; `rank_settings` follows both times |
| 7 | Change Canada (engines, `fr`) and move home to Melbourne | Saved; `rank_settings` shows Melbourne |
| 8 | New keyword; check without a location | Gets every live location; the check gets home |
| 9 | Add a 10th and an 11th location | 9 added (10 live), then "A client can be checked from up to 10 places." |
| 10 | Not on the team | "Only admins and account managers can change rankings." for both functions |
| 11 | Grants | anon can't run them; authenticated can run them but can't insert into the tables directly; anon can't read |

## Advisors

- **Security:** the 5 functions show the usual "authenticated can run a security definer
  function" warning, like the other 128 RPCs. They check the role inside. Nothing else is new.
- **Performance:** only "unused index" notes on the new tables, and no unindexed foreign keys.
