-- 0075 · WordPress Connector: issue counts for the On-page SEO page
-- (docs/plans/wp-connector/06-on-page-seo-ui.md)
-- How many live pages of a connector site have each issue, plus "_all" (live pages) and
-- "_any" (pages with at least one issue), in one query instead of one per filter.
-- Security invoker: RLS on wp_pages decides what the caller sees.

create or replace function public.wp_issue_counts(p_connection_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    '_all', (select count(*) from public.wp_pages where connection_id = p_connection_id and deleted_at is null),
    '_any', (select count(*) from public.wp_pages
             where connection_id = p_connection_id and deleted_at is null and cardinality(issues) > 0)
  ) || coalesce((
    select jsonb_object_agg(issue, n)
    from (
      select i as issue, count(*) as n
      from public.wp_pages p, unnest(p.issues) as i
      where p.connection_id = p_connection_id and p.deleted_at is null
      group by i
    ) x
  ), '{}'::jsonb)
$$;

revoke execute on function public.wp_issue_counts(uuid) from public, anon;
grant execute on function public.wp_issue_counts(uuid) to authenticated, service_role;
