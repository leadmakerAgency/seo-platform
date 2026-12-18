# Let Google's results assign every keyword

For a local-SEO client, **buying searches belong on site pages and question searches belong in blog articles**, and the deciding test is the page type Google already ranks for the keyword. "[service] [city]", "near me", "company", "quote", "emergency" and bare service names such as "roof repair" go to the home page, a service page or a city page. Brand searches go to the home, Contact and About pages. "How", "what", "why", cost guides, comparisons, checklists and DIY topics go to articles, and each article links to the one service page it supports. Local specialists agree that **a blog post should never target "service in city"**, because it competes with the pages that actually win leads ([Sterling Sky](https://www.sterlingsky.ca/helpful-blog-content-for-businesses/)). The hard cases are "cost", "best X in [city]" and "X vs Y". Keyword wording alone gets these wrong, so the reliable way to label a keyword combines four kinds of evidence: modifier rules, DataForSEO's intent label, the live search results (above all whether a Google Maps local pack shows), and an LLM that only explains the evidence. Shockwave already holds most of that evidence. Its weekly Google check downloads the full results page and stores which result types appear, including the local pack. The platform already saves DataForSEO's intent per keyword, and since migration 0112 it can store one target page per keyword. The Rankings feature therefore needs little new spending. It needs a finer page-type label, a "why" string built from evidence it already collects, and one change in how it treats informational keywords: today the platform **marks every informational keyword "weak"**, where it should label it "for a blog article". The evidence base is mostly practitioner and vendor guidance rather than controlled studies, and no vendor publishes numeric thresholds, so the thresholds proposed below are our own starting points to tune against hand-labelled samples.

> **How to read this report.** Cited sentences report what sources say. Sentences that say "we propose" or "our proposal" are our synthesis for Shockwave. Platform facts come from the code in this repository as of 2026-12-18. Live database values were not checked.

## Buying searches go to site pages, questions go to the blog

### Google's own intent labels map cleanly onto a local site

The SEO industry sorts searches into four intents: informational, navigational, commercial investigation and transactional ([Ahrefs](https://ahrefs.com/seo/glossary/search-intent)). Ahrefs adds branded and local as separate filters, because the four buckets miss them ([Ahrefs](https://ahrefs.com/blog/keyword-intent/)). Google's Search Quality Rater Guidelines use a different vocabulary:

- **Know:** the searcher wants information.
- **Do:** the searcher wants to buy, get or do something.
- **Website:** the searcher wants a specific site.
- **Visit-in-Person:** the searcher wants a physical business, sometimes with hours or prices. The location need can be explicit ("where is", "directions to") or only implied ([ppc.land summary](https://ppc.land/search-quality-rater-guidelines/); [SEJ](https://www.searchenginejournal.com/google-updates-rater-guidelines-with-new-multi-part-query-framework/601642/)).

The April 2025 edition still covers Do queries and Visit-in-Person queries in section 12.7 ([SQRG PDF mirror](https://ppc.land/content/files/2025/04/searchqualityevaluatorguidelines.pdf)). Some queries carry two strong intents at once, such as Website plus Visit-in-Person for [target] or [post office] ([2022 SQRG](https://online.flippingbook.com/view/454931329)). The primary PDF could not be machine-read for this research, so these definitions come from secondary summaries and older editions.

For a local service business the mapping is direct. Do and Visit-in-Person searches belong on money pages: home, service, location and service-plus-city pages. Website searches belong on the home, About and Contact pages. Know searches belong in blog articles.

The practical test comes from Ahrefs: **pages already on page one have passed the "search intent test"** ([Ahrefs](https://ahrefs.com/seo/glossary/search-intent)). Rocks Digital applies it to local sites. If "plumber in Dallas" shows ten service pages, a blog post aimed at that phrase will not rank ([Rocks Digital](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)).

### Each page type owns a distinct slice of keywords

The table assigns keywords to each page type. It uses a single-office insurance agency in Phoenix, AZ as the running example.

| Page type | Keywords it owns | Example (Phoenix insurance agency) | Basis |
|---|---|---|---|
| **Home** | Brand; the primary service (the Google Business Profile primary category) plus the home city; "[primary service] near me" | "insurance agency phoenix", "insurance agent near me", "[brand]" | Whitespark: title = top keyword + city + brand, include the GBP primary category, and the home page is usually the GBP link ([Whitespark](https://whitespark.ca/blog/website-optimization-basics-for-local-seo/)) |
| **Service** | One distinct service plus its sub-service variants, usually "[service] in [home city]" | "home insurance phoenix", "commercial auto insurance arizona" | One comprehensive page per service, because people search sub-services ([Whitespark, 2023](https://whitespark.ca/blog/how-to-rank-for-more-keywords-with-service-pages/)); "service in location" focus ([Sterling Sky, 2024](https://www.sterlingsky.ca/how-to-create-unique-and-helpful-service-area-pages-for-local-businesses/)) |
| **Location** (a real office) | Brand + city; the primary service + that office's city; NAP, hours, directions | "[brand] scottsdale" for a second office | Brand + location searches usually call for a location page ([SEJ](https://www.searchenginejournal.com/seo-101/types-of-webpages/)) |
| **Service-area city page** (no office there) | The primary service + a secondary city that matters commercially | "insurance agent scottsdale" | Build only for cities that earn revenue, each with unique local content ([Sterling Sky](https://www.sterlingsky.ca/how-to-create-unique-and-helpful-service-area-pages-for-local-businesses/)) |
| **Service + city** | One sub-service × one secondary city, only where volume and competition justify a page | "renters insurance tempe", otherwise an H2 on the Tempe page | Service-area pages should be "approved exceptions" ([Search Engine Land](https://searchengineland.com/multi-location-seo-structure-geographic-pages-483959)) |
| **About** | Brand + owner, founder, team, reviews; "about [brand]" | "[brand] reviews", "[brand] owner" | Branded pages are often ignored but get phone and hours searches ([Brick Marketing](https://www.brickmarketing.com/blog/branded-pages-optimized)) |
| **Contact** | Brand + phone, address, hours, directions. For a single-location business this is also the location page | "[brand] phone number" | The contact page is the location page for single-location businesses ([Whitespark](https://whitespark.ca/blog/converting-contact-us-pages/)); Google parses it for business details ([Search Engine Land](https://searchengineland.com/perfect-local-business-contact-page-469892)) |
| **FAQ** | Questions about this business's own offer ("do you offer payment plans") | Usually better as FAQ sections on service and location pages | People Also Ask feeds service-page FAQs ([Whitespark](https://whitespark.ca/blog/how-to-rank-for-more-keywords-with-service-pages/)); FAQ sections on location pages ([Search Engine Land](https://searchengineland.com/guide/location-pages-seo)) |
| **Pricing** | "[service] prices / rates / packages", only when the business publishes real prices | Rarely relevant for insurance quotes | Thin evidence (see below) |
| **Blog article** | Know-intent long-tail: how-to, what-is, cost guides, comparisons, checklists, DIY, problem/solution, case studies | "what does renters insurance cover", "hmo vs ppo", "how much is car insurance in arizona" | Blogs take DIY, cost, how-to and comparison topics and link to service pages ([Sterling Sky](https://www.sterlingsky.ca/helpful-blog-content-for-businesses/)) |

The same logic carries to trades. For a Dallas plumber:

- "plumber dallas" and "emergency plumber near me" go to the home or main service page.
- "water heater installation dallas" goes to a service page.
- "plumber plano" goes to a city page.
- "why is my water heater leaking" and "tankless vs tank water heater" go to articles.

The table is our synthesis of the sources cited in it. No single source prescribes the whole split.

Two parts of the table rest on thin evidence. No 2023–2026 source from Google, Moz, Ahrefs or BrightLocal covered keyword targeting for local pricing pages or standalone FAQ pages. Those rows are reasoned from adjacent guidance, and the feature should treat them as low-confidence suggestions.

### City pages must stay selective

Google's spam policy defines doorway abuse to include **"pages targeted at specific regions or cities that funnel users to one page"** and "substantially similar pages that are closer to search results than a clearly defined, browseable hierarchy" ([Google Search Central](https://developers.google.com/search/docs/essentials/spam-policies)).

Sterling Sky warns that city service pages "can easily cannibalize each other for implicit keyword searches". Each city page needs unique proof, such as case studies, before/after photos, landmarks and staff, and a link back to the main service page ([Sterling Sky](https://www.sterlingsky.ca/how-to-create-unique-and-helpful-service-area-pages-for-local-businesses/)). BrightLocal names the usual failures: duplicate content, too many areas, and city-name stuffing ([BrightLocal](https://brightlocal.com/?p=127190)). One vendor suggests a city with about 10 monthly searches for the primary service probably does not justify its own page. That figure is a heuristic, not a standard ([The Stacc](https://thestacc.com/de/blog/city-service-landing-pages-seo/)).

Multi-location businesses get one location page per real address, linked from that location's Business Profile. Multi-state businesses should consider state pages, because people search "[service] [state]" ([Sterling Sky](https://www.sterlingsky.ca/how-to-create-unique-and-helpful-service-area-pages-for-local-businesses/)).

**The label "for a city page" should come with a warning, not a to-do.** It should suggest a page only for cities the client actually serves and earns revenue from.

## Five grey zones that wording alone gets wrong

Most keywords classify themselves. A small set causes most of the errors, and each one needs a default plus a search-results check.

### Cost searches

"How much does X cost" with no city is a classic blog cost guide. Sterling Sky lists cost and price information among blog topics ([Sterling Sky](https://www.sterlingsky.ca/helpful-blog-content-for-businesses/)). Rocks Digital puts "how much does X cost" on the blog side and "pricing for [service]" on the service-page side ([Rocks Digital](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)).

**We propose a default for "roof replacement cost dallas":** a blog cost guide that links to the service page. If the business publishes real prices, map it to the pricing or service page instead.

### "Best X in [city]"

Practitioners disagree on this one. BrightLocal's landing-page guide treats "best HVAC repair service in Los Angeles" as a long-tail variant of the service+city page ([BrightLocal](https://www.brightlocal.com/learn/best-local-landing-pages/)). The automatic-classification research warns that these results pages are often dominated by directories and listicles, so a business page struggles there. No source quantifies how often that happens.

**We propose defaulting "best X in [city]" to the home or city page and flagging it "check the results".** A self-serving "best agencies in Phoenix" listicle from an agency is rarely credible. "Best X" without a city goes to the blog.

### "X vs Y", "X reviews" and "types of X"

These are commercial investigation searches and belong in articles. Searches that name a competitor ("[competitor] alternatives") also go to comparison content, never to money pages ([Semrush](https://semrush.com/blog/types-of-keywords-commercial-informational-navigational-transactional)). Sources even disagree on whether "best" and "vs" count as commercial or transactional, which is one more reason the wording cannot be final.

### "Near me"

The two strongest sources disagree on tactics but agree on placement. Sterling Sky (Joy Hawkins, Jan 2025) saw organic gains from adding "near me" or "near you" to the titles and headers of money pages. The gains were organic only, with no map-pack effect ([Sterling Sky](https://www.sterlingsky.ca/how-to-rank-for-near-me-searches-on-google/)). BrightLocal (Mar 2026) calls "near me" optimization unnecessary. It found that **46% of consumers say they always or often add "near me"**, yet "near me" volume fell 19% from 2021 to 2024. In a sample results page, 48% of organic results but only 6% of local-pack results showed "near me" optimization ([BrightLocal](https://brightlocal.com/research/should-you-optimize-for-near-me/)).

Both reject a standalone "near me" page. Neither would put the term in a blog post. **A "near me" keyword is always a home or service page keyword.**

### Bare head terms and business-specific questions

"Roof repair" has no modifier, yet it usually shows a local pack and service pages. Keyword Insights documents the reverse trap. "CBD oil" reads as transactional, but its results are mostly long-form informational content ([Keyword Insights](https://docs.keywordinsights.ai/learning-center/the-features/search-intent-context)).

Questions split by whose question it is. "How long does a roof install take with you" or "do you offer financing" belong in FAQ sections of the service page. Generic educational questions belong in articles. For mixed-intent searches, Ahrefs suggests picking one intent or building separate content for each ([Ahrefs](https://ahrefs.com/seo/glossary/search-intent)).

## Four layers of evidence classify keywords reliably

Every serious tool now labels intent mainly from the live results page plus the keyword's wording, never from wording alone:

- **Semrush** feeds an ML model three inputs: the results-page features, intent words such as "buy", "address" and "how", and whether the keyword is branded ([Semrush KB](https://www.semrush.com/kb/1226-how-is-keyword-intent-calculated)).
- **Advanced Web Ranking** scores four signals: the keyword's words, the features shown, ranking titles and ranking site types. Higher results weigh more, "strongest intent wins", and it shows a secondary intent when it scores "close enough" ([AWR](https://www.advancedwebranking.com/help/how-to-analyze-search-intent)).
- **Keyword Insights** counts how many of the top 10 results are informational, commercial, transactional or other, and the dominant type decides the content type to create ([Keyword Insights](https://docs.keywordinsights.ai/learning-center/the-features/search-intent-context)).
- **AccuRanker** uses more than 100 factors and reports **"over 90% agreement with human labels"**. It notes that human raters themselves disagree up to 40% of the time, so 100% is not achievable ([AccuRanker](https://www.accuranker.com/blog/how-accuranker-determines-search-intent-with-ai/)).

**No vendor publishes a numeric rule such as "7 of 10 blog results means informational".** Shockwave has to choose its own thresholds.

### Layer 1: brand and modifier rules are free, precise and blind to head terms

A modifier dictionary is the cheap first pass:

| Signal | Modifiers | Points to |
|---|---|---|
| Question or learning words | how, what, why, when, can, should, does, guide, tips, ideas, checklist, DIY, signs, mistakes, examples, meaning, "vs", "difference between", "pros and cons", "worth it" | Blog article |
| Money words | service noun + city, "near me", "near you", "local", company, contractor, agency, services, hire, quote, estimate, emergency, 24 hour, same day, install, repair, replacement | Site page |
| Brand | The client's name or domain | Home, Contact or About page |

The table compiles the sources above plus local additions of ours. Rule-based classifiers are precise but miss cases. An ORCAS-I-style weak-supervision classifier reached **precision 0.865, recall 0.701, F1 0.743** on query-intent classification ([Alexander & de Vries 2025](https://arxiv.org/html/2504.21398v2)). Those figures come from web-query logs, not SEO keyword lists. Rules are good at saying "this is a question" or "this names the brand", and weak on head terms and "best"/"cost" searches.

### Layer 2: DataForSEO's intent label is cheap but too coarse on its own

DataForSEO Labs' `search_intent` endpoint returns one main label (informational, navigational, commercial or transactional) with a probability, plus secondary intents. It accepts up to 1,000 keywords per call and costs **$0.012 per task plus $0.00012 per keyword, about $0.13 per 1,000 keywords** ([DataForSEO docs](https://docs.dataforseo.com/v3/dataforseo_labs/google/search_intent/live/); [pricing](https://dataforseo.com/pricing/dataforseo-labs/dataforseo-google-api)). The same `search_intent_info` arrives free inside other Labs endpoints. DataForSEO publishes no accuracy figure and admits intent detection "is likely to have a high margin of error" ([DataForSEO blog](https://dataforseo.com/blog/keyword-search-intent-api-for-google-seo)).

The bigger limit is structural. **"Plumber near me" and "best plumbing apps" are both "commercial"**, so the label cannot separate "service page" from "comparison article". Coverage is also weakest where local agencies work: database tools often lack intent for new, niche, long-tail and location-specific searches ([AWR](https://www.advancedwebranking.com/help/how-to-analyze-search-intent)).

### Layer 3: the live results page is the ground truth, and the local pack is the strongest single signal

DataForSEO's SERP API returns typed items such as `organic`, `local_pack`, `people_also_ask`, `featured_snippet` and `ai_overview`. Each organic result carries URL, title, breadcrumb and domain, but **no page-type field** ([DataForSEO docs](https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/)). A standard-queue results page costs $0.0006 per 10 results ([DataForSEO pricing](https://dataforseo.com/pricing/serp/google-organic-serp-api)).

**A local pack is the clearest sign of a site-page keyword.** "Local packs tend to show up for searches with commercial intent" ([Semrush KB](https://www.semrush.com/kb/1340-serp-features-local-pack)). AccuRanker's model ties local results to navigational and commercial intent, not informational ([AccuRanker](https://www.accuranker.com/blog/how-accuranker-determines-search-intent-with-ai/)). Other features point toward articles: AccuRanker counts People Also Ask, featured snippets and video carousels as informational signals.

The page type of each top-10 result can be derived with a heuristic ladder:

1. **Homepage:** path `/`.
2. **Article:** `/blog/`, `/news/`, `/guides/`, `/resources/`, or a `/YYYY/MM/` date segment. Also question or listicle titles.
3. **Service or location page:** `/services/`, `/locations/`, `/areas/`, a city slug, or a "[Service] in [City] | Brand" title.
4. **Directory:** Yelp, Angi, Thumbtack, BBB, HomeAdvisor and similar domains.
5. **Fallback:** the page's schema `@type`, such as BlogPosting versus Service or LocalBusiness.

This mirrors how Botify and Profound segment pages by path and fall back to page content when the path is ambiguous ([Botify](https://support.botify.com/en/articles/10518472-classifying-pages-by-purpose); [Profound](https://docs.tryprofound.com/agent-analytics/page-type-methodology)). These labels serve the platform's own reporting. **Google says it does not rank posts differently from pages** ([SEJ](https://www.searchenginejournal.com/google-doesnt-rank-pages-different-from-posts/409746/)).

### Layer 4: an LLM should explain the evidence, not replace it

On the keyword string alone, LLMs fall short of rules. In the same study:

| Model and setup | F1 |
|---|---|
| LLaMA-3.1-70B, definitions + keywords | 0.693 |
| LLaMA-3.1-70B, few-shot | 0.631 |
| LLaMA-3.1-8B, definitions only | 0.377 |
| Rule baseline | 0.743 |
| Fine-tuned 8B model | 0.769 |

Chain-of-thought prompting did not help. The authors recommend LLMs for high-recall candidates, filtered by rules ([Alexander & de Vries 2025](https://arxiv.org/html/2504.21398v2)). Those tests ran without results-page context. AccuRanker's 90% figure comes from a model that does see results-page evidence. No published test measures Claude- or GPT-class models on the "site page vs blog" decision with that context.

**We propose giving Claude the evidence the other layers produce** and asking for constrained JSON (page type, confidence, one-sentence reason). The evidence includes:

- the keyword, the modifier hits and the DataForSEO label with its probability;
- the results-page features and the local-pack position;
- top-10 page-type counts;
- the client's services, cities and brand.

Keep a human override, and log every override as a labelled example for tuning.

### Proposed thresholds

**Our proposal for confident labels:**

- A local pack in the top three positions means "site page", unless six or more of the top 10 organic results are articles.
- Otherwise, a page type with at least 60% of a position-weighted top 10 wins.
- Show **"mixed"** when:
  - no type reaches 50%;
  - DataForSEO's secondary intent is within about 0.15 of the main one;
  - or a local pack sits alongside four or more articles.

For mixed keywords with a local pack, recommend the service or city page as the owner, plus a supporting article. That follows the agency practice of targeting the dominant intent and giving a strong secondary intent its own page ([ClickRank](https://www.clickrank.ai/seo-glossary/f/what-is-fractured-search-intent/); [Siteimprove](https://www.siteimprove.com/blog/search-intent-optimization/)). Intent drifts over time, and Ahrefs tracks it in its Rank Tracker for that reason ([Ahrefs](https://ahrefs.com/blog/keyword-intent/)). Labels should therefore be refreshed, not set once.

## Blog articles earn their place by feeding one money page

### The service page is the hub; articles are spokes that link to it

In the local version of hub-and-spoke, **the service page is the pillar**, not a long guide. Articles answer pre-purchase questions and link to the matching service page. Location pages link back to the service hub ([WordStream](https://www.wordstream.com/blog/topic-clusters-for-local-seo); [Programming Insider](https://programminginsider.com/guide-to-keyword-clustering-for-local-service-businesses/)). Rocks Digital describes the division of labour. Blogs serve people "learning, comparing, or researching". Service pages stay "clean and conversion-focused". Several helpful posts linking to one service page "can signal depth and expertise" on that service ([Rocks Digital](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)). Guides also earn more backlinks than sales pages, and that authority flows to service pages through internal links (same source).

Google gives no ideal link count: "There's no magical ideal number of links". It does set rules:

- Links must be real `<a href>` elements.
- Anchors should be "descriptive, reasonably concise, and relevant". Avoid cramming keywords into them.
- "Every page you care about should have a link from at least one other page on your site."

([Google Search Central](https://developers.google.com/search/docs/crawling-indexing/links-crawlable)). John Mueller lists being "insufficiently linked internally" as a real reason topic pages fail ([SEJ](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)). Anchors to one service page should vary descriptively, and the same anchor should never point at two competing URLs ([Programming Insider](https://programminginsider.com/guide-to-keyword-clustering-for-local-service-businesses/)).

### Shared words are not cannibalization; split impressions on one intent are

"Car insurance phoenix" (transactional, local pack) and "how much is car insurance in phoenix" (an informational cost question) share words but not intent. **Both pages should stay.**

Mueller says several pages ranking for one query "doesn't seem problematic to me just because it's 'more than 1'". He adds that it is "not really 'cannibalization' if it's theoretical", because Search Console shows pages actually shown ([SEJ, Sep 2025](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)). Ahrefs agrees that a top-of-funnel post and a bottom-of-funnel landing page usually do not conflict ([Ahrefs](https://ahrefs.com/blog/keyword-cannibalization)). Yoast makes the same point about a blog post and a services page sharing a term ([Yoast](https://yoast.com/seo-glossary/keyword-cannibalization/)).

On local sites, real cannibalization usually has one of two sources. Either the home page and several service pages chase one broad "[service] [city]" term ([Programming Insider](https://programminginsider.com/guide-to-keyword-clustering-for-local-service-businesses/)), or a blog post targets "service in city". Sterling Sky fixed one case by merging three underperforming posts into a single service page with redirects ([Sterling Sky](https://www.sterlingsky.ca/helpful-blog-content-for-businesses/)).

SE Ranking's fix matrix matches the cause to the fix ([SE Ranking, Sep 2026](https://seranking.com/blog/keyword-cannibalization)):

| Situation | Fix |
|---|---|
| Duplicate page you don't need | 301 redirect |
| Duplicate you must keep live | Canonical tag |
| The wrong page outranks the right one | Internal-link fixes |
| Several thin posts on one topic | Consolidate them |
| Pages share a keyword but serve different intents | Differentiate the intents and keep both |

Ahrefs prefers merging with a 301 and rarely recommends noindex or canonical ([Ahrefs](https://ahrefs.com/blog/keyword-cannibalization)). The evidence to act on is two URLs earning real Search Console impressions for one query, which is the check SE Ranking runs.

### When an article should become a page

Sterling Sky's Carrie Hill puts it this way: **"Blog posts are timely – website pages are timeless."** Valuable evergreen content can become a permanent page with a 301 from the old post ([Sterling Sky](https://www.sterlingsky.ca/should-a-small-business-have-a-blog-in-2021-2/)).

No source quantifies when to promote a post. From the sources above, **we propose three triggers**:

- the article keeps earning impressions on commercial "[service] [city]" variants;
- the results page for its keyword is mostly service or provider pages;
- the keyword names a service the client sells but has no page for.

### Blogging's value for local rankings is real but modest and unproven

Sterling Sky argued in 2021 that "the huge majority of small businesses should not have a blog". One client's blog produced **2 form submissions in a year**, while Sterling Sky's own evergreen guide drove almost 20% of its traffic over 30 days ([Sterling Sky](https://www.sterlingsky.ca/should-a-small-business-have-a-blog-in-2021-2/)). That piece is old, and no independent study isolates blogging's effect on map-pack rankings.

The AI-search picture adds a reason for question-answering content without settling the page-type question. BrightLocal's November 2026 study analysed about 1.97 million citations. **Business websites made up 93% of unique cited domains and 42% of all citations**, and Google Business Profiles 28.5%. It does not break citations down by page type, and it recommends service and location pages that answer customer questions ([BrightLocal](https://www.brightlocal.com/research/local-ai-visibility-study/)). Whitespark found AI Overviews on 68% of local business-type queries ([Whitespark](https://whitespark.ca/blog/case-study-the-prevalence-of-ai-overviews-in-local-search/)).

The implication for reporting: **articles should be judged on informational impressions, clicks and clicks passed to money pages, not on map-pack rank.** Money pages should be judged on commercial rank, map pack and leads.

## One primary keyword per page, with trackers showing the owner

### How many keywords each page type carries

Ahrefs' rule is "pick just one primary keyword and enough secondary keywords to cover a given topic in full". Close variants and synonyms share one page, and secondaries belong in subheadings ([Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)). The average #1 page also ranks top-10 for **nearly 1,000 other relevant keywords**, so a tracked keyword is a sample of what a page wins, not its full reach (same source).

Vendor rules of thumb converge on small numbers:

- 1 primary plus 2–4 secondaries per page ([Brafton](https://www.brafton.com/blog/seo/how-many-keywords-should-i-use/));
- service pages 3–5 related terms, blogs 3–8 ([Oyova](https://www.oyova.com/blog/how-many-keywords-to-use-seo/));
- service pages 3–4 secondaries, short posts 5–6, long-form 10–12 ([seo.ai](https://seo.ai/blog/how-many-seo-keywords-should-i-use-per-page)).

No authoritative source gives counts for home or location pages. Our proposed guide combines these with the page roles above:

| Page type | Primary | Secondary (soft limit) | Notes |
|---|---|---|---|
| Home | 1 (primary service + home city) | 3–5: brand, "near me" variant, top synonym | Must not share its primary with a service page |
| Service | 1 ("[service] [home city]") | 3–5 sub-service and synonym terms | Sub-services with real demand get their own page |
| Location / city / service+city | 1 ("[service] [city]") | 2–4 sub-services as H2s | One city per page |
| About / Contact | Brand-attribute terms | 2–4 | Brand only; no non-brand money terms |
| Blog article | 1 informational question | 3–8, more for long guides | Never a money page's primary keyword |

This sits on top of the tracking advice in the earlier Shockwave playbook: **15–30 tracked money keywords for a single-office client**, sized from one to four keywords per target page ([BrightLocal](https://www.brightlocal.com/learn/what-should-i-do-in-my-first-6-months-with-a-local-seo-client/); [Wallaroo Media / Portent](https://wallaroomedia.com/how-many-keywords-should-you-track-for-seo/)). Blog keywords deserve tracking only where the article targets a question with real demand. They should not crowd money terms out of the cap.

### Rank trackers use the same three mechanisms

Trackers handle page ownership with three features:

- **Tags or groups** by page type, service or location.
- **A target URL per keyword** with a mismatch warning.
- **A landing-page roll-up** per URL.

How each tool implements them:

- **SE Ranking** shows positions in grey when the target URL ranks and **red when another page ranks** ([SE Ranking](https://seranking.com/position-tracking.html)).
- **Ahrefs Rank Tracker** warns "when it's outranked" and shows multiple ranking URLs to catch cannibalization ([Ahrefs](https://ahrefs.com/rank-tracker/)).
- **Advanced Web Ranking** checks "if the right landing pages rank for your keywords" ([AWR](https://www.advancedwebranking.com/help/target-url-tracking-see-if-the-right-landing-pages-rank-for-your-keywords)).
- **AccuRanker's dynamic tags** auto-tag keywords from the ranking URL or title, for example every keyword whose ranking URL contains `/blog/` ([AccuRanker](https://accuranker.com/features/dynamic-tagging)).
- **Semrush** allows five tags per keyword, a Landing Pages report and a Cannibalization report with a "Cannibalization Health" percentage ([Semrush KB](https://www.semrush.com/kb/1066-position-tracking-cannibalization-report)).
- **BrightLocal** advises grouping by services and locations ([BrightLocal](https://www.brightlocal.com/getting-started-with-local-rank-tracker)).

No published agency template formally splits reports into "money pages" and "blog". We infer that split from these features and from the different success measures above.

## What the Rankings page should show for each keyword

### The platform already holds most of the evidence

Four facts from the code shape the design.

**The DataForSEO intent label is already stored.** The platform saves DataForSEO's `main_intent` per keyword and fills gaps with paid `search_intent` lookups during the Ranking now scan ([scan.ts](../../../src/features/rankings/scan.ts); [queries.ts](../../../src/features/rankings/queries.ts)). Layer 2 is already paid for.

**The weekly Google check already downloads the whole results page.** It stores `serp_features` (DataForSEO's `item_types`, up to 40, including `local_pack`, `people_also_ask` and `featured_snippet`) and the client's own local-pack position. It does **not** keep the competitors' URLs and titles ([tracker.ts](../../../src/features/rankings/tracker.ts)). Layer 3 therefore costs nothing extra. Keeping the top 10 organic `url`, `title` and `domain` that `parseResult` already reads would supply page-type counts without another API call.

**Target pages exist, but page kinds are coarse.** Migration 0112 added one target per keyword: a site page, an article or a URL. It also logs `target_lost` events ([0112_keyword_placement.sql](../../../supabase/migrations/0112_keyword_placement.sql)). But `site_pages.kind` only distinguishes `home`, `page`, `post` and `other`. "Service", "city", "about", "contact", "FAQ" and "pricing" need a finer sub-type, derivable from path, title and H1 with the ladder above.

**The platform penalises informational keywords instead of routing them.** Scoring weights informational intent at 0.3. `weakReasons` flags every informational keyword with "People searching this want information, not a business". The scan skips informational terms that miss the client's topic ([scoring.ts](../../../src/features/rankings/scoring.ts); [scan-verdicts.ts](../../../src/features/rankings/scan-verdicts.ts)). Under the new model an on-topic informational keyword is a legitimate blog keyword. **"Weak" should give way to "for a blog article"**, and the low weight should only keep such keywords from crowding money terms out of the cap.

### Proposed labels, evidence order and reasons

Each tracked keyword gets one recommended home and a plain-language reason built from evidence. The decision order:

1. **Brand rules first:** the client's name or domain.
2. **Client-specific rules:** the client's own services and cities, from Rankings settings, decide which service and which city.
3. **Results-page evidence:** local pack, features and page-type counts.
4. **DataForSEO label** as the tiebreaker.
5. **Claude** writes the sentence and handles leftovers.

| Label | Main trigger | Example reason shown in Rankings |
|---|---|---|
| **Site page: Home** | Primary service + home city, "near me", or bare brand | "Local pack at #1 and 8 of 10 results are business pages. This is the client's main service in Phoenix, so the home page should own it." |
| **Site page: Service** | A specific service the client sells (+ home city) | "Names the 'commercial auto' service. Results are service pages with a local pack, so it belongs on that service page." |
| **Site page: City / location** | The primary service + a non-home city the client serves | "Names Scottsdale, a city the client serves without an office. It needs a Scottsdale page with unique local content, not a blog post." |
| **Site page: Contact / About** | Brand + phone, hours, address, reviews, owner | "People searching for the business's phone number. The Contact page should rank first." |
| **Site page: FAQ section** | A question about the client's own offer | "A question about this business's own terms. Answer it in the service page's FAQ." |
| **Blog article** | Question or learning words, cost guide, comparison; mostly article results | "7 of 10 results are guides and People Also Ask shows. Write an article and link it to the 'Renters insurance' page." |
| **Mixed: check the results** | Local pack plus 4+ articles, or no type ≥ 50% | "4 business pages, 4 articles, 2 directories. Let the city page own it and support it with an article." |

The flags that turn the labels into actions:

- **Wrong page ranking:** the target is a money page but a blog post ranks for a buying search.
- **Blog post on a money keyword:** an article's focus keyword equals or closely matches a money page's primary keyword. Warn before publishing.
- **Money keyword with no page:** a buying keyword has no target, which is the top content priority.
- **Promote to page:** the three triggers above.
- **Doorway risk:** many near-identical city pages are planned, citing Google's policy.
- **Split impressions:** two client URLs earn Search Console impressions for one query.

### Proposed reporting split

Group the Rankings table and the monthly report into **money-page keywords** (with map pack, grouped by service × city) and **article keywords** (with clicks passed on). A landing-page roll-up should list each money page's tracked keywords and supporting articles, and flag any money page that no article links to.

## Conclusion

The research changes the question from "is this keyword good?" to **"which page should own it, and does the evidence agree?"** The platform's current scoring treats informational intent as a defect. That made sense when every tracked keyword was assumed to be a money keyword, but it hides the blog half of the strategy. The bigger opportunity is that the expensive part of classification, a live results page, is already bought every week. Shockwave can therefore label keywords with the same results-page evidence AccuRanker and Keyword Insights use, at almost no marginal cost, and show the evidence itself as the "why". That is more convincing to an account manager or client than any intent label.

The open risks are calibration and scope. Every threshold here is a proposal, and the 40% human-disagreement figure means some labels will stay arguable. The feature should therefore show confidence, offer one-click override, and learn from overrides rather than present labels as fact. The thinnest guidance covers pricing pages, FAQ pages, insurance-specific practice, and the Philippine and South African markets. Treat those labels as suggestions until six months of the platform's own Search Console data shows which pages actually win which searches.
