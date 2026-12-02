-- 0072 · WordPress Connector: SEO edits with history and Undo (docs/plans/wp-connector/05-seo-adapters.md)
-- Every change Shockwave sends to a connector site is a row: pending while it is sent, then
-- applied, failed or conflict (the site's values changed since we last read them). Undo sends
-- the stored "before" values as a new change linked to the original.
--
-- The team starts a change (start_wp_seo_change / start_wp_seo_revert, which check the role and
-- client); the server sends it with the site's secret and records the answer
-- (finish_wp_change, service role only).

create table public.wp_changes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  connection_id uuid not null references public.wp_connections (id) on delete cascade,
  wp_id bigint not null check (wp_id > 0),
  kind text not null default 'seo' check (kind in ('seo', 'post', 'redirect', 'schema')),
  fields jsonb not null check (jsonb_typeof(fields) = 'object' and octet_length(fields::text) <= 20000),
  expect jsonb check (expect is null or (jsonb_typeof(expect) = 'object' and octet_length(expect::text) <= 20000)),
  before jsonb check (before is null or octet_length(before::text) <= 20000),
  after jsonb check (after is null or octet_length(after::text) <= 20000),
  status text not null default 'pending' check (status in ('pending', 'applied', 'failed', 'conflict')),
  error text check (error is null or char_length(error) <= 1000),
  actor_id uuid references public.team_members (id) on delete set null,
  reverts_change_id uuid references public.wp_changes (id) on delete set null,
  reverted_by_change_id uuid references public.wp_changes (id) on delete set null,
  created_at timestamptz not null default now(),
  applied_at timestamptz
);
comment on table public.wp_changes is
  'Changes Shockwave made (or tried to make) on LeadMaker Connector sites, with before/after values for Undo.';

create index wp_changes_page_idx on public.wp_changes (connection_id, wp_id, created_at desc);
create index wp_changes_client_idx on public.wp_changes (client_id, created_at desc);
create index wp_changes_actor_idx on public.wp_changes (actor_id);
create index wp_changes_reverts_idx on public.wp_changes (reverts_change_id);
create index wp_changes_reverted_by_idx on public.wp_changes (reverted_by_change_id);

alter table public.wp_changes enable row level security;

create policy "Team sees changes on sites of clients they can see"
  on public.wp_changes for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));

revoke all on public.wp_changes from anon;
revoke insert, update, delete on public.wp_changes from authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Admins, account managers and writers may edit a client's website SEO (writers: clients in their tasks).
create or replace function private.require_website_editor(p_client_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('{admin,manager,writer}') or not private.can_see_client(p_client_id) then
    raise exception 'Only admins, account managers and writers can edit website SEO.' using errcode = '42501';
  end if;
end;
$$;

-- The SEO fields of a wp_pages row, in the plugin's field names.
create or replace function private.wp_page_seo(p public.wp_pages)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'title', coalesce(p.seo_title, ''),
    'description', coalesce(p.seo_description, ''),
    'focus_keyword', coalesce(p.focus_keyword, ''),
    'canonical', coalesce(p.canonical, ''),
    'noindex', p.noindex
  )
$$;

