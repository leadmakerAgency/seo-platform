# Search intent and page types: which keywords belong on site pages vs blog articles (local service businesses)

Research date: 2026-12-18. Sources are mostly 2023-2026 unless marked. Many are agency or vendor blogs with a commercial interest. Google's own documents are cited where available. The full Search Quality Rater Guidelines PDF could not be machine-read in this session (binary PDF), so the SQRG findings below come from secondary summaries and the table of contents.

## Q1. Search intent types and how each maps to page types (incl. Google SQRG Know / Do / Website / Visit-in-person)

### Takeaway
Industry practice uses four intent buckets (informational, navigational, commercial investigation, transactional), and Google's rater guidelines use Know / Know Simple / Do / Website / Visit-in-Person. For a local service site this maps cleanly: Do and Visit-in-Person and transactional/local intent go to money pages (home, service, location, service+city); Know and informational intent go to blog articles; Website/navigational (brand) intent goes to the home page, About and Contact pages. The deciding test is what Google already ranks on page 1 for the keyword.

### Cited Findings
- Ahrefs names four widely recognized intent types: informational, navigational, transactional, commercial investigation. — [Ahrefs glossary: search intent](https://ahrefs.com/seo/glossary/search-intent)
- Ahrefs argues the four-bucket model misses categories such as branded intent (queries that name a brand or organization). — [Ahrefs: Keyword Intent](https://ahrefs.com/blog/keyword-intent/)
- Ahrefs' method: check the SERP; pages already ranking have passed the "search intent test". Many keywords have mixed intent; you can pick one intent or build separate content per intent. Ahrefs tools give a percentage breakdown of ranking pages by intent and can track intent shifts over time. — [Ahrefs glossary: search intent](https://ahrefs.com/seo/glossary/search-intent)
- Ahrefs' Japanese guide frames intent with Google's rater-guideline labels Know, Do, Website, Visit-in-person. — [Ahrefs JA: search intent mapping](https://ahrefs.com/blog/ja/search-intent-mapping-and-topic-clusters/)
- SQRG definitions (from secondary summaries): Know = informational query that may not have a single correct answer; Know Simple = query with a short factual answer (example pair: "who is Graves disease named after?" = Know Simple vs "Graves disease" = Know); Do = user wants to accomplish something (buy, download, obtain, interact); Website = user wants a specific website/page; Visit-in-Person = user wants a physical business/location to visit, may want hours/prices, and the location intent may be explicit ("where is", "get directions to") or implied. — [ppc.land summary of SQRG](https://ppc.land/search-quality-rater-guidelines/); [SEJ on SQRG implications](https://www.searchenginejournal.com/seo-implications-googles-search-quality-raters-guidelines/147117)
- SQRG notes some queries have two strong intents at once, e.g. Website and Visit-in-Person, with examples [hotels], [post office], [target]. (2022 edition excerpt.) — [2022 SQRG flipbook](https://online.flippingbook.com/view/454931329)
- In the April 2025 SQRG edition, section 12.7 "Understanding User Intent" includes 12.7.2 Do Queries and 12.7.4 Visit-in-Person Queries and User Location. The March 2024 edition had a standalone section 22.0 "Rating Visit-in-Person Intent Queries" incl. 22.1 "Examples Where User Location Does (and Does Not) Matter". — [SQRG PDF, April 2025 (ppc.land mirror)](https://ppc.land/content/files/2025/04/searchqualityevaluatorguidelines.pdf); [Google SQRG overview PDF](https://services.google.com/fh/files/misc/hsw-sqrg.pdf)
- SEJ describes Visit-in-Person as the user wanting a physical location or business they intend to visit. — [SEJ: Google updates rater guidelines](https://www.searchenginejournal.com/google-updates-rater-guidelines-with-new-multi-part-query-framework/601642/)
- Practitioner rule: if Google already shows service pages for a query (e.g. 10 service pages for "plumber in Dallas"), a blog post targeting it is unlikely to rank. Service keywords go on service pages; informational keywords become blog posts that link to service pages. — [Rocks Digital: when to write a blog post instead of a service page](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)
- Keyword mapping = assigning each target keyword to one specific page/post to avoid cannibalization (several of your pages competing for the same keyword). — [Thrive Themes: keyword mapping](https://thrivethemes.com/keyword-mapping/)

### Inferences
- Proposed mapping for the feature:
  - Transactional / Do / local commercial ("plumber dallas", "insurance agent near me", "get a home insurance quote") -> site money page (home, service, location, or service+city).
  - Visit-in-Person / local implicit ("dentist", "auto repair shop") -> home page (single location) or location page (multi-location); also the GBP landing page.
  - Website / navigational / brand ("[brand]", "[brand] phone number", "[brand] hours", "[brand] reviews") -> home, Contact, About pages.
  - Know / informational ("how to", "what is", "why does", "how much does X cost") -> blog article.
  - Commercial investigation ("best X", "X vs Y", "X reviews", "is X worth it") -> usually blog/comparison article, but SERP-dependent (see Q3).
- A deterministic classifier should use keyword patterns first, then optionally a SERP check (what page types rank) as the tie-breaker, because Ahrefs and practitioners both treat the live SERP as the ground truth.

### Gaps
- Exact current (2025/2026) SQRG wording and examples for Do and Visit-in-Person could not be read from the primary PDF in this session; definitions above are from secondary summaries and older editions.
- No source gives a quantitative split of how often local "best X in city" SERPs show listicles vs business pages; this varies by market and must be checked per keyword.

## Q2. Home page vs service pages vs city/location pages vs service+city pages; multi-location and service-area businesses

### Takeaway
Home page: primary service (= GBP primary category) + primary city, plus the brand. Service pages: one page per distinct service the business wants leads for, keyword pattern "service in [home city]" and all the sub-service variants. City/service-area pages: "[primary service] in [secondary city]" only for cities that matter commercially, each with unique local content. Service+city pages only where search volume and competition justify them. Multi-location businesses get one location page per physical address (linked from GBP); service-area businesses use a limited set of service-area pages and must avoid doorway patterns.

### Cited Findings
- Whitespark recommends the home page title include the main keyword plus city, and that the GBP primary category be included; in most cases the home page is the ideal URL to link from GBP. Title format: Top Keywords + City | Business Name. — [Whitespark: website optimization basics for local SEO](https://whitespark.ca/blog/website-optimization-basics-for-local-seo/); [Whitespark guide to the perfect small local business website](https://whitespark.ca/guides/whitesparks-guide-to-the-perfect-small-local-business-website/)
- Whitespark: have a decent amount of content on the home page and a page for every service; never assume visitors or bots know what the business does or where it is. — [Whitespark: website optimization](https://whitespark.ca/blog/website-optimization/)
- Darren Shaw (Whitespark, Dec 14 2023): make a separate, comprehensive page for every service type, because searchers type sub-service terms ("car accident lawyer Seattle", "dog bite lawyer Seattle") not just the umbrella term ("personal injury lawyer Seattle"). Find services from the owner, competitors' service lists, ChatGPT lists, and People Also Ask. Key service pages should be linked from the home page's first paragraph. — [Whitespark: how to rank for more keywords with service pages](https://whitespark.ca/blog/how-to-rank-for-more-keywords-with-service-pages/)
- Sterling Sky (Elizabeth Rule, Jan 9 2024): create a service page for each major service with a keyword focus like "service in location"; create a page if you want leads for that service and it is distinct. Overlapping pages should be merged (acne scar treatment example: several pages consolidated into one that performs well). — [Sterling Sky: unique and helpful service area pages](https://www.sterlingsky.ca/how-to-create-unique-and-helpful-service-area-pages-for-local-businesses/)
- Sterling Sky: you usually do not need a page for every city; depends on competition, number of locations, and service-area size. Multi-location businesses should choose cities that generate the most revenue. Big-city attorneys may need a page per borough (example: "car accident lawyer in Staten Island" page; map-pack rankings improved within a month). Multi-state businesses should consider state pages because people search "service in state". — same source
- Sterling Sky: "city-specific services pages can easily cannibalize each other for implicit keyword searches"; each city page needs unique local content (case studies, customer stories, before/after photos, landmarks, events, staff bios) and should link to main service pages. Reader Q&A: a city page can use the city as main header ("Plumber Pasadena") with sub-services as secondary headers ("boiler repair Pasadena"); focus each main service page on one home location; for a physical location create a location page with NAP + hours, link GBP to it, and link nearby-city service-area pages from it. — same source
- Other practitioner guidance: home page targets broadest primary service + main city; each service page one service + location with no overlap; a common problem is the home page and a service page targeting the same phrase. Location pages cover primary service + secondary city only for services really offered there. Implicit service keywords are top priority for home and main service pages. — [Vendasta: geographic keywords](https://www.vendasta.com/blog/geographic-keywords/); [Search Engine Land: local keyword research](https://searchengineland.com/guide/local-keyword-research) (summary via search; page returned 403 to direct fetch)
- Search Engine Land advises that service area pages should be approved exceptions, not the default response to every city keyword; avoid a separate URL for every geographic keyword. — [Search Engine Land: multi-location SEO structure](https://searchengineland.com/multi-location-seo-structure-geographic-pages-483959)
- A threshold heuristic: check "[service] + [city]" volume before building a page; a city with about 10 monthly searches for the primary service probably does not justify a dedicated page. Title/H1 pattern "[Service] in [City]" or "[City] [Service]". (Vendor blog, lower authority.) — [The Stacc: city service landing pages](https://thestacc.com/de/blog/city-service-landing-pages-seo/)
- BrightLocal lists common service-area-page mistakes: duplicate content across pages, too many service areas, keyword stuffing with city names. — [BrightLocal: service area pages](https://brightlocal.com/?p=127190)
- Google's spam policy defines doorway abuse as pages created to rank for specific, similar queries that lead users to less useful intermediate pages; examples include "multiple domain names or pages targeted at specific regions or cities that funnel users to one page" and "substantially similar pages that are closer to search results than a clearly defined, browseable hierarchy". Scaled content abuse includes generating many pages without adding value. — [Google Search Central: spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- SEJ: brand + location queries ([Starbucks Pleasanton], [Starbucks near me]) usually call for a location page; single-location businesses can often rank for non-brand local queries with just the home page. — [SEJ: types of webpages](https://www.searchenginejournal.com/seo-101/types-of-webpages/)
- Whitespark: for single-location businesses, the contact page effectively is the location landing page. — [Whitespark: converting contact us pages](https://whitespark.ca/blog/converting-contact-us-pages/)

### Inferences
- Page-type labels the feature could use: `home`, `service`, `location` (physical address page, multi-location), `service_area` (city page for a city without an office), `service_city` (one service x one city), `about`, `contact`, `faq`, `pricing`, `blog`.
- Classification rules for a tracked keyword:
  - [primary service/GBP category] + [home city] or bare primary service -> `home` (single-location) or the main `service` page if the service is not the primary category.
  - [sub-service] (+ optional home city) -> `service`.
  - [primary service] + [non-home city] -> `service_area` (or `location` if the business has an address there).
  - [sub-service] + [non-home city] -> `service_city`, only if volume justifies it; otherwise attach to the `service_area` page as a secondary heading.
  - [state] + service -> state-level `service_area` page for multi-state businesses.
- One keyword = one page. The app should flag when the same keyword is mapped to both home and a service page, or to two city pages (cannibalization).
- The app should warn (not block) when many near-identical city pages are planned, citing Google's doorway policy.

### Gaps
- No authoritative numeric threshold for "enough volume to justify a city page"; the 10 searches/month figure is a vendor heuristic.
- Specific guidance for insurance agencies and lead-gen agencies (as opposed to trades/legal/dental) was not found; the principles appear general.

## Q3. Keyword patterns that signal a blog article vs a money page, incl. grey areas

### Takeaway
Blog signals: question words (how, what, why, when, can, should, does), "guide", "tips", "ideas", "checklist", "DIY", "vs", "cost/price of" (mostly), "signs of", "examples", "mistakes". Money-page signals: service noun + city/"near me", "company", "contractor", "agency", "services", "hire", "quote", "estimate", "repair/installation/replacement" + location, "emergency", "24 hour", "free quote". Grey areas (cost + city, best + city, X vs Y, pricing) should be resolved by SERP check; defaults below.

### Cited Findings
- Sterling Sky (Elizabeth Rule, Jan 9 2023): blogs should target long-tail, less competitive keywords and one-off helpful topics that do not fit other pages: DIY, cost/price information, step-by-step and how-to guides, comparisons, solutions to specific problems, case studies, expert interviews, reviews. Blog content should NOT target "service in city" phrases because that cannibalizes service, city and home pages. When blog posts compete with a service page, merge them into the service page and redirect (example: three underperforming posts merged into one service page). Link blogs to service pages rather than repeating content. — [Sterling Sky: helpful blog content for local businesses](https://www.sterlingsky.ca/helpful-blog-content-for-businesses/)
- Joy Hawkins (Sterling Sky, Jan 22 2025): adding "near me"/"near you" to titles, headers and URLs of existing money/local pages helped organic rankings (case examples: BBB, dentist, lawyer; no quantitative data); Sterling Sky does not recommend a standalone "near me" page; the tactic affected organic results only, not map/local-pack rankings; proximity is unaffected. — [Sterling Sky: how to rank for near me searches](https://www.sterlingsky.ca/how-to-rank-for-near-me-searches-on-google/)
- BrightLocal (Sammy Paget, Mar 26 2026): "near me" optimization is not necessary. 46% of consumers say they always/often add "near me"; "near me" query volume fell 19% from 2021 to 2024 (24 industry terms tracked in Ahrefs); in a Paterson, NJ SERP sample, 6% of local-pack results and 48% of organic results showed "near me" optimization; directories (Yelp, Tripadvisor) optimize heavily. Recommendation: use location keywords naturally in titles and H2s and make sure the GBP website URL and location/service area pages reinforce locality. — [BrightLocal: should you optimize for near me](https://brightlocal.com/research/should-you-optimize-for-near-me/)
- Conflict: Sterling Sky (2025) reports organic gains from "near me/near you" in titles; BrightLocal (2026) says it is unnecessary. Both agree "near me" keywords belong to money pages (service/location), never to blog posts or a dedicated "near me" page. — sources above
- Semrush notes some sources report on-page "near me" text may help local visibility; Vendasta says a natural "serving homeowners near you" line is fine but repeated "plumber near me" in a footer is keyword stuffing. — [Semrush: near me keywords](https://www.semrush.com/blog/near-me-keywords/); [Vendasta: geographic keywords](https://www.vendasta.com/blog/geographic-keywords/)
- Practitioner view: blogs are usually not the highest-intent pages for local businesses; service-plus-city pages capture buyer intent; a blog can support those pages but cannot replace them. — [Programming Insider: why service pages often matter more than another blog post](https://programminginsider.com/why-service-pages-often-matter-more-than-another-blog-post/)
- Example intent grading for a plumber (vendor guide, unsourced volumes): "best plumber in Austin" = medium intent; "how much does plumbing cost in Austin" = low intent. — [The Stacc: local content marketing](https://thestacc.com/de/blog/local-content-marketing/) (lower-authority source)
- A local landing-page guide lists "best HVAC repair service in Los Angeles" as a long-tail variant of a service+city page's primary keyword "[Service] in [City]" — i.e. some practitioners put "best X in city" on the money page, not a blog. — [BrightLocal: best local landing pages](https://www.brightlocal.com/learn/best-local-landing-pages/) (as summarized in search results)
- Local informational/authority content can work as a blog: an evergreen "things to do in [town]" article with an interactive map, updated weekly, became one client's top-performing URL. — [Search Engine Land: location-specific authority content](https://searchengineland.com/location-specific-authority-content-seo-428469)
- Ahrefs: for mixed-intent keywords, either pick one intent or create separate content for each. — [Ahrefs glossary: search intent](https://ahrefs.com/seo/glossary/search-intent)

### Inferences
- Default rules for the classifier (override with SERP check when available):
  - Starts with / contains how, what, why, when, where (non-"where is [brand]"), can, should, does, is it, guide, tips, ideas, checklist, DIY, steps, signs, mistakes, examples, meaning, definition, "vs", "versus", "difference between", "pros and cons", "worth it", statistics -> `blog`.
  - "cost of X" / "how much does X cost" / "X price" without a city -> `blog` (cost guide). With a city ("roof replacement cost dallas") -> grey: default `blog` cost guide that links to the service page; if the business publishes real prices, map to `pricing` or the `service` page.
  - "best X in [city]" / "top X [city]" -> grey: SERP usually shows directories/listicles; default to the `home`/`service_area` page (business wants to be the "best X"), not a self-serving listicle; flag as "check SERP".
  - "best X" without location, "X vs Y", "X reviews" (non-brand), "types of X" -> `blog` (commercial investigation content).
  - Service noun + city / "near me" / "near you" / "nearby" / "local" / company / contractor / agency / services / hire / quote / estimate / emergency / 24 hour / same day / install / repair / replacement -> money page (home / service / service_area / service_city).
  - FAQ-style questions specific to the business's offer ("do you offer financing", "how long does a roof install take") -> FAQ section on the service page or FAQ page; generic educational questions -> `blog`.
- "near me" keywords are never blog keywords; they map to the home page (single location) or the relevant service/location page.

### Gaps
- No controlled study found on conversion rates of cost-keyword blog posts vs service pages.
- No source quantifies how often "best X in [city]" SERPs are dominated by directories vs local business pages; per-keyword SERP checks are needed.

## Q4. What About, Contact, FAQ and pricing pages target

### Takeaway
About and Contact pages target brand/navigational queries (brand + phone, address, hours, owner, reviews, "about"); the Contact page also doubles as the location page for single-location businesses. FAQ content targets business-specific questions and is usually best embedded on service/location pages; generic questions go to the blog. Pricing pages target "[service] price/cost/rates" with the business's own prices, typically brand- or service-specific; sources here were thin.

### Cited Findings
- Branded pages (About, Contact) are often overlooked though people run branded searches such as phone number and hours; these pages should be optimized for branded keywords so they rank first for those. — [Brick Marketing: branded pages should be optimized too](https://www.brickmarketing.com/blog/branded-pages-optimized)
- Moz Q&A: each page should have a specific keyword group, "minus the about us page"; an FAQ title can combine the service keyword with the city. (Community forum, older; date not verified.) — [Moz Q&A thread](https://mozdev.nodebb.com/community/q/post/34095)
- Google crawls and parses the contact page to gather business information; keep NAP consistent there. — [Search Engine Land: the perfect local business contact page](https://searchengineland.com/perfect-local-business-contact-page-469892)
- For a single-location business the contact page is the location landing page. — [Whitespark: converting contact us pages](https://whitespark.ca/blog/converting-contact-us-pages/)
- Search Engine Land recommends FAQ sections with expert answers on location pages; a full location page can rank for multiple non-branded queries. — [Search Engine Land: location pages SEO](https://searchengineland.com/guide/location-pages-seo)
- Whitespark suggests using People Also Ask for FAQ content on service pages. — [Whitespark: how to rank for more keywords with service pages](https://whitespark.ca/blog/how-to-rank-for-more-keywords-with-service-pages/)
- Sterling Sky lists cost/price information as a blog topic type. — [Sterling Sky: helpful blog content](https://www.sterlingsky.ca/helpful-blog-content-for-businesses/)

### Inferences
- About page: brand name, "[brand] owner/founder/team", "[brand] reviews", "about [brand]"; no non-brand money keywords.
- Contact page: "[brand] phone number/address/hours/location/directions"; for single-location businesses, also acts as the location page.
- FAQ page: low priority as a keyword target; better as a sitewide catch-all for business-specific questions with FAQPage-style structure; do not let it compete with service pages.
- Pricing page: "[service] prices/rates/packages" when the business publishes prices; generic "how much does X cost" stays a blog cost guide.

### Gaps
- No 2023-2026 authoritative source (Google, Moz, Ahrefs, BrightLocal) specifically on keyword targeting for pricing pages of local service businesses.
- No authoritative recent source on stand-alone FAQ pages vs embedded FAQs for local SEO.

## Q5. Brand keywords: where they belong

### Takeaway
Pure brand queries belong to the home page; brand + attribute (phone, hours, address, reviews, careers) to Contact/About; brand + city to the matching location page for multi-location businesses. Brand keywords should never be assigned to blog articles. In rank tracking, brand keywords should be labeled separately because they are navigational and inflate apparent ranking success.

### Cited Findings
- SQRG "Website" queries are users looking for a specific site; a commentator describes them as your audience looking for your site. — [ppc.land summary of SQRG](https://ppc.land/search-quality-rater-guidelines/)
- Search Engine Land defines branded local keywords as search terms naming the business plus an explicit or implicit location phrase (e.g. business name + city). — [Search Engine Land: local keywords](https://searchengineland.com/guide/local-keywords) (summary via search; direct fetch returned 403)
- SEJ: brand queries like [Starbucks], [Starbucks near me], [Starbucks Pleasanton] usually call for a location page. — [SEJ: types of webpages](https://www.searchenginejournal.com/seo-101/types-of-webpages/)
- Ahrefs treats branded intent as its own category beyond the four standard buckets. — [Ahrefs: Keyword Intent](https://ahrefs.com/blog/keyword-intent/)
- Seer: the GBP business name should be the real-world name without added keywords. — [Seer Interactive: local SEO guide](https://www.seerinteractive.com/insights/local-seo-guide)

### Inferences
- Classifier rule: if the keyword contains the client's brand name (or domain), label `brand` and map to home (bare brand), contact/about (brand + attribute), or location (brand + city).
- Competitor brand names in a keyword ("[competitor] vs [client]", "[competitor] alternatives") are commercial investigation -> `blog`/comparison content, not money pages.

### Gaps
- No source found giving guidance on whether to track brand keywords in the same dashboards as non-brand ones; separating them is an inference.

## Q6. Rules of thumb from reputable sources (summary list)

### Takeaway
The consistent rules across Google, Whitespark, Sterling Sky, BrightLocal, Ahrefs and Search Engine Land: one keyword per page; check the SERP to confirm intent; money keywords (service, service+city, near me) on site pages; informational long-tail on the blog linking to money pages; never target "service in city" with a blog post; build city pages selectively with unique content; avoid doorway patterns.

### Cited Findings
- Check the SERP: ranking pages have passed the intent test. — [Ahrefs glossary](https://ahrefs.com/seo/glossary/search-intent)
- If page 1 is all service pages, a blog post will not rank for that keyword. — [Rocks Digital](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)
- One page per distinct service; target sub-service terms. — [Whitespark (Shaw, 2023)](https://whitespark.ca/blog/how-to-rank-for-more-keywords-with-service-pages/)
- "Service in location" focus for service pages; not every city needs a page; city pages need unique local content; merge overlapping pages. — [Sterling Sky (Rule, 2024)](https://www.sterlingsky.ca/how-to-create-unique-and-helpful-service-area-pages-for-local-businesses/)
- Blogs should not target "service in city"; blogs take DIY, cost, how-to, comparison topics; merge cannibalizing blog posts into the service page. — [Sterling Sky (Rule, 2023)](https://www.sterlingsky.ca/helpful-blog-content-for-businesses/)
- "Near me" belongs on money pages if anywhere; no standalone near-me page. — [Sterling Sky (Hawkins, 2025)](https://www.sterlingsky.ca/how-to-rank-for-near-me-searches-on-google/); [BrightLocal (2026)](https://brightlocal.com/research/should-you-optimize-for-near-me/)
- City pages that funnel to one page are doorway abuse. — [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- Home page title: main keyword + city, include GBP primary category; home page usually the GBP landing URL. — [Whitespark](https://whitespark.ca/blog/website-optimization-basics-for-local-seo/)
- Service-area pages should be exceptions, not one URL per geo keyword. — [Search Engine Land](https://searchengineland.com/multi-location-seo-structure-geographic-pages-483959)

### Inferences
- Concrete examples for the feature's help text (insurance agency in Phoenix, AZ, single office):
  - "insurance agency phoenix", "insurance agent near me" -> Home page.
  - "home insurance phoenix", "commercial auto insurance arizona" -> Service pages.
  - "insurance agent scottsdale" -> Service-area (city) page.
  - "renters insurance tempe" -> Service+city page only if volume justifies; else section on Tempe page.
  - "[brand] phone number" -> Contact page; "[brand]" -> Home; "[brand] reviews" -> About/reviews page.
  - "how much is car insurance in arizona", "what does renters insurance cover", "hmo vs ppo", "home insurance checklist for first-time buyers" -> Blog articles linking to the matching service page.
  - "best insurance agency in phoenix" -> Grey: Home page by default; check SERP (often directories/listicles).
- Plumber example: "plumber dallas"/"emergency plumber near me" -> Home/service; "water heater installation dallas" -> service; "plumber plano" -> city page; "why is my water heater leaking", "tankless vs tank water heater", "water heater replacement cost" -> blog.

### Gaps
- Moz and Backlinko pages on keyword mapping were not fetched in this session; their guidance is not represented beyond general consensus.
- Local Search Forum threads were not reviewed.
