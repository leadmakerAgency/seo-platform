# WP Connector · 11 · Testing and compatibility

**Goal:** the plugin installs and works on the sites our clients actually have, and never breaks a site.

## Automated

| Layer | Tool | What |
|---|---|---|
| Static | PHPCS (WPCS + PHPCompatibilityWP `7.4-`) | Style, security sniffs (escaping, nonces, prepare), PHP 7.4 compatibility |
| Official | Plugin Check (PCP) through the Playground CLI | Every check; **0 errors**, warnings reviewed and documented |
| Unit / integration | PHPUnit through `@wp-playground/cli php --php --wp` | Router and signatures; every op; adapters with the real SEO plugins installed by blueprint; updater; uninstall |
| Shockwave | `scripts/wp-connector-check.ts` | Signing vectors (shared with PHP), code format, issue rules, AI-suggestion validator, transport fallback with a mocked fetch |
| Database | Rolled-back SQL | Codes, Vault, RLS, onboarding, store functions |

### PHP × WordPress matrix (CI on each push that touches `wordpress-plugin/`)

| PHP \ WP | 6.0 | 6.4 | 6.8 | 7.0 | latest | nightly |
|---|---|---|---|---|---|---|
| 7.4 | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| 8.0 | — | ✔ | ✔ | ✔ | ✔ | — |
| 8.1 / 8.2 | — | — | ✔ | ✔ | ✔ | — |
| 8.3 | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| 8.4 / 8.5 | — | — | — | ✔ | ✔ | ✔ |

All with `WP_DEBUG` and `E_ALL`: **no notices or deprecations**.

### End-to-end over real HTTP, without the database (`scripts/wp-connector-e2e.ts`)

A stand-in for `/api/wp/connect/preview`, `/api/wp/connect` and `/api/wp/events`, built on the real `sign.ts` and `client.ts`, plus a real WordPress:

1. `npx tsx scripts/wp-connector-e2e.ts` (port 3999; the code is `LMC-E2E0-TEST`).
2. `npx @wp-playground/cli@3.1.67 server --port=9400 --login --blueprint=wordpress-plugin/blueprints/e2e.json --mount-dir <abs path>/wordpress-plugin/leadmaker-connector /wordpress/wp-content/plugins/leadmaker-connector`.
3. Open `http://127.0.0.1:9400/wp-admin/admin.php?page=leadmaker-connector&lmc_code=LMC-E2E0-TEST`, then click **Approve**. The stand-in logs the facts, then pings through REST, `?rest_route` and admin-ajax.
4. Then try:
   - a scope change, deactivate and reactivate (signed events, re-ping);
   - `curl localhost:3999/again` (pings again);
   - `curl localhost:3999/disconnect` (Shockwave-side disconnect).

Playground's `--login` answers cookie-less requests with a 302 to the same URL; the stand-in sends Playground's `playground_auto_login_already_happened` cookie (test only). A real site doesn't do this, and Shockwave never follows redirects.

## Plugin combinations (Playground blueprints)

- **SEO:** Yoast SEO (latest + 2 major versions back), Rank Math, AIOSEO, SEOPress, The SEO Framework, none.
- **Builders:** Elementor, Divi (manual: commercial), WPBakery (manual: commercial), Bricks (manual), Beaver Builder lite.
- **Caches:** WP Rocket (manual: commercial), LiteSpeed Cache, W3 Total Cache, WP Super Cache, SG Optimizer, WP Fastest Cache.
- **Security:** Wordfence (learning mode off, firewall on), Solid Security, All-In-One Security, Sucuri plugin, "Disable REST API".
- **Others:** WooCommerce (the product post type isn't touched), Polylang/WPML (articles in the default language; noted), Redirection.

## Real hosts (manual, before the pilot)

SiteGround, Hostinger, GoDaddy Managed WP, WP Engine, Kinsta, Bluehost, Cloudways, and a Cloudflare-proxied site with the WAF on.

**Per host:**
1. upload, activate, connect;
2. the three transports;
3. an SEO edit visible in the HTML;
4. an article publish with images;
5. update 1.0.0 → 1.0.1;
6. Disconnect;
7. deactivate and uninstall cleanly.

## Safety checks
- **Malware scanners:** install on a Wordfence site and run a full scan: no warnings for our files. Also Sucuri SiteCheck on the front end.
- **Performance:** front end — zero queries added on pages (only `wp_head` output from options when native SEO or schema is on). Admin — our page only. RPC under 300 ms for `seo.update` on shared hosting.
- **Failure safety:**
  - Shockwave down → no errors shown to visitors or admins;
  - a corrupt option → the plugin shows "Reconnect" instead of a fatal error;
  - PHP fatal guards with `function_exists` everywhere we touch other plugins.
- **Uninstall:** leaves no tables, options or cron events (checked with `wp option list --search=lmc_`).

## Known-issues list (kept in this file as we find them)
- e.g. "WordPress.com Personal/Premium plans don't allow plugin uploads: use the invite path".
