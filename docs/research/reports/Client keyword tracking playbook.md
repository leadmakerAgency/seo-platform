# Track fewer keywords, grow them by milestones

For a typical local client of ours, such as a single-office US insurance agency, the evidence points to **about 15–30 core "money" keywords**. That fits the platform's default cap of 20 for a starter client. Raise the cap to 25–40 for bigger packages, and plan per location for multi-office clients. **No published agency adds a fixed batch of keywords every month** (for example, 20 more in month two). Real teams grow the list when something happens: a new service or city page goes live, Search Console shows a new query with real impressions, or a quarterly review finds dead terms to drop. Each keyword should have **one home page on the client's site**. If a keyword already has a page, the next article should improve that page or answer a different question and link back to it, not compete with it. Retire a keyword when the client drops the service, when the keyword has no searches and no impressions for many months, or when a near-identical keyword is already tracked. Keep the winners. Weekly mobile checks match what the industry does. The big settings fix for local clients is to **switch Google Maps on** for the home location, because new locations start with it off. On deliverables, the platform's defaults of **20 backlinks and 8 articles a month are well above what experts suggest for a small local business**. Google posts (8) and review requests (30) are about right for a mid-size package. Monthly reports should open with calls, leads and Google Business Profile actions, not with how many keywords we track. The evidence is mostly agency price pages, tool-vendor blogs and practitioner surveys, not controlled studies. We found nothing specific to the Philippines or South Africa beyond search-engine market share. The guide at the end turns all of this into steps the team can follow in Shockwave today.

> **How to read this report.** Each section has a "What the sources say" part (cited) and a "What we recommend" part (our judgement, built from the sources and the platform's code). Where evidence is thin, it says so. Platform facts come from the code and migrations as of 2026-12-13. Live values in the database (each client's actual cap, the agency budget) were not checked.

## Real agencies track 10–40 core terms for a local business, not hundreds

### What the sources say

