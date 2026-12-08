-- 0087 · Monthly reports (docs/plans/monthly-report/02-data-model.md)
-- One report per client per month: a frozen snapshot of the month's numbers (data), the text
-- Claude or the team wrote (narrative), the sections hidden from the client, who it goes to,
-- and where it is in draft → approved → sent. The team reads through RLS (admins, managers and
-- viewers, like the nav entry); every write goes through the functions below. The background
-- job (service role) claims and stores; the client's page (/report/<token>, anon) only calls
-- report_page_get.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table public.client_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date and month >= date '2026-01-01'),
  status public.report_status not null default 'generating',
  -- Who asked for the current (re)generation; null = the monthly job.
  requested_by uuid references public.team_members (id) on delete set null,
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 20),
  gen_error text check (gen_error is null or char_length(gen_error) <= 1000),
  -- The frozen snapshot (ReportData in src/features/reports/types.ts).
  data jsonb check (data is null or jsonb_typeof(data) = 'object'),
  data_version smallint check (data_version is null or data_version between 1 and 100),
  data_at timestamptz,
  -- {summary, went_well[], watching[], next_month[{area, text}]}
  narrative jsonb check (narrative is null or jsonb_typeof(narrative) = 'object'),
  narrative_source text check (narrative_source is null or narrative_source in ('ai', 'team')),
  narrative_at timestamptz,
  narrative_by uuid references public.team_members (id) on delete set null,
  ai_error text check (ai_error is null or char_length(ai_error) <= 500),
  hidden_sections text[] not null default '{}' check (cardinality(hidden_sections) <= 11),
  recipients text[] not null default '{}' check (cardinality(recipients) <= 5),
  cc text[] not null default '{}' check (cardinality(cc) <= 5),
  message text check (message is null or char_length(message) <= 1000),
  approved_by uuid references public.team_members (id) on delete set null,
  approved_at timestamptz,
  -- The client's link (/report/<token>), set on approve and dropped on reopen.
  view_token text unique check (view_token is null or view_token ~ '^[A-Za-z0-9]{22}$'),
  viewed_at timestamptz,
  sending_at timestamptz,
  send_attempts smallint not null default 0 check (send_attempts between 0 and 100),
  send_error text check (send_error is null or char_length(send_error) <= 1000),
  sent_by uuid references public.team_members (id) on delete set null,
  sent_at timestamptz,
  sent_to text[] not null default '{}',
  email_message_id text check (email_message_id is null or char_length(email_message_id) <= 200),
  -- The PDF that was emailed, in the private client-reports bucket.
  pdf_path text check (pdf_path is null or char_length(pdf_path) <= 300),
  pdf_bytes integer check (pdf_bytes is null or pdf_bytes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month)
);
comment on table public.client_reports is 'Monthly client reports: frozen numbers, the text, hidden sections, recipients and draft → approved → sent.';

create index client_reports_month_idx on public.client_reports (month);
create index client_reports_queue_idx on public.client_reports (requested_at) where status = 'generating';
create index client_reports_requested_by_idx on public.client_reports (requested_by);
create index client_reports_narrative_by_idx on public.client_reports (narrative_by);
create index client_reports_approved_by_idx on public.client_reports (approved_by);
create index client_reports_sent_by_idx on public.client_reports (sent_by);

alter table public.client_reports enable row level security;
create policy "Admins, managers and viewers see reports of clients they can see"
  on public.client_reports for select to authenticated
  using ((select private.has_role('{admin,manager,viewer}')) and private.can_see_client(client_id));

revoke insert, update, delete on public.client_reports from authenticated;
revoke all on public.client_reports from anon;

-- The emailed PDFs. Private, and no policies: only the server (service role) reads and writes it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-reports', 'client-reports', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

-- ===========================================================================
-- Helpers
-- ===========================================================================

