-- Keyword roles: storing Google's top 10 with each weekly result, the team's functions and the job's
-- (docs/plans/keyword-roles/00-plan.md, sections 7 and 8).

-- ---------------------------------------------------------------------------
-- The weekly check keeps the top 10 and the map pack with the rank, in the same transaction.
-- ---------------------------------------------------------------------------

create or replace function public.dfs_store_rank(p_task_id uuid, p_rank jsonb, p_cost numeric default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  t public.serp_tasks%rowtype;
  c record;
begin
  select * into t from public.serp_tasks where id = p_task_id for update;
  if not found then
    return 'unknown';
  end if;
  if t.status <> 'posted' then
    return 'duplicate';
  end if;
  insert into public.keyword_ranks (
    check_id, keyword_id, client_id, engine, position, url, rank_absolute, local_pack_position,
    serp_features, in_ai_overview, matched_domain, title, check_url, maps_rating, maps_reviews
  ) values (
    t.check_id, t.keyword_id, t.client_id, t.engine,
    nullif(p_rank->>'position', '')::smallint,
    left(p_rank->>'url', 2000),
    nullif(p_rank->>'rank_absolute', '')::smallint,
    nullif(p_rank->>'local_pack_position', '')::smallint,
    coalesce(array(select jsonb_array_elements_text(coalesce(p_rank->'serp_features', '[]'))), '{}'),
    coalesce((p_rank->>'in_ai_overview')::boolean, false),
    left(p_rank->>'matched_domain', 300),
    left(p_rank->>'title', 500),
    left(p_rank->>'check_url', 2000),
    nullif(p_rank->>'maps_rating', '')::numeric,
    nullif(p_rank->>'maps_reviews', '')::integer
  )
  on conflict (check_id, keyword_id) do update set
    position = excluded.position, url = excluded.url, rank_absolute = excluded.rank_absolute,
    local_pack_position = excluded.local_pack_position, serp_features = excluded.serp_features,
    in_ai_overview = excluded.in_ai_overview, matched_domain = excluded.matched_domain,
    title = excluded.title, check_url = excluded.check_url, maps_rating = excluded.maps_rating,
    maps_reviews = excluded.maps_reviews;

  -- Google's results page, for the keyword's role. A late result never replaces a newer one.
  if t.engine = 'google' and jsonb_typeof(p_rank->'serp') = 'object' then
    select rc.market_id, rc.started_at into c from public.rank_checks rc where rc.id = t.check_id;
    if c.market_id is not null then
      insert into public.keyword_serps as s (keyword_id, market_id, client_id, check_id, checked_at, local_pack_at,
                                             people_also_ask, featured_snippet, top)
      values (t.keyword_id, c.market_id, t.client_id, t.check_id, coalesce(c.started_at, now()),
              nullif(p_rank->'serp'->>'local_pack_at', '')::smallint,
              coalesce((p_rank->'serp'->>'people_also_ask')::boolean, false),
              coalesce((p_rank->'serp'->>'featured_snippet')::boolean, false),
              coalesce((select jsonb_agg(x) from (
                select jsonb_build_object(
                  'rank', nullif(e->>'rank', '')::smallint, 'url', left(e->>'url', 2000), 'domain', left(e->>'domain', 300),
                  'title', left(e->>'title', 300), 'breadcrumb', left(e->>'breadcrumb', 300)) x
                from jsonb_array_elements(case when jsonb_typeof(p_rank->'serp'->'top') = 'array' then p_rank->'serp'->'top' else '[]' end) e
                where coalesce(e->>'url', '') ~ '^https?://'
                limit 10) q), '[]'))
      on conflict (keyword_id, market_id) do update set
        check_id = excluded.check_id, checked_at = excluded.checked_at, local_pack_at = excluded.local_pack_at,
        people_also_ask = excluded.people_also_ask, featured_snippet = excluded.featured_snippet, top = excluded.top
      where s.checked_at <= excluded.checked_at;
      update public.keywords set role_due = true where id = t.keyword_id and not role_due;
    end if;
  end if;

  update public.serp_tasks set status = 'done', completed_at = now(), cost_usd = p_cost where id = p_task_id;
  update public.rank_checks set tasks_done = tasks_done + 1 where id = t.check_id;
  return 'stored';
end;
$$;

-- A new wording means a new role.
create or replace function private.keywords_role_due()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.phrase is distinct from old.phrase then
    new.role_due := true;
  end if;
  return new;
end;
$$;
create trigger keywords_role_due before update of phrase on public.keywords
  for each row execute function private.keywords_role_due();

create or replace function private.client_roles_due(p_client_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.keywords set role_due = true where client_id = p_client_id and archived_at is null and not role_due;
$$;

-- ---------------------------------------------------------------------------
-- The team: set or clear a keyword's role, save services and cities, change a page's type
-- ---------------------------------------------------------------------------

create or replace function public.set_keyword_role(p_keyword_id uuid, p_role public.keyword_role,
                                                   p_page text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k record;
begin
  select id, client_id, role, archived_at into k from public.keywords where id = p_keyword_id for update;
  if not found or k.archived_at is not null then
    raise exception 'That keyword isn''t being tracked.' using errcode = 'P0001';
  end if;
  perform private.require_rankings_manager(k.client_id);
  if p_role is null then
    raise exception 'Pick where this keyword belongs.' using errcode = 'P0001';
  end if;
  update public.keywords set
    role = p_role,
    role_page = nullif(left(btrim(coalesce(p_page, '')), 200), ''),
    role_source = 'manual',
    role_note = nullif(left(btrim(coalesce(p_note, '')), 500), ''),
    role_set_by = (select auth.uid()),
    role_set_at = now()
  where id = k.id;
  insert into public.keyword_role_events (client_id, keyword_id, from_role, to_role, kind, reason, actor_id)
  values (k.client_id, k.id, k.role, p_role, 'set', nullif(left(btrim(coalesce(p_note, '')), 500), ''), (select auth.uid()));
end;
$$;

create or replace function public.clear_keyword_role(p_keyword_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k record;
begin
  select id, client_id, role, role_auto, role_page_auto, role_source, archived_at into k
  from public.keywords where id = p_keyword_id for update;
  if not found or k.archived_at is not null then
    raise exception 'That keyword isn''t being tracked.' using errcode = 'P0001';
  end if;
  perform private.require_rankings_manager(k.client_id);
  if k.role_source = 'auto' then return; end if;
  update public.keywords set
    role = k.role_auto, role_page = k.role_page_auto, role_source = 'auto', role_note = null,
    role_set_by = null, role_set_at = null, role_due = true
  where id = k.id;
  insert into public.keyword_role_events (client_id, keyword_id, from_role, to_role, kind, actor_id)
  values (k.client_id, k.id, k.role, k.role_auto, 'cleared', (select auth.uid()));
end;
$$;

-- p_rows: [{kind: "service"|"city", name, synonyms: [], is_main, page_id}]. Replaces the list.
create or replace function public.save_client_services(p_client_id uuid, p_rows jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  i integer := 0;
  v_name text;
  v_kind text;
  v_page uuid;
begin
  perform private.require_rankings_manager(p_client_id);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'Up to 200 services and cities.' using errcode = 'P0001';
  end if;
  delete from public.client_services where client_id = p_client_id;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    v_name := btrim(coalesce(r->>'name', ''));
    v_kind := r->>'kind';
    if v_name = '' then continue; end if;
    if v_kind not in ('service', 'city') then
      raise exception 'Each row is a service or a city.' using errcode = 'P0001';
    end if;
    if char_length(v_name) > 120 then
      raise exception '"%" is too long.', left(v_name, 40) using errcode = 'P0001';
    end if;
    v_page := nullif(r->>'page_id', '')::uuid;
    if v_page is not null and not exists (select 1 from public.site_pages where id = v_page and client_id = p_client_id) then
      v_page := null;
    end if;
    insert into public.client_services (client_id, kind, name, synonyms, is_main, page_id, position, created_by)
    values (p_client_id, v_kind, v_name,
            coalesce(array(select left(btrim(x), 120) from jsonb_array_elements_text(coalesce(r->'synonyms', '[]')) x
                           where btrim(x) <> '' limit 20), '{}'),
            coalesce((r->>'is_main')::boolean, false), v_page, i, (select auth.uid()))
    on conflict (client_id, kind, lower(btrim(name))) do nothing;
  end loop;
  if (select count(*) from public.client_services where client_id = p_client_id and is_main and kind = 'service') > 1
     or (select count(*) from public.client_services where client_id = p_client_id and is_main and kind = 'city') > 1 then
    raise exception 'Pick one main service and one home city.' using errcode = 'P0001';
  end if;
  update public.rank_settings set services_saved_at = now() where client_id = p_client_id;
  perform private.client_roles_due(p_client_id);
  -- City pages are spotted by city name, so auto page types are worked out again.
  update public.site_pages set page_type = null where client_id = p_client_id and page_type_source = 'auto';
end;
$$;

-- p_type null = let the app decide again.
create or replace function public.set_site_page_type(p_page_id uuid, p_type public.site_page_type)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
begin
  select client_id into v_client from public.site_pages where id = p_page_id;
  if v_client is null then
    raise exception 'That page isn''t on the list.' using errcode = 'P0001';
  end if;
  perform private.require_rankings_manager(v_client);
  update public.site_pages set
    page_type = p_type,
    page_type_source = case when p_type is null then 'auto' else 'manual' end
  where id = p_page_id;
  perform private.client_roles_due(v_client);
end;
$$;

-- ---------------------------------------------------------------------------
-- The job (service role)
-- ---------------------------------------------------------------------------

-- p_rows: [{id, role, page, confidence, reason, evidence}]. Manual roles keep their role.
create or replace function public.store_keyword_roles(p_client_id uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  k record;
  v_role public.keyword_role;
  n integer := 0;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    select id, role, role_auto, role_source into k from public.keywords
    where id = (r->>'id')::uuid and client_id = p_client_id for update;
    if not found then continue; end if;
    v_role := (r->>'role')::public.keyword_role;
    update public.keywords set
      role_auto = v_role,
      role_page_auto = left(r->>'page', 200),
      role_confidence = r->>'confidence',
      role_reason = left(r->>'reason', 600),
      role_evidence = r->'evidence',
      role_checked_at = now(),
      role_due = false,
      role = case when role_source = 'auto' then v_role else role end,
      role_page = case when role_source = 'auto' then left(r->>'page', 200) else role_page end
    where id = k.id;
    -- The first decision isn't a change; later ones are.
    if k.role_auto is not null and k.role_auto is distinct from v_role then
      insert into public.keyword_role_events (client_id, keyword_id, from_role, to_role, kind, reason)
      values (p_client_id, k.id, k.role_auto, v_role, 'changed', left(r->>'reason', 600));
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- p_rows: [{id, type, schema_types?}] for pages the app types itself.
create or replace function public.store_site_page_types(p_client_id uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.site_pages sp set page_type = (r->>'type')::public.site_page_type
  from jsonb_array_elements(p_rows) r
  where sp.id = (r->>'id')::uuid and sp.client_id = p_client_id and sp.page_type_source = 'auto'
    and sp.page_type is distinct from (r->>'type')::public.site_page_type;
  get diagnostics n = row_count;
  if n > 0 then
    perform private.client_roles_due(p_client_id);
  end if;
  return n;
end;
$$;

-- Page reads also keep the page's structured-data types (the reader sends schema_types).
create or replace function private.site_pages_schema_types()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.seo_title is distinct from old.seo_title or new.h1 is distinct from old.h1 or new.path is distinct from old.path then
    if new.page_type_source = 'auto' then
      new.page_type := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger site_pages_retype before update of seo_title, h1, path on public.site_pages
  for each row execute function private.site_pages_schema_types();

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
      fingerprint = p ->> 'fingerprint',
      schema_types = case when jsonb_typeof(p -> 'schema_types') = 'array'
        then coalesce(array(select left(x, 60) from jsonb_array_elements_text(p -> 'schema_types') x limit 20), '{}')
        else schema_types end,
      page_type = case when page_type_source = 'auto' and jsonb_typeof(p -> 'schema_types') = 'array'
        and coalesce(array(select left(x, 60) from jsonb_array_elements_text(p -> 'schema_types') x limit 20), '{}') is distinct from schema_types
        then null else page_type end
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

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

do $$
declare fn text;
begin
  foreach fn in array array[
    'public.set_keyword_role(uuid, public.keyword_role, text, text)', 'public.clear_keyword_role(uuid)',
    'public.save_client_services(uuid, jsonb)', 'public.set_site_page_type(uuid, public.site_page_type)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
  foreach fn in array array[
    'public.store_keyword_roles(uuid, jsonb)', 'public.store_site_page_types(uuid, jsonb)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
  foreach fn in array array[
    'private.keywords_role_due()', 'private.client_roles_due(uuid)', 'private.site_pages_schema_types()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end $$;
