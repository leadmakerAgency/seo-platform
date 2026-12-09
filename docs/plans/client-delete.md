# Deleting a client: plan

Status: **built** (2026-12-09), not pushed. Decided: **delete after 7 days, with Restore** (plus
"Delete now"). Migrations `0098`–`0099` applied; rolled-back SQL tests pass (below). Stefan
Novachki not deleted yet: that waits for an OK.

## Today

- There's no way to delete a client from the app. The closest thing is **Stage → Churned** (or
  Paused) in Edit details, which stops the automatic work:
  - weekly ranking checks (`dfs_queue_due_runs`);
  - AI visibility runs (`dfs_queue_aiv_runs`);
  - monthly scans (`dfs_queue_monthly_scans`);
  - monthly report drafts (`report_queue_monthly`).
- The permission exists: `clients.delete` ("Delete clients"), admins only (`src/lib/roles.ts`).
- `offboardClient` in `features/connections/actions.ts` exists but nothing calls it. It
  disconnects the client's Zernio accounts and deletes the Zernio profile.
- The database already removes almost everything with the client (below). One thing blocks it:
  `zernio_profiles` is `ON DELETE RESTRICT`, so the Zernio profile must go first.

## What a delete has to cover

### 1. Data in our database (removed with the client)

73 tables point at `clients` with `ON DELETE CASCADE`. Deleting the client row removes, in one
transaction:

| Area | Tables |
|---|---|
| Client record | `client_business_profiles`, `client_competitors`, `client_month_plans`, `client_onboarding`, `onboarding_*` (5), `onboarding_links`, `client_portal_links`, `client_logins`, `client_requests`, `client_request_files` |
| Rankings | `keywords`, `keyword_markets`, `rank_markets`, `rank_settings`, `rank_runs`, `rank_checks`, `keyword_ranks` (through checks and keywords), `serp_tasks`, `rank_scans`, `rank_scan_keywords`, `keyword_research_runs`, `keyword_candidates` |
| AI visibility | `aiv_*` (12 tables), `ai_checks`, `ai_answers` (through checks), `ai_search_runs`, `ai_search_tasks`, `ai_client_dossiers`, `ai_link_prospects` |
| Backlinks | `backlink_*` (10 tables) |
| Content | `content_posts`, `content_post_targets`, `content_articles`, `content_media`, `content_events`, `content_settings` |
| Websites | `wp_connections` (+ `wp_connection_secrets`), `wp_pages`, `wp_changes`, `wp_connect_codes`, `git_connections` (+ `git_connection_secrets`), `git_connect_attempts` |
| Google / social | `social_accounts`, `social_connect_attempts` |
| Reviews | `reviews`, `review_requests`, `review_settings`, `review_opt_outs` |
| Work and history | `work_items`, `alerts`, `notifications`, `activity_log` (client lines), `task_clients`, `client_reports` |

**Kept on purpose** (the client column becomes empty):
- `dfs_calls` and `ai_calls`, so the money already spent stays in the cost history;
- `zernio_webhook_events`;
- `backlink_catalog.suggested_client_id`.

Shared caches (`keyword_metrics`, `dfs_locations`, the global domain types) aren't per client and
stay.

**Tasks:** `task_clients` rows go, but the task itself stays. One task today belongs to a single
client. Plan: tasks linked **only** to this client are deleted. Tasks shared with other clients
just lose this one.

### 2. Secrets in Vault (not removed by the cascade)

| Where | Today |
|---|---|
| `client_logins.secret_id` | Removed by the `client_logins_after_delete` trigger. This also fires on a cascade, so it's fine |
| `git_connection_secrets` (GitHub token, deploy hook) | Only removed by `remove_git_connection`. A cascade would leave the secrets in Vault |
| `wp_connection_secrets` (Connector key) | Only removed by `wp_remove`. A cascade would leave the secret in Vault |

**Plan:** the delete function removes these Vault secrets itself, before deleting the client.

### 3. Files in storage (not removed by the cascade)

Storage files aren't rows that cascade. They must be deleted through the Storage API, using the
paths stored in our tables, before those rows are gone.

| Bucket | Paths | Plan |
|---|---|---|
| `content-media` (private) | `<client_id>/…` (`content_media.storage_path`, `thumb_path`) | Delete |
| `client-reports` (private) | `<client_id>/<month>-<n>.pdf` | Delete |
| `client-uploads` (private) | `<request_id>/…` (`client_request_files.storage_path`) | Delete, using the paths from the table |
| `content-inline` (**public**) | `<client_id>/…`, images inside articles | **Delete only images no Zernio WordPress article uses.** Git sites and the LeadMaker Connector copy these images onto the client's site. Articles sent through Zernio keep our public URL (`cleanArticleHtml` doesn't rewrite it; `docs/plans/content/04-wordpress.md`), so their images still load from us. Those files are kept, and their paths written to the `deleted_clients` record |

