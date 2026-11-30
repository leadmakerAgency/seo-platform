# WP Connector · 10 · Releases and signed updates

**Goal:** every client site can see and install new versions from WordPress's normal Updates screen, and **only genuine LeadMaker releases** can ever be installed.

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
- [ ] **PHPUnit:** a good signature installs; a wrong signature, wrong hash or tampered zip gives `lmc_bad_signature` and the old version stays; no update offered when already latest; the 12-hour throttle.
- [ ] **Live:** a test site on 1.0.0 sees 1.0.1 in Dashboard → Updates and updates; a manually tampered package on our side (in a test channel) is refused with a clear message.
