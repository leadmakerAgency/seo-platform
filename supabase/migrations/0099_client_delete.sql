-- 0099 · Deleting a client (docs/plans/client-delete.md)
--
-- Delete client (admins) marks the client "being deleted": hidden from everyone but admins, stage
-- Churned (so every queue skips it), queued review requests cancelled. For 7 days an admin can
-- Restore it. Then the purge (the app, from the hourly zernio-sync job, or at once for "Delete
-- now") removes the Zernio profile, tells the WordPress plugin to disconnect, deletes the files
-- and finally calls delete_client, which removes the Vault secrets, the tasks that belong only
-- to this client and the client row (73 tables cascade). deleted_clients keeps a short record.

-- ── The client column ───────────────────────────────────────────────────────

alter table public.clients add column delete_after timestamptz;
comment on column public.clients.delete_after is
  'Set while the client is being deleted: the purge runs from this time. Null for a normal client.';
create index clients_delete_after_idx on public.clients (delete_after) where delete_after is not null;

-- ── The record that stays ───────────────────────────────────────────────────

create table public.deleted_clients (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  name text not null,
  slug text not null,
  website text,
  previous_stage public.client_stage not null,
  status text not null default 'pending'
    check (status in ('pending', 'restored', 'purging', 'failed', 'deleted')),
  requested_by uuid references public.team_members (id) on delete set null,
  requested_at timestamptz not null default now(),
  delete_after timestamptz not null,
  restored_by uuid references public.team_members (id) on delete set null,
  restored_at timestamptz,
  summary jsonb not null default '{}' check (octet_length(summary::text) <= 20000),
  cancelled jsonb not null default '{}' check (octet_length(cancelled::text) <= 20000),
  kept_files text[] not null default '{}',
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 2000),
  deleted_at timestamptz
);
comment on table public.deleted_clients is
  'One row per Delete client request: who, when, what it held, and how the purge went.';
create unique index deleted_clients_open_idx on public.deleted_clients (client_id)
  where status in ('pending', 'purging', 'failed');
create index deleted_clients_due_idx on public.deleted_clients (delete_after)
  where status in ('pending', 'purging', 'failed');
create index deleted_clients_requested_by_idx on public.deleted_clients (requested_by);
create index deleted_clients_restored_by_idx on public.deleted_clients (restored_by);

alter table public.deleted_clients enable row level security;
revoke all on public.deleted_clients from anon;
create policy "Admins can see deleted clients" on public.deleted_clients
  for select to authenticated using ((select private.has_role('{admin}')));

-- ── Hiding a client that is being deleted ──────────────────────────────────

drop policy "See clients you are allowed to see" on public.clients;
create policy "See clients you are allowed to see" on public.clients
  for select to authenticated
  using (private.can_see_client(id) and (delete_after is null or (select private.has_role('{admin}'))));

-- No edits while it's being deleted (Restore first); the functions below bypass this.
drop policy "Admins and managers can update clients" on public.clients;
create policy "Admins and managers can update clients" on public.clients
  for update to authenticated
  using ((select private.has_role('{admin,manager}')) and delete_after is null)
  with check ((select private.has_role('{admin,manager}')));

create or replace function public.client_health_counts()
returns table (health public.client_health, total bigint)
language sql
stable
set search_path = ''
as $$
  select c.health, count(*)::bigint
  from public.clients c
  where c.delete_after is null
  group by c.health
$$;

-- ── Work that blocks a delete ──────────────────────────────────────────────

create or replace function private.client_busy(p_client_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when exists (select 1 from public.rank_runs where client_id = p_client_id and status::text in ('queued', 'running'))
      then 'a ranking check' end,
    case when exists (select 1 from public.rank_scans where client_id = p_client_id and status::text in ('queued', 'running'))
      then 'a ranking scan' end,
    case when exists (select 1 from public.keyword_research_runs where client_id = p_client_id and status::text in ('queued', 'running'))
      then 'keyword research' end,
    case when exists (select 1 from public.aiv_runs where client_id = p_client_id and status::text in ('queued', 'running'))
      then 'an AI visibility check' end,
    case when exists (select 1 from public.ai_search_runs where client_id = p_client_id and status::text in ('queued', 'running'))
      then 'an AI backlink search' end,
    case when exists (select 1 from public.backlink_runs where client_id = p_client_id and status::text in ('queued', 'running'))
      then 'a backlink search' end,
    case when exists (select 1 from public.backlink_strength_checks where client_id = p_client_id and status::text = 'running')
      then 'a site strength check' end,
    case when exists (select 1 from public.content_articles where client_id = p_client_id and status::text = 'publishing')
      then 'an article being published' end,
    case when exists (select 1 from public.content_posts where client_id = p_client_id and status::text = 'publishing')
      then 'a post being published' end,
    case when exists (select 1 from public.wp_changes where client_id = p_client_id and status = 'pending')
      then 'a website change waiting to be applied' end,
    case when exists (select 1 from public.client_reports where client_id = p_client_id and status::text in ('generating', 'sending'))
      then 'a monthly report being made or sent' end
  ], null)
