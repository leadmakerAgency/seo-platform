-- 0080 · Reviews kinds (docs/plans/reviews/02-data-model.md)
-- Kept apart so 0081 and 0082 can use the new values (a new enum value can't be used in the
-- transaction that adds it).

alter type public.notification_kind add value if not exists 'review_low';
alter type public.notification_kind add value if not exists 'review_feedback';

-- A review request to one customer. 'queued' waits to be sent (or for quiet hours to end);
-- 'sent' went out (or is a link the team shares by hand); 'failed' couldn't be sent.
create type public.review_request_status as enum ('queued', 'sent', 'failed', 'cancelled');
