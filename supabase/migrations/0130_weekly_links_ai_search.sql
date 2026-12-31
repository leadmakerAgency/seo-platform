-- Backlinks, plan 13 Phase 4: Shockwave AI Search fills the One-time and the Weekly tab.
--   request_ai_search        + p_looks_for (both / onetime / weekly); "both" may use 20 web searches more
--   dfs_store_ai_prospects   a new search doesn't bring back what the review hid
--   dfs_apply_ai_shortlist   what to do, country fit, matches, the site's real name
--   review_ai_prospects      approving copies those (and the relevance) to the shared list
--   ai_search_quota          what the runs looked for, and the setup version of each tab's last search
--   move_link_kind           a moved AI find keeps its relevance
--   dfs_apply_shortlist, store_post_sites   fix: greatest(1, null) is 1, so a place Claude hadn't read
--                            was saved as "made for another country"; the rows it touched are put right
-- Callers of before this file keep working: the old request_ai_search calls look for One-time only.
-- docs/plans/backlinks/13-one-time-and-weekly-links.md, section 7, Phase 4.

create or replace function public.request_ai_search(
  p_client_id uuid, p_target_ids uuid[], p_options jsonb, p_brief_version integer, p_estimate numeric,
  p_kind text, p_competitors text[], p_looks_for text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  b public.backlink_briefs%rowtype;
  s public.dfs_settings%rowtype;
  rid uuid;
  ids uuid[];
  comps text[];
  n_ok integer;
  used integer;
  missing text[];
  problem text;
  gap boolean;
  -- A competitors run looks only for places that list or link once.
  looks text := case when p_kind = 'competitors' then 'onetime' else p_looks_for end;
begin
  perform private.require_backlinks_worker(p_client_id);
  if p_kind not in ('full', 'competitors') then
    raise exception 'Unknown kind of search.' using errcode = '22023';
  end if;
  if looks is null or looks not in ('both', 'onetime', 'weekly') then
    raise exception 'Choose what to look for.' using errcode = '22023';
  end if;
  select id, stage into c from public.clients where id = p_client_id;
  if not found then
    raise exception 'Client not found.' using errcode = 'P0002';
  end if;
  if c.stage in ('paused', 'churned') then
    raise exception 'This client is paused or has left. Searches are off.' using errcode = 'P0001';
  end if;

  select id into rid from public.ai_search_runs where client_id = p_client_id and status in ('queued', 'running');
  if rid is not null then
    return rid;
  end if;
  if exists (select 1 from public.backlink_runs where client_id = p_client_id and status in ('queued', 'running')) then
    raise exception 'A Standard Search is running for this client. Wait for it to finish.' using errcode = 'P0001';
  end if;

  select * into b from public.backlink_briefs where client_id = p_client_id;
  missing := private.backlink_brief_missing(p_client_id);
  if cardinality(missing) > 0 then
    raise exception '%', array_to_string(missing, '. ') || '.' using errcode = 'P0001';
  end if;
  if b.version is distinct from p_brief_version then
    raise exception 'The strategy brief changed. Reload the page and try again.' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct x), '{}') into ids from unnest(coalesce(p_target_ids, '{}')) x;
  if cardinality(ids) = 0 then
    raise exception 'Pick at least one place.' using errcode = 'P0001';
  end if;
  if cardinality(ids) > 8 then
    raise exception 'Pick 8 places at most for one AI search.' using errcode = 'P0001';
  end if;
  select count(*) into n_ok from public.backlink_targets where id = any (ids) and client_id = p_client_id and active;
  if n_ok <> cardinality(ids) then
    raise exception 'Some of these places were removed or turned off. Reload the page.' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct lower(x)), '{}') into comps from unnest(coalesce(p_competitors, '{}')) x
    where lower(x) ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$';
  gap := p_kind = 'competitors' or coalesce((p_options->>'gap')::boolean, false);
  if p_kind = 'competitors' and cardinality(comps) < 2 then
    raise exception 'Pick at least 2 competitors.' using errcode = 'P0001';
  end if;
  if cardinality(comps) > 5 then
    raise exception 'Pick 5 competitors at most.' using errcode = 'P0001';
  end if;

  select * into s from public.dfs_settings where id;
  if p_kind = 'full' then
    select count(*) into used from public.ai_search_runs
      where client_id = p_client_id and kind = 'full' and status <> 'failed' and created_at >= private.agency_month_start();
    if used >= s.ai_search_runs_per_client_month then
      raise exception 'This client has used its % AI searches this month. An admin can raise the limit.',
        s.ai_search_runs_per_client_month using errcode = 'P0001';
    end if;
  else
    select count(*) into used from public.ai_search_runs
      where client_id = p_client_id and kind = 'competitors' and status <> 'failed' and created_at >= private.agency_month_start();
    if used >= s.ai_gap_runs_per_client_month then
      raise exception 'This client has used its % competitor backlink searches this month. An admin can raise the limit.',
        s.ai_gap_runs_per_client_month using errcode = 'P0001';
    end if;
  end if;
  problem := public.dfs_ai_search_budget_problem();
  if problem is not null then
    raise exception '%', problem using errcode = 'P0001';
  end if;
  -- DataForSEO budget only matters when its link data will be used (the AI-only fallback doesn't).
  if gap and coalesce((p_options->>'use_dataforseo')::boolean, true) then
    problem := private.backlinks_budget_problem();
    if problem is not null then
      raise exception '%', problem using errcode = 'P0001';
    end if;
  end if;
  if p_estimate is null or p_estimate < 0 then
    raise exception 'Missing cost estimate. Reload the page.' using errcode = 'P0001';
  end if;
  if p_estimate > s.ai_search_max_run_usd then
    raise exception 'This search is estimated at $%, over the $% limit for one run. Pick fewer places or kinds of sites.',
      round(p_estimate, 2), s.ai_search_max_run_usd using errcode = 'P0001';
  end if;

  begin
    insert into public.ai_search_runs (client_id, created_by, target_ids, brief_version, estimate_usd, kind, looks_for, competitors, params)
    values (p_client_id, (select auth.uid()), ids, b.version, round(p_estimate, 4), p_kind, looks, comps,
      jsonb_build_object(
        'brief', to_jsonb(b) - 'client_id' - 'updated_by' - 'created_at' - 'updated_at',
        'options', coalesce(p_options, '{}'::jsonb) || jsonb_build_object('gap', gap),
        'caps', jsonb_build_object(
          'max_usd', s.ai_search_max_run_usd,
          -- "Both" has 20 searches more, kept for Weekly (ai-search/config.ts has the same number).
          'max_web_searches', s.ai_search_max_web_searches + case when looks = 'both' then 20 else 0 end,
          'web_search_price', s.web_search_price_usd,
          'gap_max_sites', s.ai_gap_max_sites,
          'gap_min_shared', s.ai_gap_min_shared
        )
      ))
    returning id into rid;
  exception when unique_violation then
    select id into rid from public.ai_search_runs where client_id = p_client_id and status in ('queued', 'running');
    return rid;
  end;
  perform private.log_backlinks(p_client_id, 'backlink.ai_search_started',
    jsonb_build_object('places', cardinality(ids), 'estimate', round(p_estimate, 2), 'kind', p_kind,
      'looks_for', looks, 'competitors', cardinality(comps)));
  return rid;
end;
$$;
revoke all on function public.request_ai_search(uuid, uuid[], jsonb, integer, numeric, text, text[], text) from public, anon;
grant execute on function public.request_ai_search(uuid, uuid[], jsonb, integer, numeric, text, text[], text) to authenticated, service_role;

create or replace function public.request_ai_search(
  p_client_id uuid, p_target_ids uuid[], p_options jsonb, p_brief_version integer, p_estimate numeric,
  p_kind text, p_competitors text[]
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.request_ai_search(p_client_id, p_target_ids, p_options, p_brief_version, p_estimate, p_kind, p_competitors, 'onetime')
$$;

create or replace function public.dfs_store_ai_prospects(p_run_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  run public.ai_search_runs%rowtype;
  it jsonb;
  dir record;
  pid uuid;
  ins boolean;
  st public.opportunity_status;
  reason text;
  out jsonb := '{}'::jsonb;
  n_new integer := 0;
  keep_hidden boolean;
begin
  select * into run from public.ai_search_runs where id = p_run_id;
  if run.id is null then
    raise exception 'Unknown AI search %', p_run_id using errcode = 'P0002';
  end if;

  for it in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    insert into public.directories (site_key, domain, rank_target, name, type)
    values (
      it->>'site_key', it->>'domain', coalesce(it->>'rank_target', it->>'domain'),
      left(coalesce(nullif(it->>'name', ''), it->>'site_key'), 200),
      coalesce((it->>'type')::public.directory_type, 'other')
    )
    on conflict (site_key) do update set last_seen_at = now()
    returning id, status into dir;

    st := case when it->>'status' = 'filtered' then 'filtered'::public.opportunity_status else 'reserve'::public.opportunity_status end;
    reason := case when st = 'filtered' then coalesce(it->>'filter_reason', 'ai_rejected') end;
    if dir.status = 'blocked' then
      st := 'filtered';
      reason := 'blocked';
    end if;

    -- What the review hid stays hidden: "belongs under Weekly" always, "not related enough" until the
    -- setup changes (then this run judges it again).
    select p.status = 'filtered' and p.decided_by is null and (p.filter_reason = 'moved' or (p.filter_reason = 'not_relevant'
        and exists (select 1 from public.ai_search_runs r where r.id = p.last_run_id and r.brief_version is not distinct from run.brief_version)))
      into keep_hidden from public.ai_link_prospects p where p.client_id = run.client_id and p.directory_id = dir.id;

    insert into public.ai_link_prospects as p (
      client_id, directory_id, status, filter_reason, target_ids, category, found_by,
      page_url, page_title, evidence, first_run_id, last_run_id, shared_count, competitor_links
    )
    values (
      run.client_id, dir.id, st, reason,
      array(select distinct x::uuid from jsonb_array_elements_text(coalesce(it->'target_ids', '[]')) x
            where x ~ '^[0-9a-f-]{36}$' and x::uuid = any (run.target_ids)),
      left(coalesce(it->>'category', 'other'), 40),
      array(select distinct left(x, 40) from jsonb_array_elements_text(coalesce(it->'found_by', '[]')) x),
      case when it->>'page_url' ~ '^https?://' then left(it->>'page_url', 2000) end,
      left(it->>'page_title', 300),
      coalesce((select jsonb_agg(e) from (select e from jsonb_array_elements(coalesce(it->'evidence', '[]')) e limit 8) s), '[]'),
      run.id, run.id,
      case when it->>'shared_count' ~ '^\d+$' then least(20, (it->>'shared_count')::int)::smallint end,
      coalesce((select jsonb_agg(e) from (select e from jsonb_array_elements(coalesce(it->'competitor_links', '[]')) e limit 5) s), '[]')
    )
    on conflict (client_id, directory_id) do update set
      last_run_id = excluded.last_run_id,
      target_ids = array(select distinct x from unnest(p.target_ids || excluded.target_ids) x),
      found_by = array(select distinct x from unnest(p.found_by || excluded.found_by) x),
      evidence = coalesce((select jsonb_agg(e) from (
        select e from jsonb_array_elements(excluded.evidence || p.evidence) e limit 8) s), '[]'),
      page_url = case when jsonb_array_length(excluded.competitor_links) > 0 and p.decided_by is null
        then coalesce(excluded.page_url, p.page_url) else coalesce(p.page_url, excluded.page_url) end,
      page_title = coalesce(p.page_title, excluded.page_title),
      category = case when p.decided_by is null then excluded.category else p.category end,
      shared_count = greatest(p.shared_count, excluded.shared_count),
      competitor_links = case when jsonb_array_length(excluded.competitor_links) > 0 then excluded.competitor_links else p.competitor_links end,
      status = case
        when p.decided_by is not null then p.status
        when p.status = 'filtered' and p.filter_reason = 'blocked' or keep_hidden then p.status
        else excluded.status end,
      filter_reason = case
        when p.decided_by is not null then p.filter_reason
        when p.status = 'filtered' and p.filter_reason = 'blocked' or keep_hidden then p.filter_reason
        else excluded.filter_reason end,
      shortlist_rank = case when p.decided_by is null then null else p.shortlist_rank end,
      updated_at = now()
    returning p.id, (p.xmax = 0) into pid, ins;
    if ins then
      n_new := n_new + 1;
    end if;
    out := out || jsonb_build_object(it->>'site_key', pid);
  end loop;
  return jsonb_build_object('ids', out, 'new', n_new);
end;
$$;

create or replace function public.dfs_apply_ai_shortlist(p_run_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  run public.ai_search_runs%rowtype;
  n_review integer;
  n_more integer;
  n_hidden integer;
begin
  select * into run from public.ai_search_runs where id = p_run_id;
  if run.id is null then
    raise exception 'Unknown AI search %', p_run_id using errcode = 'P0002';
  end if;

  update public.ai_link_prospects p set
    status = case it.status
      when 'pending_review' then 'pending_review'::public.opportunity_status
      when 'filtered' then 'filtered'::public.opportunity_status
      else 'reserve'::public.opportunity_status end,
    filter_reason = case when it.status = 'filtered' then coalesce(it.filter_reason, 'ai_rejected') end,
    shortlist_rank = case when it.status = 'pending_review' and it.shortlist_rank between 1 and 30 then it.shortlist_rank end,
    fit = least(100, greatest(0, it.fit)),
    authority = case when it.authority between 1 and 5 then it.authority end,
    verdict = it.verdict,
    reason = left(it.reason, 200),
    action = left(it.action, 200),
    effort = it.effort,
    cost_type = it.cost_type,
    link_type = it.link_type,
    scores = coalesce(it.scores, p.scores),
    what_to_do = coalesce(it.what_to_do, p.what_to_do),
    country_fit = coalesce(case when it.country_fit between 1 and 5 then it.country_fit end, p.country_fit),
    repeatable = coalesce(it.repeatable, p.repeatable),
    matches = coalesce(left(nullif(btrim(it.matches), ''), 200), p.matches),
    updated_at = now()
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as it(
    id uuid, status text, shortlist_rank smallint, filter_reason text, fit smallint, authority smallint,
    verdict text, reason text, action text, effort text, cost_type text, link_type text, scores jsonb,
    what_to_do text, country_fit smallint, repeatable boolean, matches text
  )
  where p.id = it.id and p.client_id = run.client_id and p.decided_by is null
    and not (p.status = 'filtered' and p.filter_reason = 'blocked');

  -- The site's real name, once known. A name the team or the library gave it stays.
  update public.directories d set name = left(btrim(it.name), 200)
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as it(id uuid, name text)
    join public.ai_link_prospects p on p.id = it.id and p.client_id = run.client_id
  where d.id = p.directory_id and d.type_source = 'auto' and not d.is_core and d.updated_by is null
    and nullif(btrim(it.name), '') is not null and d.name <> left(btrim(it.name), 200);

  with ranked as (
    select id, row_number() over (order by shortlist_rank nulls last, fit desc nulls last, created_at) rn
    from public.ai_link_prospects
    where client_id = run.client_id and status = 'pending_review'
  )
  update public.ai_link_prospects p set status = 'reserve', shortlist_rank = null, updated_at = now()
    from ranked r where r.id = p.id and r.rn > 30 and p.decided_by is null;

  select count(*) filter (where status = 'pending_review'), count(*) filter (where status = 'reserve'),
         count(*) filter (where status = 'filtered')
    into n_review, n_more, n_hidden
    from public.ai_link_prospects where client_id = run.client_id;
  return jsonb_build_object('review', n_review, 'more', n_more, 'hidden', n_hidden);
end;
$$;

create or replace function public.review_ai_prospects(
  p_ids uuid[], p_decision text, p_reason public.backlink_reject_reason default null, p_note text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x);
  cid uuid;
  p record;
  n_found integer;
  waiting integer;
  total integer := 0;
begin
  if p_decision not in ('approve', 'reject', 'restore', 'promote') then
    raise exception 'Unknown decision.' using errcode = '22023';
  end if;
  if cardinality(ids) = 0 then
    return 0;
  end if;
  if cardinality(ids) > 500 then
    raise exception 'Review at most 500 places at a time.' using errcode = '22023';
  end if;
  if p_decision = 'reject' and p_reason is null then
    raise exception 'Pick a reason for rejecting.' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'Keep the note under 500 characters.' using errcode = '22023';
  end if;
  select count(*) into n_found from public.ai_link_prospects where id = any (ids);
  if n_found <> cardinality(ids) then
    raise exception 'Some of these places no longer exist. Reload the page.' using errcode = 'P0002';
  end if;
  for cid in select distinct client_id from public.ai_link_prospects where id = any (ids) loop
    perform private.require_backlinks_worker(cid);
  end loop;

  for p in
    select x.*, d.name as dname from public.ai_link_prospects x join public.directories d on d.id = x.directory_id
    where x.id = any (ids) order by x.shortlist_rank nulls last, x.fit desc nulls last
  loop
    if p.status = 'filtered' and p.filter_reason = 'blocked' then
      continue;
    end if;
    if p_decision = 'approve' then
      if p.status = 'approved' then continue; end if;
      update public.ai_link_prospects set status = 'approved', filter_reason = null, shortlist_rank = null,
        reject_reason = null, reject_note = null, decided_by = (select auth.uid()), decided_at = now(), updated_at = now()
        where id = p.id;
      insert into public.backlink_opportunities as o (
        client_id, directory_id, status, source, found_url, found_title, ai_reason, target_ids,
        what_to_do, country_fit, repeatable, matches, ai_fit, decided_by, decided_at
      ) values (
        p.client_id, p.directory_id, 'approved', 'ai', p.page_url, p.page_title, left(p.reason, 200), p.target_ids,
        p.what_to_do, p.country_fit, p.repeatable, p.matches,
        case when p.scores->>'fit' ~ '^[1-5]$' then (p.scores->>'fit')::smallint end,
        (select auth.uid()), now()
      )
      on conflict (client_id, directory_id) do update set
        status = 'approved', filter_reason = null, shortlist_rank = null, reject_reason = null, reject_note = null,
        found_url = coalesce(o.found_url, excluded.found_url), found_title = coalesce(o.found_title, excluded.found_title),
        what_to_do = coalesce(o.what_to_do, excluded.what_to_do), country_fit = coalesce(o.country_fit, excluded.country_fit),
        repeatable = coalesce(o.repeatable, excluded.repeatable), matches = coalesce(o.matches, excluded.matches),
        ai_fit = coalesce(o.ai_fit, excluded.ai_fit),
        decided_by = excluded.decided_by, decided_at = now(), updated_at = now();
    elsif p_decision = 'reject' then
      if p.status = 'rejected' then continue; end if;
      update public.ai_link_prospects set status = 'rejected', filter_reason = null, shortlist_rank = null,
        reject_reason = p_reason, reject_note = nullif(btrim(p_note), ''),
        decided_by = (select auth.uid()), decided_at = now(), updated_at = now()
        where id = p.id;
      -- A place only the AI tab had approved leaves the shared list too.
      update public.backlink_opportunities set status = 'rejected', reject_reason = p_reason,
        reject_note = nullif(btrim(p_note), ''), decided_by = (select auth.uid()), decided_at = now(), updated_at = now()
        where client_id = p.client_id and directory_id = p.directory_id and source = 'ai';
    else
      if p_decision = 'promote' and p.status <> 'reserve' then continue; end if;
      if p_decision = 'restore' and p.status in ('pending_review', 'reserve') then continue; end if;
      select count(*) into waiting from public.ai_link_prospects
        where client_id = p.client_id and status = 'pending_review';
      if waiting >= 30 and p_decision = 'promote' then
        raise exception 'Review already has 30 places. Approve or reject some first.' using errcode = 'P0001';
      end if;
      update public.ai_link_prospects set
        status = case when waiting >= 30 then 'reserve'::public.opportunity_status else 'pending_review'::public.opportunity_status end,
        filter_reason = null, reject_reason = null, reject_note = null,
        decided_by = null, decided_at = null, updated_at = now()
        where id = p.id;
      delete from public.backlink_opportunities
        where client_id = p.client_id and directory_id = p.directory_id and source = 'ai';
    end if;
    total := total + 1;
  end loop;

  if total > 0 then
    perform private.log_backlinks(
      (select client_id from public.ai_link_prospects where id = ids[1]),
      'backlink.ai_reviewed', jsonb_build_object('decision', p_decision, 'count', total,
        'reason', case when p_decision = 'reject' then p_reason end));
  end if;
  return total;
end;
$$;

create or replace function public.ai_search_quota(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.dfs_settings%rowtype;
  used integer;
  used_gap integer;
  r public.ai_search_runs%rowtype;
  last_run public.ai_search_runs%rowtype;
begin
  if not private.can_see_client(p_client_id) then
    return null;
  end if;
  select * into s from public.dfs_settings where id;
  select count(*) filter (where kind = 'full'), count(*) filter (where kind = 'competitors') into used, used_gap
    from public.ai_search_runs
    where client_id = p_client_id and status <> 'failed' and created_at >= private.agency_month_start();
  select * into r from public.ai_search_runs where client_id = p_client_id and status in ('queued', 'running') limit 1;
  select * into last_run from public.ai_search_runs where client_id = p_client_id order by created_at desc limit 1;
  return jsonb_build_object(
    'used', used,
    'limit', s.ai_search_runs_per_client_month,
    'gap_used', used_gap,
    'gap_limit', s.ai_gap_runs_per_client_month,
    'gap_max_sites', s.ai_gap_max_sites,
    'gap_min_shared', s.ai_gap_min_shared,
    'max_run_usd', s.ai_search_max_run_usd,
    'max_web_searches', s.ai_search_max_web_searches,
    'web_search_price', s.web_search_price_usd,
    'weekly_web_searches', 20,
    -- The setup version each tab was last searched with, for "the setup changed since".
    'onetime_version', (select x.brief_version from public.ai_search_runs x where x.client_id = p_client_id
      and x.kind = 'full' and x.status = 'done' and x.looks_for in ('both', 'onetime') order by x.created_at desc limit 1),
    'weekly_version', (select x.brief_version from public.ai_search_runs x where x.client_id = p_client_id
      and x.kind = 'full' and x.status = 'done' and x.looks_for in ('both', 'weekly') order by x.created_at desc limit 1),
    'budget_problem', public.dfs_ai_search_budget_problem(),
    'dfs_budget_problem', private.backlinks_budget_problem(),
    'backlinks_access', s.backlinks_access,
    'dfs_low_balance', s.last_balance_usd is not null and s.last_balance_usd < s.low_balance_usd,
    'standard_running', exists (
      select 1 from public.backlink_runs where client_id = p_client_id and status in ('queued', 'running')),
    'competitors', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'domain', c.domain, 'name', c.name, 'source', c.source,
        'active', c.active, 'evidence', c.evidence) order by c.active desc, c.created_at)
      from public.client_competitors c where c.client_id = p_client_id
    ), '[]'::jsonb),
    'gap_cached_at', (
      select max(g.fetched_at) from public.backlink_gap_cache g
      where g.client_id = p_client_id and g.fetched_at > now() - interval '30 days'
    ),
    'open_run', case when r.id is null then null else jsonb_build_object(
      'id', r.id, 'status', r.status, 'stage', r.stage, 'kind', r.kind, 'looks_for', r.looks_for, 'counts', r.counts, 'created_at', r.created_at,
      'target_ids', to_jsonb(r.target_ids), 'competitors', to_jsonb(r.competitors),
      'cost_usd', r.cost_usd, 'web_searches', r.web_searches,
      'tasks', (
        select coalesce(jsonb_object_agg(stage::text, jsonb_build_object('total', total, 'done', done)), '{}'::jsonb)
        from (
          select stage, count(*) total, count(*) filter (where status in ('done', 'failed', 'skipped')) done
          from public.ai_search_tasks where run_id = r.id group by stage
        ) t
      )
    ) end,
    'last_run', case when last_run.id is null then null else jsonb_build_object(
      'id', last_run.id, 'status', last_run.status, 'kind', last_run.kind, 'looks_for', last_run.looks_for, 'error', last_run.error,
      'counts', last_run.counts, 'created_at', last_run.created_at, 'finished_at', last_run.finished_at
    ) end
  );
end;
$$;

create or replace function public.move_link_kind(p_from text, p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
  cid uuid;
  did uuid;
  was text;
  v_url text;
  v_title text;
  v_why text;
  v_found text;
  v_fit smallint;
  s public.backlink_post_sites;
  d public.directories;
  new_id uuid;
begin
  if p_from = 'onetime' then
    select client_id, directory_id, status::text, found_url, found_title, ai_reason, ai_fit,
        case source when 'manual' then 'manual' when 'ai' then 'ai' when 'ai_visibility' then 'ai' else 'standard' end
      into cid, did, was, v_url, v_title, v_why, v_fit, v_found
      from public.backlink_opportunities where id = p_id for update;
  elsif p_from = 'ai' then
    select client_id, directory_id, status::text, page_url, page_title, reason,
        case when scores->>'fit' ~ '^[1-5]$' then (scores->>'fit')::smallint end, 'ai'
      into cid, did, was, v_url, v_title, v_why, v_fit, v_found
      from public.ai_link_prospects where id = p_id for update;
  elsif p_from = 'weekly' then
    select * into s from public.backlink_post_sites where id = p_id for update;
    cid := s.client_id; did := s.directory_id;
  else
    raise exception 'Unknown list.' using errcode = '22023';
  end if;
  if cid is null then
    raise exception 'This place no longer exists. Reload the page.' using errcode = 'P0002';
  end if;
  perform private.require_backlinks_worker(cid);
  select * into d from public.directories where id = did;

  if p_from <> 'weekly' then
    if d.status = 'blocked' and not d.weekly_ok then
      raise exception 'This site is blocked for all clients.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.backlink_submissions b where b.client_id = cid and b.directory_id = did
               and b.status in ('submitted', 'live')) then
      raise exception 'Work is already done on this listing, so it stays under One-time. Add it to Weekly by hand if you also post there.'
        using errcode = 'P0001';
    end if;
    insert into public.backlink_post_sites as x (client_id, directory_id, catalog_id, found_in, added_from, status, found_url,
      found_title, why, topic_fit, decided_by, decided_at, created_by, updated_by)
    values (cid, did, (select c.id from public.backlink_catalog c where c.directory_id = did), array[v_found], 'moved',
      case when was = 'approved' then 'active' else 'more' end::public.post_site_status,
      v_url, v_title, v_why, case when v_fit between 1 and 5 then v_fit end, me, now(), me, me)
    on conflict (client_id, directory_id, space_key) do update set
      status = case when x.status in ('active', 'paused') then x.status else excluded.status end,
      filter_reason = null, reject_reason = null, reject_note = null, rank_standard = null, rank_ai = null,
      found_in = array(select distinct y from unnest(x.found_in || excluded.found_in) y),
      decided_by = me, decided_at = now(), updated_at = now(), updated_by = me
    returning id into new_id;
    -- Leaves the One-time lists of every search that had it (its To do row is skipped by trigger).
    update public.backlink_opportunities set status = 'filtered', filter_reason = 'moved', shortlist_rank = null,
      reject_reason = null, reject_note = null, decided_by = me, decided_at = now(), updated_at = now()
      where client_id = cid and directory_id = did;
    update public.ai_link_prospects set status = 'filtered', filter_reason = 'moved', shortlist_rank = null,
      reject_reason = null, reject_note = null, decided_by = me, decided_at = now(), updated_at = now()
      where client_id = cid and directory_id = did;
  else
    if d.status = 'blocked' then
      raise exception 'This site takes posts, not listings, so it stays under Weekly.' using errcode = 'P0001';
    end if;
    if s.space_key <> '' then
      raise exception 'A topic place inside a bigger site stays under Weekly.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.backlink_posts where post_site_id = s.id and status <> 'skipped') then
      raise exception 'There are posts planned or live on this site, so it stays under Weekly.' using errcode = 'P0001';
    end if;
    -- AI finds that aren't approved go back to the AI list; everything else to the shared list.
    if 'ai' = any (s.found_in) and not 'standard' = any (s.found_in) and s.status not in ('active', 'paused') then
      insert into public.ai_link_prospects as x (client_id, directory_id, status, page_url, page_title, reason, decided_by, decided_at)
      values (cid, did, 'reserve', s.found_url, s.found_title, left(s.why, 200), me, now())
      on conflict (client_id, directory_id) do update set status = 'reserve', filter_reason = null, reject_reason = null,
        reject_note = null, decided_by = me, decided_at = now(), updated_at = now()
      returning id into new_id;
    else
      insert into public.backlink_opportunities as x (client_id, directory_id, status, source, found_url, found_title, ai_reason,
        decided_by, decided_at)
      values (cid, did, case when s.status in ('active', 'paused') then 'approved' else 'reserve' end::public.opportunity_status,
        case when 'standard' = any (s.found_in) then 'search' when 'ai' = any (s.found_in) then 'ai' else 'manual' end,
        s.found_url, s.found_title, left(s.why, 200), me, now())
      on conflict (client_id, directory_id) do update set
        status = case when x.status = 'approved' then x.status else excluded.status end,
        filter_reason = null, reject_reason = null, reject_note = null, decided_by = me, decided_at = now(), updated_at = now()
      returning id into new_id;
    end if;
    update public.backlink_post_sites set status = 'hidden', filter_reason = 'moved', reject_reason = null, reject_note = null,
      rank_standard = null, rank_ai = null, decided_by = me, decided_at = now(), updated_at = now(), updated_by = me
      where id = s.id;
  end if;
  perform private.log_backlinks(cid, 'backlink.moved',
    jsonb_build_object('site', d.name, 'to', case when p_from = 'weekly' then 'onetime' else 'weekly' end));
  return new_id;
end;
$$;

create or replace function public.dfs_apply_shortlist(p_run_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  run public.backlink_runs%rowtype;
  n_review integer;
  n_more integer;
  n_hidden integer;
begin
  select * into run from public.backlink_runs where id = p_run_id;
  if run.id is null then
    raise exception 'Unknown search %', p_run_id using errcode = 'P0002';
  end if;

  update public.backlink_opportunities o set
    status = case
      when it.status = 'pending_review' then 'pending_review'::public.opportunity_status
      when it.status = 'filtered' then 'filtered'::public.opportunity_status
      else 'reserve'::public.opportunity_status end,
    filter_reason = case when it.status = 'filtered' then coalesce(it.filter_reason, 'ai_rejected') end,
    shortlist_rank = case when it.status = 'pending_review' and it.shortlist_rank between 1 and 30 then it.shortlist_rank end,
    rule_score = coalesce(least(1, greatest(0, it.rule_score)), o.rule_score),
    topic_fit = coalesce(least(1, greatest(0, it.topic_fit)), o.topic_fit),
    matched_topic = coalesce(left(it.matched_topic, 120), o.matched_topic),
    ai_fit = it.ai_fit,
    ai_verdict = it.ai_verdict,
    ai_reason = left(it.ai_reason, 200),
    what_to_do = coalesce(it.what_to_do, o.what_to_do),
    country_fit = coalesce(case when it.country_fit between 1 and 5 then it.country_fit end, o.country_fit),
    repeatable = coalesce(it.repeatable, o.repeatable),
    matches = coalesce(left(nullif(btrim(it.matches), ''), 200), o.matches),
    updated_at = now()
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as it(
    id uuid, status text, shortlist_rank smallint, rule_score numeric, topic_fit numeric,
    matched_topic text, ai_fit smallint, ai_verdict text, ai_reason text, filter_reason text,
    what_to_do text, country_fit smallint, repeatable boolean, matches text
  )
  where o.id = it.id
    and o.client_id = run.client_id
    and o.source = 'search'
    and o.decided_by is null
    and o.status in ('pending_review', 'reserve', 'filtered')
    and not (o.status = 'filtered' and o.filter_reason = 'blocked')
    and (it.filter_reason is null or it.filter_reason in ('ai_rejected', 'competitor', 'excluded_term', 'not_relevant', 'moved'));

  -- The site's real name, once known. A name the team or the library gave it stays.
  update public.directories d set name = left(btrim(it.name), 200)
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as it(id uuid, name text)
    join public.backlink_opportunities o on o.id = it.id and o.client_id = run.client_id
  where d.id = o.directory_id and d.type_source = 'auto' and not d.is_core and d.updated_by is null
    and nullif(btrim(it.name), '') is not null and d.name <> left(btrim(it.name), 200);

  -- Never more than 30 waiting: the lowest ranked go back to More.
  with ranked as (
    select id, row_number() over (order by shortlist_rank nulls last, rule_score desc nulls last, created_at) rn
    from public.backlink_opportunities
    where client_id = run.client_id and source = 'search' and status = 'pending_review'
  )
  update public.backlink_opportunities o set status = 'reserve', shortlist_rank = null, updated_at = now()
    from ranked r where r.id = o.id and r.rn > 30 and o.decided_by is null;

  select count(*) filter (where status = 'pending_review'), count(*) filter (where status = 'reserve'),
         count(*) filter (where status = 'filtered')
    into n_review, n_more, n_hidden
    from public.backlink_opportunities where client_id = run.client_id and source = 'search';
  return jsonb_build_object('review', n_review, 'more', n_more, 'hidden', n_hidden);
end;
$$;

create or replace function public.store_post_sites(p_search text, p_run_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  std boolean := p_search = 'standard';
  cid uuid;
  run_targets uuid[];
  it jsonb;
  dir record;
  s public.backlink_post_sites;
  v_space text;
  v_reason text;
  v_new uuid;
  other_rank smallint;
  picks uuid[] := '{}';
  n_new integer := 0;
begin
  if p_search = 'standard' then
    select client_id, target_ids into cid, run_targets from public.backlink_runs where id = p_run_id;
  elsif p_search = 'ai' then
    select client_id, target_ids into cid, run_targets from public.ai_search_runs where id = p_run_id;
  else
    raise exception 'Unknown search %', p_search using errcode = '22023';
  end if;
  if cid is null then
    raise exception 'Unknown run %', p_run_id using errcode = 'P0002';
  end if;

  for it in
    select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
    order by coalesce((value->>'rank')::integer, 1000)
  loop
    insert into public.directories (site_key, domain, rank_target, name, type)
    values (it->>'site_key', it->>'domain', coalesce(it->>'rank_target', it->>'domain'),
      left(coalesce(nullif(it->>'name', ''), it->>'site_key'), 200),
      coalesce((it->>'type')::public.directory_type, 'other'))
    on conflict (site_key) do update set last_seen_at = now()
    returning id, status, weekly_ok, is_core into dir;

    v_space := lower(left(btrim(coalesce(it->>'space_key', '')), 300));
    v_reason := left(nullif(it->>'hide_reason', ''), 40);
    if (dir.status = 'blocked' and not dir.weekly_ok) or (not dir.is_core and exists (
      select 1 from public.directories b
      where b.site_key = it->>'domain' and b.id <> dir.id and b.status = 'blocked' and not b.weekly_ok)) then
      v_reason := 'blocked';
    elsif v_space = '' and v_reason is null and exists (
      select 1 from public.directories b
      where (b.id = dir.id or b.site_key = it->>'domain') and b.status = 'blocked' and b.weekly_ok) then
      -- A big general site needs a topic place inside it.
      v_reason := 'general_site';
    end if;

    v_new := null;
    insert into public.backlink_post_sites (client_id, directory_id, space_key, found_in, catalog_id)
    values (cid, dir.id, v_space, array[p_search],
      (select c.id from public.backlink_catalog c where c.directory_id = dir.id))
    on conflict (client_id, directory_id, space_key) do nothing
    returning id into v_new;
    if v_new is not null then n_new := n_new + 1; end if;
    select * into s from public.backlink_post_sites
      where client_id = cid and directory_id = dir.id and space_key = v_space for update;

    if s.decided_by is not null then
      update public.backlink_post_sites set
        found_in = array(select distinct x from unnest(s.found_in || p_search) x),
        standard_run_id = case when std then p_run_id else standard_run_id end,
        ai_run_id = case when std then ai_run_id else p_run_id end
      where id = s.id;
      continue;
    end if;

    other_rank := case when std then s.rank_ai else s.rank_standard end;
    -- The other search still suggests it: this search's "no" doesn't hide it.
    if v_reason is not null and v_reason <> 'blocked' and s.status in ('suggested', 'more')
       and s.found_in && array[case when std then 'ai' else 'standard' end] then
      update public.backlink_post_sites set
        rank_standard = case when std then null else rank_standard end,
        rank_ai = case when std then rank_ai else null end,
        status = case when other_rank is null then 'more' else 'suggested' end::public.post_site_status,
        updated_at = now()
      where id = s.id;
      continue;
    end if;

    update public.backlink_post_sites set
      found_in = array(select distinct x from unnest(s.found_in || p_search) x),
      standard_run_id = case when std then p_run_id else standard_run_id end,
      ai_run_id = case when std then ai_run_id else p_run_id end,
      status = case when v_reason is not null then 'hidden' when other_rank is null then 'more' else 'suggested' end::public.post_site_status,
      filter_reason = v_reason,
      rank_standard = case when std or v_reason is not null then null else rank_standard end,
      rank_ai = case when std and v_reason is null then rank_ai end,
      space_name = coalesce(left(nullif(btrim(it->>'space_name'), ''), 160), space_name),
      space_url = coalesce(case when it->>'space_url' ~* '^https?://[^\s]+$' then left(it->>'space_url', 1000) end, space_url),
      post_types = case when jsonb_array_length(coalesce(it->'post_types', '[]')) > 0 then array(
        select distinct x::public.backlink_post_type from jsonb_array_elements_text(it->'post_types') x
        where x = any (enum_range(null::public.backlink_post_type)::text[])) else post_types end,
      topic_fit = coalesce(case when it->>'topic_fit' ~ '^[1-5]$' then (it->>'topic_fit')::smallint end, topic_fit),
      country_fit = coalesce(case when it->>'country_fit' ~ '^[1-5]$' then (it->>'country_fit')::smallint end, country_fit),
      verdict = coalesce(case when it->>'verdict' in ('post_here', 'ok', 'avoid') then it->>'verdict' end, verdict),
      matches = coalesce(left(nullif(it->>'matches', ''), 200), matches),
      why = coalesce(left(nullif(it->>'why', ''), 400), why),
      rules_note = coalesce(left(nullif(it->>'rules_note', ''), 1000), rules_note),
      rules_url = coalesce(case when it->>'rules_url' ~* '^https?://[^\s]+$' then left(it->>'rules_url', 1000) end, rules_url),
      evidence = case when jsonb_typeof(it->'evidence') = 'array' then it->'evidence' else evidence end,
      checked_page = checked_page or coalesce((it->>'checked_page')::boolean, false),
      found_url = coalesce(case when it->>'found_url' ~* '^https?://' then left(it->>'found_url', 2000) end, found_url),
      found_title = coalesce(left(nullif(it->>'found_title', ''), 300), found_title),
      target_ids = array(select distinct x from (
        select unnest(s.target_ids) x union
        select t::uuid from jsonb_array_elements_text(coalesce(it->'target_ids', '[]')) t
        where t ~ '^[0-9a-f-]{36}$' and t::uuid = any (run_targets)) u),
      updated_at = now()
    where id = s.id;
    if v_reason is null and (it->>'rank') is not null then
      picks := picks || s.id;
    end if;
  end loop;

  -- This run's picks first, then what already waited; never more than 30.
  with pool as (
    select x.id, row_number() over (order by (x.decided_by is not null) desc,
      coalesce(array_position(picks, x.id), 1000 + coalesce(case when std then x.rank_standard else x.rank_ai end, 0)),
      x.created_at) as rn
    from public.backlink_post_sites x
    where x.client_id = cid and x.status in ('suggested', 'more')
      and (x.id = any (picks) or (case when std then x.rank_standard else x.rank_ai end) is not null)
  )
  update public.backlink_post_sites x set
    rank_standard = case when std then case when pool.rn <= 30 then pool.rn end else x.rank_standard end,
    rank_ai = case when std then x.rank_ai else case when pool.rn <= 30 then pool.rn end end,
    status = case when pool.rn <= 30 or (case when std then x.rank_ai else x.rank_standard end) is not null
      then 'suggested' else 'more' end::public.post_site_status
  from pool where x.id = pool.id;

  return (select jsonb_build_object('new', n_new,
      'suggested', count(*) filter (where case when std then x.rank_standard else x.rank_ai end is not null),
      'more', count(*) filter (where x.status in ('suggested', 'more') and case when std then x.rank_standard else x.rank_ai end is null),
      'hidden', count(*) filter (where x.status = 'hidden'))
    from public.backlink_post_sites x where x.client_id = cid and p_search = any (x.found_in));
end;
$$;

update public.backlink_opportunities set country_fit = null
where country_fit = 1 and ai_fit is null and what_to_do is null and matches is null;
