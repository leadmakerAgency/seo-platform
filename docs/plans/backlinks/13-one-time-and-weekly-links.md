# 13 · One-time links, weekly links and the link report: master plan

**Status:** version 2, 2026-12-31. **Phases 1 (database), 2 (the two tabs), 3 (Standard Search), 4 (Shockwave AI Search), 5 (Manual Search), 6 (Link report), 7 (Link checker), 8 (Weekly plan and drafts), 9 (Targets and reminders) and 10 (Weekly report) are built**
(the paid tests of Phases 3 and 4 and the first real company file are still open). Of Phase 11 the tools are built; the four pilot weeks wait for the user. Version 2 follows the user's layout: the three searches stay on top, and each one
gets two tabs, **One-time** and **Weekly**.
**Asked for by:** the client, in a video (transcript and 5 screenshots), 2026-12-31.
**Builds on:** `08` (AI Search), `09` and `10` (Manual Search and catalog), `11` (competitor
backlinks), `12` (shared setup), and the Monthly report (`docs/plans/monthly-report/`).

---

## 1. In one page

The client looked at our Backlinks page and compared it with the weekly sheet he gets today from an
outside company. His point: **there are two kinds of backlinks, and our page mixes them up or
misses one of them.**

| | One-time links | Weekly links |
|---|---|---|
| What it is | Get listed once and stay there | Keep publishing something new every week |
| Examples | Clutch, chambers, directories, "24 best" lists, associations | Medium, Pinterest, Quora, niche blogs, forums, communities |
| Work | Submit, claim, join, pitch, sometimes pay | Write or share, post, save the new link |
| Links per site | One | Many: a new link each time |
| In Shockwave today | Yes, this is what we have | **Not possible today** (section 3.1) |

What we build:

1. **The three searches stay as they are on top:** Standard Search, Shockwave AI Search, Manual Search.
   **Under each one there are two tabs: One-time and Weekly.** They work like a filter: same search,
   two lists.
2. **The lists start empty.** They fill up when we run a Standard Search (DataForSEO), run an AI Search,
   or add sites by hand. One run fills both tabs, and Shockwave decides which tab a site belongs to.
3. **Every search follows the client's own setup** (brief and places). A site that doesn't fit the
   client's topics, buyers and places is not shown as a suggestion (section 4.8).
   **Results also become easier to read:** "Relevance" and "Site strength" instead of an
   unexplained score.
4. **Weekly work is new:** the client's own list of sites to post on again and again, a plan for each
   week, suggested text, and a place to save every live link.
5. **Link report** is a fourth tab next to the searches: the client's Google Sheet inside Shockwave.
   Same types, same columns (S.No, Website, Live Link), copy-paste, Excel in and out, and a weekly
   report under the LeadMaker name. It also starts empty and fills as links go live.
6. **Every link is checked automatically.** We tested the 15 links we could read in the outside
   company's sheet, and most of them do very little (section 2.3). Ours have to be better.

The goal behind it: **replace the outside company.** When Shockwave can plan, record, check and
report this work, the team can do it in-house.

---

## 2. What the client needs

### 2.1 What he said, and what it means for the build

| He said (short version) | What we do |
|---|---|
| He sorted by site strength and doesn't know what "score" is | Remove "Score" from the table. Show Relevance and Site strength, each explained (Phases 3 and 4) |
| Not sure these results are what they need | Stricter relevance rule, fewer but better results, a clear "what to do" for each (Phases 3 and 4) |
| Best-of lists and directories are permanent places; maybe write to them, maybe pay | One-time links, with contact and payment tracking (Phases 3 to 5) |
| The outside company does blog sharing, image sharing, profiles and Q&A every week | The Weekly tabs and the Link report, with the same types (Phases 2 to 8) |
| "20 or 50 backlinks a month" should look like that weekly work | Weekly links count toward the monthly number (Phase 9) |
| Their sites have nothing to do with skincare | On-topic sites first, with a reason for each; a limit on general sites (Phases 3, 4 and 8) |
| medium.com is general but fine | Trusted general platforms are allowed, inside topic pages where possible (Phases 4 and 5) |
| There must be skincare sites that are good to post on | Standard and AI Search also look for niche sites that accept regular posts (Phases 3 and 4) |
| We get a report every week, and a monthly one with rankings | Weekly report (Phase 10). The Monthly report already exists and already has rankings; it gains weekly links |
| We want to move away from that company, and be more realistic | Pilot, side-by-side comparison, handover (Phase 11) |

One small correction to pass on kindly: the two "mn.co" sites are not from Minnesota. `mn.co` is the
address of Mighty Networks, a tool for making your own community. His point still stands: neither
is about skincare.

### 2.2 The sheet he uses

File: `Weekly_Work_Report_Dmdskinsciences.com_21-Nov-2026`. Tabs: Blog Submission, Blog Sharing,
Image Sharing, Profile Creation, Q&A Submission. Each tab has a blue title bar
("Blog Sharing Report for Dmdskinsciences.com") and three columns: S.No, Website, Live Link
(Profile Creation calls the last one "Approved Links"). The first tab also repeats all the sections
one under another. That is all he needs to see, so our report view keeps exactly this shape.

Rows we could read: Blog Sharing 5, Image Sharing 5, Profile Creation 4, Q&A 1. The Blog Submission
rows were not visible in the screenshots.

### 2.3 We tested those 15 links (2026-12-31)

Opened as a normal visitor who is not signed in, about six weeks after they were made.

| Link | Page opens | Clickable link to the client | Can Google list the page |
|---|---|---|---|
| symbaloo.com | Yes | None seen | No (noindex) |
| band.us | Behind a sign-up screen | None seen | Unclear |
| bandit-havarti-hal.mn.co | Yes | None seen | No (noindex) |
| my-web-page.mn.co | Yes | None seen | No (noindex) |
| heyfreaks.com | **Gone (404)** | – | – |
| postimg.cc | Yes | Yes, nofollow | Yes |
| pin.it (Pinterest) | Yes | Yes; one copy nofollow, one without it | Yes |
| freeimage.host | Yes | None, only text | Yes |
| ibb.co | Yes (0 views) | None, only text | Yes |
| gifyu.com | Yes (3 views) | None, only text | Yes |
| producthunt.com | Yes | Yes | No (noindex, nofollow) |
| dev.to | Yes | Yes, marked "ugc" | Yes |
| luma.com | Yes | Yes, nofollow | Yes |
| peerlist.io | **Gone (404)** | – | – |
| quora.com | Yes | None seen | No (noindex) |

In numbers: **2 of 15 are gone, 8 show no clickable link, 5 have a clickable link, 5 tell Google not
to list the page, and at most 1 (Pinterest) could pass ranking value.** The skincare brand also got
profiles on dev.to (for programmers) and Peerlist (for tech workers).

Limits of this test: one look, not signed in. A site may show more to members, and a page can change.
It is still the right test, because Google also visits without signing in.

**So we copy the structure of the sheet, not the quality of the links.**

### 2.4 What to be honest about

- Google's spam policy treats links made mainly to move rankings as link spam, including paid links
  without a "sponsored" or "nofollow" mark and links made by automated programs. Spammy accounts,
  forum posts and uploads on open platforms are listed there as user-generated spam.
  ([Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies))
- Links marked nofollow, ugc or sponsored are generally not followed by Google.
  ([Google on link marks](https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links))
