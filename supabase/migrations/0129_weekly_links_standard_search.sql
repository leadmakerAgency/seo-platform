-- Backlinks, plan 13 Phase 3: Standard Search fills the One-time and the Weekly tab.
--   backlink_footprints.links     which tab a search phrase looks for
--   request_backlink_discovery    + p_looks_for (both / onetime / weekly); "both" = 36 + 24 of the 60
--   rerank_backlinks              sorts saved results into both tabs, also what an earlier review hid
--   dfs_apply_shortlist           what to do, country fit, matches; "not related enough"; moves to
--                                 Weekly; the site's real name
--   dfs_store_backlink_candidates a new search doesn't bring back what the review hid: the review decides
-- Callers of before this file keep working (new fields and the new parameter are optional).
-- docs/plans/backlinks/13-one-time-and-weekly-links.md, section 7, Phase 3.

alter table public.backlink_footprints
  add column links text not null default 'onetime' check (links in ('onetime', 'weekly'));
comment on column public.backlink_footprints.links is 'The tab this search looks for: a place to get listed once, or a place to post again and again.';

-- Searches we already had that find places to post on.
update public.backlink_footprints set links = 'weekly', updated_at = now()
where template in ('{topic} forum', '{topic} community', '{topic} write for us', '{topic} blog', '{topic} blog {place}',
  '{industry} blog write for us', '{industry} guest post');
update public.backlink_footprints set buyer = '{b2b,b2c,both}', updated_at = now() where template = '{topic} forum';
update public.backlink_footprints set reach = '{local,national,global}', updated_at = now()
where template in ('{topic} community', '{topic} write for us');

-- Plain words only: Google operators cost five times more.
insert into public.backlink_footprints (template, scope, reach, buyer, offering, site_type, priority, links) values
  ('{topic} subreddit', 'topic', '{local,national,global}', '{b2b,b2c,both}', '{services,software,products}', 'communities', 60, 'weekly'),
  ('{topic} facebook group {place}', 'topic', '{local,national,global}', '{b2b,b2c,both}', '{services,software,products}', 'communities', 61, 'weekly'),
  ('{topic} community {place}', 'topic', '{local,national,global}', '{b2b,b2c,both}', '{services,software,products}', 'communities', 62, 'weekly'),
  ('{topic} quora space', 'topic', '{local,national,global}', '{b2b,b2c,both}', '{services,software,products}', 'communities', 63, 'weekly'),
  ('{topic} medium publication', 'topic', '{local,national,global}', '{b2b,b2c,both}', '{services,software,products}', 'guest_posts', 64, 'weekly'),
  ('{topic} linkedin group', 'topic', '{national,global}', '{b2b,both}', '{services,software,products}', 'communities', 65, 'weekly'),
  ('{topic} pinterest board', 'topic', '{local,national,global}', '{b2c,both}', '{services,software,products}', 'communities', 66, 'weekly'),
  -- One-time: the phrases that moved to Weekly left national and global clients with few of these.
  ('{topic} directory', 'topic', '{national,global}', '{b2b,b2c,both}', '{services,software,products}', 'directories', 32, 'onetime'),
  ('best {topic} companies', 'topic', '{national,global}', '{b2b,b2c,both}', '{services}', 'review_platforms', 34, 'onetime')
on conflict (template) do nothing;

