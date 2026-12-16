-- 0111 · Keyword placement (docs/plans/keyword-placement/00-plan.md): notification kinds.
-- Added on their own, because a new enum value can't be used in the transaction that adds it.

alter type public.notification_kind add value if not exists 'keyword_dropped';
alter type public.notification_kind add value if not exists 'site_unreadable';
