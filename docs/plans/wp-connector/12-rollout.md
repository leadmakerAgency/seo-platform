# WP Connector · 12 · Rollout and support

> **As built (phase 12)**
> - **In the repo:**
>   - **`CLAUDE.md`:** a "LeadMaker Connector" rule (signed RPC only through `src/lib/wp-connector`, the secret only in Vault, every site change recorded first, site content untrusted, signed releases with the key never in the repo, CI or DigitalOcean, PHP 7.4 and no front-end queries). The Content rule now names the connector as the third way articles go out.
>   - **`docs/architecture.md`:** a "WordPress Connector" section.
>   - **Client help page, live:** `https://shockwave.leadmaker.agency/connector` (`src/app/connector/page.tsx`, public, in `PUBLIC_PATHS`). The plugin links to it from its settings page, "View details" and its Plugin URI (from 1.1.0; 1.0.0 still links to `leadmaker.agency/connector`), and the onboarding steps link to it. It has three sections: install (`#install`), what LeadMaker can change (`#what-we-can-change`), and the firewall guide (`#firewall`: Wordfence, a Cloudflare skip rule, Sucuri, other security plugins), with the menu paths checked against each vendor's current docs. No screenshots yet.
>   - **Announcement email, a draft to send at launch:** `help/announcement-email.md`.
>   - **Pilot queries and the playbook (below):** the playbook now uses the error codes and messages Shockwave really shows.
>   - **Release 1.1.0 published (2026-12-07, stable):** signed and uploaded by `npm run wp:release -- 1.1.0`. Checked after publishing: the stored zip's SHA-384 matches `wp_plugin_releases`, the signature verifies with the plugin's built-in public key, and the live `/api/wp/plugin/info` and `/downloads/leadmaker-connector.zip` serve 1.1.0. Sites on 1.0.0 are offered it at their next update check (about 12 hours).
>   - **CI:** a cold-cache race in Playground ("wp-config.php is not a valid PHP file") is retried like a failed download, in every runner (`RETRYABLE` in `bin/playground.mjs`). The actions are on `checkout@v5` / `setup-node@v5`.
> - **Already in place from earlier phases:** `WP_CONNECTOR_ENABLED` (in `.env.example`); admins-only Connections card and On-page SEO until it's on; the onboarding offer only with the flag and a published release (`connectorOfferReady`); connector sites are the default Content destination.
> - **Not done here, and not code:** the remaining steps in "Before the pilot" below (a real host, the pilot clients, the production flag).
> - **Not built:** a pilot dashboard in the app. With 2–3 sites, the queries below answer every question in "What we watch". Build a view only if the launch needs one.

## Before the pilot (your steps, in this order)

1. ~~**The help page**~~ live at `https://shockwave.leadmaker.agency/connector` (screenshots can be added later: `public/` + `next/image`).
2. ~~**Release 1.1.0**~~ published and checked (above).
3. **Install on an internal test site** on a real host (the host checklist in doc 11): an admin makes a code on the client's Connections card. Then edit, publish, redirect and disconnect once.
4. **Pick the pilot sites** (below). Leave `WP_CONNECTOR_ENABLED` off: while it's off, onboarding links don't offer the Connector (`connectorOfferReady`), so an admin connects each pilot site. Send the client the zip (`https://shockwave.leadmaker.agency/downloads/leadmaker-connector.zip`) and the help page; when they've activated it, make a code on their Connections card (it lasts 30 minutes) and send it, or connect together on a call.
5. **After about two weeks**, if the pilot passes: set `WP_CONNECTOR_ENABLED=1` in DigitalOcean (Run Time variable), redeploy, check an onboarding link now offers the Connector, and send the announcement email.

## Pilot (2–3 friendly clients, about 2 weeks)
1. **Pick the sites:** one Yoast site, one Rank Math site, and one on a strict host (WP Engine or Kinsta) or with Wordfence.
2. **Before pilots:** the team installs on internal test sites first (above).
3. **What we watch** (queries below):
   - connect success rate;
   - transport used (REST / rest_route / ajax);
   - RPC error codes;
   - time to connect from onboarding;
   - any front-end issue reported.