### 4. Outside services

| Service | What happens | Plan |
|---|---|---|
| **Zernio** (social, Google, WordPress.com accounts) | The profile costs money while it exists, and the database refuses the delete until it's gone | At the purge, run `offboardClient`: disconnect every account, then delete the profile. If Zernio fails, **stop**: nothing is deleted, admins are told, and it's tried again the next day. A removed account keeps its scheduled posts for a 1-hour grace period (`docs/plans/connections-zernio.md`), so posts are cancelled ourselves when Delete is clicked (below) |
| **Zernio WordPress articles** | A scheduled article already sits in WordPress as scheduled, and WordPress publishes it on time, whatever happens to us | Unpublished (back to draft) through Zernio when Delete is clicked |
| **LeadMaker Connector** (WordPress plugin on the client's site) | The plugin keeps its secret until told | At the purge, `tellSiteToDisconnect` (`connection.disconnect`, as Disconnect does today): the plugin forgets its secret and shows "LeadMaker disconnected this site". Best effort: an unreachable site just shows "not connected" later |
| **GitHub App** (Git-based sites) | The installation is on the client's GitHub account | We drop our token; the client can uninstall the app. The summary says so |
| **DataForSEO** | Tasks still in flight would return to a deleted client | Already safe: the webhook answers "unknown" for tasks it can't find. Deletes are also blocked while runs are open (below) |
| **SendGrid** | Nothing to clean up | — |

## Safety rules

1. **Admins only** (`clients.delete`), checked in the action and again in the database.
2. **Type the client's name** to confirm.
3. **Blocked while work is running**, with a list of what to wait for:
   - ranking runs, scans, keyword research, AI visibility runs, AI search runs;
   - backlink runs or strength checks;
   - articles publishing or scheduled;
   - pending website changes (`wp_changes`);
   - reports generating or sending.

   Scheduled social and Business Profile posts and scheduled articles are listed as "will be
   cancelled". They're cancelled when Delete is clicked (Zernio posts deleted, Zernio WordPress
   articles unpublished, Connector and Git articles back to draft), so nothing publishes during
   the 7 days. Restore doesn't bring them back; the dialog says so.
4. **A summary before the click**:
   - "This deletes 20 keywords, 3 ranking checks, 1 report, 4 articles…";
   - "Disconnects 2 accounts in Zernio";
   - "The WordPress plugin on example.com will show not connected".
5. **A record that stays:**
   - a new `deleted_clients` table: id, name, slug, website, who deleted it, when, and the counts
     from the summary;
   - one `client.deleted` line in the team history (`activity_log` with no client, the name in
     `meta`);
   - a notification to the other admins.
6. **No undo** after the final step (see the decision below).

## Decision: delete after 7 days, with Restore

Chosen 2026-12-09. Confirm marks the client "being deleted": it's hidden everywhere, all automatic
work stops, and an admin can **Restore** it for 7 days. A daily job then does the real delete
(Zernio, files, data). Zernio keeps billing for up to 7 days, so the dialog also offers **Delete
now** (for test clients like Stefan Novachki, or to stop the billing at once).

Needs: a `clients.deleting_at` column, the hiding rule in `private.can_see_client`, a Restore
button and a daily job.

## The flow

1. **Overview → ⋯ menu → Delete client** (admins only).
2. **The dialog** loads `client_delete_preview(client)`: the counts, the outside services, anything
   running that blocks the delete, and what will be cancelled.
