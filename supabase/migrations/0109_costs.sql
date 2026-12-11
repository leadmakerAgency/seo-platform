-- Costs page: what each client costs us (docs/plans/pricing/00-plan.md).
--
-- 1. A permanent client link on the cost ledgers. dfs_calls.client_id and ai_calls.client_id are
--    ON DELETE SET NULL, so deleting a client used to move its past costs into "shared".
--    client_ref is a plain uuid (no foreign key) copied from client_id on insert and never
--    cleared; deleted clients are named through deleted_clients.client_id.
-- 2. dfs_calls.feature, worked out from the run id (ref) on insert, so the page can say what a
--    DataForSEO call was for without changing every caller.
-- 3. vendor_costs: Zernio's own per-client split of its bill, read once a day (month to date).
-- 4. fixed_costs: monthly bills typed in by an admin (hosting, database, email), optionally split
--    evenly across active clients.
-- 5. Read functions for the page (admin only) and the service-role functions for the daily job.
-- Months are the agency's (America/Phoenix) for our own logs; Zernio reports UTC calendar months.

-- ---------------------------------------------------------------------------------------------
-- 1 + 2. Ledger columns
-- ---------------------------------------------------------------------------------------------

alter table public.dfs_calls add column if not exists client_ref uuid;
alter table public.dfs_calls add column if not exists feature text;
alter table public.ai_calls add column if not exists client_ref uuid;

comment on column public.dfs_calls.client_ref is
  'The client this call was for. Copied from client_id on insert and kept after the client is deleted (no foreign key).';
comment on column public.dfs_calls.feature is
  'What the call was for (rankings.check, backlinks.discovery, ...), worked out from ref on insert. Null for free background polls.';
comment on column public.ai_calls.client_ref is
  'The client this call was for. Copied from client_id on insert and kept after the client is deleted (no foreign key).';

