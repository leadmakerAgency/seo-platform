-- 0086 · Monthly report kinds (docs/plans/monthly-report/02-data-model.md)
-- Kept apart so 0087 can use the new values (a new enum value can't be used in the transaction
-- that adds it).

alter type public.notification_kind add value if not exists 'report_ready';
alter type public.notification_kind add value if not exists 'report_failed';

-- generating: the job is gathering the numbers (and writing the text); draft: the team checks
-- and edits it; approved: locked, has a client link, can be sent; sending: the email is going
-- out (claimed once); sent: emailed; failed: gathering failed three times before any data.
create type public.report_status as enum ('generating', 'draft', 'approved', 'sending', 'sent', 'failed');
