# How Blog Articles Support Local Money Pages, and How Agencies Organise and Report Keywords by Page Type

Scope: local service businesses (US), agency practice, sources from 2021 to 2026, mostly 2023 to 2026. Researched 2026-12-18.

## 1. Topic clusters / hub-and-spoke for local service businesses: how blogs feed service pages, and internal linking rules

### Takeaway
For a local service business, the "pillar" or hub is the service page (and its location variants), not a long blog guide. Blog posts are informational spokes that answer pre-purchase questions and link in context to the matching service page with descriptive anchor text. Google gives no ideal link count. It asks for crawlable `<a href>` links, descriptive and concise anchors, and at least one internal link to every page that matters.

### Cited Findings
- Blogs and service pages do different jobs. Blogs serve people who are "learning, comparing, or researching" and are a "longer sell". Service pages are for people ready to hire, so they stay short and direct with a clear CTA. Supporting blogs should link to the relevant service page, which should stay "clean and conversion-focused". Several helpful blogs linking to one service page "can signal depth and expertise" on that service — [Rocks Digital, Lissa Duty, Dec 23 2025](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)
- Guides and tips earn more backlinks than sales pages, so they raise overall site authority, which can then reach service pages through internal links — [Rocks Digital](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)
- Local hub-and-spoke pattern: the main service page is the hub, and location pages link back to it (plus to sibling location pages). Informational blog posts (example: a bed-bug post) link to the matching service page (example: a heat-treatment page) — search-result summaries of [WordStream: topic clusters for local SEO](https://www.wordstream.com/blog/topic-clusters-for-local-seo), [Programming Insider: keyword clustering for local service businesses](https://programminginsider.com/guide-to-keyword-clustering-for-local-service-businesses/), [Thrive Agency](https://thriveagency.com/news/why-local-businesses-need-topic-clusters/), [Ranktracker](https://www.ranktracker.com/blog/keyword-clustering-local-services). These are agency or vendor blogs.
- Location pages should get links from the main navigation, the relevant service pages and local blog content such as community or area guides. Their NAP should match the Google Business Profile — [Robben Media: internal linking for local SEO](https://robbenmedia.com/?p=27923); [The Ad Firm](https://www.theadfirm.net/advanced-internal-linking-tactics-to-deepen-local-topical-relevance/) (search-result summary)
- When several pages chase the same broad term, the local-specific fix is one dedicated service page per keyword cluster, with blog posts linking to it using consistent anchor text. Avoid identical anchors pointing at multiple competing URLs — [Programming Insider](https://programminginsider.com/guide-to-keyword-clustering-for-local-service-businesses/) (search-result summary)
- Google on links: it "generally" follows only `<a>` elements with `href`. "Good anchor text is descriptive, reasonably concise, and relevant to the page that it's on." Avoid "click here" and "read more". "Resist the urge to cram every keyword." "The words before and after links matter." Don't place links back to back — [Google Search Central: Link best practices](https://developers.google.com/search/docs/crawling-indexing/links-crawlable)
- Google on internal links: "Every page you care about should have a link from at least one other page on your site." Also: "There's no magical ideal number of links a given page should contain" — [Google Search Central](https://developers.google.com/search/docs/crawling-indexing/links-crawlable)
- Google's John Mueller (via SEJ) gives "insufficiently linked internally" as a real reason pages on one topic fail to rank. It is listed alongside near-duplicate pages — [Search Engine Journal, Sep 22 2025](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)
- SE Ranking recommends internal link optimisation as the fix when an "overshadowing" page outranks a more relevant one, with both pages kept. It attributes to Mueller (without a direct quote) the view that internal linking is one of the most effective ways to tell Google which pages matter most — [SE Ranking, Sep 11 2026](https://seranking.com/blog/keyword-cannibalization)
- Sterling Sky (Carrie Hill, quoted): "Blog posts are timely – website pages are timeless." Their advice is to prioritise building out core service pages. Valuable evergreen content should become a page, possibly within a silo structure with a 301 from the old post, not stay a dated blog post — [Sterling Sky, Colan Nielsen, Jan 19 2021](https://www.sterlingsky.ca/should-a-small-business-have-a-blog-in-2021-2/)

### Inferences
- For our app, every published article should carry a "supports → service page URL" relationship (one primary target money page) plus an expected in-body contextual link to that page. The Rankings page can then show each money page's supporting articles and flag articles with no link to a money page.
- Anchor text for blog → service links should be a descriptive variant of the service page's primary keyword. It should not be an exact-match anchor repeated in every post, and the same anchor should never point at two different URLs.
- A useful audit rule: flag money pages that have zero inbound links from articles (orphaned from the cluster). Google's minimum bar is "at least one" internal link.

### Gaps
- The figures "4–6 spoke pages per service cluster" and "5–10 internal links per 2,000 words" appeared in search summaries of agency blogs. I could not tie them to a specific page, so they are excluded as unverified. No Google guidance gives link counts.
- HubSpot's pillar-cluster article was not fetched. Its B2B pillar model (long pillar guide as hub) differs from the local model (service page as hub), and I have no primary HubSpot quote on local businesses.

## 2. Cannibalization between a blog post and a service page: detection, fixes, Google's view

### Takeaway
A blog post and a service page that share words, such as "car insurance phoenix" and "how much is car insurance in phoenix", are usually not cannibalising each other. They serve different intent (informational vs transactional), and Google says more than one ranking URL is not a problem in itself. It becomes a real problem only when both pages target the same intent and Search Console shows them swapping or splitting impressions for the same query. The fix then depends on intent. With different intent, differentiate the pages and link post → service page. With the same intent, consolidate into one page with a 301 redirect. Canonical and noindex are rarely the right tools.

### Cited Findings
- **Google's position (John Mueller):** multiple pages ranking for the same query "doesn't seem problematic to me just because it's 'more than 1'". Also: "Search Console shows data for when pages were actually shown, it's not a theoretical measurement… it's not really 'cannibalization' if it's theoretical", and "Reduce unnecessary duplication and spend your energy on a fantastic page" — [Search Engine Journal, Sep 22 2025](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)
- SEJ reports Mueller's view that multiple pages ranking for the same phrase can be "a good thing". The term "cannibalization" often becomes a catch-all for "pages not ranking the way I want". The likelier causes are weak interlinking and poor intent match — [SEJ](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/); [Stan Ventures summary](https://www.stanventures.com/news/google-answers-seo-question-about-keyword-cannibalization-should-we-even-worry-4472/)
- **Ahrefs definition and stance:** cannibalization means multiple pages target the same or similar keywords and that hurts organic performance. It is often overstated, and pages with different intent for the same keyword are usually not a real problem. A top-of-funnel blog post vs a bottom-of-funnel landing page is the example of differing intent — [Ahrefs, Joshua Hardwick, updated Jan 10 2024](https://ahrefs.com/blog/keyword-cannibalization)
- **Ahrefs detection:** content audit; Site Explorer ranking history for the keyword; `site:yourdomain.com "topic"`; appending `&filter=0` to a Google results URL to remove host clustering; the "Multiple URLs only" toggle in Organic keywords, which needs manual SERP checks because it is not always reliable — [Ahrefs](https://ahrefs.com/blog/keyword-cannibalization)
- **Ahrefs fixes:** consolidate or merge and 301 (this pools links); update internal links that pointed at the old URL; delete and redirect only if you are "100% certain" the page has no business value. Ahrefs rarely recommends noindex (the page can't rank), canonical (only for near-duplicates) or "de-optimising" — [Ahrefs](https://ahrefs.com/blog/keyword-cannibalization)
- **SE Ranking fix matrix:** 301 for duplicate pages you don't need; canonical for duplicates you must keep live; internal link optimisation when the wrong page outranks the right one; consolidation of several thin posts; noindex for tag or parameter pages; **intent differentiation when pages share a keyword but serve different intents (both stay)**. Example: an informational "how to choose an oak bed" post and a transactional oak-bed product page can both target the keyword — [SE Ranking, Sep 11 2026](https://seranking.com/blog/keyword-cannibalization)
- **GSC detection:** filter Performance by query, open the Pages tab, and look for multiple URLs earning impressions or clicks — [SE Ranking](https://seranking.com/blog/keyword-cannibalization). Mueller says GSC reflects pages actually shown, so two URLs with real impressions for one query is the concrete evidence — [SEJ](https://www.searchenginejournal.com/google-answers-seo-question-about-keyword-cannibalization/556472/)
- **Yoast:** a blog post and a services page can both target "content marketing" without a problem, because one is informational and the other transactional — [Yoast](https://yoast.com/seo-glossary/keyword-cannibalization/) (search-result summary)
- **Neil Patel:** if merging isn't an option, re-optimise each page around a distinct intent. Give each page its own target keyword and adjust the H1, title, URL where feasible, and opening paragraphs. Otherwise choose a primary page, merge the overlapping content and 301 the weaker URLs — [Neil Patel](https://neilpatel.com/blog/keyword-cannibalization/) (search-result summary). Semrush says redirects should stay for at least a year — [Semrush](https://www.semrush.com/blog/keyword-cannibalization-guide/) (search-result summary)
- **Impression Digital:** a guide and a service page that both mention a keyword are not necessarily cannibalising if each has its own primary keyword — [Impression Digital](https://www.impressiondigital.com/blog/keyword-cannibalisation-complete-guide/) (search-result summary)
- **Local pattern:** on local sites, cannibalization most often happens when the homepage and several service pages all chase one broad "[service] [city]" term — [Programming Insider](https://programminginsider.com/guide-to-keyword-clustering-for-local-service-businesses/) (search-result summary)
- **Tool-level detection** (details in Section 5): Semrush Position Tracking has a Cannibalization report with a "Cannibalization Health" score, defined as the % of campaign keywords free of issues — [Semrush KB 1066](https://www.semrush.com/kb/1066-position-tracking-cannibalization-report). SE Ranking turns positions red when a page other than the target URL ranks — [SE Ranking](https://seranking.com/blog/keyword-cannibalization). Ahrefs Rank Tracker warns when the target URL is outranked — [Ahrefs Rank Tracker](https://ahrefs.com/rank-tracker/)

### Inferences
- In the user's example, "car insurance phoenix" (transactional, local pack and service-page SERP) vs "how much is car insurance in phoenix" (informational, cost question) is a textbook case for intent differentiation. Keep both. The post links to the service page, and the service page may link back to the cost post as supporting detail. The post's title, H1 and meta should not use the bare "car insurance phoenix" head term.
- The app can detect cannibalization cheaply from GSC data: for each tracked keyword, count the distinct pages with impressions over the last 28 days. If more than one page appears and one of them is not the assigned target URL, raise a flag. If the competing page is a blog post and the target is a money page, suggest "differentiate + add a link to the target". This follows Mueller's "real impressions, not theoretical" standard and SE Ranking's red-position logic.
- Article generation should block or warn when a new article's primary keyword equals, or is a close variant of, a money page's primary keyword. This is prevention before publication.

### Gaps
- Mueller's original post (platform and date) was not retrieved. Only SEJ's quotes are available.
- No controlled study was found that measures how often a blog post outranks a local service page for a commercial "[service] [city]" query.

## 3. How many primary and secondary keywords per page type; keyword clustering

### Takeaway
Industry consensus is one primary keyword per page plus a small set of secondary keywords (synonyms, subtopics, long-tail variants) that share the same SERP and intent. Typical guidance is about 2–5 secondary keywords for service and blog pages, more for long-form posts. Google treats close variants and synonyms as one intent, so cluster keywords whose SERPs overlap onto one page and never split them across pages. No authoritative source gives counts for home or location pages. The per-page-type numbers are vendor rules of thumb.

### Cited Findings
- Ahrefs: "pick just one primary keyword and enough secondary keywords to cover a given topic in full." Google handles close variations, misspellings and synonyms with the same intent, so each one does not need its own page. Secondary keywords should be used as subtopics (H2–H6), not stuffed in — [Ahrefs, Mateusz Makosiewicz, Jan 11 2023](https://ahrefs.com/blog/how-many-seo-keywords/)
- Ahrefs data: the average #1-ranking page also ranks in the top 10 for "nearly 1,000 other relevant keywords". Example: a page targeting a 1,400/month keyword ranks for 463 keywords (156 in the top 10) — [Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)
- Ahrefs on clustering: its Parent Topic feature groups keywords. Two keywords whose SERPs show nearly the same results can share a page (implied SERP-overlap clustering). On-page: primary keyword in title, H1 and URL, secondaries in subheadings — [Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)
- Rule-of-thumb counts from vendor blogs (not Google or Ahrefs):
  - 1 primary + 2–4 secondary per page — [Brafton](https://www.brafton.com/blog/seo/how-many-keywords-should-i-use/)
  - 1 primary + 3–5 secondary. Service pages carry 3–5 service-related terms; blog posts 3–8 supporting terms — [Oyova](https://www.oyova.com/blog/how-many-keywords-to-use-seo/)
  - Blog posts 1 primary + 2–4 secondary; service pages 1 primary + 3–5 secondary — [Writesonic](https://writesonic.com/blog/how-many-seo-keywords-per-page)
  - Service pages 1 primary + 3–4 secondary. Blogs scale with length: small posts 5–6 secondary, long-form 10–12 — [seo.ai, Apr 24 2024](https://seo.ai/blog/how-many-seo-keywords-should-i-use-per-page)
  (All via search-result summaries.)
- Commercial modifiers ("services", "company", "near me", "quote", "pricing for [service]") mark a keyword for a service page. Question forms, "how much does X cost", "best", "vs", "is X worth it" and objection-handling topics mark it for a blog post — [Rocks Digital, Dec 2025](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)

### Inferences
- Suggested data model: each page (home, service, location, article) has exactly one `primary_keyword` and 0–N `secondary_keywords`, with a soft warning above about 5 for money pages and about 10 for articles. A keyword can be primary on only one page site-wide (uniqueness constraint). That constraint is the anti-cannibalization guard.
- Suggested page-type roles: the home page takes the brand + broadest "[core service] [city]" term. Service pages take "[service] [city]" and synonyms. Location pages take "[service] [suburb/city]". Articles take informational, question and cost long-tails. This is a synthesis of the sources above. No single source prescribes this split.

### Gaps
- No authoritative (Google, Moz or Ahrefs) per-page-type counts for home pages or location pages were found. Moz guidance was not surfaced.
- No 2025–2026 study quantifies an optimal number of secondary keywords.

## 4. Do blogs actually help local rankings and leads? Conversion data and AI answers

### Takeaway
The evidence is mixed and mostly anecdotal. Respected local-SEO specialists (Sterling Sky) argue most small local businesses should prioritise service and location pages over blogging, because blog traffic rarely converts and some agencies saw no ranking change when they stopped blogging. Blogs help most when they are evergreen, question-answering FAQs and guides that link to money pages. In AI search, business websites are the largest cited domain group, but no study breaks citations down by page type. BrightLocal's advice centres on service and location pages that answer customer questions.

### Cited Findings
- Sterling Sky: "the huge majority of small businesses should not have a blog as a part of their strategy". It warns against "blogging for the sake of blogging" — [Sterling Sky, Jan 19 2021](https://www.sterlingsky.ca/should-a-small-business-have-a-blog-in-2021-2/)
- Sterling Sky data point: a client's blog drove only 2 form submissions in 2020 (7 assisted conversions), and the effort would have been better spent on core pages. By contrast, Sterling Sky's own evergreen guide drove almost 20% of their site traffic over a 30-day period. A Local Search Forum agency reported removing 2 posts/month after 2–3 years of blogging with no ranking change (anecdote) — [Sterling Sky](https://www.sterlingsky.ca/should-a-small-business-have-a-blog-in-2021-2/)
- Sterling Sky's recommended blog formats for small businesses: detailed FAQs with multimedia, and guides or checklists. Refresh posts that already get traffic, since outdated dates hurt them — [Sterling Sky](https://www.sterlingsky.ca/should-a-small-business-have-a-blog-in-2021-2/)
- Mailchimp: blogging can help rank for long-tail keywords related to the area. Aim to solve customer problems rather than posting "in the hopes it'll improve your local rankings" — [Mailchimp](https://mailchimp.com/resources/blogging-for-local-search-results/) (search-result summary; vendor)
- Conversion: one agency claims service pages convert at 3–8% and blog posts at 0.5–2%, with blogs able to win on volume (no methodology shown). Grow & Convert found blog posts converting at 1.13% vs 0.4% for product landing pages for one software client, so blogs don't automatically convert worse — search summary of [Grow & Convert](https://www.growandconvert.com/?p=6268) and agency posts. No local-service before/after lead case study was found.
- **AI search (BrightLocal Local AI Visibility Study, Nov 13 2026):** about 200k localized non-branded prompts across ChatGPT, Google AI Mode and AI Overviews for about 1,300 locations, with about 1.97M citations analysed. Business websites were 93% of unique cited domains and 42% of all citations. Google Business Profile was 28.5% of citations. Google Maps mentioned tracked businesses 66% of the time vs 32–38% on AI surfaces. Repeat-run overlap was only 20–33% — [BrightLocal](https://www.brightlocal.com/research/local-ai-visibility-study/)
- BrightLocal does **not** report citations by page type. Its recommendations are clear location and service pages that answer common customer questions, consistent NAP, simple site structure, and using GSC/Bing to find user questions — [BrightLocal](https://www.brightlocal.com/research/local-ai-visibility-study/). Its separate tips page also recommends in-depth service pages, FAQs and blog content kept up to date — [BrightLocal AI & local search tips](https://brightlocal.com/learn/ai-and-local-search-tips) (search-result summary)
- Whitespark found AI Overviews on 68% of local business-type queries — [Whitespark case study](https://whitespark.ca/blog/case-study-the-prevalence-of-ai-overviews-in-local-search/) (search-result summary). Whitespark's 2026 Local Search Ranking Factors (47 experts, 187 factors, first edition with AI-visibility weighting) puts primary GBP category first. A secondary summary says on-page and link signals slipped slightly while review and behavioural signals rose — [Whitespark LSRF](https://whitespark.ca/local-search-ranking-factors); [StoreRocket summary](https://storerocket.io/learn/local-seo-ranking-factors)
- Rocks Digital: long-tail question content surfaces in People Also Ask, AI Overviews and answer engines — [Rocks Digital](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)

### Inferences
- The app's reporting should not judge articles by map-pack or "[service] [city]" rank. Article success = impressions and clicks on informational long-tails + clicks passed to money pages + assisted conversions. Money-page success = rank on commercial keywords + map pack + leads. Mixing the two metrics misleads clients.
- Because AI answers draw heavily on business websites and question-answering content, articles that answer cost, process and "how do I choose" questions, linked to service pages, plausibly support AI visibility. This is unproven at the page-type level.

### Gaps
- No independent study isolates the effect of blogging on local pack or Maps rankings.
- No study breaks AI-citation share down by page type (blog vs service vs location page).
- Sterling Sky's piece is from 2021. A 2024–2026 Sterling Sky or Carrie Hill update on blogging was not retrieved; the BrightLocal Carrie Hill interview was not fetched.

## 5. How rank trackers and agency reports separate page keywords from blog keywords

### Takeaway
Every major tracker separates keywords with tags or groups and with a per-keyword target or landing URL. Tags/groups segment keywords by service, location or page type. The target URL records which page should rank, and the tool flags a mismatch when a different page ranks (usually a cannibalization or wrong-page signal). Landing-page reports roll keyword counts and visibility up per URL. Agencies report money-page keywords (services × locations, map pack) separately from blog and informational keywords (traffic and long-tail visibility).

### Cited Findings
- **AccuRanker:** static and dynamic tags let you "separate your keywords into groups and analyze each one independently". Dynamic tag rules can match keyword text, **landing page title, URL**, or rank (contains, starts with, regex), e.g. auto-tagging every keyword whose ranking URL contains `/blog/`. A landing-page view shows keyword count and search volume per URL — [AccuRanker dynamic tagging](https://accuranker.com/features/dynamic-tagging); [AccuRanker tagging](https://www.accuranker.com/features/tagging/) (search-result summaries)
- **SE Ranking:** assign a Target URL per keyword or per group. Positions are grey when the right page ranks and **red when another page ranks**. The Detailed tab's URL column shows the ranking page; a red number means multiple pages ranked and shows when they swapped. Its Insights tool has a cannibalization section covering the top 30 keywords by volume, with GSC clicks and impressions per competing URL — [SE Ranking position tracking](https://seranking.com/position-tracking.html); [SE Ranking cannibalization guide, Sep 2026](https://seranking.com/blog/keyword-cannibalization)
- **Semrush Position Tracking:** tags of up to **5 per keyword**, with reports filterable by tag. A Landing Pages report lists your URLs ranking for at least one campaign keyword, sorted by keyword count, with new or lost pages. A Cannibalization report has page and keyword views and a "Cannibalization Health" % (plan tier conflicting across docs: Guru vs Business) — [Semrush KB 1066 Cannibalization](https://www.semrush.com/kb/1066-position-tracking-cannibalization-report); [Semrush KB landing pages](https://it.semrush.com/kb/552-position-tracking-landing-pages-manual); [Semrush KB track rankings](https://ko.semrush.com/kb/1191-track-your-rankings)
- **Ahrefs Rank Tracker:** "Set a specific target URL for each keyword to track its position and get warnings when it's outranked". It can show multiple URLs ranking for one keyword "to avoid cannibalization". It has tags (Tags tab; add, rename, delete) and a Pages report of ranking URLs. Its Looker Studio connector can filter by tag and report estimated organic traffic per tag — [Ahrefs Rank Tracker](https://ahrefs.com/rank-tracker/); [Ahrefs Looker Studio fields](https://docs.ahrefs.com/docs/looker-studio/reference/rank-tracker-fields); [Ahrefs help collection](https://help.ahrefs.com/pt/collections/87927)
- **Advanced Web Ranking:** one or multiple Target URLs per keyword, to "see if the right landing pages rank for your keywords" — [AWR help](https://www.advancedwebranking.com/help/target-url-tracking-see-if-the-right-landing-pages-rank-for-your-keywords)
- **BrightLocal Local Rank Tracker:** keyword **groups** (no tags found) with the advice to "group by services and locations so you can focus on the keywords impacting your business most". Groups can be benchmarked against competitors, and the tracker shows which site page ranks for each keyword — [BrightLocal getting started](https://www.brightlocal.com/getting-started-with-local-rank-tracker); [BrightLocal LRT 2.0](https://www.brightlocal.com/blog/local-rank-tracker-2-0-is-here/); [BrightLocal help](https://help.brightlocal.com/hc/en-us/articles/360020584993-What-is-Local-Rank-Tracker) (search-result summaries)

### Inferences
- The common pattern the app should mirror:
  1. **Page type / role tag** on each tracked keyword (Money: Home / Service / Location vs Supporting: Article). Ideally derived automatically, like AccuRanker's dynamic tags: if the ranking URL matches the blog path, tag it Article.
  2. **Target URL** per keyword, with a status chip: on target (grey), wrong page ranking (red), multiple pages ranking (cannibalization).
  3. **Landing-page roll-up:** per URL, the keyword count, average position and clicks, grouped into money pages vs articles.
  4. **Service × location grouping** for money keywords (BrightLocal style).
- Client reports should have two sections: "Money page rankings" (commercial and local keywords, map pack, leads) and "Content / blog performance" (informational keyword visibility, clicks, and clicks passed to money pages).

### Gaps
- Exact BrightLocal UI fields (target URL assignment) and current Semrush plan gating were not verified against live docs.
- No published agency template was found that formally defines "money vs blog" keyword report sections. The split above is inferred from tool features.

## 6. Monthly workflow: article cadence, choosing topics from informational keywords, promoting a blog keyword to a service page

### Takeaway
Local SEO packages typically include about 2–4 blog articles per month (1–2 in starter tiers). No evidence shows that higher volume reliably helps local rankings. Topics come from informational, question-style keywords (cost, how-to, comparisons, objections, PAA and GSC queries), each mapped to a money page it supports. When a keyword shows commercial or transactional modifiers, or Google ranks service pages for it, it belongs on a service page rather than a post. When valuable evergreen blog content gains traction, specialists suggest turning it into a permanent page with a 301.

### Cited Findings
- Package cadence: one agency's public tiers list 2, 3 and 4 articles/month at $895, $1,095 and $1,495/month. Clutch listings show 2 and 4 posts/month at lower tiers. A UK agency starter package lists 1–2 locally targeted pieces/month. Semrush cites average local SEO pricing of $100–$3,000/month — search summary of [BKA Content packages](https://bkacontent.com/seo-blog-writing-packages-pricing/), [Clutch profiles](https://clutch.co/profile/momentic/seo-package), [ProfileTree](https://profiletree.com/?p=198765), [Semrush local SEO pricing](https://www.semrush.com/blog/local-seo-pricing/) (agency price lists, not studies)
- Sterling Sky: don't blog for its own sake. Put effort into core pages first. Turn valuable, evergreen information into pages rather than dated posts; one suggested test is moving a high-traffic post into a page in a silo structure with a 301 from the old URL. Refresh high-traffic posts and test date updates via GSC impressions and CTR — [Sterling Sky, 2021](https://www.sterlingsky.ca/should-a-small-business-have-a-blog-in-2021-2/)
- Topic selection: blog topics are question-style, guides, tips and checklists, cost questions, "best", pros/cons, "vs", "is it worth it", and objection handling (timelines, pricing structure, risks, "will this work for my situation"). Service-page keywords carry "services / company / near me / quote / pricing for [service]" — [Rocks Digital, Dec 2025](https://www.rocksdigital.com/when-write-blog-post-instead-service-page/)
- BrightLocal: use GSC and Bing Webmaster Tools, and track AI prompts, to find the questions users ask — [BrightLocal AI visibility study](https://www.brightlocal.com/research/local-ai-visibility-study/)
- Ahrefs: let the primary keyword's SERP decide intent and format. Check the content type and format of the top-ranking pages — [Ahrefs](https://ahrefs.com/blog/how-many-seo-keywords/)

### Inferences
- Suggested app workflow per client per month:
  1. Pull informational and question keywords (GSC queries with impressions but no good page, PAA, keyword research) and attach each to the money page it supports.
  2. Run a cannibalization pre-check against existing primary keywords.
  3. Publish 2–4 articles, each with a required link to its target money page.
  4. Review GSC monthly for articles ranking for commercial "[service] [city]" queries or for keywords where Google's SERP is dominated by service pages.
- "Promote to service page" triggers to surface in the app:
  - (a) An article keeps getting impressions or clicks on commercial or transactional variants.
  - (b) The SERP for the article's keyword is mostly service or provider pages.
  - (c) The keyword names a service the client offers but has no page for.

  The action is to create a dedicated service page, then either re-angle the article to purely informational or merge it into the new page and 301 the article. This synthesis rests on Rocks Digital's intent rules, Sterling Sky's page-over-post advice, and Ahrefs and Neil Patel's consolidation guidance.

### Gaps
- No independent 2024–2026 study links blog publishing frequency to local rankings or leads. Cadence figures are only agency price lists.
- No source gave a formal, quantified threshold for promoting a blog keyword to a service page. The triggers above are inferred.
