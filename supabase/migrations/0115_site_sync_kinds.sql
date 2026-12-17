-- 0115 · Site sync (docs/plans/site-sync/00-plan.md): notification kinds.
-- Added on their own, because a new enum value can't be used in the transaction that adds it.

alter type public.notification_kind add value if not exists 'content_removed';
alter type public.notification_kind add value if not exists 'content_removal_check';
