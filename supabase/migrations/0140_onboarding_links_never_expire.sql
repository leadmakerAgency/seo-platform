-- Onboarding links never expire. A link works until someone turns it off or makes a new one
-- (status 'revoked'); "New link" still stops the old one.
--
-- expires_at stays as 'infinity', so every check in the onboarding_*, git_* and wp_* functions
-- keeps working unchanged. The app no longer reads or shows it.
alter table public.onboarding_links alter column expires_at set default 'infinity';

-- A client's newest link that only ran out of time (nobody turned it off) works again. The guard
-- against turning links back on is off for this one step.
alter table public.onboarding_links disable trigger onboarding_links_before_update;
update public.onboarding_links l set status = 'active'
where l.status = 'expired' and not exists (
  select 1 from public.onboarding_links o
  where o.client_id = l.client_id and o.id <> l.id and (o.status = 'active' or o.created_at > l.created_at)
);
alter table public.onboarding_links enable trigger onboarding_links_before_update;
update public.onboarding_links set expires_at = 'infinity' where status = 'active';

comment on column public.onboarding_links.expires_at is
  'Not used: always infinity. Onboarding links work until they are turned off or replaced.';
