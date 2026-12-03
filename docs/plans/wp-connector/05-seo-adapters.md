# WP Connector · 05 · SEO adapters, editing, history and Undo

**Goal:** `seo.update` writes title, description, focus keyword, canonical and noindex correctly on every supported SEO plugin, purges caches so the change is visible, and every change can be undone.

> **As built (phase 5)**
> - **Database:** `0072_wp_changes` (applied).
>   - `wp_changes` (status `pending` | `applied` | `failed` | `conflict`; `reverts_change_id` / `reverted_by_change_id` link an Undo to its original).
>   - Team functions `start_wp_seo_change` and `start_wp_seo_revert` check the role (admin, manager, writer) and the client. A page with a change still pending in the last 2 minutes refuses a second one.
>   - Service role: `finish_wp_change` (stores the site's answer on `wp_pages`, writes the activity entry) and `expire_wp_changes` (pending over 10 minutes → failed; run by the content-publish cron).
> - **Plugin:**
>   - Adapters in `includes/seo/`. There is no static `detect()`: detection stays central in `Environment` (phase 4), and `Seo_Ops::adapter()` maps its slug to an adapter. Other active SEO plugins are reported as `seo_plugin.others`.
>   - Ops `seo.get` (scope `content.read`) and `seo.update` (scope `seo.write`). `seo.update` writes only the fields that changed, returns `{changed, before, after, url, purged}`, and a conflict is a 409 with `details: {fields, current}`.
>   - **Value rules changed from the plan:** title up to 600, description 1,000, focus keyword 200, canonical 1,000 characters. Not `sanitize_text_field`: it removes `%de`-style text and so breaks template variables like `%description%`; tags and control characters are stripped instead.
>   - **Yoast:** the indexable is rebuilt through Yoast's container. Yoast saves indexables only on production sites (`WP_ENVIRONMENT_TYPE`), as client sites are.
>   - **Rank Math:** prints nothing until its setup wizard is done or skipped; live sites have done this.
>   - **AIOSEO:** only 5.0+ (its `savePost()` must patch, not reset, the other fields); older versions get `unsupported`. Robots keys are `default` and `noindex`.
>   - **TSF:** a custom title also sets `_tsf_title_no_blogname`, so TSF doesn't add " - Site name"; clearing the title brings the suffix back.
>   - **No SEO plugin:** a "Print SEO tags" setting (on by default) shown only when no SEO plugin is active.
>   - **Other SEO plugins** (Slim SEO, SmartCrawl, Squirrly, WP Meta SEO): reported as `other`. `seo.update` answers `unsupported` and writes nothing, and our own SEO tags stay off, so no tag is printed twice.
>   - Our own tags also cover the page set as the posts page, and themes that still print the title with `wp_title()`.
>   - Cache purge as planned. `litespeed_purge_post` and `cloudflare_purge_by_url` are third-party hooks, allowed by the lint.
> - **Shockwave:**
>   - Permission `website.edit` (admin, manager, writer).
>   - Actions `updateWpPageSeo` and `undoWpChange` (`actions.ts`). They check the fields (`seo-fields.ts`, same rules as the plugin) and the site's `seo.write` scope, start the change in the database, send it (`seo-edit.ts`), record the answer, then recompute the page issues.
>   - A conflict returns the site's current values; saving again with `overwrite` sends no `expect`.
>   - Activity wording for `website.seo_updated` / `website.seo_reverted`.
>   - The UI is phase 6.
> - **Checks:**
>   - SQL rolled back: start, pending guard, applied, `wp_pages` and activity, Undo, double Undo refused, overwrite, conflict, bad fields, unknown page, expiry. No viewer or VA account existed to test the role refusal; `require_website_editor` uses the same checks as the other team functions.
>   - `wp-connector-check.ts`: 19 groups.
>   - Smoke (`tests/smoke.php`): 146 checks on all 11 PHP/WordPress pairs (PHP 7.4 to 8.5, WordPress 6.0 to 7.1.5).
>   - Real SEO plugins (`npm run wp:test-seo`, `bin/test-seo.mjs`): Yoast 29.0, Rank Math 1.0.283, AIOSEO 5.0.6.1, SEOPress 10.4, TSF 5.2.3 and none, each in two runs (indexed and noindexed page), all 12 passed on PHP 8.3 / WordPress 7.1.5. They check the round trip, clearing, noindex, conflict, template variables, Yoast's indexable, and the tags printed in `<head>`.
>   - PHPCS (WPCS) 0 errors, 0 warnings; Plugin Check 0/0 (2 accepted by design, as in phase 2).
>   - Not done yet: the live checks on real sites (with your yes).

## Adapter interface (`includes/seo/interface-adapter.php`)

```php
interface SEO_Adapter { // namespace LeadMaker\Connector\SEO
  public static function detect(): bool;          // active + supported version
  public function slug(): string;                 // 'yoast' | 'rankmath' | 'aioseo' | 'seopress' | 'tsf' | 'none'
  public function supports(): array;              // ['title','description','focus_keyword','canonical','noindex']
  public function get( int $post_id ): array;     // normalised fields
  public function set( int $post_id, array $fields ): array; // returns the new normalised fields
}
```

- **Picking the adapter:** the first one whose `detect()` is true, in this order: Yoast → Rank Math → AIOSEO → SEOPress → TSF → none.
- **Several SEO plugins active** (it happens): use the first one and report `other_seo_plugins` in `site.info`.

| Adapter | Read and write | After writing |
|---|---|---|
| **Yoast** (`defined('WPSEO_VERSION')`) | `_yoast_wpseo_title`, `_yoast_wpseo_metadesc`, `_yoast_wpseo_focuskw`, `_yoast_wpseo_canonical`, `_yoast_wpseo_meta-robots-noindex` (`'1'` noindex, `''` default) | Rebuild the indexable: `YoastSEO()->classes->get( \Yoast\WP\SEO\Builders\Indexable_Builder::class )->build_for_id_and_type( $id, 'post' )` when available (guarded with `function_exists`/`class_exists` + try/catch); otherwise `wp_update_post( ['ID'=>$id] )` (no content change; re-saving triggers Yoast's watcher). Confirmed in phase 0 |
| **Rank Math** (`class_exists('RankMath')`) | `rank_math_title`, `rank_math_description`, `rank_math_focus_keyword` (comma-separated; first = primary), `rank_math_canonical_url`, `rank_math_robots` (array: add or remove `noindex`, keep the others) | `clean_post_cache` |
| **AIOSEO** (`function_exists('aioseo')`) | Its Post model: load `\AIOSEO\Plugin\Common\Models\Post::getPost($id)`, set `title`, `description`, `canonical_url`, `robots_default=false` + `robots_noindex`, `keyphrases` JSON (`focus.keyphrase`), then `->save()` (exact API confirmed in phase 0). If the model API is missing, return `unsupported` for writes | Its own cache: `aioseo()->core->cache->clear()` if available |
| **SEOPress** (`defined('SEOPRESS_VERSION')`) | `_seopress_titles_title`, `_seopress_titles_desc`, `_seopress_analysis_target_kw`, `_seopress_robots_canonical`, `_seopress_robots_index` (`'yes'` = noindex) | — |
| **TSF** (`function_exists('the_seo_framework')`) | `_genesis_title`, `_genesis_description`, `_genesis_canonical_uri`, `_genesis_noindex` (`1`) | TSF caches: `tsf()->delete_excluded_ids_cache()` if present |
| **None** | `_lmc_seo_title`, `_lmc_seo_description`, `_lmc_canonical`, `_lmc_noindex` | We print them only when **no SEO plugin is active** and the native-output setting is on: `pre_get_document_title` (title), `wp_head` priority 1 (description, canonical through `get_canonical_url` filter, `wp_robots` filter for noindex) |

**Rules for values:**
- **Title:** ≤ 200 characters, plain text (`sanitize_text_field`).
- **Description:** ≤ 500 characters, plain text.
- **Focus keyword:** ≤ 100 characters.
- **Canonical:** `esc_url_raw`, http/https only, same site or empty.
- **Noindex:** boolean.
- **Empty string** = clear the field, which falls back to the SEO plugin's template.

We write only the fields we're given; everything else is untouched.

## `seo.update` op (scope `seo.write`)

- **Arguments:** `{id, fields: {title?, description?, focus_keyword?, canonical?, noindex?}, expect?: {…}}`.
- **Conflict check (optional `expect`):** if the current value isn't what Shockwave last saw, the op returns `conflict` with the current values. This protects edits the client made in WordPress meanwhile.
- **Steps:**
  1. check that the post exists and `current_user_can('edit_post', $id)`;
  2. `before = adapter->get()`, then `adapter->set()`, then `after = adapter->get()`;
  3. purge the cache;
  4. write the log entry (`lmc_log`).
- **Returns** `{before, after, url}`.

Also `seo.get` (`{id}` → fields + `supports`).

## Cache purge (`includes/class-cache.php`), after any write

- `clean_post_cache($id)` (core);
- **WP Rocket:** `rocket_clean_post($id)`;
- **LiteSpeed:** `do_action('litespeed_purge_post', $id)`;
- **W3TC:** `w3tc_flush_post($id)`;
- **WP Super Cache:** `wp_cache_post_change($id)`;
- **SiteGround:** `sg_cachepress_purge_cache(get_permalink($id))`;
- **WP Fastest Cache:** `wpfc_clear_post_cache_by_id($id)`;
- **Cloudflare plugin:** handled through `clean_post_cache`, plus `do_action('cloudflare_purge_by_url', [url])` where present.

Every call is guarded with `function_exists`/`has_action`.

## Shockwave: history and Undo

- **`wp_changes`** (built as `0072_wp_changes.sql`): `id, client_id, connection_id, wp_id, kind ('seo'|'post'|'redirect'|'schema'), fields jsonb, before jsonb, after jsonb, status ('pending'|'applied'|'failed'|'reverted'), error, actor, created_at, applied_at, reverted_by_change_id`.
- **Flow:**
  - `updatePageSeo(connectionId, wpId, fields)` (permission `website.edit`: admin, manager, writer) → insert `pending` → `callSite('seo.update', {expect: current wp_pages values})` → `applied` + update `wp_pages`, or `failed` / `conflict` (offer "use the site's current values" / "overwrite").
  - **Undo** sends `before` as a new change linked to the original.
- **Activity:** `website.seo_updated` / `website.seo_reverted`.

## Checks
- [x] **PHPUnit, per adapter** (as `tests/seo-plugins.php` in Playground; see As built) (with the real plugin installed in Playground through the blueprint `installPlugin`):
  - set, get round-trip;
  - clearing falls back to the template;
  - noindex on and off;
  - Yoast's indexable reflects the change (read from Yoast's indexable repository: `meta->for_post()` caches within a request);
  - Rank Math's robots array keeps the other values;
  - AIOSEO's model saved;
  - the native output prints tags only without an SEO plugin.
- [ ] **Live, on a site per SEO plugin:** change the title and meta in Shockwave, then fetch the page HTML: `<title>` and `<meta name="description">` changed (after cache purge, with LiteSpeed and WP Rocket active). Undo restores them.
- [x] **Conflict** (tested in Playground and in SQL; still to see live): edit in WordPress, then edit in Shockwave with the old `expect` → conflict message.
