# WP Connector · 00 · Research

What we learned before designing the **LeadMaker Connector** WordPress plugin, and what phase 0 still has to confirm on real sites.

## WordPress and PHP versions

- **Minimum:** WordPress 7.0 (May 2026) raised the minimum PHP from 7.2.24 to **7.4**. WordPress 6.9 and 7.1 also need PHP 7.4+.
- **Recommended:** PHP 8.3; 8.4/8.5 for new installs. A ticket to raise the minimum to PHP 8.0 is open, with no date set.
  ([Dropping PHP 7.2/7.3](https://make.wordpress.org/core/2026/01/09/dropping-support-for-php-7-2-and-7-3/), [PHP support clarification 2026](https://make.wordpress.org/core/2026/05/22/php-support-clarification-2026/), [7.0 hosting compatibility](https://make.wordpress.org/hosting/handbook/compatibility/version/7-0/), [6.9 server compatibility](https://make.wordpress.org/hosting/2026/05/27/wordpress-6-9-server-compatibility/))
- **Our target:** WordPress **6.0+** and PHP **7.4–8.5**. The code uses PHP 7.4 syntax only (no enums, readonly properties, `match`, named arguments or union types) and is tested on 8.x for deprecations.

## Distribution and updates

- **WordPress.org rules:** plugins hosted there must update **only through WordPress.org** (Guideline 8; a bundled library may self-update, the plugin itself may not). Code must be GPL-compatible and readable, with no obfuscation.
  ([Detailed Plugin Guidelines](https://developer.wordpress.org/plugins/wordpress-org/detailed-plugin-guidelines/), [Guideline 8 clarification](https://make.wordpress.org/plugins/2017/03/16/clarification-of-guideline-8-executable-code-and-installs/))
- **Our choice:** private distribution with a self-hosted updater (the common pattern: hook `pre_set_site_transient_update_plugins` and `plugins_api`, as in [Plugin Update Checker](https://packagist.org/packages/yahnis-elsts/plugin-update-checker) or [WP Packages Update Server](https://github.com/froger-me/wp-packages-update-server)). We write our own small updater (about 150 lines) instead of adding a dependency.
- **A WordPress.org edition later** would ship without the updater and without automatic outgoing calls before the client connects.

## Plugin Check (PCP) and coding standards

- **PCP** is the official checker. Passing its Security checks became mandatory for new WordPress.org submissions. It runs as `wp plugin check`, and runtime checks need `--require` of its `cli.php`. Static analysis never catches everything, and there are some false positives.
  ([Plugin Check](https://wordpress.org/plugins/plugin-check/), [GitHub](https://www.github.com/WordPress/plugin-check), [Roadmap](https://make.wordpress.org/plugins/2024/12/24/plugin-check-goals-roadmap/))
- **Also:** PHPCS with WordPress Coding Standards (WPCS) and **PHPCompatibilityWP** set to `7.4-`.

## Signed updates

- **Core support:** `verify_file_signature()` (in `wp-admin/includes/file.php`) checks Ed25519 signatures, using `sodium_crypto_sign_verify_detached` or the sodium_compat fallback (slow on 32-bit). Core's scheme signs a SHA-384 hash of the file.
  ([Security in 5.2](https://make.wordpress.org/core/2019/05/17/security-in-5-2/), [reference](https://developer.wordpress.org/reference/functions/verify_file_signature/))
- **Not for plugins:** core doesn't turn this on for third-party plugin updates, so vendors check in **`upgrader_pre_download`** themselves ([GravityKit code signing](https://www.gravitykit.com/docs/general-help/downloads/gravitykit-code-signing-technical-overview.md), [Signed releases client for EDD](https://packagist.org/packages/pattonwebz/signed-releases-client-for-edd)).
- **Our approach:** do the same, with our public key built in.

## SEO plugins: where the fields live

| Plugin | Title | Description | Focus keyword | Canonical | Noindex | Note |
|---|---|---|---|---|---|---|
| **Yoast SEO** | `_yoast_wpseo_title` | `_yoast_wpseo_metadesc` | `_yoast_wpseo_focuskw` | `_yoast_wpseo_canonical` | `_yoast_wpseo_meta-robots-noindex` (`1` = noindex) | A meta write **doesn't update Yoast's indexables**. Re-save the post, or rebuild the indexable (Yoast 28.x `Post_SEO_Data_Updater` uses the indexable builder) ([forum](https://wordpress.org/support/topic/meta-title-meta-description-yoast_indexables/), [Gist](https://Gist.github.com/amboutwe/5c2d716cfe650b2eaeec8de1b8213368), [Post_SEO_Data_Updater](https://wp-kama.ru/plugin/yoast/function/Post_SEO_Data_Updater)) |
| **Rank Math** | `rank_math_title` | `rank_math_description` | `rank_math_focus_keyword` | `rank_math_canonical_url` | `rank_math_robots` (array incl. `noindex`) | No REST route; the keys aren't registered for REST. Writing from PHP inside our plugin is fine ([Rank Math support](https://support.rankmath.com/ticket/unable-to-set-rank_math_description-meta-data-via-wordpress-rest-api/)) |
| **AIOSEO** | `aioseo_posts.title` | `.description` | `.keyphrases` (JSON) | `.canonical_url` | `.robots_noindex` | Its own table and Post model; `aioseo_save_post` filter; official REST feature ([REST doc](https://aioseo.com/docs/fetching-updating-aioseo-data-via-the-wordpress-rest-api/), [aioseo_save_post](https://aioseo.com/docs/aioseo_save_post/)) |
| **SEOPress** | `_seopress_titles_title` | `_seopress_titles_desc` | `_seopress_analysis_target_kw` | `_seopress_robots_canonical` | `_seopress_robots_index` (`yes` = noindex) | ([meta list](https://www.seopress.org/support/guides/list-of-all-post-metas-generated-by-seopress)) |
| **The SEO Framework** | `_genesis_title` | `_genesis_description` | — | `_genesis_canonical_uri` | `_genesis_noindex` | Keys to confirm in phase 0 |
| None | our `_lmc_seo_title` | `_lmc_seo_description` | — | `_lmc_canonical` | `_lmc_noindex` | We print them ourselves, only when no SEO plugin is active |

## REST access, security plugins, WAFs

- **Security plugins:** Wordfence has no "disable REST" switch, but its firewall can block requests that look suspicious, and users report REST POSTs failing until it's off. Plugins like "Disable REST API" / "Turn Off REST API" block unauthenticated REST and can block custom routes (some allow listed routes).
  ([Wordfence thread](https://wordpress.org/support/?p=16061929), [Turn Off REST API](https://wordpress.org/plugins/turn-off-rest-api/), [perfmatters](https://perfmatters.io/docs/disable-wordpress-rest-api))
- **Our answer:** three ways in (`/wp-json/lmc/v1/rpc`, then `/?rest_route=/lmc/v1/rpc`, then `admin-ajax.php?action=lmc_rpc`), small JSON bodies, our own `X-LMC-*` headers (Apache and CGI often strip `Authorization`), a readable "blocked by a firewall" error, and an allowlist guide for clients.

## Testing

- **Playground CLI** runs PHPUnit inside Playground (`php` subcommand) with `--php` (7.4–8.5) and `--wp` (version, latest, nightly, beta). It needs no database, each run is a clean install, and it needs Node 20.18+. On Windows use `--mount-dir`.
  ([PHPUnit with Playground CLI](https://developer.wordpress.org/playground/guides/phpunit-testing), [Playground CLI](https://developer.wordpress.org/playground/developers/local-development/wp-playground-cli/), [programmatic use](https://developer.wordpress.org/playground/handbook/guides/programmatic-playground-cli/))

## Phase 0: live checks (needs test sites)

- [ ] **AIOSEO:** the current Post model API (class name, `getPost`/`savePost` or a property save) in the latest AIOSEO Lite source; the minimum version we support.
- [ ] **The SEO Framework:** the meta keys and its cache.
- [ ] **Yoast:** the most stable way to rebuild one post's indexable (`YoastSEO()->classes->get( Indexable_Builder… )`, or re-save) on Yoast 22 → latest.
- [ ] **Rank Math:** how `rank_math_robots` is stored (serialized array) and whether any rebuild is needed.
- [ ] **Firewalls:** our three transports on a test site with Wordfence (default + extended), Solid Security, Sucuri firewall and Cloudflare WAF. Note which one works.
- [ ] **Hosts:** whether managed hosts (WP Engine, Kinsta, SiteGround, Hostinger, GoDaddy) strip `X-LMC-*` headers or block `admin-ajax` POSTs.
- [ ] **Caches:** the purge calls for WP Rocket, LiteSpeed Cache, W3 Total Cache, WP Super Cache, SG Optimizer and Cloudflare (APO), each confirmed with a live-HTML check.
- [ ] **Signatures:** `sodium_crypto_sign_verify_detached` is available on PHP 7.4 hosts (ext/sodium; otherwise core's sodium_compat).
