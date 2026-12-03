# WP Connector · 03 · Connecting and signed requests

**Goal:** a test site connects from Connections and from the onboarding link, and Shockwave can call the site (and the site can call us) with signed requests.

> **As built (phase 3)**
> - **Database:** `0069_wp_connector_kinds` (`wp_connection_status`, `wp_seo_plugin`, `wp_transport`, `content_site_kind += wp_connector`) and `0070_wp_connector` (+ `_fix_attempts`), applied. Existing values are reused instead of new ones: `website_access_status = connected` and the `site_connection_problem` notification. There's no team `save_wp_scopes`: the client controls scopes in the plugin, and Shockwave records what the plugin reports (ping, `scopes_changed`).
> - **Codes are tied to the site they were made for** (`expected_host`, www or not; the www-less host is compared). A guessed code can't connect another site; 5 wrong-site tries kill the code. The team and onboarding enter the site's address before getting a code.
> - **Hex, not base64:** the secret is 32 random bytes as 64 hex characters, and signatures are hex HMAC-SHA256 with the hex text as the key. The plugin never needs `base64_decode` (malware scanners flag it). Headers: `X-LMC-Connection/-Timestamp/-Nonce/-Signature`.
> - **First check:** right after `/api/wp/connect` answers, `after()` waits 3 s and pings back through the transports (records the one that works). The same happens after `activated` and `scopes_changed` events. There's no separate `connected` event.
> - **Events:** `activated`, `deactivated`, `disconnected`, `scopes_changed`, `update_signature_failed`. No `uninstalled` event: deactivation always comes first and already notifies. Replayed nonces are refused through `hit_rate_limit` (best effort, on top of the 5-minute window).
> - **SSRF guard:** Shockwave only calls `https` public host names (`isCallableSiteUrl`), never follows redirects, and only uses the plugin's REST/ajax URLs on the site's own host. `WP_CONNECTOR_ALLOW_LOCAL=1` (outside production) allows `localhost`. On the plugin side, `LEADMAKER_CONNECTOR_API_BASE` may be `http://localhost` only when `WP_ENVIRONMENT_TYPE` is `local`/`development`.
> - **Pilot flag:** the Connections card shows to admins only until `WP_CONNECTOR_ENABLED=1` (DigitalOcean variable, not secret).
> - **Checks:**
>   - rolled-back SQL: codes, preview, wrong site, reuse, reconnect, site moved to another client, status/notify, removed + Vault deleted, 5 tries, bad input, rate limit, grants, onboarding step done;
>   - `npx tsx scripts/wp-connector-check.ts`: 9 groups, with signing vectors shared with PHP, transports, fallback and errors;
>   - `npm run wp:test`: 86 checks × 11 PHP/WP pairs;
>   - PHPCS and Plugin Check clean;
>   - **end-to-end over real HTTP** (`scripts/wp-connector-e2e.ts` + Playground, see 11): preview → Approve → ping on all three transports → wrong secret refused → unknown op refused → scope change → deactivate → reactivate → Shockwave-side disconnect → plugin Disconnect.
> - **Review after phase 5** (found by re-reading everything; all tested):
>   - **Copies of a site:** a staging clone has the live site's database, so its connection, secret and site key. Events now carry the site's address and Shockwave ignores events from another host than the connected one, so a clone can't mark the live site disconnected. Connecting a clone no longer removes the live site's connection (`0073_wp_connect_copies`: an older connection is replaced only on the same host).
>   - **Wrong clock on the site:** a refused timestamp answers with the site's time; Shockwave signs once more with that time. A site whose clock is hours off still works.
>   - **Stray output:** anything other plugins print while an operation runs is dropped by the plugin, and Shockwave finds the plugin's `{"ok":…}` answer inside PHP notices, so a noisy site isn't reported as "blocked by a firewall".
> - **Still to verify live after deploy:** the real `/api/wp/*` routes with the database (a test site connecting from Connections).

## Database (`0069_wp_connector.sql`, enums in `0069_wp_connector_kinds.sql` first)

