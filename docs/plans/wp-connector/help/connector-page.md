# Draft: the help page at leadmaker.agency/connector

> **For the team, not the client (remove before publishing).**
> - The plugin links here from its settings page ("How the LeadMaker Connector works"), from
>   WordPress's "View details" window, and from its Plugin URI. Until the page exists, those links
>   are a 404.
> - One page with three sections, so the single address the plugin links to answers everything.
>   Anchors: `#install`, `#what-we-can-change`, `#firewall`.
> - Before publishing: add screenshots (marked 📷) from a real install, and check every menu path
>   below against the current Wordfence, Cloudflare and Sucuri screens. Menus move between versions.
> - Wording matches the plugin and the onboarding page. If one changes, change the other.

---

# The LeadMaker Connector

The LeadMaker Connector is a small WordPress plugin that lets LeadMaker work on your website's SEO
and publish your blog articles, without you sharing a password or adding us as a user.

- **Two minutes to install.** Upload, activate, approve.
- **You stay in control.** Choose what LeadMaker can do, see every change, disconnect in one click.
- **Safe.** Every request from LeadMaker is signed and checked by the plugin. Updates are signed too,
  and your site refuses any update we didn't sign.

## Install the LeadMaker Connector {#install}

**You need:** a WordPress administrator login. WordPress 6.0 or newer and PHP 7.4 or newer (almost
every host today).

1. **Download the plugin.** Use the **Download** button on your LeadMaker onboarding page, or the
   link your account manager sent you. You get `leadmaker-connector.zip`. Keep it as a .zip: you
   don't need to open it.
2. **Install it.** In your WordPress dashboard go to **Plugins → Add New Plugin → Upload Plugin**,
   choose the file, click **Install Now**, then **Activate Plugin**. 📷
3. **Connect your site.** On your onboarding page, enter your website address and click
   **Connect my WordPress**. Your WordPress opens (log in if it asks) and shows
   "Connect this site to LeadMaker for *your business*?". Check the code matches, then click
   **Approve**. 📷

   No onboarding page? In WordPress, open **LeadMaker** in the left menu and paste the connection
   code your account manager gave you (it looks like `LMC-XXXX-XXXX`). Codes work for 30 minutes;
   ask for a new one if yours has expired.

That's it. The **LeadMaker** page in your dashboard now says "This site is connected to LeadMaker".

**Good to know**
- **Updates** show up in **Dashboard → Updates** like any other plugin's. You can switch on
  automatic updates for it on the Plugins page.
- **WordPress.com:** the Personal and Premium plans don't allow uploading plugins. On those plans,
  invite us as a user instead (your account manager will explain), or upgrade to a plan that allows
  plugins.
- **Multisite networks:** the plugin can be activated for the whole network, but each site is
  connected on its own: repeat step 3 on every site you want us to work on.
- **Page builders** (Elementor, Divi, Beaver Builder, WPBakery, Bricks…): the Connector works with
  them. We change SEO settings and blog posts only; your designed pages are never edited.

## What can LeadMaker change? {#what-we-can-change}

Open **LeadMaker** in your WordPress menu. Under **What LeadMaker can do** you can switch off
anything you don't want: 📷

| Switch | What it allows |
|---|---|
| **Read your pages and posts** | Titles, addresses, text and SEO settings, so we can check them for problems. Nothing is changed. |
| **Update SEO titles and meta descriptions** | Works with Yoast SEO, Rank Math, All in One SEO, SEOPress and The SEO Framework, or on its own. |
| **Publish blog articles** | Create and update blog posts with their images, categories and SEO settings. Pages are never changed. |
| **Manage redirects** | Send visitors from old addresses to new ones, so links keep working. With the Redirection plugin, they show in its "LeadMaker" group. |
| **Add business details for search engines** | Your business name, address and opening hours as structured data (LocalBusiness schema). Switching this off also removes it from your pages. |

When something is switched off, the plugin refuses it and LeadMaker sees that it's off. Switch it
back on whenever you like.

