-- 0078 · WordPress Connector: redirects and LocalBusiness schema (docs/plans/wp-connector/08-redirects-schema.md)
-- Adding or deleting a redirect and sending or removing the schema are site-wide changes: they
-- are wp_changes rows of kind 'redirect' / 'schema' with wp_id 0. fields.action says what was
-- asked (create / delete, set / clear); before / after hold what the site reported, for Undo.

alter table public.wp_changes drop constraint wp_changes_wp_id_check;
alter table public.wp_changes add constraint wp_changes_wp_id_check
  check (wp_id > 0 or (wp_id = 0 and kind in ('redirect', 'schema')));

create index wp_changes_site_kind_idx on public.wp_changes (connection_id, kind, created_at desc);

-- Starts a site-wide change. p_fields.action: create | delete (redirect), set | clear (schema).
-- p_reverts: the applied change this one undoes. Returns the new change's id.
create or replace function public.start_wp_site_change(
  p_connection_id uuid, p_kind text, p_fields jsonb, p_reverts uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.wp_connections;
  o public.wp_changes;
  v_id uuid;
begin
  select * into c from public.wp_connections where id = p_connection_id;
  if not found or c.status = 'removed' then raise exception 'Unknown site.' using errcode = 'P0001'; end if;
  perform private.require_website_editor(c.client_id);

  if jsonb_typeof(p_fields) is distinct from 'object' or octet_length(p_fields::text) > 20000
     or not (
       (p_kind = 'redirect' and p_fields ->> 'action' in ('create', 'delete'))
       or (p_kind = 'schema' and p_fields ->> 'action' in ('set', 'clear'))
     ) then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;

  if p_reverts is not null then
    select * into o from public.wp_changes where id = p_reverts;
    if not found or o.connection_id <> c.id or o.kind <> p_kind or o.status <> 'applied' then
      raise exception 'Only applied changes can be undone.' using errcode = 'P0001';
    end if;
    if o.reverted_by_change_id is not null then
      raise exception 'This change was already undone.' using errcode = 'P0001';
    end if;
  end if;

  if exists (
    select 1 from public.wp_changes
    where connection_id = c.id and kind = p_kind and status = 'pending' and created_at > now() - interval '2 minutes'
  ) then
    raise exception 'A change to this site is still being sent. Try again in a moment.' using errcode = 'P0001';
  end if;

  insert into public.wp_changes (client_id, connection_id, wp_id, kind, fields, actor_id, reverts_change_id)
  values (c.client_id, c.id, 0, p_kind, p_fields, (select auth.uid()), p_reverts)
  returning id into v_id;
  return v_id;
end;
$$;

-- Records the site's answer (as in 0072), now also for redirect and schema changes.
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
  r jsonb;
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

  if ch.kind = 'seo' and p_status in ('applied', 'conflict') and jsonb_typeof(p_after) = 'object' then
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

  if p_status <> 'applied' then return; end if;

  if ch.reverts_change_id is not null then
    update public.wp_changes set reverted_by_change_id = ch.id where id = ch.reverts_change_id;
  end if;
  select * into c from public.wp_connections where id = ch.connection_id;

  if ch.kind = 'seo' then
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
  elsif ch.kind = 'redirect' then
    r := case when jsonb_typeof(p_after) = 'object' then p_after
              when jsonb_typeof(ch.before) = 'object' then ch.before
              else ch.fields end;
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (
      ch.actor_id, ch.client_id,
      case when ch.fields ->> 'action' = 'create' then 'website.redirect_added' else 'website.redirect_removed' end,
      jsonb_strip_nulls(jsonb_build_object(
        'site', private.wp_host(c.home_url),
        'from', left(r ->> 'source', 300),
        'to', left(nullif(r ->> 'target', ''), 300),
        'code', r -> 'code',
        'undo', case when ch.reverts_change_id is not null then true end,
        'change_id', ch.id
      ))
    );
  elsif ch.kind = 'schema' then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (
      ch.actor_id, ch.client_id,
      case when ch.fields ->> 'action' = 'set' then 'website.schema_set' else 'website.schema_removed' end,
      jsonb_strip_nulls(jsonb_build_object(
        'site', private.wp_host(c.home_url),
        'type', left(ch.fields ->> 'type', 60),
        'where', ch.fields ->> 'where',
        'change_id', ch.id
      ))
    );
  end if;
end;
$$;

do $$
begin
  revoke execute on function public.finish_wp_change(uuid, text, jsonb, jsonb, text) from public, anon, authenticated;
  grant execute on function public.finish_wp_change(uuid, text, jsonb, jsonb, text) to service_role;
  revoke execute on function public.start_wp_site_change(uuid, text, jsonb, uuid) from public, anon;
  grant execute on function public.start_wp_site_change(uuid, text, jsonb, uuid) to authenticated;
end $$;
