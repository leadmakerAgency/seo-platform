# WP Connector · 04 · Site health and page inventory

**Goal:** Shockwave knows the site (versions, SEO plugin, health flags) and keeps an up-to-date list of every page and post with its SEO fields.

## Plugin ops (scope `content.read`)

### `ping`
Returns `{plugin_version, time}`. Used for the post-connect check and as a cheap health probe.

### `site.info`

```json
{
  "home_url": "…", "site_url": "…", "name": "…", "language": "en_US", "timezone": "America/Phoenix",
  "wp_version": "7.0.1", "php_version": "8.3.12", "plugin_version": "1.0.0", "multisite": false,
  "https": true, "permalinks_pretty": true, "blog_public": true,
  "theme": {"name": "…", "version": "…", "parent": "…|null"},
  "seo_plugin": {"slug": "yoast", "name": "Yoast SEO", "version": "…"},
  "page_builder": "elementor|divi|wpbakery|bricks|beaver|null",
  "cache_plugins": ["litespeed-cache"],
  "security_plugins": ["wordfence"],
  "plugins": [{"slug": "…", "name": "…", "version": "…", "active": true}],
  "post_types": ["post", "page", "product"],
  "counts": {"post": 120, "page": 34},
  "sitemaps": {"core": true, "seo_plugin": "https://…/sitemap_index.xml"},
  "front_page": {"id": 12, "type": "page"}
}
```

- `blog_public: false` means **"Discourage search engines" is ON**, which is a critical issue.
- The plugin list includes names and versions only: no license keys, no settings.

### `content.list`
- **Arguments:** `{types: ["page","post"], status: ["publish","draft","future","private"], modified_after?: ISO, page: 1, per_page: 100}`.
- **Returns per item:**
  - `id, type, status, title, slug, url (get_permalink), parent, menu_order`;
  - `modified_gmt, published_gmt, author_name`;
  - `word_count` (from `post_content` with tags stripped; builders: from rendered content when cheap, otherwise null);
  - `builder` (`elementor` when `_elementor_edit_mode = builder`, …);
  - `featured_image_url`, `template`;
  - `seo: {title, description, focus_keyword, canonical, noindex, nofollow}` (through the adapter, phase 5; phase 4 returns what it can read);
  - `is_front_page`, `is_posts_page`.
- Plus `{total, pages}`.

### `content.get`
`{id}` → the same fields + `content_html` (raw `post_content` for standard posts; omitted for builder pages) + `excerpt` + `categories` + `tags`.

## Shockwave

### Database (`0070_wp_inventory.sql`)
- **`wp_pages`:** primary key `(connection_id, wp_id)`, plus:
  - `client_id, type, status, title, slug, url, parent_id`;
  - `modified_at, published_at, word_count, builder, featured_image_url`;
  - `seo_title, seo_description, focus_keyword, canonical, noindex`;
  - `is_front_page`, `issues text[]`, `synced_at`.

  RLS: select for team. Writes go only through the service-role `store_wp_pages(connection, rows jsonb, full boolean)`; `full` marks rows not seen as deleted.
- **`wp_connections.detected`** gets the `site.info` snapshot; `last_checked_at`.

### Sync (`src/features/wp-connector/sync.ts`)
- **Full sync:** after connecting, then **weekly**, paging 100 at a time.
- **Incremental sync:** on page view (in `after()`) and every 6 hours, with `modified_after = last sync - 5 min`.
- **Budget:** a page every ~200 ms, at most 50 pages a run, then resume on the next cron run (resume state kept in `detected.sync`).

### Issues (pure, `src/features/wp-connector/issues.ts`, checked in a script)

| Code | Rule |
|---|---|
| `missing_title` / `missing_description` | Empty SEO title (and the post title used as fallback) / no meta description |
| `title_long` / `title_short` | > 60 or < 25 characters (rendered, without separator templates) |
| `description_long` / `description_short` | > 160 / < 70 characters |
| `duplicate_title` / `duplicate_description` | Same as another published page (normalised) |
| `noindex_important` | Noindex on the front page or a page in the main navigation |
| `thin_content` | < 300 words on a published standard page or post |
| `no_focus_keyword` | No focus keyword (only when the SEO plugin supports one) |
| `site_discouraged` | Site-wide `blog_public = false` (critical, shown as a banner) |

### Health check (daily in the content-publish cron, and on "Check")
`ping` + `site.info`. The status becomes `needs_attention` with a reason when:
- the transport fails;
- the plugin is older than the minimum supported;
- scopes are off;
- "discourage search engines" is on.

### UI (this phase)
- **The Connections card:**
  - status, site, plugin/WP/PHP versions;
  - the SEO plugin found (logo + name), the page builder;
  - scopes on/off (read-only here; the client controls them);
  - last sync;
  - **Check**, **Sync now**, **Disconnect**;
  - "Update the plugin" when it's out of date.
- The full page list comes in phase 6. The client Overview gets a small "On-page SEO: 34 pages · 12 issues" line.

## Checks
- [ ] **PHPUnit:** `site.info` on a fresh install (no SEO plugin) and with each SEO plugin; builder detection with an Elementor post; `content.list` paging and `modified_after`.
- [ ] **Pure:** every issue rule with edge cases (exact limits, duplicates ignoring case and spacing, front-page noindex).
- [ ] **Live:** a site with 300+ posts syncs fully, resumes across runs, then only fetches changes.
