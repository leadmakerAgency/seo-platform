-- 0071 · WordPress Connector: page inventory (docs/plans/wp-connector/04-site-and-inventory.md)
-- Every page and post of a connector site with its SEO fields, synced through the plugin's
-- content.list. Rows are written only by the server (service role); the team reads them.
-- A page that disappears from a full sync (or is trashed) keeps its row with deleted_at set,
-- so phase 8 can suggest redirects for it.

create table public.wp_pages (
  connection_id uuid not null references public.wp_connections (id) on delete cascade,
  wp_id bigint not null check (wp_id > 0),
  client_id uuid not null references public.clients (id) on delete cascade,
  type text not null check (type ~ '^[a-z0-9_-]{1,40}$'),
  status text not null check (status in ('publish', 'draft', 'future', 'private', 'pending', 'trash')),
  title text not null default '' check (char_length(title) <= 500),
  slug text check (slug is null or char_length(slug) <= 200),
  url text check (url is null or (url ~ '^https?://' and char_length(url) <= 1000)),
  parent_id bigint check (parent_id is null or parent_id >= 0),
  menu_order integer,
  author_name text check (author_name is null or char_length(author_name) <= 200),
  template text check (template is null or char_length(template) <= 200),
  modified_at timestamptz,
  published_at timestamptz,
  word_count integer check (word_count is null or word_count >= 0),
  builder text check (builder is null or builder ~ '^[a-z0-9_-]{1,40}$'),
  featured_image_url text check (featured_image_url is null or (featured_image_url ~ '^https?://' and char_length(featured_image_url) <= 1000)),
  seo_title text check (seo_title is null or char_length(seo_title) <= 600),
  seo_description text check (seo_description is null or char_length(seo_description) <= 1000),
  seo_template boolean not null default false,
  focus_keyword text check (focus_keyword is null or char_length(focus_keyword) <= 200),
  canonical text check (canonical is null or char_length(canonical) <= 1000),
  noindex boolean not null default false,
  nofollow boolean not null default false,
  is_front_page boolean not null default false,
  is_posts_page boolean not null default false,
  in_menu boolean not null default false,
  password_protected boolean not null default false,
  issues text[] not null default '{}' check (cardinality(issues) <= 30),
  synced_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (connection_id, wp_id)
);
comment on table public.wp_pages is
  'Pages and posts of LeadMaker Connector sites with their SEO fields and computed issues (synced by the server).';

create index wp_pages_client_idx on public.wp_pages (client_id);
create index wp_pages_live_idx on public.wp_pages (connection_id, type, status) where deleted_at is null;

alter table public.wp_pages enable row level security;

create policy "Team sees pages of connector sites of clients they can see"
  on public.wp_pages for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));

revoke all on public.wp_pages from anon;
revoke insert, update, delete on public.wp_pages from authenticated;

-- ---------------------------------------------------------------------------
-- Server functions
-- ---------------------------------------------------------------------------

