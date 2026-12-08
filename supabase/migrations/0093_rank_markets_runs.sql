-- 0093 · Weekly checks per search location (docs/plans/rankings-countries/03-weekly-check.md)
--   rank_runs.market_ids     a partial run can be limited to some locations
--   queue_partial_run        + p_market_ids
--   add_rank_market /        a new location, or keywords newly checked somewhere, are checked
--   set_keyword_markets      straight away (one partial run)
--   dfs_queue_due_runs /     due or allowed when the client has a home location
--   request_rank_check
--   dfs_finalize_runs        top-10 moves, the "dropped out" alert and the activity per location
--   keyword_first_ranks      per location (+ optional p_market_id)
--   private.rank_place       + p_market_id (home when null), for the Overview
--   rank_scan_page           "position in the city" from the home location

-- ---------------------------------------------------------------------------
-- Partial runs limited to some locations
-- ---------------------------------------------------------------------------

alter table public.rank_runs add column market_ids uuid[];
comment on column public.rank_runs.market_ids is
  'Partial runs only: check the keywords in these locations (null: every location they''re checked in).';

drop function private.queue_partial_run(uuid, uuid[]);
create function private.queue_partial_run(p_client_id uuid, p_keyword_ids uuid[], p_market_ids uuid[] default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid uuid;
begin
  if coalesce(cardinality(p_keyword_ids), 0) = 0 or cardinality(p_market_ids) = 0 then
    return null;
  end if;
  insert into public.rank_runs (client_id, trigger, scope, status, keyword_ids, keywords_count, market_ids, created_by)
  values (p_client_id, 'new_keywords', 'partial', 'queued', p_keyword_ids, cardinality(p_keyword_ids),
    p_market_ids, (select auth.uid()))
  returning id into rid;
  return rid;
end;
$$;
revoke execute on function private.queue_partial_run(uuid, uuid[], uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- New locations and new keyword locations are checked straight away
-- (same as 0092, plus the queue_partial_run call)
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
  v_keywords uuid[] := '{}';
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
  v_new_keywords uuid[] := '{}';
  v_new_markets uuid[] := '{}';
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
    with ins as (
      insert into public.keyword_markets (keyword_id, market_id, client_id)
      select k, m, p_client_id from unnest(v_keywords) k cross join unnest(v_markets) m
      on conflict do nothing
      returning keyword_id, market_id
    )
    select count(*), coalesce(array_agg(distinct keyword_id), '{}'), coalesce(array_agg(distinct market_id), '{}')
      into n, v_new_keywords, v_new_markets
    from ins;
    v_changed := v_changed + n;
    select coalesce(array_agg(id), '{}') into v_new_keywords from public.keywords
    where id = any (v_new_keywords) and tracked;
  end if;

  perform private.rank_keywords_need_a_market(p_client_id);
  -- Check the newly added pairs now.
  perform private.queue_partial_run(p_client_id, v_new_keywords, v_new_markets);
  if v_changed > 0 then
    perform private.log_rankings(p_client_id, 'rankings.keyword_markets_changed',
      jsonb_build_object('keywords', cardinality(v_keywords), 'mode', p_mode,
        'places', (select to_jsonb(array_agg(location_name)) from public.rank_markets where id = any (v_markets))));
  end if;
  return v_changed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Due and manual runs need a home location (was: rank_settings.location_code)
-- ---------------------------------------------------------------------------

create or replace function public.dfs_queue_due_runs(p_limit integer default 25)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  n integer := 0;
begin
  for s in
    select rs.client_id, rs.check_weekday
    from public.rank_settings rs
    join public.clients c on c.id = rs.client_id
    where not rs.paused and rs.next_run_at <= now()
      and c.stage in ('onboarding', 'active')
      and exists (select 1 from public.rank_markets m where m.client_id = rs.client_id and m.is_home)
      and exists (select 1 from public.keywords k where k.client_id = rs.client_id and k.archived_at is null and k.tracked)
      and not exists (select 1 from public.rank_runs r where r.client_id = rs.client_id and r.scope = 'full' and r.status in ('queued', 'running'))
    order by rs.next_run_at
    limit p_limit
    for update of rs skip locked
  loop
    insert into public.rank_runs (client_id, trigger, scope, status) values (s.client_id, 'schedule', 'full', 'queued');
    update public.rank_settings set next_run_at = private.next_rank_run_at(s.check_weekday, now() + interval '1 day')
      where client_id = s.client_id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.request_rank_check(p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_manual timestamptz;
  rid uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  if not exists (select 1 from public.rank_settings where client_id = p_client_id)
     or not exists (select 1 from public.rank_markets where client_id = p_client_id and is_home) then
    raise exception 'Pick the client''s location in Rankings settings first.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.keywords where client_id = p_client_id and archived_at is null and tracked) then
    raise exception 'Add keywords to check first.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.rank_runs where client_id = p_client_id and scope = 'full' and status in ('queued', 'running')) then
    raise exception 'A check is already running.' using errcode = 'P0001';
  end if;
  select max(created_at) into last_manual from public.rank_runs
    where client_id = p_client_id and trigger = 'manual' and scope = 'full';
  if last_manual > now() - interval '24 hours' then
    raise exception 'Rankings can be checked by hand once a day. Try again after %.',
      to_char((last_manual + interval '24 hours') at time zone 'America/Phoenix', 'Dy HH12:MI AM')
      using errcode = 'P0001';
  end if;
  if private.dfs_month_spend() >= (select monthly_budget_usd from public.dfs_settings) then
    raise exception 'This month''s DataForSEO budget is used up. An admin can raise it in Rankings settings.' using errcode = 'P0001';
  end if;
  insert into public.rank_runs (client_id, trigger, scope, status, created_by)
  values (p_client_id, 'manual', 'full', 'queued', (select auth.uid()))
  returning id into rid;
  perform private.log_rankings(p_client_id, 'rank.check_requested', '{}');
  return rid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Finishing a run: moves, alert and activity per location
-- ---------------------------------------------------------------------------

create or replace function public.dfs_finalize_runs()
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  c record;
  m record;
  total integer;
  failed integer;
  new_status public.rank_run_status;
  g_now uuid;
  g_prev uuid;
  moved_out text[];
  moved_in text[];
  slug text;
  several boolean;
  place text;
  markets jsonb;
  home jsonb;
  drop_key text;
begin
  for r in
    select rr.* from public.rank_runs rr
    where rr.status = 'running'
      and exists (select 1 from public.rank_checks rc where rc.run_id = rr.id)
      and not exists (
        select 1 from public.serp_tasks st join public.rank_checks rc on rc.id = st.check_id
        where rc.run_id = rr.id and st.status = 'posted'
      )
    for update of rr skip locked
  loop
    select coalesce(sum(tasks_total), 0), coalesce(sum(tasks_failed), 0) into total, failed
      from public.rank_checks where run_id = r.id;

    for c in select id, tasks_done from public.rank_checks where run_id = r.id loop
      update public.rank_checks
        set summary = private.rank_summary(c.id),
            status = case when c.tasks_done > 0 then 'done'::public.check_status else 'failed'::public.check_status end,
            checked_at = now()
        where id = c.id;
    end loop;

    new_status := case
      when total = 0 or failed * 2 > total then 'failed'
      when failed > 0 then 'partial'
      else 'done'
    end;

    update public.rank_runs
      set status = new_status, finished_at = now(),
          cost_usd = coalesce((select sum(st.cost_usd) from public.serp_tasks st
                               join public.rank_checks rc on rc.id = st.check_id where rc.run_id = r.id), 0)
      where id = r.id;

    update public.keywords k set first_checked_at = now()
      where k.first_checked_at is null and exists (
        select 1 from public.keyword_ranks kr join public.rank_checks rc on rc.id = kr.check_id
        where rc.run_id = r.id and kr.keyword_id = k.id);

    select c2.slug into slug from public.clients c2 where c2.id = r.client_id;
    several := (select count(*) from public.rank_markets
                where client_id = r.client_id and archived_at is null) > 1;
    markets := '[]';
    home := null;

    -- Each location is compared only with its own last full Google check.
    for m in
      select rm.id, rm.slug, rm.is_home, rm.location_name
      from public.rank_markets rm
      where rm.id in (select rc.market_id from public.rank_checks rc where rc.run_id = r.id)
      order by rm.is_home desc, rm.position, rm.created_at
    loop
      moved_out := '{}';
      moved_in := '{}';
      g_prev := null;
      select id into g_now from public.rank_checks
        where run_id = r.id and market_id = m.id and engine = 'google';
      if r.scope = 'full' and g_now is not null then
        select rc.id into g_prev from public.rank_checks rc
          where rc.client_id = r.client_id and rc.market_id = m.id and rc.engine = 'google'
            and rc.scope = 'full' and rc.status = 'done' and rc.run_id <> r.id
          order by rc.checked_at desc limit 1;
        if g_prev is not null then
          select coalesce(array_agg(k.phrase order by k.phrase), '{}') into moved_out
            from public.keyword_ranks p
            join public.keyword_ranks n on n.keyword_id = p.keyword_id and n.check_id = g_now
            join public.keywords k on k.id = p.keyword_id
            where p.check_id = g_prev and p.position <= 10 and (n.position is null or n.position > 10);
          select coalesce(array_agg(k.phrase order by k.phrase), '{}') into moved_in
            from public.keyword_ranks n
            join public.keyword_ranks p on p.keyword_id = n.keyword_id and p.check_id = g_prev
            join public.keywords k on k.id = n.keyword_id
            where n.check_id = g_now and n.position <= 10 and (p.position is null or p.position > 10);
        end if;
      end if;

      markets := markets || jsonb_build_object(
        'id', m.id, 'slug', m.slug, 'home', m.is_home, 'name', m.location_name,
        'top10', (select (summary->>'top10')::integer from public.rank_checks where id = g_now),
        'moved_into_top10', cardinality(moved_in), 'moved_out_of_top10', cardinality(moved_out),
        'moved_in', to_jsonb(moved_in[1:10]), 'moved_out', to_jsonb(moved_out[1:10]));
      if m.is_home then home := markets -> -1; end if;

      if r.scope = 'full' then
        drop_key := 'rankings:drop:' || r.client_id || ':' || m.id;
        place := case when several then ' in ' || split_part(m.location_name, ',', 1) else '' end;
        if cardinality(moved_out) >= 3 then
          perform private.raise_alert(r.client_id, drop_key, 'needs_look',
            cardinality(moved_out) || ' keywords dropped out of the Google top 10' || place,
            array_to_string(moved_out[1:5], ', ') || case when cardinality(moved_out) > 5 then ' and more' else '' end || '.',
            'Open Rankings',
            '/clients/' || slug || '/rankings' || case when m.is_home then '' else '?market=' || m.slug end);
        elsif g_prev is not null then
          perform private.resolve_alert(drop_key);
        end if;
      end if;
    end loop;

    -- The top-level numbers are the home location's, as before; "markets" has every location.
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (null, r.client_id, 'rank.check_finished', jsonb_build_object(
      'scope', r.scope, 'status', new_status, 'keywords', r.keywords_count,
      'top10', home -> 'top10',
      'moved_into_top10', coalesce((home ->> 'moved_into_top10')::integer, 0),
      'moved_out_of_top10', coalesce((home ->> 'moved_out_of_top10')::integer, 0),
      'moved_in', coalesce(home -> 'moved_in', '[]'), 'moved_out', coalesce(home -> 'moved_out', '[]')
    ) || case when jsonb_array_length(markets) > 1 then jsonb_build_object('markets', markets) else '{}' end);

    if r.scope = 'full' then
      if new_status = 'failed' or (total > 0 and failed * 5 > total) then
        perform private.raise_alert(r.client_id, 'rankings:failed:' || r.client_id, 'needs_look',
          'The ranking check didn''t finish',
          failed || ' of ' || total || ' ranking lookups failed. They run again next week, or use Check now.',
          'Open Rankings', '/clients/' || slug || '/rankings');
      else
        perform private.resolve_alert('rankings:failed:' || r.client_id);
      end if;
      -- Before 0093 the drop alert was per client.
      perform private.resolve_alert('rankings:drop:' || r.client_id);
    end if;

    return next r.id;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Readers
-- ---------------------------------------------------------------------------

-- First-ever position per keyword, location and engine ("start").
drop function public.keyword_first_ranks(uuid);
create function public.keyword_first_ranks(p_client_id uuid, p_market_id uuid default null)
returns table (keyword_id uuid, market_id uuid, engine public.rank_engine, first_position smallint, checked_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select distinct on (kr.keyword_id, rc.market_id, kr.engine)
    kr.keyword_id, rc.market_id, kr.engine, kr.position, rc.checked_at
  from public.keyword_ranks kr
  join public.rank_checks rc on rc.id = kr.check_id and rc.status = 'done'
  where kr.client_id = p_client_id and (p_market_id is null or rc.market_id = p_market_id)
  order by kr.keyword_id, rc.market_id, kr.engine, rc.checked_at asc
$$;
revoke execute on function public.keyword_first_ranks(uuid, uuid) from public, anon;
grant execute on function public.keyword_first_ranks(uuid, uuid) to authenticated, service_role;

-- Overview "where they show up": one location (home when p_market_id is null).
drop function private.rank_place(uuid, public.rank_engine, integer, date);
create function private.rank_place(p_client_id uuid, p_engine public.rank_engine, p_top integer, p_started date,
  p_market_id uuid default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with market as (
    select coalesce(p_market_id,
      (select m.id from public.rank_markets m where m.client_id = p_client_id and m.is_home)) as id
  ),
  checks as (
    select rc.id, rc.checked_at from public.rank_checks rc
    where rc.client_id = p_client_id and rc.engine = p_engine and rc.status = 'done' and rc.scope = 'full'
      and rc.market_id = (select id from market)
  ),
  latest as (select id, checked_at from checks order by checked_at desc limit 1),
  previous as (select id from checks order by checked_at desc offset 1 limit 1),
  baseline as (
    select id, checked_at from checks
    order by (checked_at::date >= p_started) desc,
             case when checked_at::date >= p_started then checked_at end asc,
             checked_at asc
    limit 1
  ),
  now_ranks as (select keyword_id, position from public.keyword_ranks where check_id = (select id from latest)),
  base_ranks as (
    select b.keyword_id, b.position from public.keyword_ranks b
    where b.check_id = (select id from baseline) and b.keyword_id in (select keyword_id from now_ranks)
  ),
  prev_ranks as (
    select p.keyword_id, p.position from public.keyword_ranks p
    where p.check_id = (select id from previous) and p.keyword_id in (select keyword_id from now_ranks)
  )
  select case when not exists (select 1 from latest) then null else jsonb_build_object(
    'current', (select count(*) from now_ranks where position <= p_top),
    'current_compared', (
      select count(*) from now_ranks n
      where n.position <= p_top and n.keyword_id in (select keyword_id from base_ranks)
    ),
    'out_of', (select count(*) from now_ranks),
    'previous', case when exists (select 1 from previous) then (select count(*) from prev_ranks where position <= p_top) end,
    'baseline', (select count(*) from base_ranks where position <= p_top),
    'compared', (select count(*) from base_ranks),
    'baseline_checked_at', (select checked_at from baseline),
    'last_checked_at', (select checked_at from latest),
    'checks', (select count(*) from checks)
  ) end
$$;
revoke execute on function private.rank_place(uuid, public.rank_engine, integer, date, uuid) from public, anon;
grant execute on function private.rank_place(uuid, public.rank_engine, integer, date, uuid) to authenticated, service_role;

-- Keyword scan: "position in the city" is the home location's latest Google position.
create or replace function public.rank_scan_page(
  p_client_id uuid,
  p_scan_id uuid,
  p_verdict public.rank_verdict default null,
  p_source text default null,
  p_q text default null,
  p_untracked boolean default false,
  p_limit integer default 500,
  p_offset integer default 0
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with prev as (select public.rank_scan_previous(p_client_id, p_scan_id) as id),
  home as (select m.id from public.rank_markets m where m.client_id = p_client_id and m.is_home),
  base as (
    select r.*, k.id as tracked_id
    from public.rank_scan_keywords r
    left join public.keywords k
      on k.client_id = r.client_id and k.phrase = r.keyword_norm and k.archived_at is null and k.tracked
    where r.scan_id = p_scan_id and r.client_id = p_client_id
      and (p_verdict is null or r.verdict = p_verdict)
      and (p_source is null
        or (p_source = 'several' and cardinality(r.sources) > 1)
        or (p_source <> 'several' and p_source = any (r.sources::text[])))
      and (coalesce(btrim(p_q), '') = '' or r.keyword_norm like '%' || lower(btrim(p_q)) || '%')
      and (not coalesce(p_untracked, false) or k.id is null)
  ),
  page as (
    select b.* from base b
    order by b.score desc nulls last, b.gsc_clicks desc nulls last, b.keyword_norm
    limit greatest(1, least(coalesce(p_limit, 500), 1000)) offset greatest(0, coalesce(p_offset, 0))
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'rows', coalesce((
      select jsonb_agg(
        to_jsonb(pg) - 'tracked_id' || jsonb_build_object(
          'tracked_id', pg.tracked_id,
          'prev_position', pr.position,
          'is_new', (select id from prev) is not null and pr.keyword_norm is null,
          'city_position', (
            select kr.position from public.keyword_ranks kr
            join public.rank_checks rc on rc.id = kr.check_id
            where pg.tracked_id is not null and kr.keyword_id = pg.tracked_id and kr.engine = 'google'
              and rc.status = 'done' and rc.market_id = (select id from home)
            order by rc.checked_at desc limit 1
          )
        )
        order by pg.score desc nulls last, pg.gsc_clicks desc nulls last, pg.keyword_norm
      )
      from page pg
      left join public.rank_scan_keywords pr
        on pr.scan_id = (select id from prev) and pr.keyword_norm = pg.keyword_norm
    ), '[]'::jsonb)
  )
$$;
