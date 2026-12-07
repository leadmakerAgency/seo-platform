# WP Connector · 02 · Plugin skeleton and tooling

**Goal:** a clean, installable plugin with the admin page, tables, coding standards and a test harness. No Shockwave connection yet.

## Files (`wordpress-plugin/leadmaker-connector/`)

```
leadmaker-connector.php      plugin header + bootstrap
readme.txt                   WP-style readme: description, install steps, FAQ, privacy, changelog
uninstall.php                drop tables, delete options/transients (only when uninstalled, not deactivated)
includes/class-plugin.php    singleton loader; hooks; version constant; activation/deactivation
includes/class-admin.php     Settings → LeadMaker (top-level menu "LeadMaker", capability manage_options)
includes/class-log.php       lmc_log table helpers
includes/class-settings.php  options access (typed getters, sanitizing setters)
includes/functions.php       lmc_* helpers (prefixed)
assets/admin.css, admin.js   no CDNs, no external fonts
assets/icon.svg
languages/leadmaker-connector.pot
```

### Header

```php
/**
 * Plugin Name:       LeadMaker Connector
 * Plugin URI:        https://shockwave.leadmaker.agency/connector
 * Description:       Connects this site to LeadMaker so your SEO team can update page titles, meta descriptions and publish articles. You stay in control: every change is logged and you can disconnect at any time.
 * Version:           1.0.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            LeadMaker
 * Author URI:        https://leadmaker.agency
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       leadmaker-connector
 * Domain Path:       /languages
 * Update URI:        https://shockwave.leadmaker.agency/api/wp/plugin
 */
```

The `Update URI` header (WP 5.8+) stops WordPress.org from ever offering a same-slug plugin as an "update" to ours.

### Constants

