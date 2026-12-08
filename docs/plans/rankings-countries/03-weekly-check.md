# Phase 2 · Weekly check per location

Done 2026-12-08:
- `supabase/migrations/0093_rank_markets_runs.sql` is applied to the live database.
- `src/features/rankings/tracker.ts` checks every location.
- Nothing changes on screen until locations can be added (phase 3).

## The weekly check (`startRun`)

1. **Load the locations.** `ensureRankSettings` runs first; it still picks a home location for a
   new client. Then the client's live locations are loaded, home first.
2. **Pick the keywords.** Tracked keywords come from `keywords`, and the places each one is
   checked in come from `keyword_markets`.
3. **Plan the checks.** For each location and each of its engines, there's one `rank_check`
   (with `market_id`, and `location` set to the place's name; Bing leaves it empty, as before):
   - one SERP task per keyword checked there;
   - the location's own code (Bing: `bing_location_code`) and language;
   - Bing is skipped where DataForSEO has no Bing location;
   - Maps keeps depth 20.
4. **Check the budget.** The cost is lookups × `LOOKUP_COST_USD`: Google $0.006, Bing $0.0045,
   Maps $0.0006, a little above what we pay. If the month's DataForSEO budget can't cover it,
   the run fails with "This check needs about $X and only $Y … is left". Before this, only
   **Check now** looked at the budget. Now the weekly run does too.
5. **Post the tasks.** If DataForSEO is out of funds or rejects the login, posting stops for every
   location.

**Partial runs** (new keywords, or a new location) check only their keywords, and only where those
keywords are checked:
- `rank_runs.market_ids` limits a run to some locations;
- when it's empty, the run covers every location the keywords are checked in.

**Unchanged:** postbacks, recovery, `serp_tasks`, `dfs_store_rank`, `keyword_ranks`, and Maps
matching.

## Checked straight away

| Change | Run queued |
|---|---|
| New keywords (`add_keywords`, `track_phrase`, `track_candidate`) | As before: every location they're added to (the trigger from `0091` gives them all live locations) |
| `add_rank_market` with "check all keywords" | Those keywords, in the new location only |
| `set_keyword_markets` add / set | Only the new keyword–location pairs (tracked keywords); nothing when nothing is new |

These runs use the existing `new_keywords` trigger, which Rankings doesn't show anywhere.

Changing a location's place (`update_rank_market`) doesn't queue a check. The next weekly run
checks the new place. Phase 3 can offer **Check now**.

## Finishing a run (`dfs_finalize_runs`)

- **Summaries:** per check, as before.
- **Comparing:** each location is compared only with **its own** last full Google check, never
  Canada with the US.
- **Drop alert:** one per location, with key `rankings:drop:<client>:<market>`.
  - When the client has more than one location, the title names the place: "3 keywords dropped
    out of the Google top 10 in Sydney".
  - The button opens `/rankings?market=<slug>` for locations other than home; phase 4 reads
    that.
  - The old per-client key is resolved on the next full run.
- **Failed-run alert:** still one per client.
- **Activity:** the top-level numbers are the home location's, as before, so older readers stay
  right. With more than one location, `markets: [{id, slug, home, name, top10, moved_into_top10,
  moved_out_of_top10, moved_in, moved_out}]` is added. The wording in
  `src/features/team/activity.ts` then reads, for example, "finished the weekly ranking check in 2
  locations. Canada: 1 into the Google top 10".

## Readers moved to locations

| Reader | Now |
|---|---|
| `keyword_first_ranks(client, market?)` | One row per keyword, location and engine, with `market_id`. Optional location filter. |
| `private.rank_place(…, market?)` | The Overview's "where they show up" reads one location, home by default. `client_visibility` is unchanged, so it's home. |
| `rank_scan_page` | "Position in the city" is the home location's latest Google position. |
| `dfs_queue_due_runs`, `request_rank_check` | Need a home location (was: `rank_settings.location_code`, which mirrors it). |

**Still reading every check (phases 4 and 6):**
- the Rankings tab (`rankings/queries.ts`, which also maps "start" by keyword and engine);
- the Dashboard;
- the monthly report.

With only home locations nothing changes for them. **Phases 3 and 4 must ship together**, so
nobody can add a second location before the Rankings tab can tell locations apart.

## Tests (rolled back, `market-beacon-report`, signed in as an admin)

| Part | Check | Result |
|---|---|---|
| A | Add Canada for every keyword | One partial run is queued: Canada only, 20 keywords |
| B | Add one keyword to Toronto, then again | One run for that keyword in Toronto; the repeat queues nothing |
| C | Finish a run: home drops 3 from the top 10, Canada gains 1 | Home: 3 out and the alert "3 keywords dropped out of the Google top 10 in Sydney". Canada: 1 in, no alert. The activity has both locations. The old per-client alert is resolved. |
| D | `keyword_first_ranks` | One row per location; the Canada filter gives Canada's first position |
| E | `rank_place` | Home 1 in the top 10, Canada 4; `client_visibility` still works |
| F | Weekly scheduling | A due client with a home location gets its run |

**Advisors:** nothing new. The changed functions keep their grants: `queue_partial_run` is
private, `keyword_first_ranks` and `rank_place` are for signed-in users, and anon can't run them.

**Not yet checked:** a real run against DataForSEO (2 locations, 3 keywords). The dev machine has
no DataForSEO login, so this needs the deployed app. It's in the phase 7 checks.
