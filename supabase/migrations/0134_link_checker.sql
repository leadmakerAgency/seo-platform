-- 0134_link_checker: the link checker starts working (docs/plans/backlinks/13-one-time-and-weekly-links.md, Phase 7).
-- 0128 prepared it; this adds what the app needs to show and run it:
--   the sheet also tells how many looks in a row found no page (check_fails)
--   the job gets the client's name, and leaves out clients who left
--   "Check now" for a few links at once
--   two looks that found no page count as two only when they are about a day apart
--   links that were live before the checker get their first look
--   a person's "I saw the link" ends when the link the checker saw before is no longer there

-- ---------------------------------------------------------------------------
-- The sheet
-- ---------------------------------------------------------------------------

create or replace view private.link_report_rows with (security_invoker = true) as
  select p.client_id, 'post'::text as source, p.id, p.type::text as sheet, p.site_name, p.title, p.live_url as url,
    p.live_on, p.week_start, p.target_url, p.status = 'gone' as gone, p.made_by, p.counted,
    p.page_state, p.link_state, p.indexable, p.checked_at, p.check_note, p.confirmed_at,
    s.on_topic, p.assigned_to, p.created_by, p.import_id, p.created_at, p.check_fails
  from public.backlink_posts p
  left join public.backlink_post_sites s on s.id = p.post_site_id
  where p.status in ('live', 'gone')
  union all
  select b.client_id, 'listing', b.id,
    case when d.type in ('social', 'community', 'news_blog', 'guest_post', 'podcast') then 'profile_creation' else 'listing' end,
    d.name, null, b.listing_url, b.live_on, private.week_start(b.live_on), null, false, 'team', true,
    b.page_state, b.link_state, b.indexable, b.checked_at, b.check_note, b.confirmed_at,
    null, b.assigned_to, b.created_by, null, b.created_at, b.check_fails
  from public.backlink_submissions b
  join public.directories d on d.id = b.directory_id
  where b.status = 'live';

