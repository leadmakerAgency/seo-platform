-- Content upgrade, phase 1 (docs/plans/content-upgrade/00-plan.md): foundations.
-- Additive only: indexes for the lists and the calendar, search, one summary call for the page
-- header, and two guard rails (no X posts from Content; event kinds that later phases can extend).

-- ---------------------------------------------------------------------------
-- Search (ilike '%text%' on post text, post names and article titles)
-- ---------------------------------------------------------------------------

create extension if not exists pg_trgm with schema extensions;

create index if not exists content_posts_content_trgm_idx
  on public.content_posts using gin (content extensions.gin_trgm_ops);
create index if not exists content_posts_title_trgm_idx
  on public.content_posts using gin (title extensions.gin_trgm_ops)
  where title is not null;
create index if not exists content_articles_title_trgm_idx
  on public.content_articles using gin (title extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Lists and calendar: "published in this range" had no index
-- ---------------------------------------------------------------------------

create index if not exists content_posts_client_published_idx
  on public.content_posts (client_id, published_at desc)
  where published_at is not null;
create index if not exists content_articles_client_published_idx
  on public.content_articles (client_id, published_at desc)
  where published_at is not null;

-- Which posts use a file (the media library's "used in", delete checks).
create index if not exists content_posts_media_ids_idx
  on public.content_posts using gin (media_ids);

-- Repeats the first column of the unique (post_id, zernio_account_id) index.
drop index if exists public.content_post_targets_post_idx;

-- ---------------------------------------------------------------------------
-- Guard rails
-- ---------------------------------------------------------------------------

-- Content never posts to X: it is the one platform Zernio charges per post for.
-- (No row targets X today. Connections is untouched: X accounts can stay connected.)
alter table public.content_post_targets
  drop constraint if exists content_post_targets_platform_check;
alter table public.content_post_targets
  add constraint content_post_targets_platform_check
  check (platform <> all (array['wordpress', 'googlesearchconsole', 'twitter']::public.social_platform[]));

-- Event kinds: a shape check instead of a fixed list, so later phases (approval, AI drafts)
-- add their kinds without rewriting the constraint. Only definer functions and triggers write here.
alter table public.content_events
  drop constraint if exists content_events_kind_check;
alter table public.content_events
  add constraint content_events_kind_check
  check (kind ~ '^[a-z][a-z_]{1,39}$');

-- ---------------------------------------------------------------------------
-- The page header in one call: filter counts, the month's progress, what needs attention.
-- Security invoker: row level security decides what the caller can count.
-- ---------------------------------------------------------------------------

create or replace function public.content_summary(p_client_id uuid, p_month date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'posts', (
      select jsonb_build_object(
        'all', count(*),
        'draft', count(*) filter (where p.status in ('draft', 'cancelled')),
        'scheduled', count(*) filter (where p.status in ('scheduled', 'publishing')),
        'published', count(*) filter (where p.status = 'published'),
        'failed', count(*) filter (where p.status in ('failed', 'partial'))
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
        'seo_to_paste', count(*) filter (
          where a.status = 'published' and a.site_kind = 'wordpress' and a.seo_pasted_at is null
        )
      )
      from public.content_articles a where a.client_id = p_client_id
    ),
    -- Scheduled posts that will fail: one of their accounts needs reconnecting.
    'broken_scheduled', (
      select count(distinct p.id)
      from public.content_posts p
      join public.content_post_targets t on t.post_id = p.id
      left join public.social_accounts s on s.id = t.social_account_id
      where p.client_id = p_client_id
        and p.status = 'scheduled'
        and (s.id is null or s.status <> 'connected')
    ),
    'articles_done', coalesce((
      select sum(w.quantity) from public.work_items w
      where w.client_id = p_client_id and w.month = p_month and w.kind = 'articles'
    ), 0),
    'gbp_done', coalesce((
      select sum(w.quantity) from public.work_items w
      where w.client_id = p_client_id and w.month = p_month and w.kind = 'gbp_posts'
    ), 0),
    'articles_target', coalesce((select c.articles_target from public.clients c where c.id = p_client_id), 0),
    'gbp_target', coalesce((select c.gbp_posts_target from public.clients c where c.id = p_client_id), 0)
  )
$$;

revoke execute on function public.content_summary(uuid, date) from public, anon;
grant execute on function public.content_summary(uuid, date) to authenticated, service_role;
