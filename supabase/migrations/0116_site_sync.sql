-- 0116 · Site sync: articles follow what happens to them on the client's site
-- (docs/plans/site-sync/00-plan.md). A removed article gets status 'cancelled' with removed_at
-- set: every count of drafts and published articles already leaves 'cancelled' out.
-- The app's checks (features/content/site-sync) decide; content_article_site_result applies.

alter table public.content_articles
  -- ok, changed (edited on the site), not_showing (the file is there, the page isn't).
  add column site_state text not null default 'ok' check (site_state in ('ok', 'changed', 'not_showing')),
  -- The version last seen on the site (Git file fingerprint), so an edit is read once.
  add column site_seen text check (char_length(site_seen) <= 100),
  add column site_checked_at timestamptz,
  add column site_misses integer not null default 0,
  add column site_missed_at timestamptz,
  add column removed_at timestamptz,
  add column removed_how text check (removed_how in ('deleted', 'unpublished')),
  add column removed_by text check (char_length(removed_by) <= 120),
  add column removed_ref text check (char_length(removed_ref) <= 300),
  -- Where it was (address, file, post ID, dates), to recognise it when it comes back.
  add column removed_from jsonb,
  add column delete_after timestamptz,
  add constraint content_articles_removed check ((removed_at is null) = (removed_how is null));
create index content_articles_removed_idx on public.content_articles (client_id, removed_at) where removed_at is not null;
create index content_articles_delete_after_idx on public.content_articles (delete_after) where delete_after is not null;
create index content_articles_site_check_idx on public.content_articles (site_kind, site_checked_at) where status = 'published' or removed_at is not null;

alter table public.git_connections
  add column seen_head text check (char_length(seen_head) <= 64),
  add column posts_checked_at timestamptz,
  -- Articles that seem gone all at once; a person decides.
  add column pending_removals uuid[] not null default '{}';

-- ---------------------------------------------------------------------------
-- Leaving "removed", and a fresh start after we send something
-- ---------------------------------------------------------------------------

create or replace function private.content_article_site_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Published again, kept as a draft, or edited: it isn't a removed article any more.
  if old.removed_at is not null and new.status <> 'cancelled' then
    new.removed_at := null; new.removed_how := null; new.removed_by := null; new.removed_ref := null;
    new.removed_from := null; new.delete_after := null;
  end if;
  if new.git_commit_sha is distinct from old.git_commit_sha or new.wp_modified_gmt is distinct from old.wp_modified_gmt
     or new.sent_version is distinct from old.sent_version then
    new.site_state := 'ok'; new.site_seen := null; new.site_misses := 0; new.site_missed_at := null;
  end if;
  return new;
end;
$$;
create trigger content_articles_site_fields before update on public.content_articles
  for each row execute function private.content_article_site_fields();

-- ---------------------------------------------------------------------------
-- content_article_after_write (from 0077): removed and restored on the site get their own history,
-- activity and notification; delivered work of past months stays counted.
-- ---------------------------------------------------------------------------

create or replace function private.content_article_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := private.content_actor();
  owner uuid;
  v_url text := coalesce(new.wp_url, new.live_url);
  v_site text;
begin
  if tg_op = 'INSERT' then
    insert into public.content_events (client_id, article_id, kind, actor_id) values (new.client_id, new.id, 'created', actor);
    return null;
  end if;

  if new.status = 'published' then
    insert into public.work_items (client_id, kind, quantity, delivered_on, title, url, source, source_id, created_by)
    values (new.client_id, 'articles', 1, (coalesce(new.published_at, now()) at time zone 'America/Phoenix')::date,
      left('Article: ' || coalesce(nullif(btrim(new.title), ''), 'Untitled'), 200),
      case when char_length(v_url) <= 500 then v_url end, 'article', new.id, new.created_by)
    on conflict (source, source_id, client_id) where source_id is not null do update
      set url = excluded.url, title = excluded.title;
  elsif old.status = 'published' then
    -- Delivered in an earlier month: it stays in that month's count (the client's report has it).
    delete from public.work_items where source = 'article' and source_id = new.id and client_id = new.client_id
      and month >= private.agency_month();
  end if;

  if new.status is not distinct from old.status then return null; end if;
  v_site := case when new.site_kind = 'git' then private.git_label(new.git_connection_id)
                 when new.site_kind = 'wp_connector' then (select private.wp_host(w.home_url) from public.wp_connections w where w.id = new.wp_connection_id) end;

  if new.removed_at is not null and old.removed_at is null then
    insert into public.content_events (client_id, article_id, kind, actor_id, detail)
    values (new.client_id, new.id, case when new.removed_how = 'deleted' then 'removed_on_site' else 'unpublished_on_site' end, actor,
      jsonb_strip_nulls(jsonb_build_object('from', old.status, 'by', new.removed_by, 'ref', new.removed_ref, 'at', new.removed_at, 'url', new.removed_from ->> 'url')));
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (actor, new.client_id, 'content.article_removed',
      jsonb_strip_nulls(jsonb_build_object('article_id', new.id, 'title', coalesce(nullif(new.title, ''), 'Untitled'),
        'how', new.removed_how, 'url', new.removed_from ->> 'url', 'site', v_site)));
    -- One notification per person and client, however many articles went.
    if actor is null then
      select c.owner_id into owner from public.clients c where c.id = new.client_id;
      insert into public.notifications (recipient_id, kind, client_id, content_article_id)
      select x.id, 'content_removed', new.client_id, new.id
      from (
        select m.id from public.team_members m where m.status = 'active' and m.id in (new.created_by, owner)
        union
        select m.id from public.team_members m where m.status = 'active' and m.role = 'admin'
          and not exists (select 1 from public.team_members y where y.status = 'active' and y.id in (new.created_by, owner))
      ) x
      where not exists (
        select 1 from public.notifications n where n.recipient_id = x.id and n.client_id = new.client_id
          and n.kind = 'content_removed' and n.created_at > now() - interval '10 minutes');
    end if;
    return null;
  end if;
  if old.removed_at is not null and new.status = 'published' and current_setting('app.site_back', true) = '1' then
    insert into public.content_events (client_id, article_id, kind, actor_id, detail)
    values (new.client_id, new.id, 'restored_on_site', actor, jsonb_strip_nulls(jsonb_build_object('url', v_url)));
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (actor, new.client_id, 'content.article_restored',
      jsonb_strip_nulls(jsonb_build_object('article_id', new.id, 'title', coalesce(nullif(new.title, ''), 'Untitled'), 'url', v_url, 'site', v_site)));
    return null;
  end if;

  insert into public.content_events (client_id, article_id, kind, actor_id, detail)
  values (new.client_id, new.id, new.status::text, actor,
    jsonb_strip_nulls(jsonb_build_object('from', old.status, 'error', new.last_error, 'publish_at', new.publish_at)));

  if new.status in ('scheduled', 'published', 'failed') then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (actor, new.client_id, 'content.article_' || new.status::text,
      jsonb_strip_nulls(jsonb_build_object('article_id', new.id, 'title', coalesce(nullif(new.title, ''), 'Untitled'),
        'url', v_url, 'publish_at', new.publish_at, 'error', new.last_error, 'site', v_site)));
  end if;

  if new.status = 'failed' then
    select c.owner_id into owner from public.clients c where c.id = new.client_id;
    insert into public.notifications (recipient_id, kind, client_id, content_article_id)
    select distinct x, 'content_failed'::public.notification_kind, new.client_id, new.id
    from unnest(array[new.created_by, owner]) x
    where x is not null and x is distinct from actor;
  elsif new.status = 'published'
        and (old.status = 'scheduled' or (old.status = 'publishing' and new.site_kind = 'git' and new.publish_at is not null))
        and new.created_by is not null and new.created_by is distinct from actor then
    insert into public.notifications (recipient_id, kind, client_id, content_article_id)
    values (new.created_by, 'content_published', new.client_id, new.id);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- The one place a check's result is applied. p: kind (same, changed, not_showing, miss, moved, gone,
