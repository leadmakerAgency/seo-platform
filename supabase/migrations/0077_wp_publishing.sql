-- 0077 · WordPress Connector: publishing Content articles through the plugin
-- (docs/plans/wp-connector/07-publishing.md)
-- An article can go to a site connected with the LeadMaker Connector (site_kind wp_connector):
-- Shockwave sends it with post.publish and stores the post's ID, address and last-modified time
-- here. Scheduled articles are sent by the content-publish cron when they're due (WordPress never
-- holds them), the same as Git sites.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table public.content_articles
  add column wp_connection_id uuid references public.wp_connections (id) on delete set null,
  add column wp_post_id bigint check (wp_post_id is null or wp_post_id > 0),
  add column wp_categories bigint[] not null default '{}' check (cardinality(wp_categories) <= 20),
  add column wp_modified_gmt timestamptz;
create index content_articles_wp_connection_idx on public.content_articles (wp_connection_id) where wp_connection_id is not null;
-- The content-publish cron: due scheduled connector articles.
create index content_articles_wpc_due_idx on public.content_articles (status, publish_at)
  where site_kind = 'wp_connector' and status = 'scheduled';

alter table public.content_settings
  add column wp_connector_connection_id uuid references public.wp_connections (id) on delete set null,
  add column wp_default_categories bigint[] not null default '{}' check (cardinality(wp_default_categories) <= 20);
create index content_settings_wp_connector_idx on public.content_settings (wp_connector_connection_id)
  where wp_connector_connection_id is not null;

