# LeadMaker Connector (WordPress plugin)

The plugin clients install so Shockwave can read their pages, edit SEO fields and publish articles. The plan is in [`docs/plans/wp-connector/`](../docs/plans/wp-connector/01-overview.md).

- `leadmaker-connector/`: the plugin itself; only this folder ships, as the zip's single top-level folder.
- `bin/`: Node scripts (build, lint, tests, Plugin Check, `.pot`, signing and releases).
- `tests/`, `blueprints/`: what those scripts run inside [WordPress Playground](https://wordpress.github.io/wordpress-playground/).
- `dist/`: build output (git-ignored).

## Commands (from the repo root, Node 20.18+; no PHP, MySQL or Docker needed)

```sh
npm run wp:build   # dist/leadmaker-connector-<version>.zip
npm run wp:lint    # fast static safety checks
npm run wp:phpcs   # WordPress Coding Standards
npm run wp:test         # install the zip + the smoke checks on PHP 7.4–8.5 × WP 6.0–latest
npm run wp:test-seo     # the SEO edits against the real SEO plugins from wordpress.org
npm run wp:test-update  # signed updates through WordPress's own upgrader (genuine and forged)
npm run wp:pcp          # official Plugin Check
npm run wp:pot          # regenerate languages/leadmaker-connector.pot
npm run wp:release -- 1.0.1            # check, build, sign, upload and publish a release
npm run wp:release -- 1.0.1 --dry-run  # the same without uploading anything
```

## Releases

- The signing key is made once with `node wordpress-plugin/bin/keygen.mjs`. It lives in `.env.local` as `WP_CONNECTOR_SIGNING_KEY`, on the release machine only. **Back it up.** Its public half is in `PUBLIC_KEYS` in `leadmaker-connector.php`.
- Before `wp:release`, add a `= x.y.z =` entry to the changelog in `readme.txt`. The upload needs `SUPABASE_SECRET_KEY` in `.env.local`.
- A published version never changes. To take one back, set `yanked_at` on its row in `wp_plugin_releases` and publish a higher version.
- Details: [`10-releases-updates.md`](../docs/plans/wp-connector/10-releases-updates.md).

`npm run wp:test -- 8.3:latest 7.4:6.0` runs only the given `php:wp` pairs. Each Playground run takes about a minute.

With PHP and Composer installed, `composer install` in this folder, then `vendor/bin/phpcs` also checks PHP 7.4 compatibility (PHPCompatibilityWP).

## Rules

- Every PHP file starts with `defined( 'ABSPATH' ) || exit;`, and all code is in the `LeadMaker\Connector` namespace. Hooks start with `leadmaker_connector_`; options, tables and transients with `lmc_`.
- PHP 7.4 syntax only, and no notices on PHP 8.5.
- Nothing that looks like malware (`eval`, `base64_decode`, shell functions, remote includes, obfuscation). Before an admin connects the site, the only outgoing request is the update check (the plugin's version and the WordPress and PHP versions, nothing about the site).
- Sanitize every input, escape every output, use nonces and capability checks on every form, and `$wpdb->prepare()` for every query that takes values.
- The version is in three places: the header, `VERSION`, and the readme's Stable tag. `wp:release` sets all three; `wp:build` refuses a mismatch.