All PHP code lives in the `LeadMaker\Connector` namespace (WPCS rejects `lmc` as a prefix: shorter than 4 characters, so too easy to collide with on a client's site). Option, table and transient names keep `lmc_`.

- **Namespaced constants:** `VERSION`, `FILE`, `DIR`, `MIN_PHP`, `MIN_WP`, `DEFAULT_API_BASE`. Asset URLs come from `asset_url()`.
- **API base:** `api_base()` returns `https://shockwave.leadmaker.agency`, or `LEADMAKER_CONNECTOR_API_BASE` when a staging site defines it in `wp-config.php` (only a valid `https` URL is accepted).
- **`PUBLIC_KEY`:** the Ed25519 public key (base64) for update signatures (filled in at phase 10).
- **Hooks** start with `leadmaker_connector_` (`…_connect_requested`, `…_scopes_changed`, `…_deactivated`).

### Options (`autoload = no` except the small `lmc_settings`)

| Option | Contents |
|---|---|
| `lmc_settings` | Scopes on/off; schema on/off; native SEO output on/off |
| `lmc_connection` | `{connection_id, client_name, connected_at, user_id, api_base}` |
| `lmc_secret` | Base64 secret (never shown in the UI) |
| `lmc_site_key` | A random ID made at activation (stable per install) |
| `lmc_db_version` | Schema version, for upgrades |

### Tables (created with `dbDelta` on activation and on `plugins_loaded` when `lmc_db_version` changes)

- `{prefix}lmc_log`: `id, at (datetime UTC), source ('leadmaker'|'admin'), op, object_type, object_id, summary, before_json, after_json`. Capped at 1,000 rows (pruned on write).
- `{prefix}lmc_redirects` (phase 8): created now so upgrades stay simple.

### Admin page (before connecting)

- A **Connect** panel with a "Connection code" field and a **Connect** button. With `?lmc_code=` in the URL, the code is filled in and the page shows **Approve** (wired in phase 3).
- **What LeadMaker can do:** the scopes, with plain-language explanations.
- A **Privacy** note, and a link to the help article.

## Hard rules (checked in review and by tools)

- **File and input safety:**
  - every PHP file starts with `defined( 'ABSPATH' ) || exit;`;
  - capabilities: `manage_options` for the admin page and actions, plus nonces (`wp_nonce_field`/`check_admin_referer`) on every form;
  - sanitize all input and escape all output (`esc_html`, `esc_attr`, `esc_url`, `wp_kses_post`);
  - `$wpdb->prepare()` for every query that takes values.
- **Nothing that looks like malware:** no `eval`, `assert` with strings, `create_function`, `extract`, `base64_decode` of code, `gzinflate`, `shell_exec`/`exec`/`system`/`passthru`/`proc_open`, `include` of URLs, or minified/obfuscated PHP. Malware scanners flag these patterns.
- **No outgoing calls before connecting:** none except when the admin clicks Connect.
- **No conflicts:**
  - every PHP symbol is namespaced `LeadMaker\Connector`; hooks and the one wp-config constant use `leadmaker_connector_` / `LEADMAKER_CONNECTOR_`;
  - no runtime Composer dependencies; dev tooling only;
  - assets enqueued only on our own admin page (`admin_enqueue_scripts`, checking the hook suffix).
- **Translations:** `__()`/`esc_html__()` with the text domain, and `load_plugin_textdomain` on `init`.
- **PHP 7.4 syntax only:** PHPCompatibilityWP `testVersion 7.4-`.

## Tooling (`wordpress-plugin/`)

- **`composer.json` (require-dev):**
  - `squizlabs/php_codesniffer`, `wp-coding-standards/wpcs` ^3, `phpcompatibility/phpcompatibility-wp`, `dealerdirect/phpcodesniffer-composer-installer`;
  - `yoast/phpunit-polyfills`, `phpunit/phpunit` ^9.
- **`phpcs-wpcs.xml`:** WordPress-Extra + WordPress-Docs; prefixes `leadmaker_connector`, `LeadMaker\Connector`; text domain `leadmaker-connector`.
- **`phpcs.xml.dist`:** `phpcs-wpcs.xml` + PHPCompatibilityWP (`testVersion 7.4-`), for `vendor/bin/phpcs` wherever PHP and Composer exist.

**As built (no local PHP needed; everything runs in WordPress Playground, `@wp-playground/cli` pinned in `bin/playground.mjs`):**

| npm script | File | What |
|---|---|---|
| `wp:build` | `bin/build.mjs` | Checks the header version = `VERSION` = readme Stable tag, then writes `dist/leadmaker-connector-{version}.zip` (runtime files only, one top-level folder, reproducible, prints the sha384) with a small built-in ZIP writer |
| `wp:lint` | `bin/lint.mjs` | Fast static checks: direct-access guards, malware-like functions, PHP 8-only syntax, text domain, namespace, hook prefix, no external URLs in assets. Runs `vendor/bin/phpcs` too when Composer deps exist |
| `wp:phpcs` | `bin/phpcs.mjs` + `tests/phpcs.php` | PHPCS with `phpcs-wpcs.xml`, using the PHPCS + WPCS bundled in Plugin Check (PHPCompatibility isn't bundled; the PHP 7.4 test runs cover it) |
| `wp:test` | `bin/test.mjs` + `tests/smoke.php` | For each PHP × WP pair: installs **the zip** through `Plugin_Upgrader` (what "Upload Plugin" does), activates, then 54 checks: tables, options, autoload, settings, the log cap, the admin page, assets only on our page, nonces, capabilities, escaping, deactivate, uninstall, file delete, and **no PHP notice from our files** |
| `wp:pcp` | `bin/pcp.mjs` + `blueprints/pcp.json` | Official Plugin Check. Fails on anything not in its `ACCEPTED` list (each entry has a reason) |
| `wp:pot` | `bin/pot.mjs` | `wp i18n make-pot` → `languages/leadmaker-connector.pot` |

Playground quirks handled in the test VM only: Plugin Check's PHPCS needs file locks and STDIN, which Playground's in-memory filesystem lacks (patched in `blueprints/pcp.json`); the `Generic.PHP.Syntax` sniff shells out to `php -l` (skipped there; the matrix runs prove syntax); parallel runs can race on Playground's WordPress download cache (retried).

**Accepted Plugin Check findings (by design):** `plugin_updater_detected` (the `Update URI` header: we're private and self-updating, not on WordPress.org) and `load_plugin_textdomain` (only WordPress.org plugins get translations loaded for them).

## Checks to finish this phase

- [x] The zip uploads through **Plugins → Add New → Upload** and activates on WP 6.0, 6.4, 6.8 and 7.x, with PHP 7.4, 8.0, 8.3 and 8.5 (Playground).
- [x] Activation creates the tables; deactivation keeps them; **uninstall** removes everything (tables, options, transients).
- [x] PCP: no errors (warnings reviewed); PHPCS: clean.
- [x] No PHP notices or deprecations with `WP_DEBUG` on, PHP 8.5.
- [x] The admin page renders, the nonce is checked, and non-admins get "Sorry, you are not allowed…".
