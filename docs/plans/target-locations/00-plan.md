# Target locations: the client's address no longer drives the engines

Written 2026-12-09 from the code and database as they were then (migrations up to `0099`).
Status: **built**, not pushed. `0100` is applied; `0101` (drops the two old functions) is applied
after the deploy, because the code that is live until then still calls them.

## The rule

A client has two different kinds of location:

- **Where the business is:** the address on the Add client page and in the business profile
  (`clients.city / region / country_code`, `client_business_profiles` street, city, region, ZIP,
  country, `service_areas`). Used for listings (name, address, phone), Google Business Profile,
  schema markup, reports, review replies and how the client is shown in lists.
- **Where it wants customers:** chosen on each page, by a person, and stored by that module:

| Module | Where the target lives | Panel |
|---|---|---|
| Rankings (weekly check, Ranking now, Find better keywords) | `rank_markets` | Rankings → Settings → Where we search from |
| Backlinks (all three tabs) | `backlink_targets` | Backlinks → Set up → Places |
| AI visibility | `aiv_projects.countries` + `aiv_projects.places` | AI visibility → Settings → Target locations (and the first-time setup card) |

A client in the Philippines that sells to the United States has a Philippine address and United
States targets. **No run reads the address to decide where to search.** With no target chosen a
run doesn't start and the page says "Choose a target location".

## What was found

"Business" = where the business is (stays). "Target" = was deciding where to search (changed).

### Rankings

