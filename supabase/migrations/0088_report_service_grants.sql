-- 0088 · The reports job reads AI visibility (docs/plans/monthly-report/03-gather.md)
-- The background job runs as the service role. aiv_overview and the other aiv_* reads (granted
-- to the service role in 0054) call the agency-date helpers, which only signed-in people could
-- run. They only return today's date in Phoenix time.

grant execute on function private.agency_today() to service_role;
grant execute on function private.agency_month(date) to service_role;
