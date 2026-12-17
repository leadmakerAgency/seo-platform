-- 0117 · Site sync for WordPress Connector sites, and the "many at once" question
-- (docs/plans/site-sync/00-plan.md, section 5).

-- When their published articles were last checked, and articles that seem gone all at once.
alter table public.wp_connections
  add column posts_checked_at timestamptz,
  add column pending_removals uuid[] not null default '{}';

-- Many articles vanished in one check: a person decides. The team is told once per question.
create or replace function public.content_removals_pending(p_kind text, p_connection_id uuid, p_articles uuid[])
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
  v_old uuid[];
begin
  if p_kind = 'git' then
    select client_id, pending_removals into v_client, v_old from public.git_connections where id = p_connection_id for update;
    update public.git_connections set pending_removals = coalesce(p_articles, '{}') where id = p_connection_id;
  else
    select client_id, pending_removals into v_client, v_old from public.wp_connections where id = p_connection_id for update;
    update public.wp_connections set pending_removals = coalesce(p_articles, '{}') where id = p_connection_id;
  end if;
  if v_client is null or cardinality(coalesce(p_articles, '{}')) = 0 or v_old @> p_articles then return false; end if;
  insert into public.notifications (recipient_id, kind, client_id)
  select m, 'content_removal_check', v_client from private.placement_recipients(v_client) m;
  return true;
end;
$$;
revoke execute on function public.content_removals_pending(text, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.content_removals_pending(text, uuid, uuid[]) to service_role;
