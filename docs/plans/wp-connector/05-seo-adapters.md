# WP Connector · 05 · SEO adapters, editing, history and Undo

**Goal:** `seo.update` writes title, description, focus keyword, canonical and noindex correctly on every supported SEO plugin, purges caches so the change is visible, and every change can be undone.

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

- **`wp_changes`** (in `0071_wp_changes.sql`): `id, client_id, connection_id, wp_id, kind ('seo'|'post'|'redirect'|'schema'), fields jsonb, before jsonb, after jsonb, status ('pending'|'applied'|'failed'|'reverted'), error, actor, created_at, applied_at, reverted_by_change_id`.
- **Flow:**
  - `updatePageSeo(connectionId, wpId, fields)` (permission `website.edit`: admin, manager, writer) → insert `pending` → `callSite('seo.update', {expect: current wp_pages values})` → `applied` + update `wp_pages`, or `failed` / `conflict` (offer "use the site's current values" / "overwrite").
  - **Undo** sends `before` as a new change linked to the original.
- **Activity:** `website.seo_updated` / `website.seo_reverted`.

## Checks
- [ ] **PHPUnit, per adapter** (with the real plugin installed in Playground through the blueprint `installPlugin`):
  - set, get round-trip;
  - clearing falls back to the template;
  - noindex on and off;
  - Yoast's indexable reflects the change (`YoastSEO()->meta->for_post($id)->title`);
  - Rank Math's robots array keeps the other values;
  - AIOSEO's model saved;
  - the native output prints tags only without an SEO plugin.
- [ ] **Live, on a site per SEO plugin:** change the title and meta in Shockwave, then fetch the page HTML: `<title>` and `<meta name="description">` changed (after cache purge, with LiteSpeed and WP Rocket active). Undo restores them.
- [ ] **Conflict:** edit in WordPress, then edit in Shockwave with the old `expect` → conflict message.
