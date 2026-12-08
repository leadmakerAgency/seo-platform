# Phase 0 · Research

Done 2026-12-08. Sources: the DataForSEO docs, the Labs coverage list
(`locations_and_languages_dataforseo_labs_2026_11_02.csv`), and our own database
(`dfs_locations`, `serp_tasks`, `dfs_settings`). There's no DataForSEO login on the dev
machine, so no API calls were made.

## Locations

| List | Endpoint | Cost | Per country | Levels |
|---|---|---|---|---|
| Google SERP | `GET v3/serp/google/locations/{iso}` | free | yes | country, state, city, county, … (what we already cache) |
| Bing SERP | `GET v3/serp/bing/locations/{iso}` | free | yes | mostly country and state |
| Google Ads volume | `GET v3/keywords_data/google_ads/locations/{iso}` | free | yes | any Google location type (cities too) |
| Labs (national volume, research, "already ranks for") | `v3/dataforseo_labs/locations_and_languages` | free | no | **country only** (plus Taiwan and Hong Kong as regions) |

- **We already cache** Google and Bing locations per country in `dfs_locations`, today for AU,
  CA, DE, MK and US. An added country is downloaded once with `syncCountryLocations` (free, a
  few seconds); nothing new is needed there.
- **Labs covers 92 countries.** Every country we're likely to use is in it: US, CA, GB, AU, NZ,
  IE, ZA, PH, IN, DE, FR, ES, MX, MK. A country outside the list still gets weekly rank checks;
  its national volume shows "—" and research says it isn't available there. That's how a
  missing `country_location_code` behaves today.

## Languages

- **SERP tasks take `language_code` per task**, as `tracker.ts` already sends it. The Google
  languages list (`GET v3/serp/google/languages`) is free and global, not per country.
- **Labs only has some languages per country**, for example CA: en, fr. MK: mk only. US: en,
  es. CH: de, fr, it.
- **Default language for a new location:**
  1. the home location's language, if Labs has it for that country (en for CA, GB, AU…);
  2. otherwise the country's first Labs language (de for DE, es for MX);
  3. otherwise `en`.
- **The language picker** offers that country's Labs languages first, then the full Google list.
  A language Labs doesn't have still works for rank checks; only national volume and research
  are missing (the picker says so).
- **Phase 3** adds `src/features/rankings/labs-languages.ts`: country to languages, taken from
  the CSV, with a note to refresh it when DataForSEO updates the list.

## Cost (from our own `serp_tasks`, 82 tasks per engine)

| Engine | Average per keyword | Notes |
|---|---|---|
| Google (100 results) | $0.0050 | min 0.0006, max 0.006 |
| Bing | $0.0042 | |
| Google Maps (20 results) | $0.0005 | |

- **Per extra location**, Google and Bing come to about **$0.04 per keyword a month**, or
  $0.042 with Maps on. 20 keywords in one more country is about $0.80 a month; 50 keywords in
  3 more countries is about $6.
- The DataForSEO monthly budget is $55 (`dfs_settings.monthly_budget_usd`), shared by every
  feature. The add-location cost line uses these averages, recalculated from `serp_tasks`, and
  the list price when there's no history.

## Search Console by country

- `gscSearchAnalytics` (`src/lib/zernio/analytics.ts`) already passes `dimensionFilterGroups`.
  Google filters on dimension `country` with **ISO 3166-1 alpha-3, lower case** (`usa`, `can`,
  `gbr`).
- `src/lib/countries.ts` has only alpha-2, so phase 5 adds the alpha-3 codes for the scan's
  per-country filter.

## Today's data the migration must carry

- 4 clients have rank settings, each with one location: Skopje, Phoenix, Sydney, and United
  States (country level).
- Every client is on mobile, with all three engines; languages are `en`.
- Every check and keyword belongs to these clients' single location, so the backfill gives each
  one its home location.

## What this changes in the plan

- **Phase 1:** no change. `rank_markets.language_code` is free text checked by the existing
  pattern; the defaults are worked out in the app.
- **Phase 3:** add the language defaults file and the cost line from real averages.
- **Phase 5:** the alpha-3 map, and "not available in this country" for Labs-only features.
