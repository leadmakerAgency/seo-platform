-- 0122: a rank run is finished only after all its lookups were sent.
--
-- dfs_finalize_runs() finished any running run that had a check and no lookup still waiting.
-- While a run was being started, another start or a postback could call it in the moment
-- between "Google check created" and "Google lookups recorded": the run was closed with Google
-- marked failed, and the Bing and Maps checks created after that stayed "running" for good
-- (their results were stored, but the checks never got a summary).
-- The tracker now sets rank_runs.posted_at once every engine was sent, and only such runs
-- (or ones stuck for 15 minutes) are finished.

alter table public.rank_runs add column if not exists posted_at timestamptz;
comment on column public.rank_runs.posted_at is
  'When the tracker finished sending every lookup of this run. dfs_finalize_runs waits for it.';

-- Runs from before this column: everything they had to send is long sent.
update public.rank_runs set posted_at = coalesce(started_at, created_at)
  where posted_at is null and status <> 'queued';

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
      -- Every engine's lookups have been sent (0122). A run that crashed while sending is
      -- finished anyway after 15 minutes.
      and (rr.posted_at is not null or rr.started_at < now() - interval '15 minutes')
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


-- Repair the checks this left behind: their lookups all came back and were stored.
update public.rank_checks rc
  set status = case when rc.tasks_done > 0 then 'done'::public.check_status else 'failed'::public.check_status end,
      summary = private.rank_summary(rc.id),
      checked_at = coalesce(rc.checked_at, now())
  where rc.run_id in (
    select c2.run_id from public.rank_checks c2 join public.rank_runs r2 on r2.id = c2.run_id
    where c2.status = 'running' and r2.status <> 'running');

update public.rank_runs rr
  set cost_usd = coalesce((select sum(st.cost_usd) from public.serp_tasks st
                           join public.rank_checks rc on rc.id = st.check_id where rc.run_id = rr.id), 0)
  where rr.cost_usd = 0 and rr.status <> 'running'
    and exists (select 1 from public.serp_tasks st join public.rank_checks rc on rc.id = st.check_id
                where rc.run_id = rr.id and st.cost_usd > 0);

update public.keywords k set first_checked_at = now()
  where k.first_checked_at is null and k.archived_at is null
    and exists (select 1 from public.keyword_ranks kr where kr.keyword_id = k.id);
