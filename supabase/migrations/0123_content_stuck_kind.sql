-- 0123 · A post that stays on "Publishing" (docs/plans/content/07-sync.md): notification kind.
-- Added on its own, because a new enum value can't be used in the transaction that adds it.

alter type public.notification_kind add value if not exists 'content_stuck';
