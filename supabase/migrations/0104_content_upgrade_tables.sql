-- Content upgrade, phases 2-9: tables and columns (functions follow in 0105).
-- Every table: RLS on, one select policy for team members who can see the client, no write grants.

create table public.content_labels (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color_slot smallint not null default 1 check (color_slot between 1 and 8),
  archived_at timestamptz,
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index content_labels_name_key on public.content_labels (client_id, lower(name)) where archived_at is null;
create index content_labels_created_by_idx on public.content_labels (created_by);

alter table public.content_posts
  add column label_id uuid references public.content_labels (id) on delete set null,
  add column assignee_id uuid references public.team_members (id) on delete set null,
  add column series_id uuid,
  add column approval public.content_approval not null default 'none',
  add column approval_requested_at timestamptz,
  add column approval_decided_at timestamptz,
  add column approval_reminded_at timestamptz,
  add column approved_version integer,
  add column approval_by_name text check (approval_by_name is null or char_length(approval_by_name) <= 80),
  add column approval_note text check (approval_note is null or char_length(approval_note) <= 2000);
create index content_posts_label_idx on public.content_posts (label_id) where label_id is not null;
create index content_posts_assignee_idx on public.content_posts (assignee_id) where assignee_id is not null;
create index content_posts_series_idx on public.content_posts (series_id) where series_id is not null;
create index content_posts_approval_idx on public.content_posts (approval, scheduled_for) where approval in ('pending', 'approved');

alter table public.content_articles
  add column label_id uuid references public.content_labels (id) on delete set null,
  add column assignee_id uuid references public.team_members (id) on delete set null,
  add column approval public.content_approval not null default 'none',
  add column approval_requested_at timestamptz,
  add column approval_decided_at timestamptz,
  add column approval_reminded_at timestamptz,
  add column approved_version integer,
  add column approval_by_name text check (approval_by_name is null or char_length(approval_by_name) <= 80),
  add column approval_note text check (approval_note is null or char_length(approval_note) <= 2000);
create index content_articles_label_idx on public.content_articles (label_id) where label_id is not null;
create index content_articles_assignee_idx on public.content_articles (assignee_id) where assignee_id is not null;
create index content_articles_approval_idx on public.content_articles (approval, publish_at) where approval in ('pending', 'approved');

alter table public.content_settings
  add column approval_posts text not null default 'off' check (approval_posts in ('off', 'optional', 'required')),
  add column approval_articles text not null default 'off' check (approval_articles in ('off', 'optional', 'required')),
  add column approval_overdue text not null default 'hold' check (approval_overdue in ('hold', 'publish')),
  add column voice text check (voice is null or char_length(voice) <= 1000),
  add column voice_avoid text check (voice_avoid is null or char_length(voice_avoid) <= 300),
  add column utm_enabled boolean not null default false,
  add column utm_campaign text check (utm_campaign is null or utm_campaign ~ '^[A-Za-z0-9_-]{1,60}$'),
  add column best_times jsonb,
  add column best_times_at timestamptz;

create table public.content_ideas (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  kind public.content_idea_kind not null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  keyword_id uuid references public.keywords (id) on delete set null,
  planned_on date,
  assignee_id uuid references public.team_members (id) on delete set null,
  label_id uuid references public.content_labels (id) on delete set null,
  note text check (note is null or char_length(note) <= 1000),
  post_id uuid references public.content_posts (id) on delete set null,
  article_id uuid references public.content_articles (id) on delete set null,
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (post_id is null or article_id is null)
);
create index content_ideas_client_month_idx on public.content_ideas (client_id, month);
create index content_ideas_keyword_idx on public.content_ideas (keyword_id) where keyword_id is not null;
create index content_ideas_assignee_idx on public.content_ideas (assignee_id) where assignee_id is not null;
create index content_ideas_label_idx on public.content_ideas (label_id) where label_id is not null;
create index content_ideas_post_idx on public.content_ideas (post_id) where post_id is not null;
create index content_ideas_article_idx on public.content_ideas (article_id) where article_id is not null;
create index content_ideas_created_by_idx on public.content_ideas (created_by);

create table public.content_comments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  post_id uuid references public.content_posts (id) on delete cascade,
  article_id uuid references public.content_articles (id) on delete cascade,
  idea_id uuid references public.content_ideas (id) on delete cascade,
  author_id uuid references public.team_members (id) on delete set null,
  client_name text check (client_name is null or char_length(client_name) <= 80),
  from_client boolean not null default false,
  visibility text not null default 'internal' check (visibility in ('internal', 'client')),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  resolved_at timestamptz,
  resolved_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, article_id, idea_id) = 1),
  check (not from_client or visibility = 'client')
);
create index content_comments_post_idx on public.content_comments (post_id, created_at) where post_id is not null;
create index content_comments_article_idx on public.content_comments (article_id, created_at) where article_id is not null;
create index content_comments_idea_idx on public.content_comments (idea_id, created_at) where idea_id is not null;
create index content_comments_client_idx on public.content_comments (client_id);
create index content_comments_author_idx on public.content_comments (author_id);
create index content_comments_resolved_by_idx on public.content_comments (resolved_by);

