-- Rankings in more than one location, phase 6: the Overview's "Where they show up"
-- (docs/plans/rankings-countries/07-overview-report.md).
--
-- client_visibility keeps its fields (the home location's checks, as before) and adds
-- `markets`: when the client has more than one live location, one entry per location, home
-- first, each with its Google top 10, Bing top 10 and map pack top 3 against the start.
-- With one location `markets` is an empty array, so the Overview looks as it did.

create or replace function public.client_visibility(p_client_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  started date;
  markets jsonb := '[]'::jsonb;
begin
  if not private.can_see_client(p_client_id) then
    return null;
  end if;
  select started_on into started from public.clients where id = p_client_id;

  if (select count(*) from public.rank_markets m where m.client_id = p_client_id and m.archived_at is null) > 1 then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id,
      'slug', m.slug,
      'is_home', m.is_home,
      'location_name', m.location_name,
      'website', private.rank_place(p_client_id, 'google', 10, started, m.id),
      'bing', private.rank_place(p_client_id, 'bing', 10, started, m.id),
      'map', private.rank_place(p_client_id, 'google_maps', 3, started, m.id)
    ) order by m.is_home desc, m.position, m.created_at), '[]'::jsonb)
    into markets
    from public.rank_markets m
    where m.client_id = p_client_id and m.archived_at is null;
  end if;

  return jsonb_build_object(
    'tracked', (select count(*) from public.keywords k
                where k.client_id = p_client_id and k.tracked and k.archived_at is null),
    'website', private.rank_place(p_client_id, 'google', 10, started),
    'bing', private.rank_place(p_client_id, 'bing', 10, started),
    'map', private.rank_place(p_client_id, 'google_maps', 3, started),
    'ai', private.ai_place(p_client_id, started),
    'markets', markets
  );
end;
$$;
revoke execute on function public.client_visibility(uuid) from public, anon;
grant execute on function public.client_visibility(uuid) to authenticated;
