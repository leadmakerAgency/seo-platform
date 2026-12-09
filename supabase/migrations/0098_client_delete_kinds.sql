-- 0098 · Deleting a client: notification kinds (docs/plans/client-delete.md)
-- Separate from 0099 so the new values are committed before anything uses them.

alter type public.notification_kind add value if not exists 'client_deleting';
alter type public.notification_kind add value if not exists 'client_delete_failed';
