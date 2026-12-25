-- 0124 · A post can't stay on "Publishing" unnoticed (docs/plans/content/07-sync.md).
--
-- The server asks Zernio about unfinished posts every 5 minutes. This is the last safety net,
-- called right after: an hour without an end tells the writer and the client's owner once, and
-- after 3 days (TikTok may take 2) the accounts that never answered are closed as "not confirmed",
-- so the post gets an end and the team is asked to look at the account.

create or replace function public.content_flag_stuck_posts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n_told integer := 0;
  n_closed integer := 0;
begin
  for r in
    select p.id, p.client_id, s.since
    from public.content_posts p
    cross join lateral (
      select max(e.at) as since from public.content_events e
      where e.post_id = p.id and e.kind in ('publishing', 'retried')
    ) s
    where p.status = 'publishing' and s.since < now() - interval '1 hour'
    order by s.since
    limit 50
    for update of p skip locked
  loop
    if r.since < now() - interval '3 days' then
      perform public.zernio_store_post_result(r.id, jsonb_build_object('platforms', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'accountId', t.zernio_account_id, 'status', 'failed',
          'errorMessage', 'The platform never confirmed this post. Look at the account before posting it again: it may be there.')), '[]'::jsonb)
        from public.content_post_targets t where t.post_id = r.id and t.status in ('pending', 'publishing'))));
      n_closed := n_closed + 1;
    elsif not exists (
      select 1 from public.content_events e where e.post_id = r.id and e.kind = 'still_publishing' and e.at >= r.since
    ) then
      insert into public.content_events (client_id, post_id, kind) values (r.client_id, r.id, 'still_publishing');
      perform private.content_notify('content_stuck', r.client_id, r.id, null, null);
      n_told := n_told + 1;
    end if;
  end loop;
  return jsonb_build_object('told', n_told, 'closed', n_closed);
end;
$$;

revoke execute on function public.content_flag_stuck_posts() from public, anon, authenticated;
grant execute on function public.content_flag_stuck_posts() to service_role;