-- ---------------------------------------------------------------------------
-- Saving (from 0066) + the connector destination and categories
-- ---------------------------------------------------------------------------
create or replace function public.save_content_article(p_client_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  old public.content_articles;
  v_title text := btrim(coalesce(p->>'title', ''));
  v_slug text := nullif(lower(btrim(coalesce(p->>'slug', ''))), '');
  v_body text := coalesce(p->>'body_html', '');
  v_excerpt text := nullif(btrim(coalesce(p->>'excerpt', '')), '');
  v_featured uuid;
  v_keyword uuid;
  v_status public.content_status := 'draft';
  v_version integer;
  v_seo_title text := nullif(btrim(coalesce(p->>'seo_title', '')), '');
  v_meta text := nullif(btrim(coalesce(p->>'meta_description', '')), '');
  v_focus text := nullif(btrim(coalesce(p->>'focus_keyword', '')), '');
  v_topic text := nullif(btrim(coalesce(p->>'topic', '')), '');
  v_author text := nullif(btrim(coalesce(p->>'author', '')), '');
  v_author_name text := nullif(btrim(coalesce(p->>'author_name', '')), '');
  v_site public.content_site_kind;
  v_git uuid;
  v_wpc uuid;
  v_cats bigint[];
  st public.content_settings;
begin
  perform private.require_content_writer(p_client_id);
  begin
    v_id := nullif(p->>'id', '')::uuid;
    v_featured := nullif(p->>'featured_media_id', '')::uuid;
    v_keyword := nullif(p->>'keyword_id', '')::uuid;
    v_git := nullif(p->>'git_connection_id', '')::uuid;
    v_wpc := nullif(p->>'wp_connection_id', '')::uuid;
    v_site := nullif(p->>'site_kind', '')::public.content_site_kind;
  exception when invalid_text_representation then
    raise exception 'Unknown article, image, keyword or site.' using errcode = '22023';
  end;
  select * into st from public.content_settings where client_id = p_client_id;
  if v_site is null then v_site := coalesce(st.site_kind, 'wordpress'); end if;
  if v_site = 'git' then
    v_git := coalesce(v_git, st.git_connection_id);
    if v_git is null or not exists (
      select 1 from public.git_connections where id = v_git and client_id = p_client_id and status <> 'removed'
    ) then
      raise exception 'Connect the client''s Git site first (Connections → Website).' using errcode = '22023';
    end if;
  else
    v_git := null;
  end if;
  if v_site = 'wp_connector' then
    v_wpc := coalesce(v_wpc, st.wp_connector_connection_id);
    if v_wpc is null or not exists (
      select 1 from public.wp_connections where id = v_wpc and client_id = p_client_id and status <> 'removed'
    ) then
      raise exception 'Connect the client''s WordPress with the LeadMaker Connector first (Connections → Website).' using errcode = '22023';
    end if;
  else
    v_wpc := null;
  end if;
  -- WordPress category IDs (from terms.list): at most 20 positive numbers.
  select coalesce(array_agg(distinct x::bigint), '{}') into v_cats
  from jsonb_array_elements_text(case when jsonb_typeof(p->'wp_categories') = 'array' then p->'wp_categories' else '[]' end) x
  where x ~ '^[1-9][0-9]{0,17}$';
  if cardinality(v_cats) > 20 then raise exception 'Pick at most 20 categories.' using errcode = '22023'; end if;

  if char_length(v_title) > 300 then raise exception 'Keep the title under 300 characters.' using errcode = '22023'; end if;
  if v_slug is not null and (v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) > 200) then
    raise exception 'The web address can use a–z, 0–9 and single dashes (200 characters at most).' using errcode = '22023';
  end if;
  if octet_length(v_body) > 400000 then raise exception 'The article is too long (400 KB at most).' using errcode = '22023'; end if;
  if char_length(coalesce(v_excerpt, '')) > 600 then raise exception 'Keep the excerpt under 600 characters.' using errcode = '22023'; end if;
  if char_length(coalesce(v_seo_title, '')) > 70 then raise exception 'Keep the SEO title under 70 characters.' using errcode = '22023'; end if;
  if char_length(coalesce(v_meta, '')) > 170 then raise exception 'Keep the meta description under 170 characters.' using errcode = '22023'; end if;
  if char_length(coalesce(v_focus, '')) > 120 or char_length(coalesce(v_topic, '')) > 120 then
    raise exception 'Keep the keyword and topic under 120 characters.' using errcode = '22023';
  end if;
  if v_author is not null and v_author !~ '^[0-9]{1,12}$' then
    raise exception 'The author is the WordPress user number (for example 1).' using errcode = '22023';
  end if;
  if char_length(coalesce(v_author_name, '')) > 100 then raise exception 'Keep the author under 100 characters.' using errcode = '22023'; end if;
  if v_featured is not null and not exists (
    select 1 from public.content_media where id = v_featured and client_id = p_client_id and kind = 'image'
  ) then
    raise exception 'The featured image must be an image in this client''s media library.' using errcode = '22023';
  end if;
  if v_keyword is not null and not exists (select 1 from public.keywords where id = v_keyword and client_id = p_client_id) then
    raise exception 'That keyword isn''t tracked for this client.' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.content_articles (client_id, title, slug, body_html, excerpt, tags, featured_media_id, seo_title,
      meta_description, focus_keyword, keyword_id, topic, author, author_name, site_kind, git_connection_id, wp_connection_id,
      wp_categories, word_count, publish_at, created_by, updated_by)
    values (p_client_id, v_title, v_slug, v_body, v_excerpt, private.aiv_text_list(p->'tags', 20, 50), v_featured, v_seo_title,
      v_meta, v_focus, v_keyword, v_topic, v_author, v_author_name, v_site, v_git, v_wpc, v_cats, private.content_word_count(v_body),
      private.content_ts(p->>'publish_at'), private.current_member_or_null(), private.current_member_or_null())
    returning id, version into v_id, v_version;
  else
    select * into old from public.content_articles where id = v_id for update;
    if not found or old.client_id <> p_client_id then raise exception 'Unknown article.' using errcode = 'P0001'; end if;
    if old.status = 'publishing' or (old.sending_at is not null and old.sending_at > now() - interval '3 minutes') then
      raise exception 'This article is being sent to the site right now. Try again in a moment.' using errcode = 'P0001';
    end if;
    -- The destination is fixed once the article has been sent anywhere.
    if (old.sent_version is not null or old.wp_article_id is not null or old.git_path is not null or old.wp_post_id is not null)
       and (v_site is distinct from old.site_kind or v_git is distinct from old.git_connection_id
            or v_wpc is distinct from old.wp_connection_id) then
      v_site := old.site_kind;
      v_git := old.git_connection_id;
      v_wpc := old.wp_connection_id;
    end if;
    v_status := case when old.status = 'cancelled' then 'draft'::public.content_status else old.status end;
    update public.content_articles set
      title = v_title, slug = v_slug, body_html = v_body, excerpt = v_excerpt,
      tags = private.aiv_text_list(p->'tags', 20, 50), featured_media_id = v_featured, seo_title = v_seo_title,
      meta_description = v_meta, focus_keyword = v_focus, keyword_id = v_keyword, topic = v_topic, author = v_author,
      author_name = v_author_name, site_kind = v_site, git_connection_id = v_git, wp_connection_id = v_wpc,
      wp_categories = case when p ? 'wp_categories' then v_cats else wp_categories end,
      word_count = private.content_word_count(v_body),
      publish_at = case when old.status in ('draft', 'cancelled', 'failed') then private.content_ts(p->>'publish_at') else publish_at end,
      status = v_status, version = version + 1, updated_by = private.current_member_or_null(), updated_at = now()
    where id = v_id
    returning version into v_version;
  end if;
  return jsonb_build_object('id', v_id, 'version', v_version, 'status', v_status);
