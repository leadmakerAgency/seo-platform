# How SEO agencies track and report rankings for local and lead-gen clients (cadence, engines, geo-grids, AI visibility, KPIs)

Research date: 2026-12-13. Most sources are tool vendors (BrightLocal, Local Falcon, AgencyAnalytics, Whitespark), who have a commercial interest in more tracking. Vendor claims are flagged where relevant.

## Cadence: how often to check organic and Maps / local pack rankings

### Takeaway
The working default is **weekly** checks for organic and geo-grid/Maps rankings, rolled up into a **monthly** client report. Teams switch to **daily** only for a set window: a migration, a new or heavily changed GBP listing, spam fights, or very competitive niches. Daily geo-grid scans cost roughly 7–8x as many credits as weekly ones, and day-to-day movement is mostly noise.

### Cited Findings
- Local Falcon's own guidance (June 15, 2023, so older) says weekly or bi-weekly scans are most common and give "a good balance of data freshness and credit cost". Monthly suits tight budgets. Daily scans are "rarely needed": only for a new listing, major listing changes, tracking spam listings, or very competitive niches. — [Local Falcon: choosing scan settings](https://www.localfalcon.com/blog/what-you-should-know-about-choosing-scan-settings-in-local-falcon)
- Local Falcon says time of day matters: Maps rankings can differ when the business is open versus closed. Scheduled scans should therefore run at a consistent time, ideally during business hours. — [Local Falcon: choosing scan settings](https://www.localfalcon.com/blog/what-you-should-know-about-choosing-scan-settings-in-local-falcon)
- BrightLocal Local Search Grid offers ad hoc, weekly or monthly frequency. Its rank trackers can automate daily, weekly or monthly reports (page updated Oct 2025). — [BrightLocal local rank tracking guide](https://www.brightlocal.com/learn/local-rank-tracking-guide/)
- Practitioner and vendor consensus (search summary): weekly is enough for most campaigns. Daily makes sense during migrations or major technical changes, and for competitive head terms. Monthly snapshots often give the same strategic value for steady campaigns. — [Lilach Bullock](https://www.lilachbullock.com/how-often-should-you-check-keyword-rankings/); [SEJ / SE Ranking](https://www.searchenginejournal.com/efficient-rank-tracking-tips-seranking/439411/); [seoClarity (vendor, pro-daily)](https://seoclarity.net/blog/daily-rank-tracking)
- Cost matters: one comparison notes Ahrefs updates top-100 rankings weekly by default, with daily updates as a paid add-on (about $200/mo). Daily geo-grid scanning costs roughly 8x the credits of weekly. — [Ranktracker blog](https://www.ranktracker.com/blog/daily-rank-updates-seo-tracking-cadence/); [Wiremo: how often to track Google Maps ranking](https://wiremo.co/?p=22792) (both secondary, via search summary)
- Sterling Sky (Joy Hawkins, Sept 2020, older but still widely cited) uses four rank trackers internally (BrightLocal, Places Scout, Whitespark, Local Falcon) to diagnose issues. She argues rankings should not be "a KPI or the main thing" in monthly client reports. — [Sterling Sky: local rank tracking](https://www.sterlingsky.ca/local-rank-tracking/)

### Inferences
- Sensible defaults: organic keywords weekly; geo-grid/Maps weekly for priority keywords (or bi-weekly or monthly for long-tail and budget clients); a temporary daily window (about 2–4 weeks) after site migrations, GBP category/name/address changes, or new listings. Report monthly using the averages or the last scan of the month, not single daily points.
- Each keyword-by-grid scan multiplies cost (an 11x11 grid is 121 lookups per keyword per scan). Cadence should therefore be set per keyword tier, not per client.

### Gaps
- I found no independent (non-vendor) study measuring how much accuracy is lost going from daily to weekly local tracking.
- The "8x credits" daily-vs-weekly figure comes from secondary blogs, not a vendor price sheet. Arithmetically, 7 daily scans versus 1 weekly scan is 7x.

## Engines: Google organic, local pack / Maps, Bing, mobile vs desktop, and which locations to track from

### Takeaway
Google dominates all three markets (about 85% US, about 93% Philippines and South Africa on StatCounter). Bing is a minority but non-trivial channel in the US (roughly 7–10% depending on the month and filter). Bing Places also feeds Copilot local answers. Local rankings have to be tracked from specific coordinates (geo-grid points or the client's service-area towns), not from a city name alone.

### Cited Findings
- **US (StatCounter, all platforms, Nov 2026):** Google 84.58%, Bing 10.3%, Yahoo 2.68%, DuckDuckGo 1.92%. — [StatCounter US](https://gs.statcounter.com/search-engine-market-share/all/united-states-of-america)
- **Conflict / volatility:** other StatCounter US snapshots show Bing at 5.29% (Sept 2026, default page filter), 8.73% (June 2026, all platforms) and 7.5% (April 2025, via Statista). WebFX cites Google at 84.17% for Feb 2025–Feb 2026. Treat US Bing as "roughly 5–10%" and note that the figure depends on the platform filter (desktop share is much higher than mobile). — [StatCounter US](https://gs.statcounter.com/search-engine-market-share/united-states-of-america); [Statista](https://statista.com/statistics/1383614/bing-search-engine-market-share-united-states); [WebFX Google vs Bing](https://www.webfx.com/data/google-vs-bing/)
- **Philippines (StatCounter, all platforms, Nov 2026):** Google 92.78%, Bing 4.85%, Yahoo 1.88%, DuckDuckGo 0.21%. — [StatCounter Philippines](https://gs.statcounter.com/search-engine-market-share/all/philippines)
- **South Africa (StatCounter, all platforms, Nov 2026):** Google 93.54%, Bing 5.64%, Petal Search 0.32%, Yahoo 0.21%. — [StatCounter South Africa](https://gs.statcounter.com/search-engine-market-share/all/south-africa)
- Note: StatCounter measures page views referred by search engines, not query volume. The page date labels were also inconsistent (the chart says Nov 2026 while the selector runs to Dec 12, 2026).
- **Bing Places / Copilot:** Microsoft relaunched Bing Places for Business on Oct 3, 2025. Secondary coverage says it feeds the Bing local pack and knowledge panels, Bing Maps, Microsoft Copilot and Windows search. Copilot answers have shown maps and local results, including local ads, since Feb 2025. — [Bing blog, Oct 2025](https://blogs.bing.com/search/October-2025/Introducing-the-New-Bing-Places-for-Business-Built-for-Business-Owners,-Powered-by-Research); [Search Engine World](https://www.searchengineworld.com/microsoft-introduces-the-new-bing-places-for-business); [SERoundtable](https://seroundtable.com/bing-copilot-answers-map-local-results-38964.html)
- Bing's index and local data also power Yahoo results and, per several vendor guides, Copilot local answers. Sources conflict on whether Copilot shows paid placements. — [Birdeye](https://birdeye.com/blog/business-listing-on-bing); [Uberall](https://uberall.com/en-us/resources/blog/bing-business-listings)
- **Locations:** most local trackers set location with a UULE parameter based on the city centroid, a zip code or exact coordinates. Reported results will therefore differ from what a given person in the city sees. Local results vary more than organic because proximity has such a strong effect. — [Whitespark: reported vs manual rankings](https://whitespark.ca/blog/reported-versus-manual-rankings/)
- BrightLocal: trackers simulate searches from specific locations using geo-coordinates, IPs and similar methods. Search Console reports a location-blended average position, which BrightLocal calls "not entirely accurate" for local work. — [BrightLocal local rank tracking guide](https://www.brightlocal.com/learn/local-rank-tracking-guide/)
- Local Falcon: rankings "can be quite different with even a small amount of distance". — [Local Falcon KB: why results differ](https://www.localfalcon.com/knowledge-base/kb8-why-are-the-results-a-bit-different-than-some-other-rank-trackers)

### Inferences
- Default engine set for a US local or lead-gen client:
  1. Google organic (mobile, plus desktop for B2B or high-desktop verticals)
  2. Google local pack / Maps via geo-grid
  3. Bing organic or Bing Places as an optional or secondary engine, with a monthly cadence
- For PH and ZA clients, Bing tracking is low priority (about 5% share). Google organic plus Maps covers about 93%.
- Track-from locations: the business address (the grid centre), plus 3–5 priority service-area towns or zip centroids for organic. For service-area businesses, use a grid shaped to the service area.

### Gaps
- I found no 2024–2026 study quantifying how often mobile and desktop Google local rankings diverge. Mobile-first tracking is assumed industry practice but not sourced here.
- I found no reliable data on Copilot local query volume or Bing Places-driven leads.

## Geo-grid rank tracking (Local Falcon, BrightLocal, Whitespark)

### Takeaway
A geo-grid runs the same Maps query from many evenly spaced coordinates around the business. Results are summarised as average rank (ARP/ATRP) and Share of Local Voice (the % of grid points ranking in the top 3), shown on a heatmap. Single-point ranks are misleading because proximity changes the 3-pack block by block. Common grids are 7x7 to 13x13, with 11x11 Local Falcon's most popular. The radius depends on population density.

### Cited Findings
- **Definitions (Local Falcon):** ARP (Average Rank Position) averages only the grid points where the business appears (position 20 or better). ATRP (Average Total Rank Position) averages all points and counts "not found" as 20+. SoLV (Share of Local Voice) is the % of grid points where the business is in the Google Maps top 3. Each point is searched from its own geo-coordinates. — [Local Falcon: ARP & ATRP](https://www.localfalcon.com/answers/227-what-is-osolv-opportunity-share-of-local-voice); [Local Falcon: SoLV](https://www.localfalcon.com/answers/?c=34)
- Conflict: a third-party skills guide defines ATRP as the "average of the top 3 positions" and offers SoLV benchmarks (strong at 70%+, weak under 40%). Neither is from Local Falcon, and the official definition should be used. — [skills.sh geogrid-analysis](https://skills.sh/garrettjsmith/localseoskills/geogrid-analysis)
- **Grid sizes:** Local Falcon allows 3x3 up to 21x21. 11x11 is the most popular ("excellent balance" of data versus credits), 9x9 suits tight budgets (81 credits), and 21x21 gives maximum detail. One credit per point. More points give more accurate ARP/ATRP. — [Local Falcon: choosing scan settings](https://www.localfalcon.com/blog/what-you-should-know-about-choosing-scan-settings-in-local-falcon); [Local Falcon: best grid size](https://www.localfalcon.com/answers/46-whats-the-best-grid-size-for-map-scans)
- **Radius:** settable from 0.1 to 100 miles. Starting points: about 1–2 miles in dense urban areas, about 5 miles suburban, about 10 miles rural. If most points are red, shrink the radius. Points over water or uninhabited land can be disabled, and a lasso can shape the grid to the service area. — [Local Falcon: choosing scan settings](https://www.localfalcon.com/blog/what-you-should-know-about-choosing-scan-settings-in-local-falcon); [Local Falcon KB: radius & grid size](https://www.localfalcon.com/knowledge-base/kb48-how-to-set-the-map-scan-radius-and-grid-size)
- BrightLocal Local Search Grid lets users set grid size and distance (meters or miles) to match the service area. It simulates searches from "dozens of points in a city or neighborhood". — [BrightLocal local rank tracking guide](https://www.brightlocal.com/learn/local-rank-tracking-guide/)
- **Why single-point rank misleads:** a single check from the city centre gives a misleading picture. Geo-grids show how rank changes across the service area. — [Adwave geo-grid guide](https://adwave.com/resources/geo-grid-rank-tracking/); [Localogy, Feb 2025](https://www.localogy.com/2025/02/why-multi-location-businesses-need-custom-geo-grid-rank-tracking/)
- Sterling Sky's grid example showed different results and even different ranking pages at four nearby points for one query. — [Sterling Sky](https://www.sterlingsky.ca/local-rank-tracking/)
- Practitioner caveat: tracking tools query from clean IPs with no user history, so some gap from real-user results is expected (community opinion, not a study). — [Local Search Forum thread](https://localsearchforum.com/threads/odd-rankings-tools-vs-human-results.63270/post-203676)

### Inferences
- Default grid: 7x7 (49 points) for budget or long-tail keywords. 9x9 or 11x11 for 3–10 priority "money" keywords. Radius set by density (urban 1–2 mi, suburban 3–5 mi, rural 8–10 mi), centred on the GBP pin.
- Report three numbers per keyword per month: SoLV (% top 3), ATRP (penalises invisibility; better than ARP for clients), and ARP. Add the heatmap image and a competitor SoLV comparison. ATRP is safer for headline trends because ARP can improve when weak outer points drop out entirely.

### Gaps
- I found no official Whitespark grid-size or cadence guidance (Whitespark Local Ranking Grids exist, but the docs were not retrieved).
- I found no independent benchmark of "good" SoLV by industry.

## AI search / AI Overviews / ChatGPT / Perplexity visibility tracking (2025–2026)

### Takeaway
By late 2026, agencies track AI visibility with dedicated tools against a **fixed prompt set**: 25–50 mostly unbranded prompts per client, locked to engines and a location. They report **monthly** per engine. Metrics are mention rate (visibility), position within the answer, sentiment, citation share and competitive share of voice. Local-specific AI tracking (location-tied prompts, geo-grids) only arrived in 2026 (BrightLocal Sept 2026; Local Falcon "Share of AI Voice").

### Cited Findings
- **AgencyAnalytics framework (Sept 14, 2026):**
  - Metrics: track four metrics per engine against a fixed prompt set and report monthly. The four are visibility (% of prompts where the brand appears), position (early, late or not named; "not a keyword rank"), sentiment/accuracy, and citations (citation share = client citations ÷ total citations × 100).
  - Prompt set: most agencies use 25–50 prompts per client, mostly unbranded, grouped by topic. Engines and location are locked, and the set is frozen, with versioning noted on the report.
  - Variance: answers vary run to run, so agencies sample over weeks. Citations move fastest, while position and sentiment take about a quarter.
  - Reporting: report per engine (not blended) and state the number of responses behind each %.
  - Engines listed: ChatGPT, AI Overviews, AI Mode, Claude, Perplexity, Gemini.
  - (Vendor content.) — [AgencyAnalytics: AI search visibility](https://agencyanalytics.com/blog/ai-search-visibility)
- **BrightLocal Local AI Visibility tracker (Sept 10, 2026):**
  - Coverage: tracks ChatGPT, Google AI Mode and AI Overviews per location, with each query tied to a location.
  - Metrics: overall local AI visibility score, mentions, sources/citations, share of voice, prompts appeared for, and competitors.
  - Cadence and limits: each location is tracked **twice a month**, with up to 20 prompts included.
  - Positioning: BrightLocal says existing trackers skew toward brand mentions and website citations rather than location-level visibility.
  - — [BrightLocal blog](https://www.brightlocal.com/blog/new-local-ai-visibility-tracker/)
- BrightLocal consumer data (same post): 75% of consumers used more than one channel in their most recent local search, and 23% used an AI platform in that search. — [BrightLocal blog](https://www.brightlocal.com/blog/new-local-ai-visibility-tracker/)
- BrightLocal Local Consumer Review Survey 2026 (published Feb 11, 2026; 1,002 US adults): 45% of consumers use ChatGPT or other generative AI tools for local business recommendations. A secondary source claims the figure was about 6% the year before, but this is unconfirmed. — [BrightLocal LCRS](https://www.brightlocal.com/research/local-consumer-review-survey/)
- Local Falcon offers "Share of AI Voice", using geo-grids to show where a business is mentioned in AI results versus competitors. — [Local Falcon blog: explaining AI visibility to clients](https://www.localfalcon.com/blog/how-agencies-can-explain-and-show-ai-search-visibility-to-clients) (via search summary)
- Other common agency tools: Semrush AI Visibility Toolkit, OtterlyAI, Peec.ai, Profound, AgencyAnalytics AI Tracker. Common features are multi-client workspaces and white-label reports. One source says the same prompt asked twice in an hour can return different sources. — [Semrush: AI visibility tools for agencies](https://www.semrush.com/blog/ai-visibility-tracking-tools-for-agencies/); [Swydo](https://swydo.com/blog/how-to-track-ai-search-visibility/); [Peec.ai for agencies](https://peec.ai/for-agencies)

### Inferences
- Sensible default for local or lead-gen clients:
  - Prompts: 20–30 locked prompts ("best [service] in [city]", "[service] near [neighborhood]", plus problem-led questions).
  - Engines and location: Google AI Overviews / AI Mode, ChatGPT, and optionally Perplexity, Gemini and Copilot. Location set to the business city.
  - Cadence: sample weekly or bi-weekly, report monthly as mention rate per engine plus competitor share of voice, with the n behind each %.
  - Expectations: present it as directional, not a "rank".
- Because AI answers are probabilistic, a single run per month is not defensible. At least 2–4 runs per prompt per month is the minimum implied by vendor cadences (BrightLocal runs 2x/month).

### Gaps
- I could not retrieve Search Engine Land's "Your client just asked if they show up in ChatGPT" (HTTP 403).
- I found no independent study on the minimum sample size needed for stable AI mention rates.
- Most agency AI-reporting content is dated 2026. I could not confirm what was standard practice in 2025.

## Reporting: monthly KPIs for local/lead-gen clients, explaining rank changes, and timelines

### Takeaway
Monthly local reports lead with **business outcomes**: leads and calls (tracked numbers, forms) and GBP actions (calls, directions, website clicks). Visibility comes next (GSC clicks and impressions, geo-grid SoLV/ATRP, rank distribution), followed by reviews and work completed, with YoY comparisons. Leading local practitioners (Sterling Sky) explicitly de-emphasise rankings as a KPI. Standard timeline expectations are 3–6 months for measurable results and 6–12+ months in competitive niches.

### Cited Findings
- **GBP Performance metrics (Google Help):**
  - Metrics: Interactions (total), Searches (terms that triggered the profile; updated monthly, up to 5 days' lag), Views (unique viewers on Search and Maps, at most once per person per day), Directions (de-duplicated for repeat taps, cancellations and spam), Calls (call-button clicks), Website clicks, Messages, Bookings, Menus, Products, Offers.
  - Caveats: only applicable metrics appear, and the data includes both organic and Google Ads.
  - — [Google Business Profile Help: performance](https://support.google.com/business/answer/9918094?hl=en)
- Further caveats (secondary): calls count only taps on the call button, not manually dialed calls, so a tracking number is needed for completeness. Interaction metrics update daily, other metrics monthly. Up to about 6 months of data is viewable in the UI. — [Google Help (search summary)](https://support.google.com/business/answer/9918094); [BrightLocal GBP insights](https://www.brightlocal.com/learn/google-business-profile/reporting/google-business-profile-insights/); [Whitespark GBP performance](https://whitespark.ca/google-business-profile-guide/gbp-performance/)
- **Sterling Sky (2020):**
  - Rankings should not be the main KPI. Leads should be measured and reported.
  - Sites get clicks from 160+ keywords a year, so tracking them all across locations is impractical.
  - Some work (schema, Google Posts) raises CTR without changing rank.
  - A Sterling Sky staffer cautions that GBP "views" should be treated sceptically.
  - — [Sterling Sky](https://www.sterlingsky.ca/local-rank-tracking/)
- **Agency templates (vendor):**
  - Report sections: ranking changes, GBP performance (calls, directions, website clicks), review activity, work completed and business impact, with YoY comparisons.
  - Leads: broken down by source (calls, forms, chat, messages), plus qualified leads and conversion rate.
  - ROI estimate: GBP actions × conversion rate × average customer value, labelled as an estimate.
  - Benchmarks: GBP action benchmarks vary widely by industry, so trend matters more than absolute numbers.
  - — [AgencyAnalytics: local SEO reports](https://agencyanalytics.com/blog/local-seo-reports); [AgencyAnalytics: local SEO metrics](https://agencyanalytics.com/blog/metrics-for-local-seo); [skills.sh local-reporting](https://skills.sh/garrettjsmith/localseoskills/local-reporting); [DashThis template](https://dashthis.com/local-seo-report-template)
- One source warns against reading falling call volume as an SEO failure when rankings hold steady, since seasonality and demand change. — [AgencyAnalytics: local SEO reports](https://agencyanalytics.com/blog/local-seo-reports) (via search summary)
- **Reviews:** BrightLocal LCRS 2026 found:
  - Readership: 97% of consumers read reviews for local businesses, and 41% "always" read them (up from 29%).
  - Platforms: Google's share of review use fell from 83% to 71%, while Apple Maps rose from 14% to 27%. Consumers use an average of 6 review sites.
  - Trust factors: recency 44%; star rating 42%. There was a sharp increase in consumers who only use 4.5+ star businesses.
  - Implication: review count, average rating, review velocity and response rate belong in reports.
  - — [BrightLocal LCRS 2026](https://www.brightlocal.com/research/local-consumer-review-survey/)
- **Timelines:**
  - Ahrefs: 3–6 months, based on polls of 3,680 respondents (survey, not a measured study).
  - Search Engine Land: 3–6 months for measurable results, and 6–12 months for significant impact in competitive industries.
  - Ahrefs page-one study (older, secondhand): only 5.7% of new pages reach page one within a year.
  - Location-based and niche terms are typically faster than high-authority head terms.
  - — [Ahrefs](https://ahrefs.com/blog/?p=145872); [Search Engine Land](https://searchengineland.com/guide/how-long-does-seo-take-to-work); [Rank Math citing Ahrefs](https://rankmath.com/kb/how-long-before-you-see-results-with-seo/); [Shopify](https://shopify.com/blog/how-long-does-seo-take)

### Inferences
- Default monthly report order for local/lead-gen:
  1. Leads and calls: tracked calls and forms, qualified leads, and cost per lead if ads are involved.
  2. GBP actions: calls, directions, website clicks, messages, bookings, with MoM and YoY comparisons.
  3. GSC clicks, impressions and CTR for non-brand vs brand queries.
  4. Local visibility: geo-grid SoLV and ATRP per priority keyword, plus heatmaps and a competitor comparison.
  5. Organic rank distribution (buckets of 1–3, 4–10, 11–20, 21–50, not ranking) and visibility %.
  6. AI visibility: mention rate per engine.
  7. Reviews: new reviews, average rating, response rate.
  8. Work completed and next steps.
- To explain rank changes: compare against weekly trend lines rather than single points, and note known Google core or spam updates, proximity effects (grid), seasonality, competitor GBP changes, and tracker variance (clean IP/UULE). Set expectations at onboarding: GBP/local pack movement in about 1–3 months for well-optimised listings (not sourced; practitioner lore), and organic measurable results in 3–6 months.
- The "rank distribution buckets" convention (top 3 / 4–10 / 11–20 / etc.) is standard in tools like Semrush, Ahrefs and SE Ranking, but I did not retrieve a source documenting a specific bucket scheme.

### Gaps
- I found no sourced, local-specific timeline (for example, how quickly map-pack rankings respond to GBP optimisation). The 1–3 month figure above is not sourced.
- I did not retrieve documentation for the rank-distribution bucket definitions used by Semrush, Ahrefs or SE Ranking.
- Google's statement that GBP data covers about 6 months comes from a search summary, not the fetched help page (the fetched page did not state retention). The GBP Performance API is commonly said to expose about 18 months, but that is not verified here.
- I found no PH- or ZA-specific agency reporting norms or consumer AI-usage data.
