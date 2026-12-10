-- Content upgrade, phase 5: comments on posts, articles and ideas, and client approval through
-- the private client link (/c/<token>). The client side only ever calls the two token-checked
-- portal_content_* functions; nothing here gives anon a table policy.

-- Who to tell about an item: its writer, its owner and the client's account owner (never the actor).
create or replace function private.content_notify(p_kind public.notification_kind, p_client uuid, p_post uuid, p_article uuid, p_actor uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (recipient_id, kind, client_id, content_post_id, content_article_id, actor_id)
  select distinct r.id, p_kind, p_client, p_post, p_article, p_actor
  from (
    select created_by as id from public.content_posts where id = p_post
    union all select assignee_id from public.content_posts where id = p_post
    union all select created_by from public.content_articles where id = p_article
    union all select assignee_id from public.content_articles where id = p_article
    union all select owner_id from public.clients where id = p_client
  ) r
  join public.team_members m on m.id = r.id and m.status = 'active'
  where r.id is not null and r.id is distinct from p_actor
$$;

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------

create or replace function public.add_content_comment(p_kind text, p_id uuid, p_body text, p_visibility text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid := private.content_item_client(p_kind, p_id);
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_me uuid := private.current_member_or_null();
begin
  if v_client is null then raise exception 'Unknown item.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  if char_length(v_body) not between 1 and 4000 then raise exception 'Write a note of up to 4,000 characters.' using errcode = '22023'; end if;
  if p_visibility not in ('internal', 'client') or (p_kind = 'idea' and p_visibility = 'client') then
    raise exception 'Choose who can see the note.' using errcode = '22023';
  end if;
  insert into public.content_comments (client_id, post_id, article_id, idea_id, author_id, visibility, body)
  values (v_client, case when p_kind = 'post' then p_id end, case when p_kind = 'article' then p_id end,
    case when p_kind = 'idea' then p_id end, v_me, p_visibility, v_body)
  returning id into v_id;
  if p_kind <> 'idea' then
    perform private.content_notify('content_comment', v_client, case when p_kind = 'post' then p_id end,
      case when p_kind = 'article' then p_id end, v_me);
  end if;
  return v_id;
end;
$$;

create or replace function public.resolve_content_comment(p_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid;
begin
  select client_id into v_client from public.content_comments where id = p_id;
  if v_client is null then raise exception 'Unknown note.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  update public.content_comments set
    resolved_at = case when p_done then now() end,
    resolved_by = case when p_done then private.current_member_or_null() end
  where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approval: the team's side
-- ---------------------------------------------------------------------------

create or replace function private.content_approval_mode(p_client_id uuid, p_kind text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when p_kind = 'post' then s.approval_posts else s.approval_articles end
    from public.content_settings s where s.client_id = p_client_id
  ), 'off')
$$;

-- Sends posts and articles to the client for approval. Returns how many are now waiting.
create or replace function public.request_content_approval(p_client_id uuid, p_posts uuid[], p_articles uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer := 0;
  k integer;
  v_me uuid := private.current_member_or_null();
begin
  perform private.require_content_writer(p_client_id);
  if coalesce(cardinality(p_posts), 0) + coalesce(cardinality(p_articles), 0) > 100 then
    raise exception 'Send up to 100 items at a time.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_posts), 0) > 0 then
    if private.content_approval_mode(p_client_id, 'post') = 'off' then
      raise exception 'Client approval for posts is off for this client. Turn it on in Content settings.' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.content_posts p
      where p.client_id = p_client_id and p.id = any (p_posts) and p.status = 'draft'
        and (p.scheduled_for is null or p.scheduled_for < now()
             or not exists (select 1 from public.content_post_targets t where t.post_id = p.id))
    ) then
      raise exception 'Every post needs an account and a date in the future before the client sees it.' using errcode = 'P0001';
    end if;
    with u as (
      update public.content_posts set approval = 'pending', approval_requested_at = now(), approval_decided_at = null,
        approval_reminded_at = null, approval_note = null, approval_by_name = null, approved_version = null
      where client_id = p_client_id and id = any (p_posts) and status = 'draft' and approval <> 'pending'
      returning id
    ), e as (
      insert into public.content_events (client_id, post_id, kind, actor_id, detail)
      select p_client_id, id, 'approval_requested', v_me, '{}' from u returning 1
    )
    select count(*) into k from e;
    n := n + k;
  end if;
  if coalesce(cardinality(p_articles), 0) > 0 then
    if private.content_approval_mode(p_client_id, 'article') = 'off' then
      raise exception 'Client approval for articles is off for this client. Turn it on in Content settings.' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.content_articles a
      where a.client_id = p_client_id and a.id = any (p_articles) and a.status = 'draft'
        and (btrim(a.title) = '' or a.word_count = 0)
    ) then
      raise exception 'Every article needs a title and text before the client sees it.' using errcode = 'P0001';
    end if;
    with u as (
      update public.content_articles set approval = 'pending', approval_requested_at = now(), approval_decided_at = null,
        approval_reminded_at = null, approval_note = null, approval_by_name = null, approved_version = null
      where client_id = p_client_id and id = any (p_articles) and status = 'draft' and approval <> 'pending'
      returning id
    ), e as (
      insert into public.content_events (client_id, article_id, kind, actor_id, detail)
      select p_client_id, id, 'approval_requested', v_me, '{}' from u returning 1
    )
    select count(*) into k from e;
    n := n + k;
  end if;
  return n;
end;
$$;

-- Takes an item back from the client (it is a plain draft again).
create or replace function public.withdraw_content_approval(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid := private.content_item_client(p_kind, p_id);
begin
  if v_client is null or p_kind not in ('post', 'article') then raise exception 'Unknown item.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  if p_kind = 'post' then
    update public.content_posts set approval = 'none', approval_requested_at = null, approval_decided_at = null,
      approval_note = null, approval_by_name = null, approved_version = null where id = p_id;
    insert into public.content_events (client_id, post_id, kind, actor_id, detail)
    values (v_client, p_id, 'approval_withdrawn', private.current_member_or_null(), '{}');
  else
    update public.content_articles set approval = 'none', approval_requested_at = null, approval_decided_at = null,
      approval_note = null, approval_by_name = null, approved_version = null where id = p_id;
    insert into public.content_events (client_id, article_id, kind, actor_id, detail)
    values (v_client, p_id, 'approval_withdrawn', private.current_member_or_null(), '{}');
  end if;
end;
$$;

-- Admins and account managers can approve in the client's place. It is written to history.
create or replace function public.skip_content_approval(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid := private.content_item_client(p_kind, p_id);
  v_me uuid := private.current_member_or_null();
  v_name text;
begin
  if v_client is null or p_kind not in ('post', 'article') then raise exception 'Unknown item.' using errcode = 'P0001'; end if;
  if not private.has_role('{admin,manager}') or not private.can_see_client(v_client) then
    raise exception 'Only admins and account managers can publish without the client''s approval.' using errcode = '42501';
  end if;
  select left(coalesce(nullif(full_name, ''), split_part(email, '@', 1)) || ' (LeadMaker)', 80) into v_name
    from public.team_members where id = v_me;
  if p_kind = 'post' then
    update public.content_posts set approval = 'approved', approval_decided_at = now(), approved_version = version,
      approval_by_name = v_name, approval_note = null where id = p_id and status = 'draft';
    if not found then raise exception 'Only a draft can be approved.' using errcode = 'P0001'; end if;
    insert into public.content_events (client_id, post_id, kind, actor_id, detail) values (v_client, p_id, 'approval_skipped', v_me, '{}');
  else
    update public.content_articles set approval = 'approved', approval_decided_at = now(), approved_version = version,
      approval_by_name = v_name, approval_note = null where id = p_id and status = 'draft';
    if not found then raise exception 'Only a draft can be approved.' using errcode = 'P0001'; end if;
    insert into public.content_events (client_id, article_id, kind, actor_id, detail) values (v_client, p_id, 'approval_skipped', v_me, '{}');
  end if;
end;
$$;

-- Editing an approved draft asks the client again (the approval covered the older version).
create or replace function private.content_approval_on_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.version <> old.version and old.approval = 'approved' and new.approval = 'approved' and new.status = 'draft' then
    new.approval := 'pending';
    new.approval_requested_at := now();
    new.approval_decided_at := null;
    new.approval_reminded_at := null;
    new.approved_version := null;
    new.approval_by_name := null;
  end if;
  return new;
end;
$$;

create trigger content_posts_approval_on_edit before update on public.content_posts
  for each row execute function private.content_approval_on_edit();
create trigger content_articles_approval_on_edit before update on public.content_articles
  for each row execute function private.content_approval_on_edit();

-- One send at a time, and never a draft the client still has to approve. The check lives here
-- so no code path can send around it.
create or replace function public.content_claim_send(p_kind text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v integer;
  v_client uuid;
  v_status public.content_status;
  v_approval public.content_approval;
  v_mode text;
begin
  if p_kind = 'post' then
    select client_id, status, approval into v_client, v_status, v_approval from public.content_posts where id = p_id;
  elsif p_kind = 'article' then
    select client_id, status, approval into v_client, v_status, v_approval from public.content_articles where id = p_id;
  else
    raise exception 'Unknown kind.' using errcode = '22023';
  end if;
  if v_client is not null and v_status in ('draft', 'cancelled') then
    v_mode := private.content_approval_mode(v_client, p_kind);
    if v_approval in ('pending', 'changes_requested') or (v_mode = 'required' and v_approval <> 'approved') then
      return jsonb_build_object('ok', false, 'version', null, 'reason', 'approval');
    end if;
  end if;
  if p_kind = 'post' then
    update public.content_posts set sending_at = now()
      where id = p_id and (sending_at is null or sending_at < now() - interval '3 minutes')
      returning version into v;
  else
    update public.content_articles set sending_at = now()
      where id = p_id and (sending_at is null or sending_at < now() - interval '3 minutes')
      returning version into v;
  end if;
  return jsonb_build_object('ok', v is not null, 'version', v);
end;
$$;

-- For the content-publish job: approved posts whose time has come (the job publishes them), and
-- what is overdue. With "publish anyway" a post nobody answered is approved by the system first.
create or replace function public.content_approval_due()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_posts uuid[];
  r record;
begin
  for r in
    update public.content_posts p set approval = 'approved', approval_decided_at = now(), approved_version = p.version,
      approval_by_name = 'No answer in time'
    from public.content_settings s, public.clients c
    where s.client_id = p.client_id and c.id = p.client_id and c.delete_after is null
      and s.approval_overdue = 'publish' and p.approval = 'pending' and p.status = 'draft'
      and p.scheduled_for <= now() and p.scheduled_for > now() - interval '6 hours'
    returning p.id, p.client_id
  loop
    insert into public.content_events (client_id, post_id, kind, detail) values (r.client_id, r.id, 'approval_skipped', '{"reason":"no_answer"}');
  end loop;

  -- Still waiting after its time: tell the team once.
  for r in
    select p.id, p.client_id from public.content_posts p
    join public.clients c on c.id = p.client_id and c.delete_after is null
    where p.approval = 'pending' and p.status = 'draft' and p.scheduled_for <= now()
      and not exists (select 1 from public.content_events e where e.post_id = p.id and e.kind = 'approval_overdue'
                      and e.at >= p.approval_requested_at)
    limit 100
  loop
    insert into public.content_events (client_id, post_id, kind, detail) values (r.client_id, r.id, 'approval_overdue', '{}');
    perform private.content_notify('content_overdue', r.client_id, r.id, null, null);
  end loop;

  select coalesce(array_agg(p.id order by p.scheduled_for), '{}') into v_posts
  from public.content_posts p
  join public.clients c on c.id = p.client_id and c.delete_after is null
  where p.approval = 'approved' and p.status = 'draft'
    and p.scheduled_for <= now() and p.scheduled_for > now() - interval '6 hours'
    and (p.sending_at is null or p.sending_at < now() - interval '3 minutes');
  return jsonb_build_object('posts', to_jsonb(v_posts[1:20]));
end;
$$;

-- Items waiting longer than two days without a reminder (the job emails the client once).
create or replace function public.content_approval_reminders()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  with due as (
    select p.client_id from public.content_posts p
      where p.approval = 'pending' and p.status = 'draft' and p.approval_reminded_at is null
        and p.approval_requested_at < now() - interval '2 days' and p.scheduled_for > now()
    union
    select a.client_id from public.content_articles a
      where a.approval = 'pending' and a.status = 'draft' and a.approval_reminded_at is null
        and a.approval_requested_at < now() - interval '2 days'
  ), picked as (
    select d.client_id from due d join public.clients c on c.id = d.client_id and c.delete_after is null limit 20
  ), p1 as (
    update public.content_posts set approval_reminded_at = now()
    where approval = 'pending' and status = 'draft' and client_id in (select client_id from picked) returning 1
  ), a1 as (
    update public.content_articles set approval_reminded_at = now()
    where approval = 'pending' and status = 'draft' and client_id in (select client_id from picked) returning 1
  )
  select coalesce(jsonb_agg(client_id), '[]') into v from picked;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approval: the client's side (private link, no sign-in)
-- ---------------------------------------------------------------------------

create or replace function public.portal_content_get(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  cid uuid := private.portal_client(p_token);
  result jsonb;
begin
  if cid is null or exists (select 1 from public.clients c where c.id = cid and c.delete_after is not null) then
    return null;
  end if;
  select jsonb_build_object(
    'timezone', coalesce((select s.timezone from public.content_settings s where s.client_id = cid), 'America/Phoenix'),
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'text', p.content, 'when', p.scheduled_for, 'approval', p.approval,
        'decided_at', p.approval_decided_at, 'by', p.approval_by_name, 'note', p.approval_note,
        'accounts', coalesce((
          select jsonb_agg(jsonb_build_object('platform', t.platform, 'name', t.account_name, 'text', t.custom_content,
            'settings', t.settings - 'consent') order by t.platform)
          from public.content_post_targets t where t.post_id = p.id), '[]'),
        'media', coalesce((
          select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'alt', m.alt_text,
            'path', case when m.kind = 'image' then m.storage_path else m.thumb_path end) order by x.ord)
          from unnest(p.media_ids[1:6]) with ordinality as x(mid, ord)
          join public.content_media m on m.id = x.mid and m.client_id = cid), '[]')
      ) order by (p.approval = 'pending') desc, p.scheduled_for)
      from public.content_posts p
      where p.client_id = cid and p.status = 'draft'
        and (p.approval = 'pending' or (p.approval in ('approved', 'changes_requested') and p.approval_decided_at > now() - interval '30 days'))
    ), '[]'),
    'articles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'title', a.title, 'excerpt', a.excerpt, 'body_html', a.body_html, 'words', a.word_count,
        'when', a.publish_at, 'approval', a.approval, 'decided_at', a.approval_decided_at, 'by', a.approval_by_name,
        'note', a.approval_note,
        'image', (select m.storage_path from public.content_media m where m.id = a.featured_media_id and m.client_id = cid and m.kind = 'image')
      ) order by (a.approval = 'pending') desc, a.publish_at nulls last)
      from public.content_articles a
      where a.client_id = cid and a.status = 'draft'
        and (a.approval = 'pending' or (a.approval in ('approved', 'changes_requested') and a.approval_decided_at > now() - interval '30 days'))
    ), '[]')
  ) into result;
  return result;