end;
$$;

create or replace function public.save_content_settings(p_client_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text := nullif(p->>'timezone', '');
  v_cta text := nullif(btrim(coalesce(p->>'default_cta_url', '')), '');
  v_sig text := nullif(btrim(coalesce(p->>'signature', '')), '');
  v_wp uuid;
  v_git uuid;
  v_wpc uuid;
  v_cats bigint[];
  v_kind public.content_site_kind;
  v_author text := nullif(btrim(coalesce(p->>'wp_default_author', '')), '');
  v_git_author text := nullif(btrim(coalesce(p->>'git_default_author', '')), '');
  v_site text := nullif(btrim(coalesce(p->>'wp_site_url', '')), '');
begin
  perform private.require_content_admin(p_client_id);
  begin
    v_wp := nullif(p->>'wp_account_id', '')::uuid;
    v_git := nullif(p->>'git_connection_id', '')::uuid;
    v_wpc := nullif(p->>'wp_connector_connection_id', '')::uuid;
    v_kind := nullif(p->>'site_kind', '')::public.content_site_kind;
  exception when invalid_text_representation then
    raise exception 'Unknown site.' using errcode = '22023';
  end;
  if v_tz is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then
    raise exception 'Unknown time zone.' using errcode = '22023';
  end if;
  if v_cta is not null and (v_cta !~ '^https://' or char_length(v_cta) > 500) then
    raise exception 'The button link must start with https://.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_sig, '')) > 300 then raise exception 'Keep the signature under 300 characters.' using errcode = '22023'; end if;
  if v_author is not null and v_author !~ '^[0-9]{1,12}$' then
    raise exception 'The author is the WordPress user number (for example 1).' using errcode = '22023';
  end if;
  if char_length(coalesce(v_git_author, '')) > 100 then raise exception 'Keep the author under 100 characters.' using errcode = '22023'; end if;
  if v_site is not null and (v_site !~ '^https?://' or char_length(v_site) > 500) then v_site := null; end if;
  if v_wp is not null and not exists (
    select 1 from public.social_accounts where id = v_wp and client_id = p_client_id and platform = 'wordpress'
  ) then
    raise exception 'That WordPress site isn''t connected to this client.' using errcode = '22023';
  end if;
  if v_git is not null and not exists (
    select 1 from public.git_connections where id = v_git and client_id = p_client_id and status <> 'removed'
  ) then
    raise exception 'That Git site isn''t connected to this client.' using errcode = '22023';
  end if;
  if v_wpc is not null and not exists (
    select 1 from public.wp_connections where id = v_wpc and client_id = p_client_id and status <> 'removed'
  ) then
    raise exception 'That WordPress site isn''t connected with the LeadMaker Connector.' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x::bigint), '{}') into v_cats
  from jsonb_array_elements_text(case when jsonb_typeof(p->'wp_default_categories') = 'array' then p->'wp_default_categories' else '[]' end) x
  where x ~ '^[1-9][0-9]{0,17}$';
  if cardinality(v_cats) > 20 then raise exception 'Pick at most 20 categories.' using errcode = '22023'; end if;

  insert into public.content_settings as s (client_id, timezone, default_cta_url, signature, wp_account_id, wp_blog_id,
    wp_blog_name, wp_site_url, wp_default_author, wp_default_tags, site_kind, git_connection_id, git_default_author,
    git_default_tags, wp_connector_connection_id, wp_default_categories, updated_by)
  values (p_client_id, coalesce(v_tz, 'America/Phoenix'), v_cta, v_sig, v_wp, left(nullif(p->>'wp_blog_id', ''), 100),
    left(nullif(p->>'wp_blog_name', ''), 300), v_site, v_author, private.aiv_text_list(p->'wp_default_tags', 20, 50),
    coalesce(v_kind, 'wordpress'), v_git, v_git_author, private.aiv_text_list(p->'git_default_tags', 20, 50),
    v_wpc, v_cats, private.current_member_or_null())
  on conflict (client_id) do update set
    timezone = case when p ? 'timezone' then coalesce(v_tz, 'America/Phoenix') else s.timezone end,
    default_cta_url = case when p ? 'default_cta_url' then v_cta else s.default_cta_url end,
    signature = case when p ? 'signature' then v_sig else s.signature end,
    wp_account_id = case when p ? 'wp_account_id' then v_wp else s.wp_account_id end,
    wp_blog_id = case when p ? 'wp_blog_id' then excluded.wp_blog_id else s.wp_blog_id end,
    wp_blog_name = case when p ? 'wp_blog_name' then excluded.wp_blog_name else s.wp_blog_name end,
    wp_site_url = case when p ? 'wp_site_url' then v_site else s.wp_site_url end,
    wp_default_author = case when p ? 'wp_default_author' then v_author else s.wp_default_author end,
    wp_default_tags = case when p ? 'wp_default_tags' then excluded.wp_default_tags else s.wp_default_tags end,
    site_kind = case when p ? 'site_kind' then coalesce(v_kind, 'wordpress') else s.site_kind end,
    git_connection_id = case when p ? 'git_connection_id' then v_git else s.git_connection_id end,
    git_default_author = case when p ? 'git_default_author' then v_git_author else s.git_default_author end,
    git_default_tags = case when p ? 'git_default_tags' then excluded.git_default_tags else s.git_default_tags end,
    wp_connector_connection_id = case when p ? 'wp_connector_connection_id' then v_wpc else s.wp_connector_connection_id end,
    wp_default_categories = case when p ? 'wp_default_categories' then v_cats else s.wp_default_categories end,
    updated_by = excluded.updated_by, updated_at = now();

  if (select site_kind = 'git' and git_connection_id is null from public.content_settings where client_id = p_client_id) then
    raise exception 'Pick the Git site to publish to.' using errcode = '22023';
  end if;
  if (select site_kind = 'wp_connector' and wp_connector_connection_id is null from public.content_settings where client_id = p_client_id) then
    raise exception 'Pick the WordPress site to publish to.' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The server records what the site answered (service role), like git_store_article_result.
