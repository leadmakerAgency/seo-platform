-- Rankings in more than one location, phase 7, step 2 of 2 (docs/plans/rankings-countries/08-clean-up.md).
-- Apply ONLY after the code from 0096's push is deployed: before it, the live code still writes
-- rank_settings.location_code for a new client and relies on the trigger dropped here.
--
-- The search locations live only in rank_markets now:
--   rank_settings loses location_code, location_name, country_location_code, bing_location_code,
--   language_code and engines, and the trigger that copied them to the home location.
--   update_rank_settings   schedule, terms and the Maps business only
--   update_rank_market     the home location is updated in rank_markets itself
--   set_home_market        no copy to rank_settings

drop trigger if exists rank_settings_sync_home on public.rank_settings;
drop function if exists private.rank_settings_sync_home();

create or replace function public.update_rank_settings(p_client_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.rank_settings%rowtype;
  fields text[] := '{}';
begin
  perform private.require_rankings_manager(p_client_id);
  insert into public.rank_settings (client_id, check_weekday)
  values (p_client_id, (abs(hashtext(p_client_id::text)) % 7)::smallint)
  on conflict (client_id) do nothing;
  select * into s from public.rank_settings where client_id = p_client_id for update;

  if p_data ? 'check_weekday' then
    s.check_weekday := (p_data->>'check_weekday')::smallint;
    fields := array_append(fields, 'check day');
  end if;
  if p_data ? 'paused' then
    s.paused := (p_data->>'paused')::boolean;
    fields := array_append(fields, case when s.paused then 'paused' else 'resumed' end);
  end if;
  if p_data ? 'topic_terms' then
    s.topic_terms := array(select private.normalize_keyword(x) from jsonb_array_elements_text(p_data->'topic_terms') x
                           where private.normalize_keyword(x) <> '');
    fields := array_append(fields, 'topic terms');
  end if;
  if p_data ? 'negative_terms' then
    s.negative_terms := array(select private.normalize_keyword(x) from jsonb_array_elements_text(p_data->'negative_terms') x
                              where private.normalize_keyword(x) <> '');
    fields := array_append(fields, 'excluded terms');
  end if;
  if p_data ? 'maps_place_id' then
    s.maps_place_id := nullif(p_data->>'maps_place_id', '');
    s.maps_cid := nullif(p_data->>'maps_cid', '');
    s.maps_name := nullif(p_data->>'maps_name', '');
    fields := array_append(fields, 'Maps business');
  end if;

  if exists (select 1 from public.rank_markets where client_id = p_client_id and is_home) and not s.paused
     and (s.next_run_at is null or p_data ? 'check_weekday' or p_data ? 'paused') then
    s.next_run_at := private.next_rank_run_at(s.check_weekday);
  end if;

  update public.rank_settings
    set check_weekday = s.check_weekday, paused = s.paused, topic_terms = s.topic_terms,
        negative_terms = s.negative_terms, maps_place_id = s.maps_place_id, maps_cid = s.maps_cid,
        maps_name = s.maps_name, next_run_at = s.next_run_at,
        updated_by = (select auth.uid()), updated_at = now()
    where client_id = p_client_id;

  if cardinality(fields) > 0 then
    perform private.log_rankings(p_client_id, 'rankings.settings_changed', jsonb_build_object('fields', to_jsonb(fields)));
  end if;
end;
$$;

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

  update public.rank_markets
  set location_code = m.location_code, location_name = m.location_name, country_iso = m.country_iso,
      country_location_code = m.country_location_code, bing_location_code = m.bing_location_code,
      language_code = m.language_code, engines = m.engines,
      position = m.position, updated_at = now()
  where id = m.id;

  if m.is_home then
    update public.rank_settings
    set next_run_at = private.next_rank_run_at(check_weekday), updated_at = now()
    where client_id = m.client_id and next_run_at is null and not paused;
  end if;

  if cardinality(fields) > 0 then
    perform private.log_rankings(m.client_id, 'rankings.market_changed',
      jsonb_build_object('place', m.location_name, 'fields', to_jsonb(fields)));
  end if;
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

  perform private.log_rankings(m.client_id, 'rankings.home_changed', jsonb_build_object('place', m.location_name));
end;
$$;

alter table public.rank_settings
  drop column location_code,
  drop column location_name,
  drop column country_location_code,
  drop column bing_location_code,
  drop column language_code,
  drop column engines;
