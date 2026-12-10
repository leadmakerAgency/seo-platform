-- Content upgrade (docs/plans/content-upgrade/00-plan.md): new kinds, in their own migration
-- because a new enum value can't be used in the transaction that adds it.

create type public.content_approval as enum ('none', 'pending', 'approved', 'changes_requested');
create type public.content_idea_kind as enum ('article', 'gbp_post', 'social_post');

alter type public.notification_kind add value if not exists 'content_approved';
alter type public.notification_kind add value if not exists 'content_changes';
alter type public.notification_kind add value if not exists 'content_overdue';
alter type public.notification_kind add value if not exists 'content_comment';