Nobody publishes a standard number. Agency price lists cluster in three bands. ProfileTree's local packages track **10–15 keywords at Starter (£400–600/mo) and 25–40 at Growth (£700–1,200/mo)**, with no fixed count at Full-Service ([ProfileTree](https://profiletree.com/local-seo-packages/)). One provider sells "up to 20 keywords and two locations" from $250/mo ([FitSmallBusiness](https://fitsmallbusiness.com/best-local-seo-services/)). In a roundup of 30 SEOs, one practitioner said a **25-keyword entry package "usually suits local businesses"**, with 50 or 100 on higher tiers. Others start with 10, cap at 21, or track about 50 per targeted location ([Nozzle](https://nozzle.io/blog/30-seos-share-how-many-keywords-they-track-ranking-positions-for-per-website)). BrightLocal's practitioner guide recommends "a focused list of ~10–30 keywords" for a local client ([BrightLocal](https://www.brightlocal.com/learn/what-should-i-do-in-my-first-6-months-with-a-local-seo-client/)).

A useful reality check comes from insurance agencies. Sterling Sky looked at Search Console for two insurance-agency websites and found clicks from **only 169 and 163 different search phrases over a whole year**. Joy Hawkins used that to argue that tracking "everything" is pointless, and her team tracks the most-searched terms ([Sterling Sky](https://www.sterlingsky.ca/local-rank-tracking/)). Some teams size the list from the website instead: **one to four keywords per target page**, so a 9-page site lands at roughly 22 tracked keywords ([Wallaroo Media / Portent](https://wallaroomedia.com/how-many-keywords-should-you-track-for-seo/)). That works because one good page ranks for far more than its main phrase. In Ahrefs' study, the median #1 page also ranked top-10 for **about 400 other keywords** ([Ahrefs](https://ahrefs.com/fr/blog/also-rank-for-study/)). The tracked list is a sample, not the whole picture.

For multi-location businesses the unit is per location. Whitespark's example is a plumber in 3 cities with 10 keywords per city, or 30 "location keywords" ([Whitespark](https://whitespark.ca/local-rank-tracker/?popup=false)). Whitespark also suggests tracking broad terms ("plumber") in every location, and city-named terms ("Chicago plumber") only in that city.

**Evidence check:** the practitioner roundup dates from 2021–2023. Some package numbers came from search snippets. We found no keyword counts specific to insurance agencies, the Philippines or South Africa.

### What we recommend

Use the platform's default of 20 for a starter single-location client. Raise it to 25–40 for a growth package, and to 40–60 (or 20–30 per real office) for full-service or multi-location clients. In Shockwave the cap is one field, Overview → Edit details → "Keywords tracked" (`keywords_target`, 0–500). It counts keywords, not keyword × location ([platform plan](../../../docs/plans/rankings-countries/00-plan.md); [edit-client-dialog.tsx](../../../src/features/overview/components/edit-client-dialog.tsx)). Build the list from the client's revenue services. For a US insurance agency with 4–6 lines (auto, home, life, commercial, renters, business), take 1–2 main phrases per line plus "[line] insurance [city]". Add 1–3 brand searches and the Search Console queries that already get impressions. That usually lands at 15–30. Keyword tracking is cheap in Shockwave, roughly **$0.96 a month for 20 keywords on all three engines in one location** (our arithmetic from the code's prices in [constants.ts](../../../src/features/rankings/constants.ts)). So the cap is about focus, not cost.

## Nobody adds 20 keywords a month; lists grow when pages go live

### What the sources say

A targeted search found **no published package that adds a fixed number of keywords per month**. Packages have fixed caps per tier, plus paid add-ons such as "additional keyword groups" ([Agency Platform PDF](https://www.agencyplatform.com/wp-content/themes/agencyplatform/pdf/national-seo-packages.pdf)). Practitioners describe growth tied to milestones. One adds 5–10 new terms only once the first 10 are "dominated". Another adds about one focus keyword plus three long-tails for each new post. A third adds keywords the site starts ranking for, and several review the list every three months ([Nozzle](https://nozzle.io/blog/30-seos-share-how-many-keywords-they-track-ranking-positions-for-per-website)). Pruning is part of the job too. One agency cut a client's list from 1,400+ to about 900 "for more accurate insights" ([AccuRanker](https://www.accuranker.com/cases/seo-sherpa-2/)).

Respected local practitioners treat the keyword count as a working tool, not something to sell. Sterling Sky says ranking reports "should not be something that is used when reporting monthly to clients" and measures leads instead ([Sterling Sky](https://www.sterlingsky.ca/local-rank-tracking/)). Portent advises clients to "focus on more meaningful metrics besides the humble keyword ranking" ([Wallaroo Media / Portent](https://wallaroomedia.com/how-many-keywords-should-you-track-for-seo/)).

### What we recommend

Do not add 20 new keywords every month. That inflates the "keywords ranking" number without proving anything, and the platform's cap would force a raise every month anyway. Treat the list as a fixed-size core set that you refine. Add keywords only when one of four things happens. A new service or city page goes live: add 1 main phrase plus 1–2 variants for it. A Search Console query on a money service shows real impressions. The client adds a service or a city. Or the quarterly review frees up a slot. The platform is built for this. The cap counts only active keywords, so **replacing never needs a bigger cap, but adding does** ([0026_rankings_functions.sql](../../../supabase/migrations/0026_rankings_functions.sql)). Keywords are also not a monthly deliverable in Shockwave. `keywords_target` is a tracking limit, and the monthly plan counts only backlinks, articles, Google posts, review requests and AI fixes ([0018_overview_kinds.sql](../../../supabase/migrations/0018_overview_kinds.sql)). Keep it that way when talking to clients.

## One keyword, one page: reuse means support, not repetition

This section answers two questions: whether to use a keyword more than once, and when to replace or retire one.

### What the sources say about mapping and "cannibalization"

The standard is **one main keyword (really one search intent) per page**, plus secondary variants. Ahrefs says to "pick just one primary keyword and enough secondary keywords to cover a given topic in full", and notes that Google treats close variants, synonyms and misspellings as the same search ([Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)). Rank-tracking platforms such as Conductor store a **preferred URL for each tracked keyword**, check each cycle whether that page is the one ranking, and start tracking a new keyword before its content is written ([Conductor](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)). For service-area businesses, Whitespark (Dec 2025) advises city pages plus service pages that "link them heavily in both directions", rather than a page for every service × city combination ([Whitespark](https://whitespark.ca/guides/guide-to-the-perfect-service-area-landing-page/)). Google's spam policy names "pages targeted at specific regions or cities that funnel users to one page" as doorway abuse ([Google Search Central](https://developers.google.com/search/docs/essentials/spam-policies)).

"Cannibalization" means two of the client's own pages competing for the same search. Google's John Mueller (Sept 2025) said it is "not really 'cannibalization' if it's theoretical". Several pages showing up "doesn't seem problematic to me just because it's 'more than 1'" ([Search Engine Journal](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)). Ahrefs agrees it is a real problem only when the pages share the same intent and merging would gain more than it loses. Its preferred fix is to **merge the weaker page into the stronger one with a 301 redirect** and update internal links. Canonical tags, de-optimizing and noindex are not recommended ([Ahrefs](https://ahrefs.com/blog/keyword-cannibalization/)). A blog post and a service page can share a head term when one is informational ("what does renters insurance cover") and the other is commercial ("renters insurance Phoenix"). The warning sign is a blog post outranking the service page for a buying search ([Smartsites](https://www.smartsites.com/blog/keyword-cannibalization-in-seo-how-to-find-and-fix-it/)).

**No source endorses giving an already-targeted keyword a second page with the same intent.** The rule below combines mapping and cannibalization guidance. We found no agency rulebook that states it word for word.

### What the sources say about retiring and replacing

Conductor flags keywords for removal when they have "zero search volume or no ranking in the past 6-12 months" ([Conductor](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)). SEJ notes that some keywords have no business value even at #1 ([SEJ](https://www.searchenginejournal.com/rank-tracking/473939/)). One agency guide warns against deleting every zero-volume long-tail term, because the client should keep a positive reporting experience ([ARI wiki](https://arinet.atlassian.net/wiki/x/EgBLEAE), seen only as a snippet). The first recorded positions are the baseline that progress is measured against ([SEOptimer](https://www.seoptimer.com/blog/how-to-track-seo-progress/)). The sources disagree on cutting zero-volume local terms. Semrush says remove terms with no local volume ([Semrush](https://www.semrush.com/blog/local-keyword-research)). Others say low-volume local terms still bring leads ([BKA Content](https://bkacontent.com/how-to-find-keywords-for-local-seo/)). City-level search volume is often simply missing in tools ([Ahrefs](https://ahrefs.com/ja/blog/local-keyword-research/)). SEO also takes time: **3–6 months for measurable results, 6–12 in competitive industries** ([Search Engine Land](https://searchengineland.com/guide/how-long-does-seo-take-to-work)).

**Evidence check:** no source sets a "#1 for N months, then stop tracking" rule, and none sets a standard for telling clients about swaps.

### What the platform does today

Shockwave **cannot assign a target page to a keyword**. It records whichever client page ranks best each week, shown as the "Ranking page" column. It has **no cannibalization check**. The only duplicate guards are one phrase per client and a "weak" flag when two tracked keywords are really the same search ([0025_rankings.sql](../../../supabase/migrations/0025_rankings.sql); [scoring.ts](../../../src/features/rankings/scoring.ts)). Articles and content-plan ideas can be linked to a tracked keyword, which is the closest thing to an intended page ([0059_content.sql](../../../supabase/migrations/0059_content.sql)).

The platform marks a keyword **weak** in any of these cases:
- fewer than 10 local searches a month;
- informational intent;
- not in the top 100 after 8 or more weekly checks while difficulty is over 40;
- the same search as a bigger tracked keyword;
- a score under 35.

A swap is suggested only when an untracked keyword on the same topic scores **at least 15 points higher**, and a person must click Replace. A keyword the Ranking now scan judges "Keep" is never flagged weak or swapped ([scoring.ts](../../../src/features/rankings/scoring.ts); [CLAUDE.md](../../../CLAUDE.md)). The Overview's "since the start" compares only keywords present at both the baseline and the latest check, so **"swapping keywords can't fake progress"**. Each swap also shrinks the set being compared ([architecture.md](../../../docs/architecture.md)).

### What we recommend

Two cautions about the weak flags. First, the "8 weekly checks" rule is much faster than Conductor's 6–12 months and the 3–6 month timeline for results. Don't swap a money keyword for "not ranking" before about month 4–6, and only once its page has actually been worked on. Second, the "fewer than 10 searches" rule can flag real money terms whose city volume the tool can't see. Keep those terms if they match a revenue service and show impressions in Search Console. The full rule set is in Part D of the guide.

## Weekly mobile checks fit practice, but Maps must be switched on

### What the sources say

The working default across the industry is **weekly checks, rolled into a monthly report**. Daily checks are for short windows: after a site migration, a new or changed Business Profile, a spam fight, or in very competitive niches. Local Falcon calls daily scans "rarely needed" ([Local Falcon](https://www.localfalcon.com/blog/what-you-should-know-about-choosing-scan-settings-in-local-falcon)). Conductor recommends **smartphone rankings from specific locations** as the main measure for local businesses ([Conductor](https://www.conductor.com/docs/platform/learning-center/library/keyword-tracking-best-practices/)).

Google dominates all three of our markets. On StatCounter for Nov 2026:

| Market | Google | Bing |
|---|---|---|
| US | 84.6% | 10.3% |
| Philippines | 92.8% | 4.9% |
| South Africa | 93.5% | 5.6% |

([StatCounter US](https://gs.statcounter.com/search-engine-market-share/all/united-states-of-america); [StatCounter Philippines](https://gs.statcounter.com/search-engine-market-share/all/philippines); [StatCounter South Africa](https://gs.statcounter.com/search-engine-market-share/all/south-africa)). The US Bing figure swings between roughly 5% and 10% depending on the month and filter ([Statista](https://statista.com/statistics/1383614/bing-search-engine-market-share-united-states)). Microsoft relaunched Bing Places in Oct 2025, and it feeds Bing Maps and Copilot local answers ([Bing blog](https://blogs.bing.com/search/October-2025/Introducing-the-New-Bing-Places-for-Business-Built-for-Business-Owners,-Powered-by-Research)).

For the Google Maps "3-pack", the location of the searcher matters a lot. Rankings "can be quite different with even a small amount of distance" ([Local Falcon KB](https://www.localfalcon.com/knowledge-base/kb8-why-are-the-results-a-bit-different-than-some-other-rank-trackers)). That is why local agencies use **geo-grids**: the same Maps search run from a grid of points around the business (7×7 to 13×13, with 11×11 the most popular in Local Falcon). The result is reported as average position and "Share of Local Voice", the percentage of grid points where the business is in the top 3 ([Local Falcon](https://www.localfalcon.com/answers/46-whats-the-best-grid-size-for-map-scans)). Grids are the real cost driver. Local Falcon's own agency example assumes **about 8 keywords per client** on a monthly 7×7 grid ([Local Falcon](https://www.localfalcon.com/answers/92-how-many-credits-will-i-need-for-local-falcon)).

For AI search, agencies by late 2026 track a **fixed set of 25–50 mostly unbranded prompts per client**. The engines and location are locked and the prompts frozen. Results are reported monthly, engine by engine, as mention rate, position in the answer, sentiment and citation share ([AgencyAnalytics](https://agencyanalytics.com/blog/ai-search-visibility)). BrightLocal's new local AI tracker checks each location twice a month with up to 20 prompts ([BrightLocal](https://www.brightlocal.com/blog/new-local-ai-visibility-tracker/)). In BrightLocal's 2026 survey, 45% of US consumers said they use ChatGPT or similar tools for local recommendations ([BrightLocal LCRS](https://www.brightlocal.com/research/local-consumer-review-survey/)).

### How the platform compares

Shockwave checks every tracked keyword **weekly, on mobile**, from each search location: Google organic (top 100), Google Maps (top 20) and Bing (top 100). Each client gets one fixed weekday at 02:00 Phoenix time ([tracker.ts](../../../src/features/rankings/tracker.ts); [setup.ts](../../../src/features/rankings/setup.ts)). That matches industry practice. The gaps are elsewhere.

**New locations start with Google and Bing only, so Maps must be ticked by hand** ([0091_rank_markets.sql](../../../supabase/migrations/0091_rank_markets.sql)). The Add keywords dialog still says each keyword is checked on "Google, Maps and Bing" ([keyword-dialogs.tsx](../../../src/features/rankings/components/keyword-dialogs.tsx)). That is only true where Maps is ticked.

**The client's address is never used.** Someone must add a home location in Rankings → Settings ([architecture.md](../../../docs/architecture.md)). Each client can have a home location plus up to 9 more, and each keyword can be switched on or off per location. That supports Whitespark's "broad terms everywhere, city terms only in their city" pattern.

**There is no geo-grid.** The product plan proposed one for the top 5 keywords monthly, but it was never built ([product-plan.md](../../../docs/product-plan.md)).

**AI Visibility already matches agency practice.** It runs up to 50 questions on six engines, weekly by default, and has its own country and place settings ([architecture.md](../../../docs/architecture.md)).

### What we recommend

- **Bing:** keep it on for US clients. Turning it off is a reasonable money-saver for Philippine and South African clients, since Bing is roughly 5% there and costs nearly as much per lookup as Google ($0.0045 vs $0.006).
- **"Check now":** use it only after a fix, a launch or a Business Profile change. It is limited to once a day per client.

## Twenty backlinks and eight articles a month outrun expert advice

### What the sources say

Published packages differ, but the pattern is clear:

- **Starter tiers:** Business Profile management, 2–4 Google posts a month and citations, with no content or link building.
- **Growth tiers:** 4–8 posts, review management and sometimes one article a month.
- **Full-service tiers:** 1–2 local content pieces a month, link building and review campaigns ([ProfileTree](https://profiletree.com/local-seo-packages/)).

BrightLocal's own $1,299-per-location managed service includes 5 pages a month and "press release and link building once a month" ([BrightLocal](https://www.brightlocal.com/learn/local-seo/management/local-seo-services/)). Citations (directory listings) are a setup job that is mostly done early: 10–15 new citations "over the first 3 months" at Starter, 20–30 at Growth ([ProfileTree](https://profiletree.com/local-seo-packages/)).

On links, BrightLocal's July 2025 expert survey found needs ranging from **"a couple per year" in non-competitive niches to 6–12 a month in hyper-competitive fields like personal-injury law**, at roughly $100–1,000 per link. David Mihm summed it up: "it's not about volume, it's about quality, particularly for local businesses" ([BrightLocal](https://www.brightlocal.com/research/expert-local-business-link-building/)). Google's link spam policy names keyword-anchor links in guest posts and press releases, and "low-quality directory or bookmark site links" ([Google Search Central](https://developers.google.com/search/docs/essentials/spam-policies)).

On content, Google's helpful-content guidance lists "producing lots of content on many different topics in hopes that some of it might perform well" and "extensive automation" as warning signs ([Google](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)). Since March 2024, scaled content abuse covers mass-produced low-value pages however they are made ([Google Search Central blog](https://developers.google.com/search/blog/2024/03/core-update-spam-policies)). Google says AI content must be fact-checked and reviewed by a person ([Google](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content)).

Reviews carry heavy weight. High ratings, review count and review recency rank near the top of the 2026 Local Search Ranking Factors survey ([Whitespark](https://whitespark.ca/local-search-ranking-factors/)). Google posts showed no direct ranking effect in an older Sterling Sky test, so treat them as engagement work ([Sterling Sky](https://www.sterlingsky.ca/do-google-posts-impact-ranking/)).

The usual order of work is:
- **Month 1:** discovery, access, goals, audit, rank tracking and a baseline.
- **Months 2–5:** fixes, Business Profile work, keyword research and a focused 10–30 keyword list, citations, posts and reviews.
- **Month 6:** a value review. Link building "never ends."

([BrightLocal](https://www.brightlocal.com/learn/what-should-i-do-in-my-first-6-months-with-a-local-seo-client/)).

**Evidence check:** no survey benchmarks deliverable counts per tier. We found no numbers for review requests, AI fixes, or packages specific to insurance agencies.

### How the platform defaults compare

| Monthly target (platform default) | What sources suggest | Verdict |
|---|---|---|
| Backlinks **20** | Earned local links: a couple a year to 6–12/month in the most competitive niches. Citations: 10–30 total, mostly in months 1–3 | **High** for a small local business, unless most of them are first-quarter citations |
| Articles **8** | 0–1 (Starter), 1–2 (Growth), up to ~5 pages (premium managed). Google warns against volume for its own sake | **High** for small clients. Reasonable only for a full-service client with real local inputs and human review |
| Google posts **8** | 2–4 (Starter), 4–8 (Growth); some agencies post weekly | **About right** for Growth; high for Starter |
| Review requests **30** | No sourced number; reviews weigh heavily | **Depends on customer volume.** Fine for a busy agency, too high for a small contractor |
| AI fixes **8** | No benchmark found | **Unknown.** Keep, but evidence is thin |
| Keywords tracked **20** (a cap, not a quota) | 10–15 / 25–40 by tier; ~10–30 for local | **About right** for Starter |

The package label (SEO / GEO / SEO + GEO / Custom) does not set any targets. The team sets them by hand ([overview constants](../../../src/features/overview/constants.ts)).

## Reports should lead with calls and leads, not rank counts

### What the sources say

Good monthly local reports open with **business results**: tracked calls and forms, then Business Profile actions (calls, directions, website clicks). Visibility comes next (Search Console clicks, map-pack and rank trends), then reviews and work done, with year-on-year comparisons ([AgencyAnalytics](https://agencyanalytics.com/blog/local-seo-reports)). A "Planned / Completed / Notes" table makes late or missed items visible, and the next month's plan lists owners and anything needed from the client ([Tenet](https://www.wearetenet.com/blog/seo-client-reports)). Clients "rarely want to see all of the tracked keyword rankings" ([Search Engine Land](https://searchengineland.com/seo-reporting-tracking-guide-390175)). Google's own help page notes that Business Profile "Calls" counts only taps on the call button, and that the data mixes organic and Ads ([Google Business Profile Help](https://support.google.com/business/answer/9918094?hl=en)). Review recency (44%) and star rating (42%) are what consumers weigh most ([BrightLocal LCRS](https://www.brightlocal.com/research/local-consumer-review-survey/)).

### How the platform compares

Shockwave's monthly report is a frozen snapshot with these sections: summary, rankings per location, Business Profile, AI, traffic (Search Console), backlinks, content, social, reviews, work log and next month. Claude writes the summary and a manager approves it before it goes out as a LeadMaker-branded PDF and email. The rankings figures are keywords tracked, Google top 3 and top 10, average position at the start and end of the month, and map-pack top 3 ([architecture.md](../../../docs/architecture.md); [figures.ts](../../../src/features/reports/figures.ts)). The Overview already shows target, done and "Needs a look" for each deliverable ([overview plan](../../../docs/plans/overview.md)). We found no confirmed lead or call-tracking data in the report. Whether GA4 is read anywhere was not confirmed.

### What we recommend

Edit the approved summary so it opens with calls, leads and Business Profile actions, then reviews, then rankings. Don't headline "keywords tracked". Name every keyword swap in the summary, with the reason. Set expectations at onboarding: measurable change at 3–6 months, longer in competitive cities.

---

## Operating guide for our team

Everything below is **our recommendation**. Each step names the Shockwave screen or setting it uses.

### A. Recommended settings for each new client

| Setting | Where in Shockwave | Recommended value |
|---|---|---|
| Keywords tracked (cap) | Overview → Edit details | Use the package table in Part B. Default 20 is fine for Starter |
| Home location | Rankings → Settings → "Where we search from" | The city the client serves most. Required: without it, no checks, research or scan data |
| Extra locations | Same card (up to 9 more) | US service-area clients: add 2–5 key towns they want customers from. Multi-office: one per office. Each one multiplies cost |
| Engines on home location | Location card | **Google + Google Maps** always for local clients. Add **Bing** for US clients. Bing optional (off to save budget) for Philippine and South African clients |
| Maps on extra locations | Location card | On only where the business actually serves walk-in or nearby customers |
| Which keywords run where | Add keywords dialog / per-keyword locations | Broad terms ("car insurance") in every location. City-named terms ("car insurance Tempe") only in that city |
| Topic and negative terms | Rankings → Settings → "What counts as relevant" | Check the auto topic terms match the services. Keep the default negatives (jobs, salary, DIY, free, course, license…). For insurance, consider adding "license" and "exam" if agent-licensing searches appear |
| Business on Google Maps | Rankings → Settings | Confirm the listing it matched is the right one after the first check |
| Check weekday | Rankings → Settings → "When we check" | Leave the default unless you want reports to line up with a specific day |
| Monthly targets | Overview → Edit details | Use Part E, not the raw defaults |
| AI Visibility | AI Visibility setup card | 20–30 fixed questions, client's country and city; don't rewrite them monthly |
| Connections | Onboarding link (Zernio) | Google Business Profile and Search Console first; both feed the Ranking now scan |
| DataForSEO budget (admins) | Rankings → Settings → "DataForSEO budget" | The default $75 is shared by **all** clients. Weekly checks alone cost about $1 per 20-keyword client per location. Research is up to $2 more (4 × $0.50). Plan roughly $3–4 per active client per month and watch /costs. This is our arithmetic; scan and AI costs come on top |

### B. Recommended keyword counts by package

| Package | Tracked keywords | Typical make-up | Locations |
|---|---|---|---|
| Starter (one office, Business Profile focus) | **15–20** | 1–2 phrases per main service + "[service] [city]" for the main city + 1–3 brand | Home only, or home + 1–2 towns |
| Growth | **25–40** | Starter set + one phrase per service or city page + top Search Console money queries | Home + 2–5 towns |
| Full-service / competitive metro / multi-office | **40–60**, or **20–30 per real office** | Growth set + supporting-page terms; city terms switched on only in their city | One per office or key area (max 10) |

For a single-office US insurance agency, 20–25 is a good start: auto, home, life, commercial and renters, each with a city variant, plus brand. For national lead-gen sites (not our usual client) sources size lists by page count, often in the hundreds. Raise the cap rather than force them into 20.

### C. Month-by-month playbook for a new client

**Onboarding (week 1)**
1. Add client. Set the package label and **change the monthly targets** in Edit details to match the package (Part E). Set "Keywords tracked" from Part B.
2. Send the onboarding link. Get Google Business Profile and Search Console connected through Zernio, plus the website. Connecting either one triggers a Ranking now scan automatically.
3. Rankings → Settings: add the **home location**, tick **Google Maps**, decide on Bing (Part A), and add any service towns. *(See Part G item 1: confirm the Add location button appears for a brand-new client.)*
4. Check the topic and negative terms.
5. Remember that nothing adds keywords automatically. An empty Keywords page means nobody has done step 6 yet.

**Month 1: baseline and the core list**
6. Open **Ranking now**. Start with the verdicts on money services:
   - "Quick win" (position 11–20 with demand): track most of these.
   - "Keep": track the ones on revenue services.
   - "Brand": track only 1–3.

   **Don't use "Track all Keep" blindly**, because it can fill the cap with brand and off-topic terms.
7. Run **Find better keywords** once for the home location ($0.50, 1 of 4 runs this month). Fill the remaining slots with high-scoring buying or comparing keywords for each revenue service.
8. Fill the list to the cap from Part B. Write down, outside the platform, the **one intended page for each keyword** as its **target page**: Rankings → Keywords → open the keyword → Set target page. (Added to the platform on 16 December 2026; no sheet needed.)
9. Let the first check finish (minutes for new keywords, then weekly). The Overview's "since the start" baseline is the first full check, so get the core list right in month 1 and **avoid swapping during months 1–3**.
10. Deliverables this month: audit fixes, Business Profile clean-up, citations started, the first Google posts, review requests switched on. Content and earned links: 0–2 items.

**Months 2–3: build pages for the keywords**
11. Use the content plan board. Link each article or page idea to a tracked keyword, in this order:
    1. Missing money pages: a tracked buying keyword with no page.
    2. Improvements to pages stuck at positions 4–20.
    3. Supporting articles that answer a different question and link to the money page.
12. Before an article uses a tracked keyword as its focus keyword, check the Keywords table's **"Ranking page"** column and your sheet. If the keyword already has a page, apply Part D rule 3.
13. When a new page goes live, add 1 main phrase plus 1–2 variants for it (raise the cap if needed). This is the only routine reason to grow the list.
14. Citations: front-load them here. They count as "backlinks" in Shockwave if logged through Manual search.
15. Do not act on "weak" flags that say "not ranking after 8 checks" yet. It's too early.

**Ongoing (month 4 onward)**
16. **Weekly:** nothing to do. Checks run on their own. React to the "3 or more keywords dropped out of the top 10" alert, and to failed-check alerts.
17. **Monthly:**
    - Review the Overview deliverable bars (behind = "Needs a look").
    - Look at the monthly Ranking now scan for new Quick wins.
    - Use 1 Find better keywords run if you are considering swaps.
    - Watch the "Ranking page" column for flips between two pages (Part D rule 5).
    - Edit and approve the monthly report (Part F).
18. **Quarterly keyword review**, about months 4, 7 and 10:
    - Apply the retire rules (Part D rule 6).
    - Replace with the platform's suggested swaps only where they pass Part D.
    - Keep swaps to a small share of the list, roughly 10–20% a quarter, so the baseline stays meaningful. This limit is our own rule; no source sets one.
19. **Month 6:** a value review with the client against the month-1 baseline. Agree the next phase, which may mean raising the package and the cap.
20. **"Check now"** only after a site launch, a migration or a Business Profile name, category or address change. It is limited to once a day; don't use it routinely.

### D. Keyword reuse and lifecycle rules

1. **Track a phrase once.** The platform already refuses duplicates. If two tracked keywords are flagged as "the same search", keep the one with more searches.
2. **One keyword, one intended page.** Close variants ("car insurance Tempe" / "auto insurance Tempe") belong to the same page.
3. **If a keyword already has a page, don't build a second page or article aimed at the same search.** Do one of two things instead. Improve the existing page: refresh it and add local proof, FAQs and internal links. Or write a supporting article on a **different question** ("does renters insurance cover theft from a car") and link it to the money page. Give the article its own focus keyword.
4. **Repeating a keyword in other work is fine where it isn't a page.** Google posts can name the same service and city again and again. For backlinks, vary the anchor text: Google's spam policy targets keyword-stuffed anchors in guest posts and press releases.
5. **Watch for real cannibalization.** It is a problem only when the "Ranking page" for one keyword flips between two client pages across weekly checks, or a blog post outranks the service page on a buying search. Fix it in this order:
   1. Point internal links at the right page.
   2. Rewrite the blog post around its informational question.
   3. If the two pages really duplicate each other, merge them and 301-redirect the weaker one. On WordPress sites with the LeadMaker Connector, On-page SEO has Redirects.

   Two pages showing up with no harm: just watch.
6. **Retire** (archive with a reason) when any of these is true:
   - the client stopped offering the service or serving the city;
   - no searches *and* no Search Console impressions for roughly 6+ months;
   - the search results show the wrong intent (job seekers, DIY, another industry);
   - a near-identical tracked keyword covers it.

   Archive rather than delete, so history is kept. The platform does this automatically.
7. **Replace** only when the keyword fails rule 6, or has been worked on for 4–6+ months with no movement, *and* the suggested swap is on the same service. Don't accept a swap just because it scores higher if the old keyword is a core service term the client cares about.
8. **Keep winners.** Never retire a top-3 keyword to make room. The platform protects "Keep" keywords; treat "Quick win" keywords the same way, since the Replace dialog warns on both.
9. **Low-volume money terms can stay** even when flagged weak for "fewer than 10 searches", if they match a revenue service and show impressions or leads. City-level volume is often missing.
10. **Tell the client.** List every add, retire and swap with its reason in the month's report summary.
11. **Clients in the same niche and city:** if two of our clients compete in the same city, don't make the same "[service] [city]" term an active target for both. Agree a policy (exclusive, capped or disclosed). Forum norms range from one client per industry per city to two on opposite sides of a big metro ([Local Search Forum](https://localsearchforum.com/threads/conflict-of-interest.48020/), 2014). The platform has no warning for this.

### E. Monthly targets: what to set instead of the defaults

| Target | Platform default | Starter | Growth | Full-service / competitive |
|---|---|---|---|---|
| Backlinks (includes citations) | 20 | Months 1–3: 10–15 (mostly citations). Then 2–4 | Months 1–3: 15–20. Then 4–6 | 6–12 earned local links (competitive metros, e.g. insurance in a big city) |
| Articles / pages | 8 | 1–2 | 2–4 | 4–8, each with human fact-check and local detail |
| Google posts | 8 | 4 | 8 | 8–12 |
| Review requests | 30 | About the number of customers served a month (10–30) | 30 | 30+ |
| AI fixes | 8 | 4 | 8 | 8+ |
| Keywords tracked (cap) | 20 | 15–20 | 25–40 | 40–60 |

These are our proposals, built from the ranges above. Change the current month and future targets in Edit details. Editing affects only the current month and future months, never past ones.

### F. Monthly report routine

1. Let the report build (automatic for last month) or click Make report.
2. Rewrite the Claude summary so the first paragraph covers calls and leads (if the client tracks them), Business Profile calls, directions and website clicks, and new reviews and rating.
3. Then cover rankings: top 3 and top 10 counts, map-pack top 3, and the like-for-like "since the start" trend. Don't headline "keywords tracked".
4. Add a short "keyword changes" line listing swaps and retirements with reasons.
5. Check that the work log matches the Overview bars. Explain anything marked short.
6. For AI visibility, report mention rate per engine as a direction of travel, not a "rank".
7. Approve and send.

### G. Two things to check in the running app before rolling this out

1. **Can a brand-new client add its first location?** In the Locations card code, the Add location dialog appears only when a home location already exists (`locations-card.tsx`, lines 134–141). The clean-up plan says the first location added should become home. Since the address no longer creates a home automatically, a new client may have no way to add one from that card ([locations-card.tsx](../../../src/features/rankings/components/locations-card.tsx); [08-clean-up.md](../../../docs/plans/rankings-countries/08-clean-up.md)). Test with a new client before the team relies on step 3 above.
2. **Do existing clients' home locations have Google Maps ticked?** When locations were introduced, existing clients copied their old engine setting, which included Maps by default. New locations default to Google and Bing only. Open each local client's Rankings → Settings and tick Maps where it's missing ([0091_rank_markets.sql](../../../supabase/migrations/0091_rank_markets.sql)).

It is also worth having an admin look up the live database values, which this research did not read: each client's keyword cap, the 4-a-month research and scan limits, and the shared DataForSEO budget.

### H. Platform gaps worth building (in priority order)

| # | Gap | Why it matters |
|---|---|---|
| 1 | **Target page per keyword**, with a warning when the actual "Ranking page" differs | Standard in rank tools (Conductor). Today the map lives in a spreadsheet |
| 2 | **Cannibalization warning**: the ranking page flips between two client pages, or two articles share a focus keyword | Turns Part D rule 5 into an alert instead of eyeballing |
| 3 | **Geo-grid for the top 5–10 money keywords, monthly** | Standard for Maps tracking; already in the product plan. At the code's Maps price ($0.0006 per lookup), a 7×7 grid is about $0.03 per keyword per scan (our arithmetic) |
| 4 | **Maps on by default for the home location** of local clients, and correct wording in the Add keywords dialog | Removes a silent setup mistake |
| 5 | **Package presets** that fill in targets and the keyword cap from the package | Stops every client from inheriting 20 backlinks and 8 articles |
| 6 | **Split "backlinks" into citations, earned links and sponsored links** | Sources treat them very differently; citations are a front-loaded backlog |
| 7 | **Keyword change log and original keyword list in the client report** (retired keywords shown with reason and date) | Keeps reporting honest when the list changes |
| 8 | **Swap safeguards**: no "not ranking" swaps before roughly 4–6 months, and a "keep anyway" exemption for low-volume money terms | Aligns the weak flags with real SEO timelines |
| 9 | **Same-keyword, same-city warning across our clients** | Supports a conflict-of-interest policy |

## Conclusion

The main change in thinking is that **the keyword list is a measuring tool, not a product**. The platform already treats it that way: a fixed cap, swaps that need approval, and a like-for-like baseline that stops swaps from faking progress. Agency practice agrees, so the team should resist both "20 more keywords every month" and frequent swapping. The bigger risks are elsewhere. Default deliverable targets were copied from a mockup and quietly push small clients toward link volume and article volume that experts and Google's own guidance warn against. And because the platform can't record which page each keyword belongs to, the most common local mistake, two pages chasing one search, goes unnoticed.

The highest-value fixes are cheap. Set targets by package, tick Maps, keep a keyword → page sheet, and lead reports with calls and leads. The next build priority should be target-page mapping with a mismatch warning, because it turns several rules in this guide into something the platform enforces. Most of the evidence is practitioner opinion and vendor material. Treat the numbers here as sensible starting points to revisit after six months of our own client data, especially for the Philippines and South Africa, where we found no market-specific guidance.
