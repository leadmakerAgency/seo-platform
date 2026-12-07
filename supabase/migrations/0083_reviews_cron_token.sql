-- 0083 · The reviews job's token (docs/plans/reviews/02-data-model.md)
-- pg_cron calls POST <app>/api/cron/reviews with this bearer token (0084 schedules it, applied
-- with the deploy that ships the route). The route sends queued requests, reminders and owner
-- feedback emails, syncs reviews from Zernio and writes AI drafts.

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'reviews_cron_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'reviews_cron_token',
      'Bearer token the reviews job sends to the app');
  end if;
end $$;

create or replace function public.verify_reviews_cron_token(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select extensions.digest(s.decrypted_secret, 'sha256') = extensions.digest(coalesce(p_token, ''), 'sha256')
    from vault.decrypted_secrets s where s.name = 'reviews_cron_token'
  ), false)
$$;
revoke execute on function public.verify_reviews_cron_token(text) from public, anon, authenticated;
grant execute on function public.verify_reviews_cron_token(text) to service_role;
