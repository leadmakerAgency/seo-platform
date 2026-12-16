-- 0113 · Keyword placement: what queues work, team actions, the job and the screens' reads
-- (docs/plans/keyword-placement/00-plan.md; tables in 0112).

-- ---------------------------------------------------------------------------
-- What queues work
-- ---------------------------------------------------------------------------

create or replace function private.queue_keyword_rematch(p_client_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.site_scan_settings (client_id, rematch_at)
  select c.id, now() from public.clients c where c.id = p_client_id
  on conflict (client_id) do update set rematch_at = now()
$$;

create or replace function private.keywords_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.queue_keyword_rematch(new.client_id);
    return null;
  end if;
  if new.phrase is distinct from old.phrase or new.tracked is distinct from old.tracked
     or (new.archived_at is null) is distinct from (old.archived_at is null) then
    perform private.queue_keyword_rematch(new.client_id);
  end if;
  -- A replacement takes over the page of the keyword it replaces.
  if new.replaced_by is not null and old.replaced_by is null
     and num_nonnulls(new.target_page_id, new.target_article_id, new.target_url) = 1 then
    update public.keywords k
      set target_page_id = new.target_page_id, target_article_id = new.target_article_id,
          target_url = new.target_url, target_url_key = new.target_url_key,
          target_set_by = (select auth.uid()), target_set_at = now()
      where k.id = new.replaced_by and k.client_id = new.client_id
        and num_nonnulls(k.target_page_id, k.target_article_id, k.target_url) = 0;
  end if;
  return null;
end;
$$;
create trigger keywords_placement after insert or update on public.keywords
  for each row execute function private.keywords_after_write();

-- Keywords are matched in the home location's language.
create or replace function private.rank_markets_placement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_home then return null; end if;
  if tg_op = 'UPDATE' then
    if old.is_home and new.language_code is not distinct from old.language_code then return null; end if;
  end if;
  perform private.queue_keyword_rematch(new.client_id);
  return null;
end;
$$;
create trigger rank_markets_placement after insert or update on public.rank_markets
  for each row execute function private.rank_markets_placement();

create or replace function private.content_articles_placement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.title is not distinct from old.title and new.body_html is not distinct from old.body_html
       and new.seo_title is not distinct from old.seo_title and new.meta_description is not distinct from old.meta_description
       and new.slug is not distinct from old.slug and new.status is not distinct from old.status
       and coalesce(new.wp_url, new.live_url) is not distinct from coalesce(old.wp_url, old.live_url)
       and new.sent_version is not distinct from old.sent_version then
      return null;
    end if;
  end if;
  insert into public.keyword_article_queue (article_id, client_id) values (new.id, new.client_id)
  on conflict (article_id) do update set queued_at = now();
  return null;
end;
$$;
create trigger content_articles_placement after insert or update on public.content_articles
  for each row execute function private.content_articles_placement();

-- A Connector page changed on the site: read it again (a little later, after caches clear).
create or replace function private.wp_pages_placement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.modified_at is distinct from old.modified_at or new.seo_title is distinct from old.seo_title
     or new.seo_description is distinct from old.seo_description or new.title is distinct from old.title
     or new.status is distinct from old.status or new.deleted_at is distinct from old.deleted_at then
    update public.site_pages set next_read_at = now() + interval '1 minute'
      where wp_connection_id = new.connection_id and wp_id = new.wp_id and hidden_at is null;
  end if;
  return null;
end;
$$;
create trigger wp_pages_placement after update on public.wp_pages
  for each row execute function private.wp_pages_placement();

create or replace function private.clients_website_placement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.website is distinct from old.website then
    insert into public.site_scan_settings (client_id, next_scan_at)
    values (new.id, case when new.website is not null then now() end)
    on conflict (client_id) do update
      set next_scan_at = excluded.next_scan_at, problem = null, problem_notified_at = null;
  end if;
  return null;
end;
$$;
create trigger clients_website_placement after update of website on public.clients
  for each row execute function private.clients_website_placement();

-- ---------------------------------------------------------------------------
-- Team actions (admins and managers)
-- ---------------------------------------------------------------------------

-- Sets a keyword's target page, or clears it when everything is null.
create or replace function public.set_keyword_target(
  p_keyword_id uuid, p_page_id uuid default null, p_article_id uuid default null,
  p_url text default null, p_url_key text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k record;
  v_given integer := num_nonnulls(p_page_id, p_article_id, p_url);
  v_page uuid := p_page_id;
  v_label text;
begin
  select id, client_id, phrase, archived_at into k from public.keywords where id = p_keyword_id for update;
  if not found or k.archived_at is not null then
    raise exception 'That keyword isn''t being tracked.' using errcode = 'P0001';
  end if;
  perform private.require_rankings_manager(k.client_id);
  if v_given > 1 then
    raise exception 'Pick one target page.' using errcode = 'P0001';
  end if;
  if p_url is not null then
    if p_url !~ '^https?://' or coalesce(p_url_key, '') = '' then
      raise exception 'Type a full web address.' using errcode = 'P0001';
    end if;
    -- An address the site already has is that page.
    select id into v_page from public.site_pages where client_id = k.client_id and url_key = p_url_key;
    v_label := p_url;
  end if;
  if v_page is not null then
    v_label := (select url from public.site_pages where id = v_page and client_id = k.client_id);
  elsif p_article_id is not null then
    v_label := (select coalesce(nullif(title, ''), 'Untitled') from public.content_articles where id = p_article_id and client_id = k.client_id);
  end if;
  if v_given = 1 and v_label is null then
    raise exception 'That page doesn''t belong to this client.' using errcode = 'P0001';
  end if;

  update public.keywords set
    target_page_id = v_page,
    target_article_id = p_article_id,
    target_url = case when v_page is null then p_url end,
    target_url_key = case when v_page is null and p_url is not null then p_url_key end,
    target_set_by = case when v_given = 1 then (select auth.uid()) end,
    target_set_at = case when v_given = 1 then now() end
  where id = k.id;
  insert into public.keyword_placement_events (client_id, keyword_id, page_id, kind, meta, actor_id)
  values (k.client_id, k.id, v_page, case when v_given = 1 then 'target_set' else 'target_cleared' end,
          jsonb_strip_nulls(jsonb_build_object('to', left(v_label, 300))), (select auth.uid()));
  perform private.log_rankings(k.client_id, case when v_given = 1 then 'keyword.target_set' else 'keyword.target_cleared' end,
    jsonb_strip_nulls(jsonb_build_object('phrase', k.phrase, 'to', left(v_label, 300))));
end;
$$;

create or replace function public.add_site_page(p_client_id uuid, p_url text, p_url_key text, p_path text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  if p_url !~ '^https?://' or coalesce(p_url_key, '') = '' then
    raise exception 'Type a full web address.' using errcode = 'P0001';
  end if;
  insert into public.site_pages as p (client_id, url, url_key, path, sources, priority, next_read_at)
  values (p_client_id, p_url, p_url_key, coalesce(nullif(p_path, ''), '/'), '{manual}', 10, now())
  on conflict (client_id, url_key) do update
    set hidden_at = null, gone_at = null, failures = 0, next_read_at = now(),
        sources = array(select distinct unnest(p.sources || '{manual}'::text[]))
  returning id into v_id;
  insert into public.site_scan_settings (client_id) values (p_client_id) on conflict do nothing;
  return v_id;
end;
$$;

create or replace function public.hide_site_page(p_page_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_client uuid;
begin
  select client_id into v_client from public.site_pages where id = p_page_id;
  if v_client is null then
    raise exception 'That page isn''t in the list any more.' using errcode = 'P0001';
  end if;
  perform private.require_rankings_manager(v_client);
  update public.site_pages
    set hidden_at = case when p_hidden then now() end, next_read_at = case when not p_hidden then now() end
    where id = p_page_id;
end;
$$;

create or replace function public.request_site_scan(p_client_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  if not exists (select 1 from public.clients where id = p_client_id and website is not null and delete_after is null) then
    raise exception 'Add the client''s website first (Overview, Edit details).' using errcode = 'P0001';
  end if;
  insert into public.site_scan_settings (client_id) values (p_client_id)
    on conflict (client_id) do update set enabled = true;
  select id into v_id from public.site_scan_runs where client_id = p_client_id and state in ('queued', 'reading');
  if v_id is not null then return v_id; end if;
  if exists (select 1 from public.site_scan_runs where client_id = p_client_id and trigger = 'manual' and created_at > now() - interval '1 hour') then
    raise exception 'The site was scanned less than an hour ago. Try again later.' using errcode = 'P0001';
  end if;
  insert into public.site_scan_runs (client_id, trigger, requested_by) values (p_client_id, 'manual', (select auth.uid()))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.save_site_scan_settings(p_client_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_rankings_manager(p_client_id);
  insert into public.site_scan_settings (client_id, enabled, page_limit, skip_patterns, extra_sitemaps, updated_by, next_scan_at)
  values (
    p_client_id, coalesce((p ->> 'enabled')::boolean, true), coalesce((p ->> 'page_limit')::integer, 500),
    array(select left(btrim(x), 200) from jsonb_array_elements_text(coalesce(p -> 'skip_patterns', '[]')) x where btrim(x) <> ''),
    array(select left(btrim(x), 500) from jsonb_array_elements_text(coalesce(p -> 'extra_sitemaps', '[]')) x where btrim(x) ~ '^https?://'),
    (select auth.uid()), now())
  on conflict (client_id) do update
    set enabled = excluded.enabled, page_limit = excluded.page_limit, skip_patterns = excluded.skip_patterns,
        extra_sitemaps = excluded.extra_sitemaps, updated_by = excluded.updated_by, updated_at = now(),
        -- The new rules apply at the next call of the job.
        next_scan_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- The job (service role)
-- ---------------------------------------------------------------------------

-- Takes one client with something to read. The hold ends 3 minutes after its last sign of life.
create or replace function public.site_scan_claim(p_client_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s record;
  r public.site_scan_runs%rowtype;
  v_lock uuid := gen_random_uuid();
begin
  insert into public.site_scan_settings (client_id, next_scan_at)
  select c.id, now() from public.clients c
  where c.website is not null and c.delete_after is null and c.stage in ('onboarding', 'active')
  on conflict (client_id) do update set next_scan_at = now() where site_scan_settings.next_scan_at is null;

  select x.*, c.website into s
  from public.site_scan_settings x join public.clients c on c.id = x.client_id
  where x.enabled and c.website is not null and c.delete_after is null and c.stage in ('onboarding', 'active')
    and (p_client_id is null or x.client_id = p_client_id)
    and (x.locked_at is null or x.locked_at < now() - interval '3 minutes')
    and (x.next_scan_at <= now()
      or exists (select 1 from public.site_scan_runs o where o.client_id = x.client_id and o.state in ('queued', 'reading'))
      or exists (select 1 from public.site_pages p where p.client_id = x.client_id and p.next_read_at <= now() and p.hidden_at is null))
  order by exists (select 1 from public.site_scan_runs o where o.client_id = x.client_id and o.state in ('queued', 'reading') and o.trigger = 'manual') desc,
           x.next_scan_at nulls last, x.client_id
  limit 1
  for update of x skip locked;
  if not found then return null; end if;

  select * into r from public.site_scan_runs o where o.client_id = s.client_id and o.state in ('queued', 'reading');
  if r.id is null and s.next_scan_at <= now() then
    insert into public.site_scan_runs (client_id, trigger)
    values (s.client_id, case when s.last_scan_at is null then 'first' else 'weekly' end)
    returning * into r;
  end if;
  if r.id is not null then
    update public.site_scan_runs set attempts = attempts + 1 where id = r.id returning * into r;
  end if;
  update public.site_scan_settings set locked_at = now(), lock_id = v_lock where client_id = s.client_id;

  return jsonb_build_object(
    'client_id', s.client_id, 'website', s.website, 'lock', v_lock,
    'page_limit', s.page_limit, 'skip_patterns', to_jsonb(s.skip_patterns), 'extra_sitemaps', to_jsonb(s.extra_sitemaps),
    'run', case when r.id is not null then jsonb_build_object('id', r.id, 'state', r.state, 'attempts', r.attempts) end);
end;
$$;

-- The pages found: new ones are added, known ones updated, all of them due to be read.
create or replace function public.site_scan_found(p_client_id uuid, p_run_id uuid, p_pages jsonb, p_remove uuid[], p_left_out integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.site_pages where client_id = p_client_id and id = any (coalesce(p_remove, '{}'));
  delete from public.site_pages sp where sp.client_id = p_client_id and sp.gone_at < now() - interval '60 days'
    and not exists (select 1 from public.keywords k where k.target_page_id = sp.id);

  insert into public.site_pages as p (client_id, url, url_key, path, kind, sources, priority, article_id, wp_connection_id, wp_id, next_read_at)
  select p_client_id, x.url, x.url_key, coalesce(x.path, '/'), coalesce(x.kind, 'other'), coalesce(x.sources, '{}'),
         coalesce(x.priority, 100), x.article_id, x.wp_connection_id, x.wp_id, now()
  from jsonb_to_recordset(p_pages) as x(url text, url_key text, path text, kind text, sources text[], priority integer, article_id uuid, wp_connection_id uuid, wp_id bigint)
  on conflict (client_id, url_key) do update
    set url = excluded.url, path = excluded.path, kind = excluded.kind, priority = excluded.priority,
        sources = case when 'manual' = any (p.sources) then array(select distinct unnest(excluded.sources || '{manual}'::text[])) else excluded.sources end,
        article_id = coalesce(excluded.article_id, p.article_id),
        wp_connection_id = coalesce(excluded.wp_connection_id, p.wp_connection_id), wp_id = coalesce(excluded.wp_id, p.wp_id);
  get diagnostics n = row_count;

  -- Everything is read again, also pages no longer listed anywhere (that is how "gone" is noticed)
  -- and pages that had gone but are listed again.
  update public.site_pages p set next_read_at = now()
    where p.client_id = p_client_id and p.hidden_at is null
      and (p.gone_at is null or p.url_key in (select x ->> 'url_key' from jsonb_array_elements(p_pages) x));
  -- A planned address that exists now becomes the keyword's page.
  update public.keywords k
    set target_page_id = p.id, target_url = null, target_url_key = null
    from public.site_pages p
    where k.client_id = p_client_id and p.client_id = p_client_id and k.target_url_key = p.url_key;
  update public.site_scan_settings set left_out = greatest(0, p_left_out), locked_at = now() where client_id = p_client_id;
  update public.site_scan_runs set state = 'reading', found = n where id = p_run_id and client_id = p_client_id;
  return n;
end;
$$;

-- The client's owner and the managers; admins when there are neither.
create or replace function private.placement_recipients(p_client_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  with main as (
    select m.id from public.team_members m
    where m.status = 'active' and (m.role = 'manager' or m.id = (select owner_id from public.clients where id = p_client_id)))
  select id from main
  union
  select m.id from public.team_members m where m.status = 'active' and m.role = 'admin' and not exists (select 1 from main)
$$;

-- Replaces one page's matches. With p_log, keywords that came or went are written down, and a
-- keyword that left its own target page is reported (at most one notification a day per client).
create or replace function private.store_page_hits(p_page_id uuid, p_client_id uuid, p_hits jsonb, p_log boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_hits jsonb := coalesce(p_hits, '[]');
  v_article uuid := (select article_id from public.site_pages where id = p_page_id);
  v_old uuid[] := array(
    select h.keyword_id from public.keyword_page_hits h join public.keywords k on k.id = h.keyword_id
    where h.page_id = p_page_id and k.archived_at is null);
  v_new uuid[] := array(
    select k.id from jsonb_array_elements(v_hits) x join public.keywords k on k.id = (x ->> 'keyword_id')::uuid
    where k.client_id = p_client_id and k.archived_at is null);
  v_lost integer;
begin
  if p_log then
    insert into public.keyword_placement_events (client_id, keyword_id, page_id, kind)
    select p_client_id, i, p_page_id, 'appeared' from unnest(v_new) i where i <> all (v_old)
    union all
    select p_client_id, i, p_page_id, 'disappeared' from unnest(v_old) i where i <> all (v_new);

    insert into public.keyword_placement_events (client_id, keyword_id, page_id, kind)
    select p_client_id, k.id, p_page_id, 'target_lost' from public.keywords k
    where k.id = any (v_old) and k.id <> all (v_new)
      and (k.target_page_id = p_page_id or k.target_article_id = v_article);
    get diagnostics v_lost = row_count;
    if v_lost > 0 and not exists (
      select 1 from public.notifications where client_id = p_client_id and kind = 'keyword_dropped' and created_at > now() - interval '20 hours') then
      insert into public.notifications (recipient_id, kind, client_id)
      select m, 'keyword_dropped', p_client_id from private.placement_recipients(p_client_id) m;
    end if;
  end if;

  delete from public.keyword_page_hits where page_id = p_page_id and keyword_id <> all (v_new);
  insert into public.keyword_page_hits (keyword_id, page_id, client_id, level, exact, close, zones, early, quotes)
  select x.keyword_id, p_page_id, p_client_id, x.level, x.exact, x.close, coalesce(x.zones, '{}'), coalesce(x.early, false), coalesce(x.quotes, '[]')
  from jsonb_to_recordset(v_hits) as x(keyword_id uuid, level text, exact integer, close integer, zones jsonb, early boolean, quotes jsonb)
  where x.keyword_id = any (v_new)
  on conflict (keyword_id, page_id) do update
    set level = excluded.level, exact = excluded.exact, close = excluded.close, zones = excluded.zones,
        early = excluded.early, quotes = excluded.quotes, matched_at = now();
end;
$$;

-- One page read: its facts, and its text and matches when p_zones is given.
create or replace function public.site_page_store(p_page_id uuid, p jsonb, p_zones jsonb default null, p_links jsonb default null, p_hits jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.site_pages%rowtype;
  v_state text := p ->> 'state';
  v_gone boolean;
begin
  select * into o from public.site_pages where id = p_page_id for update;
  if not found then return; end if;
  v_gone := v_state in ('gone', 'moved') and o.gone_at is null;

  update public.site_pages set
    state = v_state,
    http_status = (p ->> 'http_status')::integer,
    via = coalesce(p ->> 'via', via),
    failures = coalesce((p ->> 'failures')::integer, 0),
    next_read_at = (p ->> 'next_read_at')::timestamptz,
    last_read_at = case when v_state = 'ok' then now() else last_read_at end,
    gone_at = case when v_gone then now() when v_state = 'ok' then null else gone_at end,
    etag = case when p ? 'etag' then left(p ->> 'etag', 300) else etag end,
    last_modified = case when p ? 'last_modified' then left(p ->> 'last_modified', 100) else last_modified end
  where id = p_page_id;

  if p_zones is not null then
    update public.site_pages set
      seo_title = left(p ->> 'seo_title', 500), meta_description = left(p ->> 'meta_description', 1000), h1 = left(p ->> 'h1', 500),
      words = (p ->> 'words')::integer, lang = left(p ->> 'lang', 20), canonical_url = left(p ->> 'canonical_url', 2000),
      noindex = coalesce((p ->> 'noindex')::boolean, false), cut = coalesce((p ->> 'cut')::boolean, false),
      last_changed_at = case when fingerprint is distinct from p ->> 'fingerprint' then now() else last_changed_at end,
      fingerprint = p ->> 'fingerprint'
    where id = p_page_id;
    insert into public.site_page_texts (page_id, client_id, zones, links) values (p_page_id, o.client_id, p_zones, coalesce(p_links, '[]'))
    on conflict (page_id) do update set zones = excluded.zones, links = excluded.links, updated_at = now();
    -- The first read of a page isn't a change; later ones are.
    perform private.store_page_hits(p_page_id, o.client_id, p_hits, o.fingerprint is not null);
  elsif v_gone then
    perform private.store_page_hits(p_page_id, o.client_id, '[]', true);
    delete from public.site_page_texts where page_id = p_page_id;
    update public.site_pages set fingerprint = null, etag = null, last_modified = null where id = p_page_id;
  end if;
  update public.site_scan_settings set locked_at = now() where client_id = o.client_id and locked_at is not null;
end;
$$;

-- Lets the client go. With p_done the run ends and the next one is planned.
create or replace function public.site_scan_release(p_client_id uuid, p_lock uuid, p_run_id uuid, p_done boolean, p jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_weekday smallint := (select check_weekday from public.rank_settings where client_id = p_client_id);
  v_problem text := p ->> 'problem';
  s public.site_scan_settings%rowtype;
begin
  if p_run_id is not null then
    update public.site_scan_runs set
      read = read + coalesce((p ->> 'read')::integer, 0), changed = changed + coalesce((p ->> 'changed')::integer, 0),
      failed = failed + coalesce((p ->> 'failed')::integer, 0),
      state = case when not p_done then state when p ->> 'error' is null then 'done' else 'failed' end,
      error = left(p ->> 'error', 500), finished_at = case when p_done then now() end
    where id = p_run_id and client_id = p_client_id and state in ('queued', 'reading');
  end if;
  if p_done and p_run_id is not null then
    select * into s from public.site_scan_settings where client_id = p_client_id;
    update public.site_scan_settings set
      last_scan_at = now(), problem = v_problem,
      -- At least 3 days apart, then on the client's ranking-check day.
      next_scan_at = private.next_rank_run_at(coalesce(v_weekday, (abs(hashtext(p_client_id::text)) % 7)::smallint), now() + interval '3 days'),
      -- Links between pages are only complete now, so every page is matched once more.
      rematch_at = coalesce(rematch_at, now())
    where client_id = p_client_id;
    if v_problem in ('blocked', 'js_only') and v_problem is distinct from s.problem
       and (s.problem_notified_at is null or s.problem_notified_at < now() - interval '30 days') then
      insert into public.notifications (recipient_id, kind, client_id)
      select m, 'site_unreadable', p_client_id from private.placement_recipients(p_client_id) m;
      update public.site_scan_settings set problem_notified_at = now() where client_id = p_client_id;
    end if;
    delete from public.keyword_placement_events where client_id = p_client_id and created_at < now() - interval '13 months';
    delete from public.site_scan_runs where client_id = p_client_id and created_at < now() - interval '13 months';
  end if;
  update public.site_scan_settings set locked_at = null, lock_id = null where client_id = p_client_id and lock_id = p_lock;
end;
$$;

-- Matching stored text again: one client at a time, no web requests.
create or replace function public.site_rematch_claim(p_client_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  select client_id, rematch_at into s from public.site_scan_settings
  where rematch_at is not null and (rematch_lock_at is null or rematch_lock_at < now() - interval '3 minutes')
    and (p_client_id is null or client_id = p_client_id)
  order by rematch_at limit 1 for update skip locked;
  if not found then return null; end if;
  update public.site_scan_settings set rematch_lock_at = now() where client_id = s.client_id;
  return jsonb_build_object('client_id', s.client_id, 'rematch_at', s.rematch_at);
end;
$$;

-- Matches of several pages at once (nothing on the site changed, so nothing is logged).
create or replace function public.site_rematch_store(p_client_id uuid, p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in
    select p.id, i.hits from jsonb_to_recordset(p_items) as i(page_id uuid, hits jsonb)
    join public.site_pages p on p.id = i.page_id and p.client_id = p_client_id
  loop
    perform private.store_page_hits(x.id, p_client_id, x.hits, false);
  end loop;
  update public.site_scan_settings set rematch_lock_at = now() where client_id = p_client_id and rematch_lock_at is not null;
end;
$$;

-- Done, unless something changed while it ran (then it stays queued).
create or replace function public.site_rematch_done(p_client_id uuid, p_rematch_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  update public.site_scan_settings
    set rematch_lock_at = null, rematch_at = case when rematch_at > p_rematch_at then rematch_at end
    where client_id = p_client_id
$$;

create or replace function public.keyword_article_store(p_article_id uuid, p_hits jsonb, p_queued_at timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid := (select client_id from public.content_articles where id = p_article_id);
  v_hits jsonb := coalesce(p_hits, '[]');
  v_new uuid[];
begin
  if v_client is null then return; end if;
  v_new := array(
    select k.id from jsonb_array_elements(v_hits) x join public.keywords k on k.id = (x ->> 'keyword_id')::uuid
    where k.client_id = v_client and k.archived_at is null);
  delete from public.keyword_article_hits where article_id = p_article_id and keyword_id <> all (v_new);
  insert into public.keyword_article_hits (keyword_id, article_id, client_id, level, exact, close, zones, early, quotes)
  select x.keyword_id, p_article_id, v_client, x.level, x.exact, x.close, coalesce(x.zones, '{}'), coalesce(x.early, false), coalesce(x.quotes, '[]')
  from jsonb_to_recordset(v_hits) as x(keyword_id uuid, level text, exact integer, close integer, zones jsonb, early boolean, quotes jsonb)
  where x.keyword_id = any (v_new)
  on conflict (keyword_id, article_id) do update
    set level = excluded.level, exact = excluded.exact, close = excluded.close, zones = excluded.zones,
        early = excluded.early, quotes = excluded.quotes, matched_at = now();
  if p_queued_at is not null then
    delete from public.keyword_article_queue where article_id = p_article_id and queued_at <= p_queued_at;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- What the screens read
-- ---------------------------------------------------------------------------

create or replace function private.page_is_live(p public.site_pages)
returns boolean language sql immutable set search_path = '' as $$
  select p.gone_at is null and p.hidden_at is null and p.state <> 'moved'
$$;

/* Exact matches in the two places that say what a page is about. */
create or replace function private.strong_hits(p_zones jsonb)
returns integer language sql immutable set search_path = '' as $$
  select coalesce((p_zones #>> '{seo_title,exact}')::integer, 0) + coalesce((p_zones #>> '{h1,exact}')::integer, 0)
$$;

-- Every tracked keyword of a client: where it is, its target page, and what needs attention.
create or replace function public.keyword_placement(p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_read integer;
  v_pages integer;
  r jsonb;
begin
  if not private.can_see_client(p_client_id) then
    raise exception 'You can''t see this client.' using errcode = '42501';
  end if;
  select count(*) filter (where p.last_read_at is not null), count(*) into v_read, v_pages
  from public.site_pages p where p.client_id = p_client_id and private.page_is_live(p);

  with live as materialized (
    select h.keyword_id, h.page_id, h.level, p.url, p.path, p.seo_title,
           not p.noindex and private.strong_hits(h.zones) > 0 as strong
    from public.keyword_page_hits h join public.site_pages p on p.id = h.page_id
    where h.client_id = p_client_id and private.page_is_live(p)
  ), art as materialized (
    select h.keyword_id, a.status::text as status,
      a.status = 'published' and not exists (
        select 1 from public.site_pages p where p.article_id = a.id and p.last_read_at is not null and private.page_is_live(p)) as live_unread
    from public.keyword_article_hits h join public.content_articles a on a.id = h.article_id
    where h.client_id = p_client_id
  ), per as (
    select k.id, k.target_url, k.target_article_id,
      coalesce(k.target_page_id, (select p.id from public.site_pages p where p.article_id = k.target_article_id and p.gone_at is null limit 1)) as page_id,
      (select count(*) from live l where l.keyword_id = k.id) as pages,
      (select count(*) from live l where l.keyword_id = k.id and l.level = 'exact') as exact_pages,
      (select count(*) from art a where a.keyword_id = k.id and a.live_unread) as live_articles,
      (select count(*) from art a where a.keyword_id = k.id and a.status <> 'published') as drafts
    from public.keywords k where k.client_id = p_client_id and k.archived_at is null and k.tracked
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', per.id, 'pages', per.pages + per.live_articles, 'exact_pages', per.exact_pages, 'drafts', per.drafts,
    'everywhere', v_read >= 5 and per.pages > 0.8 * v_read,
    'target', case
      when per.page_id is not null then (
        select jsonb_build_object('kind', 'page', 'page_id', p.id, 'article_id', p.article_id, 'url', p.url, 'title', coalesce(p.seo_title, p.h1, p.path),
          'state', case when p.gone_at is not null then 'gone' when p.last_read_at is null then 'unread' else p.state end,
          'hit', (select jsonb_build_object('level', h.level, 'zones', h.zones, 'early', h.early, 'exact', h.exact, 'close', h.close)
                  from public.keyword_page_hits h where h.page_id = p.id and h.keyword_id = per.id))
        from public.site_pages p where p.id = per.page_id)
      when per.target_article_id is not null then (
        select jsonb_build_object('kind', 'article', 'page_id', null, 'article_id', a.id, 'title', coalesce(nullif(a.title, ''), 'Untitled'),
          'url', coalesce(a.wp_url, a.live_url), 'state', a.status,
          'hit', (select jsonb_build_object('level', h.level, 'zones', h.zones, 'early', h.early, 'exact', h.exact, 'close', h.close)
                  from public.keyword_article_hits h where h.article_id = a.id and h.keyword_id = per.id))
        from public.content_articles a where a.id = per.target_article_id)
      when per.target_url is not null then
        jsonb_build_object('kind', 'planned', 'page_id', null, 'article_id', null, 'url', per.target_url, 'title', per.target_url, 'state', 'planned', 'hit', null)
    end,
    'competing', coalesce((
      select jsonb_agg(jsonb_build_object('page_id', c.page_id, 'url', c.url, 'title', coalesce(c.seo_title, c.path)))
      from (select l.page_id, l.url, l.seo_title, l.path from live l where l.keyword_id = per.id and l.strong
            order by (l.page_id = per.page_id) desc nulls last, l.path limit 20) c), '[]'),
    'dropped_at', (select max(e.created_at) from public.keyword_placement_events e
      where e.keyword_id = per.id and e.kind = 'target_lost' and e.page_id = per.page_id and e.created_at > now() - interval '60 days'
        and not exists (select 1 from live l where l.keyword_id = per.id and l.page_id = per.page_id))
  )), '[]') into r from per;

  return jsonb_build_object('pages', v_pages, 'read', v_read, 'keywords', r);
end;
$$;

-- One keyword: every page and article that has it, strongest first.
create or replace function public.keyword_places(p_keyword_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_client uuid := (select client_id from public.keywords where id = p_keyword_id);
begin
  if v_client is null or not private.can_see_client(v_client) then
    raise exception 'You can''t see this keyword.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pages', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select p.id, p.url, p.path, p.kind, p.seo_title as title, p.state, p.noindex, p.article_id, p.last_read_at,
        h.level, h.exact, h.close, h.zones, h.early, h.quotes
      from public.keyword_page_hits h join public.site_pages p on p.id = h.page_id
      where h.keyword_id = p_keyword_id and private.page_is_live(p)
      order by private.strong_hits(h.zones) desc, (h.level = 'exact') desc, h.exact desc, h.close desc, p.priority, p.path limit 100) x), '[]'),
    'articles', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select a.id, coalesce(nullif(a.title, ''), 'Untitled') as title, a.status::text as status, coalesce(a.wp_url, a.live_url) as url,
        h.level, h.exact, h.close, h.zones, h.early, h.quotes
      from public.keyword_article_hits h join public.content_articles a on a.id = h.article_id
      where h.keyword_id = p_keyword_id
      order by (h.level = 'exact') desc, h.exact desc, a.updated_at desc limit 50) x), '[]'));
end;
$$;

-- The "On the site" tab: the scan's state and one row per page.
create or replace function public.site_pages_list(p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_client(p_client_id) then
    raise exception 'You can''t see this client.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'settings', (select jsonb_build_object('enabled', s.enabled, 'page_limit', s.page_limit, 'skip_patterns', s.skip_patterns,
        'extra_sitemaps', s.extra_sitemaps, 'next_scan_at', s.next_scan_at, 'last_scan_at', s.last_scan_at, 'left_out', s.left_out,
        'problem', s.problem, 'rematching', s.rematch_at is not null)
      from public.site_scan_settings s where s.client_id = p_client_id),
    'run', (select to_jsonb(r) from public.site_scan_runs r where r.client_id = p_client_id order by r.created_at desc limit 1),
    'pages', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select p.id, p.url, p.path, p.kind, p.seo_title as title, p.h1, p.words, p.state, p.http_status, p.noindex, p.cut, p.via, p.sources,
        p.last_read_at, p.last_changed_at, p.article_id, p.wp_id, p.hidden_at is not null as hidden, p.gone_at is not null as gone,
        coalesce((select jsonb_agg(jsonb_build_object('id', h.keyword_id, 'level', h.level, 'exact', h.exact, 'close', h.close,
            'strong', private.strong_hits(h.zones) > 0)
            order by private.strong_hits(h.zones) desc, (h.level = 'exact') desc, h.exact desc, h.close desc)
          from public.keyword_page_hits h join public.keywords k on k.id = h.keyword_id and k.archived_at is null and k.tracked
          where h.page_id = p.id), '[]') as keywords,
        coalesce((select jsonb_agg(k.id) from public.keywords k where k.client_id = p_client_id and k.archived_at is null and k.tracked
          and (k.target_page_id = p.id or k.target_article_id = p.article_id)), '[]') as target_of
      from public.site_pages p where p.client_id = p_client_id
      order by p.priority, p.path limit 2500) x), '[]'));
end;
$$;

create or replace function public.site_page_detail(p_page_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_client uuid := (select client_id from public.site_pages where id = p_page_id);
begin
  if v_client is null or not private.can_see_client(v_client) then
    raise exception 'You can''t see this page.' using errcode = '42501';
  end if;
  return (select jsonb_build_object('id', p.id, 'meta', p.meta_description, 'canonical', p.canonical_url, 'zones', t.zones,
    'hits', coalesce((select jsonb_agg(jsonb_build_object('keyword_id', h.keyword_id, 'phrase', k.phrase, 'level', h.level,
        'exact', h.exact, 'close', h.close, 'zones', h.zones, 'early', h.early, 'quotes', h.quotes)
        order by private.strong_hits(h.zones) desc, (h.level = 'exact') desc, h.exact desc, h.close desc)
      from public.keyword_page_hits h join public.keywords k on k.id = h.keyword_id and k.archived_at is null and k.tracked
      where h.page_id = p.id), '[]'))
    from public.site_pages p left join public.site_page_texts t on t.page_id = p.id where p.id = p_page_id);
end;
$$;

-- The Overview line: "14 of 20 keywords are on the site · 3 have no target page".
create or replace function public.keyword_placement_summary(p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_client(p_client_id) then
    raise exception 'You can''t see this client.' using errcode = '42501';
  end if;
  return (select jsonb_build_object(
    'keywords', count(*),
    'on_site', count(*) filter (where exists (
        select 1 from public.keyword_page_hits h join public.site_pages p on p.id = h.page_id where h.keyword_id = k.id and private.page_is_live(p))
      or exists (
        select 1 from public.keyword_article_hits h join public.content_articles a on a.id = h.article_id where h.keyword_id = k.id and a.status = 'published')),
    'no_target', count(*) filter (where num_nonnulls(k.target_page_id, k.target_article_id, k.target_url) = 0),
    'read', (select count(*) from public.site_pages p where p.client_id = p_client_id and p.last_read_at is not null and private.page_is_live(p)))
  from public.keywords k where k.client_id = p_client_id and k.archived_at is null and k.tracked);
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

do $$
declare fn text;
begin
  foreach fn in array array[
    'public.set_keyword_target(uuid, uuid, uuid, text, text)', 'public.add_site_page(uuid, text, text, text)',
    'public.hide_site_page(uuid, boolean)', 'public.request_site_scan(uuid)', 'public.save_site_scan_settings(uuid, jsonb)',
    'public.keyword_placement(uuid)', 'public.keyword_places(uuid)', 'public.site_pages_list(uuid)',
    'public.site_page_detail(uuid)', 'public.keyword_placement_summary(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
  foreach fn in array array[
    'public.site_scan_claim(uuid)', 'public.site_scan_found(uuid, uuid, jsonb, uuid[], integer)',
    'public.site_page_store(uuid, jsonb, jsonb, jsonb, jsonb)', 'public.site_scan_release(uuid, uuid, uuid, boolean, jsonb)',
    'public.site_rematch_claim(uuid)', 'public.site_rematch_store(uuid, jsonb)', 'public.site_rematch_done(uuid, timestamptz)',
    'public.keyword_article_store(uuid, jsonb, timestamptz)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
  foreach fn in array array[
    'private.queue_keyword_rematch(uuid)', 'private.keywords_after_write()', 'private.rank_markets_placement()',
    'private.content_articles_placement()', 'private.wp_pages_placement()', 'private.clients_website_placement()',
    'private.store_page_hits(uuid, uuid, jsonb, boolean)', 'private.page_is_live(public.site_pages)', 'private.strong_hits(jsonb)',
    'private.placement_recipients(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- The job's token (0114 schedules the job, applied with the deploy that ships the route)
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'site_scan_cron_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'site_scan_cron_token',
      'Bearer token the keyword placement job sends to the app');
  end if;
end $$;

create or replace function public.verify_site_scan_cron_token(p_token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select extensions.digest(s.decrypted_secret, 'sha256') = extensions.digest(coalesce(p_token, ''), 'sha256')
    from vault.decrypted_secrets s where s.name = 'site_scan_cron_token'
  ), false)
$$;
revoke execute on function public.verify_site_scan_cron_token(text) from public, anon, authenticated;
grant execute on function public.verify_site_scan_cron_token(text) to service_role;

-- What exists today is matched at the job's first calls.
insert into public.keyword_article_queue (article_id, client_id)
select id, client_id from public.content_articles on conflict do nothing;
insert into public.site_scan_settings (client_id, rematch_at)
select distinct client_id, now() from public.keywords where archived_at is null
on conflict (client_id) do update set rematch_at = now();