- **Enums:**
  - `wp_connection_status` (`connected`, `needs_attention`, `removed`);
  - `wp_seo_plugin` (`yoast`, `rankmath`, `aioseo`, `seopress`, `tsf`, `none`, `other`);
  - `content_site_kind` + `wp_connector`;
  - `website_access_status` + `plugin_connected`;
  - `notification_kind` + `wp_connection_problem`.
- **`wp_connections`:**
  - `id, client_id, home_url, site_url, site_key` (from the plugin), `wp_user_id, wp_user_login` (the approver);
  - `plugin_version, wp_version, php_version, seo_plugin, seo_plugin_version, page_builder, is_multisite, permalinks_pretty`;
  - `scopes text[]`, `transport` (`rest` | `rest_route` | `ajax`, the last one that worked);
  - `status, last_error, last_seen_at, last_checked_at, detected jsonb, created_by, created_at, updated_at`;
  - unique `(client_id, lower(home_url))` where not removed;
  - RLS: select for team members who can see the client.
- **`wp_connection_secrets`:** `connection_id → secret_id` (Vault). RLS on with no policies, revoked from anon and authenticated (the same as `git_connection_secrets`).
- **`wp_connect_codes`:** `id, client_id, code_hash (sha256 hex), origin (team|onboarding), onboarding_link_id, created_by, expires_at (+30 min), used_at, connection_id, attempts int`. Codes look like `LMC-7F3K-Q9XP`: Crockford base32 without confusable letters, 8 characters, about 40 bits. That's enough with a 30-minute life, a lockout after 5 wrong tries per code, and IP rate limits on the endpoint.
- **Functions:**

  | Who | Functions |
  |---|---|
  | Team (`private.require_site_manager`) | `create_wp_connect_code(client)` → `{code, expires_at, url_hint}` (the code returned once); `save_wp_scopes`; `remove_wp_connection` (status removed, deletes the Vault secret) |
  | Onboarding (anon, token-checked) | `onboarding_create_wp_connect_code(p_token)`; `onboarding_wp_status(p_token)` |
  | Service role | `wp_finish_connect(code, facts jsonb)` (checks hash + expiry + unused, upserts the connection, stores the secret in Vault, marks the code used, sets the onboarding website step for an onboarding origin); `wp_connection_secret(id)`; `wp_set_status(id, status, error, facts)` (notifies on the first problem) |

## Connect flow

1. **Get a code.** The team uses Connections → LeadMaker Connector → **Connect a site**; onboarding uses the website step. Shockwave shows:
   - the **code**;
   - a **one-click link**: `https://{site}/wp-admin/admin.php?page=leadmaker-connector&lmc_code={code}`. We build it from the address the person types, normalised to `https://host`, with no path;
   - "Download the plugin" when it isn't installed yet.
2. **Approve in WordPress.** The client clicks the link, and WordPress sends them to log in if needed. On our page (with `manage_options`), the plugin calls `GET {api_base()}/api/wp/connect/preview?code=` to show **"Connect this site to LeadMaker for {Client name}?"**. The preview shows the client name only, never other data; the code isn't used up, and calls are rate limited.
3. **The client clicks Approve** (nonce). The plugin calls `POST {api_base()}/api/wp/connect` with:
   ```json
   {"code":"LMC-…","site_key":"…","home_url":"…","site_url":"…","rest_url":"…","ajax_url":"…",
    "wp_version":"…","php_version":"…","plugin_version":"…","seo_plugin":{"slug":"yoast","version":"…"},
    "page_builder":"elementor|null","multisite":false,"permalinks_pretty":true,"admin_email_domain":"example.com",
    "user":{"id":1,"login":"admin"}}
   ```
   The user's email is never sent.
4. **Shockwave** checks the rate limit, then calls `wp_finish_connect`. It returns `{connection_id, secret (base64, 32 bytes), client_name, api_base}`.
5. **The plugin** stores `lmc_connection` and `lmc_secret` and logs "Connected by {user}". It then calls a **signed `ping` back**, so Shockwave confirms that the transport works and records which one did.
6. **Onboarding** shows "Connected ✓" by polling `onboarding_wp_status` every 3 seconds; Connections refreshes.

