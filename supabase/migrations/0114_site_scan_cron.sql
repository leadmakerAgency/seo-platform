-- 0114 · The keyword placement job (docs/plans/keyword-placement/00-plan.md, section 7)
-- Every 10 minutes pg_cron calls POST <app>/api/cron/site-scan with the bearer token from Vault
-- (site_scan_cron_token, 0113; app_base_url is the one configure_zernio_cron saved). The route
-- matches changed articles and keywords, then reads client pages that are due.
-- Apply together with the deploy that ships the route, so the job never calls a missing URL.

select cron.unschedule(jobid) from cron.job where jobname = 'site-scan';
select cron.schedule(
  'site-scan',
  '4-59/10 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_base_url')
             || '/api/cron/site-scan',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'site_scan_cron_token')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    )
  $job$
);
