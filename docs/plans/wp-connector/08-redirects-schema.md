# WP Connector · 08 · Redirects and LocalBusiness schema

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
- [ ] **PHPUnit:** redirects through our table (301/302/410, trailing slash, loop refused); with the Redirection plugin active they go into its group; schema output appears on the front page only and is escaped.
- [ ] **Live:** a redirect works in a browser and with curl; the schema passes the Rich Results Test.
