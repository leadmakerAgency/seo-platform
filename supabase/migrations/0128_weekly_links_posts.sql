-- 0128_weekly_links_posts: posts, saved links, link checks and the sheet
-- (docs/plans/backlinks/13-one-time-and-weekly-links.md §6.3).

-- ---------------------------------------------------------------------------
-- People: posts and saved links
-- ---------------------------------------------------------------------------

-- A VA works on their own rows (made by them, assigned to them, or nobody's); managers on any.
create or replace function private.require_post_editor(p public.backlink_posts)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_backlinks_worker(p.client_id);
  if not private.has_role('{admin,manager}') and p.assigned_to is not null
     and (select auth.uid()) is distinct from p.assigned_to and (select auth.uid()) is distinct from p.created_by then
    raise exception 'This post belongs to someone else. Ask a manager.' using errcode = '42501';
  end if;
end;
$$;

-- Not the client's own site, and a real address.
create or replace function private.check_live_url(p_client_id uuid, p_url text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  k text := private.clean_live_url(p_url);
  host text := split_part(split_part(k, '/', 1), '?', 1);
  own text;
begin
  if k is null or char_length(p_url) > 2000 or p_url ~ '\s' or host !~ '\.' then
    return 'Use a full link starting with https://';
  end if;
  select private.website_host(website) into own from public.clients where id = p_client_id;
  if own is not null and (host = own or host like '%.' || own) then
    return 'That''s the client''s own website.';
  end if;
  return null;
end;
$$;

-- Plan, edit or finish one post. Only the fields sent are changed.
create or replace function public.save_backlink_post(p_client_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
  r public.backlink_posts;
  s record;
  was public.backlink_post_status;
  k text;
  problem text;
begin
  perform private.require_backlinks_worker(p_client_id);
  for k in select jsonb_object_keys(coalesce(p, '{}')) loop
    if k not in ('id', 'post_site_id', 'site_name', 'type', 'status', 'week_start', 'title', 'brief', 'draft', 'draft_by',
                 'article_id', 'target_url', 'anchor', 'assigned_to', 'due_on', 'live_url', 'live_on', 'cost_usd', 'notes') then
      raise exception 'Unknown field %.', k using errcode = '22023';
    end if;
  end loop;

  if nullif(p->>'id', '') is not null then
    select * into r from public.backlink_posts where id = (p->>'id')::uuid and client_id = p_client_id for update;
    if r.id is null then
      raise exception 'This post no longer exists. Reload the page.' using errcode = 'P0002';
    end if;
    perform private.require_post_editor(r);
    was := r.status;
  else
    r.id := gen_random_uuid();
    r.client_id := p_client_id;
    r.status := 'planned';
    r.week_start := private.week_start(private.agency_today());
    r.made_by := 'team';
  end if;

  if p ? 'post_site_id' then
    r.post_site_id := nullif(p->>'post_site_id', '')::uuid;
    if r.post_site_id is not null then
      select x.id, x.directory_id, x.status, coalesce(x.space_name, d.name) as name into s
        from public.backlink_post_sites x join public.directories d on d.id = x.directory_id
        where x.id = r.post_site_id and x.client_id = p_client_id;
      if s.id is null then
        raise exception 'That site belongs to another client.' using errcode = '22023';
      end if;
      if was is null and s.status <> 'active' then
        raise exception 'Approve this site before planning a post on it.' using errcode = 'P0001';
      end if;
      r.directory_id := s.directory_id;
      r.site_name := left(s.name, 200);
    end if;
  end if;
  if p ? 'site_name' and r.post_site_id is null then r.site_name := nullif(btrim(p->>'site_name'), ''); end if;
  if r.site_name is null then
    raise exception 'Pick the site.' using errcode = '22023';
  end if;
  if p ? 'type' then r.type := (p->>'type')::public.backlink_post_type; end if;
  if r.type is null then
    raise exception 'Pick what kind of post it is.' using errcode = '22023';
  end if;
  if p ? 'status' then r.status := (p->>'status')::public.backlink_post_status; end if;
  if p ? 'week_start' then r.week_start := private.week_start((p->>'week_start')::date); end if;
  if p ? 'title' then r.title := nullif(btrim(p->>'title'), ''); end if;
  if p ? 'brief' then r.brief := nullif(btrim(p->>'brief'), ''); end if;
  if p ? 'draft' then r.draft := nullif(btrim(p->>'draft'), ''); end if;
  if p ? 'draft_by' then r.draft_by := nullif(p->>'draft_by', ''); end if;
  if p ? 'target_url' then r.target_url := nullif(btrim(p->>'target_url'), ''); end if;
  if p ? 'anchor' then r.anchor := nullif(btrim(p->>'anchor'), ''); end if;
  if p ? 'due_on' then r.due_on := nullif(p->>'due_on', '')::date; end if;
  if p ? 'live_url' then r.live_url := nullif(btrim(p->>'live_url'), ''); end if;
  if p ? 'live_on' then r.live_on := nullif(p->>'live_on', '')::date; end if;
  if p ? 'cost_usd' then r.cost_usd := nullif(p->>'cost_usd', '')::numeric; end if;
  if p ? 'notes' then r.notes := nullif(btrim(p->>'notes'), ''); end if;
  if p ? 'article_id' then
    r.article_id := nullif(p->>'article_id', '')::uuid;
    if r.article_id is not null and not exists (
      select 1 from public.content_articles a where a.id = r.article_id and a.client_id = p_client_id) then
      raise exception 'That article belongs to another client.' using errcode = '22023';
    end if;
  end if;
  if p ? 'assigned_to' then
    r.assigned_to := nullif(p->>'assigned_to', '')::uuid;
    if r.assigned_to is not null and not exists (
      select 1 from public.team_members m where m.id = r.assigned_to and m.status = 'active' and m.role in ('admin', 'manager', 'va')) then
      raise exception 'Assign it to an active admin, manager or VA.' using errcode = '22023';
    end if;
  end if;

  if r.live_url is not null then
    problem := private.check_live_url(p_client_id, r.live_url);
    if problem is not null then
      raise exception '%', problem using errcode = '22023';
    end if;
  end if;
  if r.status in ('live', 'gone') then
    if r.live_url is null then
      raise exception 'Paste the live link first.' using errcode = 'P0001';
    end if;
    r.live_on := coalesce(r.live_on, private.agency_today());
    if r.live_on > private.agency_today() then
      raise exception 'The live date can''t be in the future.' using errcode = '22023';
    end if;
  else
    r.live_on := null;
  end if;

  begin
    if was is null then
      insert into public.backlink_posts (id, client_id, post_site_id, directory_id, site_name, type, status, week_start, title,
        brief, draft, draft_by, article_id, target_url, anchor, assigned_to, due_on, live_url, live_on, made_by, cost_usd,
        notes, created_by, updated_by)
      values (r.id, r.client_id, r.post_site_id, r.directory_id, r.site_name, r.type, r.status, r.week_start, r.title,
        r.brief, r.draft, r.draft_by, r.article_id, r.target_url, r.anchor, r.assigned_to, r.due_on, r.live_url, r.live_on,
        r.made_by, r.cost_usd, r.notes, me, me);
    else
      update public.backlink_posts set post_site_id = r.post_site_id, directory_id = r.directory_id, site_name = r.site_name,
        type = r.type, status = r.status, week_start = r.week_start, title = r.title, brief = r.brief, draft = r.draft,
        draft_by = r.draft_by, article_id = r.article_id, target_url = r.target_url, anchor = r.anchor,
        assigned_to = r.assigned_to, due_on = r.due_on, live_url = r.live_url, live_on = r.live_on, cost_usd = r.cost_usd,
        notes = r.notes, updated_at = now(), updated_by = me
      where id = r.id;
    end if;
  exception when unique_violation then
    raise exception '%', case when sqlerrm like 'This link%' then sqlerrm else 'This link is already saved for this client.' end
      using errcode = 'P0001';
  end;
  if r.status = 'live' and was is distinct from 'live' then
    perform private.log_backlinks(p_client_id, 'backlink.weekly_live', jsonb_build_object('site', r.site_name, 'type', r.type));
  end if;
  return r.id;
end;
$$;

create or replace function public.delete_backlink_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_posts;
begin
  select * into r from public.backlink_posts where id = p_id for update;
  if r.id is null then
    raise exception 'This post no longer exists. Reload the page.' using errcode = 'P0002';
  end if;
  perform private.require_post_editor(r);
  delete from public.backlink_posts where id = p_id;
  perform private.log_backlinks(r.client_id, 'backlink.weekly_deleted',
    jsonb_build_object('site', r.site_name, 'type', r.type, 'was', r.status));
end;
$$;

-- Paste or import links that are already live. Rows: {url, type, live_on, title, site_name, target_url}.
-- Call again with the returned import id for more than 200 rows. p_made_by 'vendor' never counts.
create or replace function public.log_backlink_posts(
  p_client_id uuid, p_rows jsonb, p_made_by text default 'team', p_file_name text default null, p_import_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
  imp public.backlink_link_imports;
  row_ jsonb;
  i integer := 0;
  host text;
  site record;
  v_on date;
  problem text;
  n_added integer := 0;
  dup jsonb := '[]';
  refused jsonb := '[]';
begin
  perform private.require_backlinks_worker(p_client_id);
  if p_made_by not in ('team', 'vendor') then
    raise exception 'Say who made these links.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 200 then
    raise exception 'Add between 1 and 200 links at a time.' using errcode = '22023';
  end if;
  if p_import_id is null then
    insert into public.backlink_link_imports (client_id, file_name, made_by, created_by)
    values (p_client_id, left(nullif(btrim(p_file_name), ''), 200), p_made_by, me) returning * into imp;
  else
    select * into imp from public.backlink_link_imports
      where id = p_import_id and client_id = p_client_id and undone_at is null and created_by is not distinct from me for update;
    if imp.id is null then
      raise exception 'This import can''t take more links.' using errcode = 'P0002';
    end if;
  end if;

  for row_ in select value from jsonb_array_elements(p_rows) loop
    i := i + 1;
    problem := private.check_live_url(p_client_id, btrim(coalesce(row_->>'url', '')));
    if problem is null and not coalesce(row_->>'type', '') = any (enum_range(null::public.backlink_post_type)::text[]) then
      problem := 'Pick a type.';
    end if;
    if problem is null then
      begin
        v_on := coalesce(nullif(row_->>'live_on', '')::date, private.agency_today());
      exception when others then
        problem := 'The date isn''t clear.';
      end;
    end if;
    if problem is null and (v_on > private.agency_today() or v_on < date '2000-01-01') then
      problem := 'The live date can''t be in the future.';
    end if;
    if problem is not null then
      refused := refused || jsonb_build_object('row', i, 'reason', problem);
      continue;
    end if;
    host := split_part(split_part(private.clean_live_url(btrim(row_->>'url')), '/', 1), '?', 1);
    -- Only linked to a site when the client has exactly one weekly row for it; never adds to the library.
    select (array_agg(x.id))[1] as id, (array_agg(d.id))[1] as directory_id into site
      from public.directories d join public.backlink_post_sites x on x.directory_id = d.id and x.client_id = p_client_id
      where d.site_key = host having count(*) = 1;
    begin
      insert into public.backlink_posts (client_id, post_site_id, directory_id, site_name, type, status, week_start, title,
        target_url, live_url, live_on, made_by, import_id, created_by, updated_by)
      values (p_client_id, site.id, coalesce(site.directory_id, (select d.id from public.directories d where d.site_key = host)),
        left(coalesce(nullif(btrim(row_->>'site_name'), ''), host), 200), (row_->>'type')::public.backlink_post_type, 'live',
        private.week_start(v_on), left(nullif(btrim(row_->>'title'), ''), 300),
        case when row_->>'target_url' ~* '^https?://[^\s]+$' then left(row_->>'target_url', 1000) end,
        btrim(row_->>'url'), v_on, imp.made_by, imp.id, me, me);
      n_added := n_added + 1;
    exception when unique_violation then
      dup := dup || to_jsonb(i);
    end;
  end loop;

  update public.backlink_link_imports set added = added + n_added, skipped = skipped + i - n_added where id = imp.id;
  if n_added > 0 then
    perform private.log_backlinks(p_client_id, 'backlink.links_added',
      jsonb_build_object('count', n_added, 'made_by', imp.made_by, 'file', imp.file_name));
  end if;
  return jsonb_build_object('import_id', imp.id, 'added', n_added, 'duplicates', dup, 'refused', refused);
end;
$$;

create or replace function public.undo_link_import(p_import_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  imp public.backlink_link_imports;
  n integer;
begin
  select * into imp from public.backlink_link_imports where id = p_import_id for update;
  if imp.id is null or imp.undone_at is not null then
    raise exception 'This import was already undone.' using errcode = 'P0002';
  end if;
  if not private.has_role('{admin,manager}') or not private.can_see_client(imp.client_id) then
    raise exception 'Only admins and account managers can undo an import.' using errcode = '42501';
  end if;
  delete from public.backlink_posts where import_id = imp.id;
  get diagnostics n = row_count;
  update public.backlink_link_imports set undone_at = now(), undone_by = private.current_member_or_null() where id = imp.id;
  perform private.log_backlinks(imp.client_id, 'backlink.import_undone', jsonb_build_object('count', n, 'file', imp.file_name));
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Link checks: the checker only reports; a person decides
-- ---------------------------------------------------------------------------

-- "I looked, it's fine" (p_gone false) or "the link is gone" (true). p_source: 'post' or 'listing'.
create or replace function public.decide_link_check(p_source text, p_id uuid, p_gone boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
  r public.backlink_posts;
  cid uuid;
begin
  if p_source = 'post' then
    select * into r from public.backlink_posts where id = p_id and status = 'live' for update;
    if r.id is null then
      raise exception 'This link isn''t live. Reload the page.' using errcode = 'P0002';
    end if;
    perform private.require_post_editor(r);
    cid := r.client_id;
    if p_gone then
      update public.backlink_posts set status = 'gone', updated_at = now(), updated_by = me where id = p_id;
    else
      update public.backlink_posts set confirmed_by = me, confirmed_at = now(), check_fails = 0 where id = p_id;
    end if;
  elsif p_source = 'listing' then
    select client_id into cid from public.backlink_submissions where id = p_id and status = 'live' for update;
    if cid is null then
      raise exception 'This link isn''t live. Reload the page.' using errcode = 'P0002';
    end if;
    perform private.require_backlinks_worker(cid);
    if p_gone then
      perform set_config('app.submission_note', 'The link is gone', true);
      perform private.apply_submission_patch(p_id, '{"status":"doing"}');
      perform set_config('app.submission_note', '', true);
    else
      update public.backlink_submissions set confirmed_by = me, confirmed_at = now(), check_fails = 0 where id = p_id;
    end if;
  else
    raise exception 'Unknown link.' using errcode = '22023';
  end if;
  perform private.log_backlinks(cid, 'backlink.link_checked', jsonb_build_object('gone', p_gone, 'source', p_source));
end;
$$;

-- Hands out links due for a check and holds each for an hour, so two jobs never take the same one.
create or replace function public.claim_link_checks(p_limit integer default 10)
returns table (source text, id uuid, client_id uuid, url text, website text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := least(100, greatest(1, coalesce(p_limit, 10)));
begin
  return query
  with due as (
    select p.id from public.backlink_posts p where p.status = 'live' and p.next_check_at <= now()
    order by p.next_check_at limit n for update skip locked
  ), upd as (
    update public.backlink_posts p set next_check_at = now() + interval '1 hour' from due where p.id = due.id
    returning p.id, p.client_id, p.live_url
  )
  select 'post'::text, u.id, u.client_id, u.live_url, c.website from upd u join public.clients c on c.id = u.client_id;
  return query
  with due as (
    select b.id from public.backlink_submissions b where b.status = 'live' and b.next_check_at <= now()
    order by b.next_check_at limit n for update skip locked
  ), upd as (
    update public.backlink_submissions b set next_check_at = now() + interval '1 hour' from due where b.id = due.id
    returning b.id, b.client_id, b.listing_url
  )
  select 'listing'::text, u.id, u.client_id, u.listing_url, c.website from upd u join public.clients c on c.id = u.client_id;
end;
$$;

-- Again a day after a first "gone"; else a week after going live, then monthly for six months.
create or replace function private.next_link_check(p_live_on date, p_page public.link_page_state, p_fails integer)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when p_page = 'gone' and p_fails < 2 then now() + interval '1 day'
    when private.agency_today() < p_live_on + 7 then (p_live_on + 7)::timestamptz
    when private.agency_today() < p_live_on + 180 then now() + interval '30 days'
  end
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
    if r.source = 'post' then
      update public.backlink_posts p set page_state = r.page_state, link_state = r.link_state, indexable = r.indexable,
        final_url = left(r.final_url, 2000), check_note = left(r.note, 300), checked_at = now(),
        check_fails = case when r.page_state = 'gone' then least(p.check_fails + 1, 100) else 0 end,
        next_check_at = private.next_link_check(p.live_on, r.page_state, p.check_fails + 1)
      where p.id = r.id and p.live_url = r.url and p.status = 'live';
    else
      update public.backlink_submissions b set page_state = r.page_state, link_state = r.link_state, indexable = r.indexable,
        final_url = left(r.final_url, 2000), check_note = left(r.note, 300), checked_at = now(),
        check_fails = case when r.page_state = 'gone' then least(b.check_fails + 1, 100) else 0 end,
        next_check_at = private.next_link_check(b.live_on, r.page_state, b.check_fails + 1)
      where b.id = r.id and b.listing_url = r.url and b.status = 'live';
    end if;
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading: the sheet and the week
-- ---------------------------------------------------------------------------

create or replace function public.link_report(p_client_id uuid, p_from date, p_to date)
returns table (
  source text, id uuid, sheet text, site_name text, title text, url text, live_on date, week_start date, target_url text,
  gone boolean, made_by text, counted boolean, page_state public.link_page_state, link_state public.link_found_state,
  indexable boolean, checked_at timestamptz, check_note text, confirmed_at timestamptz, on_topic boolean,
  assigned_to uuid, created_by uuid, import_id uuid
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
    v.page_state, v.link_state, v.indexable, v.checked_at, v.check_note, v.confirmed_at, v.on_topic, v.assigned_to, v.created_by, v.import_id
  from private.link_report_rows v
  where v.client_id = p_client_id and v.live_on between p_from and p_to
  order by v.live_on, v.created_at, v.id
  limit 5000;
end;
$$;

-- One week (any day in it): {week_start, target, done, on_topic, planned}. Weekly posts only.
create or replace function public.weekly_links_progress(p_client_id uuid, p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  w date := private.week_start(coalesce(p_day, private.agency_today()));
begin
  if not private.can_see_client(p_client_id) then
    return null;
  end if;
  return (
    select jsonb_build_object('week_start', w,
      'target', (select c.weekly_links_target from public.clients c where c.id = p_client_id),
      'done', count(*) filter (where p.counted),
      'on_topic', count(*) filter (where p.counted and s.on_topic),
      'planned', count(*) filter (where p.status in ('planned', 'doing')))
    from public.backlink_posts p left join public.backlink_post_sites s on s.id = p.post_site_id
    where p.client_id = p_client_id and p.week_start = w
  );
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
    'private.require_post_editor(public.backlink_posts)',
    'private.check_live_url(uuid, text)',
    'private.next_link_check(date, public.link_page_state, integer)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
  end loop;
  foreach fn in array array[
    'public.save_backlink_post(uuid, jsonb)',
    'public.delete_backlink_post(uuid)',
    'public.log_backlink_posts(uuid, jsonb, text, text, uuid)',
    'public.undo_link_import(uuid)',
    'public.decide_link_check(text, uuid, boolean)',
    'public.link_report(uuid, date, date)',
    'public.weekly_links_progress(uuid, date)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
  foreach fn in array array[
    'public.claim_link_checks(integer)',
    'public.store_link_checks(jsonb)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;
