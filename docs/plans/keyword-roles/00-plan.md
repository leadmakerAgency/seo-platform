# Keyword roles: which keywords belong on site pages and which in blog articles

Status: **built, not pushed** (phases 0–7, 18 December 2026). Google's results fill in with the
next weekly check, or with Check now on Rankings, once the code is deployed.
Research behind it: `docs/research/reports/Site page and blog keywords.md` (and its notes).

## In one paragraph

Every tracked keyword gets a **role**: the kind of page that should rank for it. It is either a
**site page** (home, a service, a city, About/Contact, an FAQ answer) or a **blog article**, and
"Mixed" when Google is undecided. The app decides from the same evidence top SEO tools use: what
Google already shows for that search (map pack, and whether the top 10 are business pages,
articles or directories), plus the client's own services and cities and the keyword's wording.
The Rankings page shows the role with a plain reason and the evidence behind it, splits the
keywords into "site page keywords" and "article keywords", and warns when the wrong kind of page
ranks, when a buying keyword has no page, or when an article is aimed at a service keyword. Keyword
research, the content plan and the article editor all use the same role. It costs almost nothing:
the app already downloads Google's full results page every week and currently throws it away.

---

## 1. What the research says (short)

| Keyword looks like | Belongs on | Why |
|---|---|---|
| Main service + home city, "near me", bare service name with a map pack | **Home page** (main service) or the **service page** | People ready to hire. Google shows business pages and the map pack |
| A specific service (+ city): "commercial auto insurance phoenix" | **That service page** | One page per service; the service page is the "hub" |
| Service + another city the client really serves | **City page** | Only for cities that bring revenue; Google calls copy-paste city pages doorways |
| Brand name, brand + phone/hours/address/reviews | **Home / Contact / About** | People looking for this business |
| A question about this business's own offer | **FAQ on the service page** | Thin guidance; shown as a suggestion |
| How / what / why, cost guides, "X vs Y", reviews of products, checklists, ideas | **Blog article** | People learning. Google shows guides and People Also Ask |
| "Best X in city", "cost of X in city" | **Check the results** | Wording lies here; Google's results decide |

- **The live results page is the most reliable signal.** A map pack near the top is the strongest
  single sign of a site-page keyword. Keyword wording alone is a cheap first pass that fails on
  bare service names. DataForSEO's intent label is coarse: it calls "sdr south africa"
  informational, which is wrong for an SDR company.
- **An article must not target a "service in city" keyword.** It should support one service page
  and link to it. Shared words aren't a problem; the problem is two of the client's pages competing
  for the same search.
- **Each page gets one main keyword and a few secondary ones** (2–5 for a service page, 3–8 for an
  article). These are rules of thumb.
- **Google doesn't rank blog posts and pages differently.** The role is about which page answers
  that search best.

## 2. What the app has today

| Have | Missing |
|---|---|
| **Weekly ranking check:** downloads Google's top 100 for every keyword and keeps the result types, such as `local_pack` (`serp_features`) | **Competitors' URLs and titles are thrown away.** The page-type counts need them |
| **DataForSEO intent** (`keyword_metrics.main_intent`), shown as "Buying / Comparing / Researching" | It is a single label, often wrong, and it doesn't say which page |
| **Client services:** `client_business_profiles.services` and `service_areas`; Rankings settings "topic terms"; search locations | Nothing joins them into "this keyword names service X in city Y" |
| **A target page per keyword** and the On the site tab (`site_pages.kind`: home, page, post, other) | **No finer page type.** "Service", "city", "about", "contact" are missing. **Mislabelled pages:** Market Beacon's 49 `/briefings/` articles show as pages |
| **Scoring and "Weak":** informational keywords score low, and every one is called "Weak: people want information, not a business" | **Blog keywords are treated as mistakes.** Under the new model an on-topic informational keyword is a good article keyword |

---

## 3. How a keyword gets its role

### 3a. The roles

