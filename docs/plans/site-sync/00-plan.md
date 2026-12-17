# Site sync: the app follows what happens to an article on the client's site

Status: **built 17 December 2026** with the recommended decisions D1–D8 (last section: what changed).

## In one paragraph

An article published from the app can later be deleted, unpublished, renamed or edited directly on
the client's site (Sveltia CMS, WordPress, or GitHub itself). Today the app never looks again after
the article goes live, so it says "Published" forever. This plan makes the app check every
published article against its site: within 5 minutes for Git sites, within the hour for WordPress,
and right away when someone opens the article. A removed article leaves the Published list and the
month's numbers, and waits 30 days under "Removed from the site", where it can be published again,
kept as a draft, or deleted.

---

## 1. What happened to "TITLE TEST" (checked in the database, on GitHub and on the site)

| Time (UTC, 17 Dec) | What happened | What the app knew |
|---|---|---|
| 12:40:24 | The app committed `src/content/blog/title-test.md` (commit `9c7b9ea`) | Publishing |
| 12:40:57 | The page answered and showed the title | Published, **Live** |
| 12:41:20 | Sveltia CMS deleted the file (commit `0a26556`, "Blog: delete "title-test" +1") | **Nothing** |
| 12:54:02 | Our new keyword reader got "404 not found" for the page and marked it gone | Known, but only to the Rankings page |
| Now | The file isn't in the repo and the page answers 404 | Still "Published · Live", and still counted as 1 delivered article for December |

**It is not a failure. The check was never built.** There are four separate gaps:

| # | Gap | Where |
|---|---|---|
| G1 | After an article is live, nothing checks it again | `git-sites/deploy.ts` stops at "live"; `/api/cron/content-publish` only looks at builds still waiting |
| G2 | GitHub would tell us, but we don't listen | The GitHub webhook handles only "app uninstalled" and "repo removed". The app isn't subscribed to pushes |
| G3 | The app finds out and still says Published | Clicking Update or Unpublish does notice "The post was deleted on the site", shows the message, and leaves the status as it was |
| G4 | Two parts of the app disagree | The keyword reader marked the page gone; the article was never told |

**The same gap exists for every way of publishing:**

| Route | Deleted on the site today | Noticed? |
|---|---|---|
| Git site (Sveltia, Decap) | File removed from the repo | Never |
| WordPress with the LeadMaker Connector | Post in the trash, or deleted | The page list learns it (trash within 6 hours, permanent deletes within a week), but the article is never updated |
| WordPress through Zernio | Post in the trash, or deleted | Never. Only scheduled articles are re-read |

Today only this test article is wrong. The other two published articles (South Africa SDR,
Philippine Leads) were checked and are live.

Also found: the History line says "**Zernio** published" for a Git site. Zernio had nothing to do
with it; the label is wrong for every article the system publishes by itself.

---

## 2. How to find out (research, and what I recommend)

| Way | Speed | Reliable? | Works for |
|---|---|---|---|
| **A. Ask the site every few minutes** (GitHub: is the file in the post folder?) | Up to 5 minutes | **Yes.** It compares with the truth, so a missed message doesn't matter | All routes |
| B. GitHub "push" webhook | Seconds | Not alone. GitHub's docs: failed deliveries are **not** sent again by themselves, and we must answer within 10 seconds | Sites connected with the GitHub App (not with a token) |
| C. Check when someone opens the article or the list | Immediate | Yes, for what is being looked at | All routes |
| D. Look whether the page answers 404 | Weekly, or on demand | **No, only as a hint.** A 404 can be a broken build, a firewall or a moved address | All routes |
| E. Read the commit message ("delete title-test") | Seconds | **No.** The real commit deleted **two** posts and named only one: "+1" | – |

**Recommendation: A is the truth, C makes it feel instant, B makes it fast, D only triggers a
check.** Every signal leads to the same one check, so there is one set of rules and one result.

**What A costs:** nothing in money. For a Git site it is one tiny request per site every 5 minutes
("has the branch moved since last time?"). Only when it has moved, one more request lists the post
folder and checks every article at once. GitHub allows 5,000 requests an hour per installation;
this uses about 12 to 24.

---

## 3. What the app does with each thing it finds

