-- 0090 · The monthly reports job (docs/plans/monthly-report/08-automation.md)
-- Every 15 minutes pg_cron calls POST <app>/api/cron/reports with the bearer token from Vault
-- (reports_cron_token, 0089; app_base_url is the one configure_zernio_cron saved). The route
-- queues missing drafts for last month and makes a few in the background.
-- Apply together with the deploy that ships the route, so the job never calls a missing URL.

select cron.unschedule(jobid) from cron.job where jobname = 'reports';
select cron.schedule(
  'reports',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_base_url')
             || '/api/cron/reports',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reports_cron_token')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    )
  $job$
);
