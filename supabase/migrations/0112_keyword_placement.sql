-- 0112 · Keyword placement: tables (docs/plans/keyword-placement/00-plan.md)
-- Where each tracked keyword appears on the client's site and in the articles written here, and
-- the one page each keyword is meant for. Pages are read and matched by the app
-- (features/keyword-placement); the database stores the results, queues the work and answers the
-- screens (0113). Nothing here spends money.

create table public.site_scan_settings (
  client_id uuid primary key references public.clients (id) on delete cascade,
  enabled boolean not null default true,
  page_limit integer not null default 500 check (page_limit between 10 and 2000),
  -- Parts of an address to leave out, on top of the built-in list.
  skip_patterns text[] not null default '{}' check (cardinality(skip_patterns) <= 50),
  extra_sitemaps text[] not null default '{}' check (cardinality(extra_sitemaps) <= 10),
  next_scan_at timestamptz,
  last_scan_at timestamptz,
  left_out integer not null default 0,
  -- Why the site as a whole can't be read.
  problem text check (problem is null or problem in ('blocked', 'js_only', 'unreachable', 'robots', 'no_pages')),
  problem_notified_at timestamptz,
  locked_at timestamptz,
  lock_id uuid,
  -- Keywords or links changed: match everything again from the stored text.
  rematch_at timestamptz,
  rematch_lock_at timestamptz,
  updated_by uuid references public.team_members (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index site_scan_settings_due_idx on public.site_scan_settings (next_scan_at) where enabled;
create index site_scan_settings_rematch_idx on public.site_scan_settings (rematch_at) where rematch_at is not null;
create index site_scan_settings_updated_by_idx on public.site_scan_settings (updated_by);

create table public.site_scan_runs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  trigger text not null check (trigger in ('first', 'weekly', 'manual')),
  state text not null default 'queued' check (state in ('queued', 'reading', 'done', 'failed')),
  requested_by uuid references public.team_members (id) on delete set null,
  attempts integer not null default 0,
  found integer not null default 0,
  read integer not null default 0,
  changed integer not null default 0,
  failed integer not null default 0,
  error text check (error is null or char_length(error) <= 500),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index site_scan_runs_open_uniq on public.site_scan_runs (client_id) where state in ('queued', 'reading');
create index site_scan_runs_client_idx on public.site_scan_runs (client_id, created_at desc);
create index site_scan_runs_requested_by_idx on public.site_scan_runs (requested_by);

create table public.site_pages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  url text not null check (url ~ '^https?://' and char_length(url) <= 2000),
  -- The address without scheme, "www.", trailing slash and tracking parameters.
  url_key text not null check (char_length(url_key) between 1 and 2000),
  path text not null default '/',
  kind text not null default 'other' check (kind in ('home', 'page', 'post', 'other')),
  sources text[] not null default '{}',
  priority integer not null default 100,
  seo_title text check (char_length(seo_title) <= 500),
  meta_description text check (char_length(meta_description) <= 1000),
  h1 text check (char_length(h1) <= 500),
  words integer,
  lang text check (char_length(lang) <= 20),
  canonical_url text check (char_length(canonical_url) <= 2000),
  noindex boolean not null default false,
  cut boolean not null default false,
  http_status integer,
  state text not null default 'new'
    check (state in ('new', 'ok', 'gone', 'moved', 'blocked', 'robots', 'js_only', 'not_html', 'error')),
  via text check (via is null or via in ('web', 'connector')),
  fingerprint text,
  etag text check (char_length(etag) <= 300),
  last_modified text check (char_length(last_modified) <= 100),
  first_seen_at timestamptz not null default now(),
  last_read_at timestamptz,
  last_changed_at timestamptz,
  next_read_at timestamptz default now(),
  failures integer not null default 0,
  gone_at timestamptz,
  hidden_at timestamptz,
  article_id uuid references public.content_articles (id) on delete set null,
  wp_connection_id uuid references public.wp_connections (id) on delete set null,
  wp_id bigint,
  unique (client_id, url_key)
);
create index site_pages_due_idx on public.site_pages (client_id, priority, next_read_at) where next_read_at is not null and hidden_at is null;
create index site_pages_article_idx on public.site_pages (article_id) where article_id is not null;
create index site_pages_wp_idx on public.site_pages (wp_connection_id, wp_id) where wp_connection_id is not null;

create table public.site_page_texts (
  page_id uuid primary key references public.site_pages (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  -- { seoTitle, meta, h1[], headings[], text[], alts[] }: plain text, shown as text only.
  zones jsonb not null,
  -- [{ to: url_key, text }]: links in the content to other pages of the site.
  links jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
create index site_page_texts_client_idx on public.site_page_texts (client_id);

create table public.keyword_page_hits (
  keyword_id uuid not null references public.keywords (id) on delete cascade,
  page_id uuid not null references public.site_pages (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  level text not null check (level in ('exact', 'close')),
  exact integer not null default 0,
  close integer not null default 0,
  -- { zone: { exact, close } }, zones as in src/lib/keyword-match/zones.ts.
  zones jsonb not null default '{}',
  early boolean not null default false,
  quotes jsonb not null default '[]',
  first_seen_at timestamptz not null default now(),
  matched_at timestamptz not null default now(),
  primary key (keyword_id, page_id)
);
create index keyword_page_hits_page_idx on public.keyword_page_hits (page_id);
create index keyword_page_hits_client_idx on public.keyword_page_hits (client_id);

create table public.keyword_article_hits (
  keyword_id uuid not null references public.keywords (id) on delete cascade,
  article_id uuid not null references public.content_articles (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  level text not null check (level in ('exact', 'close')),
  exact integer not null default 0,
  close integer not null default 0,
  zones jsonb not null default '{}',
  early boolean not null default false,
  quotes jsonb not null default '[]',
  matched_at timestamptz not null default now(),
  primary key (keyword_id, article_id)
);
create index keyword_article_hits_article_idx on public.keyword_article_hits (article_id);
create index keyword_article_hits_client_idx on public.keyword_article_hits (client_id);

-- Articles whose text, address or status changed since they were last matched.
create table public.keyword_article_queue (
  article_id uuid primary key references public.content_articles (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  queued_at timestamptz not null default now()
);
create index keyword_article_queue_client_idx on public.keyword_article_queue (client_id, queued_at);

create table public.keyword_placement_events (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  keyword_id uuid not null references public.keywords (id) on delete cascade,
  page_id uuid references public.site_pages (id) on delete set null,
  kind text not null check (kind in ('appeared', 'disappeared', 'target_set', 'target_cleared', 'target_lost')),
  meta jsonb not null default '{}',
  actor_id uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index keyword_placement_events_keyword_idx on public.keyword_placement_events (keyword_id, created_at desc);
create index keyword_placement_events_client_idx on public.keyword_placement_events (client_id, created_at desc);
create index keyword_placement_events_page_idx on public.keyword_placement_events (page_id);
create index keyword_placement_events_actor_idx on public.keyword_placement_events (actor_id);

-- The page a keyword is meant for: a page of the site, an article written here, or a planned address.
alter table public.keywords
  add column target_page_id uuid references public.site_pages (id) on delete set null,
  add column target_article_id uuid references public.content_articles (id) on delete set null,
  add column target_url text check (char_length(target_url) <= 2000),
  add column target_url_key text check (char_length(target_url_key) <= 2000),
  add column target_set_by uuid references public.team_members (id) on delete set null,
  add column target_set_at timestamptz,
  add constraint keywords_one_target check (num_nonnulls(target_page_id, target_article_id, target_url) <= 1);
create index keywords_target_page_idx on public.keywords (target_page_id) where target_page_id is not null;
create index keywords_target_article_idx on public.keywords (target_article_id) where target_article_id is not null;
create index keywords_target_set_by_idx on public.keywords (target_set_by) where target_set_by is not null;

-- The team reads clients it can see; all writes go through functions or the app's job.
do $$
declare t text;
begin
  foreach t in array array['site_scan_settings', 'site_scan_runs', 'site_pages', 'site_page_texts', 'keyword_page_hits', 'keyword_article_hits', 'keyword_placement_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.can_see_client(client_id))',
      'Team sees ' || replace(t, '_', ' ') || ' of clients they can see', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
alter table public.keyword_article_queue enable row level security;
revoke all on public.keyword_article_queue from anon, authenticated;
grant all on public.keyword_article_queue to service_role;
