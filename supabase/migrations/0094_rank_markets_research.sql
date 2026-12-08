-- Rankings in more than one country, phase 5 (docs/plans/rankings-countries/06-research.md):
-- "Find better keywords" and "Already ranks for" run for one search location.
--
-- - keyword_research_runs.market_id, rank_scans.market_id: the location a run is for. Null means
--   the home location, resolved by the worker (a new client gets its home location on its first
--   run). Existing rows are the home location's.
-- - keyword_candidates.market_id: ideas are per location (their volumes and positions are).
--   The key becomes (client, location, keyword).
-- - Asking for research or a scan takes the location; quotas stay per client per month, and one
--   research run and one scan at a time per client, as before.
-- - Tracking an idea from another location checks it there and at home (new keywords), or adds
--   that location (keywords already tracked).

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.keyword_research_runs
  add column market_id uuid references public.rank_markets (id) on delete cascade;
alter table public.rank_scans
  add column market_id uuid references public.rank_markets (id) on delete cascade;
alter table public.keyword_candidates
  add column market_id uuid references public.rank_markets (id) on delete cascade;

update public.keyword_research_runs r set market_id = m.id
from public.rank_markets m where m.client_id = r.client_id and m.is_home and r.market_id is null;
update public.rank_scans r set market_id = m.id
from public.rank_markets m where m.client_id = r.client_id and m.is_home and r.market_id is null;
update public.keyword_candidates c set market_id = m.id
from public.rank_markets m where m.client_id = c.client_id and m.is_home and c.market_id is null;

-- Ideas written without a location (code from before this change) belong to the home one.
create or replace function private.keyword_candidates_default_market()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.market_id is null then
    select id into new.market_id from public.rank_markets where client_id = new.client_id and is_home;
    if new.market_id is null then
      raise exception 'Pick where this client is checked from first (Rankings settings).' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger keyword_candidates_default_market
  before insert on public.keyword_candidates
  for each row execute function private.keyword_candidates_default_market();

revoke execute on function private.keyword_candidates_default_market() from public, anon;

alter table public.keyword_candidates alter column market_id set not null;
alter table public.keyword_candidates drop constraint keyword_candidates_pkey;
alter table public.keyword_candidates add primary key (client_id, market_id, keyword_norm);

