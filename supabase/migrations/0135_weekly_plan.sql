-- Weekly links, Phase 8: plan a week in one go, an image on a post, and Pins published from Content
-- (docs/plans/backlinks/13-one-time-and-weekly-links.md).

alter table public.backlink_posts
  -- The image to post, from the client's media library.
  add column media_id uuid references public.content_media (id) on delete set null,
  -- What to look at in an AI text before posting it, one per line. Empty once a person checked it.
  add column draft_note text check (draft_note is null or char_length(draft_note) <= 1500),
  -- The Pin it came from, when Content published it. One Pin is one link.
  add column content_target_id uuid references public.content_post_targets (id) on delete set null;
create index backlink_posts_media_idx on public.backlink_posts (media_id);
create unique index backlink_posts_content_target_idx on public.backlink_posts (content_target_id)
  where content_target_id is not null;

-- Same as 0128, plus media_id and draft_note.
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
    if k not in ('id', 'post_site_id', 'site_name', 'type', 'status', 'week_start', 'title', 'brief', 'draft', 'draft_by', 'draft_note',
                 'article_id', 'media_id', 'target_url', 'anchor', 'assigned_to', 'due_on', 'live_url', 'live_on', 'cost_usd', 'notes') then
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
  if p ? 'draft_note' then r.draft_note := nullif(btrim(p->>'draft_note'), ''); end if;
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
  if p ? 'media_id' then
    r.media_id := nullif(p->>'media_id', '')::uuid;
    if r.media_id is not null and not exists (
      select 1 from public.content_media m where m.id = r.media_id and m.client_id = p_client_id and m.kind = 'image') then
      raise exception 'Pick an image from this client''s library.' using errcode = '22023';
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
        brief, draft, draft_by, draft_note, article_id, media_id, target_url, anchor, assigned_to, due_on, live_url, live_on, made_by, cost_usd,
        notes, created_by, updated_by)
      values (r.id, r.client_id, r.post_site_id, r.directory_id, r.site_name, r.type, r.status, r.week_start, r.title,
        r.brief, r.draft, r.draft_by, r.draft_note, r.article_id, r.media_id, r.target_url, r.anchor, r.assigned_to, r.due_on, r.live_url, r.live_on,
        r.made_by, r.cost_usd, r.notes, me, me);
    else
      update public.backlink_posts set post_site_id = r.post_site_id, directory_id = r.directory_id, site_name = r.site_name,
        type = r.type, status = r.status, week_start = r.week_start, title = r.title, brief = r.brief, draft = r.draft,
        draft_by = r.draft_by, draft_note = r.draft_note, article_id = r.article_id, media_id = r.media_id, target_url = r.target_url, anchor = r.anchor,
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

-- Adds the lines of a week together, or none of them. The app suggests the lines (links/plan.ts);
-- here every line is checked again: an approved site of this client, and never more on one site than
-- its own limit, also when two people press the button at the same moment.
create or replace function public.plan_backlink_week(p_client_id uuid, p_week date, p_lines jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  wk date := private.week_start(p_week);
  this_week date := private.week_start(private.agency_today());
  l jsonb;
  s record;
  n integer := 0;
begin
  perform private.require_backlinks_worker(p_client_id);
  if wk is null or wk < this_week or wk > this_week + 56 then
    raise exception 'Plan this week or one of the next 8 weeks.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 50 then
    raise exception 'Plan between 1 and 50 posts.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('backlink_week:' || p_client_id::text, 0));
  for l in select value from jsonb_array_elements(p_lines) loop
    select x.status, x.max_per_week, coalesce(x.space_name, d.name) as name into s
      from public.backlink_post_sites x join public.directories d on d.id = x.directory_id
      where x.id = (l->>'post_site_id')::uuid and x.client_id = p_client_id;
    if s.status is distinct from 'active' then
      raise exception 'One of these sites is no longer approved. Reload the page and plan again.' using errcode = 'P0001';
    end if;
    if (select count(*) from public.backlink_posts p
        where p.client_id = p_client_id and p.post_site_id = (l->>'post_site_id')::uuid and p.week_start = wk
          and p.status <> 'skipped') >= s.max_per_week then
      raise exception '% already has its posts for this week. Reload the page and plan again.', s.name using errcode = 'P0001';
    end if;
    perform public.save_backlink_post(p_client_id,
      (l - 'id' - 'live_url' - 'live_on') || jsonb_build_object('status', 'planned', 'week_start', wk));
    n := n + 1;
  end loop;
  perform private.log_backlinks(p_client_id, 'backlink.week_planned', jsonb_build_object('week', wk, 'posts', n));
  return n;
end;
$$;

-- A Pin that Content published with a link to the client's site, added to the report as an image link.
-- Its address, page and date come from Content, never from the browser.
create or replace function public.add_pin_link(p_target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
  t record;
  problem text;
  new_id uuid;
begin
  select x.id, x.client_id, x.platform, x.status, x.platform_post_url, x.published_at, x.settings->>'link' as link,
      coalesce(nullif(btrim(x.settings->>'title'), ''), nullif(btrim(p.title), ''), left(regexp_replace(btrim(p.content), '\s+', ' ', 'g'), 200)) as title,
      p.media_ids[1] as media_id
    into t
    from public.content_post_targets x join public.content_posts p on p.id = x.post_id
    where x.id = p_target_id;
  if t.id is null then
    raise exception 'This Pin no longer exists. Reload the page.' using errcode = 'P0002';
  end if;
  perform private.require_backlinks_worker(t.client_id);
  if t.platform <> 'pinterest' or t.status <> 'published' or t.platform_post_url is null or t.published_at is null then
    raise exception 'This Pin isn''t live yet.' using errcode = 'P0001';
  end if;
  if coalesce(t.link, '') !~* '^https?://[^\s]+$' or private.check_live_url(t.client_id, t.link) is distinct from 'That''s the client''s own website.' then
    raise exception 'This Pin doesn''t link to the client''s site.' using errcode = 'P0001';
  end if;
  problem := private.check_live_url(t.client_id, t.platform_post_url);
  if problem is not null then
    raise exception '%', problem using errcode = '22023';
  end if;
  begin
    insert into public.backlink_posts (client_id, site_name, type, status, week_start, title, target_url, media_id,
      content_target_id, live_url, live_on, made_by, created_by, updated_by)
    values (t.client_id, 'Pinterest', 'image_sharing', 'live', private.week_start(private.agency_today()),
      nullif(left(t.title, 300), ''), left(t.link, 1000),
      (select m.id from public.content_media m where m.id = t.media_id and m.client_id = t.client_id and m.kind = 'image'),
      t.id, t.platform_post_url, (t.published_at at time zone 'America/Phoenix')::date, 'team', me, me)
    returning id into new_id;
  exception when unique_violation then
    raise exception 'This Pin is already in the report.' using errcode = 'P0001';
  end;
  perform private.log_backlinks(t.client_id, 'backlink.weekly_live', jsonb_build_object('site', 'Pinterest', 'type', 'image_sharing'));
  return new_id;
end;
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.save_backlink_post(uuid, jsonb)',
    'public.plan_backlink_week(uuid, date, jsonb)',
    'public.add_pin_link(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;