| On the site | The app does |
|---|---|
| **Deleted** (file gone, post deleted or in the trash) | Moves the article to **Removed from the site** (section 4) |
| **Unpublished** (`draft: true` in the CMS, or back to a draft in WordPress) | Same place, worded "Unpublished on the site". The file or post still exists, so **Publish again** switches it back on |
| **Renamed or moved** (the same file under another name) | Follows it: new path and new web address. Stays Published |
| **Edited** | Stays Published, with an "Edited on the site" tag. Update already warns before overwriting. Loading the site's version into the app is a later step |
| **Back again** (undo in GitHub, restored from the WordPress trash) | Returns to Published by itself, with its original publish date |
| **Same as before** | Only "checked 3 minutes ago" changes |

---

## 4. "Removed from the site"

You asked for a removed article to be removed from the app too. I recommend doing it in two steps,
because the text in the app may be the only copy left, and someone can delete a post by mistake:

1. **At once:** it leaves All, Published, the plan calendar, the month's delivered count, the
   keyword numbers and the target pages. It shows only under a new filter, **Removed (1)**.
2. **After 30 days:** it is deleted from the app for good. A line says how many days are left.

**What you see when you open it:**

> **Deleted on the site** · 17 Dec, 12:41 · by leadmakerAgency (commit 0a26556)
> It isn't on www.reddesertinsurance.com any more. It's deleted here on 16 January.
> **[Publish again] [Keep as a draft] [Delete now]**

- **Publish again** sends it as a new post, at the same address when that is free.
- **Keep as a draft** moves it to Drafts and stops the 30 days.
- **Delete now** removes it straight away, after a confirmation.

"Live", "View on the site", "Update on…" and "Unpublish" disappear, because they no longer make
sense.

**Who is told:** the person who wrote it and the client's owner get one notification per client:
"2 articles were removed from Red Desert Insurance's website". Deleting it from inside the app
stays silent, as today. History gets a line with who, when and the commit link.

---

## 5. Never remove by mistake

The dangerous error isn't missing a deletion for 5 minutes. It is marking 40 live articles as
removed because GitHub had a bad moment. Rules:

1. **Only a clear answer counts.** "Not in the folder" counts only when the repo, the branch and
   the folder were all read successfully in the same check. GitHub also answers "404" for a repo we
   may no longer see, so access is proven first.
2. **The whole folder is missing** (site rebuilt, posts moved): no article changes. The connection
   is marked "needs attention".
3. **Many at once:** when 3 or more articles **and** at least half of a site's articles vanish in
   one check, nothing is removed. The team gets "12 articles seem to be gone. Is that right?" with
   **Yes, remove them** and **No, check again**.
4. **Looked for elsewhere first:** the same content under another file name is a rename.
5. **Not while we are sending:** an article being published or updated, or committed in the last 2
   minutes, is skipped.
6. **A 404 page alone never removes anything.** It starts a check. When the file is there but the
   page isn't, the article gets "On GitHub, but not showing on the site" (often a failed build).
7. **Errors, timeouts and rate limits change nothing.** They are tried again at the next round.
8. **Zernio WordPress:** "not found" must come twice, 10 minutes apart, while the blog itself
   answers.
9. **Disconnected site or another branch chosen:** checks stop. Nothing is removed.

---

## 6. Everything a removal touches

| Place | Today | After |
|---|---|---|
| Article status and "Live" tag | Published, Live | Removed, with who and when |
| Articles list, plan calendar | Shown as Published | Only under "Removed" |
| This month's delivered articles, Overview progress | Still counted | Not counted (decision D3 for older months) |
| Monthly report | Counts it | Reports already made don't change; new ones use the corrected count |
| Keywords: "On the site", target page | Page already marked gone | The article stops counting too; a keyword aimed at it shows "Target page is gone" |
| Social posts linking to it | Would send people to a 404 | Scheduled posts with its address get a warning in the editor and the list |
| Client approval page and portal | Could show it as live | Hidden |
| AI "Posts from this article" | Uses its dead address | Off until it's live again |
| Its old address | 404 for visitors and Google | On Connector sites: "Send visitors to another page", opening the existing Redirects tab with the address filled in. Git sites: a note only |
| Update or Unpublish on a removed article (G3) | Error message, status unchanged | Moves it to Removed at once |
| Delete from the site, when it's already gone there | May fail | Counts as done |

