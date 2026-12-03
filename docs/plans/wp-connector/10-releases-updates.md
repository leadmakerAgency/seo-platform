# WP Connector · 10 · Releases and signed updates

**Goal:** every client site can see and install new versions from WordPress's normal Updates screen, and **only genuine LeadMaker releases** can ever be installed.

> **As built (phase 10)**
> - **Key:** made with `node wordpress-plugin/bin/keygen.mjs`. The private key is in `.env.local` as `WP_CONNECTOR_SIGNING_KEY` on the release machine only (never printed, not in the repo, not on DigitalOcean). **Back it up**: without it no release can be signed. The public key is in the plugin's `PUBLIC_KEYS` constant (an array, for rotation).
> - **What is signed (changed from the plan):** `"leadmaker-connector\n" + version + "\n" + hex(sha384(zip))`, Ed25519, hex. The version is part of the message and must be newer than the installed one, so an old genuine release can't be served as an update. Hex, not base64: the plugin has no `base64_decode`.
> - **Plugin (`includes/class-updater.php`):**
>   - uses WordPress's `update_plugins_{host}` filter for the `Update URI` header (WordPress 5.8+), not `pre_set_site_transient_update_plugins`;
>   - asks `/api/wp/plugin/info` with only its version and the WordPress and PHP versions (its own user agent, so the site's address isn't sent). The answer is kept 6 hours (30 minutes when LeadMaker can't be reached);
>   - builds the download address itself (`/api/wp/plugin/download?version=…` on the API base); an address from the answer is never used;
>   - `upgrader_pre_download`: asks again, downloads the zip itself, checks the SHA-384 and the signature, and hands WordPress the verified file. A failure deletes the file, logs `update.refused`, sends `update_signature_failed` and shows "the file isn't a genuine LeadMaker release";
>   - "View details" (`plugins_api`) shows the changelog as text;
>   - the first request after an update logs it and sends an `updated` event, so Shockwave shows the new version at once;
>   - on a `local` or `development` site, a test key from `LEADMAKER_CONNECTOR_TEST_PUBLIC_KEY` (wp-config.php) is accepted too. Production sites accept only the built-in keys.
> - **Database:** `0074_wp_plugin_releases` (applied): the table (team reads, service role writes; `yanked_at` pulls a release back) and the private `plugin-releases` bucket.
> - **Routes (public, rate limited):** `GET /api/wp/plugin/info`, `GET /api/wp/plugin/download?version=`, `GET /downloads/leadmaker-connector.zip` (newest stable; `/downloads` is a public path). The zip is sent by the server from the private bucket after its SHA-384 is checked against the release. No signed Storage URLs: an address that never expires can sit in WordPress's update list for hours.
> - **Releasing:** `npm run wp:release -- 1.0.1` (`--dry-run`, `--channel beta`, `--skip-checks`). It needs a `= 1.0.1 =` changelog entry in `readme.txt`, sets the version in the three places, runs lint, PHPCS, the smoke test and Plugin Check, builds, signs, checks the signing key matches `PUBLIC_KEYS`, uploads and inserts the row. A published version can't be published again. Needs `SUPABASE_SECRET_KEY` in `.env.local` for the upload.
> - **Shockwave:** the Connections card shows "update to x.y.z available in WordPress" when a newer release fits the site's WordPress and PHP.
> - **Not built:** signing the update check with a connection's secret to record the site's version (the daily check and the `updated` event already record it).
> - **Known limit (WordPress):** WordPress only asks us when its own update check to api.wordpress.org answers. A site that blocks WordPress.org gets no update notices from anyone.
> - **Checks:**
>   - `npm run wp:test-update`: 36 checks on 4 PHP/WordPress pairs (PHP 7.4 to 8.5, WordPress 6.0 to 7.1.5, all through sodium_compat, the slow path). WordPress's own upgrader installs a genuine release; a changed file, a changed file with its own hash, another key, an old release under a new number, "nothing newer" and an unreachable server all leave the installed version in place.
>   - `wp-connector-check.ts`: signing and release choice (24 groups in all).
>   - **Live (2026-12-03):** 1.0.0 is published. Its signature verifies against the built-in key; `/api/wp/plugin/info` offers it (and nothing to a site on PHP 7.2); both download addresses serve the exact file that was built; an unknown version is a 404. A Playground site in production mode on a 0.9.0 build was offered 1.0.0 by the live server, verified it and installed it.
>   - **Still to do:** an update on a real hosted WordPress.

## Keys

- **Ed25519 key pair**, made once with libsodium (`node bin/keygen.mjs`, using `tweetnacl`/Node `crypto.generateKeyPairSync('ed25519')`).
  - **Private key:** stored only as the `WP_CONNECTOR_SIGNING_KEY` secret in the signing environment (your machine's `.env.local` for manual releases, or a GitHub Actions secret). **Never in the repo, never on DigitalOcean.**
  - **Public key:** built into the plugin as the namespaced constant `PUBLIC_KEY` (base64).
- **Rotation:** ship a release containing both the old and new public keys (a `PUBLIC_KEYS` array constant), signed with the old key; the next release is signed with the new key.

## Release steps (`npm run wp:release -- 1.0.1`)

1. Bump `Version:` in the header, the `VERSION` constant and `readme.txt` "Stable tag" + changelog.
2. Run lint (PHPCS), PHPUnit (the matrix subset) and PCP. **Stop on any error.**
3. Build `dist/leadmaker-connector-1.0.1.zip` (runtime files only, one top-level folder).
4. Sign: `signature = Ed25519(sha384(zip))`, base64. This is the same idea as core's scheme, so `verify_file_signature` can be used.
5. Upload `zip` + `zip.sig` to the Supabase Storage bucket `plugin-releases` (private) as `leadmaker-connector/1.0.1/…`.
6. Insert `wp_plugin_releases`: `version, channel ('stable'|'beta'), zip_path, sha384, signature, requires_wp, requires_php, tested_wp, changelog_md, released_at, is_current`.

Migration `0073_wp_plugin_releases.sql`: table + RLS (team reads), service-role writes.

## Update endpoints (Shockwave, public)

- **`GET /api/wp/plugin/info?version=&channel=&site_key=`:**
  - returns `{version, requires, requires_php, tested, download_url, signature, sha384, changelog_html, banners?, icons}` for the newest release in the channel that is ≥ the requirement;
  - `download_url` is a short-lived (1 hour) signed Storage URL, made per request;
  - when it's signed by Shockwave with a connection's secret, the call also records the site's current version (that's how Connections knows a site is outdated).
- **`GET /downloads/leadmaker-connector.zip`:** the latest stable release (onboarding).

## Plugin updater (`includes/class-updater.php`)

- **`pre_set_site_transient_update_plugins`:** at most once every 12 hours (a transient), calls `info`. If newer, adds `response['leadmaker-connector/leadmaker-connector.php'] = (object)[slug, plugin, new_version, package, url, tested, requires_php, icons]`.
- **`plugins_api`** (`action = plugin_information`, `slug = leadmaker-connector`): returns the details modal (description, changelog).
- **`upgrader_pre_download`** (only when `$hook_extra['plugin'] === our basename`):
  1. download the package to a temp file ourselves (`download_url`);
  2. check `hash('sha384')` equals the advertised hash;
  3. verify the Ed25519 signature with `sodium_crypto_sign_verify_detached` (or `ParagonIE_Sodium_Compat`, which ships with core);
  4. **on failure:** delete the file, return a `WP_Error('lmc_bad_signature')` (WordPress shows "Update failed"), log it, and send the signed `update_signature_failed` event;
  5. **on success:** return the temp file path, so WordPress installs it.
- **Auto-updates:** works with WP's per-plugin auto-update toggle (WP 5.5+). We don't force auto-updates. Shockwave shows "update available" and the client (or the team, as an admin) updates.
- **Fail-safe:** if Shockwave is unreachable, the updater stays quiet (no admin errors) and retries later.

## Versioning and compatibility

- **SemVer:**
  - **patch:** bug fixes;
  - **minor:** new ops (Shockwave checks `plugin_version` before calling new ops and shows "update the plugin to use this");
  - **major:** breaking changes (avoid).
- **Minimums:** Shockwave keeps a `MIN_PLUGIN_VERSION`. Connections below it are `needs_attention` ("Update the LeadMaker Connector").
- **Rollback:** publish the previous code as a **new higher version** (WordPress never downgrades on its own).

## Checks
- [x] **PHPUnit** (as `tests/update.php` in Playground; see As built)**:** a good signature installs; a wrong signature, wrong hash or tampered zip gives `lmc_bad_signature` and the old version stays; no update offered when already latest; the 12-hour throttle.
- [x] **Live** (a Playground site on a 0.9.0 build updated itself to the published 1.0.0 from the live server; the tampered cases are in the Playground test)**:** a test site on 1.0.0 sees 1.0.1 in Dashboard → Updates and updates; a manually tampered package on our side (in a test channel) is refused with a clear message.
