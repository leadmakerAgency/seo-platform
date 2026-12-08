# Phase 3 · Settings: "Where we search from"

Built 2026-12-08, together with phase 4 (`05-rankings-tab.md`). The two ship in one push, so nobody can
add a second location before the Rankings tab can tell locations apart. No new migration: the
functions from `0092` and `0093` do the work.

## Files

| File | What |
|---|---|
| `src/features/rankings/markets.ts` | `getMarkets(clientId)`: the live locations (home first) and `keywordMarkets` (keyword id → location ids, tracked keywords only), read through RLS |
| `src/features/rankings/market-actions.ts` | Server actions: `prepareCountry`, `addLocation`, `updateLocation`, `removeLocation`, `makeHome`, `setKeywordLocations` |
| `src/features/rankings/components/locations-card.tsx` | The card, its rows and the dialogs |
| `src/features/rankings/labs-languages.ts` | The languages DataForSEO Labs has per country (94 countries, 46 languages), from its locations-and-languages list. `defaultLanguage(iso, homeLanguage)` picks the default |
| `src/features/rankings/place-names.ts` | `placeLabel("Toronto,Ontario,Canada")` → "Toronto, Ontario, Canada"; `placeShort` → "Toronto". Kept apart from `markets.ts` so client components can use it |
| `src/features/rankings/components/settings-view.tsx` | The old one-location `LocationCard` is gone. `ScheduleCard` is now "When we check" (day, pause, Maps business); engines moved to each location |

## The card

**Each row:**
- the place: the country's name, or the full city name ("Toronto, Ontario, Canada");
- a **Home** tag on the home row;
- "The whole country" or the country · mobile · "12 of 20 keywords" · "24 lookups a week";
- engine checkboxes (Google, Maps, Bing), saved as soon as they're ticked. Bing is disabled where
  DataForSEO has no Bing location. At least one engine stays on;
- a language select. Languages with Labs data in that country come first ("With search volumes
  here"); the rest are "Rankings only";
- a menu:
  - **Change place:** another place in the same country. History stays with the old place; the
    next weekly check uses the new one;
  - **Choose keywords** (two or more locations): a searchable list with checkboxes, to add or remove
    keywords here in bulk. New pairs are checked within minutes;
  - **Make home** and **Remove** (not on the home row). Remove asks first: the history stays and
    weekly checks stop.

**Under the list:** "Each week: 20 keywords, 2 locations, 64 lookups, about $1.20 a month."

**Add location** (up to 10, disabled before the home location is set):
1. Pick the country (`CountryPicker`).
2. `prepareCountry` downloads that country's places from DataForSEO the first time (a free call,
   a few seconds, `syncCountryLocations`). A country with no places says "DataForSEO can't check
   rankings in this country".
3. Pick **The whole country** or type a city or region.
4. Engines (Google and Bing on, Maps off), the language (the home language when Labs has it
   there, else the country's main Labs language), and **Check all N keywords here** (on).
5. A cost line: "About 40 lookups a week, about $0.90 a month."

Adding with "check all" queues a partial run for the new location straight away (`0093`), and
`startRunsSoon` starts it right after the response. Without it, no keyword is checked there until
some are picked (Choose keywords).

## Cost

`LOOKUP_COST_USD` in `constants.ts`: Google $0.006, Maps $0.0006, Bing $0.0045 per keyword, a
little above what we pay. Monthly = weekly × 52 / 12. The plan said "the client's real average
from `serp_tasks`"; the list price is simpler and errs high, so it was kept.

## Permissions and errors

- Admins and account managers (`rankings.manage`); the database functions check the role and the
  client again. Writers and viewers don't see the Settings tab, as before.
- The functions' own messages (limit reached, place not found, can't remove home, a keyword
  keeps one location) reach the toast; anything else shows a generic "Couldn't …".

## Differences from the plan

- The places download runs inside the action (a few seconds with a spinner), not in the
  background with page refreshes. It's one free call per country per month.
- Bulk keyword changes live in **Choose keywords** on each location, not in a "Locations…" button
  on the keyword table's selection.
