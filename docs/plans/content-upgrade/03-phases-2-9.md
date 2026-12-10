# Content upgrade · 03 · Phases 2 to 9 (built 9 December 2026)

Status: built, not pushed. Migrations `0103`–`0107` are applied to the database (additive).
Lint, typecheck and the production build pass. **Not clicked through while signed in** (no
login was available on the build machine), and **nothing was sent to Zernio or to a client**.

## What the team gets

| Where | New |
|---|---|
| **Content → Plan** (was Calendar) | Three views: **Plan** (the month as a list against the client's targets, with "still to plan"), **Month** and **Week**. Drag a draft, a scheduled post or an idea to another day. Filters: kind, status, label. A click opens a side panel (label, owner, move, open, send for approval) instead of leaving the page. Ideas: a working title, kind, day and keyword; "Start writing" turns one into a real draft |
| **Posts** | Tick boxes: move drafts by days, set label or owner, send for approval, delete. A reach number once results exist. **Import** from a CSV file as drafts |
| **Post composer** | Google posts can be an **Offer** or an **Event** (title, dates, coupon, link, terms). **First comment** on Instagram, Facebook, LinkedIn, YouTube and Threads. **Saved text** (insert, or save the current text as a template). **Draft with AI** (write from a brief, or adapt the text for each account). Suggested times once results exist. **Send for approval** when approval is on |
| **Under every saved post and article** | Details (label, owner), Client approval, Notes, Results (sent posts), Repeat (weekly or monthly draft copies) and Earlier versions (restore) |
| **Article editor** | **Write with AI**: outline from the title, first draft from the outline, SEO title / description / excerpt, and draft posts made from the article |
| **Media** | Search, tags, "Not used" and "No alt text" filters |
| **Settings** | Client approval (off / when we ask / always, per posts and articles; hold or publish when unanswered), voice for AI drafts, tracking tags on links, labels, saved text |
| **Main menu → Content** | Every client's month on one page, and "Yours to finish" |
| **Client's private link** (`/c/<token>`) | "Content to approve": each item with Approve / Ask for changes, and Approve all. No login |
| **Bell** | Client approved, client asked for changes, a post was held, someone left a note |

## How approval works

1. Settings → Client approval: **Off** (default), **When we ask** or **Always**.
2. The writer clicks **Send for approval** (one item, or many ticked posts). The client gets one
   LeadMaker email with their private link. No contact email or no email set up: the link is
   shown to copy.
3. A post waiting for approval is **not at Zernio**. `content_claim_send` in the database refuses
   to send a draft that is waiting, has changes asked, or (with Always) was never approved, so no
   code path can skip it.
4. The client approves → the `content-publish` job (every 5 minutes) publishes the post when its
   time comes. Approved **articles** wait for a person to schedule or publish them.
5. Editing an approved draft asks the client again. One reminder email after two days.
6. Time passes without an answer: the post is held and the team is told ("hold"), or it is
   published and marked "No answer in time" ("publish", per client).
7. Admins and account managers can approve in the client's place; it is written to history.

## Cost

- **Zernio:** nothing beyond the per-account price. Content calls only the paths in
  `src/lib/zernio/content-guard.ts`; results and best times are never asked for X or Google
  Business. If the account had no analytics access, the sync stops at the first answer and the
  Results cards simply stay hidden.
- **AI drafts:** Claude through the existing helper and shared monthly AI budget, both unchanged.
  Content has its own cap of 40 drafts a day per client (`content_ai_problem`). No AI on any
  other page was touched.
- **Email:** the existing report sender (`sendEmail`, sender "reports").

## Where the code is

| Part | Files |
|---|---|
| Database | `0103` kinds · `0104` tables and columns · `0105` labels, plan, bulk, repeat, summary · `0106` notes, approval, portal, send gate · `0107` settings, saved text, media tags, results, versions, all-clients view |
| Reads | `upgrade-queries.ts`, `portal.ts` |
| Server Actions | `upgrade-actions.ts`, `ai-actions.ts`, `portal-actions.ts` |
| Server only | `send-post.ts` (sending one post, used by actions and the job), `jobs.ts` (approved posts, reminder, results, best times, image cleanup), `approval-email.ts`, `ai.ts`, `utm.ts` |
| Screens | `plan-board.tsx`, `post-rows.tsx`, `item-panels.tsx`, `composer-tools.tsx`, `article-ai.tsx`, `settings-upgrade.tsx`, `portal-content.tsx`, `src/app/(app)/content/page.tsx` |
| Shared files with a small addition | the portal page (one new section), `notifications-bell.tsx` (four messages), `navigation.ts` (one entry), `roles.ts` (one permission), `env.server.ts` (one getter), the `content-publish` job (step 6) |

## Checks run

| Check | Result |
|---|---|
| Lint, typecheck, production build | Pass |
| Database functions in a rolled-back test, signed in as an admin: label, post, owner, move, versions, repeat ×3 with its accounts, idea and link, note, approval refused while off, send gate before approval, request, approve without the client, edit asks again, summary, all-clients view, bulk move | All as expected |
| Portal functions in a rolled-back test, as an anonymous visitor: sees one waiting post (consent flag stripped), "ask for changes" needs a note, a second answer is refused, a wrong token is refused, the client's note and the bell entry are written, the post stays blocked | All as expected |
| Every new read against the real database | Runs without error |
| Anonymous access | No table access; the team functions are refused; only the two portal functions answer |
| Zernio allow-list | 15 cases pass; the analytics reads were added to the list |
| Supabase advisors | Nothing new of concern: the new team functions appear in the same "definer function" list as the existing 150, the portal pair is public on purpose |
| Portal page in a browser with an unknown link | Shows "This link isn't active", no server errors |

## Not done, or different from the plan

| What | Why |
|---|---|
| **Phase 10: moving Content's Zernio calls to API v2** | Changing calls that work today, without the Zernio key to try them, risks breaking publishing. Needs the key on a machine first. Deadline unchanged: before 7 March 2027 |
| **Unverified against Zernio:** the exact fields for Google offers and events, first comment, post results and best times | Written from Zernio's docs. Offers, events and first comment pass through Zernio's own check before sending, so a wrong field is refused with its words, not published wrong. Results and best times are parsed loosely and stay empty if the shape differs. Confirm with the Phase 0 reads and the two Google test posts |
| Article webhooks and `analytics.synced` are not subscribed | Same reason. Articles keep the hourly check; results are read a few posts at a time, once an hour |
| Calendar filters live in the page, not the address | Simpler and instant; they reset on reload |
| No picture on calendar chips | Would need a signed link per chip; the side panel and the editor show the files |
| AI alt text for images, AI idea suggestions | Alt text needs image input, which the shared Claude helper doesn't have (and it must not be changed); idea suggestions left for later |
| Approved articles are not published by the job | The three article paths (Zernio, Connector, Git) each check a signed-in person; a person schedules or publishes after approval |
| @mentions in notes | A note tells the item's writer, owner and the client's account owner instead |
| CSV import has no image column | Files come from the media library |
| Unused article images are only **listed** in the job's log | Removing is switched on with `CONTENT_INLINE_CLEANUP=on` after a look at the list |
| The monthly report is unchanged | Decision D13 |
| The two large editors are only partly split | Post sending moved to `send-post.ts`; new screens are separate files. The editors themselves were extended, not rewritten |
| `database.types.ts` | Regenerated by the tool. The generator now writes `NonNullable<Json>` for required JSON columns, which broke 38 lines on other pages, so those were turned back into `Json` (the old style) to leave other pages untouched |

## Before real use (a short checklist)

1. Push, then sign in and click through: Plan (drag a draft), a new post (autosave, saved text),
   Settings (add a label), the all-clients page.
2. Turn approval on for one test client, send one post for approval, open the link in a private
   window, approve it, and watch it publish at its time.
3. With the Zernio key available: the Phase 0 reads, one Google offer and one event on
   LeadMaker's own profile, then check a Results card a day after a post went out.
4. Look at the job log line "article images nothing uses" before switching the cleanup on.