- So most weekly links bring **visibility, visitors and brand mentions**, not direct ranking power.
  That can still matter: Ahrefs studied 75,000 brands and found that mentions of a brand go together
  with visibility in Google's AI answers more strongly (0.66) than backlinks do (0.22). It is a
  correlation, not proof of cause.
  ([Ahrefs](https://ahrefs.com/blog/ai-overview-brand-correlation/))
- **What this means for the product:** we never promise rankings from weekly links, we show what each
  link really is, and we put our effort into related sites that real people read.

---

## 3. What we have today, and what is missing

### 3.1 The main gap: one site can only ever have one link

- `backlink_opportunities` allows one row per client and site.
- `backlink_submissions` allows one row per opportunity, with one `listing_url` and one `live_on`.

So if a client posts on Medium every week, Shockwave can save one Medium link, forever. Changing this
table would break the directory flow, which is right as it is. **Weekly posts need their own table.**

### 3.2 Why results feel unrelated

Checked in the code and on the live Philippine Leads page:

1. **The Standard "Score" doesn't contain the AI's relevance verdict.** It is 75% search rules (topic
   words, site type, position) and 25% site strength. On the live page, `zoominfo.com` has Score 79
   with Fit 3 of 5.
2. **In AI Search, relevance is only about a third of "Fit".** The rest is whether the site is real,
   reachable and worth it, plus bonuses. That fills the list: **10 of the 22 places still in the
   "Top 30" have a Fit under 50**, and their own notes say things like "low priority" or "most
   listings are unrelated".
3. **The list tries to reach 30.** It should be allowed to stop at 12 good ones.
4. **Wrong names.** The `zoominfo.com` row is called "US Accredited Business Directory".
5. **Places to post regularly are found by accident and filed wrong.** A few searches already ask for
   blogs, forums and "write for us" pages, but every result is treated as a place to be listed once.

### 3.3 What we can reuse

| Need | Already there |
|---|---|
| Client topics, buyers, places, words to avoid | Strategy brief and places (`setup.ts`, plan 12) |
| Finder with page checks and AI judging | AI Search pipeline (`ai-search/pipeline.ts`, `fetcher.ts`) |
| Trusted site list with how-to and warnings | `backlink_catalog` (209 rows, incl. Medium, Pinterest, Quora, Reddit) |
| Work list, assigning, logins, follow-ups | Manual Search (`submission-sheet.tsx`, vault logins) |
| Counting toward the month | `work_items` and `client_month_progress` |
| Things to share each week | Content module (articles, posts, images) |
| PDF, email, private client link | Monthly report (`src/features/reports/`) |
| Regular jobs | `/api/cron/backlinks`, every 15 minutes |

---

## 4. The design

### 4.1 The page

```
Backlinks                                                                      [ Find places ]
Setup bar (brief and places, as today)

[ Standard Search ]  [ Shockwave AI Search ]  [ Manual Search ]  |  [ Link report ]

   ( One-time  12 )   ( Weekly  9 )                      <- the two new tabs, under each search
   Get listed once     Post again and again

   Up to 30 · More · Basics · Approved · Rejected · Hidden          <- the lists, as today
   ----------------------------------------------------------------
   Site        What to do        Relevance    Site strength    Cost    Why
```

- **Names:** **One-time** ("Get listed once and stay there") and **Weekly** ("Post something new again
  and again"). These are the client's own words, so he will recognise them.
- **Address:** `?mode=standard|ai|manual|report` and `&links=onetime|weekly`. Without `links` it opens
  One-time, so old links keep working. Switching the search keeps the chosen tab.
- The number on each tab is what waits for a decision there.
- "Basics" exists only under One-time.
- The searches need the setup to be complete, as today. **The Link report opens without it.**

### 4.2 How the tabs fill

**A new client starts with empty lists.** Each empty list says what to do next, for example: "No weekly
sites yet. Run a Standard Search or add one by hand."

```
Standard Search (DataForSEO) --+                                    +--> One-time list
Shockwave AI Search -----------+--> relevance check --> sorted into +
Manual: catalog or by hand ----+                                    +--> Weekly list

One-time:  approve --> Manual Search > One-time --> Submitted --> Live ---+
Weekly:    approve --> Manual Search > Weekly  --> post each week --> Live +--> Link report
```

1. **One run fills both tabs.** The run window has a choice: **Both** (default), One-time only, Weekly
   only. The cost is shown before you start.
2. **How a site is sorted:** the AI answers one question: "Can this client publish something new here
   again and again?" Yes → Weekly. No → One-time.
3. **Some sites are both.** Example: a Medium profile once, and Medium posts every week. They appear in
   both tabs, and each tab has its own decision.
4. **If the sorting is wrong**, "Move to Weekly" or "Move to One-time" fixes it. A later run never
   changes what a person decided.
5. **Found by more than one search?** One row in the client's list, with small labels: "Standard",
   "AI", "Manual".

| | One-time tab | Weekly tab |
|---|---|---|
| **Standard Search** | Directories, chambers, associations, best-of lists | Forums, communities, blogs that take posts, topic pages |
| **Shockwave AI Search** | The same, researched and checked by AI | The same, with post rules and a sample post checked |
| **Manual Search** | Today's work list: to do → submitted → live | **This week** (what to post) and **My sites** (where to post) |

**Clients who already have results** (Philippine Leads): nothing is deleted. Saved results are sorted
into the two tabs with "Re-rank", which needs no new Google searches. Decisions already made stay.

### 4.2b Manual Search › Weekly: where the work happens

```
[ This week ]  [ My sites 9 ]                  [ Add from catalog ]  [ Add by hand ]

Week of Dec 28 – Jan 3        3 of 5 done        On-topic 4 of 5        [ Plan this week ]

Type            Site               What to post                         Who     Status
Blog Sharing    <niche community>  Short version of "Sun care guide"     Ana     Live   ✓ link found
Q&A             Quora              Answer: "Which soap for acne…?"       Ana     To do  [Open]
Image Sharing   Pinterest          Image from "Dark spots guide"         Mark    To do  [Open]
```

Opening a row shows: the site's rules and how-to, the login (from the vault), the suggested text with
copy buttons, the page to link to, and one box: **paste the live link**.

### 4.3 Link report: the sheet

```
[ < ]  Week of Nov 16 – Nov 22, 2026  [ > ]      [ Add links ] [ Import ] [ Export ] [ Weekly report ]

  Blog Sharing Report for dmdskinsciences.com
  S.No   Website            Live Link                               Check
  1      example.com        https://example.com/post/123            Link found · nofollow
  2      ...
```

- Same tabs and columns as the client's sheet. Extra columns (page linked to, date, who, relevance)
  sit behind a "More columns" switch, so the default view stays as simple as the sheet.
- **Add links:** paste many links at once, one per line, or a block copied from Google Sheets.
  Shockwave fills in the website and the likely type, and warns about duplicates before saving.
- **Import:** upload the old `.xlsx` or `.csv`; tabs become types; a preview comes before saving.
- **Export:** an Excel file with the same tabs, and CSV.
- It starts empty. Live links from both Weekly and One-time appear here by themselves; pasting and
  importing are for links made outside Shockwave.
- Views: week, month, all time; search by site.

### 4.4 The types

| Type (same names as the sheet) | Means | Weekly or one-time |
|---|---|---|
| Blog Submission | An original article published on another site | Weekly |
| Blog Sharing | A short post about our article, in a community or on a platform | Weekly |
| Image Sharing | An image or infographic with a description and link | Weekly |
| Profile Creation | A company profile | **One-time**, but shown in the report |
| Q&A Submission | A useful answer to a real question | Weekly |
| Community post, Video sharing, Document sharing, Guest article, Other | Shown under "More" | Weekly |

### 4.5 Rules for a good weekly site

Each site gets a clear answer, **Post here / OK / Avoid**, with the reason. The tests:

1. **On topic:** its readers care about what the client sells.
2. **Right country and language**, or truly international.
3. **Allows it:** the site's rules let a business post, more than once.
4. **Public:** the post opens without signing in.
5. **Google may list it** (no noindex).
6. **The link shows** and is clickable. We record followed or nofollow.
7. **Alive:** recent posts from real people.
8. **Not a link seller, link farm or automatic posting network.**

A site that fails 1, 3, 4 or 8 is **Avoid**. A trusted general platform (Medium, LinkedIn, Pinterest,
Quora, Reddit) can pass test 1 through a **topic place inside it**: a Medium publication, a subreddit,
a Quora Space, a Pinterest board or a Facebook group about the client's subject.

**Mix rule:** at least 60% of a client's weekly posts go to on-topic sites or topic places. The page
shows the number and warns below it.

### 4.6 What counts as a delivered backlink

- A weekly link counts **once**, when it has a live URL, is marked Live, and no saved link of this
  client has the same address.
- It goes into `work_items` with its own source, so it can never count twice.
- Links that are gone, or made by the outside company, don't count.
- Nofollow links count, but are labelled. The report never calls them "followed".
- The checker **never changes a count by itself**: sites sometimes block checkers. It raises a flag
  and a person decides.

### 4.7 Safety rules (fixed)

- People create accounts and post. Shockwave plans, writes drafts, records, checks and reports.
  **No automatic account creation and no automatic posting on these sites.**
- Text is different for every site. We don't repost whole articles: Google advises that partner copies
  should be kept out of its index rather than rely on a canonical tag
  ([Google](https://developers.google.com/search/docs/crawling-indexing/canonicalization-troubleshooting)),
  and we can't control that on other sites. We post a short, new version that links to the original.
- Honest identity: post as the business or a named team member, never as a fake customer.
- Paid placements are recorded with their cost and should carry a sponsored or nofollow mark.
- Health, insurance and finance clients: drafts make no medical, price or approval promises.
- Passwords stay in the vault. Anything a client sees says LeadMaker, never Shockwave.

### 4.8 The main rule: only links related to this client

**Every search, in both tabs, starts from the client's setup (brief and places) and is checked against
it again at the end.** If a site doesn't fit the setup, it is not suggested, however strong it is.

What each setting does, checked in the code on 2026-12-31:

| Setting | Today | What we add |
|---|---|---|
| Core and adjacent topics | Used to build searches and by the AI | Relevance is judged on them first; core counts more than adjacent. Weekly searches use them too |
| Places | Used to build searches | A site made for another country or area is not suggested |
| Local, national or global | Used in all three searches | Same rule for Weekly |
| Businesses or consumers; services, software or products | Used in all three searches | Same rule for Weekly |
| Who the buyers are (audience) | Only read by the AI at the end | The AI also uses it to suggest search words the buyers use |
| Sites the buyers trust | Added to Basics in Standard; read by the AI | Also used as examples of the kind of site to look for |
| Words to leave out | Used in Standard and AI Search, **not in Manual Search** | Used everywhere, also for the catalog |
| Kinds of site | Used in Standard and AI Search, **not in Manual Search** | Used everywhere, in both tabs |
| Notes from the team | Only read by the AI | Treated as rules: "no gambling sites" really removes them |

How it works, in order:

1. **Before searching:** every search phrase must contain one of the client's topics, services, industry
   or places. The run window shows the phrases, so you can see they fit the client.
2. **After searching:** each site gets a Relevance answer that names the topic or buyer it matches:
   "Its readers ask about acne soap, one of the core topics". No match to name means **Low**.
3. **Low is never suggested.** It goes to Hidden with the reason, and a person can bring it back.
   Site strength can't rescue it.
4. **General sites need a reason.** Big directories every business uses are kept in Basics, apart from
   the related results. Big platforms count for Weekly only through a topic place (4.5).
5. **Added by hand:** the same check runs. You can still add a Low site, but it shows a warning.
6. **We learn from "Reject".** The reason "Not relevant" already exists, but the searches don't use it.
   Now the AI sees this client's latest ones in the next run and avoids similar sites.
7. **If the setup changes,** the page says "The setup changed since the last search" and offers Re-rank.
8. **A thin setup gives weak results.** With only one topic or no audience, the run window says so and
   links to the setup first.

---

## 5. Decisions

### 5.1 Decided in this plan (tell me if you disagree)

| # | Decision | Why |
|---|---|---|
| D1 | The three searches stay on top; **One-time** and **Weekly** are two tabs under each one | Your layout |
| D1b | The Link report is a fourth tab beside the searches | It shows links from all of them, so it belongs to none |
| D1c | Lists start empty; saved results of existing clients are sorted, not deleted | Your layout, and no paid work is lost |
| D2 | Weekly sites and posts get their own tables, even though the tabs look like a filter | Section 3.1; the directory flow stays untouched |
| D3 | One monthly number stays; one-time and weekly both count toward it | That is how he describes "20 or 50 a month" |
| D4 | Each client also gets a "weekly links per week" number; 0 means off | Weekly work is a choice per package |
| D5 | Same types and columns as his sheet | No new habits needed |
| D6 | "Score" leaves the table | He didn't understand it, and it hides relevance |
| D7 | Top list holds "up to 30", never filled with weak ones | Section 3.2 |
| D8 | Outside company's links can be imported as history but don't count | Honest numbers |
| D9 | Free image hosts (postimg, ibb, gifyu, freeimage) are not suggested | Section 2.3. Pinterest is the good version |
| D10 | Weeks run Monday to Sunday, Phoenix time like the rest of the app | One calendar everywhere |
| D11 | Only links that fit the client's setup are suggested, in all three searches and both tabs | Your rule, and the client's main complaint |

### 5.2 Open questions

Q1–Q3 don't stop the build. I use my suggestion unless you say otherwise. Q4 was answered with a yes on
2026-12-31.

| # | Question | My suggestion |
|---|---|---|
| Q1 | How many weekly links per client, and what monthly total? | Start with **5 a week**, inside a monthly total of 20 to 25. Quality is hard to hold at 50 |
| Q2 | Add DMD Skin Sciences to Shockwave as the test client? | Suggested: yes. **Decided 2027-01-01: no, the pilot runs on Philippine Leads only** |
| Q3 | Who gets the weekly report? | **Only LeadMaker at first**; per client you can later switch on sending to the client |
| Q4 | Can I use the database connection for this project? | **Yes** (2026-12-31), for this project only |

---

## 6. Data model

Used so far: `0125` to `0128`. Check the next free number before each phase. Everything is added; nothing existing is removed.

### 6.1 `0125_weekly_links_kinds.sql` (enum values alone, so later files can use them)

- `work_source` + `'backlink_post'`
- notification kinds + `'weekly_links_due'`, `'weekly_report_ready'`, `'backlink_gone'`
- new `backlink_post_type`: `blog_submission, blog_sharing, image_sharing, profile_creation,
  qa_submission, community_post, video_sharing, document_sharing, guest_article, other`
- new `backlink_post_status`: `planned, doing, live, gone, skipped`
- new `post_site_status`: `suggested, more, active, paused, rejected, hidden`
- new `link_page_state`: `open, gone, blocked, login_wall, needs_js, error`
- new `link_found_state`: `followed, nofollow, ugc, sponsored, text_only, not_found, unknown`

### 6.2 `0126_weekly_links.sql`

**`backlink_post_sites`**: a site one client can post on again and again. Unique on client + site +
topic place. **This table is what all three Weekly tabs show**; each tab shows the rows its search
found (`found_in`). The One-time tabs keep reading today's tables, so nothing there changes.

| Column | Notes |
|---|---|
| `client_id`, `directory_id`, `catalog_id` | Uses the shared `directories` row, so blocking and strength work |
| `space_name`, `space_url`, `space_key` | The topic place inside a big platform (subreddit, board…). `space_key` is `''` when none, so the unique rule works |
| `post_types backlink_post_type[]` | What can be posted there |
| `found_in text[]` | `standard`, `ai`, `manual` (one or more), with the first and last run of each |
| `status` | suggested (up to 30 per search) · more · active (= approved) · paused · rejected · hidden (both with a reason) |
| `rank_standard`, `rank_ai` | The place in each search's own top list (1–30) |
| `decided_by`, `decided_at`, `found_url`, `found_title` | One decision counts for every search that found the site. A decided row is never changed by a run |
| `checked_page boolean` | False until the page itself was opened; the list then says "Not checked yet" |
| `verdict` | `post_here`, `ok`, `avoid` |
| `topic_fit` 1–5, `country_fit` 1–5, `on_topic boolean` | Shown as High / Medium / Low |
| `why`, `rules_note`, `rules_url`, `evidence jsonb` | What the search saw, with page addresses |
| `min_gap_days` | Default 7. Stops posting on one site too often |
| `max_per_week` | Default 1 |
| `login_id` | Vault login |
| `added_from` | `run`, `catalog`, `hand`, `import`, `moved` |

**`backlink_posts`**: one row per post, so one site can have many.

| Column | Notes |
|---|---|
| `client_id`, `post_site_id` (may be empty), `directory_id` | Imported rows may have no saved site |
| `type`, `status`, `week_start` | `week_start` must be a Monday |
| `title`, `brief`, `draft`, `draft_by` | Suggested text (`ai` or `team`), up to 16,000 characters (`0136`) |
| `article_id`, `target_url`, `anchor` | What it shares and which client page it links to |
| `assigned_to`, `due_on` | Who and when |
| `live_url`, `live_key`, `final_url`, `live_on` | `live_key` = cleaned address, unique per client |
| `made_by` | `team` or `vendor` |
| `counted boolean` | Set by the database (rule in 4.6), never by the browser |
| `page_state`, `link_state`, `indexable`, `checked_at`, `check_note` | From the checker |
| `confirmed_by`, `confirmed_at` | A person says "I checked it by hand" |
| `cost_usd`, `notes`, `import_id` | |

Constraints: Live needs `live_url` and `live_on`; `live_on` can't be in the future.

**`backlink_link_imports`**: file name, who, when, rows added and skipped. Lets us undo an import.

**On existing tables**
- `backlink_submissions`: the same five check columns, plus outreach: `contact_name`,
  `contact_email`, `contact_url`, `outreach_status` (`not_started, contacted, replied, asked_to_pay,
  agreed, declined`), `contacted_on`.
- `backlink_opportunities`: `country_fit`, `what_to_do`, `repeatable`. The AI's 1–5 relevance is already
  there (`ai_fit`). `filter_reason` gains `not_relevant`.
- `ai_link_prospects`: `country_fit`, `what_to_do`, `repeatable`. The topic mark is already in
  `scores`, and `action` (free text) stays. `filter_reason` gains `not_relevant`.
- All three result tables: `matches` (which topic, buyer or place it fits, shown under Why).
  The Weekly table uses the same reject reasons as the other two.
- `backlink_runs` and `ai_search_runs`: `looks_for` (`both`, `onetime`, `weekly`).
- Weekly results of both searches go straight into `backlink_post_sites`, **not** into the two existing
  result tables: those allow one row per site, so two subreddits could not both be saved.
- `backlink_catalog`: `cadence` (`one_time`, `weekly`, `both`) and `post_types`.
- `clients`: `weekly_links_target smallint default 0` (0–50), `weekly_report_on boolean default false`.

**Reading and rights:** team members read rows of clients they can see (`private.can_see_client`). No
direct writes; only the functions below. Every foreign key gets an index.

**Trigger** `private.backlink_post_work_item`: Live and counted → one `work_items` row (`backlinks`,
quantity 1, source `backlink_post`). Changing to anything else removes it. Same pattern as
`private.backlink_submission_work_item`.

**View** `private.link_report_rows`: `backlink_posts` that are Live or gone, plus Live
`backlink_submissions` (as Profile Creation, or "Listings" when it is a directory). It feeds the
sheet, the export and both reports, so all three always show the same rows.

### 6.3 `0127_weekly_links_sites.sql` and `0128_weekly_links_posts.sql`

Security-definer, role checks inside, mirrored in `src/lib/roles.ts`.

| Function | Who | Does |
|---|---|---|
| `save_post_site` | admin, manager, VA | Add from the catalog or by hand, edit |
| `review_post_sites` | admin, manager, VA | Approve, reject, restore, move up, pause, resume, for many rows at once |
| `move_link_kind(from, row)` | admin, manager, VA | One-time ↔ Weekly. Refused once links exist on it |
| `store_post_sites(run, rows)` | service role | Weekly results of a run; keeps at most 30 waiting per search |
| `plan_backlink_week(client, week, lines)` | admin, manager, VA | Adds the lines of a week, all or none (`0135`, Phase 8) |
| `add_pin_link(target)` | admin, manager, VA | A Pin published from Content into the report, once (`0135`, Phase 8) |
| `save_backlink_post`, `delete_backlink_post` | admin, manager, VA (own rows; managers any) | One post |
| `log_backlink_posts(client, rows)` | admin, manager, VA | Paste and import, up to 200 rows per call; returns added, duplicate and refused rows |
| `undo_link_import(import)` | admin, manager | Removes that import only |
| `decide_link_check(source, row, gone)` | admin, manager, VA | A person's decision after a check |
| `claim_link_checks(limit)`, `store_link_checks(rows)` | service role | The checker |
| `link_report(client, from, to)` | anyone who sees the client | The sheet |
| `weekly_links_progress(client, week)` | anyone who sees the client | Done, target, on-topic share |

New permissions: `backlinks.weekly` (admin, manager, VA) and `backlinks.weekly_report`
(admin, manager: approve and send).

**Decided while building:**

- `directories.weekly_ok`: Reddit, Quora and Pinterest stay blocked for listings but are allowed under
  Weekly, and only through a topic place inside them.
- Each search has its own top 30 (`rank_standard`, `rank_ai`), so the same site can wait in both.
- A post keeps its `site_name`. Links imported from a file never add sites to our library.
- The same link can't be saved both as a listing and as a weekly link.
- A rejected or approved site is never changed by a later run.
- `costs_by_client` counts the price of weekly posts too, since `0137`.
- The type generator now writes `NonNullable<Json>`; it is turned back into `Json` in
  `database.types.ts`, and `set_site_page_type.p_type` keeps `| null`.

### 6.4 Later files

- `0129`: `backlink_footprints.links` (`onetime`, `weekly`) and the new Weekly templates (Phase 3).
- `0130`: AI Search knows what to look for, relevance on its One-time finds, 20 extra searches for
  Weekly (Phase 4).
- `0131`: contact fields and email draft on a work-list row, the catalog's rules and cadence, picking
  from the weekly catalog, a login for a weekly site (Phase 5).
- `0132`: a site added by hand keeps its relevance check (Phase 5).
- `0133`: catalog data: One-time, Weekly or both, new weekly sites, warnings (Phase 5).
- `0134`: the link checker: Check now, looks that found no page, first checks for older links (Phase 7).
- `0135`: plan a week in one go, an image and a "look at this" note on a post, Pins from Content (Phase 8).
- `0136`: real names for catalog sites that kept an old search title, and longer texts (after the first
  real week, Phase 8).
- `0137`: the weekly goal: one read for every page that shows it, the Wednesday reminder, the message for
  a gone link, prices of weekly posts in the costs (Phase 9).
- `0138`, `0139`: the message for a report that wasn't emailed, then `backlink_weekly_reports` with its
  functions (Phase 10). No schedule of its own: the reports job runs them.

---

## 7. The phases

Each phase ends with something that works. I ask before every push, because a push goes live.

| Phase | Name | You get |
|---|---|---|
| 0 | Prepare | Database access and safety checks |
| 1 | Database | Tables and rules, tested |
| 2 | The two tabs | One-time and Weekly under each search, empty and ready |
| 3 | Standard Search | One DataForSEO run fills both tabs, with better results |
| 4 | Shockwave AI Search | One AI run fills both tabs |
| 5 | Manual Search | Catalog and hand-added sites in both tabs, plus the weekly work |
| 6 | Link report | **His sheet inside Shockwave** |
| 7 | Link checker | Every link tested automatically |
| 8 | Weekly plan and drafts | The team knows what to post each week |
| 9 | Targets and reminders | Weekly numbers on Overview and Dashboard |
| 10 | Weekly report | PDF, Excel and link, with the LeadMaker name |
| 11 | Pilot and handover | Proof that we can replace the outside company |

**Release points:** A = Phases 1–3 · B = Phases 4–5 · C = Phases 6–7 · D = Phases 8–10 · then the pilot.

---

### Phase 0 · Prepare

1. Get a clear yes on Q4. Q1–Q3 can follow.
2. Confirm the database connection points to project `wervcffooayfcqikrplj`, with a read-only query.
3. Check that no other session is changing `src/features/backlinks/` or adding migrations.
4. Save today's numbers for comparison: Philippine Leads lists, Live links and month progress.
5. Ask for one or two real weekly files (`.xlsx`), including the Blog Submission tab. We only have
   screenshots.

**Done when:** the read-only query works and shows the right project.

### Phase 1 · Database (done 2026-12-31)

1. Write and apply `0125` to `0128` in order.
2. Address cleaner in one place: SQL `private.clean_live_url` and the same rules in
   `src/features/backlinks/links/url.ts`. Lower-case host, drop `www.`, `#…`, tracking parts
   (`utm_*`, `fbclid`, `gclid`) and the last slash. Keep other parameters, since some sites need them.
3. Regenerate `database.types.ts`; run `get_advisors`.
4. Check that deleting a client removes the new rows, and add stored report files to the delete
   clean-up (Phase 10).

**Tests** (run on a local in-memory copy built from the migrations, never on live data): same link twice is refused, also with `utm_source` added · two Medium posts in
one week both save · a vendor link adds no work item · Live → gone removes it · a VA can't touch a
client they can't see · a viewer can't write · month progress goes up by exactly one · old submission
flow gives the same results as before · a site can wait in One-time and Weekly at once · two topic
places on one platform both save · a run never changes a decided row.

**Done when:** all tests pass and the advisors show nothing new.

### Phase 2 · The two tabs under each search (done 2026-12-31)

1. `components/link-kind-tabs.tsx`: One-time and Weekly, with a caption and a count, used by all three
   searches. A calmer look than the search tabs, so the two levels are easy to tell apart.
2. `mode-tabs.tsx`: add **Link report** as a fourth tab, set apart from the three searches.
3. `page.tsx`: read `mode` and `links`; load only the open list.
4. **One-time** shows exactly today's lists. **Weekly** shows the new table with its own lists:
   Up to 30, More, Approved, Rejected, Hidden.
5. **Manual Search › Weekly** already shows approved weekly sites as a simple list. The weekly work
   comes in Phase 5.
6. Empty lists with one clear next step. Loading states, phone width, light and dark.
7. Viewers can read everything; buttons follow the existing permissions.

**Done when:** old links open the same place as before, One-time shows the same rows as today, and every
Weekly tab opens empty with a helpful message.

**Decided while building:**

- The code is in `src/features/backlinks/links/`. The address is `&links=weekly`; without it the page
  opens One-time, so old links work. Switching search keeps the chosen tab.
- **Link report** shows as a locked fourth tab ("Coming soon") until Phase 6, not as an empty page.
- **Move to Weekly / Move to One-time** is in each place's panel. Work that is already submitted or
  live can't be moved.
- **Add a site** by hand already works on Manual Search › Weekly. A link to all of Reddit, Quora or
  Pinterest is refused, with a hint on which link to paste.
- Manual › Weekly lists: Approved, Paused, Rejected, Hidden, and More only when it has something.
- To change in Phases 3 and 4: the empty Weekly text under Standard and AI says the search doesn't fill
  the list yet, and Find places and the run progress show only under One-time.

### Phase 3 · Standard Search fills both tabs (built 2026-12-31, paid test open)

**A. Searching**
1. The Find places window gets **Look for: Both · One-time · Weekly**.
2. Searches for Weekly, by topic, country and language. The ones we already have (`{topic} forum`,
   `{topic} community`, `{topic} write for us`, `{topic} blog`) move to Weekly. New ones, for example:
   `{topic} community {place}`, `{topic} subreddit`, `{topic} quora space`,
   `{topic} medium publication`, `{topic} facebook group {place}`. Plain words only: our rules don't
   allow Google operators, because they cost more.
3. **The limit stays 60 searches a run, so the price stays the same** (up to about $0.36 for Google).
   With "Both": up to 36 for One-time and 24 for Weekly. Keep `search-plan.ts`, `buildQueries` and the
   database limits equal.
4. `classify.ts`: today it can hide articles and business pages that would be fine to post on. Weekly
   results get their own rules. Blocked, competitor, own-site and excluded-word rules stay for both.

**B. Sorting and relevance** (this is where the main rule in 4.8 is built)
0. Follow every row and step in 4.8 for Standard Search. The run snapshot keeps the setup it used.
1. Claude's review also answers: one-time, weekly or both · topic fit · country fit · what to do ·
   what kind of post.
2. **Low relevance can't be in the top list.** It goes to Hidden with "Not related enough".
3. **"Up to 30" for each tab**, never filled up with weak ones: "12 places worth your time".
4. The order is relevance, then how doable it is, then strength. The AI verdict finally counts here.
5. A US-only list isn't suggested to a Philippine shop (country fit).
6. Weekly sites in the top list are opened once with the safe page reader: public, listed by Google,
   links shown? Until then they say "Not checked yet". The reader learns to see **noindex** (today it
   only sees nofollow), and `CLAUDE.md` gets the new rule for when the server may open such a page.
7. **Re-rank** sorts saved results into the two tabs without new searches.

**C. Easier to read** (all three searches use the same table parts)
1. One-time columns: **Site · What to do · Relevance · Site strength · Cost · Why**.
2. Weekly columns: **Site or topic place · What to post · Relevance · Site strength · Verdict · Why**.
3. **Relevance:** High / Medium / Low. **Site strength:** Strong / Good / Fair / Weak, with the small
   number beside it. Each header has a one-sentence explanation.
4. **What to do** (one-time): Submit a listing · Claim profile · Join · Ask to be added · Pitch an
   article · Be a guest · Paid listing. **What to post** (weekly): the types in 4.4.
5. "Score" is gone. Filters: Relevance, What to do or post, Free or paid.
6. Use the real site name, not a words-in-title guess. Test on the `zoominfo.com` row.
7. Row menu: Approve, Reject, **Move to Weekly / One-time**.

**Test:** old and new side by side on Philippine Leads, and one client with a very different setup, to
prove the results follow the setup. A person marks each top result related or not,
without seeing which version it came from. This test spends money, so I ask first.

**Done when:** one run fills both tabs, at least 8 of 10 top results in each are marked related, no Low is
in a top list, the Google cost is unchanged, and the AI part costs only a
few cents more.

**Release A.** The new layout is live and Standard Search fills both tabs.

**Built (2026-12-31).**
- Database: `0129_weekly_links_standard_search.sql` (footprints say which tab they fill, the run knows
  what to look for, Re-rank fills both tabs).
- Rules: `relevance.ts` (match with the setup, country, order), `search-plan.ts` (36 + 24),
  `shortlist.ts` (review and both lists), `links/page-check.ts` (what the page showed).
- Screens: `components/table-parts.tsx` (shared columns, filters, row menu) and
  `components/standard-run.tsx` (Find places, Re-rank, progress and notices on both tabs).
- Tests with made-up answers cover the search plan, the relevance rules and both lists. **Not tested yet
  with a real search**: that costs up to about $0.36 for Google plus about $0.06.

**First paid test (2026-12-31, Philippine Leads): not a fair test.** DataForSEO had an open outage
(since 11:50 UTC): most searches timed out, and 4 were charged but came back without the sites'
addresses. The search stopped by itself with a clear message, at $0.032. Run it again when
https://status.dataforseo.com is clear. What it changed in the code:
- an answer without usable addresses is never saved as "0 results", and is not retried (it was charged);
- two batches in a row without an answer stop the search with a clear message (`outage.ts`);
- the progress card says 20 to 40 minutes, which is what real searches have taken.

**Left for later phases.**
- 4.8 step 5 (the relevance check on sites added by hand): Phase 5, Manual Search.
- Search words suggested by AI from the buyer description: done for AI Search in Phase 4. Standard Search
  still uses the topics, services, industries and places in the setup.
- The AI One-time table has the new columns since Phase 4; Manual's comes in Phase 5. Every Weekly table has them.

### Phase 4 · Shockwave AI Search fills both tabs

1. The run window gets the same choice: **Both · One-time · Weekly**.
2. **The main rule (4.8) applies to every search task and every verdict.** **One-time research** keeps
   today's categories. New: topic relevance is a gate and at least half of
   the order, bonuses can't lift a weak topic, and thin "best of" pages (affiliate lists, no real
   authors) drop out of the top list.
3. **Weekly research** is new. Five groups of searches:
   - topic places inside big platforms (subreddits, Quora Spaces, Medium publications, boards, groups);
   - forums and communities on the topic, in the country and language;
   - niche blogs and magazines that take regular contributors;
   - Q&A pages where buyers ask the client's questions;
   - where competitors post, from the saved competitor link data (no new cost).
4. For each weekly site: read the site, its rules page and one recent public post, then apply the 8 tests
   (4.5). The result is **Post here / OK / Avoid** with the reason and the proof page.
5. **Cost:** a run may use 80 web searches today, at about 1 cent each. "Both" keeps about 20 for Weekly
   and raises the limit to 100, so about **$0.20 more**. The last run cost $0.88. The window shows the
   estimate first, and the budget limits stay.
6. New prompt versions (`judge.v3`, `editor.v2`, `posting.v1`), so saved runs keep their old results.
7. Same safety as today: only accept sites that were really found, treat page text as untrusted, one
   search at a time per client.
8. Same tables, names and filters as Phase 3. "Fit" is replaced by Relevance.

**Done when:** one run fills both tabs; for a test client Weekly has at least 10 "Post here" or "OK" sites
and a person agrees with at least 8 of every 10 verdicts.

**Built (2026-12-31).**
- Database: `0130_weekly_links_ai_search.sql`, live. It also fixes a Phase 1 mistake: an empty score was
  saved as 1 (Low). The 30 rows saved that way are empty again.
- Engine: `ai-search/run.ts` (shared run helpers), `weekly.ts` (research and checks for Weekly), `score.ts`
  (order of One-time finds), `links/posting.ts` (the 8 tests), `rejected.ts` (sites called "Not relevant"
  before, for both searches).
- The dossier now holds the words the buyers use, and every search task gets them.
- Screens: the run window's choice, one run button, progress and notices on both tabs (`ai-run.tsx`), and
  the Phase 3 table for One-time finds (`ai-prospects-table.tsx`).
- A place that fits Weekly better moves there by itself; one that fits both is in both tabs.

**What differs from the text above.**
- Claude's web search does not return Reddit or Quora pages, and those sites (also Facebook, LinkedIn and
  Pinterest) refuse our page reader. So a topic place counts only when a page we opened really names it.
  It can't get better than **OK**, "Page not checked yet", until a person looks.
- "Post here" needs three things: we opened the page, we read a rule there that lets a business post, and
  the place is alive. A rule Claude quotes that isn't on the page is not used.
- A Weekly run uses at most 48 searches; "Both" adds up to 20 to the usual 80. The window showed about
  $0.65 for one place and few kinds of sites; a client with more places comes to about $1.10.

**Tested without paid calls.** `tests/ai-weekly.test.mjs`, a database test on a local copy, and four whole
runs there with made-up answers (Both twice, One-time, Weekly). **Not tested yet with real answers**: the
"Done when" line needs one paid run, up to about $1.10.

### Phase 5 · Manual Search: both tabs, and the weekly work

**A. One-time** (today's work list, with one addition)
1. "Ask to be added" rows, such as best-of lists, get a contact panel: name, email or form link, price
   asked, status and follow-up date.
2. "Write the email" makes a short draft from the client's real facts. **A person sends it.**
3. Paid offers record the price, with a reminder that paid links need a sponsored or nofollow mark.

**B. Weekly**
1. **My sites:** every approved weekly site from any search. Site or topic place · Types · Relevance ·
   Verdict · Last posted · Next possible date · Login · Status (active or paused).
2. **Add from catalog** shows only sites that fit the open tab **and the client's setup** (4.8), now also
   the words to leave out and the kinds of site. **Add by hand:** paste an address, pick
   the types; the page is checked and you see the verdict before saving.
3. **This week:** add a line (site, type, what to post, who), then paste the live link. Automatic
   planning comes in Phase 8.
4. The same site can be used again and again, each time as its own link.

**C. The catalog** (`0133`)
1. Mark every existing row One-time, Weekly or both.
2. Research and add weekly sites by industry and country, checked by hand against the 8 tests. Start with
   skincare and beauty (Philippines), insurance (US) and B2B outsourcing (Philippines, South Africa, US),
   which cover the current clients.
3. Add warnings for the weak ones in section 2.3, so nobody adds them by mistake.

**Done when:** a VA can approve a weekly site in any search, post on it in two different weeks, and see two
live links counted.

**Release B.** All three searches work with both tabs.

**Built (2026-12-31).**
- Database: `0131` to `0133` are live. `0133` (the catalog data) went in right after the deploy, because the
  app before Phase 5 didn't know Weekly rows and would have offered them under One-time.
- One-time: the Phase 3 columns, the contact panel with the email draft (`outreach-panel.tsx`,
  `pitch.ts`) and "Check it fits this client" in the add dialog.
- Weekly (`links/components/manual-weekly.tsx`): This week (`week-view.tsx`, `post-sheet.tsx`), My sites,
  Add from catalog (`weekly-catalog.tsx`), Add by hand (`add-weekly-site.tsx`). The rules for weeks, gaps
  and the 60% mix are pure (`links/week.ts`); one site's check is `links/place-check.ts`.
- Catalog: 17 rows are "both" and 2 are weekly only. 14 new weekly sites: 3 for the Philippines, 4 for US insurance,
  7 for B2B outsourcing. 9 weak sites are saved switched off, so their warning shows when someone adds one.

**What differs from the text above.**
- Reddit, Quora and Pinterest can't be ticked in the catalog: "Choose a place" leads to Add by hand.
- Only sites whose rules page we opened went in. Left out: theAsianparent (refuses automated visits),
  Reddit places and forums we couldn't open, and UK and Australian magazines (no client there yet).
- Add from catalog lists sites about the client's subject first, then general ones (`weeklyOrder`).
- Hardly any forum passed the tests; most new sites are magazines that take articles, often once or twice
  a month, not weekly. The searches and Add by hand must bring the topic places.
- Without a weekly goal (Phase 9), the week shows only how many of its own lines are done.

**Tested:** a database test on a local copy, including two weeks on one site counted as two links,
`tests/weekly-work.test.mjs`, and every screen with sample data. **Not tested yet:** the relevance check
and the email draft with real answers (they use the AI budget).

### Phase 6 · Link report sheet (built 2027-01-01, a real company file not tried yet)

Files in `src/features/backlinks/links/`: `queries.ts`, `actions.ts`, `schemas.ts`, `url.ts`,
`paste.ts`, `sheet.ts`, `components/`.

1. **Sheet view** (4.3): week switcher (`?week=2026-11-16`), type tabs with counts, title bar, numbered
   rows, link opens in a new tab, row menu (edit, mark gone, delete).
2. **Add links** for work done outside Shockwave: a paste box that understands plain links, "Website + link" columns and copied Google
   Sheets rows. It guesses the type from the site (Pinterest → Image Sharing, Quora → Q&A) and shows
   a preview with duplicates marked. Nothing saves before "Add 12 links".
3. **Import** (optional, for old sheets) `.xlsx` and `.csv` up to 2 MB and 2,000 rows. Tab names map to types; title and heading
   rows are skipped; the date comes from the file name or the user. You choose "Made by our team" or
   "Made by the outside company".
4. **Export** `.xlsx` (one tab per type, same titles and columns) and `.csv`. Text starting with
   `= + - @` is made safe, so a file can't run a formula.
5. Library: `read-excel-file` and `write-excel-file` (MIT, both updated this week; `exceljs` was last
   changed in 2024). Confirm several tabs and clickable links work before adopting them. Both load
   only on the server.
6. Overview keeps its manual "log work" button, with a hint to use this page for backlinks.

**Done when:** links that go live under Weekly and One-time show up here by themselves, a real file from the outside company imports correctly, exports to the same shape, and
importing it a second time adds nothing.

**Decided while building:**

- Address: `?mode=report`, with `&week=2026-11-16`, `&view=month&month=2026-11` or `&view=all`. It opens
  before the setup is finished too, because old links can be added at any time.
- **No new migration.** Everything goes through the Phase 1 functions (`link_report`, `log_backlink_posts`,
  `save_backlink_post`, `decide_link_check`, `delete_backlink_post`, `undo_link_import`).
- **Library (changes point 5):** our own small reader and writer, `links/xlsx.ts`, on `fflate` (MIT, no
  dependencies) and `htmlparser2`, which we already had. The two libraries named above don't document
  clickable links and bring about 40 packages.
- **It runs in the browser (changes point 5),** loaded only when someone imports or exports. The file never
  leaves the computer; only the links the user confirms are sent, and the server checks each one again.
  Limits: 2 MB, 40 MB unpacked, 200,000 cells, 2,000 links.
- After an import the page opens the week, month or all time those links belong to.
- "Who made these links" has no default for a file. Links by the outside company show in the sheet but
  never count as delivered.
- **Lists you added or imported** shows every list, with **Take back** for admins and managers
  (`backlinks.undo_import`).
- A one-time listing is edited in Manual Search, not here. Marked gone, it goes back to work to do.
- Gone links stay in the sheet, crossed out and last. The Excel file leaves them out; the CSV keeps them,
  marked "Gone".
- The Check column says "Not checked yet" until Phase 7.

**Tested:** `tests/link-report.test.mjs`, a database test on a local copy (a made-up file in the company's
shape: the second import adds nothing, our own export adds nothing, 2,000 links in one list), the exported
file opened in real Excel, and every screen with sample data. **Not tested yet:** a real file from the
outside company.

### Phase 7 · Link checker (built 2027-01-01, the day of live checks comes after the release)

1. Build on the page reader from Phase 3 (`ai-search/fetcher.ts`, which already blocks private addresses
   and limits size and time) and move it to a shared place. New: for the client's own domain it returns
   the **link found and its marks** (today it only counts links). A separate pure function reads the
   HTML, so it can be tested from saved pages.
2. Answers in plain words:

| Shown | Means |
|---|---|
| Link found · followed | Best |
| Link found · nofollow / user post / sponsored | Counts for visibility |
| Name only, no link | The business is mentioned, but not clickable |
| No link found | Look at the post |
| Hidden from Google | The page has noindex |
| Page gone | 404 or 410 |
| Needs a manual check | The site blocks checkers or needs sign-in |

3. **When:** right after saving, after 7 days, then monthly for 6 months. "Check now" for one row or a
   selection. Runs inside the existing `/api/cron/backlinks` job in small groups, one request per site
   per second.
4. One failed look never means "gone". It takes two, a day apart, and then a person confirms.
5. The same check runs for Live one-time listings.
6. Update the rule in `CLAUDE.md`: the server may also fetch links the team saved, only with this
   fetcher.
7. No API cost.

**Test set:** the 15 links in section 2.3. The checker must match that table, or say "Needs a manual
check". It must never say "followed" for a nofollow link.

**Done when:** the test set passes and a day of live checks causes no errors.

**As built**

- **Code:** `links/find-link.ts` (reads the page and decides, pure), `links/check-view.ts` (the words on
  screen), `links/check-links.ts` (opens the pages and saves what was seen),
  `components/check-state.tsx`. Database: `0134` (`request_link_checks` for "Check now"; `link_report`
  also gives `check_fails`).
- **The reader stayed where it is (changes point 1).** `openPage` in `ai-search/fetcher.ts` now gives the
  page itself, and every other reader uses it too, so there is still one place with the safety rules.
- **The words** are shorter, to fit the column: Followed link, Nofollow link, User post link, Sponsored
  link, Name only, no link, No link found, Page not found (missing once), Page gone (missing twice),
  Didn't open, Check by hand, Checked by hand. "Hidden from Google" is a second line, because it can go
  with any of them. Press the tag for the reason, the date and the buttons.
- **Only links to look at** shows the links that need a person. Two buttons there: "The link is there"
  and "It's gone". "The link is there" ends by itself when a link the checker saw later disappears.
- **A link through the site's own redirect address counts as nofollow,** never as followed. So does every
  link on a page that tells Google to follow nothing.
- **When unsure, it says "Check by hand":** robot checks, sign-in pages, pages that only fill themselves
  in a browser, files, very long pages, and the sites we never open (Facebook, Instagram, LinkedIn,
  Pinterest, Quora, Reddit, also through a short link).
- **Times:** right after saving, a week after going live, then every 30 days for six months. A site with a
  problem is tried again after two days. Two looks on one day count as one. Clients who left are skipped.
- **"Check links now"** opens up to 100 shown links, 8 per call. Longer lists are left to the job.
- The Excel file has the check only with "More columns", so the plain file keeps the client's shape.
- The bell message for a gone link came with Phase 9.

**Tested:** the 15 real links: seven are read and match section 2.3 (one missing page, three with a mark,
three with only the name), eight say "Check by hand", none wrongly says "followed". Also
`tests/link-check.test.mjs`, a database test on a local copy, and every screen with sample data.
**Not tested yet:** a day of checks on the live site. The one live listing today (GoodFirms) refuses
automatic visits, so it will say "Check by hand".

**Release C.** He can see his sheet in Shockwave, with every link checked.

### Phase 8 · Weekly plan and drafts (built 2027-01-01)

1. **Plan this week** fills the weekly number:
   - active sites only, longest since last post first;
   - respects `min_gap_days` and `max_per_week`;
   - keeps the 60% on-topic rule;
   - mixes types;
   - picks a published article or page to share, the least recently used first;
   - assigns to the client's VA. The VA can swap any line.
2. If there are too few sites, it plans fewer and says "Add 2 more sites", instead of repeating one.
3. **Suggested text**, made for the site and type: short post, image description, a real answer to a
   real question, or an original short article. Different every time; compared with earlier posts for
   the client so it isn't a near copy.
4. AI rules: only facts from the brief, the approved business profile and the article; no invented
   numbers or reviews; the YMYL rules in 4.7; follows the site's own rules; natural anchor text (brand
   or page title), not the same keyword each time.
5. **Images** come from the client's media library.
6. **Work view** (4.2b): Open site, copy text, copy link, paste live link, done.
7. **From Content:** when Content publishes a Pinterest post with a link, offer to add it to the report,
   so it isn't typed twice. Never count it twice.
8. Move an unfinished line to next week with one click.

**Done when:** a VA can finish a five-link week from this page alone, with no separate sheet.

**As built**

- **Code:** `links/plan.ts` (picks the lines, pure), `links/post-text.ts` (checks a text, pure),
  `links/post-writer.ts` (writes it), `components/plan-dialog.tsx`, `components/work-sheet.tsx` (the work
  view), `components/post-image.tsx`. `components/post-sheet.tsx` is now only "Edit the line". Database: `0135`.
- **Plan this week** shows the lines before it adds them. The number is asked for each time (the client's
  weekly goal, or 5 when it isn't set, minus what is on the list).
  The database checks every line again and adds all of them or none.
- **Too few sites:** it plans fewer and says how many on-topic sites to add, and whether general sites were
  left out by the 60% rule or sites were used too recently.
- **Who:** the person who did the client's posts last, else the VA with a task for the client, else you.
- **What to share:** articles published from Content, then the other posts on the site, the newest first.
- **Suggested text:** "Suggest a text" on a line, or "Suggest 5 texts" for the week, one after the other so
  each differs from the ones before. Written by Sonnet 5.5 and shown under "Weekly post text" in the costs.
  A near copy is written once more. What a person must look at (a copied sentence, a number that isn't in the
  facts, a risky promise, a site rule) stays on the line as "Text to check" until someone ticks it off.
- **Q&A lines** need the real question first; the app never makes one up.
- **Work view:** three steps: open the site, copy the text, paste the live link. "Copy text with the link"
  copies linked words for editors with formatting, and the address at the end for plain boxes. Text is saved
  when you leave the box. Opening the site turns your own line to "Doing".
- **Pins:** Pins from the last 60 days with a link to the client's site are offered on this week's page. One
  Pin is one link, also when someone pastes its address by hand.
- **Moving:** the arrow on a line moves it to next week with its text. Unfinished lines of earlier weeks are
  offered on this week's page and move together.

**Tested:** `tests/weekly-plan.test.mjs`, `tests/post-text.test.mjs`, a database test on a local copy (37
checks), and the screens with sample data (light, dark, phone).

**First real week (1 January 2027, Philippine Leads):** five catalog sites, five lines and five AI texts
($0.13 for seven calls). Every fact was right and nothing was posted. What it showed, and the fix:

- **Length:** guest articles ignored the site's word count. It's now read from the site's rules
  (`wordRange`) and asked for; a text that misses it is written once more, and the work view shows the count.
- **Author box:** guest articles and blog submissions end with an "About the author" line, which carries the
  link when the site doesn't allow one in the text. With no words to link, the text is copied without the address.
- **Title:** written after the text, so it names what the text is about.
- **Note:** only about steps a person must do, and never cut inside a word.
- **Names:** 19 catalog sites carried an old search title or a bare address ("Guest post & … submission").
  They have real names, and a search can't rename a site that is in the catalog (`0136`).

**Not tested yet:** a full week with a real VA.

### Phase 9 · Targets and reminders (built 2027-01-01)

1. Edit client: "Weekly links per week", with a live hint: "5 a week is about 20 to 25 a month, inside
   your target of 25".
2. Backlinks header and Overview: `This month 14 of 25 · Weekly 10 · One-time 4` and
   `This week 3 of 5`.
3. Dashboard: a "Weekly links" column and a filter for clients that are behind.
4. An agency view, **Weekly links this week**: every client, done, target, who works on it, gone links.
5. Bell: to the VA on Wednesday when the week is under half; to managers when a counted link is gone.
   One message per person and client while unread.
6. The existing "behind on backlinks" alert keeps using the one monthly total, so nothing alerts twice.

**Done when:** the numbers on Overview, Dashboard, Backlinks and the report are the same.

**As built**

- **Code:** `links/goal.ts` (the hint and the order of clients, pure), `links/summary.ts` (the one read),
  `components/goal-line.tsx`, `components/weekly-overview.tsx`, the page `/weekly-links`. Database: `0137`.
- **One read:** `weekly_links_summary` gives the week and the month of any client. Backlinks, Overview,
  Dashboard and Weekly links all use it. The month comes from `month_progress`, as everywhere else.
- **The goal** is in Edit details under "Every week", 0 to 50, 0 = no goal. A change is in the history.
- **The line** "Links this month 14 of 25 · Weekly 10 · One-time 4 | Weekly links this week 3 of 5" is above
  the tabs on Backlinks and under the month's work on the Overview. A past month shows no week.
- **Behind** means: Active client, and from Wednesday fewer than half done, at the weekend fewer than the
  goal. Monday and Tuesday never say "behind". A past week says "Short by 2".
- **Weekly links** is in the agency menu. VAs see the clients they have tasks for. Clients without a goal and
  without links are only named under the table.
- **Who works on it:** the people on the week's lines, else who posted last, else the VA with the latest
  task, else the account manager. The Wednesday message (07:00 Phoenix) goes to the same people.
- **Gone link:** the account manager hears it (every admin and manager when the client has none) on the
  checker's second miss, or when someone else marks a counted link as gone. One-time listings too.
- **Costs** count the price of a weekly post in the month it went live.
- **Texts:** the writer no longer uses words of its instructions, such as "A short ending", as a heading.
- The Monthly report shows weekly links apart since Phase 10.

**Tested:** `tests/weekly-goal.test.mjs`, a database test on a local copy (50 checks), and the screens with
sample data (light, dark, phone). **Not tested yet:** a real Wednesday message, and a new AI text.

### Phase 10 · Weekly report (built 2027-01-01)

1. `backlink_weekly_reports`: client, week, status (`draft → approved → sent`), frozen rows, short note,
   recipients, private link token, PDF path. Its own table, because `client_reports` holds one row per
   client and month.
2. **Every Monday** a draft for last week is made for clients with weekly links switched on. Managers get
   "3 weekly reports are ready to check".
3. **What it shows**, LeadMaker branding only:
   - title "Weekly Work Report", client, dates;
   - totals by type;
   - one table per type: S.No, Website, Live Link, with the link kind in small text;
   - a short "What we did and why" note, written by AI and editable;
   - links that need attention are for the team only.
4. **Ways out:** PDF, Excel in the same shape as his sheet, a private web link, or email after a manager
   approves. Reuses `sendEmail`, the PDF theme, the private bucket and the public page pattern.
   `noindex` on the public page.
5. **Monthly report:** `gatherBacklinks` also reads weekly links: totals by type, one-time and weekly
   apart, best new links. Rankings are already in that report, which covers his "we now rank here".
   Old reports stay as they were.
6. Nothing is emailed to a client unless `weekly_report_on` is set **and** a manager pressed Send.

**Done when:** one test week gives a correct PDF, Excel file and web link, and one email to an address you
choose arrives. I ask before that email.

**Release D.** The whole weekly job runs in Shockwave.

**As built**

- **Code:** `src/features/reports/weekly/` (pure helpers in `data.ts`), the team page
  `/clients/<slug>/backlinks/weekly-report?week=` and the client's `/report/week/<token>`, both with `/pdf`
  and `/xlsx`. Database: `0138`, `0139`.
- **Who:** the people who can open the Monthly report can read it; admins and account managers make, approve
  and send (`backlinks.weekly_report`).
- **Opened from** the Link report ("Weekly report") and the "Client report" column on Weekly links.
- **The rows are frozen** when the report is made: live links of our team and one-time listings of that week.
  Links from the outside company and links that are gone stay out. "Refresh links" reads them again while it
  is a draft; after that the page says when the week has changed.
- **Monday drafts** are for clients with a weekly goal, or with a weekly link that went live, and only when
  there is a link to show. One message per manager: to the report, or to Weekly links when there are several.
- **The note** is written by Claude in the background and has to be there before Approve.
- **Approve** makes the private link; Reopen stops it and the next Approve makes a new one.
- **Emails to the client** are off per client. While off, a report only goes to addresses of the team, which is
  also how to send a test. The email has the PDF and the Excel file attached.
- **Monthly report:** "Went live" and "Live in total" count both kinds; weekly links by type and the ten best
  new ones are shown, then the one-time links. Without weekly links, and in older reports, nothing changes.
- **Also fixed:** links in the PDFs wrap without an added hyphen, and the LeadMaker logo on the Monthly
  report's page is no longer stretched.

**Tested:** `tests/weekly-report.test.mjs`, a database test on a local copy (70 checks), and the pages, PDF and
Excel file with sample data (light, dark, phone). **Not tested yet:** a real week, Claude's note, a real Monday
and the test email.

### Phase 11 · Pilot and handover (tools built 2027-01-01, the pilot itself not started)

1. The pilot client is **Philippine Leads** only (decided 2027-01-01; DMD Skin Sciences isn't added). Our links are measured
   against the goals below. A side-by-side with the outside company needs their links for Philippine Leads, if they made any.
2. If there are any for this client: import the last month of the outside company's sheets as history and let the checker look at them.
3. Run four weeks. Compare each week:

| Measure | Goal |
|---|---|
| Links still open after 4 weeks | 95% or more |
| Clickable link to the client | 90% or more |
| Not hidden from Google | 85% or more |
| On-topic sites | 60% or more |
| VA time per link | Written down, so you can compare the cost |

4. Also watch visitors from these sites, if Analytics is available, and Search Console. Don't expect
   ranking changes in four weeks.
5. Write a short VA guide and the "when is a link good" rules, inside the app and as one page.
6. Update `CLAUDE.md`, `docs/architecture.md`, this folder and the Shockwave guide.
7. **You and the client decide** whether to stop the outside company. Before that: make sure LeadMaker has
   the logins of every account they created for clients.

**As built** (steps 3, 5 and 6; migration `0141`)

- **"How good are these links?"** on the Link report (`links/quality.ts`, `components/link-quality.tsx`): our team and
  the outside company beside the goals, for the week, month or all time on screen. One-time listings are left out.
  Only clear answers count. A page the checker couldn't read, or a site nobody judged, is "not known" and never
  moves a number. Before the first link is 4 weeks old, the first measure shows the day it can be judged.
- **On topic for the outside company's links:** their links have no saved site, so the app can't know. In a link's menu a
  person picks "The site is on topic" or "It's a general site" (`set_link_topic`). The same website's other
  links without an answer get it too; an answer given before stays.
- **Minutes per link** (`backlink_posts.minutes`, optional): asked next to the live link, averaged in the
  comparison, and a column in the Excel and CSV files.
- **VA guide** at `/weekly-links/guide`: seven steps, when a link is good, the goals, what the checker's words mean, kinds
  of posts and what never to do. "Print" gives three pages. Linked from Weekly links, Manual Search → Weekly and the comparison.

**Tested:** `tests/link-quality.test.mjs`, a database test on a local copy (21 checks), the screens with sample data (light,
dark, phone) and the printed guide. **Waits for the user:** steps 1, 2 and 7, and posting for four weeks.

---

## 8. Later, not now

- Client portal: show the link report there (`client-portal` plan).
- Google index check for each link through a paid search, if the free noindex check isn't enough.
- Visitors per link from Analytics.
- A browser helper that sends the open page to Shockwave as a live link.
- Automatic checks for unlinked mentions of the client.

---

## 9. Risks

| Risk | What we do |
|---|---|
| Google sees weekly links as spam | Related sites, real content, no automation, no bought links without a mark |
| Accounts get banned for promotion | Site rules on every row, gap between posts, useful answers first |
| VAs rush to hit a number | On-topic rule, checker, and only live unique links count |
| Checker is wrong because a site blocks it | "Needs a manual check"; a person decides |
| Counting twice | One ledger, unique source, unique address, tests in Phase 1 |
| Too few sites in a small niche | Plan fewer, say so, use topic places in big platforms |
| Migrations clash with other work | Check the number before each file; Phase 0 step 3 |
| Bad files on import | Size and row limits, server-side reading, preview first |
| Costs | Finder and drafts are small, shown first and inside the existing AI budget |

**Going back:** the new tables stand alone. If something goes wrong, we put back the previous version of
the app and the old page works as before; the saved links stay in the database.

## 10. Checks before each push

- `npm test`, lint, typecheck and `npm run build` on a clean copy.
- Unit tests for: address cleaner, paste reader, Excel reader, link checker (saved pages), weekly planner,
  relevance order.
- Database tests, rolled back; `get_advisors`.
- Browser: admin, VA and viewer; light and dark; phone width; client with no setup; empty week.
- No open search or publish run before a deploy.
- Only this work's files are staged. Push only after your OK.

## 11. Files

**New:** `src/features/backlinks/links/**`, `src/features/backlinks/weekly/**`,
`components/link-kind-tabs.tsx`, `src/features/reports/weekly/**`, a public page for the weekly report,
migrations from `0125`, tests.

**Changed:** `backlinks/page.tsx`, `components/mode-tabs.tsx`, `constants.ts`, `classify.ts`, `scoring.ts`, `shortlist.ts`, `search-plan.ts`,
`ai-search/{config,prompts,schemas,pipeline,fetcher}.ts` and its list view, `backlinks-view.tsx`,
`manual/components/submission-sheet.tsx`, `reports/gather/stored.ts`, `reports/types.ts`, the report
document and PDF, `roles.ts`, `navigation.ts`, the Supabase proxy's public paths, `next.config.ts`,
`team/activity.ts`, the notification bell, Overview and Dashboard, client delete clean-up, `CLAUDE.md`.
