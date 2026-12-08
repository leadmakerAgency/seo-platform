# Phase 6 · Overview, Dashboard and the monthly report per location

Built 2026-12-08:
- `supabase/migrations/0095_rank_markets_overview.sql` is applied to the live database.
- With one location nothing changes on screen or in the report.
- The clean-up migration is now `0096` (phase 7).

## Data (`0095`)

| Change | What |
|---|---|
| `client_visibility(client)` | Keeps every field it had. These are still the home location's numbers. Adds `markets`: when the client has more than one live location, one entry per location, home first (id, slug, name, and Google top 10, Bing top 10 and map pack top 3, each from `private.rank_place` for that location). With one location it's an empty array, so nothing extra is computed |

The return type is still `jsonb`, so the generated types don't change.

## Overview ("Where they show up")

- The three panels stay as they are and show the **home** location.
- With more than one location, a **By search location** table follows them:
  - one row per location, home first and marked "Home";
  - Google top 10 and map pack top 3, each with the change since the start (like for like, as in the panels);
  - when it was last checked.
- Each location name links to Rankings → Keywords for that location (`?tab=keywords&market=…`).

## Dashboard

- **Google top 10** counts only the home location's latest full check. Before, it took whichever
  location was checked last.
- A client with other live locations shows "+2 locations" next to the number. Its tooltip says the
  number is for the home location. The link opens Rankings.

## Monthly report

**Data (`gather/`):**
- `reportMarkets` lists the client's locations for the month: the live ones, plus any removed
  during it. Home comes first.
- `gatherRankings(db, client, month, market)` reads only that location's checks:
  - "tracked" counts the keywords checked there;
  - volumes use the location's Ads place and Labs country.
  - Without a location (a client that has none yet), it reads everything as before.
- `rankings` holds the home location in the same fields as before. Two optional fields are new:
  - `place`: the home location's name. It's set only when there are other locations.
  - `markets[]`: one block per other location (`place`, state, tracked, engines, keywords). A
    location removed during the month shows only if it has checks.
- The change is additive, so `REPORT_DATA_VERSION` stays 1. Older snapshots have no `markets` and
  render as before.
- The Business Profile map pack and the content section's positions still come from home.

**Web page and PDF:**
- With other locations, the section shows one block per location: "Website rankings · Sydney,
  Australia", then "Website rankings · Canada", and so on.
- Each block has its own tiles, band bars and keyword table.
- A location without a full check that month says so.
- The section shows when home or any other location has data (`sectionState`).

**Summary tiles:** "Keywords in Google's top 10" stays the home location's.

**Claude's text:** the facts name the home location. They then add each other location's top 3,
top 10, not ranked and average position, at the start and at the end of the month.

## Tests

| # | Check | Result |
|---|---|---|
| 1 | `client_visibility` with one location (rolled back, `market-beacon-report`) | `markets` is empty |
| 2 | Canada added with a Google check (3 of 5 keywords in the top 10) | 2 entries: home first, then Canada at 3/5; map is null (not checked); home's entry equals the top-level fields |
| 3 | Report rankings for real clients (Nov and Dec), home-filtered vs the old unfiltered read | The same for every client checked |

Typecheck, lint, `scripts/rankings-csv-check.ts` (6 groups) and `scripts/ranking-scan-check.ts`
(10 groups) pass. Advisors: nothing new (`client_visibility` is security invoker).

**Not checked:**
- a report with two locations made from real checks: no client has a second location yet. This
  is part of the phase 7 checks, after a real run;
- the PDF read back with two location blocks;
- the browser (Overview table, Dashboard note, report page).
