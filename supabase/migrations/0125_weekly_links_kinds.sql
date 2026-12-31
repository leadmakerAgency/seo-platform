-- 0125_weekly_links_kinds: values for weekly backlinks (docs/plans/backlinks/13-one-time-and-weekly-links.md).
-- New enum values can't be used in the transaction that adds them, so they get their own file.

alter type public.work_source add value if not exists 'backlink_post';

alter type public.notification_kind add value if not exists 'weekly_links_due';
alter type public.notification_kind add value if not exists 'weekly_report_ready';
alter type public.notification_kind add value if not exists 'backlink_gone';

-- What is posted (the names of the client's own weekly sheet, plus a few more).
create type public.backlink_post_type as enum (
  'blog_submission', 'blog_sharing', 'image_sharing', 'profile_creation', 'qa_submission',
  'community_post', 'video_sharing', 'document_sharing', 'guest_article', 'other'
);
create type public.backlink_post_status as enum ('planned', 'doing', 'live', 'gone', 'skipped');
-- active = approved: the client posts there.
create type public.post_site_status as enum ('suggested', 'more', 'active', 'paused', 'rejected', 'hidden');
-- What the link checker saw.
create type public.link_page_state as enum ('open', 'gone', 'blocked', 'login_wall', 'needs_js', 'error');
create type public.link_found_state as enum (
  'followed', 'nofollow', 'ugc', 'sponsored', 'text_only', 'not_found', 'unknown'
);