| Role | Group | Shown as |
|---|---|---|
| `home` | Site page | Site page · Home |
| `service` | Site page | Site page · Service: *Auto insurance* |
| `city` | Site page | Site page · City: *Scottsdale* |
| `contact` | Site page | Site page · Contact / About |
| `faq` | Site page | Site page · FAQ on *Auto insurance* |
| `article` | Blog | Blog article (supports *Auto insurance*) |
| `mixed` | — | Mixed: check the results |
| `off_topic` | — | Not about the client's services |

Each role has a **confidence** (high, medium, low), a **reason** (one sentence), the **evidence**
(stored as data), and a **source**: automatic, or set by a person, which always wins until they
clear it.

### 3b. The evidence, in order

1. **Brand:** the client's name, domain or brand terms (Rankings settings already has them) →
   `home`, or `contact` with phone/hours/address/reviews/login words.
2. **The client's own words** (new "Services and cities" list, section 6a):
   - which service the keyword names: "renters", "commercial auto";
   - which city: the home city, a served city, or none;
   - "near me".
   This decides *which* page, not *whether* it is a page.
3. **Google's results page** (from the weekly check, no extra cost):
   - a map pack, and where it sits;
   - the top 10 organic results, each labelled business page, article, directory, forum,
     video or other (3c);
   - People Also Ask and featured snippet.
4. **Wording rules:**
   - "how / what / why / guide / tips / ideas / vs / checklist / is it worth" → article;
   - "hire / company / agency / services / quote / near me / book / cost of [service] in
     [city]" → page;
   - known failure cases are kept in the tests.
