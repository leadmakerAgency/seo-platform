# Keyword-to-Page Mapping, Cannibalization, and the Keyword Lifecycle (Keep / Replace / Retire)

Scope: current agency practice (2023–2026), focused on local-service and lead-gen sites. Source dates are given inline. Older advice is flagged **[OLDER]**.

---

## 1. Keyword mapping best practice: one primary keyword or intent cluster per page, secondary keywords, service × city mapping, keeping the map current

### Takeaway
The standard is one primary keyword (really one intent cluster) per page, plus secondary keywords that cover subtopics and variants. Keywords whose Google results overlap belong on the same page. Keywords whose results differ in intent or format get separate pages. For local service-area businesses, current specialist advice (Whitespark, Dec 2025; Sterling Sky) is a set of city pages plus a set of service pages that link to each other, not a page for every service × city combination. The map should hold a preferred URL per tracked keyword and be reviewed on a schedule.

### Cited Findings
- Ahrefs (Makosiewicz, Jan 2023): "pick just one primary keyword and enough secondary keywords to cover a given topic in full." The primary keyword is the single keyword the page is optimized for. Secondary keywords work best as relevant subtopics (synonyms, subtopics, long-tail variants). — [Ahrefs: How Many SEO Keywords Should a Page Target?](https://ahrefs.com/blog/how-many-seo-keywords/)
- Ahrefs says you don't need a page per variant: Google matches close variants, synonyms and misspellings with the same intent. In Ahrefs' own study, the average #1 page also ranked top-10 for nearly 1,000 other relevant keywords. Its "SEO basics" guide, optimized for one keyword (1,400 US searches/month), ranked for 463 keywords, 156 of them in the top 10. — [Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)
- Ahrefs' method for deciding whether two keywords share a page: SERP overlap. Use the "Also rank for" / Parent Topic grouping. Near-identical top-10 results (e.g., "submit website to search engines" vs "website submission to search engines") mean one page. — [Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)
- Search Engine Journal defines keyword mapping as assigning each page a target keyword cluster. It says to review the map regularly, at least annually, and to check Google's results for keyword variants to decide whether they share a page. — [SEJ: Keyword mapping guide](https://www.searchenginejournal.com/keyword-mapping-beginners-guide/) (via search summary)
- HubSpot: every page has one primary keyword, "the one you want to rank for the most." — [HubSpot: Keyword mapping](https://blog.hubspot.com/marketing/keyword-mapping)
- UC Davis suggests a mapping spreadsheet with these columns: page, URL, primary keyword, secondary keywords, volume, current ranking, date. — [UC Davis Marketing Toolbox](https://marketingtoolbox.ucdavis.edu/departments/web/best-practices/search-engine-optimization/applying-keywords)
- Conflicting advice: one SEO wiki cites a "maximum 3 primary keywords" per page, against the single-primary rule from Ahrefs and Practical Ecommerce. — [seo-day.de wiki](https://www.seo-day.de/wiki/keyword-recherche/keyword-mapping/?lang=en); [Practical Ecommerce](https://www.practicalecommerce.com/?p=354108)
- Conductor (rank-tracking platform docs) on keeping the map tied to tracking:
  - Set a **preferred URL for each tracked keyword**.
  - Find candidates by exporting the "Highest Ranking URL" column.
  - Then monitor whether the right page ranks for each keyword.
  - Start tracking new target keywords before the related content is written.
  — [Conductor: Keyword tracking best practices](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)
- Conductor recommends tracking smartphone rankings in specific locations as the primary measure for businesses with a local presence. It calls country-level data directional only. A tracked keyword is keyword + engine + location + device. — [Conductor](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)
- **Service × city structure.** Whitespark (Miriam Ellis, Dec 18, 2025):
  - For most small businesses, a unique page for every service and city combination is overkill.
  - Instead, build city-level service area pages plus service description pages, "link them heavily in both directions."
  - Each city page covers the services offered there.
  - Put city + key phrase in the URL, title, meta description, body and inbound links.
  - Prioritize important towns near the operations hub first. Neighborhood pages only where people search those names.
  - Audit the pages periodically as operations change.
  — [Whitespark: Guide to the Perfect Service Area Landing Page](https://whitespark.ca/guides/guide-to-the-perfect-service-area-landing-page/)
- Sterling Sky: service pages don't need to cover every city unless competition or service-area size requires it. Avoid proliferating city × service pages. The decision depends on competition, number of locations, and service-area size. — [Sterling Sky: Stop spending 1000 hours on service area pages](https://www.sterlingsky.ca/stop-1000-hours-on-service-area-pages/) (via search summary)
- Sterling Sky study (Colan Nielsen, Jan 20, 2023), on a service-area business with 35 city pages:
  - The pages averaged 84% duplicate content (Siteliner), yet "in aggregate" drove substantial traffic and conversions.
  - Recommendation: a strong shared template with ~10–20% customized per city, plus local reviews, job photos and landmarks.
  - The risk is thinness, not duplication.
  - Cons: not always effective in competitive markets.
  - A later Sterling Sky comment (dated Oct 2026 on the page) adds that similar pages still work, but Google can act on scaled content, and that hundreds of pages for a single-location business usually don't make sense. Create pages only within a reasonable service area.
  — [Sterling Sky: Service area pages and duplicate content](https://www.sterlingsky.ca/service-area-pages-duplicate-content/)
- Google spam policy limits for city pages:
  - Doorway abuse is "when sites or pages are created to rank for specific, similar search queries." Google's example: "multiple domain names or pages targeted at specific regions or cities that funnel users to one page."
  - Scaled content abuse is "many pages are generated for the primary purpose of manipulating search rankings and not helping users."
  — [Google Search Central: Spam policies](https://developers.google.com/search/docs/essentials/spam-policies)

### Inferences
- For a local lead-gen client, a workable map has three layers:
  - (a) homepage = brand + primary service + primary city;
  - (b) service pages = "[service]" plus "[service] [primary city]";
  - (c) city pages = "[core service/category] [city]" for each secondary city.
  - Dedicated service × city pages only where search volume and competition justify them (Whitespark/Sterling Sky logic).
- The map is the system of record. Each tracked keyword should carry exactly one intended (preferred) URL, and the rank tracker's actual ranking URL should be compared against it each cycle (Conductor model).
- "One primary keyword per page" is better framed as "one intent cluster per page." Variants with overlapping SERPs should be grouped under one entry, not tracked as separate targets for separate pages.

### Gaps
- I found no Semrush or Moz primary documentation on keyword-map maintenance cadence. The only explicit cadence found was SEJ's "at least annually" (via search summary). Agencies' real cadences (monthly or quarterly) are not documented in the sources reviewed.
- The Search Engine Land guide on service-area pages could not be fetched (403).

---

## 2. Cannibalization: what it is, how Google treats it, detection, fixes, and blog vs. service page reuse

### Takeaway
Google's position (Mueller, Sept 2025) is that several of your pages ranking for one query is not a problem in itself. Real cannibalization means same keyword, same intent, and measurable harm, such as the wrong page ranking or the ranking URL flipping between pages. Detect it with Search Console (query → pages) and with rank-tracker URL history and cannibalization reports. Preferred fix: consolidate and 301 the weaker page into the stronger one, then update internal links. Canonical tags are for near-duplicates, not cannibalization. A blog post and a service page can share a head term when they serve different intent (informational vs. transactional). It becomes a problem when the blog outranks the money page for a commercial query.

### Cited Findings
- **Google's view (John Mueller, reported Sept 22, 2025):**
  - "it's not really 'cannibalization' if it's theoretical."
  - Several of your pages in one result set "doesn't seem problematic to me just because it's 'more than 1'."
  - "pages aren't duplicates just because they happen to appear in the same search results page."
  - "Reduce unnecessary duplication and spend your energy on a fantastic page, sure."
  - Context: the question followed Google's change that stopped rank trackers from pulling 100 results at a time.
  — [Search Engine Journal (Roger Montti)](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)
- SEJ's own analysis (not Mueller's words): same-topic pages may underperform because they are unfocused, off-topic in places, poorly linked internally, thin, or near-duplicate. — [SEJ](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)
- Conflicting claim: Rank Math says Mueller holds that cannibalization "will dilute the ranking strength of your pages," but links no Mueller statement. Treat this as weaker than the SEJ quotes. — [Rank Math](https://rankmath.com/de/blog/keyword-cannibalization/) (via search summary)
- **Ahrefs definition (Hardwick, reviewed by Patrick Stox, updated Jan 10, 2024):**
  - Cannibalization is a real problem only when pages target the same keyword with the same or very similar intent and consolidating would likely gain more than it loses.
  - It is not a problem when intents differ, or when each page earns its own long-tail traffic; removing one could cut total traffic.
  - The broad idea is called "preposterous" (attributed to Patrick Stox).
  — [Ahrefs: Keyword Cannibalization](https://ahrefs.com/blog/keyword-cannibalization/)
- **Ahrefs fixes, ranked:**
  1. Consolidate/merge + 301 redirect (recommended), then update internal links to the old URL.
  2. Canonical: only for near-duplicate content, "not recommended" for cannibalization.
  3. De-optimize: not recommended, since it can hurt rankings for other keywords.
  4. Noindex: not recommended.
  5. Delete: only if the page has no business value.
  Exception: redirect a top-of-funnel post into a bottom-of-funnel page only if analytics show the post has no business value. — [Ahrefs](https://ahrefs.com/blog/keyword-cannibalization/)
- **Google on consolidation signals:**
  - Redirects are "a strong signal that the target of the redirect should become canonical." Use them when retiring a duplicate.
  - rel=canonical is a strong signal for duplicates that stay live.
  - Sitemap inclusion is "a weak signal."
  - Link internally to the canonical URL.
  - Canonicalization isn't required: "your site will likely do just fine without specifying a canonical preference."
  — [Google Search Central: Consolidate duplicate URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)
- Google, per Sterling Sky's summary: duplicate content is not a negative ranking factor unless the intent is to deceive. Google may filter duplicates competing for the same query. — [Sterling Sky](https://www.sterlingsky.ca/service-area-pages-duplicate-content/)
- **Detection:**
  - Ahrefs: Site Explorer Organic keywords with the "Multiple URLs only" toggle, historic rankings per keyword, `site:` searches, and `&filter=0` on Google to remove host clustering. Always confirm against the SERP and ranking history. — [Ahrefs](https://ahrefs.com/blog/keyword-cannibalization/)
  - Semrush Position Tracking has a Cannibalization report. It flags keywords where several of your pages rank in Google's top 100, gives a score you can track over time to measure fixes, and Semrush says to recheck it after changes. Guru/Business plans only. — [Semrush KB: Position Tracking Cannibalization report](https://www.semrush.com/kb/1066-position-tracking-cannibalization-report) (via search summary)
  - Mueller: Search Console shows data "for when pages were actually shown, it's not a theoretical measurement." GSC's query → pages view is the ground truth for whether multiple URLs actually got impressions for one query. — [SEJ](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)
- **Blog vs. service page:**
  - Practitioner sources agree that the same head term on an informational post and a transactional service page is fine when each serves different searchers. Example: "What Is Content Marketing?" vs "Content Marketing Services." — [Search summary of SEO.com / DreamHost and others](https://www.seo.com/blog/what-is-keyword-cannibalization/); [DreamHost glossary](https://www.dreamhost.com/glossary/seo/keyword-cannibalization/)
  - Smartsites lists "blog post outranking your service page for a high-intent commercial query" as the warning sign. The fix is to fold the post into the page built for that search. — [Smartsites](https://www.smartsites.com/blog/keyword-cannibalization-in-seo-how-to-find-and-fix-it/) (via search summary)
  - The common local-business pattern is the homepage plus several service pages all chasing a broad "[service] [city]" term. — [search summary; programminginsider / localo](https://localo.com/local-seo-course/module-3/page-fight-instead-of-work-together)
  - Supporting-content pattern: map each blog post to a distinct user question, keep commercial service keywords off it, and link contextually from the post to the service page. Example: "do bed bugs fly" → bed bug heat treatment page. — [search summary of local clustering guides](https://www.ranktracker.com/blog/keyword-clustering-local-services) (vendor blog; treat as practitioner opinion)

### Inferences
- Operational definition: a keyword is cannibalized when (1) two or more of the client's URLs get impressions or rankings for it, (2) the URLs serve the same intent, and (3) there is harm: the ranking URL flips between pages across tracking cycles, the non-preferred URL ranks, or combined position is worse than one page would likely achieve. Multiple URLs without harm should only be watched.
- Fix order for lead-gen sites:
  1. Re-point internal links and anchors to the preferred money page.
  2. Re-angle the supporting post toward its informational question.
  3. If the pages truly duplicate intent, merge and 301 into the money page.
  Canonical only for true near-duplicates (e.g., print or parameter versions).
- Rank-tracker "top 100" cannibalization views may be less reliable after Google's 2025 change to 100-results requests. GSC impressions per URL are the more robust signal. (Inference from SEJ's context. I didn't verify how each tool adapted.)

### Gaps
- No primary Google documentation uses the word "cannibalization". Google's position comes from Mueller's social replies as reported by SEJ.
- I couldn't fetch the Search Engine Land multi-location cannibalization article (403).
- The Semrush KB was seen only through search snippets. Exact scoring method not verified.

---

## 3. If a keyword is already tracked or already has a page, should new content target it again? How to choose new articles

### Takeaway
No source endorses giving an already-mapped keyword a second page or deliverable that targets the same intent. Consensus practice: if a keyword already has a mapped page, improve that page and add supporting content aimed at different, related questions that link back to it. New articles should target unmapped keywords or gaps, or subtopics that support existing money pages. They should not re-target the money page's primary keyword.

### Cited Findings
- Ahrefs: one page can rank for hundreds of variants, so a second page for the same intent is unnecessary. Optimize one page with secondary keywords and subtopics. — [Ahrefs: How Many SEO Keywords](https://ahrefs.com/blog/how-many-seo-keywords/)
- Mueller: "Reduce unnecessary duplication and spend your energy on a fantastic page." — [SEJ](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)
- Ahrefs warns against consolidating pages with different intent or their own long-tail traffic, which implies that separate pages are legitimate when intent differs. — [Ahrefs: Keyword Cannibalization](https://ahrefs.com/blog/keyword-cannibalization/)
- Conductor: set one preferred URL per tracked keyword, monitor whether that page ranks, and begin tracking new target keywords before writing the content. This implies new content gets new tracked keywords mapped to its own URL. — [Conductor](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)
- Conductor: use search volume and competition data to find content gaps. — [Conductor](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)
- Supporting-content practice (practitioner sources): give each blog post its own user question, keep service keywords off it, and link to the service page. — [search summary of local SEO clustering guides](https://www.ranktracker.com/blog/keyword-clustering-local-services)
- Ahrefs suggests using competitor and content-gap analysis to find subtopics, and adding something unique (original data, more current information). — [Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)

### Inferences
- Rule for a content planner, before creating any new deliverable:
  - If the candidate keyword (or a SERP-overlapping variant) is already mapped to a URL → **do not create a competing page.** Either (a) refresh or expand the mapped page, or (b) write a supporting article on a distinct informational sub-question that links to the mapped page with descriptive anchor text.
  - If the keyword is tracked but has no mapped page → it is a legitimate new-page candidate. Map it first, then write.
  - If the keyword is new → check SERP overlap against the existing map before assigning a new URL.
- Ways to choose new articles, in priority order for lead-gen sites:
  1. Gaps: commercial or local keywords with no page.
  2. Supporting articles for money pages stuck in positions 4–20.
  3. Top-of-funnel questions that feed internal links.
  This ordering is an inference from the sources, not a published agency standard.
- The same keyword in two deliverables (e.g., a blog post this month and a service-page refresh next month) is fine only when one is the target page and the other is supporting content with a different primary keyword.

### Gaps
- I found no published agency SOP that explicitly states the rule "never assign a keyword already in the tracked list to a new article." The rule above is synthesized from mapping and cannibalization guidance.

---

## 4. Keyword lifecycle: when to stop tracking or swap a keyword, keeping winners tracked, avoiding "moving the goalposts"

### Takeaway
Retirement criteria in the tool documentation:
- zero search volume;
- no ranking in the past 6–12 months (Conductor);
- no longer relevant to the business (e.g., a dropped service or location);
- no business value even when ranking well (SEJ).

Keywords ranking #1 are generally kept for reporting and protection. One agency guide warns against pruning zero-volume long-tails that give the client a positive reporting experience. To avoid "moving the goalposts," fix a baseline early and keep the original keyword cohort reportable. I found no authoritative source specifying a swap-disclosure protocol.

### Cited Findings
- Conductor: candidates for deactivation are keywords with "zero search volume or no ranking in the past 6-12 months." Sort by volume or rank and review poor performers. — [Conductor: Keyword tracking best practices](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)
- Conductor's account-upkeep guidance pairs removing keywords that are no longer relevant with adding new ones tied to current initiatives. Keywords that fully dropped out over a period are probably no longer priorities. Review "Did Not Rank" groups. — [Conductor: Keep your Conductor Intelligence account in great shape](https://www.conductor.com/docs/platform/learning-center/library/keep-your-conductor-intelligence-account-in-great-shape) (via search summary)
- Search Engine Journal: tracking huge keyword sets may not be worthwhile, since some keywords have no business value even at #1. It applies the 80/20 rule (80% of value in 20% of keywords). — [SEJ: Rank tracking](https://www.searchenginejournal.com/rank-tracking/473939/) (via search summary)
- ARI agency guide on "Monthly Keyword List Maintenance": don't delete every zero-volume long-tail keyword, because the client should still have a positive reporting experience. Compare current rank and rank change when deciding between close variants. — [ARI wiki, via search summary only (page behind login)](https://arinet.atlassian.net/wiki/x/EgBLEAE)
- Removing by location: rank tools let you filter by location, which supports removing keywords for a city the client no longer serves. — [AgencyAnalytics help](https://help.agencyanalytics.com/rankings/how-to/delete-keywords-from-tracking) (via search summary)
- Side effect: in seoClarity, deleting keywords from one module also deletes them from Visibility Share if the domain tracks the same set. Deletions can ripple through reports. — [seoClarity KB](https://kb.seoclarity.net/portal/en/kb/articles/how-does-keyword-tracking-and-deletion-work) (via search summary)
- Baseline: the first recorded keyword positions are the baseline against which improvement is measured. — [SEOptimer: How to track SEO progress](https://www.seoptimer.com/blog/how-to-track-seo-progress/) (via search summary)
- Client reports shouldn't dump thousands of keywords. Clients "rarely want to see all of the tracked keyword rankings." — [Search Engine Land: SEO reporting guide](https://searchengineland.com/seo-reporting-tracking-guide-390175); [Ahrefs: SEO reporting](https://ahrefs.com/blog/pt/seo-reporting/) (via search summary)
- Rankings shift continuously as search engines change. — [AgencyAnalytics: Search engine ranking reports (Jul 2026)](https://agencyanalytics.com/blog/search-engine-ranking-reports) (via search summary)

### Inferences
- Suggested lifecycle states for each tracked keyword:
  - **Active-target**: mapped page, being worked.
  - **Won/Defend**: top 3 for ~3+ months. Keep tracking, but don't treat it as a new-content target.
  - **Watch**: ranking but low priority.
  - **Retire**: meets one of the triggers below.
- Retire triggers:
  - zero volume and no impressions in GSC for 6–12 months;
  - service or location dropped by the client;
  - irrelevant intent (the SERP shows informational or other-industry results);
  - superseded by a SERP-overlapping variant already tracked.
- Winners should stay tracked. Dropping them inflates the visible problem set, hides regressions, and removes the client's proof of value. (The ARI guide supports keeping a "positive reporting experience"; the specific "3 months at #1" threshold is my inference, not a sourced standard.)
- To avoid moving the goalposts:
  - (a) freeze a baseline cohort at onboarding and always report it, with retired keywords shown as "retired (reason, date)" rather than silently deleted;
  - (b) add replacements as a new dated cohort with its own baseline;
  - (c) log every add, retire and swap with a reason;
  - (d) report average position and visibility per cohort, so additions don't distort trend lines.
  This is synthesized practice. I found no tool documentation explicitly describing cohort-based keyword-set change handling.
- Prefer deactivate/archive over delete wherever the tool allows, to keep historical data (seoClarity's ripple-delete behavior shows the risk).

### Gaps
- I found no authoritative or agency-published standard for disclosing keyword swaps to clients or for preserving trend continuity when the keyword set changes. Advanced Web Ranking's help article on keyword-change reports (Dec 2026) does not address added or removed keywords.
- The ARI guide could only be read through a search snippet (login-gated).
- I found no source that sets a specific threshold, such as "#1 for N months → stop tracking."

---

## 5. Same keyword across multiple clients in the same niche or city (agency conflict of interest)

### Takeaway
There is no regulatory standard. Practitioner norms range from strict exclusivity (one client per industry per city) through caps (two per city, often on opposite sides of a metro, or two on smaller packages) to disclose-and-consent, with exclusivity sold as a paid add-on. A common line: don't actively rank two clients for the same keyword in the same local pack. Most primary practitioner discussion found is old **[OLDER, 2014]**, though the norms still appear in later agency content.

### Cited Findings
- **[OLDER, Mar 2014]** Local Search Forum "Conflict of Interest" thread:
  - Linda Buquet allowed one dentist per city, or two in large metros if on opposite sides of town. She "could not in good conscience have 2 clients competing in the same 7 pack."
  - Colan Nielsen (now Sterling Sky): a maximum of two clients per industry per city.
  - JoshuaMackens and billbean: one company per industry per city, and clients are told this is part of what they pay for.
  - Greg Schueler: exclusivity on the full marketing package, two per city on smaller packages, no limit for web-design-only.
  - Kristen: many clients in similar niches with different focuses, but "would not rank two clients for the same keyword."
  - valesence: non-compete limited to the same market and same industry (a Dallas plumber excludes other Dallas plumbers, not other trades or cities).
  — [Local Search Forum: Conflict of Interest](https://localsearchforum.com/threads/conflict-of-interest.48020/)
- Another Local Search Forum thread: "2 clients competing is a conflict of interests; 3+ clients competing is a specialism." Some posters say there's no conflict unless a contract says so. Common advice is to tell existing clients and ask before taking a competitor, and to offer exclusivity as a paid option. — [Local Search Forum: How do you tackle multiple clients in one industry](https://localsearchforum.com/threads/how-do-you-tackle-multiple-clients-in-one-industry.46855/post-108220) (via search summary; date not verified)
- Moz Q&A poster: same-niche clients value the same keywords, so the agency ends up competing with itself. A departing client leaves the remaining one with an unfair advantage, because the agency knows the strategy. — [Moz Q&A](https://mozdev.nodebb.com/community/q/post/236332) (via search summary)
- Agencies disclosing up front when they already represent a competitor, and buyers' right to know the conflict policy before signing. — [Sakas & Company: Client conflicts](https://sakasandcompany.com/client-conflicts/); [The Admin Bar](https://theadminbar.com/how-do-you-manage-clients-who-are-in-the-same-industry) (via search summary)
- **[OLDER]** Search Engine Roundtable poll on working with competitive clients. — [SERoundtable](https://www.seroundtable.com/seo-exclusivity-14215.html) (not fetched)

### Inferences
- Platform guardrail implied by the norms:
  - Flag when two or more clients of the agency track the same keyword in the same location (same keyword + same geo + same device).
  - Require an explicit policy choice per niche/city: exclusive, capped, or disclosed.
  - Don't assign the same commercial keyword + city as an active content target for two competing clients.
- Overlap on informational or supporting keywords (e.g., "how much does roof replacement cost") is less contentious than overlap on "[service] [city]" money terms and local-pack terms. This is inference; sources only discuss the 7-pack/same-keyword case explicitly.
- Geography matters for local packs. Clients on opposite sides of a large metro may not compete in proximity-driven map results (Buquet's metro exception). Organic city-level terms can still overlap.

### Gaps
- I found no recent (2024–2026) authoritative survey or Search Engine Land/SEJ article on agency exclusivity norms. The evidence is forum posts (mostly 2014) and agency blogs.
- No legal or regulatory guidance. Contract terms (non-competes, exclusivity radius) vary and were not researched.