drop index public.keyword_candidates_score_idx;
create index keyword_candidates_score_idx on public.keyword_candidates (client_id, market_id, status, score desc);
create index keyword_candidates_market_idx on public.keyword_candidates (market_id);
create index keyword_research_runs_market_idx on public.keyword_research_runs (market_id);
create index rank_scans_market_idx on public.rank_scans (market_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The live location of this client to use: the one given, else home. Errors for another client's
-- or a removed location.
create or replace function private.rank_market_or_home(p_client_id uuid, p_market_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  if p_market_id is null then
    select id into v from public.rank_markets where client_id = p_client_id and is_home;
    return v;
  end if;
  select id into v from public.rank_markets
  where id = p_market_id and client_id = p_client_id and archived_at is null;
  if v is null then
    raise exception 'That location isn''t checked for this client any more.' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

revoke execute on function private.rank_market_or_home(uuid, uuid) from public, anon;

-- ---------------------------------------------------------------------------
-- Asking for research and scans
-- ---------------------------------------------------------------------------

drop function public.request_keyword_research(uuid, public.research_trigger);

create function public.request_keyword_research(
  p_client_id uuid,
  p_trigger public.research_trigger default 'manual',
  p_market_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim integer;
  used integer;
  rid uuid;
  v_market uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  v_market := private.rank_market_or_home(p_client_id, p_market_id);
  if exists (select 1 from public.keyword_research_runs where client_id = p_client_id and status in ('queued', 'running')) then
    raise exception 'Keyword research is already running for this client.' using errcode = 'P0001';
  end if;
  select research_runs_per_client_month into lim from public.dfs_settings;
  select count(*) into used from public.keyword_research_runs
    where client_id = p_client_id and status <> 'failed'
      and created_at >= (date_trunc('month', now() at time zone 'America/Phoenix') at time zone 'America/Phoenix');
  if used >= lim then
    raise exception 'This client has used its % research runs this month. An admin can raise the limit.', lim
      using errcode = 'P0001';
  end if;
  if private.dfs_month_spend() >= (select monthly_budget_usd from public.dfs_settings) then
    raise exception 'This month''s DataForSEO budget is used up. An admin can raise it in Rankings settings.' using errcode = 'P0001';
  end if;
  insert into public.keyword_research_runs (client_id, trigger, created_by, market_id)
  values (p_client_id, p_trigger, (select auth.uid()), v_market)
  returning id into rid;
  return rid;
end;
$$;

revoke execute on function public.request_keyword_research(uuid, public.research_trigger, uuid) from public, anon;
grant execute on function public.request_keyword_research(uuid, public.research_trigger, uuid) to authenticated, service_role;

drop function public.request_rank_scan(uuid);

create function public.request_rank_scan(p_client_id uuid, p_market_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim integer;
  used integer;
  sid uuid;
  v_market uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  v_market := private.rank_market_or_home(p_client_id, p_market_id);
  if exists (select 1 from public.rank_scans where client_id = p_client_id and status in ('queued', 'running')) then
    raise exception 'A ranking scan is already running for this client.' using errcode = 'P0001';
  end if;
  if not private.client_has_scan_source(p_client_id) then
    raise exception 'Add the client''s website, or connect Search Console or Google Business Profile, first.' using errcode = 'P0001';
  end if;
  select rank_scans_per_client_month into lim from public.dfs_settings;
  select count(*) into used from public.rank_scans
    where client_id = p_client_id and trigger = 'manual' and status <> 'failed'
      and created_at >= (date_trunc('month', now() at time zone 'America/Phoenix') at time zone 'America/Phoenix');
  if used >= coalesce(lim, 4) then
    raise exception 'This client has used its % scans this month. The monthly scan still runs.', coalesce(lim, 4)
      using errcode = 'P0001';
  end if;
  insert into public.rank_scans (client_id, trigger, created_by, market_id)
  values (p_client_id, 'manual', private.current_member_or_null(), v_market)
  returning id into sid;
  perform private.log_rankings(p_client_id, 'rank.scan_requested',
    case when p_market_id is null then '{}'::jsonb else jsonb_build_object('market_id', v_market) end);
  return sid;
end;
$$;

revoke execute on function public.request_rank_scan(uuid, uuid) from public, anon;
grant execute on function public.request_rank_scan(uuid, uuid) to authenticated, service_role;

-- The monthly scan stays the home location's.
create or replace function public.dfs_queue_monthly_scans(p_limit integer default 10)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
  r record;
begin
  for r in
    select rs.client_id
    from public.rank_settings rs
    join public.clients c on c.id = rs.client_id
    where rs.scan_auto
      and c.stage in ('onboarding', 'active')
      and coalesce(rs.scan_next_at, now()) <= now()
      and not exists (select 1 from public.rank_scans s where s.client_id = rs.client_id and s.status in ('queued', 'running'))
      and private.client_has_scan_source(rs.client_id)
    order by rs.scan_next_at nulls first
    limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update of rs skip locked
  loop
    insert into public.rank_scans (client_id, trigger, market_id)
    values (r.client_id, 'monthly', (select id from public.rank_markets where client_id = r.client_id and is_home))
      on conflict (client_id) where status in ('queued', 'running') do nothing;
    update public.rank_settings set scan_next_at = now() + interval '30 days' where client_id = r.client_id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Scans: compare with the same location; keep 6 per location
-- ---------------------------------------------------------------------------

create or replace function public.rank_scan_previous(p_client_id uuid, p_scan_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select s.id from public.rank_scans s
  join public.rank_scans cur on cur.id = p_scan_id
  where s.client_id = p_client_id and s.status in ('done', 'partial') and s.id <> p_scan_id
    and s.market_id is not distinct from cur.market_id
    and s.created_at < cur.created_at
  order by s.created_at desc limit 1
$$;

create or replace function public.finish_rank_scan(p_scan_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.rank_scans;
  v_status public.rank_scan_status := coalesce(nullif(p->>'status', '')::public.rank_scan_status, 'done');
  v_cost numeric;
  v_owner uuid;
  v_to uuid;
  v_home boolean;
begin
  select * into s from public.rank_scans where id = p_scan_id for update;
  if not found then raise exception 'Unknown scan.' using errcode = 'P0001'; end if;
  select coalesce(sum(cost_usd), 0) into v_cost from public.dfs_calls where ref = p_scan_id;
  update public.rank_scans set
    status = v_status,
    step = 5,
    sources = coalesce(p->'sources', sources),
    counts = coalesce(p->'counts', counts),
    error = left(nullif(p->>'error', ''), 500),
    cost_usd = round(v_cost, 4),
    finished_at = now(),
    heartbeat_at = now()
  where id = p_scan_id;

  v_home := s.market_id is null
    or exists (select 1 from public.rank_markets where id = s.market_id and is_home);

  -- last_scan_id is the home location's latest (the Keywords tab's "keep" facts). The monthly
  -- clock restarts after any finished scan of home.
  if v_status in ('done', 'partial') and v_home then
    update public.rank_settings set last_scan_id = p_scan_id, scan_next_at = now() + interval '30 days'
      where client_id = s.client_id;
  end if;

  insert into public.activity_log (actor_id, client_id, action, meta)
  values (s.created_by, s.client_id, case when v_status = 'failed' then 'rank.scan_failed' else 'rank.scan_finished' end,
    jsonb_strip_nulls(coalesce(p->'counts', '{}') || jsonb_build_object('cost', round(v_cost, 2), 'trigger', s.trigger,
      'error', left(nullif(p->>'error', ''), 200),
      'place', case when v_home then null else (select location_name from public.rank_markets where id = s.market_id) end)));

  select owner_id into v_owner from public.clients where id = s.client_id;
  v_to := case when s.trigger = 'manual' then coalesce(s.created_by, v_owner) else v_owner end;
  if v_to is not null then
    insert into public.notifications (recipient_id, kind, client_id) values (v_to, 'rank_scan_finished', s.client_id);
  end if;

  delete from public.rank_scans
  where client_id = s.client_id and market_id is not distinct from s.market_id
    and status not in ('queued', 'running')
    and id not in (
      select id from public.rank_scans
      where client_id = s.client_id and market_id is not distinct from s.market_id and status not in ('queued', 'running')
      order by created_at desc limit 6
    );
end;
$$;

-- "Position in the city": the scan's own location's latest Google check.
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
  place as (
    select coalesce(
      (select s.market_id from public.rank_scans s where s.id = p_scan_id),
      (select m.id from public.rank_markets m where m.client_id = p_client_id and m.is_home)
    ) as id
  ),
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
              and rc.status = 'done' and rc.market_id = (select id from place)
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

-- ---------------------------------------------------------------------------
-- Tracking from research or a scan, in a location
-- ---------------------------------------------------------------------------

-- add_keywords, then: in the home location nothing changes (new keywords get every location, as
-- from the Add dialog). In another location, new keywords are checked there and at home; keywords
-- already tracked get that location added.
create or replace function public.track_keywords_here(
  p_client_id uuid,
  p_phrases text[],
  p_source public.keyword_source,
  p_topic text default null,
  p_market_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_market uuid;
  v_home uuid;
  v_norms text[];
  v_before uuid[];
  v_now uuid[];
  v_new uuid[];
  v_old uuid[];
  v_result jsonb;
begin
  perform private.require_rankings_manager(p_client_id);
  v_market := private.rank_market_or_home(p_client_id, p_market_id);
  select id into v_home from public.rank_markets where client_id = p_client_id and is_home;
  select coalesce(array_agg(distinct lower(regexp_replace(btrim(x), '\s+', ' ', 'g'))), '{}') into v_norms
  from unnest(coalesce(p_phrases, '{}')) x where btrim(x) <> '';

  select coalesce(array_agg(id), '{}') into v_before from public.keywords
  where client_id = p_client_id and phrase = any (v_norms) and archived_at is null and tracked;

  v_result := public.add_keywords(p_client_id, p_phrases, p_source, p_topic);

  if v_market is null or v_market = v_home then
    return v_result;
  end if;

  select coalesce(array_agg(id), '{}') into v_now from public.keywords
  where client_id = p_client_id and phrase = any (v_norms) and archived_at is null and tracked;
  select coalesce(array_agg(x), '{}') into v_new from unnest(v_now) x where not (x = any (v_before));
  select coalesce(array_agg(x), '{}') into v_old from unnest(v_now) x where x = any (v_before);

  if cardinality(v_new) > 0 then
    perform public.set_keyword_markets(p_client_id, v_new, array[v_market, v_home], 'set');
  end if;
  if cardinality(v_old) > 0 then
    perform public.set_keyword_markets(p_client_id, v_old, array[v_market], 'add');
  end if;
  return v_result;
end;
$$;

revoke execute on function public.track_keywords_here(uuid, text[], public.keyword_source, text, uuid) from public, anon;
grant execute on function public.track_keywords_here(uuid, text[], public.keyword_source, text, uuid) to authenticated, service_role;

drop function public.track_candidate(uuid, text);

create function public.track_candidate(p_client_id uuid, p_keyword_norm text, p_market_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_market uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  v_market := private.rank_market_or_home(p_client_id, p_market_id);
  select phrase, topic into c from public.keyword_candidates
    where client_id = p_client_id and market_id = v_market and keyword_norm = p_keyword_norm;
  if not found then
    raise exception 'That suggestion isn''t there any more.' using errcode = 'P0001';
  end if;
  return public.track_keywords_here(p_client_id, array[c.phrase], 'research', c.topic, v_market);
end;
$$;

revoke execute on function public.track_candidate(uuid, text, uuid) from public, anon;
grant execute on function public.track_candidate(uuid, text, uuid) to authenticated, service_role;

drop function public.set_candidate_status(uuid, text, boolean, text);

create function public.set_candidate_status(
  p_client_id uuid,
  p_keyword_norm text,
  p_dismiss boolean,
  p_reason text default null,
  p_market_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_market uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  v_market := private.rank_market_or_home(p_client_id, p_market_id);
  update public.keyword_candidates
    set status = case when p_dismiss then 'dismissed'::public.candidate_status else 'new'::public.candidate_status end,
        dismiss_reason = case when p_dismiss then left(nullif(btrim(coalesce(p_reason, '')), ''), 300) end,
        decided_by = (select auth.uid()), decided_at = now(), updated_at = now()
    where client_id = p_client_id and market_id = v_market and keyword_norm = p_keyword_norm and status <> 'tracked';
end;
$$;

revoke execute on function public.set_candidate_status(uuid, text, boolean, text, uuid) from public, anon;
grant execute on function public.set_candidate_status(uuid, text, boolean, text, uuid) to authenticated, service_role;
