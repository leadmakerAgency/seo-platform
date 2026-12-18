-- Keyword roles: which kind of page each keyword belongs on, a site page or a blog article
-- (docs/plans/keyword-roles/00-plan.md, section 7).

create type public.keyword_role as enum ('home', 'service', 'city', 'contact', 'faq', 'article', 'mixed', 'off_topic');
create type public.site_page_type as enum ('home', 'service', 'city', 'about', 'contact', 'faq', 'pricing', 'article', 'legal', 'other');

-- ---------------------------------------------------------------------------
-- Google's results page for a keyword in one location, from its latest weekly check.
-- ---------------------------------------------------------------------------

create table public.keyword_serps (
  keyword_id uuid not null references public.keywords (id) on delete cascade,
  market_id uuid not null references public.rank_markets (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  check_id uuid references public.rank_checks (id) on delete set null,
  checked_at timestamptz not null default now(),
  -- Where the map pack sits among everything on the page (1 = the first block).
  local_pack_at smallint,
  people_also_ask boolean not null default false,
  featured_snippet boolean not null default false,
  -- The top 10 organic results: [{rank, url, domain, title, breadcrumb}].
  top jsonb not null default '[]' check (jsonb_typeof(top) = 'array'),
  primary key (keyword_id, market_id)
);
create index keyword_serps_client_idx on public.keyword_serps (client_id);
create index keyword_serps_market_idx on public.keyword_serps (market_id);
create index keyword_serps_check_idx on public.keyword_serps (check_id);

-- ---------------------------------------------------------------------------
-- The role on each keyword. "auto" follows the app; "manual" is a person's choice, kept until
-- they clear it. role_auto is always what the app would say, so the panel can show both.
-- ---------------------------------------------------------------------------

alter table public.keywords
  add column role public.keyword_role,
  add column role_page text check (char_length(role_page) <= 200),
  add column role_auto public.keyword_role,
  add column role_page_auto text check (char_length(role_page_auto) <= 200),
  add column role_confidence text check (role_confidence in ('high', 'medium', 'low')),
  add column role_source text not null default 'auto' check (role_source in ('auto', 'manual')),
  add column role_reason text check (char_length(role_reason) <= 600),
  add column role_evidence jsonb,
  add column role_checked_at timestamptz,
  -- The job works the role out again (new keyword, new results page, new services).
  add column role_due boolean not null default true,
  add column role_set_by uuid references public.team_members (id) on delete set null,
  add column role_set_at timestamptz,
  add column role_note text check (char_length(role_note) <= 500);
create index keywords_role_due_idx on public.keywords (client_id) where role_due and archived_at is null;
create index keywords_role_set_by_idx on public.keywords (role_set_by) where role_set_by is not null;

create table public.keyword_role_events (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  keyword_id uuid not null references public.keywords (id) on delete cascade,
  from_role public.keyword_role,
  to_role public.keyword_role,
  kind text not null check (kind in ('changed', 'set', 'cleared')),
  reason text check (char_length(reason) <= 600),
  actor_id uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index keyword_role_events_keyword_idx on public.keyword_role_events (keyword_id, created_at desc);
create index keyword_role_events_client_idx on public.keyword_role_events (client_id, created_at desc);
create index keyword_role_events_actor_idx on public.keyword_role_events (actor_id);

-- ---------------------------------------------------------------------------
-- The client's services and cities (Rankings → Settings). Until the team saves the list, the
-- app uses the onboarding profile, the topic terms and the search locations.
-- ---------------------------------------------------------------------------

create table public.client_services (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('service', 'city')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  synonyms text[] not null default '{}' check (cardinality(synonyms) <= 20),
  -- The main service (the home page's), or the home city.
  is_main boolean not null default false,
  page_id uuid references public.site_pages (id) on delete set null,
  position smallint not null default 0,
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index client_services_name_idx on public.client_services (client_id, kind, lower(btrim(name)));
create unique index client_services_main_idx on public.client_services (client_id, kind) where is_main;
create index client_services_page_idx on public.client_services (page_id) where page_id is not null;
create index client_services_created_by_idx on public.client_services (created_by);

alter table public.rank_settings add column services_saved_at timestamptz;

-- ---------------------------------------------------------------------------
-- The client's own pages get a type (home, service, city, article…).
-- ---------------------------------------------------------------------------

alter table public.site_pages
  add column page_type public.site_page_type,
  add column page_type_source text not null default 'auto' check (page_type_source in ('auto', 'manual')),
  add column schema_types text[] not null default '{}';
create index site_pages_untyped_idx on public.site_pages (client_id) where page_type is null and gone_at is null;

-- ---------------------------------------------------------------------------
-- Access: the team reads clients it can see; writes go through functions or the job.
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['keyword_serps', 'keyword_role_events', 'client_services'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.can_see_client(client_id))',
      'Team sees ' || replace(t, '_', ' ') || ' of clients they can see', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