**What LeadMaker never does**
- See or change passwords, user accounts, other plugins, your theme, or your site's settings.
- Edit your pages' design or text (pages built with a page builder included).
- Read anything about your visitors or customers.
- Run code on your site. The plugin only does the jobs in the table above.

**The activity log.** Every change LeadMaker makes is listed at the bottom of the LeadMaker page:
when, which WordPress user it ran as, and what changed, with the value before and after. Changes
run as the administrator who approved the connection, so WordPress keeps its usual revisions of
your posts.

**Disconnecting.** Click **Disconnect** on the LeadMaker page. From that moment LeadMaker can't
read or change anything, and we're told the site was disconnected. Deactivating the plugin stops
everything too; deleting it removes all its settings and its log.

**Privacy.** Nothing about your site is sent until you connect (before that, the plugin only asks
LeadMaker whether there's a new version of itself). Once connected, it shares your pages, posts,
SEO settings and basic facts (WordPress, PHP and plugin versions, the SEO plugin you use). It never
shares visitor data, user email addresses or passwords.

## My firewall blocks LeadMaker {#firewall}

Some security plugins and firewalls block requests they don't recognise. If your account manager
says LeadMaker can't reach your site, allow LeadMaker's requests as below. They are always signed
and always go to one of these three addresses on your site:

- `/wp-json/lmc/v1/rpc`
- `/?rest_route=/lmc/v1/rpc`
- `/wp-admin/admin-ajax.php?action=lmc_rpc`

Every request carries an `X-LMC-Connection` header. LeadMaker tries the three addresses in that
order, so allowing just one of them is enough. The first is best.

If WordPress lives in a folder (for example `example.com/blog/`), put the folder in front:
`/blog/wp-json/lmc/v1/rpc`.

### Wordfence

With its standard settings Wordfence lets LeadMaker through. If it blocked us:

1. Go to **Wordfence → Tools → Live Traffic** and find the blocked request to `lmc/v1/rpc`
   or `action=lmc_rpc`.
2. Click **Add Param to Firewall Allowlist** on it. 📷

Or: go to **Wordfence → Firewall → Manage Firewall**, set the firewall to **Learning Mode**, ask
your account manager to click **Check** on your site in LeadMaker, then set the firewall back to
**Enabled and Protecting**. Wordfence remembers our requests as safe.

### Cloudflare

Add a rule that lets LeadMaker's requests skip the firewall:

1. In Cloudflare, open your site, then **Security → WAF → Custom rules → Create rule**. 📷
2. Name it "LeadMaker Connector" and click **Edit expression**. Paste:

   ```
   (http.request.uri.path eq "/wp-json/lmc/v1/rpc"
     or any(http.request.uri.args["rest_route"][*] eq "/lmc/v1/rpc")
     or (http.request.uri.path eq "/wp-admin/admin-ajax.php"
         and any(http.request.uri.args["action"][*] eq "lmc_rpc")))
   and len(http.request.headers["x-lmc-connection"]) > 0
   ```

3. Under **Then take action** choose **Skip**, and tick **All remaining custom rules**, **All
   managed rules**, **All Super Bot Fight Mode rules** and **All rate limiting rules**.
4. Click **Deploy**, then drag the rule to the top of the list.

The free plan's **Bot Fight Mode** can't be skipped by a rule. If it's on and LeadMaker is still
blocked, turn it off (**Security → Bots**).

### Sucuri Firewall

In the Sucuri dashboard, open **Settings → Access Control → Allowlist URL Paths**, add
`/wp-json/lmc/v1/rpc`, and save. 📷

### Other security plugins

Solid Security, All-In-One Security, "Disable REST API" and similar plugins can limit the WordPress
REST API to logged-in users. LeadMaker then uses the admin-ajax address automatically, so usually
nothing is needed. If your plugin has a list of allowed REST routes, add `lmc/v1`.

### Allowing by IP address

LeadMaker doesn't send from fixed IP addresses, so an IP allowlist can't be used. Use one of the
rules above.

Still stuck? Reply to your account manager with a screenshot of the block, and we'll help.