---

## 7. Database (migration `0115` onward)

| Change | What for |
|---|---|
| `content_articles`: `site_state` (none, live, changed, hidden, removed), `site_checked_at`, `site_misses`, `removed_at`, `removed_how` (deleted, unpublished), `removed_by`, `removed_ref` (commit), `removed_from` (address, file path and file fingerprint, so it can be recognised if it comes back), `delete_after` | The state on the site, kept apart from the article's own status. The status itself goes back to draft, so everything that counts published articles is right without changes |
| `git_connections`: `seen_head`, `posts_checked_at`, `sync_problem`, `pending_removals` | "Has the branch moved?", and the "many at once" question |
| `content_article_site_result(article, result)` | The **one** function every route uses: applies removed, unpublished, moved, edited or back again, writes History and the activity log, and notifies. Safe to call twice |
| `content_article_keep`, `content_confirm_removals` | The buttons |
| Trigger on `wp_pages` | When the Connector's page list learns that a post is in the trash, deleted, a draft or back, the article follows in the same moment |
| `content_articles_expire()` | Deletes removed articles after 30 days. Daily |
| Notification kinds `content_removed`, `content_removal_check` | Section 4 and rule 3 |

The existing trigger that removes the delivered-work row stays, with the month rule from D3.

---

## 8. The checker

- `features/content/site-sync/` with one small reader per route (`git.ts`, `connector.ts`,
  `zernio.ts`) and one pure rules file (`decide.ts`): given "what we published" and "what is there
  now", it returns the result. The rules are tested without any network (`npm test` exists now).
- **When it runs:**

| Trigger | Git | Connector | Zernio WordPress |
|---|---|---|---|
| The 5-minute job (`content-publish`) | Every site, every 5 minutes | Each article once an hour, plus the page list's own news | Each article once a day |
| Someone opens the article | If last checked over 1 minute ago | Same | Same |
| Someone opens the Articles tab | That client's sites, same rule | Same | – |
| Keyword reader gets a 404 for an article's page | Yes | Yes | Yes |
| GitHub push message | Yes, within seconds | – | – |
| **Check the site** button in the article | Yes | Yes | Yes |

- The page refreshes by itself when the check changes something.
- The webhook only answers "received" and starts the check afterwards, so it always stays under
  GitHub's 10 seconds. Nothing from the message is trusted except which repo and branch it is about.

---

## 9. Cases covered by tests

Deleted alone · two posts deleted in one commit (the real one above) · renamed · renamed and edited
· `draft: true` set in the CMS · edited only · restored by undoing the commit · deleted, then a new
post created at the same address · folder moved · repo made private or app uninstalled · branch
switched · GitHub down or rate-limited · 3 of 4 posts gone at once · 1 of 1 gone (removed: it's one
article, not many) · deleted while our update is being sent · removed from inside the app · trash,
untrash and permanent delete in WordPress · post changed to private · Zernio "not found" once, then
fine · check running twice at the same time · 30-day delete, and "Keep as a draft" stopping it ·
client being deleted.

Plus rolled-back SQL tests (roles, delivered-work count, notifications once, the wp_pages trigger),
and one **live test with you**: publish a test article to Red Desert Insurance, delete it in
Sveltia, and watch it move.

---

## 10. Decisions for you (my recommendation first)

| # | Question | Recommendation |
|---|---|---|
| D1 | What happens to a removed article | **"Removed" for 30 days, then deleted.** Or delete it from the app at once (no way back), or only turn it into a draft |
| D2 | Unpublished on the site (not deleted) | **Same "Removed" place, worded "Unpublished on the site", without the 30-day delete**, because the post still exists there |
| D3 | Delivered-work count | **Removed in the same month: not counted. Removed in a later month: the old month keeps it**, because it was delivered and the client's report already says so. Or never count removed articles |
| D4 | Edited on the site | **Only a tag for now.** Loading the site's version into the app is a good next step, but a separate one |
| D5 | Many gone at once | **Ask first** (3 or more, and at least half) |
| D6 | GitHub push messages | **Yes.** It needs one tick from you in the GitHub App settings (phase 5). Everything else works without it |
| D7 | WordPress in seconds | **Later.** It needs a new plugin version, and releases are your step. Within the hour until then |
| D8 | Social posts deleted on Facebook, Instagram and so on | **Not in this build.** Zernio re-reads posts for their first week only; worth its own look |

