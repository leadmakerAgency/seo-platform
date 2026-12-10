-- Content upgrade, phases 2-4: labels, owners, moving things on the calendar, the monthly plan,
-- bulk changes and repeats. All writes check the role and the client; tables stay read-only.

-- The client of a post, article or idea (null when it doesn't exist).
create or replace function private.content_item_client(p_kind text, p_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'post' then (select client_id from public.content_posts where id = p_id)
    when 'article' then (select client_id from public.content_articles where id = p_id)
    when 'idea' then (select client_id from public.content_ideas where id = p_id)
  end
$$;

-- A label / owner must belong to the client / be an active team member.
create or replace function private.content_check_meta(p_client_id uuid, p_label uuid, p_assignee uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_label is not null and not exists (
    select 1 from public.content_labels l where l.id = p_label and l.client_id = p_client_id and l.archived_at is null
  ) then
    raise exception 'That label isn''t one of this client''s.' using errcode = '22023';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.team_members m where m.id = p_assignee and m.status = 'active'
  ) then
    raise exception 'That person isn''t on the team.' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.save_content_label(p_client_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_name text := btrim(coalesce(p->>'name', ''));
  v_slot smallint := coalesce(nullif(p->>'color_slot', '')::smallint, 1);
begin
  perform private.require_content_writer(p_client_id);
  if char_length(v_name) not between 1 and 40 then
    raise exception 'Give the label a name of up to 40 characters.' using errcode = '22023';
  end if;
  if v_slot not between 1 and 8 then v_slot := 1; end if;
  if exists (select 1 from public.content_labels l where l.client_id = p_client_id and lower(l.name) = lower(v_name)
             and l.archived_at is null and l.id is distinct from v_id) then
    raise exception 'This client already has a label with that name.' using errcode = 'P0001';
  end if;
  if v_id is null then
    if (select count(*) from public.content_labels l where l.client_id = p_client_id and l.archived_at is null) >= 30 then
      raise exception 'A client can have up to 30 labels.' using errcode = 'P0001';
    end if;
    insert into public.content_labels (client_id, name, color_slot, created_by)
    values (p_client_id, v_name, v_slot, private.current_member_or_null()) returning id into v_id;
  else
    update public.content_labels set name = v_name, color_slot = v_slot where id = v_id and client_id = p_client_id;
    if not found then raise exception 'Unknown label.' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.archive_content_label(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid;
begin
  select client_id into v_client from public.content_labels where id = p_id;
  if v_client is null then raise exception 'Unknown label.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  update public.content_labels set archived_at = now() where id = p_id;
  update public.content_posts set label_id = null where label_id = p_id;
  update public.content_articles set label_id = null where label_id = p_id;
  update public.content_ideas set label_id = null where label_id = p_id;
end;
$$;

-- Label and owner of a post or article. Keys left out of p stay as they are.
create or replace function public.set_content_meta(p_kind text, p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid := private.content_item_client(p_kind, p_id);
  v_label uuid := nullif(p->>'label_id', '')::uuid;
  v_assignee uuid := nullif(p->>'assignee_id', '')::uuid;
begin
  if v_client is null or p_kind not in ('post', 'article') then raise exception 'Unknown item.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  perform private.content_check_meta(v_client, v_label, v_assignee);
  if p_kind = 'post' then
    update public.content_posts set
      label_id = case when p ? 'label_id' then v_label else label_id end,
      assignee_id = case when p ? 'assignee_id' then v_assignee else assignee_id end
    where id = p_id;
  else
    update public.content_articles set
      label_id = case when p ? 'label_id' then v_label else label_id end,
      assignee_id = case when p ? 'assignee_id' then v_assignee else assignee_id end
    where id = p_id;
  end if;
end;
$$;

-- Moves a draft (post or article) or an idea to another time. Scheduled posts are moved by the
-- app through save_content_post, because Zernio has to be told.
create or replace function public.reschedule_content(p_kind text, p_id uuid, p_when timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid := private.content_item_client(p_kind, p_id);
begin
  if v_client is null then raise exception 'Unknown item.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  if p_when is null then raise exception 'Pick a day.' using errcode = '22023'; end if;
  if p_kind = 'post' then
    update public.content_posts set scheduled_for = p_when, version = version + 1,
      updated_by = private.current_member_or_null(), updated_at = now()
    where id = p_id and status in ('draft', 'cancelled');
    if not found then raise exception 'Only a draft can be moved here. Open the post to change a scheduled time.' using errcode = 'P0001'; end if;
  elsif p_kind = 'article' then
    update public.content_articles set publish_at = p_when, version = version + 1,
      updated_by = private.current_member_or_null(), updated_at = now()
    where id = p_id and status = 'draft';
    if not found then raise exception 'Only a draft article can be moved here. Open the article to change its time.' using errcode = 'P0001'; end if;
  elsif p_kind = 'idea' then
    update public.content_ideas set planned_on = (p_when at time zone 'UTC')::date,
      month = date_trunc('month', (p_when at time zone 'UTC'))::date, updated_at = now()
    where id = p_id;
  else
    raise exception 'Unknown kind.' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Monthly plan: ideas
-- ---------------------------------------------------------------------------

create or replace function public.save_content_idea(p_client_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_title text := btrim(coalesce(p->>'title', ''));
  v_kind public.content_idea_kind;
  v_month date;
  v_on date := nullif(p->>'planned_on', '')::date;
  v_keyword uuid := nullif(p->>'keyword_id', '')::uuid;
  v_label uuid := nullif(p->>'label_id', '')::uuid;
  v_assignee uuid := nullif(p->>'assignee_id', '')::uuid;
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
begin
  perform private.require_content_writer(p_client_id);
  begin
    v_kind := (p->>'kind')::public.content_idea_kind;
    v_month := date_trunc('month', coalesce(v_on, (p->>'month')::date))::date;
  exception when others then
    raise exception 'Pick what it is and the month.' using errcode = '22023';
  end;
  if v_kind is null or v_month is null then raise exception 'Pick what it is and the month.' using errcode = '22023'; end if;
  if char_length(v_title) not between 1 and 200 then
    raise exception 'Give the idea a working title (up to 200 characters).' using errcode = '22023';
  end if;
  if char_length(coalesce(v_note, '')) > 1000 then raise exception 'Keep the note under 1,000 characters.' using errcode = '22023'; end if;
  if v_keyword is not null and not exists (select 1 from public.keywords k where k.id = v_keyword and k.client_id = p_client_id) then
    raise exception 'That keyword isn''t one of this client''s.' using errcode = '22023';
  end if;
  perform private.content_check_meta(p_client_id, v_label, v_assignee);
  if v_id is null then
    if (select count(*) from public.content_ideas i where i.client_id = p_client_id and i.month = v_month) >= 200 then
      raise exception 'That month already has 200 ideas.' using errcode = 'P0001';
    end if;
    insert into public.content_ideas (client_id, month, kind, title, keyword_id, planned_on, assignee_id, label_id, note, created_by)
    values (p_client_id, v_month, v_kind, v_title, v_keyword, v_on, v_assignee, v_label, v_note, private.current_member_or_null())
    returning id into v_id;
  else
    update public.content_ideas set month = v_month, kind = v_kind, title = v_title, keyword_id = v_keyword,
      planned_on = v_on, assignee_id = v_assignee, label_id = v_label, note = v_note, updated_at = now()
    where id = v_id and client_id = p_client_id;
    if not found then raise exception 'Unknown idea.' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_content_idea(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid := private.content_item_client('idea', p_id);
begin
  if v_client is null then raise exception 'Unknown idea.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  delete from public.content_ideas where id = p_id;
end;
$$;

-- Ties an idea to the post or article written for it (the app creates the draft first).
create or replace function public.link_content_idea(p_id uuid, p_kind text, p_item uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid := private.content_item_client('idea', p_id);
begin
  if v_client is null then raise exception 'Unknown idea.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  if private.content_item_client(p_kind, p_item) is distinct from v_client or p_kind not in ('post', 'article') then
    raise exception 'Unknown item.' using errcode = 'P0001';
  end if;
  update public.content_ideas set
    post_id = case when p_kind = 'post' then p_item end,
    article_id = case when p_kind = 'article' then p_item end,
    updated_at = now()
  where id = p_id;
  -- The draft inherits the idea's label and owner when it has none.
  if p_kind = 'post' then
    update public.content_posts x set label_id = coalesce(x.label_id, i.label_id), assignee_id = coalesce(x.assignee_id, i.assignee_id)
      from public.content_ideas i where i.id = p_id and x.id = p_item;
  else
    update public.content_articles x set label_id = coalesce(x.label_id, i.label_id), assignee_id = coalesce(x.assignee_id, i.assignee_id)
      from public.content_ideas i where i.id = p_id and x.id = p_item;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Many posts at once
-- ---------------------------------------------------------------------------

-- p: label_id / assignee_id (set or clear), shift_days (drafts only), delete (drafts, cancelled, failed).
create or replace function public.bulk_update_content_posts(p_client_id uuid, p_ids uuid[], p jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_label uuid := nullif(p->>'label_id', '')::uuid;
  v_assignee uuid := nullif(p->>'assignee_id', '')::uuid;
  v_shift integer := nullif(p->>'shift_days', '')::integer;
  n integer := 0;
begin
  perform private.require_content_writer(p_client_id);
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  if cardinality(p_ids) > 200 then raise exception 'Pick up to 200 posts at a time.' using errcode = '22023'; end if;
  if v_shift is not null and v_shift not between -366 and 366 then raise exception 'Move by up to a year.' using errcode = '22023'; end if;
  perform private.content_check_meta(p_client_id, v_label, v_assignee);
  if coalesce((p->>'delete')::boolean, false) then
    delete from public.content_posts where client_id = p_client_id and id = any (p_ids) and status in ('draft', 'cancelled', 'failed');
    get diagnostics n = row_count;
    return n;
  end if;
  update public.content_posts set
    label_id = case when p ? 'label_id' then v_label else label_id end,
    assignee_id = case when p ? 'assignee_id' then v_assignee else assignee_id end
  where client_id = p_client_id and id = any (p_ids) and (p ? 'label_id' or p ? 'assignee_id');
  get diagnostics n = row_count;
  if v_shift is not null then
    update public.content_posts set scheduled_for = scheduled_for + make_interval(days => v_shift),
      version = version + 1, updated_by = private.current_member_or_null(), updated_at = now()
    where client_id = p_client_id and id = any (p_ids) and status in ('draft', 'cancelled') and scheduled_for is not null;
    get diagnostics n = row_count;
  end if;
  return n;
end;
$$;

-- Draft copies of a post, a week or a month apart (up to 12). Real rows, written and approved
-- like any other post: nothing publishes by itself.
create or replace function public.repeat_content_post(p_id uuid, p_every text, p_count integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  src public.content_posts;
  v_series uuid;
  v_new uuid;
  i integer;
begin
  select * into src from public.content_posts where id = p_id for update;
  if not found then raise exception 'Unknown post.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(src.client_id);
  if p_every not in ('week', 'month') or p_count is null or p_count not between 1 and 12 then
    raise exception 'Repeat weekly or monthly, up to 12 times.' using errcode = '22023';
  end if;
  if src.scheduled_for is null then raise exception 'Give the post a date first.' using errcode = 'P0001'; end if;
  v_series := coalesce(src.series_id, gen_random_uuid());
  update public.content_posts set series_id = v_series where id = p_id and series_id is null;
  for i in 1..p_count loop
    insert into public.content_posts (client_id, title, content, media_ids, scheduled_for, timezone, label_id, assignee_id,
      series_id, created_by, updated_by)
    values (src.client_id, src.title, src.content, src.media_ids,
      src.scheduled_for + case when p_every = 'week' then make_interval(weeks => i) else make_interval(months => i) end,
      src.timezone, src.label_id, src.assignee_id, v_series, private.current_member_or_null(), private.current_member_or_null())
    returning id into v_new;
    insert into public.content_post_targets (post_id, client_id, social_account_id, zernio_account_id, platform, account_name,
      custom_content, custom_media_ids, settings)
    select v_new, t.client_id, t.social_account_id, t.zernio_account_id, t.platform, t.account_name,
      t.custom_content, t.custom_media_ids, t.settings
    from public.content_post_targets t where t.post_id = p_id and t.social_account_id is not null;
  end loop;
  return p_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- The page header, now with the plan and approvals
-- ---------------------------------------------------------------------------

create or replace function public.content_summary(p_client_id uuid, p_month date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'posts', (
      select jsonb_build_object(
        'all', count(*),
        'draft', count(*) filter (where p.status in ('draft', 'cancelled')),
        'scheduled', count(*) filter (where p.status in ('scheduled', 'publishing')),
        'published', count(*) filter (where p.status = 'published'),
        'failed', count(*) filter (where p.status in ('failed', 'partial')),
        'waiting', count(*) filter (where p.approval = 'pending' and p.status = 'draft'),
        'changes', count(*) filter (where p.approval = 'changes_requested' and p.status = 'draft'),
        'overdue', count(*) filter (where p.approval = 'pending' and p.status = 'draft' and p.scheduled_for < now())
      )
      from public.content_posts p where p.client_id = p_client_id
    ),
    'articles', (
      select jsonb_build_object(
        'all', count(*),
        'draft', count(*) filter (where a.status in ('draft', 'cancelled')),
        'scheduled', count(*) filter (where a.status in ('scheduled', 'publishing')),
        'published', count(*) filter (where a.status = 'published'),
        'failed', count(*) filter (where a.status in ('failed', 'partial')),
        'seo_to_paste', count(*) filter (where a.status = 'published' and a.site_kind = 'wordpress' and a.seo_pasted_at is null),
        'waiting', count(*) filter (where a.approval = 'pending' and a.status = 'draft'),
        'changes', count(*) filter (where a.approval = 'changes_requested' and a.status = 'draft'),
        'overdue', count(*) filter (where a.approval = 'pending' and a.status = 'draft' and a.publish_at < now())
      )
      from public.content_articles a where a.client_id = p_client_id
    ),
    'broken_scheduled', (
      select count(distinct p.id)
      from public.content_posts p
      join public.content_post_targets t on t.post_id = p.id
      left join public.social_accounts s on s.id = t.social_account_id
      where p.client_id = p_client_id and p.status = 'scheduled' and (s.id is null or s.status <> 'connected')
    ),
    -- Open ideas for the month (not yet written), by kind.
    'ideas', (
      select jsonb_build_object(
        'article', count(*) filter (where i.kind = 'article'),
        'gbp_post', count(*) filter (where i.kind = 'gbp_post'),
        'social_post', count(*) filter (where i.kind = 'social_post')
      )
      from public.content_ideas i
      where i.client_id = p_client_id and i.month = p_month and i.post_id is null and i.article_id is null
    ),
    'articles_done', coalesce((select sum(w.quantity) from public.work_items w
      where w.client_id = p_client_id and w.month = p_month and w.kind = 'articles'), 0),
    'gbp_done', coalesce((select sum(w.quantity) from public.work_items w
      where w.client_id = p_client_id and w.month = p_month and w.kind = 'gbp_posts'), 0),
    'articles_target', coalesce((select c.articles_target from public.clients c where c.id = p_client_id), 0),
    'gbp_target', coalesce((select c.gbp_posts_target from public.clients c where c.id = p_client_id), 0)
  )
$$;

revoke execute on function private.content_item_client(text, uuid), private.content_check_meta(uuid, uuid, uuid) from public, anon;
revoke execute on function public.save_content_label(uuid, jsonb), public.archive_content_label(uuid),
  public.set_content_meta(text, uuid, jsonb), public.reschedule_content(text, uuid, timestamptz),
  public.save_content_idea(uuid, jsonb), public.delete_content_idea(uuid), public.link_content_idea(uuid, text, uuid),
  public.bulk_update_content_posts(uuid, uuid[], jsonb), public.repeat_content_post(uuid, text, integer) from public, anon;
grant execute on function public.save_content_label(uuid, jsonb), public.archive_content_label(uuid),
  public.set_content_meta(text, uuid, jsonb), public.reschedule_content(text, uuid, timestamptz),
  public.save_content_idea(uuid, jsonb), public.delete_content_idea(uuid), public.link_content_idea(uuid, text, uuid),
  public.bulk_update_content_posts(uuid, uuid[], jsonb), public.repeat_content_post(uuid, text, integer) to authenticated, service_role;
