# Automatic classification of keywords: site page (home/service/location) vs blog article

Research date: 2026-12-18. Pricing in USD as stated by vendors on the date fetched.

## SERP-based classification: how practitioners and tools use the top 10 to decide page type

### Takeaway
Every serious tool now derives intent mostly from the live SERP (SERP features, ranking titles/URLs, site types) plus keyword wording, not from the keyword text alone. The practitioner rule is "match the page type Google already ranks". No vendor publishes a hard numeric threshold such as "7 of 10 blog posts = informational". The closest published mechanics are Keyword Insights' "context" (count the top-10 results by type, dominant type wins) and SERP-overlap clustering (4+ shared URLs, or a 40% weighted similarity).

### Cited Findings
- **Keyword Insights "context":** for each keyword it "examines the top 10 Google results and counts how many are informational, transactional, commercial, or other". The dominant context for a cluster decides the content type to create (article, commercial page, product page). Categories: Informational, Commercial, Transactional, Other ("Other" covers home pages and terms pages). Its example is "CBD Oil": the keyword looks transactional, but the context is informational because most results are long-form content, not product pages. It supports all languages, and context is on by default in clustering. — [Keyword Insights docs: Search intent / context](https://docs.keywordinsights.ai/learning-center/the-features/search-intent-context)
- Keyword Insights' clustering looks at "the top 7 search results" for each keyword and uses live, country-specific SERPs. It charges an extra credit for the intent feature. — [Keyword Insights search intent feature page](https://www.keywordinsights.ai/features/search-intent/), [Keyword Insights clustering docs](https://docs.keywordinsights.ai/learning-center/the-features/keyword-clustering/)
- **Semrush** (I/N/C/T labels) uses "a machine-learning algorithm" that considers (1) the SERP features shown, (2) "the presence of words in the keyword that indicate the intention of the user (for example: buy, address, how)" and (3) whether the keyword is branded. It publishes no accuracy figure. — [Semrush KB: How is keyword intent calculated](https://www.semrush.com/kb/1226-how-is-keyword-intent-calculated)
- Semrush allows two intents on one keyword ("make coffee at home" is both informational and commercial). — [Semrush blog: keyword intent](https://semrush.com/blog/keyword-intent/)
- **Ahrefs** has core buckets informational, commercial, transactional and navigational, plus local and branded as "distinct filters in Keywords Explorer". Its "Identify intents" AI feature on SERP results "gives you a percentage breakdown of the search results and how many of the pages that rank fit a specific intent". The same feature runs in Rank Tracker to follow intent shifts over time. — [Ahrefs blog: Keyword intent](https://ahrefs.com/blog/keyword-intent/)
- **Ahrefs Parent Topic:** Ahrefs takes the #1 ranking page for the keyword and finds the query that sends that page the most traffic. It "determines if you can rank for your target keyword while targeting a more general topic instead". Only keywords with regularly updated SERPs have Parent Topic data. Ahrefs does not explicitly say this decides one page vs separate pages. — [Ahrefs Help: What is Parent Topic](https://help.ahrefs.com/en/articles/13040767-what-is-parent-topic-and-how-to-use-it), [Ahrefs Academy: keyword metrics](https://ahrefs.com/academy/how-to-use-ahrefs/ahrefs-seo-metrics/keyword-and-search-traffic)
- **AccuRanker:** an ML model with "more than 100 factors": keyword wording (translated into several languages), ranking titles and descriptions, URLs, SERP features (featured snippets, sitelinks), CPC and Ads competition. It was trained on unlabeled data plus keywords and SERPs hand-labeled by experts. AccuRanker reports "over 90% agreement with human labels". It says 100% is impossible because human raters disagree with each other at rates of up to 40%. — [AccuRanker: How AccuRanker determines search intent with AI](https://www.accuranker.com/blog/how-accuranker-determines-search-intent-with-ai/)
- AccuRanker's signal directions:
  - Transactional: high Ads competition, Amazon listings and commercial domains. A featured snippet counts against it.
  - Informational: video carousels, related questions (PAA) and featured snippets.
  - Navigational: sitelinks and branded or social domains.
  - Commercial: "top" and "best", FAQs, reviews and local results. "Buy" or "sale" counts against it, as does Amazon or Wikipedia ranking.
  - Signals interact: high Ads competition does not automatically mean transactional.
  - Source: [AccuRanker](https://www.accuranker.com/blog/how-accuranker-determines-search-intent-with-ai/)
- **Advanced Web Ranking:** sends a live query and scores four signals: "the words in the keyword, the SERP features Google shows, the titles of ranking pages and the types of sites that rank". Results higher on the page weigh more, the "strongest intent wins", and a secondary intent is shown when it scores "close enough". Weights and thresholds are not published. — [AWR Help: How to analyze search intent](https://www.advancedwebranking.com/help/how-to-analyze-search-intent)
- AWR also notes a coverage problem: database tools such as Semrush and Ahrefs may simply have no intent data for keywords they have not processed. This is more common for new, niche, long-tail or location-specific searches. — [AWR Help](https://www.advancedwebranking.com/help/how-to-analyze-search-intent)
- **SE Ranking** lists six intent types: informational, navigational, transactional, commercial, local, and a new "generative" (AI) intent. Its blog does not document how its tool assigns labels. — [SE Ranking blog: 6 types of search intent](https://seranking.com/blog/search-intent)
- **Practitioner mapping rule (local service businesses):**
  - Local pack + service pages → transactional → service page.
  - Blog posts and guides → informational → blog post.
  - "If 'plumber in Dallas' shows 10 service pages in the results, writing a blog post about plumbing in Dallas will not rank."
  - Informational keywords become blog posts that link to the service pages.
  - This comes from an agency or vendor blog, not a study. — [The Stacc: local keyword research](https://thestacc.com/de/blog/local-keyword-research/)
- **Intent to page-type mapping** used by an enterprise vendor: informational → guide or glossary; commercial → comparison page or buyer's guide; transactional → pricing, demo or signup; navigational → login, support or brand page. Clusters are tagged with a "dominant intent", with no threshold given. — [Siteimprove: search intent optimization](https://www.siteimprove.com/blog/search-intent-optimization/)
- **SERP-overlap clustering (SEJ Python method):**
  - Compare the top 15 URLs per keyword with a position-weighted similarity score from 0 to 1.
  - Keywords with similarity of 40% or more (`simi_lim = 0.4`) go into the same group.
  - The premise: "if the intent for two keywords is the same, then the SERPs are likely to be similar."
  - No accuracy figures are given, and the published code has several bugs.
  - Source: [Search Engine Journal: automate keyword clustering by search intent](https://www.searchenginejournal.com/how-to-automate-seo-keyword-clustering-by-search-intent/539347)
- The thruuu tool groups keywords that share 4+ URLs in the top 10 of Google. One unverified test (a Telegram post with no methodology) claimed 2,000 queries were grouped correctly 33% of the time by string similarity vs 71% by SERP overlap (3+ shared URLs). — [thruuu: keyword clustering with search intent](https://thruuu.com/blog/keyword-clustering-with-search-intent/); [Telegram KeywordLabNumbers (unverified)](https://t.me/s/KeywordLabNumbers?before=19)

### Inferences
- The method that best matches industry practice and can be explained to users: fetch the top 10 organic results plus SERP features, label each result's page type (homepage / service-or-category / location / blog-article / listicle / directory-aggregator / forum-UGC / product / other), and compute the share of each type. The keyword is labeled with the dominant type, and the counts are kept as the "why" (for example, "7 of 10 results are blog posts; PAA and featured snippet present"). This is the Keyword Insights "context" approach, made explicit.
- Because no vendor publishes thresholds, the platform must pick its own. A reasonable starting point is: dominant type ≥ 60% of the top 10 → confident label; no type ≥ 50% → "mixed". Weight positions 1-3 higher, as AWR does. Tune these against hand-labeled samples. These numbers are my proposal, not sourced figures.
- Labels should be refreshed periodically, since tools such as Ahrefs Rank Tracker explicitly track intent shifts.

### Gaps
- No vendor or study publishes a numeric rule such as "7/10 blog results → informational". Every threshold found is either unpublished (AWR's "close enough") or applies to clustering, not intent (40% similarity, 4+ shared URLs).
- Moz, Surfer and Clearscope intent methods were not found or documented in this round of searching. Surfer and Clearscope mainly derive content type and length from SERP competitors, but I did not verify their docs.
- Semrush and Ahrefs publish no accuracy rates for their intent labels.

## DataForSEO specifically: Labs search intent fields, SERP API item types, pricing

### Takeaway
DataForSEO gives two building blocks:
- A cheap ML intent label: Labs `search_intent`, with 4 labels plus a probability and secondary intents, and `search_intent_info` embedded in other Labs endpoints.
- The raw SERP: the SERP API, with typed items such as `organic`, `local_pack`, `people_also_ask`, `featured_snippet` and `ai_overview`, each with URL, title, breadcrumb and description, but **no page-type field**.

The intent label does not distinguish "service page" from "blog", so page type must be derived by the platform from SERP items.

### Cited Findings
- **Labs Search Intent endpoint:** `POST /v3/dataforseo_labs/google/search_intent/live`. It takes up to 1,000 keywords per request, converts keywords to lowercase, and allows one task per Live call.
  - Returns `keyword_intent` {label, probability (1 = highest)} and `secondary_keyword_intents` [{label, probability}], which can be null.
  - Labels: `informational`, `navigational`, `commercial`, `transactional`.
  - The system "has been trained to detect four types of search intent" from keyword and search-results data.
  - Rate limits: up to 10,000 calls/min, at most 30 simultaneous.
  - Source: [DataForSEO docs: search_intent/live](https://docs.dataforseo.com/v3/dataforseo_labs/google/search_intent/live/)
- A later update says the endpoint no longer requires a language. — [DataForSEO update: search intent API no longer requires language](https://dataforseo.com/update/search-intent-api-no-longer-requires-language)
- **How it is produced:** a "custom machine learning algorithm" that combines "linguistic keyword properties and data from Google search results", trained on "extensive datasets of keywords and search results". **No quantified accuracy is published.** The article itself says intent identification in general "is likely to have a high margin of error". — [DataForSEO blog: keyword search intent API](https://dataforseo.com/blog/keyword-search-intent-api-for-google-seo)
- **`search_intent_info`** {`main_intent`, `foreign_intent`, `last_updated_time`} appears in Labs keyword endpoints. The blog lists the intent algorithm as used in Keywords For Site, Related Keywords, Keyword Suggestions, Keyword Ideas, Search Intent, Keywords For Categories, Top Searches, Ranked Keywords and Page Intersection. The field structure is explicitly shown in the Keywords For Site and Keyword Ideas samples. — [DataForSEO blog](https://dataforseo.com/blog/keyword-search-intent-api-for-google-seo)
- **Pricing (Labs):** Search Intent costs $0.012 per task + $0.00012 per keyword, so 1,000 keywords ≈ $0.132. Other Labs Google endpoints cost $0.012 per task + $0.00012 per item. — [DataForSEO Labs pricing](https://dataforseo.com/pricing/dataforseo-labs/dataforseo-google-api)
- **Pricing (SERP API, Google Organic):** per SERP of 10 results. Result type (regular, advanced or HTML) does not change the price.

  | Mode | Per SERP | Per 1,000 SERPs |
  |---|---|---|
  | Standard queue | $0.0006 | $0.60 |
  | Priority queue | $0.0012 | $1.20 |
  | Live | $0.002 | $2.00 |

  Depth over 10 bills one extra base price per extra 10 results, so depth 15 is billed as 20. — [DataForSEO SERP API pricing](https://dataforseo.com/pricing/serp/google-organic-serp-api)
- **SERP API item types** (Organic Live Advanced) include `answer_box`, `app`, `carousel`, `multi_carousel`, `featured_snippet`, `local_pack`, `organic`, `paid`, `people_also_ask`, `map`, `ai_overview` and about 40 others. They are listed in `item_types`.
  - Organic items return `domain`, `title`, `url`, `breadcrumb`, `website_name`, `description`, `rating`, `price`, `rank_group`, `rank_absolute` and others.
  - Local_pack items return `title`, `domain`, `phone`, `booking_url`, `url`, `is_paid`, `rating` and `cid`.
  - **There is no page-type or content-type field.** `is_featured_snippet` is marked outdated.
  - Default depth is 10, maximum 200.
  - Source: [DataForSEO docs: Google organic live advanced](https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/)

### Inferences
- A cheap pipeline:
  1. Use Labs `search_intent_info` / `search_intent` (≈ $0.00012 per keyword) as a prior.
  2. For keywords that matter, pull one Standard-queue SERP (≈ $0.0006) and derive page type from the `item_types` list (local_pack, map, PAA, featured_snippet, ai_overview, shopping) and from organic `url`/`breadcrumb`/`title`/`domain`.
  - For 1,000 keywords both steps cost roughly $0.13 + $0.60. These figures are calculated from the cited prices.
- `commercial` / `transactional` from DataForSEO maps well to "site page" candidates, and `informational` maps to "blog" candidates. But a "service near me" keyword and a "best X" keyword are both commercial, and only the SERP (local_pack, directory domains, listicle titles) separates "service/location page" from "comparison article".
- The probability and secondary-intent values can drive a "mixed intent" flag, for example when the secondary probability is within some margin of the main one. That margin is a design choice, not documented.

### Gaps
- No published accuracy, model architecture or refresh cadence for DataForSEO intent. `last_updated_time` shows when a label was computed.
- I did not verify whether `foreign_intent` is a list of secondary intents in every Labs endpoint (the name suggests it).
- Supported languages and locations for the intent model are not stated on the endpoint page.

## Rule-based keyword modifiers and their failure cases

### Takeaway
Modifier lists (how/what/why → informational; best/top/review/vs → commercial; buy/price/order/hire/book → transactional; brand/login → navigational; "near me"/city names → local) are fast and free. They are a useful first pass or tiebreaker, but they fail on head terms, ambiguous terms and "best X" queries. Sources even disagree on where "best"/"vs" belong. SERP evidence should override modifiers.

### Cited Findings
- Semrush uses intent words in the keyword ("buy, address, how") as one of three inputs to its ML label. — [Semrush KB](https://www.semrush.com/kb/1226-how-is-keyword-intent-calculated)
- Typical modifiers, from Semrush and Search Engine Land:
  - Informational: who/what/when/where/why/how.
  - Commercial: "best", "review", "vs" (e.g. "best dog food for small dogs", "semrush review").
  - Transactional: "buy", "order", "free trial", plus non-purchase actions such as "download" and "sign up".
  - Navigational: brand names, site names, "login".
  - Sources: [Semrush: 4 types of keywords](https://semrush.com/blog/types-of-keywords-commercial-informational-navigational-transactional), [Search Engine Land: search intent guide](https://searchengineland.com/guide/search-intent-seo)
- Sources disagree: some tutorials call "best"/"versus" queries transactional, Semrush calls them commercial. — [Semrush: types of keywords](https://semrush.com/blog/types-of-keywords-commercial-informational-navigational-transactional)
- AccuRanker's model treats "best"/"top" as commercial and "buy"/"sale" as transactional. It notes that features interact, so no single word decides the label. — [AccuRanker](https://www.accuranker.com/blog/how-accuranker-determines-search-intent-with-ai/)
- Failure case documented by Keyword Insights: "CBD Oil" looks transactional by wording, but the SERP is mostly long-form informational content. — [Keyword Insights docs](https://docs.keywordinsights.ai/learning-center/the-features/search-intent-context)
- Siteimprove suggests simple n-grams for obvious modifiers ("how to", "near me", "buy") and embeddings for semantic grouping, then tagging each cluster with a dominant intent. — [Siteimprove](https://www.siteimprove.com/blog/search-intent-optimization/)
- An ORCAS-I-style rule and weak-supervision classifier (keyword and heuristic labeling functions, majority vote) reached macro P 0.865 / R 0.701 / F1 0.743 on informational/navigational/transactional query intent. High precision and lower recall is typical of rules. — [Alexander & de Vries 2025, arXiv 2504.21398](https://arxiv.org/html/2504.21398v2)

### Inferences
- For a local-service platform, a modifier dictionary worth keeping. These lists are compiled from the sourced examples plus my own domain-specific additions, which are not from a single source.
  - Local / service-page signals: "near me", city/suburb/state names, "in [city]", "service(s)", "company", "contractor", "repair", "installation", "cost"/"price"/"quote", "hire", "emergency", "24/7", "best [service] in [city]".
  - Blog signals: how/what/why/when/can/does/should, "guide", "tips", "ideas", "checklist", "signs", "vs" (for concept comparisons), "DIY", "meaning", "examples".
- Known failure modes to expect:
  - Head terms with no modifier (e.g. "roof repair") are usually local-pack/service SERPs.
  - "Cost of X" is often answered by blog-style cost guides even for service businesses.
  - "Best X in [city]" SERPs are often dominated by directories and listicles (Yelp, Angi), not service pages.
  - Questions with local modifiers can still show a local pack.
  - These are why SERP evidence should win.

### Gaps
- No authoritative, published "near me" / local modifier list from Semrush or Ahrefs was found.
- No measured precision or recall for modifier-only classification on commercial SEO keyword sets. The ORCAS-I figures are on web-query logs, not SEO keyword lists.

## Local pack / map pack as a signal for service/location pages and Google Business Profile

### Takeaway
A local pack (DataForSEO `local_pack` / `map` items) is the strongest single signal that a keyword belongs to service or location pages plus the Google Business Profile, not a blog post. Practitioners treat a local pack above the organic results as "strong local intent".

### Cited Findings
- "Local packs tend to show up for searches with commercial intent", usually at the top of the page. — [Semrush KB: SERP features local pack](https://www.semrush.com/kb/1340-serp-features-local-pack)
- Keywords where "the local pack appears above organic results … signal strong local intent and require both a service page and an optimized Google Business Profile." The same source maps local pack + service pages → service page, and says informational keywords become blog posts linking to those service pages. This is an agency blog, and its client-results claims are marketing. — [The Stacc: local keyword research](https://thestacc.com/de/blog/local-keyword-research/)
- AccuRanker's model links local results with navigational and commercial intent, not informational. — [AccuRanker](https://www.accuranker.com/blog/how-accuranker-determines-search-intent-with-ai/)
- SE Ranking defines local intent as focused "on nearby services or businesses". — [SE Ranking blog](https://seranking.com/blog/search-intent)
- DataForSEO's SERP API returns `local_pack` items with `title`, `domain`, `url`, `phone`, `rating`, `cid`, `booking_url`. `rank_absolute` shows whether the local pack sits above the organic results. — [DataForSEO docs](https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/)

### Inferences
- Rule: local_pack present and in positions 1-3 (`rank_absolute`) → classify as "site page: service/location + GBP" with high confidence, unless 6+ of 10 organic results are articles. Store "local pack at position N" as the explanation. This is a proposal derived from the cited practice.
- The domain of a local-pack entry also lets the platform check whether the client's own GBP already appears.
- Directory domains (yelp.com, angi.com, thumbtack.com, bbb.org, homeadvisor.com) ranking organically are another local-commercial signal. They tell the user the keyword is "site page / GBP / citations", not a blog. This is my inference; no source quantified it.

### Gaps
- No study quantifies how often local-pack keywords are won by service pages vs location pages vs homepages.
- Local pack presence depends on the location used for the SERP check. A city-level location vs country-level location changes results, and the sources found do not quantify this.

## Classifying a ranking URL as blog vs service/location page automatically

### Takeaway
Use layered evidence. First the URL path (/blog/, /news/, /articles/, date patterns vs /services/, /locations/, /[city]/, root "/"). Then title patterns and breadcrumbs from SERP data. Finally, when needed, page HTML (schema.org `@type`: Article/BlogPosting/NewsArticle vs Service/LocalBusiness/Product; author and date bylines). Paths alone are wrong often enough that enterprise tools fall back to page content for ambiguous URLs.

### Cited Findings
- Botify segments pages by path rules, e.g. `/blog/*` → BlogPosting object, `/blog/` → blog homepage, and similar rules for `/category/*` and `/search/*`. — [Botify: classifying pages by purpose](https://support.botify.com/en/articles/10518472-classifying-pages-by-purpose)
- Profound groups URL paths (e.g. /blog/, /pricing) into page types. When a path is ambiguous, it uses page evidence: title, meta description, headings and visible text. — [Profound: page type methodology](https://docs.tryprofound.com/agent-analytics/page-type-methodology)
- Google says it does not distinguish between blog posts and pages for indexing and ranking. Page-type labels are for the platform's own reporting and mapping, not a ranking input. — [Search Engine Journal: Google doesn't rank pages different from posts](https://www.searchenginejournal.com/google-doesnt-rank-pages-different-from-posts/409746/)
- DataForSEO organic results include `url`, `breadcrumb`, `title`, `description`, `website_name`. These are enough for path, breadcrumb and title heuristics without fetching the page. — [DataForSEO docs](https://docs.dataforseo.com/v3/serp/google/organic/live/advanced/)

### Inferences
- Suggested heuristic ladder (my synthesis of the above):
  1. **Homepage:** path is `/` or empty.
  2. **Blog/article:** path contains /blog/, /news/, /articles/, /guides/, /resources/, /insights/, /learn/, or a /YYYY/MM/ date segment. Or the title is a question, starts with "How to", or contains "Guide", "Tips", "Ideas", "vs", "What is", or a listicle pattern ("10 best…", "Top 7…").
  3. **Service/location page:** path contains /services/, /service/, /locations/, /areas/, /service-area/, or a city slug matching the target city. The title follows the pattern "[Service] in [City] | [Brand]" or "[Service] [City]".
  4. **Directory/aggregator:** domain is on a maintained list (Yelp, Angi, HomeAdvisor, Thumbtack, BBB, Houzz, Expertise.com, Reddit, Quora, YouTube, Wikipedia).
  5. **Fallback:** fetch the HTML and read the JSON-LD `@type` (BlogPosting/Article/NewsArticle → article; Service/LocalBusiness/subtypes, Product, Offer → commercial page), plus byline and date presence. Use an LLM on title + H1 + first 500 words only when still ambiguous.
- For the client's own site, the platform already knows its page inventory (CMS collections such as blog vs pages). Its own URLs can be typed exactly, so heuristics are only needed for competitor URLs in the SERP.

### Gaps
- No public benchmark of URL-path or schema-based page-type classification accuracy was found.
- No source quantified how often small-business sites misuse schema (e.g. BlogPosting on service pages). This is anecdotally common, but unsourced here.

## Using LLMs to classify intent: reported accuracy and best practice

### Takeaway
LLMs on the keyword string alone are mediocre. Research on short-query intent shows zero- or few-shot LLMs well below a rules/weak-supervision baseline in precision (F1 0.38-0.69 vs 0.74). Fine-tuned models get close (0.77 F1). Commercial tools that give the model SERP features and titles report about 90% agreement with humans, and human raters themselves disagree up to 40%. Best practice: give the LLM the SERP evidence, constrain the output to a fixed label set with a confidence score, and validate on a labeled sample.

### Cited Findings
- **Alexander & de Vries (2025)** on Broder intents (informational/navigational/transactional), ORCAS-I gold test set, macro P/R/F1:

  | Approach | P | R | F1 |
  |---|---|---|---|
  | ORCAS-I weak-supervision baseline | 0.865 | 0.701 | 0.743 |
  | LLaMA-3.1-8B, definitions only | | | 0.377 |
  | LLaMA-3.1-8B, few-shot | | | 0.577 |
  | LLaMA-3.1-70B, definitions only | | | 0.610 |
  | LLaMA-3.1-70B, definitions + keywords | 0.692 | 0.703 | 0.693 |
  | LLaMA-3.1-70B, few-shot | 0.605 | 0.737 | 0.631 |
  | LLaMA-3.1-8B fine-tuned (60K examples) | | | 0.757 |
  | LLaMA-3.1-8B fine-tuned (45K random + 15K high-confidence) | | | 0.769 |

  - LLMs reach higher recall but "continue to struggle with precision".
  - Chain-of-thought ("clue-and-reasoning") prompting did not help.
  - The authors recommend LLMs for high-recall candidate generation, filtered or re-ranked by the rule-based classifier.
  - Source: [arXiv 2504.21398](https://arxiv.org/html/2504.21398v2)
- The same paper cites prior work: GPT-4 resolved query ambiguity correctly only about 30% of the time on an ambiguity-annotated dataset, and LLMs still pick a candidate label when none is correct or produce out-of-set labels. — [arXiv 2504.21398](https://arxiv.org/html/2504.21398v2)
- AccuRanker's model, fed SERP titles, URLs, features and CPC, reports "over 90% agreement with human labels". Its human inter-rater disagreement runs up to 40%. — [AccuRanker](https://www.accuranker.com/blog/how-accuranker-determines-search-intent-with-ai/)
- No independent head-to-head test of ChatGPT intent labels vs Semrush or Ahrefs was found. Practitioner guidance is to use ChatGPT for bulk labeling and verify with SERP data. Semrush could match only about 30% of the ChatGPT prompts it studied to known Google intent, because the rest were too rare to appear in its database. — [HubSpot: ChatGPT for SEO](https://blog.hubspot.com/marketing/chatgpt-for-seo), [Semrush study news](https://www.semrush.com/news/379285-new-semrush-study-reveals-chatgpt-search-trends-insights-from-80-million-clickstream-records/)
- Microsoft/Bing research used GPT-4 to build and apply an intent taxonomy to search and chat logs, with human assessors validating the output. — [arXiv 2309.13063](https://arxiv.org/html/2309.13063v3)

### Inferences
- For this platform, an LLM should be the explainer and tiebreaker, not the primary classifier. Feed it the structured evidence:
  - the keyword;
  - Labs main_intent with its probability;
  - SERP features present (local_pack, PAA, featured_snippet, ai_overview, shopping);
  - the top-10 page-type counts computed by rules;
  - the client's business type and service list.
- Ask for constrained JSON: `{page_target: "homepage"|"service"|"location"|"blog"|"mixed", confidence, reason}`. That yields a plain-English "why" grounded in observable data.
- Keep a human-override field, and log overrides as training/evaluation labels.

### Gaps
- No published accuracy for GPT-4-class or Claude-class models on SEO keyword intent with SERP context. The cited paper used LLaMA 3.1 on query logs without SERP context.
- No study measures LLM accuracy specifically on the "site page vs blog" decision, as opposed to I/N/C/T.

## Mixed / fractured intent keywords: how tools flag them and what agencies do

### Takeaway
Tools surface mixed intent as multiple labels or percentage breakdowns: Semrush dual labels, Ahrefs "Identify intents" percentages, AWR secondary intent when "close enough", DataForSEO secondary intents with probabilities. There is no standard "fractured" flag or numeric threshold. Agencies generally (a) target the dominant intent with the primary page, (b) create a separate page for a significant secondary intent rather than forcing one page to serve both, and (c) re-check over time.

### Cited Findings
- Semrush can assign two intents (e.g. "make coffee at home" = informational + commercial). — [Semrush blog: keyword intent](https://semrush.com/blog/keyword-intent/)
- Ahrefs' AI "Identify intents" gives a percentage breakdown of ranking pages by intent, and it can be tracked over time in Rank Tracker. — [Ahrefs blog](https://ahrefs.com/blog/keyword-intent/)
- AWR shows a secondary intent when it scores "close enough" to the strongest. — [AWR Help](https://www.advancedwebranking.com/help/how-to-analyze-search-intent)
- DataForSEO returns `secondary_keyword_intents` with probabilities. — [DataForSEO docs](https://docs.dataforseo.com/v3/dataforseo_labs/google/search_intent/live/)
- Fractured intent: Google "hedges" by serving a mixed SERP for several user journeys. Guidance is to target specific intent segments with focused content rather than satisfying all interpretations on one page. Search intent shifts with trends, seasons and algorithm updates. — [ClickRank glossary: fractured search intent](https://www.clickrank.ai/seo-glossary/f/what-is-fractured-search-intent/), [thruuu: is my content answering too many intents](https://thruuu.com/blog/search-intent-optimization/)
- Siteimprove: split ambiguous queries "by target audience segment, use case, or funnel stage". When two pages split impressions for the same terms in GSC, "consolidate or differentiate them". — [Siteimprove](https://www.siteimprove.com/blog/search-intent-optimization/)

### Inferences
- Proposed platform behavior (synthesis, not a sourced standard). Label "mixed" when:
  - no page type reaches 50% of the top 10; or
  - DataForSEO's secondary intent probability is within about 0.15 of the main intent; or
  - a local pack coexists with 4+ article results.
- For mixed keywords, recommend the service/location page as primary owner when a local pack is present, with a supporting blog post that links to it. Otherwise recommend the dominant type.
- Show the evidence ("4 service pages, 4 articles, 2 directories; local pack at #1") so the user can judge.
- Use the client's own GSC data as ground truth after publishing. If a blog post earns impressions for a keyword assigned to a service page, flag possible cannibalization, following Siteimprove's "split impressions" check.

### Gaps
- No tool documents a numeric threshold for "mixed".
- No study measures whether one hybrid page or two separate pages perform better on fractured local-service SERPs.
