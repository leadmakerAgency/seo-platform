-- 0127_weekly_links_sites: everything that writes a client's weekly sites (posts: 0128)
-- (docs/plans/backlinks/13-one-time-and-weekly-links.md §6.3). Roles are checked inside; mirrored in
-- src/lib/roles.ts ('backlinks.weekly').

-- ---------------------------------------------------------------------------
-- Results of a search (service role)
-- ---------------------------------------------------------------------------

-- Saves the weekly sites one run found. p_search is 'standard' or 'ai'. Items: {site_key, domain, name, type,
-- space_name, space_url, space_key, rank, hide_reason, post_types, topic_fit, country_fit, verdict, matches, why,
-- rules_note, rules_url, evidence, checked_page, found_url, found_title, target_ids}.
-- A row a person decided on only gains the "found in" label. At most 30 wait per search.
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
      topic_fit = coalesce(least(5, greatest(1, (it->>'topic_fit')::integer))::smallint, topic_fit),
      country_fit = coalesce(least(5, greatest(1, (it->>'country_fit')::integer))::smallint, country_fit),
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

-- ---------------------------------------------------------------------------
-- People: the client's weekly sites
-- ---------------------------------------------------------------------------

-- approve | reject | restore | promote | pause | resume. p_search says which top list "promote" means.
create or replace function public.review_post_sites(
  p_ids uuid[], p_decision text, p_reason public.backlink_reject_reason default null, p_note text default null,
  p_search text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x);
  me uuid := private.current_member_or_null();
  cid uuid;
  s public.backlink_post_sites;
  std boolean;
  waiting integer;
  total integer := 0;
begin
  if p_decision not in ('approve', 'reject', 'restore', 'promote', 'pause', 'resume') then
    raise exception 'Unknown decision.' using errcode = '22023';
  end if;
  if cardinality(ids) = 0 then return 0; end if;
  if cardinality(ids) > 500 then
    raise exception 'Review at most 500 places at a time.' using errcode = '22023';
  end if;
  if p_decision = 'reject' and p_reason is null then
    raise exception 'Pick a reason for rejecting.' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'Keep the note under 500 characters.' using errcode = '22023';
  end if;
  if (select count(*) from public.backlink_post_sites where id = any (ids)) <> cardinality(ids) then
    raise exception 'Some of these places no longer exist. Reload the page.' using errcode = 'P0002';
  end if;
  for cid in select distinct client_id from public.backlink_post_sites where id = any (ids) loop
    perform private.require_backlinks_worker(cid);
  end loop;

  for s in select * from public.backlink_post_sites where id = any (ids)
      order by coalesce(rank_standard, rank_ai, 99), topic_fit desc nulls last for update loop
    if s.status = 'hidden' and s.filter_reason = 'blocked' then continue; end if;
    if p_decision = 'approve' then
      if s.status in ('active', 'paused') then continue; end if;
      update public.backlink_post_sites set status = 'active', filter_reason = null, reject_reason = null, reject_note = null,
        rank_standard = null, rank_ai = null, decided_by = me, decided_at = now(), updated_at = now(), updated_by = me where id = s.id;
    elsif p_decision = 'reject' then
      if s.status = 'rejected' then continue; end if;
      update public.backlink_post_sites set status = 'rejected', filter_reason = null, reject_reason = p_reason,
        reject_note = nullif(btrim(p_note), ''), rank_standard = null, rank_ai = null,
        decided_by = me, decided_at = now(), updated_at = now(), updated_by = me where id = s.id;
    elsif p_decision in ('pause', 'resume') then
      if s.status::text <> (case p_decision when 'pause' then 'active' else 'paused' end) then continue; end if;
      update public.backlink_post_sites set status = case p_decision when 'pause' then 'paused' else 'active' end::public.post_site_status,
        updated_at = now(), updated_by = me where id = s.id;
    else
      std := case when p_search in ('standard', 'ai') and p_search = any (s.found_in) then p_search = 'standard'
                  else 'standard' = any (s.found_in) end;
      if p_decision = 'promote' and (s.status not in ('suggested', 'more')
         or (case when std then s.rank_standard else s.rank_ai end) is not null) then continue; end if;
      if p_decision = 'restore' and s.status not in ('rejected', 'hidden') then continue; end if;
      if s.found_in = array['manual'] then
        if p_decision = 'promote' then continue; end if;
        update public.backlink_post_sites set status = 'active', filter_reason = null, reject_reason = null, reject_note = null,
          decided_by = me, decided_at = now(), updated_at = now(), updated_by = me where id = s.id;
      else
        select count(*) into waiting from public.backlink_post_sites x
          where x.client_id = s.client_id and (case when std then x.rank_standard else x.rank_ai end) is not null;
        if waiting >= 30 and p_decision = 'promote' then
          raise exception 'This list already has 30 places. Approve or reject some first.' using errcode = 'P0001';
        end if;
        update public.backlink_post_sites set
          status = case when waiting >= 30 then 'more' else 'suggested' end::public.post_site_status,
          filter_reason = null, reject_reason = null, reject_note = null,
          rank_standard = case when std and waiting < 30 then (select coalesce(max(x.rank_standard), 0) + 1
              from public.backlink_post_sites x where x.client_id = s.client_id and x.rank_standard < 30) else rank_standard end,
          rank_ai = case when not std and waiting < 30 then (select coalesce(max(x.rank_ai), 0) + 1
              from public.backlink_post_sites x where x.client_id = s.client_id and x.rank_ai < 30) else rank_ai end,
          decided_by = me, decided_at = now(), updated_at = now(), updated_by = me where id = s.id;
      end if;
    end if;
    total := total + 1;
  end loop;

  if total > 0 then
    for cid in select distinct client_id from public.backlink_post_sites where id = any (ids) loop
      perform private.log_backlinks(cid, 'backlink.weekly_reviewed', jsonb_build_object('decision', p_decision, 'count', total,
        'reason', case when p_decision = 'reject' then p_reason end));
    end loop;
  end if;
  return total;