---

## 11. Build phases

Each phase ends with typecheck, lint, tests and a clean build. Pushed when you say "Push it".

| # | Phase | What works at the end |
|---|---|---|
| 1 | **Rules and database.** Migration `0115`, the one result function, the delivered-work rule, `decide.ts` with its tests, SQL tests | Nothing visible yet |
| 2 | **Git sites.** The check, the 5-minute job, the safety rules, renames, restores, and the G3 fix in Update and Unpublish | TITLE TEST moves to Removed by itself at the first run |
| 3 | **Screens.** "Removed" filter, the box with the three buttons, "Edited on the site" tag, "checked 3 minutes ago", Check the site, the check on opening, notifications, the wrong "Zernio" label | The whole thing for Git sites |
| 4 | **WordPress.** Connector through the page list and the hourly check; Zernio daily | Every publishing route covered |
| 5 | **GitHub push messages.** The webhook listens. **Your step:** GitHub → leadmakerAgency → Settings → Developer settings → GitHub Apps → LeadMaker Publisher → Permissions & events → tick **Push** → Save. No permission changes, so clients shouldn't have to approve anything; I'll confirm with the first message | Removed within seconds instead of 5 minutes |
| 6 | **The rest of section 6.** Warnings on social posts that link to it, the redirect offer, the keyword reader's 404 hint, 30-day delete, docs (`architecture.md`, `CLAUDE.md`) | Done |

**Files:** new `src/features/content/site-sync/**`, `supabase/migrations/0115…`, `tests/site-sync.test.mjs`;
changed `git-sites/{publish,article,deploy}.ts`, `wp-connector/{article,publish}.ts`,
`content/{actions,server,queries,constants,list}.ts`, `content/components/{article-editor,views,post-editor,plan-board}.tsx`,
`lib/github/core.ts`, `api/webhooks/github/route.ts`, `api/cron/content-publish/route.ts`,
`keyword-placement/scan.ts`, `notifications-bell.tsx`, `team/activity.ts`.

---

## Sources

- GitHub: [handling failed webhook deliveries](https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries),
  [webhook best practices](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks),
  [push event](https://docs.github.com/en/webhooks/webhook-events-and-payloads),
  [changing a GitHub App's events](https://docs.github.com/en/apps/maintaining-github-apps/modifying-a-github-app-registration)
- WordPress: [wp_trash_post](https://developer.wordpress.org/reference/hooks/wp_trash_post)
- The real delete commit `0a26556` in `leadmakerAgency/reddesertinsurance`, read on 17 December 2026
- Not confirmed from a source: that adding an event needs no approval by installed accounts (checked
  in phase 5), and exactly what Zernio answers for a post in the WordPress trash (checked in phase 4)

---

## Built (17 December 2026)

- **Migrations:** `0115` kinds, `0116` the state and the result function, `0117` Connector sites and
  the "many at once" question, `0118` the same for Zernio, and keywords of removed articles.
- **A removed article is "cancelled", not a draft**, so no count of drafts or ideas picks it up.
- **The last post in a folder:** Git has no empty folders, so an empty folder isn't a warning sign.
  The commit history answers instead: a file that no commit on the branch ever had (another branch
  chosen, history rewritten) is "Not showing on the site", never deleted.
- **"Many at once"** also asks from ten articles, whatever the site's size.
- **Connector sites** are checked with one request per 100 posts instead of one per article.
- **Editing a removed article** makes it a draft, so nobody's work can expire.
- **Redirects:** the article links to On-page SEO → Redirects, which already lists deleted pages.
- **Checked on real sites (read only):** the deleted test article in `reddesertinsurance` (found
  with its author, time and commit), a repo without access (nothing changes), and the pilot
  WordPress site (unchanged, missing and edited).
- **Not tested for real:** GitHub's push message (needs the tick in phase 5) and a deleted article
  through Zernio (no client has one published).