| Where | What it did | Kind | Change |
|---|---|---|---|
| `rankings/setup.ts` `makeHome` (called by `ensureRankSettings` on every page visit, check, scan and research run) | Matched `clients.city/region/country_code` to a DataForSEO city and made it the home location through `ensure_home_market` | Target | Removed. The home location is only what someone adds in Settings |
| `rankings/setup.ts` `syncAndResolve`; Rankings page `after()`; `api/cron/rankings` `dailyChecks` | Downloaded the address country's places, then retried the match (3 clients a day in the cron) | Target | Removed |
| `public.ensure_home_market` (`0096`) | The database half of the above | Target | Dropped (`0101`, after the deploy) |
| `rankings/scan.ts` | Home scans used `clients.city` as "the city"; with no home it fell back to `clients.country_code` for Labs and the Search Console country filter | Target | The city comes from the location itself. With no location the DataForSEO part is skipped ("Choose a search location…") and Search Console / Business Profile data is read unfiltered |
| `rankings/research.ts` | Home research used `clients.city` to spot city words in keywords | Target | Uses the location's own city |
| Rankings page (`page.tsx`) | Passed `client.city` / `client.country_code` to the weak-keyword check, the research tab, the CSV column name and the scan settings; the "no location" notice said "We couldn't match {address}" | Target (labels and weak check) | All from the picked location. The notice now says "Choose where to check rankings" |
| `rankings/actions.ts` `clientCountry` (CSV exports) | National column named after the address country | Target (label) | Named after the scan's / run's own country |
| `locations-card.tsx` | Text: "The home location is the client's own city" | Text | Reworded |
| `add_rank_market`: first location becomes home | A person picks it | — | Kept |
| `dfs_queue_due_runs`, `dfs_queue_monthly_scans`, `tracker.ts` | Already need / use `rank_markets` only | — | Kept (clearer message when there's no location) |
| `topicTermsFrom` (services, categories, industry) | What the client sells, not where | Business | Kept |
| Overview, Dashboard, monthly report rankings | Read `rank_markets` (home first) | — | Kept |

### Backlinks

Searches already come only from `backlink_targets` (`06-target-places.md`, `12-shared-setup.md`):
`discovery.ts`, `search-plan.ts`, `footprints.ts`, `classify.ts`, `request_backlink_discovery`
and `backlink_brief_missing` never read the address. Left over:

| Where | What it did | Kind | Change |
|---|---|---|---|
| `ai-search/pipeline.ts` `loadContext` | Put "Location: city, region, country" and "Service areas: …" from the profile into the client block Claude reads when planning searches | Target (it steers the search) | Both lines removed; Claude gets only the run's places |
| `manual/components/manual-search.tsx` | Catalog matching fell back to the address country when there were no places | Target | Fallback removed (the tab is locked without places anyway) |
| `backlinks/setup.ts` + `targets-panel.tsx` | The "add a place" country started on the address country | Target (default) | Starts on the country of the places already added, else empty: the person chooses |
| Same | Quick-search chips with the address city and service areas when no place is added yet | Suggestion a person confirms | Kept, now labelled "From the client's address. Add one only if they want customers there" |
| `manual/listing-kit.ts`, `manual/queries.ts` (address, phone, service areas for filling in listings) | Listing details | Business | Kept |
| `dfs_store_backlink_candidates`, `add_backlink_target` | `city/region/country_code` there are the *place's* fields | — | Kept |

### AI visibility

Runs ask each question from the question's own country (`aiv_prompts.country`), which must be one
of the project's countries when added. Left over:

| Where | What it did | Kind | Change |
|---|---|---|---|
| `seed_aiv_from_setup` | Countries = the Backlinks places' countries, else `clients.country_code` | Target | Replaced by `start_aiv_project`, which takes the countries (1–3) and places the person picked on the setup card. No fallback. The old function is dropped in `0101` |
| Setup card (`setup-gate.tsx`) | One click, no location question | — | Asks for target countries and optional cities first |
| Settings → Countries | Two-letter text box, "Taken from the Backlinks places" | Target (borrowed from another module) | "Target locations" panel: country picker (1–3) and "Cities or areas to name in questions" |
| `pipeline.ts` `suggestQuestions` | "Local or not" from the Backlinks brief's reach, city names from the Backlinks places | Target (borrowed) | Uses `aiv_projects.places`: with places the questions name them, without they stay national |
| `save_aiv_project` | Removing a country left its questions running from that country | Target | Questions from a removed country move to the first country (or are archived when the same question is already there) |
| `private.aiv_run_params` | Took every active question | Target | Takes only questions whose country is still a target |
| Brand name, description, industry, "who buys", competitors from the profile and brief | What the client is | Business | Kept |

### Other readers of the address (all "business", unchanged)

Overview and Dashboard (shown location, search, country filter), client search, tasks lists,
monthly report header and Claude's summary, review reply drafts, Google Business Profile and the
reviews intake, WordPress schema markup (`wp-connector/schema-build.ts`), onboarding (the client
fills it in), `clients_after_update` (activity entry), the listing kit.

## Decisions

- **No copy from the address, ever.** A new client starts with no target in all three modules.
  Each page shows a clear prompt and its runs are blocked until a person picks:
  - Rankings: "Choose where to check rankings" → Settings. The first location added becomes home.
  - Backlinks: the setup card (already there) asks for places.
  - AI visibility: the setup card asks for countries.
- **Existing clients keep what they have.** No row in `rank_markets`, `backlink_targets` or
  `aiv_projects.countries` is changed. `aiv_projects.places` is filled once from what question
  suggestions used until now (the active Backlinks cities/regions when the brief has local
  customers), so suggestions read the same.
- **One visible difference for existing clients:** a client whose home location is a whole country
  but whose address has a city (today: South Africa SDR, home United States, address Phoenix) no
  longer has that city used in "searches a month in …" wording and in keyword research. That is
  the bug this plan removes.
- **Add client page, step 2** now says what the address is for and where targets are chosen.
- **AI visibility cities** are free text (up to 10): AI platforms only take a country as the
  asking location; a city only matters as words inside the question.

## Database

### `0100_aiv_target_locations.sql` (applied; additive, safe with the live code)

- `aiv_projects.places text[] not null default '{}'` (at most 10, each up to 80 characters).
- Backfill (see Decisions).
- `start_aiv_project(p_client_id, p_countries text[], p_places text[])`: countries required (1–3
  ISO codes), no address, no Backlinks places.
- `save_aiv_project`: saves `places` when sent; keeps the countries in the order picked; moves or
  archives questions of removed countries; returns `moved` and `archived`.
- `private.aiv_run_params`: only questions whose country is a target.

### `0101_target_locations_cleanup.sql` (apply after the deploy)

- Drops `public.ensure_home_market(uuid, integer)` and `public.seed_aiv_from_setup(uuid)`.

## Code

- Rankings: `setup.ts`, `scan.ts`, `research.ts`, `tracker.ts`, `actions.ts`, `queries.ts` callers,
  `page.tsx`, `locations-card.tsx`, `research-view.tsx`, `api/cron/rankings/route.ts`.
- Backlinks: `ai-search/pipeline.ts`, `setup.ts`, `components/targets-panel.tsx`,
  `manual/components/manual-search.tsx`.
- AI visibility: `actions.ts`, `queries.ts`, `pipeline.ts`, `components/setup-gate.tsx`,
  `components/settings-tab.tsx`, `components/target-locations.tsx` (new), the page.
- Add client: `clients/components/new-client-form.tsx`; Edit details dialog wording.
- Docs: `CLAUDE.md`, `docs/architecture.md`.

## Checks

- Rolled-back SQL (passed 2026-12-09): setup refuses without countries or with bad codes; a client
  whose address is in the Philippines set up for US + CA gets exactly US + CA; places are trimmed
  and de-duplicated; a second setup changes nothing; removing a country moves its questions and
  archives a duplicate; saving without `places` keeps them and with `[]` clears them; a run skips
  a question from a non-target country; more than 3 countries is refused; someone who isn't on the
  team is refused; the existing project is unchanged.
- `get_advisors` (security, performance), regenerated types, typecheck, lint, build.
- A code search for `clients` city / region / country reads in the three modules: only listing
  details and labels of the business remain.
