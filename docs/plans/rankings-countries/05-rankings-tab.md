# Phase 4 · Rankings tab per location

Built 2026-12-08, together with phase 3 (`04-settings.md`). With one location, nothing on the
page changes.

## The switcher

- `MarketSwitcher` (`components/keyword-locations.tsx`): chips under the section tabs, only on the
  **Keywords** tab and only with two or more locations. The home chip has no URL parameter; the
  others add `?market=<slug>`. An unknown slug falls back to home.
- Every link on the tab keeps the location: the filters (`top3`, `top10`, `weak`…), "Show all",
  and the weak-keywords link.
- The other tabs (Overview, Find better keywords, Already ranks for) still read the home location
  until phase 5. Their description says "Checked weekly on mobile from Sydney, Australia and 1 more".

## What follows the location

`getRankingsData(clientId, city, market, here)` in `queries.ts`:
- `rank_checks` filtered by `market_id`, so the tiles, the latest positions, the 100-day history
  and the chart are that location's;
- "start" from `keyword_first_ranks(client, market)`;
- volumes from the location's own codes: Ads volume for `location_code`, Labs for
  `country_location_code`;
- `keywords` are the ones checked there, `notHere` the rest. Weak flags (duplicates, low volume)
  look only at the keywords checked there;
- the engines shown are the location's;
- "Checked weekly on mobile from Toronto, Ontario";
- the CSV file name gets the slug: `tracked-keywords-ca-top10.csv`.

**Check now** still checks every location (a full run).

## Keywords and their locations

- **Not checked here** (`NotCheckedHere`): under the table, a dashed list of tracked keywords that
  aren't checked in the location shown, so nothing seems to vanish. Managers get **Check here**
  per keyword and **Check all of them here**. Both queue a check for the new pairs only.
- **Keyword sheet** (`KeywordLocations`): a "Checked in" section with one checkbox per location
  and a Save button. A keyword keeps at least one location.
- **Add keywords dialog:** "Check them in", one checkbox per location, all on. The new keywords
  get exactly those (`set_keyword_markets` mode `set`, after `add_keywords`).
- The keyword limit and the tab count still count keywords, not keyword × location.

## Differences from the plan

- The sheet shows where a keyword is checked, not its positions in every location side by side.
  Switching location shows each one's positions. Side by side can come later if the team asks.
- Bulk changes are in Settings → Choose keywords (phase 3), not on the table's selection.

## Checks

- Typecheck and lint pass.
- **Browser:** skipped (your call, 2026-12-08). Worth a look after the deploy: add Canada with
  all keywords; the switcher; a keyword unticked in Canada shows under "Not checked in Canada";
  Check here; the sheet's checkboxes; the add dialog; the CSV name; light and dark.
- A real weekly run in two locations needs the deployed app (no DataForSEO login locally). It's in
  the phase 7 checks.