4. **Feature flag:** `WP_CONNECTOR_ENABLED` (env, `src/lib/env.server.ts`). Off: the Connections card and On-page SEO are for admins only, and the onboarding doesn't offer the Connector. On: everyone, and the onboarding offers it once a release is published.
5. **The pilot passes when:**
   - every pilot site installed the plugin and connected with only the code and the help page, or the reason is in the playbook;
   - SEO edits and an article showed on the live page as a logged-out visitor;
   - no front-end problem reported, and no plugin error in the sites' PHP logs;
   - the health check kept each site `connected` (no unexplained `needs_attention`).

### Pilot queries (Supabase SQL editor, read-only)

**Connect funnel, last 30 days:** codes made, used, and the median minutes from code to connected.
```sql
select origin, count(*) as codes, count(used_at) as connected,
  round(100.0 * count(used_at) / nullif(count(*), 0)) as pct,
  percentile_cont(0.5) within group (order by extract(epoch from used_at - created_at) / 60)
    filter (where used_at is not null) as median_minutes,
  count(*) filter (where used_at is null and attempts > 0) as failed_tries
from wp_connect_codes
where created_at > now() - interval '30 days'
group by origin;
```

**Sites now:** status, transport, versions, last error.
```sql
select c.name, w.home_url, w.status::text, w.transport::text, w.plugin_version, w.wp_version,
  w.php_version, w.seo_plugin::text, w.page_builder, w.last_error, w.last_seen_at, w.last_checked_at
from wp_connections w join clients c on c.id = w.client_id
where w.status <> 'removed'
order by w.status, c.name;
```

**Changes and their errors, last 30 days** (the error is the message the team saw):
```sql
select kind, status, left(error, 100) as error, count(*), max(created_at) as last
from wp_changes
where created_at > now() - interval '30 days'
group by kind, status, left(error, 100)
order by count(*) desc;
```

**Articles through the Connector, last 30 days:**
```sql
select status::text, left(last_error, 100) as error, count(*)
from content_articles
where wp_connection_id is not null and updated_at > now() - interval '30 days'
group by 1, 2;
```

**Sites on an old plugin version:**
```sql
select c.name, w.plugin_version, (select max(version) from wp_plugin_releases
  where channel = 'stable' and yanked_at is null) as newest
from wp_connections w join clients c on c.id = w.client_id
where w.status <> 'removed';
```
(Compare by eye: `max(version)` is text, fine while versions stay one digit per part.)

## Launch
- The onboarding website step shows the Connector as the **recommended** WordPress option.
- Content: connector sites become the default WordPress destination, and Zernio WordPress stays as a choice.
- **The announcement email** for existing clients: `help/announcement-email.md`.

## Client-facing docs (in the app, linked from the plugin and the onboarding)
Live at `https://shockwave.leadmaker.agency/connector` (`src/app/connector/page.tsx`), one page with anchors `#install`, `#what-we-can-change` and `#firewall`:
- **"Install the LeadMaker Connector":** steps (screenshots to add); WordPress.com plan note; multisite note.
- **"What can LeadMaker change?":**
  - the scopes;
  - the activity log;
  - how to disconnect;
  - privacy: no passwords or user data are shared; content and SEO fields only.
- **"My firewall blocks LeadMaker":**
  - Wordfence: allowlist from Live Traffic (Blocked by Firewall), or Learning Mode for a moment and back;
  - Cloudflare: a WAF skip rule for `/wp-json/lmc/v1/rpc` + `?rest_route=/lmc/v1/rpc` + `admin-ajax.php?action=lmc_rpc`, filtered on the `X-LMC-Connection` header;
  - Sucuri: Allow URL Paths, the REST path.

  There are no fixed IPs on DigitalOcean App Platform. If a client insists on IP allowlisting, we'd add a static egress IP later.

## Team playbook

Shockwave shows these messages on the Connections card, in On-page SEO and on articles. The code is what the plugin or the client returned (`src/lib/wp-connector/client.ts`).

**Calls to a connected site**

