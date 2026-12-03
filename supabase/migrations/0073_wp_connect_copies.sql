-- 0073 · WordPress Connector: a copy of a site doesn't disconnect the original
-- (docs/plans/wp-connector/03-connection-and-auth.md)
-- A staging clone carries the live site's database, so the same site key. Connecting the clone
-- used to remove the live site's connection ("one site key, one connection"). Now an older
-- connection is replaced only when it has the same host. Everything else is unchanged.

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
  -- site (another client, or http instead of https) stops working now. Only on the same host:
  -- a staging copy of a site has the same site key on another address, and connecting the copy
  -- must leave the live site's connection alone.
  for old in
    select id, client_id, home_url from public.wp_connections
    where site_key = v_key and status <> 'removed'
      and private.wp_host(home_url) = private.wp_host(v_home)
      and not (client_id = c.client_id and lower(home_url) = lower(v_home))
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
