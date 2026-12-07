# WP Connector · 01 · Overview

## Why

Zernio's Blogs API can't set SEO plugin fields or categories, and it can't read or edit existing pages. Today the team pastes SEO fields into Yoast by hand, or asks clients to invite `websites@leadmaker.agency` as an admin.

The **LeadMaker Connector** plugin gives Shockwave safe, scoped and logged access to a client's WordPress: install, activate, connect with one click.

## Decisions

| Topic | Decision |
|---|---|
| Name | **LeadMaker Connector**: slug `leadmaker-connector`, prefix `lmc_`, namespace `LeadMaker\Connector`, REST namespace `lmc/v1`, text domain `leadmaker-connector` |
| v1 scope | Inventory + site health; SEO fields (title, meta, focus keyword, canonical, noindex) on any SEO plugin; publishing Content articles (SEO fields, categories, tags, featured and inline images); redirects; LocalBusiness schema. **No page-builder text edits** |
| Distribution | Private: the zip downloads from Shockwave. Self-hosted updates, **Ed25519-signed** and verified before install |
| Connecting | One-click from the onboarding link or Connections (a one-time code in the wp-admin URL, then **Approve**), or paste the code |
| Auth | Per-site 256-bit secret (Vault on our side, a non-autoloaded option on theirs); HMAC-SHA256 signed requests with timestamp + nonce |
| Runs as | The WP admin who approved (capabilities, revisions and authorship apply) |
| Support | WordPress 6.0+, PHP 7.4–8.5, single site and multisite (each site connects separately) |
| License | GPLv2 or later (required for WordPress plugins) |
| Brand | Client-facing "LeadMaker"; the team app is Shockwave |

## Architecture

```
Shockwave                                              Client WordPress (LeadMaker Connector)
Onboarding/Connections ── connect code (one-time) ──►  wp-admin › LeadMaker › Approve
   /api/wp/connect      ◄── code + site facts ───────  (manage_options + nonce)
   Vault: site secret   ── {connection_id, secret} ─►  option lmc_secret (autoload=no)
src/lib/wp-connector    ── signed RPC (HMAC) ───────►  /wp-json/lmc/v1/rpc → ?rest_route → admin-ajax
   /api/wp/events       ◄── signed events ───────────  deactivated · disconnected · uninstall
   cron (5 min)            due articles · inventory sync · daily health
   /api/wp/plugin/*     ── update info + signed zip ►  WP update screen → signature check → install
```

## Where things live

- **The plugin:** `wordpress-plugin/leadmaker-connector/` (PHP, in this repo).
- **Shared tooling:** `wordpress-plugin/composer.json` (dev only: PHPCS, WPCS, PHPCompatibilityWP, PHPUnit polyfills), `wordpress-plugin/bin/` (build, sign, release), `wordpress-plugin/tests/`.
- **Shockwave:**
  - `src/lib/wp-connector/` (signer, client, transports);
  - `src/features/wp-connector/` (server, actions, queries, components);
  - `src/app/api/wp/*`;
  - `src/app/downloads/leadmaker-connector.zip/route.ts`;
  - the new client page `src/app/(app)/clients/[clientSlug]/on-page-seo/`.
- **Database:** migrations `0069`+.

## Phases

| # | Doc | Ends with |
|---|---|---|
| 0 | `00-research.md` | Live checks closed |
| 1 | `01-overview.md` (this) | — |
| 2 | `02-plugin-skeleton.md` | A clean, PCP-passing zip that installs on WP 6.0 → 7.x / PHP 7.4 → 8.5 |
| 3 | `03-connection-and-auth.md` | A test site connects (one-click and code); signed RPC both ways |
| 4 | `04-site-and-inventory.md` | Site health + page inventory in Shockwave |
| 5 | `05-seo-adapters.md` | SEO edits land on every supported SEO plugin, with history and Undo |
| 6 | `06-on-page-seo-ui.md` | The On-page SEO page (table, issues, bulk edit, AI suggestions) |
| 7 | `07-publishing.md` | Content articles publish through the plugin |
| 8 | `08-redirects-schema.md` | Redirects and LocalBusiness schema |
| 9 | `09-onboarding.md` | Clients install and connect from the onboarding link |
| 10 | `10-releases-updates.md` | Signed self-hosted updates |
| 11 | `11-testing-qa.md` | The full compatibility matrix green |
| 12 | `12-rollout.md` | Pilot, then everyone; support docs |

**Recommended order:** 2 → 3 → 4 → 5 → 10 (so the very first client installs can already update) → 9 → 6 → 7 → 8 → 11 → 12.

## Glossary

- **Connection:** one WordPress site linked to one Shockwave client (`wp_connections`).
- **Connect code:** a one-time `LMC-XXXX-XXXX` code, valid 30 minutes, that ties an install to a client.
- **Operation (op):** one allowlisted action the plugin performs (for example `seo.update`).
- **Scope:** a group of operations the client can switch off in the plugin (`content.read`, `seo.write`, `posts.write`, `redirects.write`, `schema.write`).
- **Adapter:** the code that reads and writes SEO fields for one SEO plugin.
