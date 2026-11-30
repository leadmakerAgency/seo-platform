-- 0069 · WordPress Connector: enum values (docs/plans/wp-connector/03-connection-and-auth.md)
-- Own migration: new enum values can't be used in the transaction that adds them.
-- website_access_status 'connected' and notification_kind 'site_connection_problem' already
-- exist (0064, Git sites) and are reused for connector sites.

create type public.wp_connection_status as enum ('connected', 'needs_attention', 'removed');
create type public.wp_seo_plugin as enum ('yoast', 'rankmath', 'aioseo', 'seopress', 'tsf', 'none', 'other');
create type public.wp_transport as enum ('rest', 'rest_route', 'ajax');

-- Content destination for articles published through the plugin (used from phase 7).
alter type public.content_site_kind add value if not exists 'wp_connector';
