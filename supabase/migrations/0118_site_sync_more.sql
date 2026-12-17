-- 0118 · Site sync: WordPress through Zernio, and what else a removal touches
-- (docs/plans/site-sync/00-plan.md, sections 5 and 6).

-- WordPress through Zernio has no connection row of its own: the question sits on the client's settings.
alter table public.content_settings add column pending_removals uuid[] not null default '{}';

create or replace function public.content_removals_pending(p_kind text, p_connection_id uuid, p_articles uuid[])
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
  v_old uuid[];
  v_new uuid[] := coalesce(p_articles, '{}');
begin
  if p_kind = 'git' then
    select client_id, pending_removals into v_client, v_old from public.git_connections where id = p_connection_id for update;
    update public.git_connections set pending_removals = v_new where id = p_connection_id;
  elsif p_kind = 'wp_connector' then
    select client_id, pending_removals into v_client, v_old from public.wp_connections where id = p_connection_id for update;
    update public.wp_connections set pending_removals = v_new where id = p_connection_id;
  else
    select client_id, pending_removals into v_client, v_old from public.content_settings where client_id = p_connection_id for update;
    update public.content_settings set pending_removals = v_new where client_id = p_connection_id;
  end if;
  if v_client is null or cardinality(v_new) = 0 or v_old @> v_new then return false; end if;
  insert into public.notifications (recipient_id, kind, client_id)
  select m, 'content_removal_check', v_client from private.placement_recipients(v_client) m;
  return true;
end;
$$;

do $$
declare d text; o text; n text;
begin
  -- Removed articles don't count as drafts that have a keyword.
  d := pg_get_functiondef('public.keyword_placement(uuid)'::regprocedure);
  o := $o$    from public.keyword_article_hits h join public.content_articles a on a.id = h.article_id
    where h.client_id = p_client_id$o$;
  if position(o in d) = 0 then raise exception 'keyword_placement has changed'; end if;
  execute replace(d, o, o || ' and a.removed_at is null');

  d := pg_get_functiondef('public.keyword_places(uuid)'::regprocedure);
  o := $o$      from public.keyword_article_hits h join public.content_articles a on a.id = h.article_id
      where h.keyword_id = p_keyword_id$o$;
  if position(o in d) = 0 then raise exception 'keyword_places has changed'; end if;
  execute replace(d, o, o || ' and a.removed_at is null');

  -- The keyword reader looks at the page of a removed article again at once.
  d := pg_get_functiondef('private.content_article_after_write()'::regprocedure);
  o := $o$  if new.removed_at is not null and old.removed_at is null then
$o$;
  n := o || $n$    update public.site_pages set next_read_at = now() where article_id = new.id and hidden_at is null and gone_at is null;
$n$;
  if position(o in d) = 0 then raise exception 'content_article_after_write has changed'; end if;
  execute replace(d, o, n);
end $$;