end;
$$;

-- Add a weekly site (from the catalog, or by hand with a normalised address), or edit one (p.id).
create or replace function public.save_post_site(p_client_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
  s public.backlink_post_sites;
  c public.backlink_catalog;
  d public.directories;
  v_key text := lower(btrim(coalesce(p->>'site_key', '')));
  v_domain text := lower(btrim(coalesce(p->>'domain', '')));
  v_url text := btrim(coalesce(p->>'url', ''));
  v_space text := lower(btrim(coalesce(p->>'space_key', '')));
  own text;
  types public.backlink_post_type[];
begin
  perform private.require_backlinks_worker(p_client_id);
  if p ? 'post_types' then
    types := array(select distinct x::public.backlink_post_type from jsonb_array_elements_text(p->'post_types') x);
  end if;

  if nullif(p->>'id', '') is null then
    if nullif(p->>'catalog_id', '') is not null then
      select * into c from public.backlink_catalog where id = (p->>'catalog_id')::uuid and active and cadence in ('weekly', 'both');
      if c.id is null then
        raise exception 'This site isn''t in the weekly catalog. Reload the page.' using errcode = 'P0002';
      end if;
      select * into d from public.directories where id = c.directory_id;
      v_url := coalesce(c.home_url, c.submit_url, 'https://' || d.site_key);
      types := coalesce(types, c.post_types);
    else
      if v_key !~ '^[a-z0-9][a-z0-9.-]*[a-z0-9](/[^\s]*)?$' or char_length(v_key) > 300
         or v_domain !~ '^[a-z0-9][a-z0-9.-]*\.[a-z0-9-]+$' or v_url !~* '^https?://[^\s]+$' or char_length(v_url) > 2000 then
        raise exception 'That doesn''t look like a website address.' using errcode = '22023';
      end if;
      if char_length(btrim(coalesce(p->>'name', ''))) not between 1 and 120 then
        raise exception 'Give the site a name (up to 120 characters).' using errcode = '22023';
      end if;
      select private.website_host(website) into own from public.clients where id = p_client_id;
      if own is not null and (v_domain = own or own like '%.' || v_domain) then
        raise exception 'That''s the client''s own website.' using errcode = 'P0001';
      end if;
      insert into public.directories (site_key, domain, rank_target, name, type, type_source)
      values (v_key, v_domain, v_domain, btrim(p->>'name'), coalesce(nullif(p->>'type', ''), 'community')::public.directory_type, 'manual')
      on conflict (site_key) do nothing;
      select * into d from public.directories where site_key = v_key;
    end if;
    if d.status = 'blocked' and not d.weekly_ok then
      raise exception 'This site is blocked for all clients (%). Ask a manager.', coalesce(d.blocked_reason, 'no reason given')
        using errcode = 'P0001';
    end if;
    select * into s from public.backlink_post_sites
      where client_id = p_client_id and directory_id = d.id and space_key = v_space for update;
    if s.id is null then
      insert into public.backlink_post_sites (client_id, directory_id, catalog_id, space_key, found_in, added_from, status,
        found_url, found_title, post_types, decided_by, decided_at, created_by, updated_by)
      values (p_client_id, d.id, coalesce(c.id, (select x.id from public.backlink_catalog x where x.directory_id = d.id)),
        v_space, '{manual}', case when c.id is null then 'hand' else 'catalog' end, 'active',
        v_url, left(d.name, 300), coalesce(types, '{}'), me, now(), me, me)
      returning * into s;
    elsif s.status in ('suggested', 'more') then
      update public.backlink_post_sites set status = 'active', rank_standard = null, rank_ai = null,
        found_in = array(select distinct x from unnest(s.found_in || 'manual'::text) x), decided_by = me, decided_at = now()
        where id = s.id;
    elsif s.status in ('rejected', 'hidden') then
      raise exception 'This place was % for this client before. Restore it first.',
        case s.status when 'rejected' then 'rejected' else 'hidden' end using errcode = 'P0001';
    end if;
  else
    select * into s from public.backlink_post_sites where id = (p->>'id')::uuid and client_id = p_client_id for update;
    if s.id is null then
      raise exception 'This site no longer exists. Reload the page.' using errcode = 'P0002';
    end if;
  end if;

  if nullif(p->>'login_id', '') is not null and not exists (
    select 1 from public.client_logins l where l.id = (p->>'login_id')::uuid and l.client_id = p_client_id) then
    raise exception 'That login belongs to another client.' using errcode = '22023';
  end if;
  update public.backlink_post_sites set
    space_name = case when p ? 'space_name' then nullif(btrim(p->>'space_name'), '') else space_name end,
    space_url = case when p ? 'space_url' then nullif(btrim(p->>'space_url'), '') else space_url end,
    post_types = coalesce(types, post_types),
    topic_fit = case when p ? 'topic_fit' then nullif(p->>'topic_fit', '')::smallint else topic_fit end,
    country_fit = case when p ? 'country_fit' then nullif(p->>'country_fit', '')::smallint else country_fit end,
    verdict = case when p ? 'verdict' then nullif(p->>'verdict', '') else verdict end,
    matches = case when p ? 'matches' then nullif(btrim(p->>'matches'), '') else matches end,
    why = case when p ? 'why' then nullif(btrim(p->>'why'), '') else why end,
    rules_note = case when p ? 'rules_note' then nullif(btrim(p->>'rules_note'), '') else rules_note end,
    rules_url = case when p ? 'rules_url' then nullif(btrim(p->>'rules_url'), '') else rules_url end,
    checked_page = case when p ? 'checked_page' then (p->>'checked_page')::boolean else checked_page end,
    min_gap_days = coalesce(nullif(p->>'min_gap_days', '')::smallint, min_gap_days),
    max_per_week = coalesce(nullif(p->>'max_per_week', '')::smallint, max_per_week),
    login_id = case when p ? 'login_id' then nullif(p->>'login_id', '')::uuid else login_id end,
    notes = case when p ? 'notes' then nullif(btrim(p->>'notes'), '') else notes end,
    updated_at = now(), updated_by = me
  where id = s.id;
  if nullif(p->>'id', '') is null then
    perform private.log_backlinks(p_client_id, 'backlink.weekly_site_added',
      jsonb_build_object('site', coalesce(nullif(btrim(p->>'space_name'), ''), d.name)));
  end if;
  return s.id;
end;
$$;

-- "Move to Weekly" and "Move to One-time". p_from: 'onetime' (Standard, Manual), 'ai' (AI Search), 'weekly'.
-- Refused once there is work or a link on it. Returns the id of the row it became.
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
    select client_id, directory_id, status::text, page_url, page_title, reason, null::smallint, 'ai'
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

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.review_post_sites(uuid[], text, public.backlink_reject_reason, text, text)',
    'public.save_post_site(uuid, jsonb)',
    'public.move_link_kind(text, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
  revoke execute on function public.store_post_sites(text, uuid, jsonb) from public, anon, authenticated;
  grant execute on function public.store_post_sites(text, uuid, jsonb) to service_role;
end $$;
