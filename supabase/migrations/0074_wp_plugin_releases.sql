-- 0074 · WordPress Connector: plugin releases (docs/plans/wp-connector/10-releases-updates.md)
-- Every published version of the LeadMaker Connector plugin: where its zip is, its SHA-384 and
-- its Ed25519 signature. The plugin on a client's site asks /api/wp/plugin/info for the newest
-- one, downloads the zip from /api/wp/plugin/download and installs it only when the signature
-- matches the public key built into the plugin.
--
-- Rows are written by the release tool (wordpress-plugin/bin/release.mjs) with the service
-- role. The private signing key never comes near the database or the web host: a row holds
-- only the signature.

create table public.wp_plugin_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null unique check (version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$'),
  channel text not null default 'stable' check (channel in ('stable', 'beta')),
  -- Path inside the private "plugin-releases" bucket.
  zip_path text not null check (zip_path ~ '^leadmaker-connector/[0-9.]+/leadmaker-connector\.zip$'),
  size_bytes integer not null check (size_bytes between 1 and 20971520),
  sha384 text not null check (sha384 ~ '^[0-9a-f]{96}$'),
  signature text not null check (signature ~ '^[0-9a-f]{128}$'),
  requires_wp text not null check (requires_wp ~ '^[0-9]+(\.[0-9]+){0,2}$'),
  requires_php text not null check (requires_php ~ '^[0-9]+(\.[0-9]+){0,2}$'),
  tested_wp text check (tested_wp is null or tested_wp ~ '^[0-9]+(\.[0-9]+){0,2}$'),
  changelog text not null default '' check (char_length(changelog) <= 5000),
  released_at timestamptz not null default now(),
  -- A release pulled back after a problem: no longer offered or downloadable.
  yanked_at timestamptz
);
comment on table public.wp_plugin_releases is
  'Published versions of the LeadMaker Connector WordPress plugin, with the hash and signature sites verify before updating.';

create index wp_plugin_releases_channel_idx on public.wp_plugin_releases (channel, released_at desc);

alter table public.wp_plugin_releases enable row level security;

create policy "Team sees plugin releases"
  on public.wp_plugin_releases for select to authenticated
  using ((select private.is_team_member()));

revoke all on public.wp_plugin_releases from anon;
revoke insert, update, delete on public.wp_plugin_releases from authenticated;

-- The zips. Private, and no policies: only the server (service role) reads and writes it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plugin-releases', 'plugin-releases', false, 20971520, array['application/zip'])
on conflict (id) do nothing;