5. **DataForSEO intent** as a tie-breaker.
6. **Claude** (Haiku, the app's default for short jobs), only for what is still unclear. It gets
   the evidence above, never the keyword alone. The research found keyword-only LLM labels are
   worse than simple rules.

### 3c. Labelling Google's top 10 (pure function, tested)

Each result is labelled, in this order:

1. **Directory:** a known list. General: Yelp, Angi, HomeAdvisor, Thumbtack, BBB, Nextdoor,
   Clutch, G2, Capterra. Insurance and finance: NerdWallet, Policygenius, ValuePenguin, The
   Zebra, Forbes Advisor. The list can be extended per industry.
2. **Forum or social:** Reddit, Quora, Facebook, LinkedIn posts.
3. **Video:** YouTube, TikTok.
4. **Reference or government:** Wikipedia, .gov, .edu.
5. **Article:** a path with /blog/, /news/, /guides/, /articles/, /resources/ or a date; a title
   with "how to", "guide", "tips", a list number ("10 best…"), "vs", "what is"; a breadcrumb
   with Blog.
6. **Business page:** the site's home page, or a path like /services/, /insurance/, /locations/,
   or a short commercial path; a title with the service and a city, "near you", "get a quote".
7. **Other.**

Our own client's result is labelled too, which also tells us *which* of their pages Google picked.

### 3d. The decision (proposed starting thresholds, tuned with real data)

- **Map pack at position 1–3** and at least 5 business pages or directories in the top 10:
  **site page**, high.
- **6 or more of 10 articles**, no map pack in the top 3: **article**, high.
- **No type has 5 or more:** **mixed**.
- **Map pack plus 4 or more articles:** mixed, with the advice "the page owns it, an article
  supports it".
- **Which page** comes from step 2:
  - home city or no city plus the main service → `home`;
  - a named service → `service`;
  - a served non-home city → `city`;
  - a question about the business's own offer → `faq`.
- **Brand** always wins (step 1).
- **Not about any of the client's services or categories:** `off_topic`. Today such keywords
  are called "weak".
- **No results page yet** (a keyword added today): wording rules plus DataForSEO only, confidence
  at most "medium", shown as "Waiting for the first check".

### 3e. The reason the team sees (templates; Claude only when mixed)

- "Map pack at #1 and 8 of 10 results are business pages. Names the 'renters insurance' service.
  Belongs on the Renters insurance page."
- "7 of 10 results are guides, and People Also Ask shows. Write an article and link it to the
  Auto insurance page."
- "4 business pages, 4 articles, 2 directories. Let the Scottsdale page own it and support it
  with an article."

### 3f. When the role is worked out again

| When | What happens |
|---|---|
| After every weekly check | Google's results may have changed |
| A keyword is added or replaced | Its first check gives the results page |
| The client's services or cities change | All keywords are worked out again |
| A person sets or clears a role | A set role is kept; clearing it lets the app decide again |
| Daily | Keywords that were never classified are picked up |

If Google's mix changes, the role changes and a history line says so. Example: "Was Blog article,
now Site page: a map pack appeared."

---

## 4. The client's own pages get a type too

`site_pages` (the On the site tab) gets a **page type**:

| Type | Includes |
|---|---|
| home | |
| service | |
| city | |
| about | |
| contact | |
| faq | |
| pricing | |
| article | |
| legal | privacy, terms |
| other | |

- **How it is worked out:**
  - the address (/blog/, /insurance/auto/, /contact);
  - the title and main heading;
  - the page's structured data: the reader already sees the HTML, and the type is added at read
    time (`BlogPosting`/`Article` vs `Service`/`LocalBusiness`/`FAQPage`);
  - folders the site uses for many dated pages count as articles. That fixes Market Beacon's
    `/briefings/`.
- **A person can change it** on the page's panel.
- **What it gives:**
  - the role check can say "the ranking page is an article, but this keyword needs a service
    page";
  - the target page picker can show service pages first for site-page keywords and articles first
    for blog keywords.

---

## 5. Warnings (each a tag on the keyword, and a filter)

| Warning | When | What to do |
|---|---|---|
| **Wrong kind of page ranks** | A site-page keyword ranks with an article, or an article keyword with a service page | Point the article to the page with a link, or re-angle it |
| **No page for it yet** | A site-page keyword, high confidence, no target page and none of the client's pages ranks | Top content priority: plan the page |
| **No article for it yet** | An article keyword with no article (written or planned) | Add it to the content plan (one click) |
| **Article aimed at a page keyword** | An article's focus keyword is a site-page keyword | Shown in the editor before publishing |
| **Could be a page** | An article ranks for a keyword whose results became business pages or a map pack | Consider turning it into a service page |
| **Too many city pages** | More than 5 city pages planned with the same text | Google's doorway warning |
| **Google is undecided** | Mixed for 3 checks in a row | Decide by hand |

Split impressions from Search Console (two client pages sharing one query) are listed for later
(section 10): the app reads one page per query today.

---

## 6. Screens

### 6a. Rankings → Settings: "Services and cities" (new card)

- **Prefilled from the onboarding profile:**
  - services: `client_business_profiles.services` and the primary category;
  - cities: home city, `service_areas` and the search locations;
  - the main service.
- **The team can add synonyms:** "car insurance" = "auto insurance".
- **Each service can point at its page** on the site (picked from On the site), so roles say
  *which* page.
- Saving works out the roles again.

### 6b. Rankings → Keywords

- **New stat row above the table:**
  - Site page keywords 14 (of which 9 rank top 10);
  - Article keywords 5;
  - Mixed 1;
  - Not about the client 0.
  Each one is a filter. The existing position row stays.
- **New column "Belongs on":** a tag such as "Service · Auto insurance", "Blog article" or
  "Mixed", with a confidence dot and the reason on hover. A person's choice shows a small "set by
  Ana" note.
- **Warnings** from section 5 sit in the same column as the On the site warnings, with filters.
- **The keyword's panel gets a new section, "Where this keyword belongs":**
  - the role and the reason;
  - a 10-square strip of Google's top 10, coloured business / article / directory / other,
    with the map pack marked;
  - the list of those 10 results (title, site, type);
  - the client's own ranking page and its page type;
  - **Change** (choose a role, optional note) and **Let the app decide**.
- **The CSV export** gains Role, Confidence and Reason.
- **The "Weak" reason** "People searching this want information" is replaced:
  - an on-topic informational keyword is an **article keyword**, not weak;
  - only `off_topic` keywords are called weak.
  - Scoring gives article keywords their own scale, so they don't crowd out buying keywords when
    swaps are suggested.

### 6c. Rankings → Find better keywords (research) and Ranking now (scan)

- **Every suggestion gets the same role**, from wording plus DataForSEO. A suggestion has no
  results page until it is tracked, so it is shown as "likely".
- **Filters:** "For site pages" / "For articles".
- **New button "Plan an article":** adds an article idea for this month with the keyword (it
  goes into `content_ideas` with `keyword_id`). This takes the keyword's topic to the content plan
  without using a tracked-keyword slot.

### 6d. Rankings → On the site

- **New page type column** with a filter.
- **New warning:** an article page whose main keyword is a site-page keyword.

### 6e. Content

- **Article editor:**
  - the focus keyword picker lists article keywords first, then the rest under "Site page
    keywords (not for articles)";
  - picking one of those shows the warning from section 5 and suggests linking to its page;
  - the "Keywords in this article" panel suggests the one service page this article should link
    to (its "parent"), with a check that the link is there.
- **Plan board:** "Article keywords without an article (5)" with one-click ideas.

### 6f. Overview and monthly report

- **Overview line:** "14 site page keywords · 9 in the top 10 · 5 article keywords".
- **Monthly report:** the rankings section is split into "Your service pages" and "Your articles".
  Wording stays client-friendly and never says Shockwave.

---

## 7. Database (migration `0119` onward)

| Change | What for |
|---|---|
| `keyword_serp_results` | **The top 10 of the last check**, one row per result: keyword, search location, engine, check, position, url, domain, title, breadcrumb, result type, and whether it is the client's own. Older checks are pruned after 13 weeks. About 10 rows per keyword per week, so small |
| `keyword_serp_shape` | **One row per keyword and location for the latest check:** map pack (yes/position), counts by type, People Also Ask, featured snippet, checked at |
| `keywords` gains | `role`, `role_page` (service or city name), `role_confidence`, `role_source` (auto/manual), `role_reason`, `role_evidence` (jsonb), `role_checked_at`, `role_set_by`, `role_set_at` |
| `keyword_role_events` | Role changed (from → to, why, who); feeds the history line and "Google is undecided" |
| `client_services` | The "Services and cities" card: `client_id`, `name`, `synonyms[]`, `kind` (service / city), `is_main`, `page_id` (its page). Prefilled from the onboarding profile |
| `site_pages` gains | `page_type`, `page_type_source` (auto/manual), `schema_types[]` |
| `keyword_candidates` / `rank_scan_keywords` gain | `role`, `role_confidence` (likely) |
| Functions | `set_keyword_role` (team, `rankings.manage`), `clear_keyword_role`, `save_client_services`, `set_site_page_type`, `keyword_roles(client)` (screen read), `store_keyword_roles` (job). Plus `dfs_store_rank` storing the top 10 alongside the rank, in the same transaction |

Row level security follows the usual pattern. Everything cascades with the client.

## 8. The job

- **Weekly check:** `tracker.ts` `parseResult` keeps the top 10 organic results (url, title,
  domain, breadcrumb, rank) and the map pack's position. Nothing extra is bought.
- **After a client's check finishes:** the existing settle step queues a role run. It labels the
  results (3c), decides (3d), writes reasons (3e) and stores roles and events.
- **Mixed and leftover keywords:** one Claude call for up to 20 keywords per client, checked
  against the AI budget. Cost is about a cent a month per client.
- **The keyword placement job** adds the page type when it reads a page, with structured data
  read from the HTML.
- **Backfill on the first deploy:**
  - keywords classify from wording plus DataForSEO at once, and from Google's results after their
    next weekly check;
  - optional "Check now": one standard-queue results page per keyword, about $0.0006 each. That
    is under 2 cents for today's 21 keywords, and it goes through the app's DataForSEO client so
    the Costs page sees it.

## 9. Tests

- **Labelling results (3c):** fixed lists of real result URLs and titles from the six clients'
  sites and their competitors. Each is a fixture captured once.
- **The decision (3d):** about 60 cases, including every grey zone in section 1 and all of
  today's 21 keywords with the role a person would give. "sdr south africa" must be a site page
  even though DataForSEO says informational.
- **Page types (section 4):** the real paths of the six sites. Market Beacon's `/briefings/` are
  articles; Ted Shield's `.html` pages are correct.
- **Rolled-back SQL tests:** manual beats automatic, events written once, cascade, roles.
- **A guard** that the weekly check stores the top 10 without changing any position it stored
  before (same fixtures as `scripts/rankings-csv-check.ts`).

## 10. Decisions for you (my recommendation first)

| # | Question | Recommendation |
|---|---|---|
| D1 | Do article keywords count toward the client's tracked-keyword limit (20 by default)? | **Yes, one limit**, with a suggested split shown: about 3 site page keywords for every 1 article keyword. Or a separate article limit |
| D2 | Do we track article keywords' rankings weekly at all? | **Yes.** It's how we know an article works, and it costs the same per keyword |
| D3 | Are roles shown to the client? | **Only as "Your service pages" / "Your articles" in the monthly report**, never the evidence |
| D4 | Claude | **Only for Mixed and to word the reason**, never the main decision |
| D5 | "Weak" for informational keywords | **Removed.** On-topic informational = article keyword; off-topic = weak |
| D6 | Pull results pages now for today's keywords ("Check now", under 2 cents) | **Yes**, so roles are complete on day one instead of after next week's check |
| D7 | Search Console split impressions | **Later**, as its own step. It needs reading several pages per query from Search Console |

## 11. Build phases

Each phase ends with typecheck, lint, tests, a server render of the changed screens with real
data, and a clean build. Push only when you say "Push it".

| # | Phase | What you get |
|---|---|---|
| 0 | **Real samples:** store the top 10 from one results page per tracked keyword (D6); turn them into fixtures; tag each of today's 21 keywords by hand as the answer key | Data to tune against |
| 1 | **The classifier:** `src/lib/keyword-role/` with result labelling, wording rules, the decision and reason templates, plus the tests from section 9 | Tested rules, nothing visible |
| 2 | **Database and the weekly check:** migrations, `parseResult` and `dfs_store_rank` keeping the top 10, the role job after each check, Claude for Mixed, backfill | Every keyword has a role |
| 3 | **Services and cities:** the settings card, prefilled; roles name the right service and city | Roles say which page |
| 4 | **Rankings → Keywords:** stat row, "Belongs on" column, filters, panel evidence, change and reset, CSV, scoring and "Weak" changes | The feature you asked for |
| 5 | **Page types:** `site_pages.page_type`, structured data, On the site column, target picker order, "wrong kind of page ranks" | Pages and keywords speak the same language |
| 6 | **Research, scan and content:** roles on suggestions, "Plan an article", editor picker and warning, parent page link, plan board list | Article keywords turn into articles |
| 7 | **Report, Overview, warnings, docs:** report split, Overview line, the remaining warnings, `architecture.md`, `CLAUDE.md`, the keyword playbook updated | Done |

**Later (separate decisions):**
- split impressions from Search Console;
- learning from manual overrides per industry;
- a client-facing "content map" page.

## 12. Files this will touch

- **New:**
  - `src/lib/keyword-role/**`
  - `src/features/keyword-roles/**` (queries, actions, job, components)
  - `supabase/migrations/0119…`
  - `tests/keyword-role*.test.mjs` and fixtures
- **Changed:**
  - `rankings/tracker.ts` and `rankings/queries.ts`
  - `rankings/scoring.ts` and `rankings/scan-verdicts.ts`
  - `rankings/research.ts`
  - `rankings/components/{keywords-view,research-view,scan-view,settings-view}.tsx`
  - the Rankings page
  - `keyword-placement/{scan,urls}.ts` and `keyword-placement/components/site-pages-view.tsx`
  - `lib/keyword-match/html.ts` (structured data)
  - `content/components/{article-editor,plan-board}.tsx`
  - the keyword panel, Overview and report gathering (`reports/gather`)
  - `database.types.ts`
  - docs
