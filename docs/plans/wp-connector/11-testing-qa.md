# WP Connector · 11 · Testing and compatibility

**Goal:** the plugin installs and works on the sites our clients actually have, and never breaks a site.

> **As built (phase 11)**
> - **Compatibility over real HTTP (`bin/test-compat.mjs`, new; `npm run wp:test-compat`):**
>   - For each plugin below, it starts a WordPress Playground *server* with that plugin (from WordPress.org) and ours. Then it talks to the site the way Shockwave does: signed requests over REST, `?rest_route=` and admin-ajax, then the pages a visitor gets.
>   - The setup uses pretty permalinks, `WP_DEBUG` with a log file, and `SAVEQUERIES`. A probe plugin logs our queries on every page and blocks calls to the real LeadMaker.
>   - **Per plugin, 16–17 checks:**
>     - the site starts;
>     - a signed ping gets through, and each transport that's blocked is reported;
>     - site.info names the plugin;
>     - content.list answers;
>     - an SEO title, a redirect, the business schema and a published post show to visitors, each after the page was loaded once;
>     - no notices from our plugin in the PHP log;
>     - **no database queries from our plugin while a page is served.**
>   - **Result:** all 15 pass on PHP 8.3 · WordPress 7.1 and again on PHP 7.4 · WordPress 7.1: none, Elementor, Beaver Builder, LiteSpeed Cache, W3 Total Cache, WP Super Cache, SiteGround Optimizer, WP Fastest Cache, Wordfence, Solid Security, All-In-One Security, Sucuri, Disable REST API, WooCommerce and Polylang.
>     - All three transports answered with every one of them, at default settings.
>     - Each cache plugin's own purge ran: W3TC, WP Super Cache, SiteGround, WP Fastest Cache and LiteSpeed.
> - **Found and fixed by it:**
>   - **Queries on every page.** `lmc_db_version` wasn't autoloaded. `lmc_redirect_map` and `lmc_schema` didn't exist until first used, and WordPress looks up a missing option with a query on every page.
>     - Install now creates them empty and autoloaded, and removing the last redirect or the schema keeps an empty value.
>     - The database version goes to 2, so a site with the plugin already installed re-runs install.
>     - A followed redirect still writes its visit count (one UPDATE), which is fine: that answer is a redirect, not a page.
> - **Smoke test (`tests/smoke.php`), now 214 checks:**
>   - **LeadMaker unreachable:**
>     - an event fails quietly;
>     - the update check answers nothing and isn't repeated on every page;
>     - the settings page still shows the connection;
>     - deactivating and activating keeps the connection;
>     - signed requests to the site still work.
>   - The options read on every page exist and are autoloaded.
>   - Uninstall leaves no scheduled events.
> - **Matrix:** `node bin/test.mjs --full` runs the 28 pairs in the table below (PHP 7.4–8.5 × WordPress 6.0–7.1 and nightly). All 28 pass with 214 checks each, nightly being 7.3-alpha. The default (11 pairs) stays for every push.
>   - Also re-run after the option fix: the 6 SEO plugins (12 runs), Redirection (15 checks), the signed update (4 pairs) and Plugin Check (0 errors, 0 warnings, 2 accepted).
> - **CI (`.github/workflows/wp-connector.yml`, new):**
>   - **On a push or pull request that touches `wordpress-plugin/`:**
>     - PHP 7.4 syntax (`php -l`) and PHPCS with PHPCompatibilityWP through Composer (the check that's skipped locally without PHP);
>     - our lint and Plugin Check;
>     - the smoke test on the default matrix;
>     - the SEO plugins, Redirection and the signed update.
>   - **Mondays and by hand:** the full matrix and the compatibility run.
>   - Everything runs in Playground, and the update test signs with a throwaway key. The real signing key is never in CI.
> - **Not automated, still manual (below):**
>   - real hosts;
>   - commercial plugins (WP Rocket, Divi, WPBakery, Bricks);
>   - stricter security settings (Wordfence firewall out of learning mode and with extended protection, Solid's and AIOS's REST restrictions);
>   - a page cache actually serving pages (Playground has no LiteSpeed server and no cache drop-ins, so the purges were called but nothing was cached);
>   - multisite (Playground runs a network only on port 80);
>   - malware scanners;
>   - RPC timing on shared hosting.

## Automated

| Layer | Tool | What |
|---|---|---|
| Static | PHPCS (WPCS + PHPCompatibilityWP `7.4-`), `php -l` on 7.4, `bin/lint.mjs` | Style, security sniffs (escaping, nonces, prepare), PHP 7.4 compatibility, forbidden functions, prefixes |
| Official | Plugin Check (PCP) through the Playground CLI | Every check; **0 errors**, the two accepted findings documented in `bin/pcp.mjs` |
| Integration | `tests/smoke.php` through `bin/test.mjs` | Install from the zip, signatures, every op, admin screens, LeadMaker unreachable, uninstall |
| SEO plugins | `bin/test-seo.mjs` | Each real SEO plugin: round trip, and what visitors see |
| Redirection | `bin/test-redirection.mjs` | Our redirects in its "LeadMaker" group |
| Update | `bin/test-update.mjs` | The signed update, and a tampered zip refused |
| Compatibility | `bin/test-compat.mjs` | Builders, caches, security, WooCommerce, Polylang over real HTTP (above) |
| Shockwave | `scripts/wp-connector-check.ts` | Signing vectors (shared with PHP), code format, issue rules, AI-suggestion validator, transport fallback with a mocked fetch, schema builder |
| Database | Rolled-back SQL | Codes, Vault, RLS, onboarding, store functions |

### PHP × WordPress matrix (`bin/test.mjs --full`; CI weekly)

| PHP \ WP | 6.0 | 6.4 | 6.8 | 7.0 | latest | nightly |
|---|---|---|---|---|---|---|
| 7.4 | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| 8.0 | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| 8.1 / 8.2 | — | — | ✔ | ✔ | ✔ | — |
| 8.3 | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| 8.4 / 8.5 | — | — | — | ✔ | ✔ | ✔ |

All with `E_ALL`: **no notices or deprecations from our plugin** (other plugins' and core's are counted, not failed).

### End-to-end over real HTTP, without the database (`scripts/wp-connector-e2e.ts`)

A stand-in for `/api/wp/connect/preview`, `/api/wp/connect` and `/api/wp/events`, built on the real `sign.ts` and `client.ts`, plus a real WordPress:

1. `npx tsx scripts/wp-connector-e2e.ts` (port 3999; the code is `LMC-E2E0-TEST`).
2. `npx @wp-playground/cli@3.1.67 server --port=9400 --login --blueprint=wordpress-plugin/blueprints/e2e.json --mount-dir <abs path>/wordpress-plugin/leadmaker-connector /wordpress/wp-content/plugins/leadmaker-connector`.
3. Open `http://127.0.0.1:9400/wp-admin/admin.php?page=leadmaker-connector&lmc_code=LMC-E2E0-TEST`, then click **Approve**. The stand-in logs the facts, then pings through REST, `?rest_route` and admin-ajax.
4. Then try:
   - a scope change, deactivate and reactivate (signed events, re-ping);
   - `curl localhost:3999/again` (pings again);
   - `curl localhost:3999/disconnect` (Shockwave-side disconnect).

Playground's `--login` answers cookie-less requests with a 302 to the same URL; the stand-in sends Playground's `playground_auto_login_already_happened` cookie (test only). A real site doesn't do this, and Shockwave never follows redirects. Playground also answers pages before its blueprint has finished: wait for its "Ready!" line (`bin/test-compat.mjs` does).

## Plugin combinations

- **Automated** (`bin/test-compat.mjs`, defaults of each plugin):
  - **SEO:** Yoast, Rank Math, AIOSEO, SEOPress, The SEO Framework and none, through `bin/test-seo.mjs`.
  - **Builders:** Elementor, Beaver Builder Lite.
  - **Caches:** LiteSpeed Cache, W3 Total Cache, WP Super Cache, SiteGround Optimizer, WP Fastest Cache.
  - **Security:** Wordfence, Solid Security, All-In-One Security, Sucuri, Disable REST API.
  - **Others:** WooCommerce (products aren't listed or touched), Polylang, Redirection (`bin/test-redirection.mjs`).
- **Manual** (commercial, or settings Playground can't run):
  - WP Rocket, Divi, WPBakery, Bricks;
  - Yoast two major versions back;
  - WPML;
  - Wordfence with learning mode off and extended protection;
  - Solid Security's "REST API: restricted access", and AIOS's "disallow unauthorized REST requests";
  - a cache that serves pages (LiteSpeed on a LiteSpeed host, WP Super Cache with its drop-in): edit, then check the page as a logged-out visitor.

## Real hosts (manual, before the pilot)

SiteGround, Hostinger, GoDaddy Managed WP, WP Engine, Kinsta, Bluehost, Cloudways, and a Cloudflare-proxied site with the WAF on.

| Host | Upload, activate, connect | Transports that answer | SEO edit in the HTML | Article with images | 1.0.0 → 1.1.0 | Disconnect | Deactivate, uninstall | Notes |
|---|---|---|---|---|---|---|---|---|
| SiteGround | | | | | | | | |
| Hostinger | | | | | | | | |
| GoDaddy Managed WP | | | | | | | | |
| WP Engine | | | | | | | | |
| Kinsta | | | | | | | | |
| Bluehost | | | | | | | | |
| Cloudways | | | | | | | | |
| Cloudflare WAF on | | | | | | | | |

**Per host:**
1. upload, activate, connect;
2. the three transports (Connections → Check shows which one answered);
3. an SEO edit visible in the HTML (as a logged-out visitor, so the host's page cache is in the way);
4. an article publish with images;
5. update 1.0.0 → 1.1.0 (install 1.0.0 from Storage or `wp_plugin_releases`, then Dashboard → Updates);
6. Disconnect;
7. deactivate and uninstall cleanly.

Also time a `seo.update` (under 300 ms on shared hosting is the aim).

## Safety checks
- **Malware scanners (manual):** install on a Wordfence site and run a full scan: no warnings for our files. Also Sucuri SiteCheck on the front end. The lint already keeps out what scanners flag (`eval`, `base64_decode`, process execution, remote includes, obfuscation).
- **Performance:**
  - **Front end:** zero queries from our plugin on pages, checked by `bin/test-compat.mjs` for every plugin above.
    - The redirect map is autoloaded up to 500 redirects. Past that, it costs one query per page.
    - Each followed redirect writes its visit count.
  - **Admin:** our page only.
  - **RPC:** time `seo.update` on the real hosts.
- **Failure safety** (smoke test):
  - **LeadMaker down:** no errors shown to visitors or admins, the connection is kept, and the update check is remembered.
  - **A corrupt option:** corrupt settings fall back to the defaults, and a corrupt connection reads as "not connected", so the page offers Connect again (no fatal error).
  - **Other plugins:** we touch them only behind `function_exists`, `class_exists` and `has_action` checks.
- **Uninstall:** leaves no tables, options, transients, post meta markers or scheduled events (smoke test).

## Known issues (kept in this file as we find them)
- **WordPress.com Personal and Premium plans don't allow plugin uploads:** use the invite path.
- **Pages trashed before migration 0079** keep WordPress's renamed address (`?page_id=…`), so they aren't suggested in the Redirects tab. Pages trashed since keep their live address.
- **Rank Math's redirections module isn't used.** On a site with Rank Math our own table works next to it. A redirect for the same address in both isn't tested (whichever runs first wins).
- **More than 500 redirects:** the map isn't autoloaded any more, so pages cost one extra query.
- **When LeadMaker is unreachable,** deactivating the plugin waits up to 5 seconds for the event to time out.
- **Playground (tests only):**
  - `--login` answers cookie-less requests with a 302 to the same URL;
  - it serves pages before its blueprint finishes;
  - a multisite network runs only on port 80.