$$;
revoke execute on function private.client_busy(uuid) from public, anon, authenticated;

-- ── The summary shown in the dialog ────────────────────────────────────────

create or replace function public.client_delete_preview(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.clients;
begin
  if not private.has_role('{admin}') then
    raise exception 'Only admins can delete clients.' using errcode = '42501';
  end if;
  select * into c from public.clients where id = p_client_id;
  if not found then raise exception 'Unknown client.' using errcode = 'P0001'; end if;

  return jsonb_build_object(
    'name', c.name,
    'deleteAfter', c.delete_after,
    'counts', jsonb_build_object(
      'keywords', (select count(*) from public.keywords where client_id = c.id),
      'rankChecks', (select count(*) from public.rank_checks where client_id = c.id),
      'aiRuns', (select count(*) from public.aiv_runs where client_id = c.id),
      'backlinks', (select count(*) from public.backlink_opportunities where client_id = c.id),
      'articles', (select count(*) from public.content_articles where client_id = c.id),
      'posts', (select count(*) from public.content_posts where client_id = c.id),
      'reviews', (select count(*) from public.reviews where client_id = c.id),
      'reports', (select count(*) from public.client_reports where client_id = c.id),
      'requests', (select count(*) from public.client_requests where client_id = c.id),
      'workItems', (select count(*) from public.work_items where client_id = c.id),
      'files', (select count(*) from public.content_media where client_id = c.id)
        + (select count(*) from public.client_request_files where client_id = c.id)
        + (select count(*) from public.client_reports where client_id = c.id and pdf_path is not null),
      'tasksOnlyHere', (
        select count(*) from public.task_clients tc
        where tc.client_id = c.id
          and not exists (select 1 from public.task_clients o where o.task_id = tc.task_id and o.client_id <> c.id)
      ),
      'tasksShared', (
        select count(*) from public.task_clients tc
        where tc.client_id = c.id
          and exists (select 1 from public.task_clients o where o.task_id = tc.task_id and o.client_id <> c.id)
      )
    ),
    'running', to_jsonb(private.client_busy(c.id)),
    'scheduled', jsonb_build_object(
      'posts', (select count(*) from public.content_posts where client_id = c.id and status = 'scheduled'),
      'articles', (select count(*) from public.content_articles where client_id = c.id and status = 'scheduled'),
      'reviewRequests', (select count(*) from public.review_requests where client_id = c.id and status = 'queued')
    ),
    'outside', jsonb_build_object(
      'zernio', exists (select 1 from public.zernio_profiles where client_id = c.id),
      'zernioAccounts', (select count(*) from public.social_accounts where client_id = c.id and status <> 'removed'),
      'wpSites', coalesce((
        select jsonb_agg(private.wp_host(w.home_url) order by w.created_at)
        from public.wp_connections w where w.client_id = c.id and w.status <> 'removed'
      ), '[]'::jsonb),
      'gitRepos', coalesce((
        select jsonb_agg(g.owner || '/' || g.repo order by g.created_at)
        from public.git_connections g where g.client_id = c.id and g.status <> 'removed'
      ), '[]'::jsonb),
      'zernioArticles', (
        select count(*) from public.content_articles
        where client_id = c.id and wp_article_id is not null and body_html like '%/content-inline/%'
      )
    )
  );
end;
$$;
revoke execute on function public.client_delete_preview(uuid) from public, anon;
grant execute on function public.client_delete_preview(uuid) to authenticated;

-- ── Delete client ──────────────────────────────────────────────────────────

create or replace function public.request_client_delete(p_client_id uuid, p_name text, p_now boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.clients;
  v_busy text[];
  v_after timestamptz;
  v_id uuid;
  v_summary jsonb;
begin
  if not private.has_role('{admin}') then
    raise exception 'Only admins can delete clients.' using errcode = '42501';
  end if;
  select * into c from public.clients where id = p_client_id for update;
  if not found then raise exception 'Unknown client.' using errcode = 'P0001'; end if;
  if c.delete_after is not null then
    raise exception 'This client is already being deleted.' using errcode = 'P0001';
  end if;
  if lower(btrim(coalesce(p_name, ''))) <> lower(btrim(c.name)) then
    raise exception 'Type the client''s name exactly to confirm.' using errcode = 'P0001';
  end if;
  v_busy := private.client_busy(c.id);
  if cardinality(v_busy) > 0 then
    raise exception 'Wait for this to finish first: %.', array_to_string(v_busy, ', ') using errcode = 'P0001';
  end if;

  v_summary := public.client_delete_preview(c.id);
  v_after := case when p_now then now() else now() + interval '7 days' end;

  insert into public.deleted_clients
    (client_id, name, slug, website, previous_stage, requested_by, delete_after, summary)
  values
    (c.id, c.name, c.slug, c.website, c.stage, (select auth.uid()), v_after,
     jsonb_build_object('counts', v_summary -> 'counts', 'outside', v_summary -> 'outside'))
  returning id into v_id;

  update public.clients set delete_after = v_after, stage = 'churned' where id = c.id;

  update public.review_requests
  set status = 'cancelled', stopped_at = now(), updated_at = now()
  where client_id = c.id and status = 'queued';

  insert into public.activity_log (actor_id, client_id, action, meta)
  values ((select auth.uid()), c.id, 'client.delete_requested',
          jsonb_build_object('name', c.name, 'delete_after', v_after, 'now', p_now));

  insert into public.notifications (recipient_id, kind, actor_id, client_id)
  select m.id, 'client_deleting', (select auth.uid()), c.id
  from public.team_members m
  where m.role = 'admin' and m.status = 'active' and m.id is distinct from (select auth.uid());

  return jsonb_build_object('id', v_id, 'deleteAfter', v_after);
end;
$$;
revoke execute on function public.request_client_delete(uuid, text, boolean) from public, anon;
grant execute on function public.request_client_delete(uuid, text, boolean) to authenticated;

-- ── Restore (within the 7 days) ────────────────────────────────────────────

create or replace function public.restore_client(p_client_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.deleted_clients;
begin
  if not private.has_role('{admin}') then
    raise exception 'Only admins can restore clients.' using errcode = '42501';
  end if;
  select * into r from public.deleted_clients
  where client_id = p_client_id and status in ('pending', 'purging', 'failed')
  for update;
  if not found then raise exception 'This client isn''t being deleted.' using errcode = 'P0001'; end if;
  if r.status <> 'pending' or r.delete_after <= now() then
    raise exception 'It''s too late to restore this client: the delete has started.' using errcode = 'P0001';
  end if;

  update public.clients set delete_after = null, stage = r.previous_stage where id = p_client_id;
  update public.deleted_clients
  set status = 'restored', restored_by = (select auth.uid()), restored_at = now()
  where id = r.id;
  delete from public.notifications where client_id = p_client_id and kind = 'client_deleting';
  insert into public.activity_log (actor_id, client_id, action, meta)
  values ((select auth.uid()), p_client_id, 'client.restored', jsonb_build_object('name', r.name));
end;
$$;
revoke execute on function public.restore_client(uuid) from public, anon;
grant execute on function public.restore_client(uuid) to authenticated;

-- ── The purge (service role only) ──────────────────────────────────────────

-- Due requests: pending past their time; failed ones again after 20 hours; purges that stopped
-- responding after an hour. p_id claims one request only (Delete now).
create or replace function public.client_purge_claim(p_limit integer default 2, p_id uuid default null)
returns setof public.deleted_clients
language sql
security definer
set search_path = ''
as $$
  update public.deleted_clients d
  set status = 'purging', attempts = d.attempts + 1, last_attempt_at = now()
  where d.id in (
    select x.id from public.deleted_clients x
    where (p_id is null or x.id = p_id)
      and (
        (x.status = 'pending' and x.delete_after <= now())
        or (x.status = 'failed' and x.last_attempt_at < now() - interval '20 hours')
        or (x.status = 'purging' and x.last_attempt_at < now() - interval '1 hour')
      )
    order by x.delete_after
    limit greatest(1, least(coalesce(p_limit, 2), 10))
    for update skip locked
  )
  returning d.*
$$;
revoke execute on function public.client_purge_claim(integer, uuid) from public, anon, authenticated;
grant execute on function public.client_purge_claim(integer, uuid) to service_role;

-- Every stored file of the client, and whether it must stay: images inside an article sent to
-- WordPress through Zernio load from our public URL, so deleting them would break the live page.
create or replace function public.client_storage_paths(p_client_id uuid)
returns table (bucket text, path text, keep boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name,
    o.bucket_id = 'content-inline' and exists (
      select 1 from public.content_articles a
      where a.client_id = p_client_id and a.wp_article_id is not null
        and position(o.name in a.body_html) > 0
    )
  from storage.objects o
  where o.bucket_id in ('content-media', 'content-inline', 'client-reports')
    and o.name like p_client_id::text || '/%'
  union all
  select o.bucket_id, o.name, false
  from storage.objects o
  where o.bucket_id = 'client-uploads'
    and split_part(o.name, '/', 1) in (
      select r.id::text from public.client_requests r where r.client_id = p_client_id
    )
$$;
revoke execute on function public.client_storage_paths(uuid) from public, anon, authenticated;
grant execute on function public.client_storage_paths(uuid) to service_role;

-- A purge step failed: keep the client hidden, try again in 20 hours, tell the admins.
create or replace function public.client_purge_failed(p_id uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.deleted_clients;
begin
  update public.deleted_clients
  set status = 'failed', last_error = left(coalesce(p_error, 'Failed.'), 2000)
  where id = p_id and status = 'purging'
  returning * into r;
  if not found then return; end if;
  insert into public.notifications (recipient_id, kind, client_id)
  select m.id, 'client_delete_failed', r.client_id
  from public.team_members m
  where m.role = 'admin' and m.status = 'active'
    and exists (select 1 from public.clients c where c.id = r.client_id);
end;
$$;
revoke execute on function public.client_purge_failed(uuid, text) from public, anon, authenticated;
grant execute on function public.client_purge_failed(uuid, text) to service_role;

-- The last step: Vault secrets, the tasks that belong only to this client, the client row.
create or replace function public.delete_client(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.deleted_clients;
  v_busy text[];
  v_tasks integer;
  v_secrets integer;
begin
  select * into r from public.deleted_clients where id = p_id for update;
  if not found or r.status <> 'purging' then
    raise exception 'This delete isn''t running.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.clients where id = r.client_id and delete_after is not null) then
    raise exception 'The client isn''t marked for deletion.' using errcode = 'P0001';
  end if;
  v_busy := private.client_busy(r.client_id);
  if cardinality(v_busy) > 0 then
    raise exception 'Still running: %.', array_to_string(v_busy, ', ') using errcode = 'P0001';
  end if;
  if exists (select 1 from public.zernio_profiles where client_id = r.client_id) then
    raise exception 'The Zernio profile is still there.' using errcode = 'P0001';
  end if;

  with ids as (
    select s.secret_id as id
    from public.wp_connection_secrets s
    join public.wp_connections w on w.id = s.connection_id
    where w.client_id = r.client_id
    union all
    select unnest(array[s.token_secret_id, s.deploy_hook_secret_id])
    from public.git_connection_secrets s
    join public.git_connections g on g.id = s.connection_id
    where g.client_id = r.client_id
  )
  delete from vault.secrets v using ids where v.id = ids.id;
  get diagnostics v_secrets = row_count;

  delete from public.tasks t
  where exists (select 1 from public.task_clients tc where tc.task_id = t.id and tc.client_id = r.client_id)
    and not exists (select 1 from public.task_clients tc where tc.task_id = t.id and tc.client_id <> r.client_id);
  get diagnostics v_tasks = row_count;

  delete from public.clients where id = r.client_id;

  update public.deleted_clients
  set status = 'deleted', deleted_at = now(), last_error = null,
      summary = summary || jsonb_build_object('tasks_deleted', v_tasks, 'secrets_deleted', v_secrets)
  where id = r.id;

  insert into public.activity_log (actor_id, client_id, action, meta)
  values (r.requested_by, null, 'client.deleted', jsonb_build_object('name', r.name, 'website', r.website));

  return jsonb_build_object('tasks', v_tasks, 'secrets', v_secrets);
end;
$$;
revoke execute on function public.delete_client(uuid) from public, anon, authenticated;
grant execute on function public.delete_client(uuid) to service_role;
