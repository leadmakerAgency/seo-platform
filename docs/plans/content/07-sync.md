# Content · 07 · Sync, notifications, work items

## Webhooks

`/api/webhooks/zernio`:

1. Checks the signature, stores the event (deduplicated on its id), answers 2xx, then processes it.
2. `processWebhookEvent` sends `post.*` events to `processPostEvent()`.
3. `processPostEvent()` finds our post (`metadata.content_post_id`, or `zernio_post_id`) and reads it back from Zernio with `getPost`.
4. It stores the result with `zernio_store_post_result`. Events that aren't ours are marked "ignored".
5. Failed processing is retried by the hourly cron (up to 5 attempts).

**Subscribed events:** the hourly job compares Zernio's list with `WEBHOOK_EVENTS` and adds what is missing (`healWebhook`). Before this, events added to the code never arrived until an admin clicked **Update**. The Integration card finds the webhook at an older address too, and says when events are missing. **Update** also moves it to the current address.

## Posts that aren't finished (`checkInFlight`)

Instagram, TikTok and YouTube finish after Zernio has answered, so `publishing` is never the last word. On 2026-12-24 an Instagram post went live 7 seconds after its answer was saved and stayed on "Publishing": the webhook had no post events, and the reconcile only looked at posts with a scheduled time, which "publish now" posts don't have.

| When | What |
|---|---|
| Every 5 minutes (`content-publish`), hourly, or with the post or list open (every 15 seconds) | Every `publishing` post, and every `scheduled` one whose time came, is read back |
| Same job, `recoverLostSends` | A send that was cut off is looked up by our post ID and adopted, or unlocked with a message |
| After an hour (`content_flag_stuck_posts`) | `content_stuck` notification, once, to the writer and the client's owner |
| After 3 days | The accounts that never answered are closed as failed: "never confirmed, look at the account" |

- **No clear answer to a send** (timeout, 409, 5xx): the post is looked up at Zernio before it's called failed.
- **Try again** reads the post back first, so it can't repeat one that went out in the meantime.
- **Zernio says `scheduled`** while it waits to try a platform again: stored as `publishing`, so the editor doesn't open.

## Reconcile (`reconcileContent`)

**When it runs:**
- in the hourly `zernio-sync` cron;
- on the Content page, after the page is sent, when something is overdue (`needsReconcile`).

| What | When | Call |
|---|---|---|
| Unfinished posts | See above | `getPost` |
| Published posts of the last 7 days | Once a day (notices posts removed on the platform) | `getPost` |
| Scheduled articles | Their time passed 5 minutes ago | `getArticle` (publish → published; still waiting after 2 hours → the WP-Cron warning) |

- **Budget:** 200 Zernio calls per cron run, 30 per page visit.
- **Gone posts:** a 404 from Zernio marks a scheduled post cancelled. On a post that was publishing, what went out stays and the rest is failed.

## Notifications (bell)

- `content_failed`: a post failed or partly failed, or an article failed. Goes to the writer and the client's owner, but not to whoever caused it. The bell links to the post, or to the article editor.
- `content_stuck`: a post is still publishing after an hour.
- `content_published`: a scheduled post or article went live. Goes to the writer.

## Activity (client history)

| Entry | When |
|---|---|
| `content.post_scheduled`, `_published`, `_partial`, `_failed`, `_cancelled`, `_deleted` | A post changes state |
| `content.article_scheduled`, `_published`, `_failed`, `_deleted` | An article changes state |

Wording lives in `features/team/activity.ts`.

## Work items (Overview)

Triggers count **published articles** (`articles`) and **published Google Business Profile posts** (`gbp_posts`, one per Google account of a post) toward the month's targets, once each. If they're taken down or unpublished, the count is removed.

New **content** tasks default to counting nothing, so an article isn't counted twice; pick "Articles" by hand for work published outside the Content page.