create or replace function private.require_report_manager(p_client_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('{admin,manager}') or not private.can_see_client(p_client_id) then
    raise exception 'Only admins and account managers can change monthly reports.' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.report_sections()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['summary', 'rankings', 'gbp', 'ai', 'traffic', 'backlinks', 'content', 'social', 'reviews', 'work', 'next']
$$;

-- "November 2026"
create or replace function private.report_month_label(p_month date)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(to_char(p_month, 'FMMonth')) || ' ' || to_char(p_month, 'YYYY')
$$;

-- A cleaned narrative, or an exception naming what's wrong.
create or replace function private.report_clean_narrative(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_summary text;
  v_list text;
  v_items jsonb;
  v_out jsonb;
  v_next jsonb := '[]'::jsonb;
  e jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'The report text is missing.' using errcode = '22023';
  end if;
  v_summary := btrim(coalesce(p->>'summary', ''));
  if char_length(v_summary) > 2000 then
    raise exception 'The summary is too long (2,000 characters at most).' using errcode = '22023';
  end if;
  v_out := jsonb_build_object('summary', v_summary);

  foreach v_list in array array['went_well', 'watching'] loop
    v_items := coalesce(p->v_list, '[]'::jsonb);
    if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 6 then
      raise exception 'Up to 6 points in each list.' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object(v_list, coalesce((
      select jsonb_agg(left(btrim(x), 400))
      from jsonb_array_elements_text(v_items) x
      where btrim(x) <> ''
    ), '[]'::jsonb));
  end loop;

  v_items := coalesce(p->'next_month', '[]'::jsonb);
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 8 then
    raise exception 'Up to 8 areas in next month''s plan.' using errcode = '22023';
  end if;
  for e in select * from jsonb_array_elements(v_items) loop
    if jsonb_typeof(e) = 'object' and btrim(coalesce(e->>'text', '')) <> '' then
      v_next := v_next || jsonb_build_array(jsonb_build_object(
        'area', left(btrim(coalesce(e->>'area', '')), 60),
        'text', left(btrim(e->>'text'), 600)));
    end if;
  end loop;
  return v_out || jsonb_build_object('next_month', v_next);
end;
$$;

-- Lowercased, de-duplicated, checked email addresses.
create or replace function private.report_clean_emails(p text[], p_label text)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text[] := '{}';
  e text;
begin
  foreach e in array coalesce(p, '{}') loop
    e := lower(btrim(e));
    continue when e = '';
    if not private.review_email_ok(e) then
      raise exception '% has an address that doesn''t look right: %', p_label, left(e, 80) using errcode = '22023';
    end if;
    if not e = any (v) then v := v || e; end if;
  end loop;
  if cardinality(v) > 5 then
    raise exception 'Up to 5 addresses in %.', lower(p_label) using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function private.report_row_for_update(p_id uuid)
returns public.client_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports;
begin
  select * into r from public.client_reports where id = p_id for update;
  if r.id is null then raise exception 'Report not found.' using errcode = 'P0002'; end if;
  perform private.require_report_manager(r.client_id);
  return r;
end;
$$;

-- ===========================================================================
-- Team
-- ===========================================================================

-- Make the report for a month, or gather its numbers again (draft, failed). Returns its id.
create or replace function public.request_report(p_client_id uuid, p_month date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_started date;
  r public.client_reports;
begin
  perform private.require_report_manager(p_client_id);
  if p_month is null or v_month <> p_month then
    raise exception 'Pick a month.' using errcode = '22023';
  end if;
  if v_month > date_trunc('month', private.agency_today())::date then
    raise exception 'That month hasn''t started yet.' using errcode = '22023';
  end if;
  select started_on into v_started from public.clients where id = p_client_id;
  if not found then raise exception 'Client not found.' using errcode = 'P0002'; end if;
  if v_month < date '2026-01-01' or (v_started is not null and v_month < date_trunc('month', v_started)::date) then
    raise exception 'This client started after that month.' using errcode = '22023';
  end if;

  select * into r from public.client_reports where client_id = p_client_id and month = v_month for update;
  if r.id is null then
    insert into public.client_reports (client_id, month, requested_by)
    values (p_client_id, v_month, (select auth.uid()))
    on conflict (client_id, month) do nothing
    returning * into r;
    if r.id is null then
      select * into r from public.client_reports where client_id = p_client_id and month = v_month;
    end if;
    return r.id;
  end if;

  if r.status in ('approved', 'sending', 'sent') then
    raise exception 'This report is approved. Reopen it before refreshing its numbers.' using errcode = '22023';
  end if;
  if r.status = 'generating' and r.claimed_at is not null and r.claimed_at > now() - interval '5 minutes' then
    return r.id;
  end if;
  update public.client_reports
  set status = 'generating', requested_by = (select auth.uid()), requested_at = now(), claimed_at = null,
      attempts = 0, gen_error = null, updated_at = now()
  where id = r.id;
  return r.id;
end;
$$;

create or replace function public.report_save_narrative(p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports := private.report_row_for_update(p_id);
begin
  if r.status not in ('draft', 'generating') or r.data is null then
    raise exception 'Only a draft report can be edited. Reopen it first.' using errcode = '22023';
  end if;
  update public.client_reports
  set narrative = private.report_clean_narrative(p), narrative_source = 'team', narrative_at = now(),
      narrative_by = (select auth.uid()), updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.report_set_hidden(p_id uuid, p_sections text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports := private.report_row_for_update(p_id);
begin
  if r.status not in ('draft', 'generating') then
    raise exception 'Only a draft report can be changed. Reopen it first.' using errcode = '22023';
  end if;
  if not coalesce(p_sections, '{}') <@ private.report_sections() then
    raise exception 'Unknown report section.' using errcode = '22023';
  end if;
  if 'summary' = any (coalesce(p_sections, '{}')) then
    raise exception 'The summary is always in the report.' using errcode = '22023';
  end if;
  update public.client_reports
  set hidden_sections = (select coalesce(array_agg(distinct s order by s), '{}') from unnest(coalesce(p_sections, '{}')) s),
      updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.report_set_delivery(p_id uuid, p_to text[], p_cc text[], p_message text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports := private.report_row_for_update(p_id);
  v_to text[] := private.report_clean_emails(p_to, 'To');
  v_cc text[] := private.report_clean_emails(p_cc, 'CC');
begin
  if r.status = 'sending' then
    raise exception 'The report is being sent right now.' using errcode = '55P03';
  end if;
  if char_length(btrim(coalesce(p_message, ''))) > 1000 then
    raise exception 'The message is too long (1,000 characters at most).' using errcode = '22023';
  end if;
  update public.client_reports
  set recipients = v_to,
      cc = (select coalesce(array_agg(c), '{}') from unnest(v_cc) c where not c = any (v_to)),
      message = nullif(btrim(coalesce(p_message, '')), ''), updated_at = now()
  where id = p_id;
end;
$$;

create or replace function public.report_approve(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports := private.report_row_for_update(p_id);
begin
  if r.status <> 'draft' then
    raise exception 'Only a finished draft can be approved.' using errcode = '22023';
  end if;
  if r.data is null then
    raise exception 'The report has no numbers yet.' using errcode = '22023';
  end if;
  if btrim(coalesce(r.narrative->>'summary', '')) = '' then
    raise exception 'Write the summary before approving.' using errcode = '22023';
  end if;
  update public.client_reports
  set status = 'approved', approved_by = (select auth.uid()), approved_at = now(),
      view_token = coalesce(view_token, private.review_random_key(22)), updated_at = now()
  where id = p_id;
  insert into public.activity_log (actor_id, client_id, action, meta)
  values ((select auth.uid()), r.client_id, 'report.approved', jsonb_build_object('month', private.report_month_label(r.month)));
end;
$$;

-- Back to draft. The client's link stops working; approving again makes a new one.
create or replace function public.report_reopen(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports := private.report_row_for_update(p_id);
begin
  if r.status = 'sending' and r.sending_at > now() - interval '10 minutes' then
    raise exception 'The report is being sent right now.' using errcode = '55P03';
  end if;
  if r.status not in ('approved', 'sent', 'sending') then
    raise exception 'Only an approved or sent report can be reopened.' using errcode = '22023';
  end if;
  update public.client_reports
  set status = 'draft', approved_by = null, approved_at = null, view_token = null, sending_at = null,
      send_error = null, updated_at = now()
  where id = p_id;
  insert into public.activity_log (actor_id, client_id, action, meta)
  values ((select auth.uid()), r.client_id, 'report.reopened', jsonb_build_object('month', private.report_month_label(r.month)));
end;
$$;

-- Claims the report for one email send (approved or sent → sending). The server renders and
-- stores the PDF, emails it, then calls report_finish_send. A second click gets an error.
create or replace function public.report_start_send(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports := private.report_row_for_update(p_id);
begin
  if r.status = 'sending' and r.sending_at > now() - interval '10 minutes' then
    raise exception 'The report is being sent right now.' using errcode = '55P03';
  end if;
  if r.status not in ('approved', 'sent', 'sending') then
    raise exception 'Approve the report before sending it.' using errcode = '22023';
  end if;
  if cardinality(r.recipients) = 0 then
    raise exception 'Add who the report goes to.' using errcode = '22023';
  end if;
  update public.client_reports
  set status = 'sending', sending_at = now(), send_attempts = send_attempts + 1, send_error = null,
      sent_by = (select auth.uid()), view_token = coalesce(view_token, private.review_random_key(22)), updated_at = now()
  where id = p_id
  returning * into r;
  return jsonb_build_object('id', r.id, 'client_id', r.client_id, 'month', r.month, 'view_token', r.view_token,
    'recipients', to_jsonb(r.recipients), 'cc', to_jsonb(r.cc), 'message', r.message, 'attempt', r.send_attempts);
end;
$$;

-- ===========================================================================
-- Service role: the background job and the sender
-- ===========================================================================

-- Claims reports waiting to be made (oldest first). Gives up on ones that failed three times.
create or replace function public.report_claim(p_limit integer, p_id uuid default null)
returns table (id uuid, client_id uuid, month date, attempts smallint, keep_narrative boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  update public.client_reports c
  set status = case when c.data is null then 'failed'::public.report_status else 'draft'::public.report_status end,
      claimed_at = null, gen_error = coalesce(c.gen_error, 'Gave up after three tries.'), updated_at = now()
  where c.status = 'generating' and c.attempts >= 3
    and (c.claimed_at is null or c.claimed_at < now() - interval '5 minutes');

  return query
  with picked as (
    select c.id from public.client_reports c
    where c.status = 'generating' and c.attempts < 3
      and (c.claimed_at is null or c.claimed_at < now() - interval '5 minutes')
      and (p_id is null or c.id = p_id)
    order by c.requested_at
    limit greatest(1, least(coalesce(p_limit, 1), 20))
    for update skip locked
  )
  update public.client_reports c
  set claimed_at = now(), attempts = c.attempts + 1, updated_at = now()
  from picked
  where c.id = picked.id
  returning c.id, c.client_id, c.month, c.attempts, coalesce(c.narrative_source = 'team', false);
end;
$$;

-- Saves what the job gathered. The team's own text is never replaced; Claude's is.
create or replace function public.report_store(p_id uuid, p_data jsonb, p_version integer, p_narrative jsonb, p_ai_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports;
  v_to uuid;
begin
  select * into r from public.client_reports where id = p_id for update;
  if r.id is null then raise exception 'Report not found.' using errcode = 'P0002'; end if;
  if r.status <> 'generating' then return; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'The report numbers are missing.' using errcode = '22023';
  end if;

  update public.client_reports
  set status = 'draft', data = p_data, data_version = p_version, data_at = now(), claimed_at = null, attempts = 0,
      gen_error = null,
      narrative = case when narrative_source = 'team' or p_narrative is null then narrative
                       else private.report_clean_narrative(p_narrative) end,
      narrative_source = case when narrative_source = 'team' or p_narrative is null then narrative_source else 'ai' end,
      narrative_at = case when narrative_source = 'team' or p_narrative is null then narrative_at else now() end,
      ai_error = case when p_narrative is null then left(nullif(btrim(coalesce(p_ai_error, '')), ''), 500) else null end,
      updated_at = now()
  where id = p_id;

  if r.data is null then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (r.requested_by, r.client_id, 'report.created', jsonb_build_object('month', private.report_month_label(r.month)));
  end if;

  -- The monthly job tells the account manager (or the admins when there is none).
  if r.requested_by is null and r.data is null then
    select owner_id into v_to from public.clients where id = r.client_id;
    if v_to is not null then
      insert into public.notifications (recipient_id, kind, client_id) values (v_to, 'report_ready', r.client_id);
    else
      insert into public.notifications (recipient_id, kind, client_id)
      select tm.id, 'report_ready', r.client_id from public.team_members tm where tm.role = 'admin' and tm.status = 'active';
    end if;
  end if;
end;
$$;

create or replace function public.report_fail(p_id uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports;
  v_final boolean;
  v_to uuid;
begin
  select * into r from public.client_reports where id = p_id for update;
  if r.id is null or r.status <> 'generating' then return; end if;
  v_final := r.attempts >= 3;
  update public.client_reports
  set claimed_at = null, gen_error = left(coalesce(nullif(btrim(p_error), ''), 'Something went wrong.'), 1000),
      status = case when not v_final then status when data is null then 'failed'::public.report_status else 'draft'::public.report_status end,
      updated_at = now()
  where id = p_id;
  if v_final then
    v_to := coalesce(r.requested_by, (select owner_id from public.clients where id = r.client_id));
    if v_to is not null then
      insert into public.notifications (recipient_id, kind, client_id) values (v_to, 'report_failed', r.client_id);
    end if;
  end if;
end;
$$;

-- After the email: sent (with what went out) or back to where it was, with the reason.
-- p: {ok, error, message_id, pdf_path, pdf_bytes, to: []}
create or replace function public.report_finish_send(p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports;
begin
  select * into r from public.client_reports where id = p_id for update;
  if r.id is null or r.status <> 'sending' then return; end if;
  if coalesce((p->>'ok')::boolean, false) then
    update public.client_reports
    set status = 'sent', sent_at = now(), sending_at = null, send_error = null,
        sent_to = coalesce((select array_agg(left(x, 254)) from jsonb_array_elements_text(coalesce(p->'to', '[]')) x), recipients),
        email_message_id = left(nullif(p->>'message_id', ''), 200),
        pdf_path = coalesce(left(nullif(p->>'pdf_path', ''), 300), pdf_path),
        pdf_bytes = coalesce((p->>'pdf_bytes')::integer, pdf_bytes), updated_at = now()
    where id = p_id;
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (r.sent_by, r.client_id, 'report.sent', jsonb_build_object('month', private.report_month_label(r.month),
      'to', cardinality(r.recipients) + cardinality(r.cc)));
  else
    update public.client_reports
    set status = case when sent_at is not null then 'sent'::public.report_status else 'approved'::public.report_status end,
        sending_at = null, send_error = left(coalesce(nullif(btrim(p->>'error'), ''), 'The email wasn''t sent.'), 1000),
        pdf_path = coalesce(left(nullif(p->>'pdf_path', ''), 300), pdf_path),
        pdf_bytes = coalesce((p->>'pdf_bytes')::integer, pdf_bytes), updated_at = now()
    where id = p_id;
    if r.sent_by is not null then
      insert into public.notifications (recipient_id, kind, client_id) values (r.sent_by, 'report_failed', r.client_id);
    end if;
  end if;
end;
$$;

-- Queues last month's report for clients being worked on that don't have one yet. From the 1st
-- (agency time). Returns how many were queued.
create or replace function public.report_queue_monthly(p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_this date := date_trunc('month', private.agency_today())::date;
  v_last date := (date_trunc('month', private.agency_today()) - interval '1 month')::date;
  v_count integer;
begin
  insert into public.client_reports (client_id, month, requested_by)
  select c.id, v_last, null
  from public.clients c
  where c.stage in ('active', 'onboarding')
    and (c.started_on is null or c.started_on < v_this)
    and v_last >= date '2026-01-01'
    and not exists (select 1 from public.client_reports r where r.client_id = c.id and r.month = v_last)
  order by c.created_at
  limit greatest(1, least(coalesce(p_limit, 10), 100))
  on conflict (client_id, month) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ===========================================================================
-- The client's page (/report/<token>): no sign-in, the token is the key
-- ===========================================================================

create or replace function public.report_page_get(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_reports;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9]{22}$' then return null; end if;
  select * into r from public.client_reports
  where view_token = p_token and status in ('approved', 'sending', 'sent') and data is not null;
  if r.id is null then return null; end if;
  if r.status = 'sent' and r.viewed_at is null then
    update public.client_reports set viewed_at = now() where id = r.id;
  end if;
  return jsonb_build_object('month', r.month, 'data', r.data, 'data_version', r.data_version,
    'narrative', coalesce(r.narrative, '{}'::jsonb), 'hidden', to_jsonb(r.hidden_sections),
    'approved_at', r.approved_at, 'sent_at', r.sent_at);
end;
$$;

-- ===========================================================================
-- Grants
-- ===========================================================================
do $$
declare
  f text;
begin
  foreach f in array array[
    'private.require_report_manager(uuid)', 'private.report_sections()', 'private.report_month_label(date)',
    'private.report_clean_narrative(jsonb)', 'private.report_clean_emails(text[], text)',
    'private.report_row_for_update(uuid)',
    'public.request_report(uuid, date)', 'public.report_save_narrative(uuid, jsonb)',
    'public.report_set_hidden(uuid, text[])', 'public.report_set_delivery(uuid, text[], text[], text)',
    'public.report_approve(uuid)', 'public.report_reopen(uuid)', 'public.report_start_send(uuid)',
    'public.report_claim(integer, uuid)', 'public.report_store(uuid, jsonb, integer, jsonb, text)',
    'public.report_fail(uuid, text)', 'public.report_finish_send(uuid, jsonb)', 'public.report_queue_monthly(integer)',
    'public.report_page_get(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
  end loop;
  -- Team RPCs (each checks the role and client).
  foreach f in array array[
    'public.request_report(uuid, date)', 'public.report_save_narrative(uuid, jsonb)',
    'public.report_set_hidden(uuid, text[])', 'public.report_set_delivery(uuid, text[], text[], text)',
    'public.report_approve(uuid)', 'public.report_reopen(uuid)', 'public.report_start_send(uuid)'
  ] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- The server (background job and sender).
  foreach f in array array[
    'public.report_claim(integer, uuid)', 'public.report_store(uuid, jsonb, integer, jsonb, text)',
    'public.report_fail(uuid, text)', 'public.report_finish_send(uuid, jsonb)', 'public.report_queue_monthly(integer)'
  ] loop
    execute format('revoke execute on function %s from authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  -- The client's page.
  execute 'grant execute on function public.report_page_get(text) to anon, authenticated';
end;
$$;
