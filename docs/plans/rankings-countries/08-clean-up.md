# Phase 7 · Clean-up, docs and final checks

Built 2026-12-08. The search locations now live only in `rank_markets`.

## Why it's two migrations

The live code (before this push) still writes `rank_settings.location_code` for a brand-new
client. A trigger turns that write into the home location. Dropping the columns and the trigger
before the new code is deployed would break setup for new clients. So:

| Step | What | When |
|---|---|---|
| `0096_rank_markets_home_setup.sql` | Additive: `ensure_home_market`, and `add_rank_market` makes the first location home | **Applied** 2026-12-08 |
| Push | The code stops reading and writing the old columns | With "Push it" |
| `0097_rank_settings_drop_location.sql` | Drops the 6 columns and the trigger; rewrites `update_rank_settings`, `update_rank_market`, `set_home_market` | **After the deploy is live** (DigitalOcean shows the new build); then regenerate types and push them |

## `0096` (applied)

| Change | What |
|---|---|
| `ensure_home_market(client, location)` | Service role only. Returns the home location, or makes it from the location. It fills the country, Bing code and name from the cache, uses English and Google, Maps and Bing, links every keyword not checked anywhere yet, and sets the next weekly check |
| `add_rank_market` | With no home location, the first one added becomes home (position 0, keywords linked, next check set). Before, it refused with "Pick the home location first", and nothing on the page could pick one. No client was in that state (all 4 have a home), but a new client whose city doesn't match would have been |

## Code

| File | Change |
|---|---|
| `features/rankings/setup.ts` | `ensureRankSettings` checks for a home location. If there's none, `makeHome` matches the client's city in the cached locations and calls `ensure_home_market`. `hasHome` is on the context. The Bing code and country come from the cache in SQL |
| `features/rankings/scan.ts` | A scan for a client with no location yet uses the client's country (cached code), English and no city |
| `features/rankings/queries.ts` | Volumes come from the location only |
| `features/reports/gather/rankings.ts` | No `rank_settings` read; no location means no volumes |
| `features/rankings/actions.ts` | `updateRankSettings` no longer takes a location or engines. Nothing sent them since phase 3 |
| `rankings/page.tsx` | "We couldn't match the city" shows when there's no home location. With no location, the engines are all three |
| `api/cron/rankings` | The daily retry looks for clients with settings but no home location |
| `components/locations-card.tsx` | Add location works with no home: "the first one becomes home" |

## `0097` (written, not applied)

- Drops `rank_settings.location_code`, `location_name`, `country_location_code`,
  `bing_location_code`, `language_code` and `engines`, the `rank_settings_sync_home` trigger and
  its function.
- `update_rank_settings`: check day, pause, terms and the Maps business only. The next check is
  set when the client has a home location.
- `update_rank_market`: the home location is updated in `rank_markets` itself (before: through
  `rank_settings` and the trigger).
- `set_home_market`: no copy to `rank_settings`.

**Dry run:** the whole migration and the tests ran in one DO block on the live database, then
rolled back. Afterwards the columns, the trigger and the data were all unchanged.

## Tests (rolled back, `market-beacon-report`, as an admin)

| # | Check | Result |
|---|---|---|
| 1 | `ensure_home_market` when there is a home | Returns it, adds nothing |
| 2 | No home: add Canada | Canada becomes home at position 0 |
| 3 | Then add the US | Not home |
| 4 | `ensure_home_market` as a signed-in user | Refused (service role only) |
| 5 | No home, no keyword locations: `ensure_home_market(Germany)` | Germany is home, all 20 keywords linked |
| 6 | `0097` dry run: old columns and trigger | Gone |
| 7 | `0097`: save settings (check day, topic terms) | Saved, next check set |
| 8 | `0097`: edit the home location's engines | Written to `rank_markets` |
| 9 | `0097`: add Canada and make it home | Canada is home, the old home isn't |
| 10 | `ensureRankSettings` (new code) for the 4 real clients | All have a home; nothing written |

Typecheck, lint, `scripts/rankings-csv-check.ts` (6 groups) and `scripts/ranking-scan-check.ts`
(10 groups) pass.

## The real DataForSEO run (needs your OK, it spends)

`.env.local` has no DataForSEO key, so this runs on the live app:

1. On `market-beacon-report` (20 keywords), go to Rankings → Settings → Add location: Canada,
   Google only, check all keywords.
2. That queues a partial run for Canada only: 20 Google lookups, about **$0.12**. The cron picks
   it up within 10 minutes.
3. Check:
   - the Canada check has 20 results;
   - the home check is untouched;
   - Keywords with `?market=ca` shows Canada's positions;
   - the volumes for Canada arrive;
   - the Overview's "By search location" table shows Canada;
   - the Dashboard shows "+1 location".
4. Optional: Find better keywords for Canada (one research run, counts against the month's
   research quota) and Ranking now → Scan for Canada.
5. Make a December report for the client. Check the Canada block on the web page and in the PDF.
6. Then remove Canada (or keep it). Kept, it costs about $0.52 a month for Google only.

## Still not checked

- The browser (skipped at your request through phases 3–7).
- The real run above.