drop function public.link_report(uuid, date, date);
create function public.link_report(p_client_id uuid, p_from date, p_to date)
returns table (
  source text, id uuid, sheet text, site_name text, title text, url text, live_on date, week_start date, target_url text,
  gone boolean, made_by text, counted boolean, page_state public.link_page_state, link_state public.link_found_state,
  indexable boolean, checked_at timestamptz, check_note text, confirmed_at timestamptz, on_topic boolean,
  assigned_to uuid, created_by uuid, import_id uuid, check_fails smallint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_see_client(p_client_id) then
    return;
  end if;
  return query
  select v.source, v.id, v.sheet, v.site_name, v.title, v.url, v.live_on, v.week_start, v.target_url, v.gone, v.made_by, v.counted,
    v.page_state, v.link_state, v.indexable, v.checked_at, v.check_note, v.confirmed_at, v.on_topic, v.assigned_to, v.created_by,
    v.import_id, v.check_fails
  from private.link_report_rows v
  where v.client_id = p_client_id and v.live_on between p_from and p_to
  order by v.live_on, v.created_at, v.id
  limit 5000;
end;
$$;

-- ---------------------------------------------------------------------------
-- The job
-- ---------------------------------------------------------------------------

-- Hands out links due for a check and holds each for an hour, so two jobs never take the same one.
-- Clients who left are skipped; their links are checked again when they come back.
drop function public.claim_link_checks(integer);
create function public.claim_link_checks(p_limit integer default 10)
returns table (source text, id uuid, client_id uuid, url text, website text, client_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := least(100, greatest(1, coalesce(p_limit, 10)));
begin
  return query
  with due as (
    select p.id from public.backlink_posts p
    where p.status = 'live' and p.next_check_at <= now()
      and exists (select 1 from public.clients c where c.id = p.client_id and c.stage <> 'churned')
    order by p.next_check_at limit n for update of p skip locked
  ), upd as (
    update public.backlink_posts p set next_check_at = now() + interval '1 hour' from due where p.id = due.id
    returning p.id, p.client_id, p.live_url
  )
  select 'post'::text, u.id, u.client_id, u.live_url, c.website, c.name from upd u join public.clients c on c.id = u.client_id;
  return query
  with due as (
    select b.id from public.backlink_submissions b
    where b.status = 'live' and b.next_check_at <= now()
      and exists (select 1 from public.clients c where c.id = b.client_id and c.stage <> 'churned')
    order by b.next_check_at limit n for update of b skip locked
  ), upd as (
    update public.backlink_submissions b set next_check_at = now() + interval '1 hour' from due where b.id = due.id
    returning b.id, b.client_id, b.listing_url
  )
  select 'listing'::text, u.id, u.client_id, u.listing_url, c.website, c.name from upd u join public.clients c on c.id = u.client_id;
end;
$$;

-- "Check now": hands a few live links of one client to the app and holds them for an hour, so the job
-- doesn't take them too. If the app stops halfway, the job checks them after that hour.
create function public.request_link_checks(p_client_id uuid, p_posts uuid[], p_listings uuid[])
returns table (source text, id uuid, client_id uuid, url text, website text, client_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_backlinks_worker(p_client_id);
  if coalesce(cardinality(p_posts), 0) + coalesce(cardinality(p_listings), 0) > 20 then
    raise exception 'Check up to 20 links at a time.' using errcode = '22023';
  end if;
  return query
  with upd as (
    update public.backlink_posts p set next_check_at = now() + interval '1 hour'
    where p.client_id = p_client_id and p.status = 'live' and p.id = any (p_posts)
    returning p.id, p.client_id, p.live_url
  )
  select 'post'::text, u.id, u.client_id, u.live_url, c.website, c.name from upd u join public.clients c on c.id = u.client_id;
  return query
  with upd as (
    update public.backlink_submissions b set next_check_at = now() + interval '1 hour'
    where b.client_id = p_client_id and b.status = 'live' and b.id = any (p_listings)
    returning b.id, b.client_id, b.listing_url
  )
  select 'listing'::text, u.id, u.client_id, u.listing_url, c.website, c.name from upd u join public.clients c on c.id = u.client_id;
end;
$$;

-- Again a day after a first "gone", two days after a site had a problem; else a week after going
-- live, then monthly for six months.
create or replace function private.next_link_check(p_live_on date, p_page public.link_page_state, p_fails integer)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when p_page = 'gone' and p_fails < 2 then now() + interval '1 day'
    when p_page = 'error' and private.agency_today() < p_live_on + 180 then now() + interval '2 days'
    when private.agency_today() < p_live_on + 7 then (p_live_on + 7)::timestamptz
    when private.agency_today() < p_live_on + 180 then now() + interval '30 days'
  end
$$;

-- How many looks in a row found no page. A second look on the same day is still the first one.
create function private.link_check_fails(
  p_new public.link_page_state, p_old public.link_page_state, p_checked_at timestamptz, p_fails integer)
returns smallint
language sql
stable
set search_path = ''
as $$
  select (case
    when p_new <> 'gone' then 0
    when p_old = 'gone' and p_fails > 0 and p_checked_at > now() - interval '20 hours' then p_fails
    else least(p_fails + 1, 100)
  end)::smallint
$$;

-- A person's "I saw the link" no longer holds: the page went missing, or the link the checker saw is not there now.
create function private.link_check_changed(
  p_new public.link_page_state, p_old public.link_page_state, p_new_link public.link_found_state, p_old_link public.link_found_state)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_new = 'gone' and p_old is distinct from 'gone')
    or (p_new_link in ('text_only', 'not_found') and coalesce(p_old_link in ('followed', 'nofollow', 'ugc', 'sponsored'), false))
$$;

-- Saves what the checker saw. Skips a row whose link changed meanwhile; never touches status or counting.
create or replace function public.store_link_checks(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in select * from jsonb_to_recordset(coalesce(p_rows, '[]')) as x(
      source text, id uuid, url text, page_state public.link_page_state, link_state public.link_found_state,
      indexable boolean, final_url text, note text) loop
    if r.page_state is null or r.link_state is null then
      continue;
    end if;
    if r.source = 'post' then
      update public.backlink_posts p set page_state = r.page_state, link_state = r.link_state, indexable = r.indexable,
        final_url = left(r.final_url, 2000), check_note = left(r.note, 300), checked_at = now(),
        check_fails = private.link_check_fails(r.page_state, p.page_state, p.checked_at, p.check_fails),
        confirmed_at = case when not private.link_check_changed(r.page_state, p.page_state, r.link_state, p.link_state) then p.confirmed_at end,
        confirmed_by = case when not private.link_check_changed(r.page_state, p.page_state, r.link_state, p.link_state) then p.confirmed_by end,
        next_check_at = private.next_link_check(p.live_on, r.page_state,
          private.link_check_fails(r.page_state, p.page_state, p.checked_at, p.check_fails))
      where p.id = r.id and p.live_url = r.url and p.status = 'live';
    else
      update public.backlink_submissions b set page_state = r.page_state, link_state = r.link_state, indexable = r.indexable,
        final_url = left(r.final_url, 2000), check_note = left(r.note, 300), checked_at = now(),
        check_fails = private.link_check_fails(r.page_state, b.page_state, b.checked_at, b.check_fails),
        confirmed_at = case when not private.link_check_changed(r.page_state, b.page_state, r.link_state, b.link_state) then b.confirmed_at end,
        confirmed_by = case when not private.link_check_changed(r.page_state, b.page_state, r.link_state, b.link_state) then b.confirmed_by end,
        next_check_at = private.next_link_check(b.live_on, r.page_state,
          private.link_check_fails(r.page_state, b.page_state, b.checked_at, b.check_fails))
      where b.id = r.id and b.listing_url = r.url and b.status = 'live';
    end if;
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;

-- Links that went live before the checker existed get their first look too.
update public.backlink_submissions set next_check_at = now()
where status = 'live' and listing_url is not null and checked_at is null and next_check_at is null;
update public.backlink_posts set next_check_at = now()
where status = 'live' and live_url is not null and checked_at is null and next_check_at is null;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on private.link_report_rows from public, anon, authenticated;

revoke execute on function private.link_check_fails(public.link_page_state, public.link_page_state, timestamptz, integer) from public, anon;
revoke execute on function private.link_check_changed(public.link_page_state, public.link_page_state, public.link_found_state, public.link_found_state) from public, anon;

revoke execute on function public.link_report(uuid, date, date) from public, anon;
grant execute on function public.link_report(uuid, date, date) to authenticated, service_role;
revoke execute on function public.request_link_checks(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.request_link_checks(uuid, uuid[], uuid[]) to authenticated, service_role;
revoke execute on function public.claim_link_checks(integer) from public, anon, authenticated;
grant execute on function public.claim_link_checks(integer) to service_role;
