=== LeadMaker Connector ===
Contributors: leadmaker
Tags: seo, meta description, publishing, agency
Requires at least: 6.0
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Connects your site to LeadMaker so your SEO team can update page titles and meta descriptions and publish articles, without sharing your password.

== Description ==

The LeadMaker Connector lets the LeadMaker SEO team work on your site safely:

* Check your pages and posts for SEO problems.
* Update SEO titles, meta descriptions and other SEO settings. Works with Yoast SEO, Rank Math, All in One SEO, SEOPress and The SEO Framework, or on its own.
* Publish blog articles with their images, categories and SEO settings.
* Manage redirects and business details for search engines.

You stay in control:

* You choose what LeadMaker can do, and can switch anything off.
* Every change is listed in the activity log.
* You can disconnect at any time.
* LeadMaker never needs your password.

== Installation ==

1. Download the plugin zip from your LeadMaker onboarding page.
2. In WordPress, go to Plugins → Add New Plugin → Upload Plugin.
3. Choose the zip file, click Install Now, then Activate.
4. Open LeadMaker in the left menu and paste your connection code, or use the Connect button on your onboarding page.

== Frequently Asked Questions ==

= I don't see "Upload Plugin" =

You need to be an Administrator. Some hosts and WordPress.com plans also block plugin uploads; ask your web developer or host, or invite LeadMaker as a user instead.

= Does the plugin slow down my site? =

No. It adds nothing to your pages unless you turn on business details for search engines or the site has no SEO plugin.

= What does LeadMaker see? =

Your pages, posts and their SEO settings. Never visitor data, user accounts or passwords.

= How is the plugin updated? =

Updates appear on Dashboard → Updates like any other plugin. They come from LeadMaker, and the plugin only installs a file that carries LeadMaker's signature.

= LeadMaker says my firewall blocks it =

Some firewalls and security plugins block requests they don't recognise. The steps for Wordfence, Cloudflare, Sucuri and others are at https://shockwave.leadmaker.agency/connector#firewall

= How do I disconnect? =

Open LeadMaker in the left menu and click Disconnect, or deactivate the plugin.

== Privacy ==

The plugin is updated from LeadMaker, not WordPress.org: it asks LeadMaker whether a newer version exists, sending only its own version and the WordPress and PHP versions (not your site's address). Every update is checked against LeadMaker's signature before it is installed.

Nothing else is sent anywhere until an administrator connects the site. Once connected, the plugin shares post and page content, SEO settings, and basic site facts (WordPress, PHP and plugin versions, the active SEO plugin) with LeadMaker (https://leadmaker.agency). It does not share visitor data, user email addresses or passwords.

== Changelog ==

= 1.1.0 =
* LeadMaker can publish blog articles: posts with their images, categories, tags and SEO settings. Pages are never changed.
* Redirects: send visitors from old addresses to new ones. With the Redirection plugin, they show in its "LeadMaker" group.
* Business details for search engines (LocalBusiness schema) on your home page.
* After a redirect or business-details change, the whole page cache is cleared (LiteSpeed Cache, WP Rocket, W3 Total Cache, WP Super Cache, SiteGround Optimizer, WP Fastest Cache), so visitors see it straight away.
* Faster: the plugin no longer runs any database query while your pages are shown to visitors.

= 1.0.0 =
* First release.
* Connect with a code or one click, choose what LeadMaker can do, and see every change in the activity log.
* LeadMaker can read your pages and posts and update SEO titles, meta descriptions, focus keywords, canonical addresses and noindex (Yoast SEO, Rank Math, All in One SEO, SEOPress, The SEO Framework, or no SEO plugin).
* Signed updates from LeadMaker.
