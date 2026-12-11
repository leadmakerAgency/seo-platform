-- Costs page: every budget with this month's spend, measured by the same functions the budget
-- guards use (so the page agrees with what actually pauses runs). The pace warning in
-- cost_alerts_run now uses them too.

create or replace function public.costs_budgets()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.dfs_settings%rowtype;
begin
  if not (select private.has_role('{admin}')) then
    raise exception 'Only admins can see costs.' using errcode = '42501';
  end if;
  select * into s from public.dfs_settings where id;
  return jsonb_build_array(
    jsonb_build_object('key', 'dataforseo', 'spent', private.dfs_month_spend(), 'budget', s.monthly_budget_usd),
    jsonb_build_object('key', 'claude', 'spent', private.ai_month_spend(), 'budget', s.ai_monthly_budget_usd),
    jsonb_build_object('key', 'backlinks', 'spent', private.backlinks_month_spend(), 'budget', s.backlinks_budget_usd),
    jsonb_build_object('key', 'ai_search', 'spent', private.ai_search_month_spend(), 'budget', s.ai_search_monthly_budget_usd),
    jsonb_build_object('key', 'ai_visibility', 'spent', private.aiv_month_spend(), 'budget', s.aiv_monthly_budget_usd)
  );
end;
$$;

revoke execute on function public.costs_budgets() from public, anon;
grant execute on function public.costs_budgets() to authenticated;

create or replace function public.cost_alerts_run()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'America/Phoenix')::date;
  v_day numeric := extract(epoch from (now() - (select starts from private.month_range(v_month)))) / 86400;
  v_days numeric := extract(day from (v_month + interval '1 month' - interval '1 day'));
  v_sent int := 0;
  v_set record;
  r record;
begin
  -- Client spikes: over $5 this month and more than twice the average of the 3 months before
  -- (only for clients that had costs in at least one of those months).
  for r in
    select b.client_ref, b.dfs + b.ai + b.zernio + b.links as total
    from private.costs_by_client(v_month) b
    join public.clients c on c.id = b.client_ref
    where c.delete_after is null
  loop
    if r.total > 5 and r.total > 2 * coalesce((
         select avg(coalesce((select p.dfs + p.ai + p.zernio + p.links
                              from private.costs_by_client((v_month - make_interval(months => g))::date) p
                              where p.client_ref = r.client_ref), 0))
         from generate_series(1, 3) g), 0)
       and (select count(*) from generate_series(1, 3) g
            where exists (select 1 from private.costs_by_client((v_month - make_interval(months => g))::date) p
                          where p.client_ref = r.client_ref)) > 0 then
      insert into public.cost_alerts (kind, key, month) values ('cost_spike', r.client_ref::text, v_month)
      on conflict do nothing;
      if found then
        insert into public.notifications (recipient_id, kind, client_id)
        select m.id, 'cost_spike', r.client_ref from public.team_members m
        where m.role = 'admin' and m.status = 'active';
        v_sent := v_sent + 1;
      end if;
    end if;
  end loop;

  select * into v_set from public.dfs_settings where id;

  if coalesce(v_set.zernio_x_spend_usd, 0) > 0 then
    insert into public.cost_alerts (kind, key, month) values ('cost_x_spend', 'x', v_month)
    on conflict do nothing;
    if found then
      insert into public.notifications (recipient_id, kind)
      select m.id, 'cost_x_spend' from public.team_members m where m.role = 'admin' and m.status = 'active';
      v_sent := v_sent + 1;
    end if;
  end if;

  -- Pace: after the first 3 days, warn once a month when DataForSEO or Claude is on track to end
  -- the month over its budget.
  if v_day >= 3 then
    for r in
      select 'dataforseo' as key, private.dfs_month_spend() as spent, v_set.monthly_budget_usd as budget
      union all
      select 'claude', private.ai_month_spend(), v_set.ai_monthly_budget_usd
    loop
      if coalesce(r.budget, 0) > 0 and coalesce(r.spent, 0) / v_day * v_days > r.budget then
        insert into public.cost_alerts (kind, key, month) values ('cost_over_budget', r.key, v_month)
        on conflict do nothing;
        if found then
          insert into public.notifications (recipient_id, kind)
          select m.id, 'cost_over_budget' from public.team_members m where m.role = 'admin' and m.status = 'active';
          v_sent := v_sent + 1;
        end if;
      end if;
    end loop;
  end if;

  delete from public.cost_alerts where month < v_month - interval '12 months';
  return v_sent;
end;
$$;

revoke execute on function public.cost_alerts_run() from public, anon, authenticated;
grant execute on function public.cost_alerts_run() to service_role;
