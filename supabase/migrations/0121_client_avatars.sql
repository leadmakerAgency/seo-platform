-- Client profile pictures.
--
-- clients.avatar_path is the picture's path in the private client-avatars bucket:
-- "<client_id>/<random uuid>.<webp|jpg|png>". A new picture always gets a new path, so the app
-- can cache it forever and a change shows at once. No picture: the app shows the initials.
--
-- Who can do what (src/lib/roles.ts "clients.update" mirrors this):
--   read:          team members who can see the client (private.can_see_client)
--   upload/delete: admins and managers, while the client isn't being deleted
-- The column itself is written through the existing clients update policy (admins and managers).
-- Deleting a client removes the files through public.client_storage_paths (purge).

alter table public.clients
  add column avatar_path text
  constraint clients_avatar_path_check check (
    avatar_path is null
    or (
      split_part(avatar_path, '/', 1) = id::text
      and avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$'
    )
  );

comment on column public.clients.avatar_path is
  'Profile picture in the private client-avatars bucket ("<client_id>/<uuid>.<ext>"); null shows initials.';

-- ---------------------------------------------------------------------------
-- Storage: client-avatars (private, 2 MB, JPG / PNG / WebP only)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-avatars', 'client-avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.can_read_client_avatar(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.content_object_client(p_name) is not null
    and private.is_team_member()
    and private.can_see_client(private.content_object_client(p_name))
$$;

create or replace function private.can_change_client_avatar(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.content_object_client(p_name) is not null
    and private.has_role('{admin,manager}')
    and exists (
      select 1 from public.clients c
      where c.id = private.content_object_client(p_name) and c.delete_after is null
    )
$$;

revoke execute on function private.can_read_client_avatar(text) from public, anon;
revoke execute on function private.can_change_client_avatar(text) from public, anon;
grant execute on function private.can_read_client_avatar(text) to authenticated;
grant execute on function private.can_change_client_avatar(text) to authenticated;

create policy "Team reads client pictures"
  on storage.objects for select to authenticated
  using (bucket_id = 'client-avatars' and private.can_read_client_avatar(name));
create policy "Managers upload client pictures"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'client-avatars' and private.can_change_client_avatar(name));
create policy "Managers delete client pictures"
  on storage.objects for delete to authenticated
  using (bucket_id = 'client-avatars' and private.can_change_client_avatar(name));

-- ---------------------------------------------------------------------------
-- Deleting a client also removes its pictures (same function as 0099, plus client-avatars).
-- ---------------------------------------------------------------------------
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
  where o.bucket_id in ('content-media', 'content-inline', 'client-reports', 'client-avatars')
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