end;
$$;

create or replace function public.portal_content_decide(p_token text, p_kind text, p_id uuid, p_decision text, p_note text, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := private.portal_client(p_token);
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 2000);
  v_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 80);
  v_approval public.content_approval;
  v_event text;
begin
  if cid is null or exists (select 1 from public.clients c where c.id = cid and c.delete_after is not null) then
    raise exception 'This link isn''t active.' using errcode = '42501';
  end if;
  if p_kind not in ('post', 'article') or private.content_item_client(p_kind, p_id) is distinct from cid then
    raise exception 'This item isn''t available.' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'Choose approve or ask for changes.' using errcode = 'P0001';
  end if;
  if p_decision = 'changes_requested' and v_note is null then
    raise exception 'Tell us what to change.' using errcode = 'P0001';
  end if;
  -- A person approves a month in a minute; a script hammering the link does not get far.
  if (select count(*) from public.content_events e where e.client_id = cid and e.actor_id is null
        and e.kind in ('approved', 'changes_requested') and e.at > now() - interval '1 hour') >= 150 then
    raise exception 'Too many answers in a short time. Try again in an hour.' using errcode = 'P0001';
  end if;
  v_approval := p_decision::public.content_approval;
  v_event := p_decision;
  if p_kind = 'post' then
    update public.content_posts set approval = v_approval, approval_decided_at = now(), approved_version = case when v_approval = 'approved' then version end,
      approval_by_name = v_name, approval_note = v_note
    where id = p_id and status = 'draft' and approval = 'pending';
    if not found then raise exception 'Already answered, thanks.' using errcode = 'P0001'; end if;
    insert into public.content_events (client_id, post_id, kind, detail) values (cid, p_id, v_event, jsonb_build_object('by', v_name));
    if v_note is not null then
      insert into public.content_comments (client_id, post_id, client_name, from_client, visibility, body) values (cid, p_id, v_name, true, 'client', v_note);
    end if;
    perform private.content_notify(case when v_approval = 'approved' then 'content_approved' else 'content_changes' end::public.notification_kind, cid, p_id, null, null);
  else
    update public.content_articles set approval = v_approval, approval_decided_at = now(), approved_version = case when v_approval = 'approved' then version end,
      approval_by_name = v_name, approval_note = v_note
    where id = p_id and status = 'draft' and approval = 'pending';
    if not found then raise exception 'Already answered, thanks.' using errcode = 'P0001'; end if;
    insert into public.content_events (client_id, article_id, kind, detail) values (cid, p_id, v_event, jsonb_build_object('by', v_name));
    if v_note is not null then
      insert into public.content_comments (client_id, article_id, client_name, from_client, visibility, body) values (cid, p_id, v_name, true, 'client', v_note);
    end if;
    perform private.content_notify(case when v_approval = 'approved' then 'content_approved' else 'content_changes' end::public.notification_kind, cid, null, p_id, null);
  end if;
  return p_decision;
end;
$$;

revoke execute on function private.content_notify(public.notification_kind, uuid, uuid, uuid, uuid),
  private.content_approval_mode(uuid, text), private.content_approval_on_edit() from public, anon, authenticated;
revoke execute on function public.add_content_comment(text, uuid, text, text), public.resolve_content_comment(uuid, boolean),
  public.request_content_approval(uuid, uuid[], uuid[]), public.withdraw_content_approval(text, uuid),
  public.skip_content_approval(text, uuid) from public, anon;
grant execute on function public.add_content_comment(text, uuid, text, text), public.resolve_content_comment(uuid, boolean),
  public.request_content_approval(uuid, uuid[], uuid[]), public.withdraw_content_approval(text, uuid),
  public.skip_content_approval(text, uuid) to authenticated, service_role;
revoke execute on function public.content_approval_due(), public.content_approval_reminders() from public, anon, authenticated;
grant execute on function public.content_approval_due(), public.content_approval_reminders() to service_role;
revoke execute on function public.portal_content_get(text), public.portal_content_decide(text, text, uuid, text, text, text) from public;
grant execute on function public.portal_content_get(text), public.portal_content_decide(text, text, uuid, text, text, text) to anon, authenticated, service_role;
