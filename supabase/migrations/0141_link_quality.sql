-- 0141_link_quality: what the pilot needs to compare our links with the outside company's
-- (docs/plans/backlinks/13-one-time-and-weekly-links.md, Phase 11).
--   minutes    how long one post took, written by whoever made it
--   topic_ok   a person's answer to "is this site about the client's subject?", for links without one
--              of the client's own sites (pasted and imported ones)

alter table public.backlink_posts
  add column minutes smallint check (minutes is null or minutes between 1 and 600),
  add column topic_ok boolean;
comment on column public.backlink_posts.minutes is 'How long this post took, in minutes. Optional.';
comment on column public.backlink_posts.topic_ok is 'On topic or a general site, said by a person. Only used when the link has no saved site.';

-- As in 0135, with minutes.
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
                 'article_id', 'media_id', 'target_url', 'anchor', 'assigned_to', 'due_on', 'live_url', 'live_on', 'cost_usd', 'minutes', 'notes') then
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
  if p ? 'minutes' then r.minutes := nullif(p->>'minutes', '')::smallint; end if;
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
        minutes, notes, created_by, updated_by)
      values (r.id, r.client_id, r.post_site_id, r.directory_id, r.site_name, r.type, r.status, r.week_start, r.title,
        r.brief, r.draft, r.draft_by, r.draft_note, r.article_id, r.media_id, r.target_url, r.anchor, r.assigned_to, r.due_on, r.live_url, r.live_on,
        r.made_by, r.cost_usd, r.minutes, r.notes, me, me);
    else
      update public.backlink_posts set post_site_id = r.post_site_id, directory_id = r.directory_id, site_name = r.site_name,
        type = r.type, status = r.status, week_start = r.week_start, title = r.title, brief = r.brief, draft = r.draft,
        draft_by = r.draft_by, draft_note = r.draft_note, article_id = r.article_id, media_id = r.media_id, target_url = r.target_url, anchor = r.anchor,
        assigned_to = r.assigned_to, due_on = r.due_on, live_url = r.live_url, live_on = r.live_on, cost_usd = r.cost_usd,
        minutes = r.minutes, notes = r.notes, updated_at = now(), updated_by = me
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

-- ---------------------------------------------------------------------------
-- The sheet also gives the minutes, and says if the link belongs to one of the client's sites
-- ---------------------------------------------------------------------------

create or replace view private.link_report_rows with (security_invoker = true) as
  select p.client_id, 'post'::text as source, p.id, p.type::text as sheet, p.site_name, p.title, p.live_url as url,
    p.live_on, p.week_start, p.target_url, p.status = 'gone' as gone, p.made_by, p.counted,
    p.page_state, p.link_state, p.indexable, p.checked_at, p.check_note, p.confirmed_at,
    case when s.id is null then p.topic_ok else s.on_topic end as on_topic, p.assigned_to, p.created_by, p.import_id,
    p.created_at, p.check_fails, p.minutes, s.id is not null as own_site
  from public.backlink_posts p
  left join public.backlink_post_sites s on s.id = p.post_site_id
  where p.status in ('live', 'gone')
  union all
  select b.client_id, 'listing', b.id,
    case when d.type in ('social', 'community', 'news_blog', 'guest_post', 'podcast') then 'profile_creation' else 'listing' end,
    d.name, null, b.listing_url, b.live_on, private.week_start(b.live_on), null, false, 'team', true,
    b.page_state, b.link_state, b.indexable, b.checked_at, b.check_note, b.confirmed_at,
    null, b.assigned_to, b.created_by, null, b.created_at, b.check_fails,
    null, false
  from public.backlink_submissions b
  join public.directories d on d.id = b.directory_id
  where b.status = 'live';

drop function public.link_report(uuid, date, date);
create function public.link_report(p_client_id uuid, p_from date, p_to date)
returns table (
  source text, id uuid, sheet text, site_name text, title text, url text, live_on date, week_start date, target_url text,
  gone boolean, made_by text, counted boolean, page_state public.link_page_state, link_state public.link_found_state,
  indexable boolean, checked_at timestamptz, check_note text, confirmed_at timestamptz, on_topic boolean,
  assigned_to uuid, created_by uuid, import_id uuid, check_fails smallint, minutes smallint, own_site boolean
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
    v.import_id, v.check_fails, v.minutes, v.own_site
  from private.link_report_rows v
  where v.client_id = p_client_id and v.live_on between p_from and p_to
  order by v.live_on, v.created_at, v.id
  limit 5000;
end;
$$;

-- ---------------------------------------------------------------------------
-- On topic, or a general site
-- ---------------------------------------------------------------------------

-- Saves the answer for one link, and for this client's other links on the same website that have no
-- answer yet. An answer someone gave before stays. Returns how many links got it.
create function public.set_link_topic(p_post_id uuid, p_on_topic boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_posts;
  host text;
  n integer;
begin
  select * into r from public.backlink_posts where id = p_post_id for update;
  if r.id is null then
    raise exception 'This link no longer exists. Reload the page.' using errcode = 'P0002';
  end if;
  perform private.require_post_editor(r);
  if p_on_topic is null then
    raise exception 'Say if the site is on topic.' using errcode = '22023';
  end if;
  if r.post_site_id is not null then
    raise exception 'This site''s relevance comes from the client''s weekly sites.' using errcode = 'P0001';
  end if;
  host := split_part(regexp_replace(r.live_key, '[?#].*$', ''), '/', 1);
  update public.backlink_posts p set topic_ok = p_on_topic, updated_at = now(), updated_by = private.current_member_or_null()
  where p.client_id = r.client_id and p.post_site_id is null
    and (p.id = r.id or (p.topic_ok is null and p.status in ('live', 'gone') and host <> ''
      and split_part(regexp_replace(p.live_key, '[?#].*$', ''), '/', 1) = host
      and (private.has_role('{admin,manager}') or p.assigned_to is null or p.assigned_to = (select auth.uid()))));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on private.link_report_rows from public, anon, authenticated;
revoke execute on function public.link_report(uuid, date, date) from public, anon;
grant execute on function public.link_report(uuid, date, date) to authenticated, service_role;
revoke execute on function public.set_link_topic(uuid, boolean) from public, anon;
grant execute on function public.set_link_topic(uuid, boolean) to authenticated, service_role;
