-- 0070 · WordPress Connector: connections, one-time codes, rate limits, functions
-- Applied as 0070_wp_connector, then 0070_wp_connector_fix_attempts (a code with 5 wrong-site tries
-- is refused even inside the same transaction).
-- (docs/plans/wp-connector/03-connection-and-auth.md)
--
-- A connector site is a client's WordPress with the LeadMaker Connector plugin. The team (or the
-- client, from the onboarding link) makes a one-time code tied to the site's address; an admin
-- approves it in wp-admin; the plugin calls /api/wp/connect, which calls wp_finish_connect. That
-- returns a per-site secret (32 random bytes, hex) once: it lives in Vault here and in a
-- non-autoloaded option on the site, and signs every request both ways (HMAC-SHA256).

-- ===========================================================================
-- Tables
-- ===========================================================================

create table public.wp_connections (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  home_url text not null check (home_url ~ '^https?://[^\s]+$' and char_length(home_url) <= 300),
  site_url text check (site_url is null or (site_url ~ '^https?://[^\s]+$' and char_length(site_url) <= 300)),
  rest_url text check (rest_url is null or (rest_url ~ '^https?://[^\s]+$' and char_length(rest_url) <= 400)),
  ajax_url text check (ajax_url is null or (ajax_url ~ '^https?://[^\s]+$' and char_length(ajax_url) <= 400)),
  site_key text not null check (site_key ~ '^[a-f0-9]{32}$'),
  wp_user_id bigint check (wp_user_id is null or wp_user_id > 0),
  wp_user_login text check (wp_user_login is null or char_length(wp_user_login) <= 100),
  plugin_version text check (plugin_version is null or plugin_version ~ '^[0-9][0-9A-Za-z.+-]{0,30}$'),
  wp_version text check (wp_version is null or char_length(wp_version) <= 40),
  php_version text check (php_version is null or char_length(php_version) <= 40),
  seo_plugin public.wp_seo_plugin not null default 'none',
  seo_plugin_version text check (seo_plugin_version is null or char_length(seo_plugin_version) <= 40),
  page_builder text check (page_builder is null or page_builder ~ '^[a-z0-9_-]{1,40}$'),
  is_multisite boolean not null default false,
  permalinks_pretty boolean not null default true,
  scopes text[] not null default '{}' check (cardinality(scopes) <= 20),
  transport public.wp_transport,
  status public.wp_connection_status not null default 'connected',
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  last_seen_at timestamptz,
  last_checked_at timestamptz,
  detected jsonb not null default '{}' check (jsonb_typeof(detected) = 'object' and octet_length(detected::text) <= 100000),
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.wp_connections is
  'WordPress sites with the LeadMaker Connector plugin: SEO edits and publishing through signed requests.';

create unique index wp_connections_client_home_idx on public.wp_connections (client_id, lower(home_url))
  where status <> 'removed';
create index wp_connections_client_idx on public.wp_connections (client_id);
create index wp_connections_site_key_idx on public.wp_connections (site_key) where status <> 'removed';
create index wp_connections_status_idx on public.wp_connections (status, last_checked_at);
create index wp_connections_created_by_idx on public.wp_connections (created_by);

-- Vault reference, in its own table with no policies (as git_connection_secrets).
create table public.wp_connection_secrets (
  connection_id uuid primary key references public.wp_connections (id) on delete cascade,
  secret_id uuid not null,
  updated_at timestamptz not null default now()
);
comment on table public.wp_connection_secrets is 'Vault id of a connector site''s signing secret. Never readable by team roles.';

-- One-time connect codes, LMC-XXXX-XXXX (Crockford base32, 40 bits). Only the sha256 is kept.
-- expected_host ties the code to the site it was made for: a guessed code can't connect another site.
create table public.wp_connect_codes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  origin text not null check (origin in ('team', 'onboarding')),
  onboarding_link_id uuid references public.onboarding_links (id) on delete cascade,
  site_url text not null check (site_url ~ '^https?://[^/\s]+$' and char_length(site_url) <= 300),
  expected_host text not null check (expected_host ~ '^[a-z0-9.-]{1,253}(:[0-9]{1,5})?$'),
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  used_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  connection_id uuid references public.wp_connections (id) on delete set null,
  check (origin <> 'onboarding' or onboarding_link_id is not null)
);
comment on table public.wp_connect_codes is 'One-time codes that connect a WordPress site (team or onboarding link).';
create index wp_connect_codes_client_idx on public.wp_connect_codes (client_id, created_at desc);
create index wp_connect_codes_link_idx on public.wp_connect_codes (onboarding_link_id) where onboarding_link_id is not null;
create index wp_connect_codes_created_by_idx on public.wp_connect_codes (created_by);
create index wp_connect_codes_connection_idx on public.wp_connect_codes (connection_id) where connection_id is not null;