**Reconnect:** a new code on a site that's already connected replaces the secret. The old one stops working immediately.

## Signed requests (Shockwave → site)

```
POST {transport URL}
Content-Type: application/json
X-LMC-Connection: {connection_id}
X-LMC-Timestamp: {unix seconds}
X-LMC-Nonce: {16 random bytes, hex}
X-LMC-Signature: base64(HMAC-SHA256(secret, "POST\n/lmc/v1/rpc\n{ts}\n{nonce}\n{hex sha256(body)}"))
Body: {"op":"seo.update","args":{…},"request_id":"uuid"}
```

**The plugin checks:**
- the connection ID matches;
- `|now - ts| ≤ 300 s`;
- the nonce wasn't seen in the last 15 minutes (transient `lmc_n_{nonce}`);
- the body is ≤ 2 MB;
- `hash_equals` on the signature;
- the op is allowlisted and its scope is on.

Then it switches to the approving user (`wp_set_current_user`) and runs the op.

**Responses:**
- `200 {"ok":true,"data":…,"plugin_version":"…"}`, or `{"ok":false,"error":{"code":"scope_disabled|not_found|forbidden|invalid|conflict|internal","message":"…"}}`.
- Signature problems get **401** with a fixed body, and a log entry rate-limited to one an hour.

**Transports, tried in order and remembered per connection:**
1. `{rest_url}lmc/v1/rpc`;
2. `{home}/?rest_route=/lmc/v1/rpc` (plain permalinks, or REST rewrites blocked);
3. `{ajax_url}?action=lmc_rpc` (REST disabled entirely). This is registered for `wp_ajax_nopriv_lmc_rpc` and `wp_ajax_lmc_rpc`, with the same signature check.

## Events (site → Shockwave)

`POST {api_base()}/api/wp/events`, signed with the same scheme using `X-LMC-Connection` and the secret. Events:
- `deactivated` (deactivation hook);
- `disconnected` (the admin clicked Disconnect, after which the secret is deleted locally);
- `uninstalled`;
- `scopes_changed`;
- `update_signature_failed`.

Shockwave sets `needs_attention` + a notification (`wp_connection_problem`), or `removed` for `disconnected` and `uninstalled`.

## Shockwave code

- **`src/lib/wp-connector/sign.ts`** (pure): `signRequest`, `verifyEvent`, canonical string, hex sha256. Tests use fixed vectors shared with the PHP tests, so both sides agree byte for byte.
- **`src/lib/wp-connector/client.ts`:** `callSite(connection, op, args)`. It tries the remembered transport first, falls back in order, uses 30-second timeouts, and maps errors to readable text:
  - "blocked by a firewall (Wordfence/Cloudflare)…";
  - "the plugin was deactivated";
  - "LeadMaker can't edit this (scope off in the plugin)";
  - "the plugin is outdated: update it".

  Retries only on network errors and 5xx, and only for read ops.
- **Routes:** `src/app/api/wp/connect/route.ts` (+ `preview`) and `src/app/api/wp/events/route.ts`. Both are public (machine paths), with the code or signature checked inside; per-IP rate limits come from a small `rate_limits` helper in Postgres.
- **`src/features/wp-connector/`:** `actions.ts` (createConnectCode, checkConnection, removeConnection, saveScopes), `queries.ts` and `server.ts`.

## Checks

- [x] **Pure checks:** signature vectors match PHP; canonical strings; code normalising (`lmc7f3kq9xp` → `LMC-7F3K-Q9XP`).
- [x] **Rolled-back SQL:**
  - codes are one use, expire, and lock after 5 tries;
  - secrets can't be read by team roles or anon;
  - remove deletes Vault entries;
  - an onboarding origin sets the website step.
- [x] **PHPUnit** (Playground smoke checks): signature verify (good, tampered body, wrong secret, old timestamp, replayed nonce); scope off returns `scope_disabled`; the ajax fallback has the same checks.
- [ ] **Live (test site):** (protocol verified end-to-end against a local WordPress; the real routes with the database after deploy) connect by one-click and by code; ping works on all three transports (force each one); deactivate → Shockwave shows needs attention within a minute; Disconnect from either side.