3. **Confirm**: type the name and choose "Delete in 7 days" or "Delete now".
4. `request_client_delete(client, name, now?)`:
   - checks the admin, the name and that nothing is running;
   - sets `clients.deleting_at` and the stage to Churned (the old stage is kept in the record for
     Restore), and writes the record and the history line;
   - the action then cancels the scheduled posts and articles (Zernio calls; failures are listed
     for the team, they don't undo the request);
   - for "now", the action runs the purge straight away.
5. **The purge** (`purgeDueClients`, service role; hourly from `zernio-sync`, or straight after "Delete now"):
   1. Zernio: `offboardClient`. A failure stops here; it's retried the next day and admins are
      told. Then `tellSiteToDisconnect` for each Connector site (best effort).
   2. Files: delete the storage paths listed above. Failures are logged and retried; they don't
      block the rest.
   3. `delete_client(client)` in one transaction: Vault secrets for Git and WordPress, the tasks
      that belong only to this client, then the client row (the cascade does the rest).
   4. Fill in the `deleted_clients` record (finished at) and notify the admins.
6. **Restore** (within 7 days, admins): clears `deleting_at` and puts the old stage back. Cancelled
   posts and articles stay cancelled.

**Where a "being deleted" client is hidden:**
- `private.can_see_client` returns false for it, except admins, who see it with a "Being deleted"
  banner and Restore;
- the queue functions skip it (stage Churned already does that);
- the Dashboard list.

## Build phases (each with a doc in `docs/plans/client-delete/`, pushed only on "Push it")

| # | Phase | Ends with |
|---|---|---|
| 0 | **Checks** (done): Zernio WordPress articles keep our `content-inline` URLs (keep those files); the Connector can be told to disconnect (`tellSiteToDisconnect`); Zernio keeps scheduled posts for a 1-hour grace after an account is removed (cancel them ourselves) | Answers written above |
| 1 | **Data:** migration with `deleted_clients`, `clients.deleting_at`, `client_delete_preview`, `request_client_delete`, `restore_client` and `delete_client`; the Vault clean-up; the hiding rule; rolled-back tests | Tests pass on a copy of a client inside a rolled-back transaction |
| 2 | **Purge:** cancelling scheduled posts and articles, `purgeDueClients` (Zernio and the Connector, then files, then data), the hourly job, activity wording, notifications | A test client fully removed, nothing left in storage or Vault |
| 3 | **Screens:** the menu item, the dialog with the summary and the typed name, the "Being deleted" banner and Restore, Dashboard filtering | Checked in the browser |
| 4 | **Use it:** delete Stefan Novachki (after your OK); docs (`architecture.md`, `CLAUDE.md`) | Done |

## Checks

**Rolled-back SQL:**
- a manager or VA can't delete;
- a wrong name is refused;
- a running ranking run blocks the delete;
- after `delete_client`:
  - no row anywhere has the client's id;
  - the Vault secrets are gone;
  - the cost logs are kept with an empty client;
  - a task shared with another client is kept, and a task for this client only is gone.

**Leftovers after a real delete:**
- Storage: no objects under the client's folders.
- Vault: no secrets for its connections.
- Zernio: the profile is gone.

**Browser:**
- the dialog;
- the blocked state;
- the banner and Restore;
- the client gone from the Dashboard and search.

## Built (2026-12-09)

- **Database** (`0098_client_delete_kinds.sql`, `0099_client_delete.sql`, applied):
  `clients.delete_after`; `deleted_clients` (admins read); the `clients` select and update
  policies; `client_health_counts` skips clients being deleted; `private.client_busy`,
  `client_delete_preview`, `request_client_delete`, `restore_client` (authenticated, admin
  checked inside); `client_purge_claim`, `client_storage_paths`, `client_purge_failed`,
  `delete_client` (service role only).
- **App:**
  - `features/clients/delete-actions.ts`: `loadDeletePreview`, `requestClientDelete` (then
    cancels scheduled posts and articles; "Delete now" purges after the response),
    `restoreClient`.
  - `features/clients/purge.ts`: `purgeDueClients` / the purge steps.
    `features/connections/offboard.ts`: `offboardZernio` (shared with `offboardClient`).
  - `/api/cron/zernio-sync`: purges up to 2 due clients each hour, before its Zernio check.
  - Screens: `ClientMenu` + dialog (`components/delete-client-dialog.tsx`), the banner with
    Restore (`components/being-deleted-banner.tsx`, in the client layout), the Dashboard's
    "Being deleted" list; the client list, alerts, search and task picker skip these clients.
  - Wording: `client.delete_requested`, `client.restored`, `client.deleted` in the team history;
    `client_deleting` and `client_delete_failed` in the bell.
- **SQL tests** (rolled back, on a throwaway client with a keyword, two tasks, a Connector site
  and its Vault secret, a queued review request and a cost log): a manager can't preview,
  request or restore; a wrong name and a queued ranking check are refused; the request sets 7
  days, stage Churned and cancels the review request; asking twice is refused; a manager can't
  see the client, the admin can but can't edit it; Restore puts the stage back; after "Delete
  now" Restore is refused; a Zernio profile blocks `delete_client`; then the client, keyword,
  Connector site and Vault secret are gone, the task for this client only is gone, the shared
  task stays with its other client, the cost log stays with an empty client, the record says
  `deleted` and the history line is there.
- **Not checked yet:** the screens in the browser, and a real purge (Zernio, files) against a
  real client: the first will be Stefan Novachki, with your OK.
