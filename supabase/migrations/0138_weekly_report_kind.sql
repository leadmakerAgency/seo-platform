-- 0138 · The bell's message for a weekly report that wasn't emailed (plan 13, Phase 10).
-- In its own file: a new value can't be used in the migration that adds it.
alter type public.notification_kind add value if not exists 'weekly_report_failed';