-- Fixed-window counters for the public machine endpoints. Keys are hashed by the server
-- (sha256 of route + IP), so no IP address is stored.
create table private.rate_limits (
  key text not null check (key ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

alter table public.wp_connections enable row level security;
alter table public.wp_connection_secrets enable row level security;
alter table public.wp_connect_codes enable row level security;

create policy "Team sees connector sites of clients they can see"
  on public.wp_connections for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));

revoke all on public.wp_connections, public.wp_connection_secrets, public.wp_connect_codes from anon;
revoke insert, update, delete on public.wp_connections from authenticated;
revoke all on public.wp_connection_secrets, public.wp_connect_codes from authenticated;
revoke all on private.rate_limits from public, anon, authenticated;

-- ===========================================================================
-- Helpers
-- ===========================================================================

-- "lmc7f3kq9xp", "LMC-7F3K-Q9XP", " 7f3k q9xp " → "LMC-7F3K-Q9XP"; anything else → null.
create or replace function private.wp_normalize_code(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when c ~ '^[0-9A-HJKMNP-TV-Z]{8}$' then 'LMC-' || substr(c, 1, 4) || '-' || substr(c, 5, 4) end
  from (
    select case when char_length(x) = 11 and left(x, 3) = 'LMC' then substr(x, 4) else x end as c
    from (select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')) as x) a
  ) b
$$;

-- "https://www.Example.com/blog" → "example.com" (port kept). Null when it isn't an http(s) URL.
create or replace function private.wp_host(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(lower(substring(coalesce(p_url, '') from '^https?://([^/?#\s@]+)')), '^www\.', ''), '')
$$;

create or replace function private.wp_code_hash(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(p_code, 'sha256'), 'hex')
$$;

-- A new code for a client. Returned once; only its hash is stored.
create or replace function private.wp_new_code(p_client_id uuid, p_origin text, p_link_id uuid, p_site_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alpha constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_site text := rtrim(btrim(coalesce(p_site_url, '')), '/');
  v_host text;
  v_bytes bytea;
  v_core text;
  v_code text;
  v_expires timestamptz;
begin
  if v_site !~* '^https?://[a-z0-9.-]+(:[0-9]{1,5})?$' or char_length(v_site) > 300 then
    raise exception 'Enter the website address, like https://example.com.' using errcode = '22023';
  end if;
  v_site := lower(v_site);
  v_host := private.wp_host(v_site);
  if (select count(*) from public.wp_connect_codes
      where client_id = p_client_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many connection codes. Wait a few minutes and try again.' using errcode = 'P0001';
  end if;

  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_core := '';
    for i in 0..7 loop
      -- 256 is a multiple of 32, so every character is equally likely.
      v_core := v_core || substr(v_alpha, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    v_code := 'LMC-' || substr(v_core, 1, 4) || '-' || substr(v_core, 5, 4);
    exit when not exists (select 1 from public.wp_connect_codes where code_hash = private.wp_code_hash(v_code));
  end loop;

  insert into public.wp_connect_codes (client_id, code_hash, origin, onboarding_link_id, site_url, expected_host, created_by)
  values (p_client_id, private.wp_code_hash(v_code), p_origin, p_link_id, v_site, v_host, private.current_member_or_null())
  returning expires_at into v_expires;

  return jsonb_build_object('code', v_code, 'expires_at', v_expires, 'site_url', v_site);
end;
$$;

-- ===========================================================================
-- Team
-- ===========================================================================

create or replace function public.create_wp_connect_code(p_client_id uuid, p_site_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_site_manager(p_client_id);
  return private.wp_new_code(p_client_id, 'team', null, p_site_url);
end;
$$;

-- Stops using the site. The server first asks the plugin to forget its secret (best effort).
create or replace function public.remove_wp_connection(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.wp_connections;
begin
  select * into c from public.wp_connections where id = p_id for update;
  if not found or c.status = 'removed' then raise exception 'Unknown site.' using errcode = 'P0001'; end if;
  perform private.require_site_manager(c.client_id);
  perform private.wp_remove(p_id);
  perform private.log_connection_activity(c.client_id, 'connection.wp_removed',
    jsonb_build_object('site', private.wp_host(c.home_url)));
end;
$$;

-- Status removed + the Vault secret deleted (shared by the team function and site events).
create or replace function private.wp_remove(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret uuid;
begin
  update public.wp_connections set status = 'removed', last_error = null, updated_at = now() where id = p_id;
  delete from public.wp_connection_secrets where connection_id = p_id returning secret_id into v_secret;
  if v_secret is not null then delete from vault.secrets where id = v_secret; end if;
end;
$$;

-- ===========================================================================
-- Onboarding link (anon, checked by the link token)
-- ===========================================================================

create or replace function public.onboarding_create_wp_connect_code(p_token text, p_site_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid uuid := private.onboarding_client(p_token, true);
  v_link uuid;
  r jsonb;
begin
  if cid is null then raise exception 'This link isn''t active.' using errcode = '42501'; end if;
  perform private.onboarding_writable(cid);
  select id into v_link from public.onboarding_links where token = p_token;
  r := private.wp_new_code(cid, 'onboarding', v_link, p_site_url);
  insert into public.onboarding_website (client_id, platform, url) values (cid, 'wordpress', r->>'site_url')
  on conflict (client_id) do update set platform = 'wordpress', url = coalesce(public.onboarding_website.url, excluded.url),
    updated_at = now();
  perform private.onboarding_refresh(cid, true);
  return r;
end;
$$;

-- What the website step shows (no secrets).
create or replace function public.onboarding_wp_status(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('status', w.status, 'site', private.wp_host(w.home_url), 'connected_at', w.created_at,
      'seo_plugin', w.seo_plugin, 'plugin_version', w.plugin_version)
    from public.wp_connections w
    where w.client_id = private.onboarding_client(p_token, false) and w.status <> 'removed'
    order by (w.status = 'connected') desc, w.updated_at desc
    limit 1
  ), '{}'::jsonb)
$$;

-- ===========================================================================
-- Server (service role)
-- ===========================================================================

-- Counts a hit; false when the key is over its limit in the current window.
create or replace function public.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1));
  v_hits integer;
begin
  insert into private.rate_limits as r (key, window_start, hits) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  if random() < 0.02 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end;
$$;

-- What the plugin shows before the admin approves. Doesn't use the code up.
create or replace function public.wp_connect_preview(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := private.wp_normalize_code(p_code);
  c public.wp_connect_codes;
begin
  if v_code is null then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  select * into c from public.wp_connect_codes where code_hash = private.wp_code_hash(v_code);
  if not found then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if c.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'used'); end if;
  if c.expires_at < now() or c.attempts >= 5 then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  return jsonb_build_object('ok', true, 'client_name', (select name from public.clients where id = c.client_id),
    'site', c.expected_host);
end;
$$;

-- Uses the code and saves the connection. p (from the plugin): site_key, home_url, site_url,
-- rest_url, ajax_url, wp_version, php_version, plugin_version, seo_plugin {slug, version},
-- page_builder, multisite, permalinks_pretty, scopes[], user {id, login}, detected {}.
-- Returns the secret once.
create or replace function public.wp_finish_connect(p_code text, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := private.wp_normalize_code(p_code);
  c public.wp_connect_codes;
  v_home text := rtrim(btrim(coalesce(p->>'home_url', '')), '/');
  v_key text := lower(btrim(coalesce(p->>'site_key', '')));
  v_seo text := lower(coalesce(p->'seo_plugin'->>'slug', 'none'));
  v_builder text := nullif(lower(btrim(coalesce(p->>'page_builder', ''))), '');
  v_scopes text[];
  v_id uuid;
  v_secret text := encode(extensions.gen_random_bytes(32), 'hex');
  v_secret_id uuid;
  old record;
begin
  if v_code is null then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  select * into c from public.wp_connect_codes where code_hash = private.wp_code_hash(v_code) for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if c.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'used'); end if;
  if c.expires_at < now() or c.attempts >= 5 then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if c.origin = 'onboarding' and not exists (
    select 1 from public.onboarding_links where id = c.onboarding_link_id and status = 'active' and expires_at > now()
  ) then
    return jsonb_build_object('ok', false, 'reason', 'link');
  end if;
  if v_home !~ '^https?://[^\s]+$' or char_length(v_home) > 300 or v_key !~ '^[a-f0-9]{32}$' then
    return jsonb_build_object('ok', false, 'reason', 'facts');
  end if;
  -- The code only works for the site it was made for (www or not). Five wrong sites and it's gone.
  if c.expected_host not in (private.wp_host(v_home), coalesce(private.wp_host(p->>'site_url'), '')) then
    update public.wp_connect_codes set attempts = attempts + 1,
      expires_at = case when attempts + 1 >= 5 then now() else expires_at end
    where id = c.id;
    return jsonb_build_object('ok', false, 'reason', 'wrong_site', 'expected', c.expected_host);
  end if;

  if v_seo not in ('yoast', 'rankmath', 'aioseo', 'seopress', 'tsf', 'none') then v_seo := 'other'; end if;
  if v_builder is not null and v_builder !~ '^[a-z0-9_-]{1,40}$' then v_builder := 'other'; end if;
  select coalesce(array_agg(s), '{}') into v_scopes
  from jsonb_array_elements_text(case when jsonb_typeof(p->'scopes') = 'array' then p->'scopes' else '[]' end) s
  where s in ('content.read', 'seo.write', 'posts.write', 'redirects.write', 'schema.write');

  -- One site, one connection: the plugin keeps a single secret, so an older connection of this
  -- site (another client, or another address) stops working now.
  for old in
    select id, client_id, home_url from public.wp_connections
    where site_key = v_key and status <> 'removed' and not (client_id = c.client_id and lower(home_url) = lower(v_home))
  loop
    perform private.wp_remove(old.id);
    perform private.log_connection_activity(old.client_id, 'connection.wp_removed',
      jsonb_build_object('site', private.wp_host(old.home_url), 'reason', 'reconnected'));
  end loop;

  select id into v_id from public.wp_connections
    where client_id = c.client_id and lower(home_url) = lower(v_home) and status <> 'removed'
    for update;

  if v_id is null then
    insert into public.wp_connections (client_id, home_url, site_key, created_by)
    values (c.client_id, v_home, v_key, c.created_by)
    returning id into v_id;
  end if;

  update public.wp_connections set
    home_url = v_home,
    site_url = case when rtrim(p->>'site_url', '/') ~ '^https?://[^\s]+$' and char_length(p->>'site_url') <= 300
                    then rtrim(p->>'site_url', '/') end,
    rest_url = case when p->>'rest_url' ~ '^https?://[^\s]+$' and char_length(p->>'rest_url') <= 400 then p->>'rest_url' end,
    ajax_url = case when p->>'ajax_url' ~ '^https?://[^\s]+$' and char_length(p->>'ajax_url') <= 400 then p->>'ajax_url' end,
    site_key = v_key,
    wp_user_id = case when p->'user'->>'id' ~ '^[1-9][0-9]{0,17}$' then (p->'user'->>'id')::bigint end,
    wp_user_login = left(nullif(p->'user'->>'login', ''), 100),
    plugin_version = case when p->>'plugin_version' ~ '^[0-9][0-9A-Za-z.+-]{0,30}$' then p->>'plugin_version' end,
    wp_version = left(nullif(p->>'wp_version', ''), 40),
    php_version = left(nullif(p->>'php_version', ''), 40),
    seo_plugin = v_seo::public.wp_seo_plugin,
    seo_plugin_version = left(nullif(p->'seo_plugin'->>'version', ''), 40),
    page_builder = v_builder,
    is_multisite = coalesce(p->>'multisite' = 'true', false),
    permalinks_pretty = coalesce(p->>'permalinks_pretty' <> 'false', true),
    scopes = v_scopes,
    transport = null,
    detected = case when jsonb_typeof(p->'detected') = 'object' then p->'detected' else '{}' end,
    status = 'connected', last_error = null, last_seen_at = now(), updated_at = now()
  where id = v_id;

  select secret_id into v_secret_id from public.wp_connection_secrets where connection_id = v_id;
  if v_secret_id is null then
    v_secret_id := vault.create_secret(v_secret, null, 'Signing secret for a LeadMaker Connector site');
    insert into public.wp_connection_secrets (connection_id, secret_id) values (v_id, v_secret_id);
  else
    -- Reconnect: the old secret stops working immediately.
    perform vault.update_secret(v_secret_id, v_secret);
    update public.wp_connection_secrets set updated_at = now() where connection_id = v_id;
  end if;

  update public.wp_connect_codes set used_at = now(), connection_id = v_id where id = c.id;

  perform private.log_connection_activity(c.client_id, 'connection.wp_connected',
    jsonb_build_object('site', private.wp_host(v_home), 'via', c.origin, 'user', left(p->'user'->>'login', 100)));
  if c.origin = 'onboarding' then
    insert into public.onboarding_website (client_id, platform, url, access_status)
    values (c.client_id, 'wordpress', left(v_home, 300), 'connected')
    on conflict (client_id) do update set platform = 'wordpress', access_status = 'connected',
      url = coalesce(public.onboarding_website.url, excluded.url), updated_at = now();
    perform private.onboarding_refresh(c.client_id, true);
  end if;

  return jsonb_build_object('ok', true, 'connection_id', v_id, 'secret', v_secret,
    'client_name', (select name from public.clients where id = c.client_id));
end;
$$;

-- The decrypted signing secret of a connection (null when removed).
create or replace function public.wp_connection_secret(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.decrypted_secret
  from public.wp_connection_secrets s
  join vault.decrypted_secrets d on d.id = s.secret_id
  join public.wp_connections w on w.id = s.connection_id and w.status <> 'removed'
  where s.connection_id = p_id
$$;

-- Health, events and facts. p (optional): transport, plugin_version, wp_version, php_version,
-- seo_plugin {slug, version}, page_builder, scopes[], detected {}. A move to needs_attention
-- notifies the client's owner once; 'removed' deletes the secret.
create or replace function public.wp_set_status(
  p_id uuid, p_status public.wp_connection_status, p_error text, p jsonb default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.wp_connections;
  v_seo text := lower(nullif(p->'seo_plugin'->>'slug', ''));
  v_scopes text[];
begin
  select * into c from public.wp_connections where id = p_id for update;
  if not found or c.status = 'removed' then return; end if;

  if p_status = 'removed' then
    perform private.wp_remove(p_id);
    perform private.log_connection_activity(c.client_id, 'connection.wp_removed',
      jsonb_build_object('site', private.wp_host(c.home_url), 'reason', left(coalesce(p_error, ''), 200)));
    return;
  end if;

  if v_seo is not null and v_seo not in ('yoast', 'rankmath', 'aioseo', 'seopress', 'tsf', 'none') then v_seo := 'other'; end if;
  if jsonb_typeof(p->'scopes') = 'array' then
    select coalesce(array_agg(s), '{}') into v_scopes from jsonb_array_elements_text(p->'scopes') s
    where s in ('content.read', 'seo.write', 'posts.write', 'redirects.write', 'schema.write');
  end if;

  update public.wp_connections set
    status = p_status,
    last_error = case when p_status = 'connected' then null else left(nullif(p_error, ''), 1000) end,
    last_checked_at = now(),
    last_seen_at = case when p_status = 'connected' then now() else last_seen_at end,
    transport = case when p->>'transport' in ('rest', 'rest_route', 'ajax') then (p->>'transport')::public.wp_transport
                     else transport end,
    plugin_version = case when p->>'plugin_version' ~ '^[0-9][0-9A-Za-z.+-]{0,30}$' then p->>'plugin_version'
                          else plugin_version end,
    wp_version = coalesce(left(nullif(p->>'wp_version', ''), 40), wp_version),
    php_version = coalesce(left(nullif(p->>'php_version', ''), 40), php_version),
    seo_plugin = coalesce(v_seo::public.wp_seo_plugin, seo_plugin),
    seo_plugin_version = case when p ? 'seo_plugin' then left(nullif(p->'seo_plugin'->>'version', ''), 40) else seo_plugin_version end,
    page_builder = case when p ? 'page_builder' then
                     case when lower(p->>'page_builder') ~ '^[a-z0-9_-]{1,40}$' then lower(p->>'page_builder') end
                   else page_builder end,
    scopes = coalesce(v_scopes, scopes),
    detected = case when jsonb_typeof(p->'detected') = 'object' then p->'detected' else detected end,
    updated_at = now()
  where id = p_id;

  if p_status = 'needs_attention' and c.status = 'connected' then
    perform private.notify_client_owner(c.client_id, 'site_connection_problem');
    perform private.log_connection_activity(c.client_id, 'connection.wp_problem',
      jsonb_build_object('site', private.wp_host(c.home_url), 'error', left(p_error, 300)));
  elsif p_status = 'connected' and c.status <> 'connected' then
    perform private.log_connection_activity(c.client_id, 'connection.wp_connected',
      jsonb_build_object('site', private.wp_host(c.home_url), 'via', 'check'));
  end if;
end;
$$;

-- ===========================================================================
-- Onboarding progress: the website step is done for WordPress when the plugin is connected
-- (or, as before, when the client invited us or put a login in the vault). Same as 0067 otherwise.
-- ===========================================================================

create or replace function private.onboarding_refresh(p_client_id uuid, p_client_edit boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.client_onboarding%rowtype;
  b public.onboarding_business_details%rowtype;
  g public.onboarding_google_access%rowtype;
  w public.onboarding_website%rowtype;
  s_business public.onboarding_step_status := 'todo';
  s_social public.onboarding_step_status := 'todo';
  s_google public.onboarding_step_status := 'todo';
  s_website public.onboarding_step_status := 'todo';
  s_logins public.onboarding_step_status := 'todo';
  covered integer;
  total integer := (select count(*) from unnest(enum_range(null::public.social_platform)) e where private.is_social_platform(e));
  login_count integer;
  git_ok boolean;
  wp_ok boolean;
  new_status public.onboarding_status;
begin
  insert into public.client_onboarding (client_id) values (p_client_id) on conflict (client_id) do nothing;
  select * into o from public.client_onboarding where client_id = p_client_id for update;

  select * into b from public.onboarding_business_details where client_id = p_client_id;
  if found then
    if coalesce(b.business_name, '') <> '' and coalesce(b.phone, '') <> ''
       and coalesce(b.primary_category, '') <> '' and coalesce(b.contact_name, '') <> ''
       and (coalesce(b.contact_email, '') <> '' or coalesce(b.contact_phone, '') <> '')
       and (
         (not b.service_area_business and coalesce(b.street, '') <> '' and coalesce(b.city, '') <> '')
         or (b.service_area_business and cardinality(b.service_areas) > 0)
       ) then
      s_business := 'done';
    else
      s_business := 'in_progress';
    end if;
  end if;

  select count(distinct p) into covered from (
    select platform as p from public.social_accounts
      where client_id = p_client_id and status <> 'removed'
    union
    select platform from public.onboarding_social_choices where client_id = p_client_id
  ) x
  where private.is_social_platform(p);
  s_social := case when covered >= total then 'done' when covered > 0 then 'in_progress' else 'todo' end;

  select * into g from public.onboarding_google_access where client_id = p_client_id;
  if found then
    if g.sc_status in ('added', 'no_access', 'not_using') and g.ga4_status in ('added', 'no_access', 'not_using') then
      s_google := 'done';
    elsif g.sc_status <> 'todo' or g.ga4_status <> 'todo' or g.sc_property is not null or g.ga4_property is not null then
      s_google := 'in_progress';
    end if;
  end if;

  select * into w from public.onboarding_website where client_id = p_client_id;
  if found then
    git_ok := exists (select 1 from public.git_connections where client_id = p_client_id and status = 'connected');
    wp_ok := exists (select 1 from public.wp_connections where client_id = p_client_id and status = 'connected');
    if w.platform = 'git_cms' then
      -- A Git site counts only once its repository really is connected (or "Later").
      s_website := case when git_ok then 'done' when w.access_status = 'later' then 'skipped' else 'in_progress' end;
    elsif w.platform = 'wordpress' and wp_ok then
      s_website := 'done';
    elsif w.platform = 'none' or w.access_status in ('invited_us', 'login_in_vault') then
      s_website := 'done';
    elsif w.access_status = 'later' then
      s_website := 'skipped';
    elsif w.platform is not null or w.url is not null then
      s_website := 'in_progress';
    end if;
  end if;

  select count(*) into login_count from public.client_logins where client_id = p_client_id;
  s_logins := case when login_count > 0 then 'done' when o.logins_skipped then 'skipped' else 'todo' end;

  new_status := o.status;
  if p_client_edit then
    if o.status in ('not_started', 'submitted') then new_status := 'in_progress'; end if;
  elsif o.status = 'not_started'
        and (s_business <> 'todo' or s_social <> 'todo' or s_google <> 'todo' or s_website <> 'todo' or s_logins <> 'todo') then
    new_status := 'in_progress';
  end if;

  if s_business = 'done' and o.business_status <> 'done' then
    perform private.log_onboarding(p_client_id, 'onboarding.step_done', '{"step":"business"}');
  end if;
  if s_social = 'done' and o.social_status <> 'done' then
    perform private.log_onboarding(p_client_id, 'onboarding.step_done', '{"step":"social"}');
  end if;
  if s_google = 'done' and o.google_access_status <> 'done' then
    perform private.log_onboarding(p_client_id, 'onboarding.step_done', '{"step":"google"}');
  end if;
  if s_website in ('done', 'skipped') and o.website_status not in ('done', 'skipped') then
    perform private.log_onboarding(p_client_id, 'onboarding.step_done', '{"step":"website"}');
  end if;
  if s_logins in ('done', 'skipped') and o.logins_status not in ('done', 'skipped') then
    perform private.log_onboarding(p_client_id, 'onboarding.step_done', '{"step":"logins"}');
  end if;

  update public.client_onboarding
    set business_status = s_business,
        social_status = s_social,
        google_access_status = s_google,
        website_status = s_website,
        logins_status = s_logins,
        status = new_status,
        started_at = coalesce(started_at, case when new_status <> 'not_started' then now() end),
        updated_at = now()
    where client_id = p_client_id;

  return jsonb_build_object(
    'status', new_status,
    'business', s_business,
    'social', s_social,
    'google', s_google,
    'website', s_website,
    'logins', s_logins
  );
end;
$$;

-- ===========================================================================
-- Grants
-- ===========================================================================

do $$
declare
  f text;
begin
  -- Internal helpers.
  foreach f in array array[
    'private.wp_normalize_code(text)', 'private.wp_host(text)', 'private.wp_code_hash(text)',
    'private.wp_new_code(uuid, text, uuid, text)', 'private.wp_remove(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  -- Team.
  foreach f in array array['public.create_wp_connect_code(uuid, text)', 'public.remove_wp_connection(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- Onboarding link.
  foreach f in array array['public.onboarding_create_wp_connect_code(text, text)', 'public.onboarding_wp_status(text)'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
  -- Server only.
  foreach f in array array[
    'public.hit_rate_limit(text, integer, integer)', 'public.wp_connect_preview(text)',
    'public.wp_finish_connect(text, jsonb)', 'public.wp_connection_secret(uuid)',
    'public.wp_set_status(uuid, public.wp_connection_status, text, jsonb)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
