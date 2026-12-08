-- 0092 · Managing search locations (docs/plans/rankings-countries/02-data-model.md)
-- Admins and the client's account managers (private.require_rankings_manager):
--   add_rank_market        add a country or a city in it (up to 10 live locations)
--   update_rank_market     change the place, engines, language or order
--   archive_rank_market    stop checking a location (history stays; never the home one)
--   set_home_market        make another location the home one
--   set_keyword_markets    which locations some keywords are checked in (add, remove or set)
-- The home location still lives in rank_settings until 0094: changes to it are written there and
-- the 0091 trigger copies them to its rank_markets row.

-- The codes that go with a Google location: its country, the country's Labs code and Bing's code
-- (the same place when Bing has it, else Bing's country, else none).
create or replace function private.rank_location_codes(p_location_code integer)
returns table (country_iso text, location_name text, country_location_code integer, bing_location_code integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  loc record;
begin
  select l.code, l.name, upper(l.country_iso) as iso into loc
  from public.dfs_locations l where l.source = 'google' and l.code = p_location_code;
  if loc.code is null then
    raise exception 'Pick a place from the list.' using errcode = 'P0001';
  end if;
  return query
  select loc.iso, loc.name,
    (select c.code from public.dfs_locations c
      where c.source = 'google' and upper(c.country_iso) = loc.iso and c.type = 'Country' limit 1),
    coalesce(
      (select b.code from public.dfs_locations b where b.source = 'bing' and b.code = p_location_code),
      (select b.code from public.dfs_locations b
        where b.source = 'bing' and upper(b.country_iso) = loc.iso and b.type = 'Country' limit 1));
end;
$$;

create or replace function private.rank_clean_engines(p_engines text[])
returns public.rank_engine[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  out public.rank_engine[];
begin
  select coalesce(array_agg(distinct e::public.rank_engine), '{}') into out
  from unnest(coalesce(p_engines, '{}')) e
  where e in ('google', 'bing', 'google_maps');
  if cardinality(out) = 0 then
    raise exception 'Check at least one search engine.' using errcode = '22023';
  end if;
  return out;
end;
$$;

create or replace function private.rank_clean_language(p_language text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_language is null or p_language !~ '^[a-z]{2,3}(-[a-zA-Z]{2,4})?$' then
    raise exception 'Pick a language.' using errcode = '22023';
  end if;
  return p_language;
end;
$$;

-- Every keyword of the client keeps at least one live location.
create or replace function private.rank_keywords_need_a_market(p_client_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.keywords k
    where k.client_id = p_client_id and k.archived_at is null and k.tracked
      and not exists (
        select 1 from public.keyword_markets km join public.rank_markets m on m.id = km.market_id
        where km.keyword_id = k.id and m.archived_at is null)
  ) then
    raise exception 'A keyword needs at least one location.' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Team functions
-- ---------------------------------------------------------------------------

create or replace function public.add_rank_market(
  p_client_id uuid,
  p_location_code integer,
  p_engines text[],
  p_language text,
  p_check_all boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  codes record;
  v_engines public.rank_engine[] := private.rank_clean_engines(p_engines);
  v_language text := private.rank_clean_language(p_language);
  v_id uuid;
  v_keywords integer := 0;
begin
  perform private.require_rankings_manager(p_client_id);
  perform 1 from public.clients where id = p_client_id for update;
  if not exists (select 1 from public.rank_markets where client_id = p_client_id and is_home) then
    raise exception 'Pick the home location first.' using errcode = '22023';
  end if;
  if (select count(*) from public.rank_markets where client_id = p_client_id and archived_at is null) >= 10 then
    raise exception 'A client can be checked from up to 10 places.' using errcode = '22023';
  end if;
  select * into codes from private.rank_location_codes(p_location_code);
  if exists (select 1 from public.rank_markets
             where client_id = p_client_id and archived_at is null and location_code = p_location_code) then
    raise exception 'This client is already checked from %.', split_part(codes.location_name, ',', 1)
      using errcode = '22023';
  end if;

  insert into public.rank_markets (client_id, slug, country_iso, location_code, location_name,
    country_location_code, bing_location_code, language_code, engines, position, created_by)
  values (p_client_id,
    private.rank_market_slug(p_client_id, codes.country_iso, split_part(codes.location_name, ',', 1)),
    codes.country_iso, p_location_code, codes.location_name, codes.country_location_code,
    codes.bing_location_code, v_language, v_engines,
    (select coalesce(max(position), 0) + 1 from public.rank_markets where client_id = p_client_id),
    (select auth.uid()))
  returning id into v_id;

  if coalesce(p_check_all, true) then
    insert into public.keyword_markets (keyword_id, market_id, client_id)
    select k.id, v_id, k.client_id from public.keywords k
    where k.client_id = p_client_id and k.archived_at is null and k.tracked
    on conflict do nothing;
    get diagnostics v_keywords = row_count;
  end if;

  perform private.log_rankings(p_client_id, 'rankings.market_added',
    jsonb_build_object('place', codes.location_name, 'keywords', v_keywords));
  return v_id;
end;
$$;

-- p: { location_code?, engines?, language_code?, position? }
create or replace function public.update_rank_market(p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.rank_markets;
  codes record;
  fields text[] := '{}';
begin
  select * into m from public.rank_markets where id = p_id;
  if m.id is null or m.archived_at is not null then
    raise exception 'That location isn''t checked any more.' using errcode = 'P0002';
  end if;
  perform private.require_rankings_manager(m.client_id);
  select * into m from public.rank_markets where id = p_id for update;

  if p ? 'location_code' and (p->>'location_code')::integer is distinct from m.location_code then
    if exists (select 1 from public.rank_markets
               where client_id = m.client_id and archived_at is null and id <> m.id
                 and location_code = (p->>'location_code')::integer) then
      raise exception 'This client is already checked from that place.' using errcode = '22023';
    end if;
    select * into codes from private.rank_location_codes((p->>'location_code')::integer);
    m.location_code := (p->>'location_code')::integer;
    m.location_name := codes.location_name;
    m.country_iso := codes.country_iso;
    m.country_location_code := codes.country_location_code;
    m.bing_location_code := codes.bing_location_code;
    fields := array_append(fields, 'place');
  end if;
  if p ? 'engines' then
    m.engines := private.rank_clean_engines(array(select jsonb_array_elements_text(p->'engines')));
    fields := array_append(fields, 'engines');
  end if;
  if p ? 'language_code' then
    m.language_code := private.rank_clean_language(p->>'language_code');
    fields := array_append(fields, 'language');
  end if;
  if p ? 'position' then
    m.position := greatest(0, least(100, (p->>'position')::integer));
  end if;

  if m.is_home then
    -- The home location's source is rank_settings until 0094; the 0091 trigger copies it back.
    update public.rank_settings
    set location_code = m.location_code, location_name = m.location_name,
        country_location_code = m.country_location_code, bing_location_code = m.bing_location_code,
        language_code = m.language_code, engines = m.engines,
        next_run_at = case when next_run_at is null and not paused
                           then private.next_rank_run_at(check_weekday) else next_run_at end,
        updated_by = (select auth.uid()), updated_at = now()
    where client_id = m.client_id;
    update public.rank_markets set position = m.position where id = m.id;
  else
    update public.rank_markets
    set location_code = m.location_code, location_name = m.location_name, country_iso = m.country_iso,
        country_location_code = m.country_location_code, bing_location_code = m.bing_location_code,
        language_code = m.language_code, engines = m.engines, position = m.position, updated_at = now()
    where id = m.id;
  end if;

  if cardinality(fields) > 0 then
    perform private.log_rankings(m.client_id, 'rankings.market_changed',
      jsonb_build_object('place', m.location_name, 'fields', to_jsonb(fields)));
  end if;
end;
$$;

-- Stops checking a location. Its history stays; keywords only checked there move to the home one.
create or replace function public.archive_rank_market(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.rank_markets;
  home uuid;
begin
  select * into m from public.rank_markets where id = p_id;
  if m.id is null or m.archived_at is not null then
    raise exception 'That location isn''t checked any more.' using errcode = 'P0002';
  end if;
  perform private.require_rankings_manager(m.client_id);
  if m.is_home then
    raise exception 'The home location can''t be removed. Make another location home first.' using errcode = '22023';
  end if;
  select id into home from public.rank_markets where client_id = m.client_id and is_home;

  insert into public.keyword_markets (keyword_id, market_id, client_id)
  select km.keyword_id, home, km.client_id from public.keyword_markets km
  where km.market_id = m.id
    and not exists (
      select 1 from public.keyword_markets o join public.rank_markets om on om.id = o.market_id
      where o.keyword_id = km.keyword_id and o.market_id <> m.id and om.archived_at is null)
  on conflict do nothing;
  delete from public.keyword_markets where market_id = m.id;
  update public.rank_markets set archived_at = now(), archived_by = (select auth.uid()), updated_at = now()
  where id = m.id;

  perform private.log_rankings(m.client_id, 'rankings.market_removed', jsonb_build_object('place', m.location_name));
end;
$$;

create or replace function public.set_home_market(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.rank_markets;
begin
  select * into m from public.rank_markets where id = p_id;
  if m.id is null or m.archived_at is not null then
    raise exception 'That location isn''t checked any more.' using errcode = 'P0002';
  end if;
  perform private.require_rankings_manager(m.client_id);
  if m.is_home then return; end if;

  update public.rank_markets set is_home = false, updated_at = now() where client_id = m.client_id and is_home;
  update public.rank_markets set is_home = true, position = 0, updated_at = now() where id = m.id;
  update public.rank_markets set position = greatest(position, 1)
  where client_id = m.client_id and id <> m.id and position = 0;
  -- rank_settings follows the new home (the trigger then finds nothing to change).
  update public.rank_settings
  set location_code = m.location_code, location_name = m.location_name,
      country_location_code = m.country_location_code, bing_location_code = m.bing_location_code,
      language_code = m.language_code, engines = m.engines,
      updated_by = (select auth.uid()), updated_at = now()
  where client_id = m.client_id;

  perform private.log_rankings(m.client_id, 'rankings.home_changed', jsonb_build_object('place', m.location_name));
end;
$$;

-- p_mode: 'add' (check these keywords in these locations too), 'remove', or 'set' (exactly these).
create or replace function public.set_keyword_markets(
  p_client_id uuid,
  p_keyword_ids uuid[],
  p_market_ids uuid[],
  p_mode text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_keywords uuid[];
  v_markets uuid[];
  v_changed integer := 0;
  n integer;
begin
  perform private.require_rankings_manager(p_client_id);
  if p_mode not in ('add', 'remove', 'set') then
    raise exception 'Unknown change.' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_keyword_ids, '{}')) = 0 or cardinality(p_keyword_ids) > 500 then
    raise exception 'Pick between 1 and 500 keywords.' using errcode = '22023';
  end if;
  select coalesce(array_agg(id), '{}') into v_keywords from public.keywords
  where client_id = p_client_id and id = any (p_keyword_ids) and archived_at is null;
  select coalesce(array_agg(id), '{}') into v_markets from public.rank_markets
  where client_id = p_client_id and id = any (coalesce(p_market_ids, '{}')) and archived_at is null;
  if cardinality(v_keywords) = 0 then
    raise exception 'Those keywords aren''t tracked for this client.' using errcode = 'P0002';
  end if;
  if cardinality(v_markets) <> cardinality(coalesce(p_market_ids, '{}')) then
    raise exception 'One of those locations isn''t checked for this client.' using errcode = 'P0002';
  end if;

  if p_mode in ('remove', 'set') then
    delete from public.keyword_markets km
    where km.keyword_id = any (v_keywords)
      and (case when p_mode = 'remove' then km.market_id = any (v_markets) else not (km.market_id = any (v_markets)) end);
    get diagnostics n = row_count;
    v_changed := v_changed + n;
  end if;
  if p_mode in ('add', 'set') then
    insert into public.keyword_markets (keyword_id, market_id, client_id)
    select k, m, p_client_id from unnest(v_keywords) k cross join unnest(v_markets) m
    on conflict do nothing;
    get diagnostics n = row_count;
    v_changed := v_changed + n;
  end if;

  perform private.rank_keywords_need_a_market(p_client_id);
  if v_changed > 0 then
    perform private.log_rankings(p_client_id, 'rankings.keyword_markets_changed',
      jsonb_build_object('keywords', cardinality(v_keywords), 'mode', p_mode,
        'places', (select to_jsonb(array_agg(location_name)) from public.rank_markets where id = any (v_markets))));
  end if;
  return v_changed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function private.rank_location_codes(integer) from public, anon;
revoke execute on function private.rank_clean_engines(text[]) from public, anon;
revoke execute on function private.rank_clean_language(text) from public, anon;
revoke execute on function private.rank_keywords_need_a_market(uuid) from public, anon;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.add_rank_market(uuid, integer, text[], text, boolean)',
    'public.update_rank_market(uuid, jsonb)',
    'public.archive_rank_market(uuid)',
    'public.set_home_market(uuid)',
    'public.set_keyword_markets(uuid, uuid[], uuid[], text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $$;
