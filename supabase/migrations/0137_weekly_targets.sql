-- 0137_weekly_targets: the weekly goal, its reminders and its costs (plan 13, Phase 9).
--   * weekly_links_summary: one read for the Backlinks page, the Overview, the Dashboard and
--     Weekly links, so they always show the same numbers (replaces weekly_links_progress, unused)
--   * Wednesday 07:00 in Phoenix: a reminder when an Active client's week is under half
--   * a message to the account manager when a counted link is gone
--   * the price of a weekly post counts as a paid link in Costs
--   * changing the weekly goal shows in the client's history

-- ---------------------------------------------------------------------------
-- The week's numbers
-- ---------------------------------------------------------------------------

-- Monday and Tuesday are never behind; then half is expected, and all of it at the weekend.
create function private.weekly_links_behind(p_target integer, p_done integer, p_week date, p_today date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_target > 0 and case
    when p_today < p_week + 2 then false
    when p_today < p_week + 5 then p_done * 2 < p_target
    else p_done < p_target
  end
$$;

-- Who works on a client's weekly links: the week's own people, else whoever posted last, else the
-- VA with the latest task for the client, else the account manager.
create function private.weekly_link_workers(p_client_id uuid, p_week date)
returns table (member_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with own as (
    select distinct p.assigned_to as id
    from public.backlink_posts p join public.team_members m on m.id = p.assigned_to and m.status = 'active'
    where p.client_id = p_client_id and p.week_start = p_week and p.status <> 'skipped'
  ),
  other as (
    (select 1 as rank, p.assigned_to as id
     from public.backlink_posts p join public.team_members m on m.id = p.assigned_to and m.status = 'active'
     where p.client_id = p_client_id and p.week_start < p_week
     order by p.week_start desc, p.created_at desc limit 1)
    union all
    (select 2, t.assignee_id
     from public.task_clients tc
     join public.tasks t on t.id = tc.task_id
     join public.team_members m on m.id = t.assignee_id and m.status = 'active' and m.role = 'va'
     where tc.client_id = p_client_id
     order by t.created_at desc limit 1)
    union all
    select 3, c.owner_id
    from public.clients c join public.team_members m on m.id = c.owner_id and m.status = 'active'
    where c.id = p_client_id
  )
  select id from own
  union all
  (select id from other where not exists (select 1 from own) order by rank limit 1)
$$;

-- p_client_ids null: every client the person can see. p_day: any day of the week to show; the
-- month is that day's month. Done and the month's total come from the same rows everywhere:
-- counted posts, and work_items through month_progress.
create function public.weekly_links_summary(p_client_ids uuid[] default null, p_day date default null)
returns table (
  client_id uuid, slug text, name text, avatar_path text, stage public.client_stage,
  week_start date, target integer, done integer, planned integer, on_topic integer, behind boolean,
  workers text[], gone integer, to_check integer,
  month date, month_target integer, month_done integer, month_weekly integer, month_status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := private.agency_today();
  v_day date := least(coalesce(p_day, v_today), v_today);
  w date := private.week_start(v_day);
  m date := private.agency_month(v_day);
begin
  return query
  select c.id, c.slug, c.name, c.avatar_path, c.stage,
    w, c.weekly_links_target::integer, p.done, p.planned, p.on_topic,
    c.stage = 'active' and private.weekly_links_behind(c.weekly_links_target, p.done, w, v_today),
    (select coalesce(array_agg(coalesce(nullif(btrim(t.full_name), ''), split_part(t.email, '@', 1)) order by t.full_name, t.email), '{}')
     from private.weekly_link_workers(c.id, w) x join public.team_members t on t.id = x.member_id),
    p.gone,
    (select count(*)::integer from public.backlink_posts g
     where g.client_id = c.id and g.status = 'live' and g.page_state = 'gone' and g.check_fails >= 2)
    + (select count(*)::integer from public.backlink_submissions g
       where g.client_id = c.id and g.status = 'live' and g.page_state = 'gone' and g.check_fails >= 2),
    m, coalesce(mp.target, 0), coalesce(mp.done, 0),
    (select coalesce(sum(i.quantity), 0)::integer from public.work_items i
     where i.client_id = c.id and i.kind = 'backlinks' and i.source = 'backlink_post' and i.month = m),
    mp.status
  from public.clients c
  cross join lateral (
    select count(*) filter (where b.counted)::integer as done,
      count(*) filter (where b.status in ('planned', 'doing'))::integer as planned,
      count(*) filter (where b.counted and s.on_topic)::integer as on_topic,
      count(*) filter (where b.status = 'gone')::integer as gone
    from public.backlink_posts b left join public.backlink_post_sites s on s.id = b.post_site_id
    where b.client_id = c.id and b.week_start = w
  ) p
  left join lateral (
    select q.target, q.done, q.status from private.month_progress(c.id, m, v_today) q where q.kind = 'backlinks'
  ) mp on true
  where case when p_client_ids is null then c.delete_after is null and c.stage <> 'churned' else c.id = any (p_client_ids) end
    and private.can_see_client(c.id)
  order by c.name;
end;
$$;

drop function public.weekly_links_progress(uuid, date);

-- ---------------------------------------------------------------------------
-- The bell
-- ---------------------------------------------------------------------------

-- One message per person and client while an unread one is waiting, like backlink_follow_ups.
create function private.weekly_links_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := private.agency_today();
  w date := private.week_start(today);
  n integer;
begin
  insert into public.notifications (recipient_id, kind, client_id)
  select x.member_id, 'weekly_links_due', c.id
  from public.clients c
  cross join lateral private.weekly_link_workers(c.id, w) x
  where c.stage = 'active' and c.delete_after is null and c.weekly_links_target > 0
    and private.weekly_links_behind(c.weekly_links_target,
      (select count(*)::integer from public.backlink_posts p where p.client_id = c.id and p.week_start = w and p.counted), w, today)
    and not exists (
      select 1 from public.notifications o
      where o.recipient_id = x.member_id and o.kind = 'weekly_links_due' and o.client_id = c.id and o.read_at is null
    );
  get diagnostics n = row_count;
  return n;
end;
$$;

-- To the account manager, or to every admin and manager when the client has none. Whoever marked
-- the link as gone already knows.
create function private.backlink_gone_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
begin
  insert into public.notifications (recipient_id, kind, client_id, actor_id)
  select m.id, 'backlink_gone', c.id, me
  from public.clients c
  left join public.team_members o on o.id = c.owner_id and o.status = 'active'
  join public.team_members m on m.status = 'active'
    and case when o.id is not null then m.id = o.id else m.role in ('admin', 'manager') end
  where c.id = new.client_id and c.delete_after is null and m.id is distinct from me
    and not exists (
      select 1 from public.notifications x
      where x.recipient_id = m.id and x.kind = 'backlink_gone' and x.client_id = c.id and x.read_at is null
    );
  return null;
end;
$$;

-- Twice: when the checker found no page a second time (a person decides), and when a person marks it.
create trigger backlink_posts_gone_notice
  after update of status, check_fails on public.backlink_posts
  for each row when (
    (old.counted and old.status = 'live' and new.status = 'gone')
    or (new.counted and new.status = 'live' and new.page_state = 'gone' and new.check_fails >= 2 and old.check_fails < 2)
  ) execute function private.backlink_gone_notice();

-- A listing goes back to Doing; decide_link_check leaves the reason in app.submission_note.
create trigger backlink_submissions_gone_notice
  after update of status, check_fails on public.backlink_submissions
  for each row when (
    (old.status = 'live' and new.status <> 'live' and current_setting('app.submission_note', true) = 'The link is gone')
    or (new.status = 'live' and new.page_state = 'gone' and new.check_fails >= 2 and old.check_fails < 2)
  ) execute function private.backlink_gone_notice();

-- ---------------------------------------------------------------------------
-- Costs: listings and weekly posts that were paid for
-- ---------------------------------------------------------------------------

create view private.paid_links as
  select s.id, s.client_id, s.cost_usd as usd, s.cost_note as note, s.listing_url as url, s.created_at,
    coalesce(s.submitted_on, (s.created_at at time zone 'America/Phoenix')::date) as paid_on
  from public.backlink_submissions s
  where s.cost_usd > 0
  union all
  select p.id, p.client_id, p.cost_usd, 'Weekly link on ' || p.site_name, p.live_url, p.created_at,
    coalesce(p.live_on, (p.created_at at time zone 'America/Phoenix')::date)
  from public.backlink_posts p
  where p.cost_usd > 0;

-- Same as 0109, with the weekly posts added to the paid links.
create or replace function private.costs_by_client(p_month date)
returns table (client_ref uuid, dfs numeric, ai numeric, zernio numeric, links numeric, dfs_calls bigint, ai_calls bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with r as (select * from private.month_range(p_month)),
  d as (
    select c.client_ref, sum(c.cost_usd) usd, count(*) n
    from public.dfs_calls c, r
    where c.cost_usd > 0 and c.created_at >= r.starts and c.created_at < r.ends
    group by 1
  ),
  a as (
    select c.client_ref, sum(c.cost_usd) usd, count(*) n
    from public.ai_calls c, r
    where c.cost_usd > 0 and c.created_at >= r.starts and c.created_at < r.ends
    group by 1
  ),
  z as (
    select v.client_ref, sum(v.amount_usd) usd
    from public.vendor_costs v
    where v.vendor = 'zernio' and v.month = p_month
    group by 1
  ),
  l as (
    select x.client_id as client_ref, sum(x.usd) usd
    from private.paid_links x
    where x.paid_on >= p_month and x.paid_on < (p_month + interval '1 month')::date
    group by 1
  ),
  k as (
    select d.client_ref from d union select a.client_ref from a
    union select z.client_ref from z union select l.client_ref from l
  )
  select k.client_ref,
         coalesce(d.usd, 0), coalesce(a.usd, 0), coalesce(z.usd, 0), coalesce(l.usd, 0),
         coalesce(d.n, 0), coalesce(a.n, 0)
  from k
  left join d on d.client_ref is not distinct from k.client_ref
  left join a on a.client_ref is not distinct from k.client_ref
  left join z on z.client_ref is not distinct from k.client_ref
  left join l on l.client_ref is not distinct from k.client_ref
$$;

-- Same as 0109, with the weekly posts in the list of paid links.
create or replace function public.costs_client_month(p_client uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_starts timestamptz;
  v_ends timestamptz;
  v_client jsonb;
  v_totals jsonb;
  v_hist jsonb;
  v_areas jsonb;
  v_zernio jsonb;
  v_links jsonb;
  v_accounts jsonb;
  v_runs jsonb;
  v_calls jsonb;
  v_fixed numeric := 0;
  v_fixed_rec record;
  v_active int;
begin
  if not (select private.has_role('{admin}')) then
    raise exception 'Only admins can see costs.' using errcode = '42501';
  end if;
  select starts, ends into v_starts, v_ends from private.month_range(v_month);

  select jsonb_build_object('id', p_client, 'name', coalesce(c.name, dc.name, 'Deleted client'),
                            'slug', c.slug, 'deleted', c.id is null, 'stage', c.stage)
  into v_client
  from (select p_client id) x
  left join public.clients c on c.id = x.id
  left join lateral (
    select d.name from public.deleted_clients d where d.client_id = x.id order by d.requested_at desc limit 1
  ) dc on true;

  select * into v_fixed_rec from private.fixed_for_month(v_month);
  select count(*) into v_active from private.cost_split_clients();
  if v_active > 0 and p_client in (select private.cost_split_clients()) then
    v_fixed := round(v_fixed_rec.split_total / v_active, 4);
  end if;

  select jsonb_build_object('dfs', coalesce(b.dfs, 0), 'ai', coalesce(b.ai, 0),
                            'zernio', coalesce(b.zernio, 0), 'links', coalesce(b.links, 0),
                            'fixed', v_fixed,
                            'total', coalesce(b.dfs + b.ai + b.zernio + b.links, 0) + v_fixed)
  into v_totals
  from (select 1) one
  left join private.costs_by_client(v_month) b on b.client_ref = p_client;

  -- The 3 months before, without fixed bills (for "usual" spend).
  select jsonb_agg(jsonb_build_object('month', m, 'total', coalesce(t, 0)) order by m)
  into v_hist
  from (
    select m, (select b.dfs + b.ai + b.zernio + b.links from private.costs_by_client(m) b where b.client_ref = p_client) t
    from (select (v_month - make_interval(months => g))::date m from generate_series(1, 3) g) mm
  ) h;

  with x as (
    select private.cost_area(c.feature) area, c.cost_usd dfs, 0::numeric ai
    from public.dfs_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
    union all
    select private.cost_area(c.feature), 0, c.cost_usd
    from public.ai_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
  )
  select coalesce(jsonb_agg(jsonb_build_object('area', area, 'dfs', dfs, 'ai', ai, 'calls', n)
                            order by dfs + ai desc), '[]'::jsonb)
  into v_areas
  from (select area, sum(dfs) dfs, sum(ai) ai, count(*) n from x group by area) g;

  select coalesce(jsonb_agg(jsonb_build_object('product', v.product, 'usd', v.amount_usd) order by v.amount_usd desc), '[]'::jsonb)
  into v_zernio
  from public.vendor_costs v
  where v.vendor = 'zernio' and v.month = v_month and v.client_ref = p_client;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'usd', x.usd, 'note', x.note, 'url', x.url, 'on', x.paid_on)
           order by x.created_at desc), '[]'::jsonb)
  into v_links
  from private.paid_links x
  where x.client_id = p_client and x.paid_on >= v_month and x.paid_on < (v_month + interval '1 month')::date;

  -- Zernio accounts and the days each was connected this month (UTC days, as Zernio bills).
  select coalesce(jsonb_agg(jsonb_build_object(
           'platform', a.platform, 'name', coalesce(a.display_name, a.username, a.location_name),
           'status', a.status, 'days', greatest(0,
             (least(coalesce(a.removed_at, now()), v_month::timestamptz + interval '1 month')::date
              - greatest(coalesce(a.connected_at, a.created_at), v_month::timestamptz)::date) + 1))
           order by a.platform), '[]'::jsonb)
  into v_accounts
  from public.social_accounts a
  where a.client_id = p_client
    and coalesce(a.connected_at, a.created_at) < v_month::timestamptz + interval '1 month'
    and (a.removed_at is null or a.removed_at >= v_month::timestamptz);

  -- The most expensive runs (DataForSEO and Claude together, grouped by run).
  with x as (
    select c.ref, c.feature, c.cost_usd, c.created_at from public.dfs_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends and c.ref is not null
    union all
    select c.ref, c.feature, c.cost_usd, c.created_at from public.ai_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends and c.ref is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object('ref', ref, 'feature', feature, 'area', private.cost_area(feature),
                            'usd', usd, 'calls', n, 'at', at) order by usd desc), '[]'::jsonb)
  into v_runs
  from (
    select ref, min(feature) feature, sum(cost_usd) usd, count(*) n, min(created_at) at
    from x group by ref order by sum(cost_usd) desc limit 10
  ) t;

  -- The latest 200 paid calls.
  select coalesce(jsonb_agg(jsonb_build_object('source', source, 'at', at, 'feature', feature,
                            'detail', detail, 'usd', usd) order by at desc), '[]'::jsonb)
  into v_calls
  from (
    select * from (
      select 'dataforseo' source, c.created_at at, c.feature, c.endpoint detail, c.cost_usd usd
      from public.dfs_calls c
      where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
      union all
      select 'claude', c.created_at, c.feature, c.model, c.cost_usd
      from public.ai_calls c
      where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
    ) u order by at desc limit 200
  ) l;

  return jsonb_build_object(
    'month', v_month, 'client', v_client, 'totals', v_totals, 'history', coalesce(v_hist, '[]'::jsonb),
    'areas', v_areas, 'zernio', v_zernio, 'links', v_links, 'accounts', v_accounts,
    'runs', v_runs, 'calls', v_calls, 'fixedPerClient', v_fixed);
end;
$$;

-- ---------------------------------------------------------------------------
-- The client's history (same as 0021, with the weekly goal)
-- ---------------------------------------------------------------------------

create or replace function private.clients_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fields text[] := '{}';
  targets jsonb := '{}';
begin
  if new.name is distinct from old.name then fields := array_append(fields, 'name'); end if;
  if new.website is distinct from old.website then fields := array_append(fields, 'website'); end if;
  if new.city is distinct from old.city or new.region is distinct from old.region
     or new.country_code is distinct from old.country_code then
    fields := array_append(fields, 'location');
  end if;
  if new.industry is distinct from old.industry then fields := array_append(fields, 'industry'); end if;
  if new.owner_id is distinct from old.owner_id then fields := array_append(fields, 'owner'); end if;
  if new.stage is distinct from old.stage then fields := array_append(fields, 'stage'); end if;
  if new.started_on is distinct from old.started_on then fields := array_append(fields, 'start date'); end if;
  if new.package is distinct from old.package then fields := array_append(fields, 'package'); end if;

  if new.keywords_target is distinct from old.keywords_target then
    targets := targets || jsonb_build_object('keywords', jsonb_build_array(old.keywords_target, new.keywords_target));
  end if;
  if new.backlinks_target is distinct from old.backlinks_target then
    targets := targets || jsonb_build_object('backlinks', jsonb_build_array(old.backlinks_target, new.backlinks_target));
  end if;
  if new.weekly_links_target is distinct from old.weekly_links_target then
    targets := targets || jsonb_build_object('weekly_links', jsonb_build_array(old.weekly_links_target, new.weekly_links_target));
  end if;
  if new.articles_target is distinct from old.articles_target then
    targets := targets || jsonb_build_object('articles', jsonb_build_array(old.articles_target, new.articles_target));
  end if;
  if new.gbp_posts_target is distinct from old.gbp_posts_target then
    targets := targets || jsonb_build_object('gbp_posts', jsonb_build_array(old.gbp_posts_target, new.gbp_posts_target));
  end if;
  if new.review_requests_target is distinct from old.review_requests_target then
    targets := targets || jsonb_build_object('review_requests', jsonb_build_array(old.review_requests_target, new.review_requests_target));
  end if;
  if new.ai_fixes_target is distinct from old.ai_fixes_target then
    targets := targets || jsonb_build_object('ai_fixes', jsonb_build_array(old.ai_fixes_target, new.ai_fixes_target));
  end if;

  if cardinality(fields) > 0 then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (
      (select auth.uid()), new.id, 'client.updated',
      jsonb_build_object('fields', to_jsonb(fields))
        || case when new.stage is distinct from old.stage
             then jsonb_build_object('stage', new.stage) else '{}'::jsonb end
    );
  end if;

  if targets <> '{}'::jsonb then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values ((select auth.uid()), new.id, 'client.targets_changed', jsonb_build_object('changes', targets));
  end if;

  -- This month's promise follows target edits; past months never change.
  if targets <> '{}'::jsonb or new.started_on is distinct from old.started_on then
    delete from public.client_month_plans where client_id = new.id and month = private.agency_month();
    perform private.ensure_month_plan(new.id, private.agency_month());
  end if;

  if targets <> '{}'::jsonb or new.stage is distinct from old.stage
     or new.started_on is distinct from old.started_on then
    perform private.check_client_pace(new.id);
  end if;

  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants and the schedule
-- ---------------------------------------------------------------------------

revoke all on private.paid_links from public, anon, authenticated;
revoke execute on function private.weekly_links_behind(integer, integer, date, date), private.weekly_link_workers(uuid, date),
  private.weekly_links_reminders(), private.backlink_gone_notice(), private.costs_by_client(date) from public, anon, authenticated;
revoke execute on function public.weekly_links_summary(uuid[], date), public.costs_client_month(uuid, date) from public, anon;
grant execute on function public.weekly_links_summary(uuid[], date), public.costs_client_month(uuid, date) to authenticated;

-- Wednesday 07:00 in Phoenix = 14:00 UTC, no daylight saving.
select cron.unschedule(jobid) from cron.job where jobname = 'weekly-links-reminders';
select cron.schedule('weekly-links-reminders', '0 14 * * 3', 'select private.weekly_links_reminders()');
