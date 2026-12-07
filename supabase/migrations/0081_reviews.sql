-- 0081 · Reviews tables and RLS (docs/plans/reviews/02-data-model.md)
-- Reviews mirrored from Zernio, review requests to the client's customers, stops, and settings.
-- The team reads through RLS; every write goes through the 0082 functions (team RPCs, the
-- service-role store/claim functions, or the token-checked review_page_* functions for the
-- customer's page).

-- ---------------------------------------------------------------------------
-- Settings: one row per client
-- ---------------------------------------------------------------------------
create table public.review_settings (
  client_id uuid primary key references public.clients (id) on delete cascade,
  google_review_url text check (google_review_url is null or (google_review_url ~ '^https://' and char_length(google_review_url) <= 500)),
  facebook_review_url text check (facebook_review_url is null or (facebook_review_url ~ '^https://' and char_length(facebook_review_url) <= 500)),
  sender_name text check (sender_name is null or (char_length(btrim(sender_name)) between 1 and 80 and sender_name !~ '[<>"\r\n]')),
  reply_to_email text check (reply_to_email is null or (char_length(reply_to_email) <= 254 and reply_to_email ~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[A-Za-z]{2,}$')),
  email_subject text not null default 'How did we do, {first_name}?'
    check (char_length(btrim(email_subject)) between 1 and 150 and email_subject !~ '[\r\n]'),
  email_body text not null default E'Hi {first_name},\n\nThank you for choosing {business}. Could you take a minute to tell us how we did? It really helps.\n\n{link}\n\nThank you,\n{business}'
    check (char_length(btrim(email_body)) between 1 and 2000 and position('{link}' in email_body) > 0),
  sms_body text not null default 'Hi {first_name}, thanks for choosing {business}! How did we do? {link}'
    check (char_length(btrim(sms_body)) between 1 and 320 and position('{link}' in sms_body) > 0),
  -- One reminder this many days after sending (0 = no reminder).
  reminder_days smallint not null default 3 check (reminder_days between 0 and 14),
  -- Where private feedback is emailed (the business owner), if anywhere.
  feedback_email text check (feedback_email is null or (char_length(feedback_email) <= 254 and feedback_email ~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[A-Za-z]{2,}$')),
  reply_tone text check (reply_tone is null or char_length(reply_tone) <= 300),
  reply_signoff text check (reply_signoff is null or char_length(reply_signoff) <= 120),
  auto_draft boolean not null default true,
  -- The job-system intake URL key (/api/reviews/intake/<token>); null = off.
  intake_token text unique check (intake_token is null or intake_token ~ '^[A-Za-z0-9]{32}$'),
  reviews_synced_at timestamptz,
  reviews_imported_at timestamptz,
  sync_error text check (sync_error is null or char_length(sync_error) <= 500),
  updated_by uuid references public.team_members (id) on delete set null,
  updated_at timestamptz not null default now()
);
comment on table public.review_settings is 'Reviews setup per client: review links, sender, wording, reminder, reply style, intake key and sync state.';

-- ---------------------------------------------------------------------------
-- Review requests: one per customer asked
-- ---------------------------------------------------------------------------
create table public.review_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9]{22}$'),
  -- Where the customer's page is served ("https://connect.leadmaker.agency"), fixed at creation.
  link_base text not null check (link_base ~ '^https?://[A-Za-z0-9.:-]+$' and char_length(link_base) <= 200),
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 120),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\sA-Z<>",;]+@[^@\sA-Z<>",;]+\.[a-z]{2,}$')),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  job_note text check (job_note is null or char_length(job_note) <= 300),
  channels text[] not null default '{}' check (channels <@ array['email', 'sms']::text[] and cardinality(channels) <= 2),
  source text not null check (source in ('manual', 'csv', 'intake')),
  status public.review_request_status not null default 'queued',
  send_after timestamptz not null default now(),
  claimed_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 50),
  sent_at timestamptz,
  email_sent_at timestamptz,
  sms_sent_at timestamptz,
  email_message_id text check (email_message_id is null or char_length(email_message_id) <= 200),
  sms_message_id text check (sms_message_id is null or char_length(sms_message_id) <= 200),
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  reminder_due_at timestamptz,
  reminder_sent_at timestamptz,
  -- What the customer did on their page.
  opened_at timestamptz,
  page_writes smallint not null default 0 check (page_writes between 0 and 1000),
  rating smallint check (rating between 1 and 5),
  rated_at timestamptz,
  google_clicked_at timestamptz,
  facebook_clicked_at timestamptz,
  feedback text check (feedback is null or char_length(feedback) <= 5000),
  contact_ok boolean,
  feedback_at timestamptz,
  feedback_emailed_at timestamptz,
  feedback_handled_at timestamptz,
  feedback_handled_by uuid references public.team_members (id) on delete set null,
  feedback_note text check (feedback_note is null or char_length(feedback_note) <= 500),
  stopped_at timestamptz,
  created_by uuid references public.team_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint review_requests_email_channel check (not ('email' = any (channels)) or email is not null),
  constraint review_requests_sms_channel check (not ('sms' = any (channels)) or phone is not null),
  constraint review_requests_sent check (status <> 'sent' or sent_at is not null)
);
comment on table public.review_requests is 'A review request to one of the client''s customers: email, text or a shared link, and what the customer did.';