-- What a DataForSEO call was for, from the run it belongs to.
create or replace function private.dfs_feature_for(p_ref uuid, p_api public.dfs_api, p_endpoint text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_ref is null then
      case
        when p_api = 'appendix' or p_endpoint like '%tasks_ready%' or p_endpoint like '%/locations%' then 'setup.background'
        when p_api = 'ai_optimization' then 'ai_visibility.run'
        else 'other'
      end
    when exists (select 1 from public.rank_runs x where x.id = p_ref) then 'rankings.check'
    when exists (select 1 from public.rank_scans x where x.id = p_ref) then 'rankings.scan'
    when exists (select 1 from public.keyword_research_runs x where x.id = p_ref) then 'rankings.research'
    when exists (select 1 from public.aiv_runs x where x.id = p_ref) then 'ai_visibility.run'
    when exists (select 1 from public.backlink_runs x where x.id = p_ref) then 'backlinks.discovery'
    when exists (select 1 from public.ai_search_runs x where x.id = p_ref) then 'backlinks.ai_search'
    when exists (select 1 from public.backlink_strength_checks x where x.id = p_ref) then 'backlinks.strength'
    when exists (select 1 from public.backlink_catalog x where x.id = p_ref) then 'backlinks.catalog'
    when p_api = 'ai_optimization' then 'ai_visibility.run'
    else 'other'
  end
$$;

revoke execute on function private.dfs_feature_for(uuid, public.dfs_api, text) from public, anon, authenticated;

create or replace function private.cost_row_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.client_ref := coalesce(new.client_ref, new.client_id);
  return new;
end;
$$;

create or replace function private.dfs_call_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.client_ref := coalesce(new.client_ref, new.client_id);
  -- Free "is it ready?" polls carry no run and cost nothing: skip the lookups for them.
  if new.feature is null and (new.cost_usd > 0 or new.ref is not null) then
    new.feature := private.dfs_feature_for(new.ref, new.api, new.endpoint);
  end if;
  return new;
end;
$$;

revoke execute on function private.cost_row_defaults() from public, anon, authenticated;
revoke execute on function private.dfs_call_defaults() from public, anon, authenticated;

drop trigger if exists dfs_calls_defaults on public.dfs_calls;
create trigger dfs_calls_defaults
  before insert on public.dfs_calls
  for each row execute function private.dfs_call_defaults();

drop trigger if exists ai_calls_defaults on public.ai_calls;
create trigger ai_calls_defaults
  before insert on public.ai_calls
  for each row execute function private.cost_row_defaults();

-- Backfill. Rows whose client was deleted before today can't be linked back: they stay shared.
update public.dfs_calls set client_ref = client_id where client_id is not null and client_ref is null;
update public.ai_calls set client_ref = client_id where client_id is not null and client_ref is null;
update public.dfs_calls
set feature = private.dfs_feature_for(ref, api, endpoint)
where feature is null and (cost_usd > 0 or ref is not null);

create index if not exists dfs_calls_paid_created_idx on public.dfs_calls (created_at) where cost_usd > 0;
create index if not exists dfs_calls_paid_client_idx on public.dfs_calls (client_ref, created_at) where cost_usd > 0;
create index if not exists ai_calls_client_ref_idx on public.ai_calls (client_ref, created_at);

-- ---------------------------------------------------------------------------------------------
-- 3. Zernio's bill, per client and month (month to date, replaced on every read)
-- ---------------------------------------------------------------------------------------------

create table if not exists public.vendor_costs (
  id bigint generated always as identity primary key,
  vendor text not null check (vendor in ('zernio')),
  month date not null check (extract(day from month) = 1),
  client_ref uuid,
  product text not null check (length(product) between 1 and 40),
  amount_usd numeric(12, 4) not null default 0,
  read_at timestamptz not null default now(),
  constraint vendor_costs_key unique nulls not distinct (vendor, month, client_ref, product)
);

comment on table public.vendor_costs is
  'Costs read from outside services, per client and month. Zernio: its own per-profile split (externalId = our client id); client_ref null = spend Zernio could not tie to a profile.';

alter table public.vendor_costs enable row level security;

drop policy if exists "Admins read vendor costs" on public.vendor_costs;
create policy "Admins read vendor costs" on public.vendor_costs
  for select to authenticated
  using ((select private.has_role('{admin}')));

grant select on public.vendor_costs to authenticated;

-- The latest Zernio read-out (team-wide numbers), on the one settings row.
alter table public.dfs_settings add column if not exists zernio_accounts integer;
alter table public.dfs_settings add column if not exists zernio_month_usd numeric(12, 4);
alter table public.dfs_settings add column if not exists zernio_credit_usd numeric(12, 4);
alter table public.dfs_settings add column if not exists zernio_x_spend_usd numeric(12, 4);
alter table public.dfs_settings add column if not exists zernio_x_limit_usd numeric(12, 4);
alter table public.dfs_settings add column if not exists zernio_costs_at timestamptz;
alter table public.dfs_settings add column if not exists zernio_costs_error text;

-- ---------------------------------------------------------------------------------------------
-- 4. Fixed monthly bills
-- ---------------------------------------------------------------------------------------------

create table if not exists public.fixed_costs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  amount_usd numeric(10, 2) not null check (amount_usd >= 0 and amount_usd < 100000),
  starts_month date not null check (extract(day from starts_month) = 1),
  ends_month date check (ends_month is null or (extract(day from ends_month) = 1 and ends_month >= starts_month)),
  split text not null default 'none' check (split in ('none', 'even_active')),
  note text check (note is null or length(note) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.fixed_costs is
  'Monthly bills not tied to one client (hosting, database, email). split = even_active spreads the amount evenly over the clients that are onboarding or active.';

alter table public.fixed_costs enable row level security;

drop policy if exists "Admins read fixed costs" on public.fixed_costs;
create policy "Admins read fixed costs" on public.fixed_costs
  for select to authenticated using ((select private.has_role('{admin}')));
drop policy if exists "Admins add fixed costs" on public.fixed_costs;
create policy "Admins add fixed costs" on public.fixed_costs
  for insert to authenticated with check ((select private.has_role('{admin}')));
drop policy if exists "Admins change fixed costs" on public.fixed_costs;
create policy "Admins change fixed costs" on public.fixed_costs
  for update to authenticated
  using ((select private.has_role('{admin}')))
  with check ((select private.has_role('{admin}')));
drop policy if exists "Admins remove fixed costs" on public.fixed_costs;
create policy "Admins remove fixed costs" on public.fixed_costs
  for delete to authenticated using ((select private.has_role('{admin}')));

grant select, insert, update, delete on public.fixed_costs to authenticated;

-- Warnings already sent (one per kind, key and month).
create table if not exists public.cost_alerts (
  kind text not null,
  key text not null,
  month date not null,
  sent_at timestamptz not null default now(),
  primary key (kind, key, month)
);

alter table public.cost_alerts enable row level security;
-- No policies: only the service role (the hourly job) reads and writes it.

-- ---------------------------------------------------------------------------------------------
-- 5. Sums
-- ---------------------------------------------------------------------------------------------

-- Which page area a feature belongs to (DataForSEO and Claude feature names alike).
create or replace function private.cost_area(p_feature text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_feature is null then 'other'
    when p_feature like 'rankings.%' or p_feature like 'research.%' then 'rankings'
    when p_feature like 'ai_visibility.%' then 'ai_visibility'
    when p_feature like 'backlinks.%' or p_feature like 'ai_search.%' then 'backlinks'
    when p_feature like 'content.%' then 'content'
    when p_feature like 'reviews.%' then 'reviews'
    when p_feature like 'reports.%' then 'reports'
    when p_feature like 'website.%' or p_feature like 'onpage.%' then 'website'
    else 'other'
  end
$$;

-- The agency month as a time range.
create or replace function private.month_range(p_month date, out starts timestamptz, out ends timestamptz)
language sql
stable
set search_path = ''
as $$
  select (p_month::timestamp at time zone 'America/Phoenix'),
         ((p_month + interval '1 month')::timestamp at time zone 'America/Phoenix')
$$;

-- Spend per client for one month (client_ref null = shared). Free calls are left out.
create or replace function private.costs_by_client(p_month date)
returns table (client_ref uuid, dfs numeric, ai numeric, zernio numeric, links numeric, dfs_calls bigint, ai_calls bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with r as (select * from private.month_range(p_month)),
  d as (
    select c.client_ref, sum(c.cost_usd) usd, count(*) n
    from public.dfs_calls c, r
    where c.cost_usd > 0 and c.created_at >= r.starts and c.created_at < r.ends
    group by 1
  ),
  a as (
    select c.client_ref, sum(c.cost_usd) usd, count(*) n
    from public.ai_calls c, r
    where c.cost_usd > 0 and c.created_at >= r.starts and c.created_at < r.ends
    group by 1
  ),
  z as (
    select v.client_ref, sum(v.amount_usd) usd
    from public.vendor_costs v
    where v.vendor = 'zernio' and v.month = p_month
    group by 1
  ),
  l as (
    select s.client_id as client_ref, sum(s.cost_usd) usd
    from public.backlink_submissions s
    where s.cost_usd > 0
      and coalesce(s.submitted_on, (s.created_at at time zone 'America/Phoenix')::date) >= p_month
      and coalesce(s.submitted_on, (s.created_at at time zone 'America/Phoenix')::date) < (p_month + interval '1 month')::date
    group by 1
  ),
  k as (
    select d.client_ref from d union select a.client_ref from a
    union select z.client_ref from z union select l.client_ref from l
  )
  select k.client_ref,
         coalesce(d.usd, 0), coalesce(a.usd, 0), coalesce(z.usd, 0), coalesce(l.usd, 0),
         coalesce(d.n, 0), coalesce(a.n, 0)
  from k
  left join d on d.client_ref is not distinct from k.client_ref
  left join a on a.client_ref is not distinct from k.client_ref
  left join z on z.client_ref is not distinct from k.client_ref
  left join l on l.client_ref is not distinct from k.client_ref
$$;

revoke execute on function private.costs_by_client(date) from public, anon, authenticated;

-- Fixed bills for one month: everything, and the part split across active clients.
create or replace function private.fixed_for_month(p_month date, out total numeric, out split_total numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(f.amount_usd), 0),
         coalesce(sum(f.amount_usd) filter (where f.split = 'even_active'), 0)
  from public.fixed_costs f
  where f.starts_month <= p_month and (f.ends_month is null or f.ends_month >= p_month)
$$;

revoke execute on function private.fixed_for_month(date) from public, anon, authenticated;

-- The clients fixed bills are split across: onboarding or active, not being deleted (today's stage).
create or replace function private.cost_split_clients()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.clients c
  where c.delete_after is null and c.stage in ('onboarding', 'active')
$$;

revoke execute on function private.cost_split_clients() from public, anon, authenticated;

-- The Costs page for one month.
create or replace function public.costs_month(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_prev date := (date_trunc('month', p_month) - interval '1 month')::date;
  v_fixed record;
  v_active int;
  v_share numeric;
  v_rows jsonb;
  v_shared jsonb;
  v_totals jsonb;
  v_prev_totals jsonb;
  v_prev_fixed record;
begin
  if not (select private.has_role('{admin}')) then
    raise exception 'Only admins can see costs.' using errcode = '42501';
  end if;

  select * into v_fixed from private.fixed_for_month(v_month);
  select * into v_prev_fixed from private.fixed_for_month(v_prev);
  select count(*) into v_active from private.cost_split_clients();
  v_share := case when v_active > 0 then round(v_fixed.split_total / v_active, 4) else 0 end;

  with cur as (select * from private.costs_by_client(v_month) where client_ref is not null),
  prev as (select * from private.costs_by_client(v_prev) where client_ref is not null),
  ids as (
    select cur.client_ref id from cur
    union select c.id from public.clients c where c.delete_after is null
  ),
  rows as (
    select ids.id,
           coalesce(c.name, dc.name, 'Deleted client') as name,
           c.slug,
           c.id is null as deleted,
           c.stage::text as stage,
           coalesce(cur.dfs, 0) dfs, coalesce(cur.ai, 0) ai, coalesce(cur.zernio, 0) zernio,
           coalesce(cur.links, 0) links,
           case when ids.id in (select private.cost_split_clients()) then v_share else 0 end as fixed,
           coalesce(cur.dfs_calls, 0) + coalesce(cur.ai_calls, 0) as calls,
           coalesce(prev.dfs + prev.ai + prev.zernio + prev.links, 0) as prev_total
    from ids
    left join cur on cur.client_ref = ids.id
    left join prev on prev.client_ref = ids.id
    left join public.clients c on c.id = ids.id
    left join lateral (
      select d.name from public.deleted_clients d where d.client_id = ids.id order by d.requested_at desc limit 1
    ) dc on true
    where c.id is not null or cur.client_ref is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'name', name, 'slug', slug, 'deleted', deleted, 'stage', stage,
           'dfs', dfs, 'ai', ai, 'zernio', zernio, 'links', links, 'fixed', fixed,
           'total', dfs + ai + zernio + links + fixed, 'calls', calls, 'prevTotal', prev_total
         ) order by dfs + ai + zernio + links + fixed desc, name), '[]'::jsonb)
  into v_rows
  from rows;

  select jsonb_build_object(
           'dfs', coalesce(sum(dfs), 0), 'ai', coalesce(sum(ai), 0),
           'zernio', coalesce(sum(zernio), 0), 'links', coalesce(sum(links), 0))
  into v_shared
  from private.costs_by_client(v_month) where client_ref is null;

  select jsonb_build_object(
           'dfs', coalesce(sum(dfs), 0), 'ai', coalesce(sum(ai), 0),
           'zernio', coalesce(sum(zernio), 0), 'links', coalesce(sum(links), 0),
           'fixed', v_fixed.total,
           'total', coalesce(sum(dfs + ai + zernio + links), 0) + v_fixed.total)
  into v_totals
  from private.costs_by_client(v_month);

  select jsonb_build_object(
           'dfs', coalesce(sum(dfs), 0), 'ai', coalesce(sum(ai), 0),
           'zernio', coalesce(sum(zernio), 0), 'links', coalesce(sum(links), 0),
           'fixed', v_prev_fixed.total,
           'total', coalesce(sum(dfs + ai + zernio + links), 0) + v_prev_fixed.total)
  into v_prev_totals
  from private.costs_by_client(v_prev);

  return jsonb_build_object(
    'month', v_month,
    'clients', v_rows,
    'shared', v_shared,
    'fixed', jsonb_build_object(
      'total', v_fixed.total,
      'split', v_fixed.split_total,
      'notSplit', v_fixed.total - case when v_active > 0 then v_fixed.split_total else 0 end,
      'activeClients', v_active,
      'perClient', v_share),
    'totals', v_totals,
    'prevTotals', v_prev_totals
  );
end;
$$;

revoke execute on function public.costs_month(date) from public, anon;
grant execute on function public.costs_month(date) to authenticated;

-- Totals for the last p_months months (oldest first), for the history bars.
create or replace function public.costs_history(p_months int default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now date := date_trunc('month', now() at time zone 'America/Phoenix')::date;
  v_out jsonb := '[]'::jsonb;
  v_m date;
  v_fixed record;
  v_row jsonb;
begin
  if not (select private.has_role('{admin}')) then
    raise exception 'Only admins can see costs.' using errcode = '42501';
  end if;
  for i in reverse least(greatest(p_months, 1), 24) - 1 .. 0 loop
    v_m := (v_now - make_interval(months => i))::date;
    select * into v_fixed from private.fixed_for_month(v_m);
    select jsonb_build_object(
             'month', v_m,
             'dfs', coalesce(sum(dfs), 0), 'ai', coalesce(sum(ai), 0),
             'zernio', coalesce(sum(zernio), 0), 'links', coalesce(sum(links), 0),
             'fixed', v_fixed.total)
    into v_row
    from private.costs_by_client(v_m);
    v_out := v_out || jsonb_build_array(v_row);
  end loop;
  return v_out;
end;
$$;

revoke execute on function public.costs_history(int) from public, anon;
grant execute on function public.costs_history(int) to authenticated;

-- One client, one month: by area, Zernio, paid links, accounts, top runs and the call log.
create or replace function public.costs_client_month(p_client uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_starts timestamptz;
  v_ends timestamptz;
  v_client jsonb;
  v_totals jsonb;
  v_hist jsonb;
  v_areas jsonb;
  v_zernio jsonb;
  v_links jsonb;
  v_accounts jsonb;
  v_runs jsonb;
  v_calls jsonb;
  v_fixed numeric := 0;
  v_fixed_rec record;
  v_active int;
begin
  if not (select private.has_role('{admin}')) then
    raise exception 'Only admins can see costs.' using errcode = '42501';
  end if;
  select starts, ends into v_starts, v_ends from private.month_range(v_month);

  select jsonb_build_object('id', p_client, 'name', coalesce(c.name, dc.name, 'Deleted client'),
                            'slug', c.slug, 'deleted', c.id is null, 'stage', c.stage)
  into v_client
  from (select p_client id) x
  left join public.clients c on c.id = x.id
  left join lateral (
    select d.name from public.deleted_clients d where d.client_id = x.id order by d.requested_at desc limit 1
  ) dc on true;

  select * into v_fixed_rec from private.fixed_for_month(v_month);
  select count(*) into v_active from private.cost_split_clients();
  if v_active > 0 and p_client in (select private.cost_split_clients()) then
    v_fixed := round(v_fixed_rec.split_total / v_active, 4);
  end if;

  select jsonb_build_object('dfs', coalesce(b.dfs, 0), 'ai', coalesce(b.ai, 0),
                            'zernio', coalesce(b.zernio, 0), 'links', coalesce(b.links, 0),
                            'fixed', v_fixed,
                            'total', coalesce(b.dfs + b.ai + b.zernio + b.links, 0) + v_fixed)
  into v_totals
  from (select 1) one
  left join private.costs_by_client(v_month) b on b.client_ref = p_client;

  -- The 3 months before, without fixed bills (for "usual" spend).
  select jsonb_agg(jsonb_build_object('month', m, 'total', coalesce(t, 0)) order by m)
  into v_hist
  from (
    select m, (select b.dfs + b.ai + b.zernio + b.links from private.costs_by_client(m) b where b.client_ref = p_client) t
    from (select (v_month - make_interval(months => g))::date m from generate_series(1, 3) g) mm
  ) h;

  with x as (
    select private.cost_area(c.feature) area, c.cost_usd dfs, 0::numeric ai
    from public.dfs_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
    union all
    select private.cost_area(c.feature), 0, c.cost_usd
    from public.ai_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
  )
  select coalesce(jsonb_agg(jsonb_build_object('area', area, 'dfs', dfs, 'ai', ai, 'calls', n)
                            order by dfs + ai desc), '[]'::jsonb)
  into v_areas
  from (select area, sum(dfs) dfs, sum(ai) ai, count(*) n from x group by area) g;

  select coalesce(jsonb_agg(jsonb_build_object('product', v.product, 'usd', v.amount_usd) order by v.amount_usd desc), '[]'::jsonb)
  into v_zernio
  from public.vendor_costs v
  where v.vendor = 'zernio' and v.month = v_month and v.client_ref = p_client;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'usd', s.cost_usd, 'note', s.cost_note, 'url', s.listing_url,
           'on', coalesce(s.submitted_on, (s.created_at at time zone 'America/Phoenix')::date))
           order by s.created_at desc), '[]'::jsonb)
  into v_links
  from public.backlink_submissions s
  where s.client_id = p_client and s.cost_usd > 0
    and coalesce(s.submitted_on, (s.created_at at time zone 'America/Phoenix')::date) >= v_month
    and coalesce(s.submitted_on, (s.created_at at time zone 'America/Phoenix')::date) < (v_month + interval '1 month')::date;

  -- Zernio accounts and the days each was connected this month (UTC days, as Zernio bills).
  select coalesce(jsonb_agg(jsonb_build_object(
           'platform', a.platform, 'name', coalesce(a.display_name, a.username, a.location_name),
           'status', a.status, 'days', greatest(0,
             (least(coalesce(a.removed_at, now()), v_month::timestamptz + interval '1 month')::date
              - greatest(coalesce(a.connected_at, a.created_at), v_month::timestamptz)::date) + 1))
           order by a.platform), '[]'::jsonb)
  into v_accounts
  from public.social_accounts a
  where a.client_id = p_client
    and coalesce(a.connected_at, a.created_at) < v_month::timestamptz + interval '1 month'
    and (a.removed_at is null or a.removed_at >= v_month::timestamptz);

  -- The most expensive runs (DataForSEO and Claude together, grouped by run).
  with x as (
    select c.ref, c.feature, c.cost_usd, c.created_at from public.dfs_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends and c.ref is not null
    union all
    select c.ref, c.feature, c.cost_usd, c.created_at from public.ai_calls c
    where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends and c.ref is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object('ref', ref, 'feature', feature, 'area', private.cost_area(feature),
                            'usd', usd, 'calls', n, 'at', at) order by usd desc), '[]'::jsonb)
  into v_runs
  from (
    select ref, min(feature) feature, sum(cost_usd) usd, count(*) n, min(created_at) at
    from x group by ref order by sum(cost_usd) desc limit 10
  ) t;

  -- The latest 200 paid calls.
  select coalesce(jsonb_agg(jsonb_build_object('source', source, 'at', at, 'feature', feature,
                            'detail', detail, 'usd', usd) order by at desc), '[]'::jsonb)
  into v_calls
  from (
    select * from (
      select 'dataforseo' source, c.created_at at, c.feature, c.endpoint detail, c.cost_usd usd
      from public.dfs_calls c
      where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
      union all
      select 'claude', c.created_at, c.feature, c.model, c.cost_usd
      from public.ai_calls c
      where c.client_ref = p_client and c.cost_usd > 0 and c.created_at >= v_starts and c.created_at < v_ends
    ) u order by at desc limit 200
  ) l;

  return jsonb_build_object(
    'month', v_month, 'client', v_client, 'totals', v_totals, 'history', coalesce(v_hist, '[]'::jsonb),
    'areas', v_areas, 'zernio', v_zernio, 'links', v_links, 'accounts', v_accounts,
    'runs', v_runs, 'calls', v_calls, 'fixedPerClient', v_fixed);
end;
$$;

revoke execute on function public.costs_client_month(uuid, date) from public, anon;
grant execute on function public.costs_client_month(uuid, date) to authenticated;

-- This month's paid spend per client (cheap), for the "Cost this month" line on the Overview.
create or replace function public.costs_client_total(p_client uuid, p_month date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case when (select private.has_role('{admin}')) then
    coalesce((select b.dfs + b.ai + b.zernio + b.links
              from private.costs_by_client(date_trunc('month', p_month)::date) b
              where b.client_ref = p_client), 0)
  end
$$;

revoke execute on function public.costs_client_total(uuid, date) from public, anon;
grant execute on function public.costs_client_total(uuid, date) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 6. The daily job (service role)
-- ---------------------------------------------------------------------------------------------

-- Replace one month of Zernio costs and store the team-wide read-out.
-- p_rows: [{"client": "<externalId or null>", "product": "accounts", "usd": 12.5}, ...]
create or replace function public.zernio_costs_store(p_month date, p_rows jsonb, p_snapshot jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  delete from public.vendor_costs where vendor = 'zernio' and month = p_month;

  insert into public.vendor_costs (vendor, month, client_ref, product, amount_usd)
  select 'zernio', p_month,
         -- Only ids that are (or were) our clients; anything else counts as unattributed.
         case when r.client ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   and (exists (select 1 from public.clients c where c.id = r.client::uuid)
                        or exists (select 1 from public.deleted_clients d where d.client_id = r.client::uuid))
              then r.client::uuid end,
         left(coalesce(nullif(btrim(r.product), ''), 'other'), 40),
         sum(r.usd)
  from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as r(client text, product text, usd numeric)
  where r.usd is not null and r.usd <> 0
  group by 3, 4;
  get diagnostics v_n = row_count;

  update public.dfs_settings
  set zernio_accounts = (p_snapshot ->> 'accounts')::int,
      zernio_month_usd = (p_snapshot ->> 'monthUsd')::numeric,
      zernio_credit_usd = (p_snapshot ->> 'creditUsd')::numeric,
      zernio_x_spend_usd = (p_snapshot ->> 'xSpendUsd')::numeric,
      zernio_x_limit_usd = (p_snapshot ->> 'xLimitUsd')::numeric,
      zernio_costs_at = now(),
      zernio_costs_error = null
  where id;
  return v_n;
end;
$$;

revoke execute on function public.zernio_costs_store(date, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.zernio_costs_store(date, jsonb, jsonb) to service_role;

create or replace function public.zernio_costs_failed(p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.dfs_settings set zernio_costs_error = left(p_error, 500) where id;
$$;

revoke execute on function public.zernio_costs_failed(text) from public, anon, authenticated;
grant execute on function public.zernio_costs_failed(text) to service_role;

-- Spending warnings for admins, at most once per kind, key and month.
--  cost_spike: a client's month so far is over $5 and more than twice its 3-month average.
--  cost_x_spend: Zernio reports money spent on X this period.
--  cost_over_budget: at the current pace, DataForSEO or Claude ends the month over its budget.
create or replace function public.cost_alerts_run()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'America/Phoenix')::date;
  v_day numeric := extract(epoch from (now() - (select starts from private.month_range(v_month)))) / 86400;
  v_days numeric := extract(day from (v_month + interval '1 month' - interval '1 day'));
  v_sent int := 0;
  v_set record;
  r record;
begin
  -- Client spikes.
  for r in
    select b.client_ref, b.dfs + b.ai + b.zernio + b.links as total
    from private.costs_by_client(v_month) b
    join public.clients c on c.id = b.client_ref
    where c.delete_after is null
  loop
    if r.total > 5 and r.total > 2 * coalesce((
         select avg(coalesce((select p.dfs + p.ai + p.zernio + p.links
                              from private.costs_by_client((v_month - make_interval(months => g))::date) p
                              where p.client_ref = r.client_ref), 0))
         from generate_series(1, 3) g), 0)
       and (select count(*) from generate_series(1, 3) g
            where exists (select 1 from private.costs_by_client((v_month - make_interval(months => g))::date) p
                          where p.client_ref = r.client_ref)) > 0 then
      insert into public.cost_alerts (kind, key, month) values ('cost_spike', r.client_ref::text, v_month)
      on conflict do nothing;
      if found then
        insert into public.notifications (recipient_id, kind, client_id)
        select m.id, 'cost_spike', r.client_ref from public.team_members m
        where m.role = 'admin' and m.status = 'active';
        v_sent := v_sent + 1;
      end if;
    end if;
  end loop;

  select * into v_set from public.dfs_settings where id;

  if coalesce(v_set.zernio_x_spend_usd, 0) > 0 then
    insert into public.cost_alerts (kind, key, month) values ('cost_x_spend', 'x', v_month)
    on conflict do nothing;
    if found then
      insert into public.notifications (recipient_id, kind)
      select m.id, 'cost_x_spend' from public.team_members m where m.role = 'admin' and m.status = 'active';
      v_sent := v_sent + 1;
    end if;
  end if;

  -- Pace check only after the first 3 days, so one early run doesn't look like a trend.
  if v_day >= 3 then
    for r in
      select 'dataforseo' as key, sum(b.dfs) as spent, v_set.monthly_budget_usd as budget
      from private.costs_by_client(v_month) b
      union all
      select 'claude', sum(b.ai), v_set.ai_monthly_budget_usd from private.costs_by_client(v_month) b
    loop
      if coalesce(r.budget, 0) > 0 and coalesce(r.spent, 0) / v_day * v_days > r.budget then
        insert into public.cost_alerts (kind, key, month) values ('cost_over_budget', r.key, v_month)
        on conflict do nothing;
        if found then
          insert into public.notifications (recipient_id, kind)
          select m.id, 'cost_over_budget' from public.team_members m where m.role = 'admin' and m.status = 'active';
          v_sent := v_sent + 1;
        end if;
      end if;
    end loop;
  end if;

  delete from public.cost_alerts where month < v_month - interval '12 months';
  return v_sent;
end;
$$;

revoke execute on function public.cost_alerts_run() from public, anon, authenticated;
grant execute on function public.cost_alerts_run() to service_role;