-- A new pending change on a live page. p_expect: what the site should still hold (null: overwrite).
create or replace function private.wp_new_change(
  c public.wp_connections, p_wp_id bigint, p_fields jsonb, p_expect jsonb, p_reverts uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (
    select 1 from public.wp_changes
    where connection_id = c.id and wp_id = p_wp_id and status = 'pending' and created_at > now() - interval '2 minutes'
  ) then
    raise exception 'A change to this page is still being sent. Try again in a moment.' using errcode = 'P0001';
  end if;
  insert into public.wp_changes (client_id, connection_id, wp_id, kind, fields, expect, actor_id, reverts_change_id)
  values (c.client_id, c.id, p_wp_id, 'seo', p_fields, p_expect, (select auth.uid()), p_reverts)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Team functions
-- ---------------------------------------------------------------------------

-- Starts an SEO change on one page. p_fields: {title?, description?, focus_keyword?, canonical?,
-- noindex?} (the server checks the values). Unless p_overwrite, the site must still hold the
-- values we last synced for those fields. Returns {id, expect}.
create or replace function public.start_wp_seo_change(
  p_connection_id uuid, p_wp_id bigint, p_fields jsonb, p_overwrite boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.wp_connections;
  p public.wp_pages;
  v_keys text[];
  v_expect jsonb;
  v_id uuid;
begin
  select * into c from public.wp_connections where id = p_connection_id;
  if not found or c.status = 'removed' then raise exception 'Unknown site.' using errcode = 'P0001'; end if;
  perform private.require_website_editor(c.client_id);

  select * into p from public.wp_pages where connection_id = c.id and wp_id = p_wp_id and deleted_at is null;
  if not found then raise exception 'Unknown page. Sync the site and try again.' using errcode = 'P0001'; end if;

  if jsonb_typeof(p_fields) <> 'object' then raise exception 'Nothing to change.' using errcode = '22023'; end if;
  select array_agg(k) into v_keys from jsonb_object_keys(p_fields) k;
  if v_keys is null or not v_keys <@ array['title', 'description', 'focus_keyword', 'canonical', 'noindex'] then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;

  if not coalesce(p_overwrite, false) then
    select jsonb_object_agg(e.key, e.value) into v_expect
    from jsonb_each(private.wp_page_seo(p)) e where e.key = any (v_keys);
  end if;

  v_id := private.wp_new_change(c, p_wp_id, p_fields, v_expect, null);
  return jsonb_build_object('id', v_id, 'expect', v_expect);
end;
$$;

-- Undo: sends the original change's "before" values, expecting its "after" values to still be
-- there. Returns {id, fields, expect}.
create or replace function public.start_wp_seo_revert(p_change_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.wp_changes;
  c public.wp_connections;
  v_fields jsonb;
  v_expect jsonb;
  v_id uuid;
begin
  select * into o from public.wp_changes where id = p_change_id;
  if not found then raise exception 'Unknown change.' using errcode = 'P0001'; end if;
  select * into c from public.wp_connections where id = o.connection_id;
  if not found or c.status = 'removed' then raise exception 'Unknown site.' using errcode = 'P0001'; end if;
  perform private.require_website_editor(c.client_id);
  if o.kind <> 'seo' or o.status <> 'applied' or o.before is null or o.after is null then
    raise exception 'Only applied SEO changes can be undone.' using errcode = 'P0001';
  end if;
  if o.reverted_by_change_id is not null then
    raise exception 'This change was already undone.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.wp_pages where connection_id = c.id and wp_id = o.wp_id and deleted_at is null) then
    raise exception 'The page is gone from the site.' using errcode = 'P0001';
  end if;

  -- Text fields: the plugin reports an empty field as null; sending '' clears it again.
  select jsonb_object_agg(k,
           case when k = 'noindex' then to_jsonb(coalesce((o.before ->> k)::boolean, false))
                else to_jsonb(coalesce(o.before ->> k, '')) end),
         jsonb_object_agg(k,
           case when k = 'noindex' then to_jsonb(coalesce((o.after ->> k)::boolean, false))
                else to_jsonb(coalesce(o.after ->> k, '')) end)
    into v_fields, v_expect
  from jsonb_object_keys(o.fields) k;

  v_id := private.wp_new_change(c, o.wp_id, v_fields, v_expect, o.id);
  return jsonb_build_object('id', v_id, 'fields', v_fields, 'expect', v_expect);
end;
$$;

-- ---------------------------------------------------------------------------
-- Server function
-- ---------------------------------------------------------------------------

-- Records the site's answer. applied: p_after holds the new values (stored on wp_pages).
-- conflict: p_after holds the site's current values (stored too, so the team sees them).
create or replace function public.finish_wp_change(
  p_id uuid, p_status text, p_before jsonb, p_after jsonb, p_error text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ch public.wp_changes;
  c public.wp_connections;
  p public.wp_pages;
begin
  if p_status not in ('applied', 'failed', 'conflict') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  update public.wp_changes
  set status = p_status,
      before = coalesce(p_before, before),
      after = case when p_status = 'applied' then p_after else after end,
      error = left(nullif(p_error, ''), 1000),
      applied_at = case when p_status = 'applied' then now() end
  where id = p_id and status = 'pending'
  returning * into ch;
  if not found then return; end if;

  if p_status in ('applied', 'conflict') and jsonb_typeof(p_after) = 'object' then
    update public.wp_pages set
      seo_title = left(nullif(p_after ->> 'title', ''), 600),
      seo_description = left(nullif(p_after ->> 'description', ''), 1000),
      focus_keyword = left(nullif(p_after ->> 'focus_keyword', ''), 200),
      canonical = left(nullif(p_after ->> 'canonical', ''), 1000),
      noindex = coalesce((p_after ->> 'noindex')::boolean, false),
      nofollow = coalesce((p_after ->> 'nofollow')::boolean, nofollow),
      seo_template = coalesce((p_after ->> 'template')::boolean, false)
    where connection_id = ch.connection_id and wp_id = ch.wp_id
    returning * into p;
  end if;

  if p_status = 'applied' then
    if ch.reverts_change_id is not null then
      update public.wp_changes set reverted_by_change_id = ch.id where id = ch.reverts_change_id;
    end if;
    select * into c from public.wp_connections where id = ch.connection_id;
    if p.wp_id is null then
      select * into p from public.wp_pages where connection_id = ch.connection_id and wp_id = ch.wp_id;
    end if;
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (
      ch.actor_id, ch.client_id,
      case when ch.reverts_change_id is null then 'website.seo_updated' else 'website.seo_reverted' end,
      jsonb_build_object(
        'site', private.wp_host(c.home_url),
        'page', left(coalesce(p.title, ''), 200),
        'url', p.url,
        'fields', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(ch.fields) k),
        'change_id', ch.id
      )
    );
  end if;
end;
$$;

-- Changes left pending by a crashed request become failed (called from the 5-minute cron).
create or replace function public.expire_wp_changes()
returns integer
language sql
security definer
set search_path = ''
as $$
  with x as (
    update public.wp_changes set status = 'failed', error = 'The site didn''t answer in time.'
    where status = 'pending' and created_at < now() - interval '10 minutes'
    returning 1
  )
  select count(*)::integer from x
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.finish_wp_change(uuid, text, jsonb, jsonb, text)', 'public.expire_wp_changes()',
    'private.wp_new_change(public.wp_connections, bigint, jsonb, jsonb, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.finish_wp_change(uuid, text, jsonb, jsonb, text)', 'public.expire_wp_changes()'
  ] loop
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array[
    'public.start_wp_seo_change(uuid, bigint, jsonb, boolean)', 'public.start_wp_seo_revert(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
