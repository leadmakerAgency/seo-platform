# WP Connector · 07 · Publishing Content articles through the plugin

**Goal:** an article in Content can be published, scheduled, updated, unpublished and deleted on a connected WordPress site, with SEO fields, categories, tags, the featured image and inline images. No more "paste into Yoast".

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
- [ ] **PHPUnit:**
  - publish creates the post with terms, the featured image and SEO fields;
  - repeating the same `lmc_article_id` updates instead of duplicating;
  - media from a non-allowlisted host is refused;
  - `wp_kses_post` strips scripts;
  - the trash is used for delete.
- [ ] **Live:**
  - publish, schedule (the cron sends it within 5 minutes), update (no duplicate), unpublish, delete (in the WP trash);
  - Yoast/Rank Math fields are correct on the live page;
  - images are in the media library with alt text.