-- Addresses that asked not to be contacted again, per client.
create table public.review_opt_outs (
  client_id uuid not null references public.clients (id) on delete cascade,
  address text not null check (char_length(address) between 3 and 254),
  source text not null check (source in ('link', 'sms_stop', 'bounce')),
  created_at timestamptz not null default now(),
  primary key (client_id, address)
);
comment on table public.review_opt_outs is 'Customer emails and phone numbers that must not get review requests from this client again.';

-- ---------------------------------------------------------------------------
-- Reviews: the mirror of Google Business Profile and Facebook reviews (through Zernio)
-- ---------------------------------------------------------------------------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  social_account_id uuid references public.social_accounts (id) on delete set null,
  zernio_account_id text not null check (zernio_account_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  platform public.social_platform not null check (platform in ('googlebusiness', 'facebook')),
  -- Zernio's "{accountId}:{reviewId}".
  zernio_review_id text not null unique check (char_length(zernio_review_id) between 3 and 400),
  rating smallint check (rating between 1 and 5),
  recommendation boolean,
  reviewer_name text check (reviewer_name is null or char_length(reviewer_name) <= 200),
  reviewer_photo_url text check (reviewer_photo_url is null or (reviewer_photo_url ~ '^https://' and char_length(reviewer_photo_url) <= 2000)),
  anonymous boolean not null default false,
  body text check (body is null or char_length(body) <= 10000),
  photos text[] not null default '{}' check (cardinality(photos) <= 20),
  posted_at timestamptz not null,
  edited_at timestamptz,
  has_reply boolean not null default false,
  reply_text text check (reply_text is null or char_length(reply_text) <= 4096),
  reply_at timestamptz,
  -- Who posted the current reply through Shockwave (null: written elsewhere).
  replied_by uuid references public.team_members (id) on delete set null,
  draft_text text check (draft_text is null or char_length(draft_text) <= 4000),
  draft_source text check (draft_source is null or draft_source in ('ai', 'team')),
  draft_at timestamptz,
  draft_by uuid references public.team_members (id) on delete set null,
  posting_at timestamptz,
  reply_error text check (reply_error is null or char_length(reply_error) <= 1000),
  deleted_at timestamptz,
  first_seen_at timestamptz not null default now(),
  synced_at timestamptz not null default now()
);
comment on table public.reviews is 'Google Business Profile and Facebook reviews of a client, mirrored from Zernio, with reply drafts.';

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index review_settings_updated_by_idx on public.review_settings (updated_by);
create index review_requests_client_idx on public.review_requests (client_id, created_at desc);
create index review_requests_queue_idx on public.review_requests (send_after) where status = 'queued';
create index review_requests_reminder_idx on public.review_requests (reminder_due_at)
  where status = 'sent' and reminder_sent_at is null and reminder_due_at is not null;
create index review_requests_email_idx on public.review_requests (client_id, email) where email is not null;
create index review_requests_phone_idx on public.review_requests (client_id, phone) where phone is not null;
create index review_requests_feedback_idx on public.review_requests (client_id, feedback_at desc) where feedback_at is not null;
create index review_requests_feedback_mail_idx on public.review_requests (feedback_at)
  where feedback_at is not null and feedback_emailed_at is null;
create index review_requests_created_by_idx on public.review_requests (created_by);
create index review_requests_handled_by_idx on public.review_requests (feedback_handled_by);
create index reviews_client_idx on public.reviews (client_id, posted_at desc);
create index reviews_open_idx on public.reviews (client_id, posted_at desc) where not has_reply and deleted_at is null;
create index reviews_account_idx on public.reviews (social_account_id);
create index reviews_replied_by_idx on public.reviews (replied_by);
create index reviews_draft_by_idx on public.reviews (draft_by);

-- ---------------------------------------------------------------------------
-- Row level security: read for the team on clients they can see; no direct writes
-- ---------------------------------------------------------------------------
alter table public.review_settings enable row level security;
alter table public.review_requests enable row level security;
alter table public.review_opt_outs enable row level security;
alter table public.reviews enable row level security;

create policy "Team sees review settings of clients they can see"
  on public.review_settings for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));
create policy "Team sees review requests of clients they can see"
  on public.review_requests for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));
create policy "Team sees review stops of clients they can see"
  on public.review_opt_outs for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));
create policy "Team sees reviews of clients they can see"
  on public.reviews for select to authenticated
  using ((select private.is_team_member()) and private.can_see_client(client_id));

revoke insert, update, delete on public.review_settings, public.review_requests, public.review_opt_outs,
  public.reviews from anon, authenticated;
revoke all on public.review_settings, public.review_requests, public.review_opt_outs, public.reviews from anon;
