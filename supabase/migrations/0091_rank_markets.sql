-- 0091 · Rankings in more than one place (docs/plans/rankings-countries/02-data-model.md)
--   rank_markets       a client's search locations: one home, up to 9 more (a country or a city in it)
--   keyword_markets    which locations each keyword is checked in
--   rank_checks        + market_id: every check belongs to one location
-- Backfill: each client's current location becomes its home; every check and keyword gets it.
-- Bridge until 0094: rank_settings' location columns stay the home location's source and a
-- trigger copies them to the home row, so code that still reads or writes them keeps working.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.rank_markets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  is_home boolean not null default false,
  country_iso text not null check (country_iso ~ '^[A-Z]{2}$'),
  -- Google SERP / Google Ads location: the country itself or a city or region in it.
  location_code integer not null,
  location_name text not null check (char_length(location_name) between 1 and 200),
  -- The country's own code (DataForSEO Labs: national volume, research).
  country_location_code integer,
  bing_location_code integer,
  language_code text not null default 'en' check (language_code ~ '^[a-z]{2,3}(-[a-zA-Z]{2,4})?$'),
  engines public.rank_engine[] not null default '{google,bing}'
    check (cardinality(engines) between 1 and 3),
  position smallint not null default 0 check (position between 0 and 100),
  archived_at timestamptz,
  archived_by uuid references public.team_members (id) on delete set null,
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, client_id),
  constraint rank_markets_home_live check (not (is_home and archived_at is not null))
);
comment on table public.rank_markets is 'Where a client''s keywords are checked from: one home location, optional extra countries or cities.';

create unique index rank_markets_slug_idx on public.rank_markets (client_id, slug);
create unique index rank_markets_one_home_idx on public.rank_markets (client_id) where is_home;
create index rank_markets_live_idx on public.rank_markets (client_id, position) where archived_at is null;
create index rank_markets_archived_by_idx on public.rank_markets (archived_by);
create index rank_markets_created_by_idx on public.rank_markets (created_by);

create table public.keyword_markets (
  keyword_id uuid not null,
  market_id uuid not null,
  client_id uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (keyword_id, market_id),
  foreign key (keyword_id, client_id) references public.keywords (id, client_id) on delete cascade,
  foreign key (market_id, client_id) references public.rank_markets (id, client_id) on delete cascade
);
comment on table public.keyword_markets is 'Which of the client''s search locations a keyword is checked in (no row: not checked there).';
create index keyword_markets_market_idx on public.keyword_markets (market_id);
create index keyword_markets_client_idx on public.keyword_markets (client_id);
create index keyword_markets_keyword_client_idx on public.keyword_markets (keyword_id, client_id);
create index keyword_markets_market_client_idx on public.keyword_markets (market_id, client_id);