-- p: status, wp_post_id ('' clears), live_url, wp_modified_gmt, sent_version, publish_at,
-- error, release, actor, event ('unpublished' | 'edited'), detail.
-- ---------------------------------------------------------------------------
create or replace function public.wp_store_article_result(p_article_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.content_articles;
  v_status public.content_status := nullif(p->>'status', '')::public.content_status;
  v_url text := nullif(p->>'live_url', '');
begin
  select * into r from public.content_articles where id = p_article_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown article'); end if;
  if p->>'actor' is not null then perform set_config('app.content_actor', p->>'actor', true); end if;
  if v_url is not null and (v_url !~ '^https?://' or char_length(v_url) > 1000) then v_url := null; end if;

  update public.content_articles set
    status = coalesce(v_status, status),
    wp_post_id = case when p ? 'wp_post_id' then nullif(p->>'wp_post_id', '')::bigint else wp_post_id end,
    wp_modified_gmt = case when p ? 'wp_modified_gmt' then nullif(p->>'wp_modified_gmt', '')::timestamptz else wp_modified_gmt end,
    live_url = case when p ? 'live_url' then v_url else live_url end,
    sent_version = case when p ? 'sent_version' then nullif(p->>'sent_version', '')::integer else sent_version end,
    publish_at = case when p ? 'publish_at' then private.content_ts(p->>'publish_at') else publish_at end,
    last_error = case when p ? 'error' then left(nullif(p->>'error', ''), 1000)
                      when v_status in ('scheduled', 'published') then null else last_error end,
    published_at = case when coalesce(v_status, status) = 'published' then coalesce(published_at, now())
                        when v_status = 'draft' then null else published_at end,
    sending_at = case when coalesce((p->>'release')::boolean, false) then null else sending_at end,
    last_synced_at = now(),
    updated_at = now()
  where id = p_article_id;

  if p->>'event' in ('unpublished', 'edited') then
    insert into public.content_events (client_id, article_id, kind, actor_id, detail)
    values (r.client_id, p_article_id, p->>'event', nullif(p->>'actor', '')::uuid, coalesce(p->'detail', '{}'));
  end if;
  return jsonb_build_object('ok', true, 'status', coalesce(v_status, r.status));
end;
$$;

revoke execute on function public.wp_store_article_result(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.wp_store_article_result(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- The trigger (from 0066): activity entries name the connector site too.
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
begin
  if tg_op = 'INSERT' then
    insert into public.content_events (client_id, article_id, kind, actor_id) values (new.client_id, new.id, 'created', actor);
    return null;
  end if;

  -- Work item: one per published article.
  if new.status = 'published' then
    insert into public.work_items (client_id, kind, quantity, delivered_on, title, url, source, source_id, created_by)
    values (new.client_id, 'articles', 1, (coalesce(new.published_at, now()) at time zone 'America/Phoenix')::date,
      left('Article: ' || coalesce(nullif(btrim(new.title), ''), 'Untitled'), 200),
      case when char_length(v_url) <= 500 then v_url end, 'article', new.id, new.created_by)
    on conflict (source, source_id, client_id) where source_id is not null do update
      set url = excluded.url, title = excluded.title;
  elsif old.status = 'published' then
    delete from public.work_items where source = 'article' and source_id = new.id and client_id = new.client_id;
  end if;

  if new.status is not distinct from old.status then return null; end if;
  insert into public.content_events (client_id, article_id, kind, actor_id, detail)
  values (new.client_id, new.id, new.status::text, actor,
    jsonb_strip_nulls(jsonb_build_object('from', old.status, 'error', new.last_error, 'publish_at', new.publish_at)));

  if new.status in ('scheduled', 'published', 'failed') then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (actor, new.client_id, 'content.article_' || new.status::text,
      jsonb_strip_nulls(jsonb_build_object('article_id', new.id, 'title', coalesce(nullif(new.title, ''), 'Untitled'),
        'url', v_url, 'publish_at', new.publish_at, 'error', new.last_error,
        'site', case when new.site_kind = 'git' then private.git_label(new.git_connection_id)
                     when new.site_kind = 'wp_connector' then (select private.wp_host(w.home_url) from public.wp_connections w where w.id = new.wp_connection_id) end)));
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