-- hidden, back) and, as needed, seen, at, by, ref, path, blob, url, slug, actor, release.
-- Returns what was done. Safe to call twice.
-- ---------------------------------------------------------------------------

create or replace function public.content_article_site_result(p_article_id uuid, p jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  r public.content_articles;
  k text := p ->> 'kind';
  v_release boolean := coalesce((p ->> 'release')::boolean, false);
  v_url text := nullif(p ->> 'url', '');
  v_how text := case when p ->> 'kind' = 'gone' then 'deleted' else 'unpublished' end;
  f jsonb;
begin
  select * into r from public.content_articles where id = p_article_id for update;
  if not found then return 'unknown'; end if;
  if nullif(p ->> 'actor', '') is not null then perform set_config('app.content_actor', p ->> 'actor', true); end if;
  -- Being sent right now: the next check decides.
  if not v_release and r.sending_at > now() - interval '3 minutes' then return 'skipped'; end if;
  if v_url is not null and (v_url !~ '^https?://' or char_length(v_url) > 1000) then v_url := null; end if;

  if k in ('same', 'changed', 'not_showing') then
    update public.content_articles set
      site_state = case when k = 'same' and p ? 'keep' then site_state when k = 'same' then 'ok' else k end,
      site_seen = coalesce(p ->> 'seen', site_seen), site_checked_at = now(), site_misses = 0, site_missed_at = null
    where id = r.id;
    return k;
  end if;
  if k = 'miss' then
    update public.content_articles set site_checked_at = now(), site_misses = site_misses + 1, site_missed_at = coalesce(site_missed_at, now())
    where id = r.id;
    return k;
  end if;

  if k = 'moved' then
    if r.status <> 'published' then return 'skipped'; end if;
    update public.content_articles set
      git_path = coalesce(p ->> 'path', git_path), live_url = coalesce(v_url, live_url),
      slug = case when p ->> 'slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(p ->> 'slug') <= 200 then p ->> 'slug' else slug end,
      site_state = case when p ->> 'blob' is distinct from git_blob_sha then 'changed' else 'ok' end,
      site_seen = p ->> 'blob', site_checked_at = now(), site_misses = 0, site_missed_at = null
    where id = r.id;
    insert into public.content_events (client_id, article_id, kind, actor_id, detail)
    values (r.client_id, r.id, 'moved_on_site', null, jsonb_strip_nulls(jsonb_build_object('from', r.git_path, 'to', p ->> 'path', 'url', v_url)));
    return k;
  end if;

  if k in ('gone', 'hidden') then
    -- Already removed: an unpublished post can still be deleted later, and the other way round.
    if r.removed_at is not null then
      if r.removed_how = v_how then
        update public.content_articles set site_checked_at = now(), site_seen = coalesce(p ->> 'seen', site_seen) where id = r.id;
        return 'same';
      end if;
      update public.content_articles set
        removed_how = v_how, removed_by = left(p ->> 'by', 120), removed_ref = left(p ->> 'ref', 300),
        removed_at = coalesce(private.content_ts(p ->> 'at'), now()),
        delete_after = case when v_how = 'deleted' then now() + interval '30 days' end,
        git_path = case when v_how = 'deleted' then null else git_path end,
        git_blob_sha = case when v_how = 'deleted' then null else git_blob_sha end,
        wp_post_id = case when v_how = 'deleted' then null else coalesce(wp_post_id, nullif(removed_from ->> 'wp_post_id', '')::bigint) end,
        wp_article_id = case when v_how = 'deleted' then null else coalesce(wp_article_id, removed_from ->> 'wp_article_id') end,
        site_seen = p ->> 'seen', site_checked_at = now(), site_misses = 0, site_missed_at = null
      where id = r.id;
      return k;
    end if;
    if r.status <> 'published' then return 'skipped'; end if;
    f := jsonb_strip_nulls(jsonb_build_object(
      'url', coalesce(r.live_url, r.wp_url), 'git_path', r.git_path, 'git_blob_sha', r.git_blob_sha,
      'wp_post_id', r.wp_post_id, 'wp_modified_gmt', r.wp_modified_gmt, 'wp_article_id', r.wp_article_id, 'wp_status', r.wp_status,
      'published_at', r.published_at, 'sent_version', r.sent_version));
    update public.content_articles set
      status = 'cancelled', removed_at = least(coalesce(private.content_ts(p ->> 'at'), now()), now()), removed_how = v_how,
      removed_by = left(p ->> 'by', 120), removed_ref = left(p ->> 'ref', 300), removed_from = f,
      delete_after = case when v_how = 'deleted' then now() + interval '30 days' end,
      published_at = null, publish_at = null, live_url = null, wp_url = null, last_error = null,
      git_deploy_state = 'none', git_deploy_error = null, git_deploy_url = null,
      -- A deleted post is gone: publishing again starts afresh. An unpublished one is still there.
      git_path = case when v_how = 'deleted' then null else git_path end,
      git_blob_sha = case when v_how = 'deleted' then null else git_blob_sha end,
      wp_post_id = case when v_how = 'deleted' then null else wp_post_id end,
      wp_modified_gmt = case when v_how = 'deleted' then null else wp_modified_gmt end,
      wp_article_id = case when v_how = 'deleted' then null else wp_article_id end,
      wp_status = case when v_how = 'deleted' then null else wp_status end,
      sent_version = case when v_how = 'deleted' then null else sent_version end,
      sending_at = case when v_release then null else sending_at end,
      last_synced_at = now(), updated_at = now()
    where id = r.id;
    update public.content_articles set site_state = 'ok', site_seen = p ->> 'seen', site_checked_at = now(), site_misses = 0, site_missed_at = null
    where id = r.id;
    return k;
  end if;

  if k = 'back' then
    if r.removed_at is null then return 'skipped'; end if;
    f := coalesce(r.removed_from, '{}');
    perform set_config('app.site_back', '1', true);
    update public.content_articles set
      status = 'published', published_at = coalesce(private.content_ts(f ->> 'published_at'), now()),
      live_url = case when site_kind = 'wordpress' then live_url else coalesce(v_url, f ->> 'url') end,
      wp_url = case when site_kind = 'wordpress' then coalesce(v_url, f ->> 'url') else wp_url end,
      git_path = case when site_kind = 'git' then coalesce(p ->> 'path', f ->> 'git_path') end,
      git_blob_sha = case when site_kind = 'git' then f ->> 'git_blob_sha' end,
      git_deploy_state = case when site_kind = 'git' then 'live'::public.git_deploy_state else git_deploy_state end,
      wp_post_id = nullif(f ->> 'wp_post_id', '')::bigint,
      wp_modified_gmt = nullif(f ->> 'wp_modified_gmt', '')::timestamptz,
      wp_article_id = f ->> 'wp_article_id', wp_status = coalesce(p ->> 'wp_status', f ->> 'wp_status'),
      sent_version = nullif(f ->> 'sent_version', '')::integer,
      last_synced_at = now(), updated_at = now()
    where id = r.id;
    perform set_config('app.site_back', '', true);
    update public.content_articles set
      site_state = case when p ->> 'blob' is not null and p ->> 'blob' is distinct from git_blob_sha then 'changed' else 'ok' end,
      site_seen = p ->> 'blob', site_checked_at = now()
    where id = r.id;
    return k;
  end if;
  return 'unknown';
end;
$$;

-- "Keep as a draft".
create or replace function public.content_article_keep(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.content_articles;
begin
  select * into r from public.content_articles where id = p_id for update;
  if not found then raise exception 'Unknown article.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(r.client_id);
  if r.removed_at is null then return; end if;
  update public.content_articles set status = 'draft', updated_at = now(), updated_by = private.current_member_or_null() where id = p_id;
end;
$$;

-- Deleted on the site 30 days ago and nobody wanted it back.
create or replace function public.content_articles_expire()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := 0; r record;
begin
  for r in
    delete from public.content_articles
    where delete_after < now() and removed_at is not null and removed_how = 'deleted' and status = 'cancelled'
    returning client_id, title
  loop
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (null, r.client_id, 'content.article_expired', jsonb_build_object('title', coalesce(nullif(r.title, ''), 'Untitled')));
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- The Connector's page list learns something about one of our posts: check that article now.
-- ---------------------------------------------------------------------------

create or replace function private.wp_pages_article_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status or new.deleted_at is distinct from old.deleted_at then
    update public.content_articles a set site_checked_at = null
    where a.wp_connection_id = new.connection_id
      and (a.wp_post_id = new.wp_id or (a.removed_at is not null and a.removed_from ->> 'wp_post_id' = new.wp_id::text));
  end if;
  return null;
end;
$$;
create trigger wp_pages_article_check after update of status, deleted_at on public.wp_pages
  for each row execute function private.wp_pages_article_check();

-- The Articles tab's counts: removed articles have their own, and leave All and Drafts.
do $$
declare d text := pg_get_functiondef('public.content_summary(uuid, date)'::regprocedure);
  o text := $o$      select jsonb_build_object(
        'all', count(*),
        'draft', count(*) filter (where a.status in ('draft', 'cancelled')),$o$;
begin
  if position(o in d) = 0 then raise exception 'content_summary has changed'; end if;
  execute replace(d, o, $n$      select jsonb_build_object(
        'all', count(*) filter (where a.removed_at is null),
        'draft', count(*) filter (where a.status in ('draft', 'cancelled') and a.removed_at is null),
        'removed', count(*) filter (where a.removed_at is not null),$n$);
end $$;

revoke execute on function public.content_article_site_result(uuid, jsonb), public.content_articles_expire() from public, anon, authenticated;
grant execute on function public.content_article_site_result(uuid, jsonb), public.content_articles_expire() to service_role;
revoke execute on function public.content_article_keep(uuid) from public, anon;
grant execute on function public.content_article_keep(uuid) to authenticated, service_role;
revoke execute on function private.content_article_site_fields(), private.wp_pages_article_check() from public, anon, authenticated;