alter table public.rank_checks add column market_id uuid references public.rank_markets (id);
create index rank_checks_market_idx on public.rank_checks (market_id);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- "us", then "us-toronto", then "us-toronto-2": short, stable, unique per client.
create or replace function private.rank_market_slug(p_client_id uuid, p_country text, p_place text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  base text := lower(p_country);
  place text := trim(both '-' from regexp_replace(lower(coalesce(p_place, '')), '[^a-z0-9]+', '-', 'g'));
  candidate text;
  n integer := 2;
begin
  candidate := base;
  if exists (select 1 from public.rank_markets where client_id = p_client_id and slug = candidate) then
    if place <> '' then
      base := left(base || '-' || place, 50);
      candidate := base;
    end if;
    while exists (select 1 from public.rank_markets where client_id = p_client_id and slug = candidate) loop
      candidate := base || '-' || n;
      n := n + 1;
    end loop;
  end if;
  return candidate;
end;
$$;

-- Copies rank_settings' location to the client's home row (creates it on first use). A new home
-- gets every keyword that isn't checked anywhere yet.
create or replace function private.rank_settings_sync_home()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  iso text;
  home uuid;
begin
  if new.location_code is null then return new; end if;
  select upper(country_iso) into iso from public.dfs_locations
    where source = 'google' and code = new.location_code;
  iso := coalesce(iso, (select upper(c.country_code) from public.clients c where c.id = new.client_id));

  select id into home from public.rank_markets where client_id = new.client_id and is_home;
  if home is null then
    insert into public.rank_markets (client_id, slug, is_home, country_iso, location_code, location_name,
      country_location_code, bing_location_code, language_code, engines, position, created_by)
    values (new.client_id, private.rank_market_slug(new.client_id, iso, split_part(new.location_name, ',', 1)),
      true, iso, new.location_code, coalesce(new.location_name, iso), new.country_location_code,
      new.bing_location_code, new.language_code, new.engines, 0, new.updated_by)
    returning id into home;
    insert into public.keyword_markets (keyword_id, market_id, client_id)
    select k.id, home, k.client_id from public.keywords k
    where k.client_id = new.client_id
      and not exists (select 1 from public.keyword_markets km where km.keyword_id = k.id)
    on conflict do nothing;
  else
    update public.rank_markets
    set country_iso = iso, location_code = new.location_code, location_name = coalesce(new.location_name, iso),
        country_location_code = new.country_location_code, bing_location_code = new.bing_location_code,
        language_code = new.language_code, engines = new.engines, updated_at = now()
    where id = home
      and (location_code, location_name, country_location_code, bing_location_code, language_code, engines, country_iso)
          is distinct from
          (new.location_code, coalesce(new.location_name, iso), new.country_location_code, new.bing_location_code,
           new.language_code, new.engines, iso);
  end if;
  return new;
end;
$$;

create trigger rank_settings_sync_home
  after insert or update of location_code, location_name, country_location_code, bing_location_code,
    language_code, engines
  on public.rank_settings
  for each row execute function private.rank_settings_sync_home();

-- A new keyword is checked in every live location (the team can untick some later).
create or replace function private.keywords_add_markets()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.keyword_markets (keyword_id, market_id, client_id)
  select new.id, m.id, new.client_id from public.rank_markets m
  where m.client_id = new.client_id and m.archived_at is null
  on conflict do nothing;
  return new;
end;
$$;

create trigger keywords_add_markets
  after insert on public.keywords
  for each row execute function private.keywords_add_markets();

-- A check written without a location (code from before this change) belongs to the home one.
create or replace function private.rank_checks_default_market()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.market_id is null then
    select id into new.market_id from public.rank_markets where client_id = new.client_id and is_home;
    if new.market_id is null then
      raise exception 'Pick where this client is checked from first (Rankings settings).' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger rank_checks_default_market
  before insert on public.rank_checks
  for each row execute function private.rank_checks_default_market();

-- ---------------------------------------------------------------------------
-- Backfill
-- ---------------------------------------------------------------------------

-- Fires the trigger once per configured client: creates the home row and links every keyword.
update public.rank_settings set location_code = location_code where location_code is not null;

update public.rank_checks rc set market_id = m.id
from public.rank_markets m
where m.client_id = rc.client_id and m.is_home and rc.market_id is null;

do $$
begin
  if exists (select 1 from public.rank_checks where market_id is null) then
    raise exception 'Some ranking checks belong to a client without a location. Fix them before 0091.';
  end if;
end $$;
alter table public.rank_checks alter column market_id set not null;

-- One check per run, location and engine (was: per run and engine).
drop index public.rank_checks_run_engine_idx;
create unique index rank_checks_run_market_engine_idx on public.rank_checks (run_id, market_id, engine)
  where run_id is not null;
create index rank_checks_market_latest_idx on public.rank_checks (client_id, market_id, engine, checked_at desc)
  where status = 'done';

-- ---------------------------------------------------------------------------
-- Access: read like the rest of Rankings; writes only through functions (0092)
-- ---------------------------------------------------------------------------

alter table public.rank_markets enable row level security;
alter table public.keyword_markets enable row level security;

create policy "See search locations for clients you can see"
  on public.rank_markets for select to authenticated using (private.can_see_client(client_id));
create policy "See keyword locations for clients you can see"
  on public.keyword_markets for select to authenticated using (private.can_see_client(client_id));

revoke insert, update, delete on public.rank_markets, public.keyword_markets from authenticated;
revoke all on public.rank_markets, public.keyword_markets from anon;

revoke execute on function private.rank_market_slug(uuid, text, text) from public, anon;
revoke execute on function private.rank_settings_sync_home() from public, anon;
revoke execute on function private.keywords_add_markets() from public, anon;
revoke execute on function private.rank_checks_default_market() from public, anon;
