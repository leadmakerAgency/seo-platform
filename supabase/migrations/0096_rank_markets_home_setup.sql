-- Rankings in more than one location, phase 7, step 1 of 2 (docs/plans/rankings-countries/08-clean-up.md).
-- Additive, safe with the code that's live now. 0097 drops the old rank_settings location columns
-- after the code that stops writing them is deployed.
--
--   ensure_home_market(client, location)   service_role: a new client's home location, made by the
--                                          setup code once the city is matched (instead of writing
--                                          rank_settings.location_code and letting a trigger copy it)
--   add_rank_market                        a client without a home location: the first one added
--                                          becomes home (before: "Pick the home location first",
--                                          with no way to pick it)

create or replace function public.ensure_home_market(p_client_id uuid, p_location_code integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  codes record;
  v_id uuid;
begin
  perform 1 from public.clients where id = p_client_id for update;
  select id into v_id from public.rank_markets where client_id = p_client_id and is_home;
  if v_id is not null then return v_id; end if;

  select * into codes from private.rank_location_codes(p_location_code);
  insert into public.rank_markets (client_id, slug, is_home, country_iso, location_code, location_name,
    country_location_code, bing_location_code, language_code, engines, position)
  values (p_client_id,
    private.rank_market_slug(p_client_id, codes.country_iso, split_part(codes.location_name, ',', 1)),
    true, codes.country_iso, p_location_code, codes.location_name, codes.country_location_code,
    codes.bing_location_code, 'en', '{google,google_maps,bing}', 0)
  returning id into v_id;

  -- Keywords not checked anywhere yet are checked here.
  insert into public.keyword_markets (keyword_id, market_id, client_id)
  select k.id, v_id, k.client_id from public.keywords k
  where k.client_id = p_client_id
    and not exists (select 1 from public.keyword_markets km where km.keyword_id = k.id)
  on conflict do nothing;

  update public.rank_settings
  set next_run_at = private.next_rank_run_at(check_weekday), updated_at = now()
  where client_id = p_client_id and next_run_at is null and not paused;

  perform private.log_rankings(p_client_id, 'rankings.home_changed', jsonb_build_object('place', codes.location_name));
  return v_id;
end;
$$;
revoke execute on function public.ensure_home_market(uuid, integer) from public, anon, authenticated;
grant execute on function public.ensure_home_market(uuid, integer) to service_role;

create or replace function public.add_rank_market(p_client_id uuid, p_location_code integer, p_engines text[],
  p_language text, p_check_all boolean default true)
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
  v_keywords uuid[] := '{}';
  v_home boolean;
begin
  perform private.require_rankings_manager(p_client_id);
  perform 1 from public.clients where id = p_client_id for update;
  v_home := not exists (select 1 from public.rank_markets where client_id = p_client_id and is_home);
  if (select count(*) from public.rank_markets where client_id = p_client_id and archived_at is null) >= 10 then
    raise exception 'A client can be checked from up to 10 places.' using errcode = '22023';
  end if;
  select * into codes from private.rank_location_codes(p_location_code);
  if exists (select 1 from public.rank_markets
             where client_id = p_client_id and archived_at is null and location_code = p_location_code) then
    raise exception 'This client is already checked from %.', split_part(codes.location_name, ',', 1)
      using errcode = '22023';
  end if;

  insert into public.rank_markets (client_id, slug, is_home, country_iso, location_code, location_name,
    country_location_code, bing_location_code, language_code, engines, position, created_by)
  values (p_client_id,
    private.rank_market_slug(p_client_id, codes.country_iso, split_part(codes.location_name, ',', 1)),
    v_home, codes.country_iso, p_location_code, codes.location_name, codes.country_location_code,
    codes.bing_location_code, v_language, v_engines,
    case when v_home then 0
         else (select coalesce(max(position), 0) + 1 from public.rank_markets where client_id = p_client_id) end,
    (select auth.uid()))
  returning id into v_id;

  if v_home then
    -- The first location: every keyword not checked anywhere yet, and the weekly check is due.
    insert into public.keyword_markets (keyword_id, market_id, client_id)
    select k.id, v_id, k.client_id from public.keywords k
    where k.client_id = p_client_id
      and not exists (select 1 from public.keyword_markets km where km.keyword_id = k.id)
    on conflict do nothing;
    update public.rank_settings
    set next_run_at = private.next_rank_run_at(check_weekday), updated_at = now()
    where client_id = p_client_id and next_run_at is null and not paused;
    perform private.log_rankings(p_client_id, 'rankings.home_changed', jsonb_build_object('place', codes.location_name));
    return v_id;
  end if;

  if coalesce(p_check_all, true) then
    with ins as (
      insert into public.keyword_markets (keyword_id, market_id, client_id)
      select k.id, v_id, k.client_id from public.keywords k
      where k.client_id = p_client_id and k.archived_at is null and k.tracked
      on conflict do nothing
      returning keyword_id
    )
    select coalesce(array_agg(keyword_id), '{}') into v_keywords from ins;
    perform private.queue_partial_run(p_client_id, v_keywords, array[v_id]);
  end if;

  perform private.log_rankings(p_client_id, 'rankings.market_added',
    jsonb_build_object('place', codes.location_name, 'keywords', cardinality(v_keywords)));
  return v_id;
end;
$$;
revoke execute on function public.add_rank_market(uuid, integer, text[], text, boolean) from public, anon;
grant execute on function public.add_rank_market(uuid, integer, text[], text, boolean) to authenticated, service_role;
