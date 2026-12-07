# WP Connector · 08 · Redirects and LocalBusiness schema

> **As built (phase 8)**
> - **Plugin, redirects (`includes/class-redirects.php`):**
>   - `redirects.list` (scope `content.read`), `redirects.create {source, target, code, force}` and `redirects.delete {id}` (scope `redirects.write`).
>   - **Storage:** the Redirection plugin when it is active and its table exists: LeadMaker's redirects go into a "LeadMaker" group (made on first use), with the title "Added by LeadMaker", and only that group is listed or deleted from. Otherwise our own `{prefix}lmc_redirects` table, with an option map (`lmc_redirect_map`, autoloaded up to 500 entries) read by a `template_redirect` handler at priority 1; it counts hits, keeps the visitor's query string, sends `X-Redirect-By: LeadMaker Connector`, and answers 410 with the theme's 404 page. Our redirects keep working when the client switches the scope off; only adding and deleting stop.
>   - **Rules:** old addresses are matched decoded, lowercased, without the query and the trailing slash. The home page, `wp-admin`, `wp-json`, `wp-login.php` and similar, `..` and addresses over 255 characters are refused. A target is a path on the site or an https address. 410 has no target. Loops are refused, and so are chains longer than 3. An old address that is a live page answers `live_page` (409) unless `force` is set. A duplicate answers `exists`. At most 1,000 redirects. Each change is in the plugin's activity log.
>   - **Not built:** Rank Math's redirections module. A site with Rank Math gets our own table, which works next to it.
> - **Plugin, schema (`includes/class-schema.php`):**
>   - `schema.get` (scope `content.read`), `schema.set {json, where}` and `schema.clear` (scope `schema.write`).
>   - Stored in `lmc_schema` (at most 20 KB, re-encoded). The JSON must be an object with a schema.org `@context` and an `@type`.
>   - Printed in `wp_head` (priority 30) on the home page or every page, as `<script type="application/ld+json" class="lmc-schema">` with `<`, `>` and `&` escaped. It is printed only while the scope is on, so switching it off removes it from the pages.
>   - `Cache::purge_all()` runs after a change (WP Rocket, LiteSpeed, W3TC, WP Super Cache, SG Optimizer, WP Fastest Cache).
> - **Database:**
>   - `0078_wp_redirects_schema` (applied): `wp_changes` allows `wp_id = 0` for the kinds `redirect` and `schema`. `start_wp_site_change` (team, role re-checked, one pending change per site and kind for 2 minutes, Undo links). `finish_wp_change` adds the activity entries `website.redirect_added`, `website.redirect_removed`, `website.schema_set` and `website.schema_removed`.
>   - `0079_wp_pages_keep_trashed_url` (applied): found in the live test. WordPress renames a trashed page (`slug__trashed`, a `?page_id=` link), and the sync stored that new address, so a deleted page couldn't be suggested for a redirect. A trashed page now keeps the address it had while live. Pages trashed before this keep the renamed address.
> - **Shockwave:**
>   - On-page SEO has tabs: Pages, Redirects, Schema and History.
>   - **Redirects tab:** the list with visits, an add form, delete with a confirm, and recent changes with Undo (only on the newest change to each old address). A live page at the old address shows "Redirect anyway".
>   - **Suggestions** are pages deleted from the site in the last 90 days without a redirect, with "Redirect…" filling the form. Search Console clicks aren't used yet: every deleted page is suggested.
>   - **Schema tab:**
>     - The schema is built on the server from the business profile (`schema-build.ts`: the business type guessed from the category and changeable; name, address or service area (`areaServed`), phone, hours, sameAs from the social profiles, services as `makesOffer`; no logo yet).
>     - It lists what's needed and what's worth adding, previews the JSON, and offers Send or Update, Remove, and the Rich Results Test link.
>     - **Another plugin's business schema:** the home page is fetched (redirects followed with the site check on each hop, at most 2 MB). When one is found, sending asks first; it is never blocked.
>     - There is no Undo: Remove, or Send again.
>   - The actions (`site-actions.ts`) need `website.edit`; the site calls run with the service key after `start_wp_site_change` has checked the person.
> - **Checks:**
>   - Smoke (`tests/smoke.php`, 206 checks) on all 11 PHP/WordPress pairs (PHP 7.4 to 8.5, WordPress 6.0 to 7.1); the Redirection plugin test (`bin/test-redirection.mjs`, 15 checks against Redirection from WordPress.org, its database 4.2); PHPCS, Plugin Check and lint clean.
>   - Shockwave: typecheck, eslint, `scripts/wp-connector-check.ts` (30 groups) and the production build.
>   - **Live** (local app and a local WordPress through Playground):
>     - Connected the site and added `/old-page` → `/about-us`. Curl got a 301 from LeadMaker Connector, with the query string kept and the visit counted. Capitals and a trailing slash matched too.
>     - Redirecting a live page asked first, then worked with "Redirect anyway", and Undo removed it.
>     - Trashed a page and ran Sync now: it was suggested, "Redirect…" added the redirect, and the suggestion went away. Delete brought it back.
>     - The schema was sent: it was on the home page and not on others. Unticking the scope in WordPress removed it from the page, and the app showed "Stored, not shown". Re-ticked, then Remove took it off.
>   - **Not done:** the Rich Results Test (it can't reach a local site) and a real hosted site.

## Redirects (scope `redirects.write`)

- **Where they're stored:**
  - **Redirection plugin active** (`class_exists('Red_Item')`): create and list through its API (`Red_Item::create`) in a "LeadMaker" group, so the client sees them in their usual tool;
  - **Rank Math redirections module active:** use its model when available;
  - **otherwise:** our own table `{prefix}lmc_redirects` (`id, source_path, target_url, code (301|302|410), hits, last_hit, created_at`) and a `template_redirect` handler (priority 1, exact path match, normalising the trailing slash and query; cached in an option map for speed).
- **Ops:**
  - `redirects.list`;
  - `redirects.create {source, target, code}` (source is a relative path; target is the same site or https; no loops: target ≠ source, and a chain of at most 3 is checked);
  - `redirects.delete {id}`.
- **UI** (On-page SEO → Redirects):
  - a list with hits; add, delete;
  - **suggestions:** pages deleted since the last sync whose URL had clicks in Search Console (when connected) → "Redirect to…".
- **History:** recorded in `wp_changes` (kind `redirect`); Undo deletes or re-creates.

## LocalBusiness schema (scope `schema.write`)

- **When it applies:** only when it adds value: if the SEO plugin already outputs a LocalBusiness or Organization with an address, we show "Already provided by {plugin}" and skip, unless the team forces it.
- **The data** comes from the Shockwave business profile (`client_business_profiles`: name, address, phone, hours, geo, URL, logo, sameAs socials, service areas), built into JSON-LD on our side and validated (schema.org types, required fields).
- **Ops:** `schema.set {json}` (stored in the `lmc_schema` option, ≤ 20 KB, decoded and re-encoded with `wp_json_encode` to strip anything odd) and `schema.clear`.
- **Output:** `wp_head` prints `<script type="application/ld+json">`, only on the front page (configurable: front page / all pages).
- **UI** (On-page SEO → Schema): a preview of the JSON-LD, what's missing in the business profile, **Send to site**, and a "Test in Google's Rich Results Test" link.

## Checks
- [x] **PHPUnit** (smoke and Redirection tests, see As built): redirects through our table (301/302/410, trailing slash, loop refused); with the Redirection plugin active they go into its group; schema output appears on the front page only and is escaped.
- [ ] **Live:** a redirect works in a browser and with curl (done locally); the schema passes the Rich Results Test (needs a public site).
