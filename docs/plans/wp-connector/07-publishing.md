# WP Connector · 07 · Publishing Content articles through the plugin

**Goal:** an article in Content can be published, scheduled, updated, unpublished and deleted on a connected WordPress site, with SEO fields, categories, tags, the featured image and inline images. No more "paste into Yoast".

> **As built (phase 7)**
> - **Plugin (`includes/class-post-ops.php`):**
>   - `terms.list` (scope `content.read`: reading categories changes nothing); `media.sideload`, `post.publish`, `post.update`, `post.unpublish`, `post.delete` (scope `posts.write`).
>   - Posts only (type `post`), and update, unpublish and delete refuse any post without LeadMaker's `_lmc_article_id`: the client's own posts are never touched.
>   - `post.publish` is idempotent: a post that already carries the article's ID is updated (and brought back from the trash) instead of a second one being made. The content goes through `wp_kses_post`; a future date becomes now (WordPress never holds a scheduled post); categories must exist; tags are created by name; the SEO fields go through the SEO plugin's adapter (phase 5), and fields the plugin doesn't have are skipped and reported.
>   - `post.update` with `expect_modified_gmt` answers `conflict` (409) when the post was edited in WordPress since; `force` overwrites.
>   - `post.delete` moves the post to the trash; a post already gone is not an error.
>   - `media.sideload`: https only, from the hosts Shockwave names when the site connects (`media_hosts`, our Supabase storage host), through `download_url()` (WordPress's safe requests), images only (JPG, PNG, GIF, WebP, AVIF), up to 10 MB, alt text and title set. Deduplicated by a `source_key` Shockwave sends (`_lmc_source`), so re-sending an article never imports its images twice.
>   - Not built: `terms.ensure` (tags are created by `post.publish`; creating categories stays a WordPress decision) and `users.list` (posts are by the WordPress user who approved the connection).
>   - Uninstall removes `_lmc_article_id` and `_lmc_source` too; the posts and images stay, they belong to the site.
> - **Database:** `0077_wp_publishing` (applied): the columns as planned, `save_content_article` / `save_content_settings` with the connector destination and categories (the destination is fixed once a post exists), `wp_store_article_result` (service role) and the activity entries naming the connector site.
> - **Shockwave:**
>   - `wp-connector/publish.ts` (`runWpSend`): images first (the featured image through a 15-minute signed URL of the private bucket, inline images from the public bucket, rewritten to the site's media URLs), then `post.publish` or `post.update`; conflicts come back as Overwrite / Publish again in the editor. `wp-connector/article.ts`: the actions and `sendDueWpArticles` for the content-publish cron (every 5 minutes).
>   - Editor: the connector site is a "Publish to" choice (default when the client has one and no Zernio blog is set), a categories list from `terms.list` (kept an hour), no "Author no." (WordPress uses the approving user), no SEO paste step, and the SEO note names the site's SEO plugin. Content settings: "Where articles go", the connector sites with their state, and default categories. The article list labels connector articles "Sent" and links the live post.
>   - Found and fixed along the way (every destination): pressing Publish while an autosave was running made a second copy of a new article. The save now always reads the saved ID.
> - **Checks:**
>   - Smoke (`tests/smoke.php`, 177 checks on all 11 PHP/WordPress pairs), PHPCS and Plugin Check clean, update test unchanged.
>   - End to end against a local WordPress with Yoast 29 (Playground): publish (the live page had the Yoast title and description, the featured image with its alt text, the inline image moved into the media library, the script removed, tags and the default category), update, edited in WordPress → conflict → overwrite, unpublish, a due scheduled article sent by the cron function, delete (to the trash), publish again (the same post back from the trash). Then from the editor in the browser: categories loaded, published with the "Pool care" category and the Yoast fields; publishing during a slowed autosave made one article.
>   - Not done: the cron route itself on the live app (it calls the same function), and a real hosted site.

## Plugin ops (scope `posts.write`; posts of type `post` only in v1)

| Op | Arguments | Does |
|---|---|---|
| `terms.list` | `{taxonomy: 'category'|'post_tag'}` | `[{id, name, slug, parent, count}]` |
| `terms.ensure` | `{taxonomy, names[]}` | Creates missing tags (categories only if the client allows it: a setting, off by default); returns IDs |
| `media.sideload` | `{url, filename, alt, title}` | Downloads **only from allowlisted hosts** (our Supabase storage host, sent at connect time and stored in `lmc_connection.media_hosts`); checks the mime type (jpg/png/webp/gif/avif) and size (≤ 10 MB); `media_handle_sideload`; sets alt text. Returns `{attachment_id, url}`. Deduped by a `_lmc_source` meta hash |
| `post.publish` | `{lmc_article_id, title, slug, content_html, excerpt, status: 'publish'|'draft', date_gmt?, categories[], tags[], featured_attachment_id?, author_id?, seo: {…}}` | `wp_insert_post` (or update when a post with `_lmc_article_id` exists, which makes it idempotent), set terms, featured image, then `adapter->set(seo)`, purge cache. Returns `{id, url, status}` |
| `post.update` | Same + `{id, expect_modified_gmt?}` | Updates; `conflict` if the post was edited in WordPress after our last send (unless `force`) |
| `post.unpublish` | `{id}` | Status → `draft` |
| `post.delete` | `{id}` | `wp_trash_post` (to the trash, recoverable). Never a permanent delete |

**Content:**
- `content_html` comes from our sanitizer and is checked again with `wp_kses_post`.
- **Inline images:** Shockwave first calls `media.sideload` for each of our inline images and rewrites the `src` to the WordPress media URL, so the site owns its images.

**Dates:**
- Publish now = `status publish`.
- **Scheduled articles are sent by our 5-minute cron when due** (the same as Git sites). This avoids WordPress "missed schedule" problems on low-traffic sites.

## Shockwave

- **Database (`0072_wp_publishing.sql`):**
  - `content_articles` + `wp_connection_id`, `wp_post_id`, `wp_categories int[]`, `wp_modified_gmt`;
  - `content_settings` + `wp_connector_connection_id`, `wp_default_categories int[]`;
  - `site_kind` gains `wp_connector`;
  - `save_content_article` / `save_content_settings` accept them;
  - a service-role `wp_store_article_result` (like `git_store_article_result`);
  - the work item URL becomes `coalesce(wp_url, live_url)` (live_url is reused).
- **The pipeline (`src/features/wp-connector/publish.ts`):**
  1. claim with `content_claim_send`;
  2. clean the HTML;
  3. sideload the featured and inline images;
  4. ensure tags;
  5. `post.publish` / `post.update`;
  6. store the result;
  7. **live check:** fetch the URL, expect 200 and the title (reusing `pageIsLive` from Git sites).
- **The editor (`article-editor.tsx`):**
  - the destination select gains connector sites;
  - when the destination is a connector:
    - a **Categories** multi-select (from `terms.list`, cached 1 hour);
    - "Author" shows the WP users list (`users.list`, editors and up: names only, no emails);
  - the SEO paste step is hidden;
  - the SEO title, meta and focus keyword go straight to the site;
  - the wording uses the site's name.
- **Moving off Zernio:** if a client has both Zernio WordPress and the connector, **the connector is the default** and the Zernio option stays (labelled "WordPress via Zernio").

## Checks
- [x] **PHPUnit** (smoke test, see As built)**:**
  - publish creates the post with terms, the featured image and SEO fields;
  - repeating the same `lmc_article_id` updates instead of duplicating;
  - media from a non-allowlisted host is refused;
  - `wp_kses_post` strips scripts;
  - the trash is used for delete.
- [ ] **Live:**
  - publish, schedule (the cron sends it within 5 minutes), update (no duplicate), unpublish, delete (in the WP trash);
  - Yoast/Rank Math fields are correct on the live page;
  - images are in the media library with alt text.
