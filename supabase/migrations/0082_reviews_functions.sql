-- 0082 · Reviews functions (docs/plans/reviews/02-data-model.md)
-- Team RPCs are security definer and check the role and client. The zernio_store_* and
-- review_claim_* / review_store_* functions are for the server (service role) after it talks to
-- Zernio, Resend or Twilio. The review_page_* functions are the only thing the customer's page
-- (/r/<token>, anon) can call: each checks the token first. Triggers write work items, alerts,
-- notifications and history so no caller can forget.

-- ===========================================================================
-- Helpers
-- ===========================================================================

create or replace function private.require_reviews_worker(p_client_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('{admin,manager,va}') or not private.can_see_client(p_client_id) then
    raise exception 'Only admins, account managers and VAs on this client can do this.' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.require_reviews_admin(p_client_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('{admin,manager}') or not private.can_see_client(p_client_id) then
    raise exception 'Only admins and account managers can change review settings.' using errcode = '42501';
  end if;
end;
$$;

-- n random letters and digits.
create or replace function private.review_random_key(p_len integer)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v text := '';
begin
  while char_length(v) < p_len loop
    v := v || regexp_replace(encode(extensions.gen_random_bytes(48), 'base64'), '[^A-Za-z0-9]', '', 'g');
  end loop;
  return left(v, p_len);
end;
$$;

create or replace function private.review_email_ok(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null and char_length(p) <= 254 and p ~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[A-Za-z]{2,}$'
$$;

-- "https://…" on one of the given host suffixes, or null when empty. Raises on anything else.
create or replace function private.review_link(p text, p_hosts text, p_label text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p, '')), '');
  host text;
begin
  if v is null then return null; end if;
  host := lower(substring(v from '^https://([^/?#:]+)'));
  if host is null or char_length(v) > 500 or v ~ '\s'
     or not exists (select 1 from unnest(string_to_array(p_hosts, ',')) h where host = h or host like '%.' || h) then
    raise exception '% must be an https link on %.', p_label, replace(p_hosts, ',', ', ') using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function private.review_first_name(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(split_part(btrim(coalesce(p, '')), ' ', 1), ''), 'there')
$$;

-- Validates and inserts one request. Returns the new id, or null with the reason in p_reason.
create or replace function private.review_create_one(
  p_client_id uuid, p_row jsonb, p_channels text[], p_source text, p_link_base text,
  p_actor uuid, out o_id uuid, out o_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_row->>'name', ''), '\s+', ' ', 'g'));
  v_email text := nullif(lower(btrim(coalesce(p_row->>'email', ''))), '');
  v_phone text := nullif(regexp_replace(coalesce(p_row->>'phone', ''), '[^0-9+]', '', 'g'), '');
  v_note text := nullif(btrim(coalesce(p_row->>'note', '')), '');
  v_channels text[];
  v_link boolean := cardinality(p_channels) = 0;
begin
  if char_length(v_name) < 1 then o_reason := 'no_name'; return; end if;
  if char_length(v_name) > 120 then v_name := left(v_name, 120); end if;
  if v_email is not null and not private.review_email_ok(v_email) then o_reason := 'bad_email'; return; end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then o_reason := 'bad_phone'; return; end if;
  if v_note is not null then v_note := left(v_note, 300); end if;

  v_channels := array(
    select c from unnest(p_channels) c
    where (c = 'email' and v_email is not null) or (c = 'sms' and v_phone is not null)
    order by c
  );
  if not v_link and cardinality(v_channels) = 0 then o_reason := 'no_contact'; return; end if;

  if exists (
    select 1 from public.review_opt_outs o
    where o.client_id = p_client_id and o.address in (v_email, v_phone)
  ) then
    o_reason := 'stopped'; return;
  end if;
  if exists (
    select 1 from public.review_requests r
    where r.client_id = p_client_id and r.status in ('queued', 'sent')
      and r.created_at > now() - interval '90 days'
      and ((v_email is not null and r.email = v_email) or (v_phone is not null and r.phone = v_phone))
  ) then
    o_reason := 'recent'; return;
  end if;
  if (
    select count(*) from public.review_requests r
    where r.client_id = p_client_id
      and (r.created_at at time zone 'America/Phoenix')::date = private.agency_today()
  ) >= 300 then
    o_reason := 'limit'; return;
  end if;

  insert into public.review_requests (client_id, token, link_base, customer_name, email, phone, job_note,
    channels, source, status, sent_at, created_by)
  values (p_client_id, private.review_random_key(22), p_link_base, v_name, v_email, v_phone, v_note,
    v_channels, p_source, case when v_link then 'sent' else 'queued' end::public.review_request_status,
    case when v_link then now() end, p_actor)
  returning id into o_id;
end;
$$;

-- ===========================================================================
-- Team RPCs
-- ===========================================================================

