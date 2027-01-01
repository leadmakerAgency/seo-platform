-- Plan 13, after the first real week: site names the client can read, and room for a whole article.

-- 1. A guest article can be 1,800 words long.
alter table public.backlink_posts drop constraint backlink_posts_draft_check;
alter table public.backlink_posts add constraint backlink_posts_draft_check
  check (draft is null or char_length(draft) <= 16000);

-- 2. These sites were first met in a search, so they carried a page title or a bare address.
with names(site_key, name) as (values
  ('calbrokermag.com', 'California Broker Magazine'),
  ('dev.to', 'DEV Community'),
  ('devhunt.org', 'DevHunt'),
  ('dnb.com', 'Dun & Bradstreet'),
  ('f6s.com', 'F6S'),
  ('github.com', 'GitHub'),
  ('insurancethoughtleadership.com', 'Insurance Thought Leadership'),
  ('linkedin.com', 'LinkedIn'),
  ('outsourceaccelerator.com', 'Outsource Accelerator'),
  ('owler.com', 'Owler'),
  ('pinterest.com', 'Pinterest'),
  ('pr.com', 'PR.com'),
  ('prnewswire.com', 'PR Newswire'),
  ('quora.com', 'Quora'),
  ('reddit.com', 'Reddit'),
  ('substack.com', 'Substack'),
  ('tiktok.com', 'TikTok'),
  ('x.com', 'X (Twitter)'),
  ('youtube.com', 'YouTube')
), was as (
  select d.id, d.name as old_name, n.name from names n join public.directories d on d.site_key = n.site_key
), posts as (
  -- A line keeps the name it was planned with; only the wrong one is replaced.
  update public.backlink_posts p set site_name = was.name
    from was where p.directory_id = was.id and p.site_name = was.old_name and was.old_name <> was.name
)
update public.directories d set name = was.name, updated_at = now()
  from was where d.id = was.id and d.name <> was.name;

-- 3. From now on a site in the catalog keeps a real name: a search can't rename it, and a site that
--    is added to the catalog after a search met it takes the catalog's name.
create or replace function private.catalog_site_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.directories set name = left(btrim(new.name), 200), updated_at = now()
      where id = new.directory_id and type_source = 'auto' and not is_core and updated_by is null
        and name <> left(btrim(new.name), 200);
  elsif new.name <> old.name then
    update public.directories set name = left(btrim(new.name), 200), updated_at = now()
      where id = new.directory_id and name = left(btrim(old.name), 200);
  end if;
  return null;
end;
$$;

create trigger backlink_catalog_site_name after insert or update of name on public.backlink_catalog
  for each row execute function private.catalog_site_name();

-- Only the catalog's own trigger (one level deeper) may rename a site in the catalog.
create or replace function private.keep_catalog_site_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() = 1 and exists (select 1 from public.backlink_catalog where directory_id = new.id) then
    new.name := old.name;
  end if;
  return new;
end;
$$;

create trigger directories_keep_catalog_name before update of name on public.directories
  for each row when (new.name is distinct from old.name) execute function private.keep_catalog_site_name();

revoke all on function private.catalog_site_name() from public, anon, authenticated;
revoke all on function private.keep_catalog_site_name() from public, anon, authenticated;