create table public.content_snippets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete cascade,
  kind text not null check (kind in ('caption', 'hashtags', 'signoff', 'link', 'outline')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index content_snippets_client_idx on public.content_snippets (client_id, kind);
create index content_snippets_created_by_idx on public.content_snippets (created_by);

alter table public.content_media
  add column tags text[] not null default '{}' check (cardinality(tags) <= 20);
create index content_media_tags_idx on public.content_media using gin (tags);

create table public.content_post_metrics (
  target_id uuid primary key references public.content_post_targets (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  post_id uuid not null references public.content_posts (id) on delete cascade,
  impressions bigint, reach bigint, likes bigint, comments bigint, shares bigint, saves bigint, clicks bigint, views bigint,
  engagement_rate numeric(8, 4),
  synced_at timestamptz not null default now()
);
create index content_post_metrics_post_idx on public.content_post_metrics (post_id);
create index content_post_metrics_client_idx on public.content_post_metrics (client_id);

create table public.content_versions (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  post_id uuid references public.content_posts (id) on delete cascade,
  article_id uuid references public.content_articles (id) on delete cascade,
  version integer not null,
  snapshot jsonb not null,
  actor_id uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((post_id is null) <> (article_id is null))
);
create index content_versions_post_idx on public.content_versions (post_id, version desc) where post_id is not null;
create index content_versions_article_idx on public.content_versions (article_id, version desc) where article_id is not null;
create index content_versions_client_idx on public.content_versions (client_id);
create index content_versions_actor_idx on public.content_versions (actor_id);

alter table public.content_labels enable row level security;
alter table public.content_ideas enable row level security;
alter table public.content_comments enable row level security;
alter table public.content_snippets enable row level security;
alter table public.content_post_metrics enable row level security;
alter table public.content_versions enable row level security;

create policy "Team sees content labels of clients they can see" on public.content_labels for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));
create policy "Team sees content ideas of clients they can see" on public.content_ideas for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));
create policy "Team sees content comments of clients they can see" on public.content_comments for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));
create policy "Team sees agency snippets and those of clients they can see" on public.content_snippets for select to authenticated
  using ((select private.is_team_member()) and (client_id is null or private.can_see_client(client_id)));
create policy "Team sees post results of clients they can see" on public.content_post_metrics for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));
create policy "Team sees content versions of clients they can see" on public.content_versions for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));

revoke all on public.content_labels, public.content_ideas, public.content_comments, public.content_snippets,
  public.content_post_metrics, public.content_versions from anon, authenticated;
grant select on public.content_labels, public.content_ideas, public.content_comments, public.content_snippets,
  public.content_post_metrics, public.content_versions to authenticated;
