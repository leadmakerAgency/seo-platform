-- 0084 · The reviews job (docs/plans/reviews/02-data-model.md)
-- Every 5 minutes pg_cron calls POST <app>/api/cron/reviews with the bearer token from Vault
-- (reviews_cron_token, 0083; app_base_url is the one configure_zernio_cron saved).
-- Apply together with the deploy that ships the route, so the job never calls a missing URL.

select cron.unschedule(jobid) from cron.job where jobname = 'reviews';
select cron.schedule(
  'reviews',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_base_url')
             || '/api/cron/reviews',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reviews_cron_token')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    )
  $job$
);
