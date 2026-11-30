# LeadMaker Connector (WordPress plugin)

The plugin clients install so Shockwave can read their pages, edit SEO fields and publish articles. The plan is in [`docs/plans/wp-connector/`](../docs/plans/wp-connector/01-overview.md).

- `leadmaker-connector/`: the plugin itself; only this folder ships, as the zip's single top-level folder.
- `bin/`: Node scripts (build, lint, tests, Plugin Check, `.pot`).
- `tests/`, `blueprints/`: what those scripts run inside [WordPress Playground](https://wordpress.github.io/wordpress-playground/).
- `dist/`: build output (git-ignored).

## Commands (from the repo root, Node 20.18+; no PHP, MySQL or Docker needed)

```sh
npm run wp:build   # dist/leadmaker-connector-<version>.zip
npm run wp:lint    # fast static safety checks
npm run wp:phpcs   # WordPress Coding Standards
npm run wp:test    # install the zip + 54 checks on PHP 7.4–8.5 × WP 6.0–latest
npm run wp:pcp     # official Plugin Check
npm run wp:pot     # regenerate languages/leadmaker-connector.pot
```

`npm run wp:test -- 8.3:latest 7.4:6.0` runs only the given `php:wp` pairs. Each Playground run takes about a minute.

With PHP and Composer installed, `composer install` in this folder, then `vendor/bin/phpcs` also checks PHP 7.4 compatibility (PHPCompatibilityWP).

## Rules

- Every PHP file starts with `defined( 'ABSPATH' ) || exit;`, and all code is in the `LeadMaker\Connector` namespace. Hooks start with `leadmaker_connector_`; options, tables and transients with `lmc_`.
- PHP 7.4 syntax only, and no notices on PHP 8.5.
- Nothing that looks like malware (`eval`, `base64_decode`, shell functions, remote includes, obfuscation), and no outgoing requests until an admin connects the site.
- Sanitize every input, escape every output, use nonces and capability checks on every form, and `$wpdb->prepare()` for every query that takes values.
- Release builds bump the version in three places at once: the header, `VERSION`, and the readme's Stable tag. `wp:build` refuses a mismatch.
