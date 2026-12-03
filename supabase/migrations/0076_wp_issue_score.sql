-- 0076 · WordPress Connector: sort pages by how much needs fixing
-- (docs/plans/wp-connector/06-on-page-seo-ui.md)
-- Important pages hidden from Google (noindex_important) first, then by the number of issues.
-- Stored, so the On-page SEO page can sort by it.

alter table public.wp_pages
  add column issue_score integer generated always as (
    (case when 'noindex_important' = any (issues) then 100 else 0 end) + cardinality(issues)
  ) stored;

create index wp_pages_issue_score_idx on public.wp_pages (connection_id, issue_score desc)
  where deleted_at is null;
