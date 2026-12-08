-- Ranking scan: connecting a Google Business Profile queues a scan too, like Search Console does
-- (docs/plans/ranking-scan/05-connections.md). The app starts the queued scan straight away
-- (startRankScansSoon in src/features/rankings/scan.ts, called by the Zernio account sync), so
-- it no longer waits for the 10-minute rankings cron.

create or replace function private.social_accounts_gsc_connected()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  site text := left(nullif(coalesce(new.username, new.display_name), ''), 300);
begin
  if new.platform not in ('googlesearchconsole', 'googlebusiness') or new.status <> 'connected' then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status = 'connected' then
    return null;
  end if;

  if new.platform = 'googlesearchconsole' then
    insert into public.onboarding_google_access as g (client_id, sc_status, sc_property, sc_verified_at)
    values (new.client_id, 'added', site, now())
    on conflict (client_id) do update set
      sc_status = 'added',
      sc_property = coalesce(nullif(g.sc_property, ''), excluded.sc_property),
      sc_verified_at = coalesce(g.sc_verified_at, now()),
      updated_at = now();
    perform private.onboarding_refresh(new.client_id, false);

    update public.rank_settings set gsc_account_id = new.id
      where client_id = new.client_id and gsc_account_id is null;
  end if;

  insert into public.rank_scans (client_id, trigger, created_by)
  values (new.client_id, 'connected', new.connected_by)
  on conflict (client_id) where status in ('queued', 'running') do nothing;
  return null;
end;
$$;
