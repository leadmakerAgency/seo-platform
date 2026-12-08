-- 0089 · The reports job's token (docs/plans/monthly-report/08-automation.md)
-- pg_cron calls POST <app>/api/cron/reports with this bearer token (0090 schedules it, applied
-- with the deploy that ships the route). The route queues last month's drafts and makes them.

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'reports_cron_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'reports_cron_token',
      'Bearer token the monthly reports job sends to the app');
  end if;
end $$;

create or replace function public.verify_reports_cron_token(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select extensions.digest(s.decrypted_secret, 'sha256') = extensions.digest(coalesce(p_token, ''), 'sha256')
    from vault.decrypted_secrets s where s.name = 'reports_cron_token'
  ), false)
$$;
revoke execute on function public.verify_reports_cron_token(text) from public, anon, authenticated;
grant execute on function public.verify_reports_cron_token(text) to service_role;
