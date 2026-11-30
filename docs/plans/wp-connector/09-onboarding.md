# WP Connector · 09 · Onboarding link

**Goal:** a client on WordPress installs and connects the plugin from their onboarding link in about 2 minutes, without ever sharing a password.

## Website step (`src/features/onboarding/components/wizard/website-step.tsx`)

When the platform is **WordPress**, the access section becomes two choices.

### Install the LeadMaker Connector (recommended, about 2 minutes)
A new component, `wp-connector-access.tsx`:
1. **Download the plugin:** a button to `/downloads/leadmaker-connector.zip` (always the latest stable signed release).
2. **Install it:** "In WordPress, go to **Plugins → Add New Plugin → Upload Plugin**, choose the file, click **Install Now**, then **Activate**." Collapsible help covers: "I don't see Upload Plugin" (the user isn't an administrator, or the host blocks uploads; ask your web developer), WordPress.com Business plans, and multisite.
3. **Connect:**
   - the website address field (prefilled from the business step or `onboarding_website.url`), then **Connect my WordPress**;
   - this calls `onboarding_create_wp_connect_code` and opens `https://{site}/wp-admin/admin.php?page=leadmaker-connector&lmc_code=…` in a new tab;
   - fallback: "Or copy this code: `LMC-7F3K-Q9XP`" with a copy button, plus "In WordPress open **LeadMaker** in the left menu and paste it";
   - the code is valid 30 minutes; a new one is made on demand.
4. **Live status:** polls `onboarding_wp_status(token)` every 3 seconds while the tab is open:
   - "Waiting for your site…" → "**Connected to {site} ✓**" (toast).
   - The step counts as done.

### Invite us instead (the current path, kept)
Add `seo@leadmaker.agency` as an Administrator (the existing instructions).

Plus "Later / I need help", as today.

## Database

- `onboarding_wp_status(p_token)` → `{status, site, connected_at}` (no secrets).
- `private.onboarding_refresh`: the website step is **done** when the platform is `wordpress` and a `wp_connections` row is `connected`, or `access_status in (invited_us, login_in_vault)`, as today.
- `website_access_status` gains `plugin_connected` (set by `wp_finish_connect` for onboarding codes).

## Team side

- **The onboarding review page** shows "WordPress: LeadMaker Connector connected · {site} · Yoast SEO · plugin 1.0.0", or "not installed yet".
- **Connections:** the connector card shows the site the client connected.
- **Bell:** "{Client} connected their WordPress site".

## Download route

`src/app/downloads/leadmaker-connector.zip/route.ts` (public):
- redirects (302) to the **latest stable** release's signed Storage URL (short-lived) or streams the file;
- headers `Content-Disposition: attachment; filename="leadmaker-connector.zip"`, `Cache-Control: no-store`;
- logs anonymous download counts per day (no IPs stored).

## Checks
- [ ] **Rolled-back SQL:** an onboarding code connects → website step done; a revoked link can't create codes; `onboarding_wp_status` shows no secrets.
- [ ] **Browser:** the wizard step at 375 px and in dark mode; download, then the one-click link opens wp-admin; status turns "Connected" without a reload.
- [ ] **Live:** a fresh WordPress (Playground or a real host) goes from install to connected using only the onboarding link.
