-- 0126_weekly_links: weekly backlinks (docs/plans/backlinks/13-one-time-and-weekly-links.md).
--
--   backlink_post_sites     sites (or topic places inside a big site) one client can post on again
--                           and again. All three Weekly tabs read this table.
--   backlink_posts          one row per post, so one site can have many links
--   backlink_link_imports   each file or paste that added links, so it can be undone
--
-- One-time links stay in backlink_opportunities / ai_link_prospects / backlink_submissions.
-- A live post made by our team is one work_items row (source 'backlink_post').

-- ---------------------------------------------------------------------------
-- One cleaned address per link (same rules in src/features/backlinks/links/url.ts)
-- ---------------------------------------------------------------------------

create or replace function private.clean_live_url(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  u text := regexp_replace(btrim(coalesce(p, '')), '#.*$', '');
  host text;
  rest text;
  path text;
  q text := '';
begin
  if u !~* '^https?://[^\s/?]+' then
    return null;
  end if;
  u := regexp_replace(u, '^https?://', '', 'i');
  host := substring(u from '^[^/?]+');
  rest := substr(u, char_length(host) + 1);
  host := lower(regexp_replace(host, '^.*@', ''));
  host := regexp_replace(regexp_replace(host, ':(80|443)$', ''), '^www\.', '');
  path := regexp_replace(split_part(rest, '?', 1), '/+$', '');
  if position('?' in rest) > 0 then
    select coalesce(string_agg(x, '&' order by n), '') into q
    from unnest(string_to_array(substr(rest, position('?' in rest) + 1), '&')) with ordinality t(x, n)
    where x <> ''
      and split_part(lower(x), '=', 1) !~ '^(utm_.*|fbclid|gclid|gbraid|wbraid|dclid|msclkid|igshid|mc_cid|mc_eid)$';
  end if;
  return host || path || case when q <> '' then '?' || q else '' end;
end;
$$;

-- The Monday of a day's week.
create or replace function private.week_start(p date)
returns date
language sql
immutable
set search_path = ''
as $$
  select p - (extract(isodow from p)::integer - 1)
$$;

-- ---------------------------------------------------------------------------
-- Existing tables
-- ---------------------------------------------------------------------------

-- Blocked as a place to get listed, but people can post there in a topic place (a subreddit, a board).
alter table public.directories add column weekly_ok boolean not null default false;
update public.directories set weekly_ok = true
  where site_key in ('reddit.com', 'quora.com', 'pinterest.com');

alter table public.backlink_catalog
  add column cadence text not null default 'one_time' check (cadence in ('one_time', 'weekly', 'both')),
  add column post_types public.backlink_post_type[] not null default '{}';

alter table public.backlink_runs
  add column looks_for text not null default 'onetime' check (looks_for in ('both', 'onetime', 'weekly'));
alter table public.ai_search_runs
  add column looks_for text not null default 'onetime' check (looks_for in ('both', 'onetime', 'weekly'));

alter table public.clients
  add column weekly_links_target smallint not null default 0 check (weekly_links_target between 0 and 50),
  add column weekly_report_on boolean not null default false;

alter table public.backlink_opportunities
  add column country_fit smallint check (country_fit between 1 and 5),
  add column repeatable boolean,
  add column matches text check (matches is null or char_length(matches) <= 200),
  add column what_to_do text check (what_to_do in (
    'submit_listing', 'claim_profile', 'join', 'ask_to_be_added', 'pitch_article', 'be_a_guest', 'paid_listing'));
alter table public.ai_link_prospects
  add column country_fit smallint check (country_fit between 1 and 5),
  add column repeatable boolean,
  add column matches text check (matches is null or char_length(matches) <= 200),
  add column what_to_do text check (what_to_do in (
    'submit_listing', 'claim_profile', 'join', 'ask_to_be_added', 'pitch_article', 'be_a_guest', 'paid_listing'));

-- not_relevant: doesn't fit the client's setup. moved: a person moved it to the Weekly tab.
alter table public.backlink_opportunities drop constraint backlink_opportunities_filter_reason_check;
alter table public.backlink_opportunities add constraint backlink_opportunities_filter_reason_check
  check (filter_reason in ('own_site', 'agency_client', 'competitor', 'looks_like_business', 'blocked', 'other_state',
    'not_local_article', 'pdf', 'ai_rejected', 'excluded_term', 'not_relevant', 'moved'));
alter table public.ai_link_prospects drop constraint ai_link_prospects_filter_reason_check;
alter table public.ai_link_prospects add constraint ai_link_prospects_filter_reason_check
  check (filter_reason in ('own_site', 'competitor', 'blocked', 'excluded_term', 'ai_rejected', 'gone', 'ai_invented',
    'not_reachable', 'paid_only', 'language_mismatch', 'spam', 'social_profile', 'not_replicable',
    'not_relevant', 'moved'));

-- Live listings are checked the same way as posts; the rest is for "ask to be added" places.
alter table public.backlink_submissions
  add column page_state public.link_page_state,
  add column link_state public.link_found_state,
  add column indexable boolean,
  add column final_url text check (final_url is null or char_length(final_url) <= 2000),
  add column checked_at timestamptz,
  add column next_check_at timestamptz,
  add column check_fails smallint not null default 0,
  add column check_note text check (check_note is null or char_length(check_note) <= 300),
  add column confirmed_by uuid references public.team_members (id) on delete set null,
  add column confirmed_at timestamptz,
  add column contact_name text check (contact_name is null or char_length(contact_name) <= 120),
  add column contact_email text check (contact_email is null or (contact_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and char_length(contact_email) <= 254)),
  add column contact_url text check (contact_url is null or (contact_url ~* '^https?://[^\s]+$' and char_length(contact_url) <= 1000)),
  add column outreach_status text not null default 'not_started'
    check (outreach_status in ('not_started', 'contacted', 'replied', 'asked_to_pay', 'agreed', 'declined')),
  add column contacted_on date;
create index backlink_submissions_confirmed_by_idx on public.backlink_submissions (confirmed_by);
create index backlink_submissions_next_check_idx on public.backlink_submissions (next_check_at)
  where status = 'live' and next_check_at is not null;

-- ---------------------------------------------------------------------------
-- New tables
-- ---------------------------------------------------------------------------

create table public.backlink_post_sites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  directory_id uuid not null references public.directories (id) on delete restrict,
  catalog_id uuid references public.backlink_catalog (id) on delete set null,
  -- The topic place inside a big site: r/SkincareAddiction, a Quora Space, a Medium publication.
  space_name text check (space_name is null or char_length(btrim(space_name)) between 1 and 160),
  space_url text check (space_url is null or (space_url ~* '^https?://[^\s]+$' and char_length(space_url) <= 1000)),
  space_key text not null default '' check (char_length(space_key) <= 300 and space_key = lower(space_key)),
  post_types public.backlink_post_type[] not null default '{}',
  found_in text[] not null default '{}' check (found_in <@ array['standard', 'ai', 'manual'] and cardinality(found_in) between 1 and 3),
  added_from text not null default 'run' check (added_from in ('run', 'catalog', 'hand', 'import', 'moved')),
  status public.post_site_status not null default 'more',
  -- The place in each search's own top list; null = under More there.
  rank_standard smallint check (rank_standard between 1 and 30),
  rank_ai smallint check (rank_ai between 1 and 30),
  filter_reason text check (filter_reason is null or char_length(filter_reason) <= 40),
  reject_reason public.backlink_reject_reason,
  reject_note text check (reject_note is null or char_length(reject_note) <= 500),
  -- How it fits this client's setup (plan 4.8) and the eight tests (plan 4.5).
  topic_fit smallint check (topic_fit between 1 and 5),
  country_fit smallint check (country_fit between 1 and 5),
  on_topic boolean generated always as (coalesce(topic_fit, 0) >= 4) stored,
  verdict text check (verdict in ('post_here', 'ok', 'avoid')),
  matches text check (matches is null or char_length(matches) <= 200),
  why text check (why is null or char_length(why) <= 400),
  rules_note text check (rules_note is null or char_length(rules_note) <= 1000),
  rules_url text check (rules_url is null or (rules_url ~* '^https?://[^\s]+$' and char_length(rules_url) <= 1000)),
  evidence jsonb not null default '[]' check (jsonb_typeof(evidence) = 'array'),
  checked_page boolean not null default false,
  found_url text check (found_url is null or (found_url ~* '^https?://' and char_length(found_url) <= 2000)),
  found_title text check (found_title is null or char_length(found_title) <= 300),
  target_ids uuid[] not null default '{}',
  standard_run_id uuid references public.backlink_runs (id) on delete set null,
  ai_run_id uuid references public.ai_search_runs (id) on delete set null,
  min_gap_days smallint not null default 7 check (min_gap_days between 0 and 90),
  max_per_week smallint not null default 1 check (max_per_week between 1 and 7),
  login_id uuid references public.client_logins (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 2000),
  -- Set when a person decides: a later search never changes the row again.
  decided_by uuid references public.team_members (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.team_members (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.team_members (id) on delete set null,
  unique (client_id, directory_id, space_key),
  constraint backlink_post_sites_hidden_check check ((status = 'hidden') = (filter_reason is not null)),
  constraint backlink_post_sites_rejected_check check (status <> 'rejected' or reject_reason is not null),
  constraint backlink_post_sites_rank_check check (status = 'suggested' or (rank_standard is null and rank_ai is null))
);
create index backlink_post_sites_client_idx on public.backlink_post_sites (client_id, status);
create index backlink_post_sites_directory_idx on public.backlink_post_sites (directory_id);
create index backlink_post_sites_catalog_idx on public.backlink_post_sites (catalog_id);
create index backlink_post_sites_standard_run_idx on public.backlink_post_sites (standard_run_id);
create index backlink_post_sites_ai_run_idx on public.backlink_post_sites (ai_run_id);
create index backlink_post_sites_login_idx on public.backlink_post_sites (login_id);
create index backlink_post_sites_decided_by_idx on public.backlink_post_sites (decided_by);
create index backlink_post_sites_created_by_idx on public.backlink_post_sites (created_by);
create index backlink_post_sites_updated_by_idx on public.backlink_post_sites (updated_by);

create table public.backlink_link_imports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  file_name text check (file_name is null or char_length(file_name) <= 200),
  made_by text not null check (made_by in ('team', 'vendor')),
  added integer not null default 0,
  skipped integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.team_members (id) on delete set null,
  undone_at timestamptz,
  undone_by uuid references public.team_members (id) on delete set null
);
create index backlink_link_imports_client_idx on public.backlink_link_imports (client_id, created_at desc);
create index backlink_link_imports_created_by_idx on public.backlink_link_imports (created_by);
create index backlink_link_imports_undone_by_idx on public.backlink_link_imports (undone_by);

create table public.backlink_posts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  post_site_id uuid references public.backlink_post_sites (id) on delete set null,
  directory_id uuid references public.directories (id) on delete set null,
  -- Kept on the row: imported links may have no site in our library.
  site_name text not null check (char_length(btrim(site_name)) between 1 and 200),
  type public.backlink_post_type not null,
  status public.backlink_post_status not null default 'planned',
  week_start date not null check (extract(isodow from week_start) = 1),
  title text check (title is null or char_length(title) <= 300),
  brief text check (brief is null or char_length(brief) <= 1000),
  draft text check (draft is null or char_length(draft) <= 8000),
  draft_by text check (draft_by in ('ai', 'team')),
  article_id uuid references public.content_articles (id) on delete set null,
  target_url text check (target_url is null or (target_url ~* '^https?://[^\s]+$' and char_length(target_url) <= 1000)),
  anchor text check (anchor is null or char_length(anchor) <= 200),
  assigned_to uuid references public.team_members (id) on delete set null,
  due_on date,
  live_url text check (live_url is null or (live_url ~* '^https?://[^\s]+$' and char_length(live_url) <= 2000)),
  live_key text,
  live_on date,
  made_by text not null default 'team' check (made_by in ('team', 'vendor')),
  -- Set by the trigger only.
  counted boolean not null default false,
  page_state public.link_page_state,
  link_state public.link_found_state,
  indexable boolean,
  final_url text check (final_url is null or char_length(final_url) <= 2000),
  checked_at timestamptz,
  next_check_at timestamptz,
  check_fails smallint not null default 0,
  check_note text check (check_note is null or char_length(check_note) <= 300),
  confirmed_by uuid references public.team_members (id) on delete set null,
  confirmed_at timestamptz,
  cost_usd numeric(10, 2) check (cost_usd is null or cost_usd between 0 and 100000),
  notes text check (notes is null or char_length(notes) <= 2000),
  import_id uuid references public.backlink_link_imports (id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references public.team_members (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.team_members (id) on delete set null,
  constraint backlink_posts_live_check check (status not in ('live', 'gone') or (live_url is not null and live_on is not null))
);
-- One link once per client. md5 keeps long addresses inside the index limit.
create unique index backlink_posts_live_key_idx on public.backlink_posts (client_id, md5(live_key)) where live_key is not null;
create index backlink_posts_client_week_idx on public.backlink_posts (client_id, week_start, status);
create index backlink_posts_client_live_idx on public.backlink_posts (client_id, live_on) where live_on is not null;
create index backlink_posts_next_check_idx on public.backlink_posts (next_check_at) where status = 'live' and next_check_at is not null;
create index backlink_posts_post_site_idx on public.backlink_posts (post_site_id);
create index backlink_posts_directory_idx on public.backlink_posts (directory_id);
create index backlink_posts_article_idx on public.backlink_posts (article_id);
create index backlink_posts_assigned_idx on public.backlink_posts (assigned_to);
create index backlink_posts_import_idx on public.backlink_posts (import_id);
create index backlink_posts_confirmed_by_idx on public.backlink_posts (confirmed_by);
create index backlink_posts_created_by_idx on public.backlink_posts (created_by);
create index backlink_posts_updated_by_idx on public.backlink_posts (updated_by);

-- ---------------------------------------------------------------------------
-- RLS and grants: the team reads rows of clients they can see; writes only through functions
-- ---------------------------------------------------------------------------

alter table public.backlink_post_sites enable row level security;
alter table public.backlink_link_imports enable row level security;
alter table public.backlink_posts enable row level security;

create policy "See weekly sites for clients you can see"
  on public.backlink_post_sites for select to authenticated using ((select private.can_see_client(client_id)));
create policy "See link imports for clients you can see"
  on public.backlink_link_imports for select to authenticated using ((select private.can_see_client(client_id)));
create policy "See backlink posts for clients you can see"
  on public.backlink_posts for select to authenticated using ((select private.can_see_client(client_id)));

revoke all on public.backlink_post_sites, public.backlink_link_imports, public.backlink_posts from anon;
revoke insert, update, delete, truncate on public.backlink_post_sites, public.backlink_link_imports,
  public.backlink_posts from authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Keeps the address key, the week, the counting and the next check right, whoever writes the row.
create or replace function private.backlink_post_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.live_key := private.clean_live_url(new.live_url);
  if new.status in ('live', 'gone') and new.live_on is not null then
    -- A link belongs to the week it went live, not the week it was planned.
    new.week_start := private.week_start(new.live_on);
  end if;
  if new.live_key is not null and (tg_op = 'INSERT' or new.live_key is distinct from old.live_key)
     and exists (select 1 from public.backlink_submissions s
                 where s.client_id = new.client_id and s.status = 'live'
                   and private.clean_live_url(s.listing_url) = new.live_key) then
    raise exception 'This link is already saved as a one-time listing.' using errcode = '23505';
  end if;
  new.counted := new.status = 'live' and new.made_by = 'team';
  if new.status <> 'live' then
    new.next_check_at := null;
  elsif tg_op = 'INSERT' or old.status <> 'live' or new.live_key is distinct from old.live_key then
    new.next_check_at := now();
    new.check_fails := 0;
    if tg_op = 'UPDATE' and new.live_key is distinct from old.live_key then
      new.page_state := null; new.link_state := null; new.indexable := null; new.final_url := null;
      new.checked_at := null; new.check_note := null; new.confirmed_by := null; new.confirmed_at := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger backlink_posts_before_write
  before insert or update on public.backlink_posts
  for each row execute function private.backlink_post_before_write();

-- A counted post is one unit of delivered work (work_items, source 'backlink_post').
create or replace function private.backlink_post_work_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.counted and new.counted and old.live_on = new.live_on
     and old.live_url = new.live_url and old.site_name = new.site_name then
    return null;
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.counted) then
    delete from public.work_items where source = 'backlink_post' and source_id = old.id and client_id = old.client_id;
  end if;
  if tg_op <> 'DELETE' and new.counted then
    insert into public.work_items (client_id, kind, quantity, delivered_on, title, url, source, source_id, created_by)
    values (new.client_id, 'backlinks', 1, new.live_on, left('Weekly link: ' || new.site_name, 200),
      case when char_length(new.live_url) <= 500 then new.live_url end,
      'backlink_post', new.id, private.current_member_or_null())
    on conflict (source, source_id, client_id) where source_id is not null do update
      set delivered_on = excluded.delivered_on, url = excluded.url, title = excluded.title;
  end if;
  return null;
end;
$$;

create trigger backlink_posts_work_item
  after insert or update or delete on public.backlink_posts
  for each row execute function private.backlink_post_work_item();

-- The same link can't count as a listing and as a weekly post; a new live listing is due for a check.
create or replace function private.backlink_submission_before_live()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'live' then
    new.next_check_at := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'live' and old.listing_url is not distinct from new.listing_url then
    return new;
  end if;
  if exists (select 1 from public.backlink_posts p
             where p.client_id = new.client_id and md5(p.live_key) = md5(private.clean_live_url(new.listing_url))) then
    raise exception 'This link is already saved as a weekly link.' using errcode = 'P0001';
  end if;
  new.next_check_at := now();
  new.check_fails := 0;
  new.page_state := null; new.link_state := null; new.indexable := null; new.final_url := null;
  new.checked_at := null; new.check_note := null; new.confirmed_by := null; new.confirmed_at := null;
  return new;
end;
$$;

create trigger backlink_submissions_before_live
  before insert or update of status, listing_url on public.backlink_submissions
  for each row execute function private.backlink_submission_before_live();

-- Blocking a site for every client hides it in the Weekly tabs too. Unblocking brings it back to More.
create or replace function private.directory_block_weekly()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'blocked' and not new.weekly_ok then
    update public.backlink_post_sites set status = 'hidden', filter_reason = 'blocked', rank_standard = null,
        rank_ai = null, updated_at = now()
      where directory_id = new.id and status in ('suggested', 'more', 'hidden');
  else
    update public.backlink_post_sites set status = 'more', filter_reason = null, updated_at = now()
      where directory_id = new.id and status = 'hidden' and filter_reason = 'blocked';
  end if;
  return null;
end;
$$;

create trigger directories_block_weekly
  after update of status, weekly_ok on public.directories
  for each row when (old.status is distinct from new.status or old.weekly_ok is distinct from new.weekly_ok)
  execute function private.directory_block_weekly();

-- ---------------------------------------------------------------------------
-- Every live link of a client, in one shape: the sheet, the export and the reports read this
-- ---------------------------------------------------------------------------

create view private.link_report_rows with (security_invoker = true) as
  select p.client_id, 'post'::text as source, p.id, p.type::text as sheet, p.site_name, p.title, p.live_url as url,
    p.live_on, p.week_start, p.target_url, p.status = 'gone' as gone, p.made_by, p.counted,
    p.page_state, p.link_state, p.indexable, p.checked_at, p.check_note, p.confirmed_at,
    s.on_topic, p.assigned_to, p.created_by, p.import_id, p.created_at
  from public.backlink_posts p
  left join public.backlink_post_sites s on s.id = p.post_site_id
  where p.status in ('live', 'gone')
  union all
  select b.client_id, 'listing', b.id,
    case when d.type in ('social', 'community', 'news_blog', 'guest_post', 'podcast') then 'profile_creation' else 'listing' end,
    d.name, null, b.listing_url, b.live_on, private.week_start(b.live_on), null, false, 'team', true,
    b.page_state, b.link_state, b.indexable, b.checked_at, b.check_note, b.confirmed_at,
    null, b.assigned_to, b.created_by, null, b.created_at
  from public.backlink_submissions b
  join public.directories d on d.id = b.directory_id
  where b.status = 'live';

revoke all on private.link_report_rows from public, anon, authenticated;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'private.clean_live_url(text)',
    'private.week_start(date)',
    'private.backlink_post_before_write()',
    'private.backlink_post_work_item()',
    'private.backlink_submission_before_live()',
    'private.directory_block_weekly()'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
  end loop;
end $$;