| Code | What the team sees | Likely cause | Fix |
|---|---|---|---|
| `blocked` | "A firewall or security plugin … blocked our requests" | WAF (Cloudflare, Sucuri) or a security plugin blocked all three transports | Send the client `https://shockwave.leadmaker.agency/connector#firewall`. Then click **Check** |
| `unreachable` | "The site didn't answer" | Site down, very slow, or a host blocking unknown traffic | Open the site. If it's up, treat as `blocked` |
| `plugin_missing` | "The LeadMaker Connector plugin isn't active on the site" | Deactivated or deleted | Ask the client to activate it, or reinstall from the onboarding link |
| `bad_signature` | "The site rejected our signature" | The site's clock is off by more than 5 minutes, or the site was connected again elsewhere (a copy, staging) | Ask the host to fix the server time; otherwise reconnect |
| `not_connected` | "The plugin isn't connected any more" | Disconnected in WordPress | Reconnect (new code) if the client agrees |
| `scope_disabled` | "The site owner switched this off" | The client turned a switch off | Ask the client, or leave it |
| `forbidden` | "The WordPress user who approved … can no longer do this" | That user lost the administrator role or was deleted | Reconnect, approved by an administrator |
| `unknown_op` | "The plugin is too old for this" | The site has an old plugin version | Client updates (Dashboard → Updates), or turns on auto-updates for it |
| `unsupported` | "LeadMaker can't edit the SEO plugin on this site" / "This All in One SEO version can't be updated" | An SEO plugin we don't support, or an old AIOSEO | Edit by hand, or ask the client to update AIOSEO |
| `conflict` | "Someone changed this page's SEO in WordPress since the last sync" (shows the current values) | Someone edited the post or its SEO fields in WordPress after our last read | Review the current values, then overwrite or keep them |
| `exists` / `live_page` / `loop` / `chain` | Redirect refused | The address is already redirected, is a live page, or the redirect would loop or chain | Pick another target, or use force on a live page only if the page should go |
| `unsafe_url` | "The site's address isn't a public https address" | `http://`, a local or private address | Fix the site's address in WordPress (Settings → General), then reconnect |

**Connecting** (shown to the client in WordPress, from `features/wp-connector/messages.ts`)

| Reason | What the client sees | Fix |
|---|---|---|
| `expired` | "This code has expired or was tried too many times" | Make a new code (codes last 30 minutes) |
| `used` | "This code was already used" | Make a new code |
| `link` | "Your onboarding link is no longer active" | Make a new onboarding link |
| `wrong_site` | "This code was made for …" | The code was made for another address (often `www.` vs not, or staging): make one for this site's address |
| `facts` | "The plugin sent incomplete site details" | Update the plugin, try again |
| `unsafe_site` | "LeadMaker can only connect to a public https website address" | The site must be on https |
| `rate_limited` | "Too many tries. Wait 15 minutes" | Wait |

**Other symptoms**

| Symptom | Likely cause | Fix |
|---|---|---|
| Needs attention: "The LeadMaker Connector plugin was deactivated on the site" | The client deactivated the plugin (event) | Contact the client |
| Needs attention: "A plugin update was refused because its signature didn't match" | The zip on the site didn't match its signature (a broken download, or tampering) | Check the release (`wp_plugin_releases`, Storage). Never re-sign by hand: publish a new version |
| SEO change applied but not visible | A page cache or CDN serves the old page | Check as a logged-out visitor after a minute; purge the host's or CDN's cache (we purge the known cache plugins and the Cloudflare plugin, not a CDN set up outside WordPress) |
| Two of the same SEO tags on a page | Two SEO plugins, or our own tags plus a theme's | Our tags turn off by themselves when an SEO plugin is active; otherwise the client switches off **Print SEO tags** |
| Deactivating the plugin takes ~5 seconds | LeadMaker unreachable from the site, so the event waits for its timeout | Nothing; known issue (doc 11) |

## Code and docs housekeeping
- **`CLAUDE.md` rule (WP Connector):** done (above).
- **`docs/architecture.md`:** "WordPress Connector" section, done.
- **`.env.example`:** `WP_CONNECTOR_SIGNING_KEY` (only where releases are signed), `WP_CONNECTOR_ENABLED`.

## Later (not in v1)
- A WordPress.org-listed edition (no self-updater, opt-in connection).
- A static egress IP, if clients need IP allowlisting.
- A pilot or fleet view in the app (connect funnel, transports, errors, outdated versions), if the queries above stop being enough.
- Page-builder text editing (Elementor JSON, Gutenberg blocks), internal-link suggestions, image alt-text bulk fixes, WooCommerce product SEO, multilingual (WPML/Polylang) SEO fields, Core Web Vitals reports.