-- Upserts a page of content.list rows (already cleaned by the server). Trashed rows get
-- deleted_at; rows seen again lose it. Returns how many rows were written.
create or replace function public.store_wp_pages(p_connection_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.wp_connections;
  n integer;
begin
  select * into c from public.wp_connections where id = p_connection_id;
  if not found or c.status = 'removed' then return 0; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'Expected at most 500 rows.' using errcode = '22023';
  end if;

  insert into public.wp_pages as w (connection_id, wp_id, client_id, type, status, title, slug, url, parent_id,
    menu_order, author_name, template, modified_at, published_at, word_count, builder, featured_image_url,
    seo_title, seo_description, seo_template, focus_keyword, canonical, noindex, nofollow, is_front_page,
    is_posts_page, in_menu, password_protected, synced_at, deleted_at)
  select p_connection_id, (r->>'id')::bigint, c.client_id, r->>'type', r->>'status', coalesce(left(r->>'title', 500), ''),
    left(nullif(r->>'slug', ''), 200), left(nullif(r->>'url', ''), 1000), nullif(r->>'parent', '')::bigint,
    nullif(r->>'menu_order', '')::integer, left(nullif(r->>'author_name', ''), 200), left(nullif(r->>'template', ''), 200),
    nullif(r->>'modified_gmt', '')::timestamptz, nullif(r->>'published_gmt', '')::timestamptz,
    nullif(r->>'word_count', '')::integer, nullif(r->>'builder', ''), left(nullif(r->>'featured_image_url', ''), 1000),
    left(nullif(r->'seo'->>'title', ''), 600), left(nullif(r->'seo'->>'description', ''), 1000),
    coalesce((r->'seo'->>'template')::boolean, false), left(nullif(r->'seo'->>'focus_keyword', ''), 200),
    left(nullif(r->'seo'->>'canonical', ''), 1000), coalesce((r->'seo'->>'noindex')::boolean, false),
    coalesce((r->'seo'->>'nofollow')::boolean, false), coalesce((r->>'is_front_page')::boolean, false),
    coalesce((r->>'is_posts_page')::boolean, false), coalesce((r->>'in_menu')::boolean, false),
    coalesce((r->>'password_protected')::boolean, false), now(),
    case when r->>'status' = 'trash' then now() end
  from jsonb_array_elements(p_rows) r
  on conflict (connection_id, wp_id) do update set
    type = excluded.type, status = excluded.status, title = excluded.title, slug = excluded.slug, url = excluded.url,
    parent_id = excluded.parent_id, menu_order = excluded.menu_order, author_name = excluded.author_name,
    template = excluded.template, modified_at = excluded.modified_at, published_at = excluded.published_at,
    word_count = excluded.word_count, builder = excluded.builder, featured_image_url = excluded.featured_image_url,
    seo_title = excluded.seo_title, seo_description = excluded.seo_description, seo_template = excluded.seo_template,
    focus_keyword = excluded.focus_keyword, canonical = excluded.canonical, noindex = excluded.noindex,
    nofollow = excluded.nofollow, is_front_page = excluded.is_front_page, is_posts_page = excluded.is_posts_page,
    in_menu = excluded.in_menu, password_protected = excluded.password_protected, synced_at = now(),
    deleted_at = case when excluded.status = 'trash' then coalesce(w.deleted_at, now()) end;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- After a full sync that started at p_started_at: pages it didn't see are gone from the site.
create or replace function public.finish_wp_full_sync(p_connection_id uuid, p_started_at timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.wp_pages set deleted_at = now()
  where connection_id = p_connection_id and deleted_at is null and synced_at < p_started_at;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Issues computed by the server (src/features/wp-connector/issues.ts). p_rows: [{id, issues: []}].
create or replace function public.set_wp_page_issues(p_connection_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Expected an array.' using errcode = '22023'; end if;
  update public.wp_pages w set issues = x.issues
  from (
    select (r->>'id')::bigint as wp_id,
      coalesce((select array_agg(left(i, 40)) from jsonb_array_elements_text(r->'issues') i), '{}') as issues
    from jsonb_array_elements(p_rows) r
  ) x
  where w.connection_id = p_connection_id and w.wp_id = x.wp_id and w.issues is distinct from x.issues;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Merges keys into wp_connections.detected (site snapshot, sync state). Null values remove keys.
create or replace function public.wp_merge_detected(p_id uuid, p jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.wp_connections
  set detected = jsonb_strip_nulls(detected || p), updated_at = now()
  where id = p_id and status <> 'removed' and jsonb_typeof(p) = 'object'
    and octet_length((detected || p)::text) <= 100000
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.store_wp_pages(uuid, jsonb)', 'public.finish_wp_full_sync(uuid, timestamptz)',
    'public.set_wp_page_issues(uuid, jsonb)', 'public.wp_merge_detected(uuid, jsonb)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