-- The new parameter has a default, so the old four-argument call still finds this function.
drop function public.request_backlink_discovery(uuid, uuid[], jsonb, integer);
create or replace function public.request_backlink_discovery(
  p_client_id uuid, p_target_ids uuid[], p_queries jsonb, p_brief_version integer,
  p_looks_for text default 'onetime'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  b public.backlink_briefs%rowtype;
  rid uuid;
  ids uuid[];
  n_ok integer;
  recent record;
  lim integer;
  used integer;
  n_queries integer;
  n_weekly integer;
  bad text;
  missing text[];
  problem text;
begin
  perform private.require_backlinks_worker(p_client_id);
  if p_looks_for is null or p_looks_for not in ('both', 'onetime', 'weekly') then
    raise exception 'Choose what to look for.' using errcode = '22023';
  end if;
  select id, stage into c from public.clients where id = p_client_id;
  if not found then
    raise exception 'Client not found.' using errcode = 'P0002';
  end if;
  if c.stage in ('paused', 'churned') then
    raise exception 'This client is paused or has left. Searches are off.' using errcode = 'P0001';
  end if;

  select id into rid from public.backlink_runs
    where client_id = p_client_id and status in ('queued', 'running');
  if rid is not null then
    return rid;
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
    raise exception 'Pick at least one place to search.' using errcode = 'P0001';
  end if;
  select count(*) into n_ok from public.backlink_targets
    where id = any (ids) and client_id = p_client_id and active;
  if n_ok <> cardinality(ids) then
    raise exception 'Some of these places were removed or turned off. Reload the page.' using errcode = 'P0001';
  end if;

  select t.label, private.backlink_target_last_search(t.id) as at into recent
    from public.backlink_targets t
    where t.id = any (ids) and private.backlink_target_last_search(t.id) > now() - interval '24 hours'
    order by 2 desc limit 1;
  if recent.label is not null then
    raise exception '% was searched in the last 24 hours. Untick it, or try again after %.',
      recent.label,
      to_char((recent.at + interval '24 hours') at time zone 'America/Phoenix', 'Dy FMDD Mon, FMHH12:MI AM')
      using errcode = 'P0001';
  end if;

  -- The planned searches: 1–60, plain words, known footprints and places.
  n_queries := jsonb_array_length(coalesce(p_queries, '[]'::jsonb));
  if n_queries = 0 then
    raise exception 'Nothing to search. Check the brief''s topics and site types.' using errcode = 'P0001';
  end if;
  if n_queries > 60 then
    raise exception 'That is % searches; a search can do 60 at most. Pick fewer places.', n_queries using errcode = 'P0001';
  end if;
  select q->>'query' into bad from jsonb_array_elements(p_queries) q
    where coalesce(char_length(q->>'query'), 0) not between 2 and 300
      or q->>'query' ~ '[:{}"]'
      or (q->>'scope') not in ('geo', 'service', 'industry', 'topic', 'buyer')
      or (nullif(q->>'target_id', '') is not null and not ((q->>'target_id')::uuid = any (ids)))
      or (nullif(q->>'footprint_id', '') is not null and not exists (
        select 1 from public.backlink_footprints f where f.id = (q->>'footprint_id')::uuid))
    limit 1;
  if found then
    raise exception 'One of the planned searches isn''t allowed: %', coalesce(bad, '(empty)') using errcode = 'P0001';
  end if;

  -- "Both" shares the 60: at most 36 for One-time and 24 for Weekly (search-plan.ts has the same numbers).
  if p_looks_for = 'both' then
    select count(*) into n_weekly from jsonb_array_elements(p_queries) q
      join public.backlink_footprints f on f.id = nullif(q->>'footprint_id', '')::uuid
      where f.links = 'weekly';
    if n_weekly > 24 or n_queries - n_weekly > 36 then
      raise exception 'That is % One-time and % Weekly searches; a search can do 36 and 24 at most.',
        n_queries - n_weekly, n_weekly using errcode = 'P0001';
    end if;
  end if;

  select backlink_runs_per_client_month into lim from public.dfs_settings where id;
  select count(*) into used from public.backlink_runs
    where client_id = p_client_id and kind = 'search' and status <> 'failed' and created_at >= private.agency_month_start();
  if used >= lim then
    raise exception 'This client has used its % searches this month. An admin can raise the limit.', lim
      using errcode = 'P0001';
  end if;

  problem := private.backlinks_budget_problem();
  if problem is not null then
    raise exception '%', problem using errcode = 'P0001';
  end if;

  begin
    insert into public.backlink_runs (client_id, created_by, target_ids, kind, looks_for, brief_version, params, queries_total)
    values (p_client_id, (select auth.uid()), ids, 'search', p_looks_for, b.version,
      jsonb_build_object('brief', to_jsonb(b) - 'client_id' - 'updated_by' - 'created_at' - 'updated_at'),
      n_queries)
    returning id into rid;
  exception when unique_violation then
    select id into rid from public.backlink_runs
      where client_id = p_client_id and status in ('queued', 'running');
    return rid;
  end;

  insert into public.backlink_run_queries (run_id, client_id, footprint_id, scope, query, query_norm, target_id)
  select rid, p_client_id, nullif(q->>'footprint_id', '')::uuid, (q->>'scope')::public.footprint_scope,
    btrim(q->>'query'), lower(regexp_replace(btrim(q->>'query'), '\s+', ' ', 'g')),
    nullif(q->>'target_id', '')::uuid
  from jsonb_array_elements(p_queries) q
  on conflict (run_id, target_id, query_norm) do nothing;
  update public.backlink_runs set queries_total = (select count(*) from public.backlink_run_queries where run_id = rid)
    where id = rid;
  return rid;
end;
$$;
revoke all on function public.request_backlink_discovery(uuid, uuid[], jsonb, integer, text) from public, anon;
grant execute on function public.request_backlink_discovery(uuid, uuid[], jsonb, integer, text) to authenticated, service_role;

create or replace function public.rerank_backlinks(p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.backlink_briefs%rowtype;
  rid uuid;
  last_at timestamptz;
  problem text;
begin
  perform private.require_backlinks_worker(p_client_id);
  select * into b from public.backlink_briefs where client_id = p_client_id;
  if b.client_id is null then
    raise exception 'Fill in the strategy brief first.' using errcode = 'P0001';
  end if;
  select id into rid from public.backlink_runs where client_id = p_client_id and status in ('queued', 'running');
  if rid is not null then
    return rid;
  end if;
  if not exists (
    select 1 from public.backlink_opportunities
    where client_id = p_client_id and source = 'search' and decided_by is null
      and (status in ('pending_review', 'reserve')
        or (status = 'filtered' and filter_reason in ('not_relevant', 'ai_rejected', 'moved')))
  ) and not exists (
    select 1 from public.backlink_post_sites
    where client_id = p_client_id and 'standard' = any (found_in) and decided_by is null and space_key <> ''
  ) then
    raise exception 'There are no found places to rank yet. Run Find places first.' using errcode = 'P0001';
  end if;
  select max(created_at) into last_at from public.backlink_runs
    where client_id = p_client_id and kind = 'rerank' and status <> 'failed';
  if last_at > now() - interval '10 minutes' then
    raise exception 'Re-ranked a few minutes ago. Try again after %.',
      to_char((last_at + interval '10 minutes') at time zone 'America/Phoenix', 'FMHH12:MI AM') using errcode = 'P0001';
  end if;
  problem := public.dfs_ai_budget_problem();
  if problem is not null then
    raise exception '%', problem using errcode = 'P0001';
  end if;
  begin
    insert into public.backlink_runs (client_id, created_by, kind, looks_for, brief_version, params)
    values (p_client_id, (select auth.uid()), 'rerank', 'both', b.version,
      jsonb_build_object('brief', to_jsonb(b) - 'client_id' - 'updated_by' - 'created_at' - 'updated_at'))
    returning id into rid;
  exception when unique_violation then
    select id into rid from public.backlink_runs where client_id = p_client_id and status in ('queued', 'running');
  end;
  return rid;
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
    country_fit = coalesce(least(5, greatest(1, it.country_fit)), o.country_fit),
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

create or replace function public.dfs_store_backlink_candidates(p_run_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  run public.backlink_runs%rowtype;
  it jsonb;
  dir record;
  opp record;
  st public.opportunity_status;
  reason text;
  tids uuid[];
  src text;
  n_new integer := 0;
  n_known integer := 0;
begin
  select * into run from public.backlink_runs where id = p_run_id;
  if run.id is null then
    raise exception 'Unknown search %', p_run_id using errcode = 'P0002';
  end if;

  for it in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    insert into public.directories (site_key, domain, rank_target, name, type, geo_scope, country_code, region, city, industries)
    values (
      it->>'site_key', it->>'domain', coalesce(it->>'rank_target', it->>'site_key'),
      left(coalesce(nullif(it->>'name', ''), it->>'site_key'), 200),
      coalesce((it->>'type')::public.directory_type, 'other'),
      coalesce(it->>'geo_scope', 'unknown'), it->>'country_code', it->>'region', it->>'city',
      coalesce(array(select jsonb_array_elements_text(it->'industries')), '{}')
    )
    on conflict (site_key) do update set
      last_seen_at = now(),
      type = case
        when public.directories.type_source = 'auto' and public.directories.type = 'other' then excluded.type
        else public.directories.type end,
      industries = array(select distinct x from unnest(public.directories.industries || excluded.industries) x limit 30)
    returning id, status, is_core into dir;

    src := coalesce(nullif(it->>'source', ''), case when coalesce((it->>'is_core')::boolean, false) then 'core' else 'search' end);
    if src not in ('search', 'core', 'brief') then
      src := 'search';
    end if;
    st := coalesce((it->>'status')::public.opportunity_status, 'reserve');
    if st not in ('pending_review', 'reserve', 'filtered') then
      st := 'reserve';
    end if;
    -- Searched places wait in More until the shortlist picks them; basics go straight to review.
    if st = 'pending_review' and src = 'search' then
      st := 'reserve';
    end if;
    reason := case when st = 'filtered' then coalesce(it->>'filter_reason', 'looks_like_business') end;
    if dir.status = 'blocked' or (not dir.is_core and exists (
      select 1 from public.directories b
      where b.site_key = it->>'domain' and b.status = 'blocked' and b.id <> dir.id
    )) then
      st := 'filtered';
      reason := 'blocked';
    end if;

    tids := array(
      select distinct x::uuid from jsonb_array_elements_text(coalesce(it->'target_ids', '[]'::jsonb)) x
      where x ~ '^[0-9a-f-]{36}$' and x::uuid = any (run.target_ids)
    );

    insert into public.backlink_opportunities as o (
      client_id, directory_id, status, filter_reason, is_core, source, found_url, found_title, found_snippet,
      best_position, is_local, relevance, rule_score, topic_fit, matched_topic, first_run_id, last_run_id, target_ids
    )
    values (
      run.client_id, dir.id, st, reason, src = 'core', src,
      case when it->>'found_url' ~ '^https?://' then left(it->>'found_url', 2000) end,
      left(it->>'found_title', 300), left(it->>'found_snippet', 600),
      (it->>'best_position')::smallint, coalesce((it->>'is_local')::boolean, false),
      least(1, greatest(0, coalesce((it->>'relevance')::numeric, 0))),
      least(1, greatest(0, coalesce((it->>'rule_score')::numeric, (it->>'relevance')::numeric, 0))),
      least(1, greatest(0, coalesce((it->>'topic_fit')::numeric, 0))),
      left(nullif(it->>'matched_topic', ''), 120),
      run.id, run.id, tids
    )
    on conflict (client_id, directory_id) do update set
      last_run_id = excluded.last_run_id,
      target_ids = array(select distinct x from unnest(o.target_ids || excluded.target_ids) x),
      is_core = o.is_core or excluded.is_core,
      source = case when o.source = 'search' then o.source else excluded.source end,
      is_local = o.is_local or excluded.is_local,
      found_url = case when o.found_url is null or excluded.best_position < coalesce(o.best_position, 32767)
        then coalesce(excluded.found_url, o.found_url) else o.found_url end,
      found_title = case when o.found_title is null or excluded.best_position < coalesce(o.best_position, 32767)
        then coalesce(excluded.found_title, o.found_title) else o.found_title end,
      found_snippet = case when o.found_snippet is null or excluded.best_position < coalesce(o.best_position, 32767)
        then coalesce(excluded.found_snippet, o.found_snippet) else o.found_snippet end,
      best_position = least(o.best_position, excluded.best_position),
      relevance = greatest(o.relevance, excluded.relevance),
      rule_score = excluded.rule_score,
      topic_fit = excluded.topic_fit,
      matched_topic = coalesce(excluded.matched_topic, o.matched_topic),
      status = case
        when o.decided_by is not null then o.status
        when excluded.filter_reason = 'blocked' then 'filtered'::public.opportunity_status
        when o.status = 'filtered' and o.filter_reason in ('blocked', 'moved', 'not_relevant', 'ai_rejected') then o.status
        when o.status in ('pending_review', 'reserve') and excluded.status = 'filtered' then o.status
        when o.status = 'filtered' and excluded.status in ('pending_review', 'reserve') then excluded.status
        else o.status end,
      filter_reason = case
        when o.decided_by is not null then o.filter_reason
        when excluded.filter_reason = 'blocked' then 'blocked'
        when o.status = 'filtered' and o.filter_reason in ('blocked', 'moved', 'not_relevant', 'ai_rejected') then o.filter_reason
        when o.status in ('pending_review', 'reserve') and excluded.status = 'filtered' then o.filter_reason
        when o.status = 'filtered' and excluded.status in ('pending_review', 'reserve') then null
        else o.filter_reason end,
      updated_at = now()
    returning o.id, (o.xmax = 0) as inserted into opp;

    if opp.inserted then n_new := n_new + 1; else n_known := n_known + 1; end if;

    insert into public.backlink_opportunity_hits (opportunity_id, client_id, query_id, footprint_id, query, position, url)
    select opp.id, run.client_id, (h->>'query_id')::uuid, nullif(h->>'footprint_id', '')::uuid,
      left(h->>'query', 700), (h->>'position')::smallint,
      case when h->>'url' ~ '^https?://' then left(h->>'url', 2000) end
    from jsonb_array_elements(coalesce(it->'hits', '[]'::jsonb)) h
    where exists (
      select 1 from public.backlink_run_queries q
      where q.id = (h->>'query_id')::uuid and q.client_id = run.client_id
    )
    on conflict (opportunity_id, query_id) do nothing;
  end loop;

  return jsonb_build_object('new', n_new, 'known', n_known);
end;
$$;
