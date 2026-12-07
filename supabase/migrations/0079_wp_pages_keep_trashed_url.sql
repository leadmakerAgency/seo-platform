-- Phase 8 (docs/plans/wp-connector/08-redirects-schema.md): a trashed page keeps the address it
-- had while live. WordPress moves it to slug__trashed and a ?page_id= link when trashed, which
-- isn't the address visitors and search engines still ask for.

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
    type = excluded.type, status = excluded.status, title = excluded.title,
    -- WordPress renames a trashed post (slug__trashed, a ?page_id= link): keep the last live
    -- address, so the Redirects tab can offer it as a deleted page to redirect.
    slug = case when excluded.status = 'trash' then coalesce(w.slug, excluded.slug) else excluded.slug end,
    url = case when excluded.status = 'trash' then coalesce(w.url, excluded.url) else excluded.url end,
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