create or replace function public.save_review_settings(p_client_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_google text;
  v_facebook text;
  v_sender text := nullif(btrim(coalesce(p->>'sender_name', '')), '');
  v_reply_to text := nullif(lower(btrim(coalesce(p->>'reply_to_email', ''))), '');
  v_feedback text := nullif(lower(btrim(coalesce(p->>'feedback_email', ''))), '');
  v_subject text := nullif(btrim(coalesce(p->>'email_subject', '')), '');
  v_email text := nullif(btrim(coalesce(p->>'email_body', '')), '');
  v_sms text := nullif(btrim(coalesce(p->>'sms_body', '')), '');
  v_days integer;
  v_tone text := nullif(btrim(coalesce(p->>'reply_tone', '')), '');
  v_signoff text := nullif(btrim(coalesce(p->>'reply_signoff', '')), '');
begin
  perform private.require_reviews_admin(p_client_id);
  v_google := private.review_link(p->>'google_review_url', 'google.com,g.page,goo.gl,maps.app.goo.gl', 'The Google review link');
  v_facebook := private.review_link(p->>'facebook_review_url', 'facebook.com,fb.com,fb.me', 'The Facebook review link');
  if v_sender is not null and (char_length(v_sender) > 80 or v_sender ~ '[<>"\r\n]') then
    raise exception 'The sender name can be up to 80 characters, without < > or quotes.' using errcode = '22023';
  end if;
  if v_reply_to is not null and not private.review_email_ok(v_reply_to) then
    raise exception 'The reply-to email isn''t a valid email address.' using errcode = '22023';
  end if;
  if v_feedback is not null and not private.review_email_ok(v_feedback) then
    raise exception 'The feedback email isn''t a valid email address.' using errcode = '22023';
  end if;
  if p ? 'email_subject' and (v_subject is null or char_length(v_subject) > 150 or v_subject ~ '[\r\n]') then
    raise exception 'Write an email subject of up to 150 characters on one line.' using errcode = '22023';
  end if;
  if p ? 'email_body' and (v_email is null or char_length(v_email) > 2000 or position('{link}' in v_email) = 0) then
    raise exception 'The email needs {link} and can be up to 2,000 characters.' using errcode = '22023';
  end if;
  if p ? 'sms_body' and (v_sms is null or char_length(v_sms) > 320 or position('{link}' in v_sms) = 0) then
    raise exception 'The text message needs {link} and can be up to 320 characters.' using errcode = '22023';
  end if;
  begin
    v_days := coalesce(nullif(p->>'reminder_days', '')::integer, 3);
  exception when invalid_text_representation then
    raise exception 'The reminder is a number of days.' using errcode = '22023';
  end;
  if v_days not between 0 and 14 then
    raise exception 'The reminder can be 0 (off) to 14 days.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_tone, '')) > 300 then raise exception 'Keep the reply style under 300 characters.' using errcode = '22023'; end if;
  if char_length(coalesce(v_signoff, '')) > 120 then raise exception 'Keep the sign-off under 120 characters.' using errcode = '22023'; end if;

  insert into public.review_settings as s (client_id, google_review_url, facebook_review_url, sender_name,
    reply_to_email, email_subject, email_body, sms_body, reminder_days, feedback_email, reply_tone,
    reply_signoff, auto_draft, updated_by)
  values (p_client_id, v_google, v_facebook, v_sender, v_reply_to,
    coalesce(v_subject, 'How did we do, {first_name}?'),
    coalesce(v_email, E'Hi {first_name},\n\nThank you for choosing {business}. Could you take a minute to tell us how we did? It really helps.\n\n{link}\n\nThank you,\n{business}'),
    coalesce(v_sms, 'Hi {first_name}, thanks for choosing {business}! How did we do? {link}'),
    v_days, v_feedback, v_tone, v_signoff, coalesce((p->>'auto_draft')::boolean, true),
    private.current_member_or_null())
  on conflict (client_id) do update set
    google_review_url = case when p ? 'google_review_url' then v_google else s.google_review_url end,
    facebook_review_url = case when p ? 'facebook_review_url' then v_facebook else s.facebook_review_url end,
    sender_name = case when p ? 'sender_name' then v_sender else s.sender_name end,
    reply_to_email = case when p ? 'reply_to_email' then v_reply_to else s.reply_to_email end,
    email_subject = case when p ? 'email_subject' then v_subject else s.email_subject end,
    email_body = case when p ? 'email_body' then v_email else s.email_body end,
    sms_body = case when p ? 'sms_body' then v_sms else s.sms_body end,
    reminder_days = case when p ? 'reminder_days' then v_days else s.reminder_days end,
    feedback_email = case when p ? 'feedback_email' then v_feedback else s.feedback_email end,
    reply_tone = case when p ? 'reply_tone' then v_tone else s.reply_tone end,
    reply_signoff = case when p ? 'reply_signoff' then v_signoff else s.reply_signoff end,
    auto_draft = case when p ? 'auto_draft' then coalesce((p->>'auto_draft')::boolean, s.auto_draft) else s.auto_draft end,
    updated_by = excluded.updated_by, updated_at = now();

  insert into public.activity_log (actor_id, client_id, action, meta)
  values (private.current_member_or_null(), p_client_id, 'reviews.settings_updated', '{}');
end;
$$;

-- Turns the job-system intake URL on (a new key, which turns the old URL off) or off.
create or replace function public.set_review_intake(p_client_id uuid, p_on boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v text := case when p_on then private.review_random_key(32) end;
begin
  perform private.require_reviews_admin(p_client_id);
  insert into public.review_settings as s (client_id, intake_token, updated_by)
  values (p_client_id, v, private.current_member_or_null())
  on conflict (client_id) do update set intake_token = v, updated_by = excluded.updated_by, updated_at = now();
  insert into public.activity_log (actor_id, client_id, action, meta)
  values (private.current_member_or_null(), p_client_id, 'reviews.intake_changed', jsonb_build_object('on', p_on));
  return v;
end;
$$;

-- Adds customers (one, or up to 500 from a CSV). p_channels: '{}' (a link the team shares),
-- or email and/or sms. p_consent: the person confirmed these are real customers who agreed to
-- be contacted. Returns {created, ids, skipped: [{row, name, reason}]}.
create or replace function public.create_review_requests(
  p_client_id uuid, p_rows jsonb, p_channels text[], p_source text, p_link_base text, p_consent boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_i integer := 0;
  v_ids uuid[] := '{}';
  v_skipped jsonb := '[]';
  v_seen text[] := '{}';
  v_email text;
  v_phone text;
  r record;
  v_actor uuid := private.current_member_or_null();
begin
  perform private.require_reviews_worker(p_client_id);
  if not coalesce(p_consent, false) then
    raise exception 'Confirm these are customers of the business who agreed to be contacted.' using errcode = '22023';
  end if;
  if p_source not in ('manual', 'csv') then raise exception 'Unknown source.' using errcode = '22023'; end if;
  if p_channels is null or not (p_channels <@ array['email', 'sms']::text[]) then
    raise exception 'Unknown channel.' using errcode = '22023';
  end if;
  if p_link_base is null or p_link_base !~ '^https?://[A-Za-z0-9.:-]+$' or char_length(p_link_base) > 200 then
    raise exception 'Bad link base.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Add at least one customer.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'Upload at most 500 customers at a time.' using errcode = '22023';
  end if;
  if (select stage from public.clients where id = p_client_id) in ('paused', 'churned') then
    raise exception 'This client is paused or has left.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_email := nullif(lower(btrim(coalesce(v_row->>'email', ''))), '');
    v_phone := nullif(regexp_replace(coalesce(v_row->>'phone', ''), '[^0-9+]', '', 'g'), '');
    if v_email = any (v_seen) or v_phone = any (v_seen) then
      v_skipped := v_skipped || jsonb_build_object('row', v_i, 'name', left(v_row->>'name', 120), 'reason', 'duplicate');
      continue;
    end if;
    select * into r from private.review_create_one(p_client_id, v_row, p_channels, p_source, p_link_base, v_actor);
    if r.o_id is null then
      v_skipped := v_skipped || jsonb_build_object('row', v_i, 'name', left(v_row->>'name', 120), 'reason', r.o_reason);
    else
      v_ids := v_ids || r.o_id;
      v_seen := v_seen || array_remove(array[v_email, v_phone], null);
    end if;
  end loop;

  if cardinality(v_ids) > 0 then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (v_actor, p_client_id, 'review_requests.created', jsonb_build_object(
      'count', cardinality(v_ids), 'source', p_source, 'channels', to_jsonb(p_channels),
      'name', case when cardinality(v_ids) = 1 then (select customer_name from public.review_requests where id = v_ids[1]) end));
  end if;
  return jsonb_build_object('created', cardinality(v_ids), 'ids', to_jsonb(v_ids), 'skipped', v_skipped);
end;
$$;

create or replace function public.cancel_review_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests;
begin
  select * into r from public.review_requests where id = p_id;
  if r.id is null then raise exception 'Request not found.' using errcode = 'P0002'; end if;
  perform private.require_reviews_worker(r.client_id);
  if r.status not in ('queued', 'failed') then
    raise exception 'Only requests that haven''t gone out can be cancelled.' using errcode = '22023';
  end if;
  -- Part of it already went out (an email, with the text waiting for morning): keep it sent.
  update public.review_requests
  set status = case when sent_at is not null then 'sent' else 'cancelled' end::public.review_request_status,
      claimed_at = null, updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.retry_review_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests;
begin
  select * into r from public.review_requests where id = p_id;
  if r.id is null then raise exception 'Request not found.' using errcode = 'P0002'; end if;
  perform private.require_reviews_worker(r.client_id);
  if r.status <> 'failed' then raise exception 'Only failed requests can be sent again.' using errcode = '22023'; end if;
  if r.stopped_at is not null then raise exception 'This customer asked not to be contacted.' using errcode = '22023'; end if;
  update public.review_requests
  set status = 'queued', send_after = now(), claimed_at = null, attempts = 0, last_error = null, updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.handle_review_feedback(p_id uuid, p_handled boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into r from public.review_requests where id = p_id;
  if r.id is null or r.feedback_at is null then raise exception 'Feedback not found.' using errcode = 'P0002'; end if;
  perform private.require_reviews_worker(r.client_id);
  if char_length(coalesce(v_note, '')) > 500 then raise exception 'Keep the note under 500 characters.' using errcode = '22023'; end if;
  update public.review_requests
  set feedback_handled_at = case when p_handled then coalesce(feedback_handled_at, now()) end,
      feedback_handled_by = case when p_handled then coalesce(feedback_handled_by, private.current_member_or_null()) end,
      feedback_note = v_note,
      updated_at = now()
  where id = p_id;
end;
$$;

-- Saves (or clears) a reply draft. p_source 'ai' when it came from Claude unchanged.
create or replace function public.save_review_draft(p_review_id uuid, p_text text, p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reviews;
  v text := nullif(btrim(coalesce(p_text, '')), '');
begin
  select * into r from public.reviews where id = p_review_id;
  if r.id is null then raise exception 'Review not found.' using errcode = 'P0002'; end if;
  perform private.require_reviews_worker(r.client_id);
  if char_length(coalesce(v, '')) > 4000 then raise exception 'Keep the reply under 4,000 characters.' using errcode = '22023'; end if;
  if p_source not in ('ai', 'team') then raise exception 'Unknown source.' using errcode = '22023'; end if;
  update public.reviews
  set draft_text = v, draft_source = case when v is null then null else p_source end,
      draft_at = case when v is null then null else now() end,
      draft_by = case when v is null then null else private.current_member_or_null() end
  where id = p_review_id;
end;
$$;

-- Starts posting (or deleting) a reply: one at a time per review. The server then calls Zernio,
-- stores the review with zernio_store_reviews and closes it with review_finish_reply.
create or replace function public.review_claim_reply(p_review_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reviews;
begin
  select * into r from public.reviews where id = p_review_id for update;
  if r.id is null then raise exception 'Review not found.' using errcode = 'P0002'; end if;
  perform private.require_reviews_worker(r.client_id);
  if r.deleted_at is not null then raise exception 'This review was removed from the platform.' using errcode = '22023'; end if;
  if r.posting_at is not null and r.posting_at > now() - interval '2 minutes' then
    raise exception 'A reply to this review is being posted right now.' using errcode = '55P03';
  end if;
  if r.social_account_id is null or not exists (
    select 1 from public.social_accounts a where a.id = r.social_account_id and a.status = 'connected'
  ) then
    raise exception 'The account this review is on isn''t connected. Reconnect it in Connections.' using errcode = '22023';
  end if;
  update public.reviews set posting_at = now(), reply_error = null where id = p_review_id;
  return jsonb_build_object('client_id', r.client_id, 'zernio_review_id', r.zernio_review_id, 'platform', r.platform,
    'has_reply', r.has_reply);
end;
$$;

-- ===========================================================================
-- Service role: Zernio mirror
-- ===========================================================================

-- Upserts reviews of one client from Zernio. Rows: zernio_review_id, zernio_account_id,
-- platform, rating, recommendation, reviewer_name, reviewer_photo_url, anonymous, body, photos,
-- posted_at, edited_at, has_reply, reply_text, reply_at, deleted. p_quiet (the first import):
-- no history, alerts or notifications. Returns {inserted, updated, fresh: [ids of new reviews
-- from the last 14 days with no reply]}.
create or replace function public.zernio_store_reviews(p_client_id uuid, p_rows jsonb, p_quiet boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_acc public.social_accounts;
  v_old public.reviews;
  v_id uuid;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_fresh uuid[] := '{}';
  v_rating smallint;
  v_posted timestamptz;
  v_has_reply boolean;
  v_deleted boolean;
  v_slug text;
  v_label text;
begin
  select slug into v_slug from public.clients where id = p_client_id;
  if v_slug is null then raise exception 'Unknown client.' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be an array.' using errcode = '22023'; end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    select * into v_acc from public.social_accounts a
    where a.client_id = p_client_id and a.zernio_account_id = v_row->>'zernio_account_id'
      and a.platform in ('googlebusiness', 'facebook');
    if v_acc.id is null then continue; end if;
    if coalesce(v_row->>'zernio_review_id', '') = '' or char_length(v_row->>'zernio_review_id') > 400 then continue; end if;

    v_rating := case when (v_row->>'rating') ~ '^[1-5]$' then (v_row->>'rating')::smallint end;
    v_posted := coalesce(private.content_ts(v_row->>'posted_at'), now());
    v_has_reply := coalesce((v_row->>'has_reply')::boolean, false);
    v_deleted := coalesce((v_row->>'deleted')::boolean, false);

    select * into v_old from public.reviews where zernio_review_id = v_row->>'zernio_review_id';
    if v_old.id is not null and v_old.client_id <> p_client_id then continue; end if;

    insert into public.reviews as t (client_id, social_account_id, zernio_account_id, platform, zernio_review_id,
      rating, recommendation, reviewer_name, reviewer_photo_url, anonymous, body, photos, posted_at, edited_at,
      has_reply, reply_text, reply_at, deleted_at, synced_at)
    values (p_client_id, v_acc.id, v_acc.zernio_account_id, v_acc.platform, v_row->>'zernio_review_id',
      v_rating,
      case when v_row->>'recommendation' in ('true', 'false') then (v_row->>'recommendation')::boolean end,
      left(nullif(btrim(v_row->>'reviewer_name'), ''), 200),
      case when (v_row->>'reviewer_photo_url') ~ '^https://' and char_length(v_row->>'reviewer_photo_url') <= 2000 then v_row->>'reviewer_photo_url' end,
      coalesce((v_row->>'anonymous')::boolean, false),
      left(nullif(btrim(v_row->>'body'), ''), 10000),
      coalesce(array(
        select left(x, 2000) from jsonb_array_elements_text(coalesce(v_row->'photos', '[]')) x
        where x ~ '^https://' limit 20), '{}'),
      v_posted, private.content_ts(v_row->>'edited_at'),
      v_has_reply,
      case when v_has_reply then left(nullif(v_row->>'reply_text', ''), 4096) end,
      case when v_has_reply then private.content_ts(v_row->>'reply_at') end,
      case when v_deleted then now() end, now())
    on conflict (zernio_review_id) do update set
      social_account_id = excluded.social_account_id,
      rating = excluded.rating, recommendation = excluded.recommendation,
      reviewer_name = excluded.reviewer_name, reviewer_photo_url = excluded.reviewer_photo_url,
      anonymous = excluded.anonymous, body = excluded.body, photos = excluded.photos,
      posted_at = excluded.posted_at, edited_at = excluded.edited_at,
      has_reply = excluded.has_reply, reply_text = excluded.reply_text, reply_at = excluded.reply_at,
      replied_by = case when excluded.has_reply then t.replied_by end,
      -- A review that got its reply (anywhere) doesn't need the draft any more.
      draft_text = case when excluded.has_reply and not t.has_reply then null else t.draft_text end,
      draft_source = case when excluded.has_reply and not t.has_reply then null else t.draft_source end,
      deleted_at = case when v_deleted then coalesce(t.deleted_at, now()) end,
      synced_at = now()
    returning id into v_id;

    if v_old.id is null then
      v_inserted := v_inserted + 1;
      if not p_quiet and v_posted > now() - interval '14 days' and not v_deleted then
        v_label := case v_acc.platform when 'googlebusiness' then 'Google' else 'Facebook' end;
        insert into public.activity_log (actor_id, client_id, action, meta)
        values (null, p_client_id, 'review.received', jsonb_strip_nulls(jsonb_build_object(
          'review_id', v_id, 'rating', v_rating, 'platform', v_acc.platform,
          'reviewer', left(private.review_first_name(v_row->>'reviewer_name'), 60))));
        if not v_has_reply then
          v_fresh := v_fresh || v_id;
          if v_rating is not null and v_rating <= 3 then
            perform private.raise_alert(p_client_id, 'review:' || v_id, 'needs_look',
              format('New %s-star %s review', v_rating, v_label),
              'Reply soon: a calm, helpful reply shows other customers the business cares.',
              'Reply', '/clients/' || v_slug || '/reviews?show=unreplied');
            perform private.notify_client_owner(p_client_id, 'review_low');
          end if;
        end if;
      end if;
    else
      v_updated := v_updated + 1;
    end if;

    if v_has_reply or v_deleted then
      perform private.resolve_alert('review:' || v_id);
    end if;
  end loop;

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'fresh', to_jsonb(v_fresh));
end;
$$;

-- Closes a reply started by review_claim_reply. p_action 'replied' or 'deleted'.
create or replace function public.review_finish_reply(p_review_id uuid, p_actor uuid, p_action text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reviews;
begin
  select * into r from public.reviews where id = p_review_id;
  if r.id is null then return; end if;
  if p_error is not null then
    update public.reviews set posting_at = null, reply_error = left(p_error, 1000) where id = p_review_id;
    return;
  end if;
  update public.reviews
  set posting_at = null, reply_error = null,
      replied_by = case when p_action = 'replied' then p_actor end,
      draft_text = case when p_action = 'replied' then null else draft_text end,
      draft_source = case when p_action = 'replied' then null else draft_source end
  where id = p_review_id;
  insert into public.activity_log (actor_id, client_id, action, meta)
  values (p_actor, r.client_id, case when p_action = 'replied' then 'review.replied' else 'review.reply_deleted' end,
    jsonb_strip_nulls(jsonb_build_object('review_id', r.id, 'rating', r.rating, 'platform', r.platform,
      'reviewer', left(private.review_first_name(r.reviewer_name), 60))));
end;
$$;

-- Records a sync of one client (or its error).
create or replace function public.review_mark_synced(p_client_id uuid, p_full boolean, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.review_settings as s (client_id, reviews_synced_at, reviews_imported_at, sync_error)
  values (p_client_id, now(), case when p_full and p_error is null then now() end, left(p_error, 500))
  on conflict (client_id) do update set
    reviews_synced_at = now(),
    reviews_imported_at = case when p_full and p_error is null then now() else s.reviews_imported_at end,
    sync_error = left(p_error, 500)
$$;

-- ===========================================================================
-- Service role: sending
-- ===========================================================================

-- What the sender needs for each claimed request.
create or replace function private.review_send_rows(p_ids uuid[], p_kind text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'kind', p_kind, 'id', r.id, 'client_id', r.client_id, 'token', r.token, 'link_base', r.link_base,
    'customer_name', r.customer_name, 'email', r.email, 'phone', r.phone, 'channels', to_jsonb(r.channels),
    'attempts', r.attempts, 'email_sent', r.email_sent_at is not null, 'sms_sent', r.sms_sent_at is not null,
    'business', coalesce(nullif(btrim(bp.business_name), ''), c.name),
    'sender_name', coalesce(s.sender_name, nullif(btrim(bp.business_name), ''), c.name),
    'reply_to', coalesce(s.reply_to_email, bp.public_email, bp.contact_email),
    'email_subject', coalesce(s.email_subject, 'How did we do, {first_name}?'),
    'email_body', coalesce(s.email_body, E'Hi {first_name},\n\nThank you for choosing {business}. Could you take a minute to tell us how we did? It really helps.\n\n{link}\n\nThank you,\n{business}'),
    'sms_body', coalesce(s.sms_body, 'Hi {first_name}, thanks for choosing {business}! How did we do? {link}'),
    'timezone', coalesce(cs.timezone, 'America/Phoenix'),
    'stopped', exists (select 1 from public.review_opt_outs o where o.client_id = r.client_id and o.address in (r.email, r.phone))
  )), '[]')
  from public.review_requests r
  join public.clients c on c.id = r.client_id
  left join public.client_business_profiles bp on bp.client_id = r.client_id
  left join public.review_settings s on s.client_id = r.client_id
  left join public.content_settings cs on cs.client_id = r.client_id
  where r.id = any (p_ids)
$$;

-- Claims queued requests that are due (or exactly p_ids, right after they were created).
create or replace function public.review_claim_sends(p_limit integer, p_ids uuid[] default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  with picked as (
    select r.id from public.review_requests r
    join public.clients c on c.id = r.client_id
    where r.status = 'queued' and r.send_after <= now()
      and (r.claimed_at is null or r.claimed_at < now() - interval '10 minutes')
      and c.stage not in ('paused', 'churned')
      and (p_ids is null or r.id = any (p_ids))
    order by r.send_after
    limit least(greatest(coalesce(p_limit, 20), 1), 200)
    for update of r skip locked
  ), marked as (
    update public.review_requests r
    set claimed_at = now(), attempts = r.attempts + 1, updated_at = now()
    from picked where r.id = picked.id
    returning r.id
  )
  select array_agg(id) into v_ids from marked;
  return private.review_send_rows(coalesce(v_ids, '{}'), 'request');
end;
$$;

-- Claims due reminders: sent, nothing done yet on the page, not stopped. Marks them sent first,
-- so a reminder never goes twice.
create or replace function public.review_claim_reminders(p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  with picked as (
    select r.id from public.review_requests r
    join public.clients c on c.id = r.client_id
    where r.status = 'sent' and r.reminder_sent_at is null and r.reminder_due_at <= now()
      and cardinality(r.channels) > 0 and r.rating is null and r.google_clicked_at is null
      and r.facebook_clicked_at is null and r.feedback_at is null and r.stopped_at is null
      and c.stage not in ('paused', 'churned')
    order by r.reminder_due_at
    limit least(greatest(coalesce(p_limit, 20), 1), 200)
    for update of r skip locked
  ), marked as (
    update public.review_requests r set reminder_sent_at = now(), updated_at = now()
    from picked where r.id = picked.id
    returning r.id
  )
  select array_agg(id) into v_ids from marked;
  return private.review_send_rows(coalesce(v_ids, '{}'), 'reminder');
end;
$$;

-- Stores what happened when sending. p: kind ('request' | 'reminder'), email_id, sms_id,
-- error, permanent (don't retry), defer_until (quiet hours: try again then), stop_address
-- (Twilio said the number opted out).
create or replace function public.review_store_send(p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests;
  v_ok boolean := coalesce(p->>'email_id', p->>'sms_id') is not null;
  v_days smallint;
  v_err text := left(nullif(p->>'error', ''), 1000);
  v_defer timestamptz := private.content_ts(p->>'defer_until');
begin
  select * into r from public.review_requests where id = p_id for update;
  if r.id is null then return; end if;

  if nullif(p->>'stop_address', '') is not null then
    insert into public.review_opt_outs (client_id, address, source)
    values (r.client_id, p->>'stop_address', 'sms_stop') on conflict do nothing;
    update public.review_requests set stopped_at = coalesce(stopped_at, now()) where id = p_id;
  end if;

  if p->>'kind' = 'reminder' then
    update public.review_requests set last_error = v_err, updated_at = now() where id = p_id;
    return;
  end if;
  if r.status <> 'queued' then return; end if;

  select coalesce(s.reminder_days, 3) into v_days from public.review_settings s where s.client_id = r.client_id;
  v_days := coalesce(v_days, 3);

  if v_ok then
    update public.review_requests
    set status = case when v_defer is null then 'sent'::public.review_request_status else 'queued' end,
        sent_at = coalesce(sent_at, now()),
        email_sent_at = case when p->>'email_id' is not null then now() else email_sent_at end,
        sms_sent_at = case when p->>'sms_id' is not null then now() else sms_sent_at end,
        email_message_id = coalesce(left(p->>'email_id', 200), email_message_id),
        sms_message_id = coalesce(left(p->>'sms_id', 200), sms_message_id),
        reminder_due_at = case when v_days > 0 then coalesce(reminder_due_at, now() + make_interval(days => v_days)) end,
        send_after = coalesce(v_defer, send_after),
        claimed_at = null, last_error = v_err, updated_at = now()
    where id = p_id;
  elsif v_defer is not null then
    update public.review_requests
    set send_after = v_defer, claimed_at = null, attempts = greatest(attempts - 1, 0), updated_at = now()
    where id = p_id;
  elsif coalesce((p->>'permanent')::boolean, false) or r.attempts >= 3 then
    -- One channel already went out (the other failed): the request still counts as sent.
    update public.review_requests
    set status = case when r.sent_at is not null then 'sent' else 'failed' end::public.review_request_status,
        claimed_at = null, last_error = coalesce(v_err, 'Couldn''t be sent.'), updated_at = now()
    where id = p_id;
  else
    update public.review_requests
    set send_after = now() + make_interval(mins => 15 * r.attempts), claimed_at = null, last_error = v_err, updated_at = now()
    where id = p_id;
  end if;
end;
$$;

-- Private feedback waiting to be emailed to the business owner (feedback_email). Marks it first.
create or replace function public.review_claim_feedback_emails(p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  with picked as (
    select r.id from public.review_requests r
    join public.review_settings s on s.client_id = r.client_id
    where r.feedback_at is not null and r.feedback_emailed_at is null and s.feedback_email is not null
    order by r.feedback_at
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
    for update of r skip locked
  ), marked as (
    update public.review_requests r set feedback_emailed_at = now()
    from picked where r.id = picked.id
    returning r.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'client_id', m.client_id, 'to', s.feedback_email,
    'business', coalesce(nullif(btrim(bp.business_name), ''), c.name),
    'customer_name', m.customer_name, 'email', m.email, 'phone', m.phone, 'rating', m.rating,
    'feedback', m.feedback, 'contact_ok', m.contact_ok, 'job_note', m.job_note, 'feedback_at', m.feedback_at
  )), '[]') into v
  from marked m
  join public.clients c on c.id = m.client_id
  join public.review_settings s on s.client_id = m.client_id
  left join public.client_business_profiles bp on bp.client_id = m.client_id;
  return v;
end;
$$;

-- A request from the client's job system (Zapier/webhook). The route checks the body and
-- passes the channels it can send.
create or replace function public.review_intake_create(p_token text, p_row jsonb, p_channels text[], p_link_base text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid;
  r record;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9]{32}$' then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  select s.client_id into v_client from public.review_settings s
  join public.clients c on c.id = s.client_id
  where s.intake_token = p_token and c.stage not in ('paused', 'churned');
  if v_client is null then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  if p_link_base is null or p_link_base !~ '^https?://[A-Za-z0-9.:-]+$' then return jsonb_build_object('ok', false, 'reason', 'bad_link'); end if;
  select * into r from private.review_create_one(v_client, p_row, coalesce(p_channels, '{}'), 'intake', p_link_base, null);
  if r.o_id is null then return jsonb_build_object('ok', false, 'reason', r.o_reason, 'client_id', v_client); end if;
  insert into public.activity_log (actor_id, client_id, action, meta)
  values (null, v_client, 'review_requests.created', jsonb_build_object('count', 1, 'source', 'intake',
    'channels', to_jsonb(coalesce(p_channels, '{}')), 'name', left(p_row->>'name', 120)));
  return jsonb_build_object('ok', true, 'id', r.o_id, 'client_id', v_client);
end;
$$;

-- ===========================================================================
-- The customer's page (/r/<token>, anon): token-checked, throttled
-- ===========================================================================

create or replace function private.review_page_data(r public.review_requests)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'business', coalesce(nullif(btrim(bp.business_name), ''), c.name),
    'first_name', private.review_first_name(r.customer_name),
    'google', s.google_review_url is not null,
    'facebook', s.facebook_review_url is not null,
    'rating', r.rating,
    'feedback_sent', r.feedback_at is not null,
    'stopped', r.stopped_at is not null,
    'can_stop', cardinality(r.channels) > 0
  )
  from public.clients c
  left join public.client_business_profiles bp on bp.client_id = c.id
  left join public.review_settings s on s.client_id = c.id
  where c.id = r.client_id
$$;

create or replace function private.review_page_row(p_token text)
returns public.review_requests
language sql
stable
security definer
set search_path = ''
as $$
  select r.* from public.review_requests r
  where p_token ~ '^[A-Za-z0-9]{22}$' and r.token = p_token and r.sent_at is not null
$$;

create or replace function public.review_page_get(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests := private.review_page_row(p_token);
begin
  if r.id is null then return null; end if;
  if r.opened_at is null then
    update public.review_requests set opened_at = now() where id = r.id;
  end if;
  return private.review_page_data(r);
end;
$$;

create or replace function public.review_page_rate(p_token text, p_rating integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests := private.review_page_row(p_token);
begin
  if r.id is null then return null; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Pick 1 to 5 stars.' using errcode = '22023'; end if;
  if r.page_writes >= 30 then raise exception 'Too many changes. Try again later.' using errcode = '54000'; end if;
  update public.review_requests
  set rating = p_rating, rated_at = now(), opened_at = coalesce(opened_at, now()),
      page_writes = page_writes + 1, updated_at = now()
  where id = r.id
  returning * into r;
  return private.review_page_data(r);
end;
$$;

create or replace function public.review_page_feedback(p_token text, p_text text, p_contact_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests := private.review_page_row(p_token);
  v text := btrim(coalesce(p_text, ''));
begin
  if r.id is null then return null; end if;
  if r.rating is null then raise exception 'Pick a star rating first.' using errcode = '22023'; end if;
  if r.feedback_at is not null then return private.review_page_data(r); end if;
  if char_length(v) < 2 then raise exception 'Tell us a little about what happened.' using errcode = '22023'; end if;
  if char_length(v) > 5000 then raise exception 'Keep it under 5,000 characters.' using errcode = '22023'; end if;
  if r.page_writes >= 30 then raise exception 'Too many changes. Try again later.' using errcode = '54000'; end if;
  update public.review_requests
  set feedback = v, contact_ok = coalesce(p_contact_ok, false), feedback_at = now(),
      page_writes = page_writes + 1, updated_at = now()
  where id = r.id
  returning * into r;
  return private.review_page_data(r);
end;
$$;

-- Records the click and returns where to send the customer (only the client's saved link).
create or replace function public.review_page_click(p_token text, p_target text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests := private.review_page_row(p_token);
  v_url text;
begin
  if r.id is null or p_target not in ('google', 'facebook') then return null; end if;
  select case when p_target = 'google' then s.google_review_url else s.facebook_review_url end into v_url
  from public.review_settings s where s.client_id = r.client_id;
  if v_url is null then return null; end if;
  update public.review_requests
  set google_clicked_at = case when p_target = 'google' then coalesce(google_clicked_at, now()) else google_clicked_at end,
      facebook_clicked_at = case when p_target = 'facebook' then coalesce(facebook_clicked_at, now()) else facebook_clicked_at end,
      opened_at = coalesce(opened_at, now()), updated_at = now()
  where id = r.id;
  return v_url;
end;
$$;

-- "Don't send me these": this customer's email and phone get nothing more from this client.
create or replace function public.review_page_stop(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.review_requests := private.review_page_row(p_token);
begin
  if r.id is null then return null; end if;
  insert into public.review_opt_outs (client_id, address, source)
  select r.client_id, a, 'link' from unnest(array[r.email, r.phone]) a where a is not null
  on conflict do nothing;
  update public.review_requests
  set stopped_at = coalesce(stopped_at, now()), updated_at = now()
  where client_id = r.client_id and (id = r.id or (email is not null and email = r.email) or (phone is not null and phone = r.phone));
  update public.review_requests
  set status = 'cancelled', claimed_at = null, updated_at = now()
  where client_id = r.client_id and status = 'queued' and sent_at is null
    and ((email is not null and email = r.email) or (phone is not null and phone = r.phone));
  select * into r from public.review_requests where id = r.id;
  return private.review_page_data(r);
end;
$$;

-- ===========================================================================
-- Triggers: work items, alerts, notifications, history
-- ===========================================================================

create or replace function private.review_request_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_first text := private.review_first_name(new.customer_name);
begin
  -- Work item: once, when the request first goes out.
  if new.sent_at is not null and (tg_op = 'INSERT' or old.sent_at is null) then
    insert into public.work_items (client_id, kind, quantity, delivered_on, title, source, source_id, created_by)
    values (new.client_id, 'review_requests', 1, (new.sent_at at time zone 'America/Phoenix')::date,
      left('Review request: ' || new.customer_name, 200), 'review_request', new.id, new.created_by)
    on conflict (source, source_id, client_id) where source_id is not null do nothing;
  end if;
  if tg_op = 'INSERT' then return null; end if;

  if new.rating is not null and old.rating is null then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (null, new.client_id, 'review_request.rated',
      jsonb_build_object('request_id', new.id, 'rating', new.rating, 'name', v_first));
  end if;

  if new.feedback_at is not null and old.feedback_at is null then
    select slug into v_slug from public.clients where id = new.client_id;
    perform private.raise_alert(new.client_id, 'review_feedback:' || new.id, 'action_needed',
      format('Private feedback from %s (%s star%s)', v_first, coalesce(new.rating, 0), case when new.rating = 1 then '' else 's' end),
      'A customer told you what went wrong. Read it and get in touch before it turns into a public review.',
      'Read feedback', '/clients/' || v_slug || '/reviews?tab=feedback');
    perform private.notify_client_owner(new.client_id, 'review_feedback');
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (null, new.client_id, 'review_request.feedback',
      jsonb_build_object('request_id', new.id, 'rating', new.rating, 'name', v_first));
  end if;

  if new.feedback_handled_at is not null and old.feedback_handled_at is null then
    perform private.resolve_alert('review_feedback:' || new.id);
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (new.feedback_handled_by, new.client_id, 'review_request.feedback_handled',
      jsonb_build_object('request_id', new.id, 'name', v_first));
  elsif new.feedback_handled_at is null and old.feedback_handled_at is not null and new.feedback_at is not null then
    select slug into v_slug from public.clients where id = new.client_id;
    perform private.raise_alert(new.client_id, 'review_feedback:' || new.id, 'action_needed',
      format('Private feedback from %s (%s star%s)', v_first, coalesce(new.rating, 0), case when new.rating = 1 then '' else 's' end),
      'A customer told you what went wrong. Read it and get in touch before it turns into a public review.',
      'Read feedback', '/clients/' || v_slug || '/reviews?tab=feedback');
  end if;
  return null;
end;
$$;

create trigger review_requests_after_write
  after insert or update of sent_at, rating, feedback_at, feedback_handled_at on public.review_requests
  for each row execute function private.review_request_after_write();

-- A deleted review (client removed) takes its alert with it.
create or replace function private.review_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.resolve_alert('review:' || old.id);
  return null;
end;
$$;

create trigger reviews_after_delete
  after delete on public.reviews
  for each row execute function private.review_after_delete();

-- ===========================================================================
-- Grants
-- ===========================================================================
do $$
declare
  f text;
begin
  foreach f in array array[
    'private.require_reviews_worker(uuid)', 'private.require_reviews_admin(uuid)',
    'private.review_random_key(integer)', 'private.review_email_ok(text)', 'private.review_link(text, text, text)',
    'private.review_first_name(text)', 'private.review_create_one(uuid, jsonb, text[], text, text, uuid)',
    'private.review_send_rows(uuid[], text)', 'private.review_page_data(public.review_requests)',
    'private.review_page_row(text)', 'private.review_request_after_write()', 'private.review_after_delete()',
    'public.save_review_settings(uuid, jsonb)', 'public.set_review_intake(uuid, boolean)',
    'public.create_review_requests(uuid, jsonb, text[], text, text, boolean)',
    'public.cancel_review_request(uuid)', 'public.retry_review_request(uuid)',
    'public.handle_review_feedback(uuid, boolean, text)', 'public.save_review_draft(uuid, text, text)',
    'public.review_claim_reply(uuid)', 'public.zernio_store_reviews(uuid, jsonb, boolean)',
    'public.review_finish_reply(uuid, uuid, text, text)', 'public.review_mark_synced(uuid, boolean, text)',
    'public.review_claim_sends(integer, uuid[])', 'public.review_claim_reminders(integer)',
    'public.review_store_send(uuid, jsonb)', 'public.review_claim_feedback_emails(integer)',
    'public.review_intake_create(text, jsonb, text[], text)',
    'public.review_page_get(text)', 'public.review_page_rate(text, integer)',
    'public.review_page_feedback(text, text, boolean)', 'public.review_page_click(text, text)',
    'public.review_page_stop(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
  end loop;
  -- Team RPCs.
  foreach f in array array[
    'public.save_review_settings(uuid, jsonb)', 'public.set_review_intake(uuid, boolean)',
    'public.create_review_requests(uuid, jsonb, text[], text, text, boolean)',
    'public.cancel_review_request(uuid)', 'public.retry_review_request(uuid)',
    'public.handle_review_feedback(uuid, boolean, text)', 'public.save_review_draft(uuid, text, text)',
    'public.review_claim_reply(uuid)'
  ] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- The server, after it talks to Zernio, Resend or Twilio.
  foreach f in array array[
    'public.zernio_store_reviews(uuid, jsonb, boolean)', 'public.review_finish_reply(uuid, uuid, text, text)',
    'public.review_mark_synced(uuid, boolean, text)', 'public.review_claim_sends(integer, uuid[])',
    'public.review_claim_reminders(integer)', 'public.review_store_send(uuid, jsonb)',
    'public.review_claim_feedback_emails(integer)', 'public.review_intake_create(text, jsonb, text[], text)'
  ] loop
    execute format('revoke execute on function %s from authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  -- The customer's page (no sign-in; the token is the key).
  foreach f in array array[
    'public.review_page_get(text)', 'public.review_page_rate(text, integer)',
    'public.review_page_feedback(text, text, boolean)', 'public.review_page_click(text, text)',
    'public.review_page_stop(text)'
  ] loop
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end;
$$;
