-- Content upgrade, phases 6-9: settings for approval / AI voice / link tags, saved text, media
-- tags and usage, post results, version history and the all-clients view.

-- The new Content settings (admins and account managers). Keys left out of p stay as they are.
create or replace function public.save_content_upgrade_settings(p_client_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_voice text := nullif(btrim(coalesce(p->>'voice', '')), '');
  v_avoid text := nullif(btrim(coalesce(p->>'voice_avoid', '')), '');
  v_campaign text := nullif(btrim(coalesce(p->>'utm_campaign', '')), '');
begin
  perform private.require_content_admin(p_client_id);
  if (p ? 'approval_posts' and p->>'approval_posts' not in ('off', 'optional', 'required'))
     or (p ? 'approval_articles' and p->>'approval_articles' not in ('off', 'optional', 'required'))
     or (p ? 'approval_overdue' and p->>'approval_overdue' not in ('hold', 'publish')) then
    raise exception 'Unknown approval setting.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_voice, '')) > 1000 then raise exception 'Keep the voice notes under 1,000 characters.' using errcode = '22023'; end if;
  if char_length(coalesce(v_avoid, '')) > 300 then raise exception 'Keep the words to avoid under 300 characters.' using errcode = '22023'; end if;
  if v_campaign is not null and v_campaign !~ '^[A-Za-z0-9_-]{1,60}$' then
    raise exception 'The campaign name can use letters, numbers, - and _ (60 at most).' using errcode = '22023';
  end if;
  insert into public.content_settings (client_id) values (p_client_id) on conflict (client_id) do nothing;
  update public.content_settings set
    approval_posts = case when p ? 'approval_posts' then p->>'approval_posts' else approval_posts end,
    approval_articles = case when p ? 'approval_articles' then p->>'approval_articles' else approval_articles end,
    approval_overdue = case when p ? 'approval_overdue' then p->>'approval_overdue' else approval_overdue end,
    voice = case when p ? 'voice' then v_voice else voice end,
    voice_avoid = case when p ? 'voice_avoid' then v_avoid else voice_avoid end,
    utm_enabled = case when p ? 'utm_enabled' then coalesce((p->>'utm_enabled')::boolean, false) else utm_enabled end,
    utm_campaign = case when p ? 'utm_campaign' then v_campaign else utm_campaign end,
    updated_by = private.current_member_or_null(), updated_at = now()
  where client_id = p_client_id;
  -- Turning approval off releases what was waiting.
  if p->>'approval_posts' = 'off' then
    update public.content_posts set approval = 'none' where client_id = p_client_id and status = 'draft' and approval <> 'none';
  end if;
  if p->>'approval_articles' = 'off' then
    update public.content_articles set approval = 'none' where client_id = p_client_id and status = 'draft' and approval <> 'none';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Saved text (templates, hashtag groups, sign-offs, links, article outlines)
-- ---------------------------------------------------------------------------

create or replace function public.save_content_snippet(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_kind text := p->>'kind';
  v_name text := btrim(coalesce(p->>'name', ''));
  v_body text := btrim(coalesce(p->>'body', ''));
begin
  if v_id is not null then
    select client_id into v_client from public.content_snippets where id = v_id;
    if not found then raise exception 'Unknown saved text.' using errcode = 'P0001'; end if;
  end if;
  if v_client is null then
    if not private.has_role('{admin,manager}') then
      raise exception 'Only admins and account managers can change saved text for the whole agency.' using errcode = '42501';
    end if;
  else
    perform private.require_content_writer(v_client);
  end if;
  if v_kind is null or v_kind not in ('caption', 'hashtags', 'signoff', 'link', 'outline') then raise exception 'Pick what kind of text it is.' using errcode = '22023'; end if;
  if char_length(v_name) not between 1 and 80 then raise exception 'Give it a name of up to 80 characters.' using errcode = '22023'; end if;
  if char_length(v_body) not between 1 and 5000 then raise exception 'The text can be up to 5,000 characters.' using errcode = '22023'; end if;
  if v_id is null then
    if (select count(*) from public.content_snippets s where s.client_id is not distinct from v_client) >= 200 then
      raise exception 'That is the limit of 200 saved texts.' using errcode = 'P0001';
    end if;
    insert into public.content_snippets (client_id, kind, name, body, created_by)
    values (v_client, v_kind, v_name, v_body, private.current_member_or_null()) returning id into v_id;
  else
    update public.content_snippets set kind = v_kind, name = v_name, body = v_body, updated_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_content_snippet(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid; v_found boolean;
begin
  select true, client_id into v_found, v_client from public.content_snippets where id = p_id;
  if v_found is null then raise exception 'Unknown saved text.' using errcode = 'P0001'; end if;
  if v_client is null then
    if not private.has_role('{admin,manager}') then
      raise exception 'Only admins and account managers can change saved text for the whole agency.' using errcode = '42501';
    end if;
  else
    perform private.require_content_writer(v_client);
  end if;
  delete from public.content_snippets where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Media: tags, and how often each file is used (counted in the database, not the app)
-- ---------------------------------------------------------------------------

create or replace function public.set_content_media_tags(p_id uuid, p_tags text[])
returns text[] language plpgsql security definer set search_path = '' as $$
declare v_client uuid; v_tags text[];
begin
  select client_id into v_client from public.content_media where id = p_id;
  if v_client is null then raise exception 'Unknown file.' using errcode = 'P0001'; end if;
  perform private.require_content_writer(v_client);
  select coalesce(array_agg(distinct t order by t), '{}') into v_tags
  from (select left(lower(btrim(x)), 30) as t from unnest(coalesce(p_tags, '{}')) x) s
  where t <> '' and t ~ '^[a-z0-9][a-z0-9 _-]*$';
  if cardinality(v_tags) > 20 then raise exception 'Up to 20 tags a file.' using errcode = '22023'; end if;
  update public.content_media set tags = v_tags where id = p_id;
  return v_tags;
end;
$$;

create or replace function public.content_media_usage(p_client_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_object_agg(mid, n), '{}') from (
    select mid, count(*) as n from (
      select distinct p.id, unnest(p.media_ids) as mid from public.content_posts p where p.client_id = p_client_id
      union
      select distinct t.post_id, unnest(t.custom_media_ids) from public.content_post_targets t
        where t.client_id = p_client_id and t.custom_media_ids is not null
      union
      select a.id, a.featured_media_id from public.content_articles a
        where a.client_id = p_client_id and a.featured_media_id is not null
    ) u group by mid
  ) c
$$;

-- ---------------------------------------------------------------------------
-- Post results (service role: only the sync job writes them) and best times
-- ---------------------------------------------------------------------------

create or replace function public.zernio_store_post_metrics(p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.content_post_metrics as m (target_id, client_id, post_id, impressions, reach, likes, comments, shares,
    saves, clicks, views, engagement_rate, synced_at)
  select t.id, t.client_id, t.post_id,
    nullif(r->>'impressions', '')::bigint, nullif(r->>'reach', '')::bigint, nullif(r->>'likes', '')::bigint,
    nullif(r->>'comments', '')::bigint, nullif(r->>'shares', '')::bigint, nullif(r->>'saves', '')::bigint,
    nullif(r->>'clicks', '')::bigint, nullif(r->>'views', '')::bigint,
    least(nullif(r->>'engagement_rate', '')::numeric, 9999), now()
  from jsonb_array_elements(coalesce(p_rows, '[]')) r
  join public.content_post_targets t on t.id = (r->>'target_id')::uuid
  where t.platform <> 'twitter'
  on conflict (target_id) do update set
    impressions = excluded.impressions, reach = excluded.reach, likes = excluded.likes, comments = excluded.comments,
    shares = excluded.shares, saves = excluded.saves, clicks = excluded.clicks, views = excluded.views,
    engagement_rate = excluded.engagement_rate, synced_at = now();
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.content_store_best_times(p_client_id uuid, p jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.content_settings (client_id, best_times, best_times_at) values (p_client_id, p, now())
  on conflict (client_id) do update set best_times = excluded.best_times, best_times_at = now()
$$;

-- ---------------------------------------------------------------------------
-- AI drafting: Content's own daily cap per client, so it can't drain the shared AI budget
-- ---------------------------------------------------------------------------

create or replace function public.content_ai_problem(p_client_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_content_writer(p_client_id);
  if (select count(*) from public.ai_calls c where c.client_id = p_client_id and c.feature like 'content.%'
        and c.created_at > now() - interval '24 hours') >= 40 then
    return 'This client reached today''s limit of 40 AI drafts. Try again tomorrow.';
  end if;
  return public.dfs_ai_budget_problem();
end;
$$;

-- ---------------------------------------------------------------------------
-- Version history: what a post or article said at each save (the last 30)
-- ---------------------------------------------------------------------------

create or replace function private.content_keep_version()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.content_actor();
  v_snap jsonb;
begin
  if tg_op = 'UPDATE' and new.version = old.version then return null; end if;
  if tg_table_name = 'content_posts' then
    v_snap := jsonb_build_object('title', new.title, 'content', new.content, 'media_ids', to_jsonb(new.media_ids),
      'scheduled_for', new.scheduled_for);
    insert into public.content_versions (client_id, post_id, version, snapshot, actor_id)
    values (new.client_id, new.id, new.version, v_snap, v_actor);
    delete from public.content_versions v where v.post_id = new.id and v.id not in (
      select id from public.content_versions where post_id = new.id order by version desc, id desc limit 30);
  else
    -- Articles autosave every few seconds: keep one version per person per 10 minutes.
    if exists (select 1 from public.content_versions v where v.article_id = new.id and v.actor_id is not distinct from v_actor
               and v.created_at > now() - interval '10 minutes') then
      update public.content_versions v set version = new.version, created_at = v.created_at,
        snapshot = jsonb_build_object('title', new.title, 'slug', new.slug, 'body_html', new.body_html, 'excerpt', new.excerpt,
          'seo_title', new.seo_title, 'meta_description', new.meta_description, 'focus_keyword', new.focus_keyword, 'tags', to_jsonb(new.tags))
      where v.id = (select id from public.content_versions where article_id = new.id and actor_id is not distinct from v_actor
                    order by id desc limit 1);
      return null;
    end if;
    v_snap := jsonb_build_object('title', new.title, 'slug', new.slug, 'body_html', new.body_html, 'excerpt', new.excerpt,
      'seo_title', new.seo_title, 'meta_description', new.meta_description, 'focus_keyword', new.focus_keyword, 'tags', to_jsonb(new.tags));
    insert into public.content_versions (client_id, article_id, version, snapshot, actor_id)
    values (new.client_id, new.id, new.version, v_snap, v_actor);
    delete from public.content_versions v where v.article_id = new.id and v.id not in (
      select id from public.content_versions where article_id = new.id order by version desc, id desc limit 30);
  end if;
  return null;
end;
$$;

create trigger content_posts_keep_version after insert or update on public.content_posts
  for each row execute function private.content_keep_version();
create trigger content_articles_keep_version after insert or update on public.content_articles
  for each row execute function private.content_keep_version();

-- ---------------------------------------------------------------------------
-- All clients on one page (row level security decides which clients the caller sees)
-- ---------------------------------------------------------------------------

create or replace function public.content_overview(p_month date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(row order by (row->>'attention')::int desc, row->>'name'), '[]') from (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'slug', c.slug,
      'articles_target', coalesce(c.articles_target, 0), 'gbp_target', coalesce(c.gbp_posts_target, 0),
      'articles_done', coalesce((select sum(w.quantity) from public.work_items w where w.client_id = c.id and w.month = p_month and w.kind = 'articles'), 0),
      'gbp_done', coalesce((select sum(w.quantity) from public.work_items w where w.client_id = c.id and w.month = p_month and w.kind = 'gbp_posts'), 0),
      'scheduled', (select count(*) from public.content_posts p where p.client_id = c.id and p.status in ('scheduled', 'publishing'))
                 + (select count(*) from public.content_articles a where a.client_id = c.id and a.status in ('scheduled', 'publishing')),
      'drafts', (select count(*) from public.content_posts p where p.client_id = c.id and p.status = 'draft')
              + (select count(*) from public.content_articles a where a.client_id = c.id and a.status = 'draft'),
      'waiting', (select count(*) from public.content_posts p where p.client_id = c.id and p.status = 'draft' and p.approval = 'pending')
               + (select count(*) from public.content_articles a where a.client_id = c.id and a.status = 'draft' and a.approval = 'pending'),
      'attention', (select count(*) from public.content_posts p where p.client_id = c.id and (p.status in ('failed', 'partial') or (p.status = 'draft' and p.approval = 'changes_requested')))
                 + (select count(*) from public.content_articles a where a.client_id = c.id and (a.status = 'failed' or (a.status = 'draft' and a.approval = 'changes_requested'))),
      'ideas', (select count(*) from public.content_ideas i where i.client_id = c.id and i.month = p_month and i.post_id is null and i.article_id is null),
      'next_at', (select min(x.at) from (
          select p.scheduled_for as at from public.content_posts p where p.client_id = c.id and p.status in ('draft', 'scheduled') and p.scheduled_for > now()
          union all select a.publish_at from public.content_articles a where a.client_id = c.id and a.status in ('draft', 'scheduled') and a.publish_at > now()
        ) x)
    ) as row
    from public.clients c
    where c.delete_after is null and c.stage::text not in ('churned', 'Churned')
  ) s
$$;

revoke execute on function private.content_keep_version() from public, anon, authenticated;
revoke execute on function public.save_content_upgrade_settings(uuid, jsonb), public.save_content_snippet(jsonb),
  public.delete_content_snippet(uuid), public.set_content_media_tags(uuid, text[]), public.content_media_usage(uuid),
  public.content_ai_problem(uuid), public.content_overview(date) from public, anon;
grant execute on function public.save_content_upgrade_settings(uuid, jsonb), public.save_content_snippet(jsonb),
  public.delete_content_snippet(uuid), public.set_content_media_tags(uuid, text[]), public.content_media_usage(uuid),
  public.content_ai_problem(uuid), public.content_overview(date) to authenticated, service_role;
revoke execute on function public.zernio_store_post_metrics(jsonb), public.content_store_best_times(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.zernio_store_post_metrics(jsonb), public.content_store_best_times(uuid, jsonb) to service_role;
