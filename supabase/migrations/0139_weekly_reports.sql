-- 0139 · The client's weekly work report (docs/plans/backlinks/13-one-time-and-weekly-links.md,
-- Phase 10). One row per client and week: the week's links frozen, a short note, and
-- draft → approved → sent. Its own table, because client_reports holds one row per month.

create table public.backlink_weekly_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  status public.report_status not null default 'draft' check (status in ('draft', 'approved', 'sending', 'sent')),
  -- Null: the Monday job made it.
  created_by uuid references public.team_members (id) on delete set null,
  -- [{id, sheet, site, url, live_on, link, title, target}], the links that count, as they were.
  rows jsonb not null default '[]' check (jsonb_typeof(rows) = 'array'),
  rows_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 1500),
  note_source text check (note_source is null or note_source in ('ai', 'team')),
  note_at timestamptz,
  note_by uuid references public.team_members (id) on delete set null,
  note_claimed_at timestamptz,
  ai_error text check (ai_error is null or char_length(ai_error) <= 500),
  recipients text[] not null default '{}' check (cardinality(recipients) <= 5),
  cc text[] not null default '{}' check (cardinality(cc) <= 5),
  message text check (message is null or char_length(message) <= 1000),
  approved_by uuid references public.team_members (id) on delete set null,
  approved_at timestamptz,
  -- The private link (/report/week/<token>), set on approve and dropped on reopen.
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, week_start)
);
comment on table public.backlink_weekly_reports is 'Weekly work reports: the week''s links frozen, the note, recipients and draft → approved → sent.';

create index backlink_weekly_reports_week_idx on public.backlink_weekly_reports (week_start);
create index backlink_weekly_reports_created_by_idx on public.backlink_weekly_reports (created_by);
create index backlink_weekly_reports_note_by_idx on public.backlink_weekly_reports (note_by);
create index backlink_weekly_reports_approved_by_idx on public.backlink_weekly_reports (approved_by);
create index backlink_weekly_reports_sent_by_idx on public.backlink_weekly_reports (sent_by);

alter table public.backlink_weekly_reports enable row level security;
create policy "Admins, managers and viewers see weekly reports of clients they can see"
  on public.backlink_weekly_reports for select to authenticated
  using ((select private.has_role('{admin,manager,viewer}')) and private.can_see_client(client_id));

-- Written only by the functions below.
revoke insert, update, delete, truncate on public.backlink_weekly_reports from authenticated;
revoke all on public.backlink_weekly_reports from anon;
grant select on public.backlink_weekly_reports to authenticated;
grant all on public.backlink_weekly_reports to service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.require_weekly_report_manager(p_client_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('{admin,manager}') or not private.can_see_client(p_client_id) then
    raise exception 'Only admins and account managers can change weekly reports.' using errcode = '42501';
  end if;
end;
$$;

create function private.weekly_report_for_update(p_id uuid)
returns public.backlink_weekly_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports;
begin
  select * into r from public.backlink_weekly_reports where id = p_id for update;
  if r.id is null then raise exception 'Report not found.' using errcode = 'P0002'; end if;
  perform private.require_weekly_report_manager(r.client_id);
  return r;
end;
$$;

-- The links of a week that count as our work: live, made by the team, also one-time listings.
-- Links from the outside company and links that are gone stay out.
create function private.weekly_report_rows(p_client_id uuid, p_week date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'sheet', x.sheet, 'site', left(x.site_name, 200), 'url', x.url, 'live_on', x.live_on,
      'link', x.link_state, 'title', left(x.title, 300), 'target', x.target_url)
    order by x.live_on, x.created_at, x.id), '[]'::jsonb)
  from (
    select v.id, v.sheet, v.site_name, v.url, v.live_on, v.link_state, v.title, v.target_url, v.created_at
    from private.link_report_rows v
    where v.client_id = p_client_id and v.live_on between p_week and p_week + 6
      and v.counted and not v.gone and v.url is not null
    order by v.live_on, v.created_at, v.id
    limit 500
  ) x
$$;

-- "Nov 9, 2026", for the activity log.
create function private.weekly_report_label(p_week date)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(p_week, 'FMMon FMDD, YYYY')
$$;

-- ---------------------------------------------------------------------------
-- Team
-- ---------------------------------------------------------------------------

-- Makes the report of a week, or reads its links again (draft only). Returns its id. A note the
-- team wrote stays; Claude's is written again when the links changed.
create function public.make_weekly_report(p_client_id uuid, p_week date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports;
  v_rows jsonb;
  v_changed boolean;
begin
  perform private.require_weekly_report_manager(p_client_id);
  if p_week is null or p_week <> private.week_start(p_week) then
    raise exception 'Pick a week.' using errcode = '22023';
  end if;
  if p_week > private.agency_today() then
    raise exception 'That week hasn''t started yet.' using errcode = '22023';
  end if;
  v_rows := private.weekly_report_rows(p_client_id, p_week);

  select * into r from public.backlink_weekly_reports where client_id = p_client_id and week_start = p_week for update;
  if r.id is null then
    if jsonb_array_length(v_rows) = 0 then
      raise exception 'No links went live in that week, so there is nothing to report.' using errcode = '22023';
    end if;
    insert into public.backlink_weekly_reports (client_id, week_start, created_by, rows)
    values (p_client_id, p_week, (select auth.uid()), v_rows)
    on conflict (client_id, week_start) do nothing
    returning * into r;
    if r.id is null then
      select * into r from public.backlink_weekly_reports where client_id = p_client_id and week_start = p_week;
      return r.id;
    end if;
    insert into public.activity_log (actor_id, client_id, action, meta)
    values ((select auth.uid()), p_client_id, 'weekly_report.created', jsonb_build_object('week', private.weekly_report_label(p_week)));
    return r.id;
  end if;

  if r.status <> 'draft' then
    raise exception 'This report is approved. Reopen it before refreshing its links.' using errcode = '22023';
  end if;
  v_changed := r.rows is distinct from v_rows;
  update public.backlink_weekly_reports
  set rows = v_rows, rows_at = now(), ai_error = null, updated_at = now(),
      note = case when note_source = 'ai' and v_changed then null else note end,
      note_source = case when note_source = 'ai' and v_changed then null else note_source end,
      note_claimed_at = case when v_changed then null else note_claimed_at end
  where id = r.id;
  return r.id;
end;
$$;

create function public.weekly_report_save_note(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports := private.weekly_report_for_update(p_id);
  v_note text := btrim(coalesce(p_note, ''));
begin
  if r.status <> 'draft' then
    raise exception 'Only a draft report can be edited. Reopen it first.' using errcode = '22023';
  end if;
  if v_note = '' then raise exception 'Write a short note first.' using errcode = '22023'; end if;
  if char_length(v_note) > 1500 then
    raise exception 'The note is too long (1,500 characters at most).' using errcode = '22023';
  end if;
  update public.backlink_weekly_reports
  set note = v_note, note_source = 'team', note_at = now(), note_by = (select auth.uid()), ai_error = null, updated_at = now()
  where id = p_id;
end;
$$;

create function public.weekly_report_approve(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports := private.weekly_report_for_update(p_id);
begin
  if r.status <> 'draft' then
    raise exception 'Only a draft can be approved.' using errcode = '22023';
  end if;
  if jsonb_array_length(r.rows) = 0 then
    raise exception 'There are no links in this report.' using errcode = '22023';
  end if;
  if r.note is null then
    raise exception 'Write the note before approving.' using errcode = '22023';
  end if;
  update public.backlink_weekly_reports
  set status = 'approved', approved_by = (select auth.uid()), approved_at = now(),
      view_token = private.review_random_key(22), viewed_at = null, updated_at = now()
  where id = p_id;
  insert into public.activity_log (actor_id, client_id, action, meta)
  values ((select auth.uid()), r.client_id, 'weekly_report.approved', jsonb_build_object('week', private.weekly_report_label(r.week_start)));
end;
$$;

-- Back to draft. The private link stops working; approving again makes a new one.
create function public.weekly_report_reopen(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports := private.weekly_report_for_update(p_id);
begin
  if r.status = 'sending' and r.sending_at > now() - interval '10 minutes' then
    raise exception 'The report is being sent right now.' using errcode = '55P03';
  end if;
  if r.status = 'draft' then
    raise exception 'This report is already a draft.' using errcode = '22023';
  end if;
  update public.backlink_weekly_reports
  set status = 'draft', approved_by = null, approved_at = null, view_token = null, sending_at = null,
      send_error = null, updated_at = now()
  where id = p_id;
  insert into public.activity_log (actor_id, client_id, action, meta)
  values ((select auth.uid()), r.client_id, 'weekly_report.reopened', jsonb_build_object('week', private.weekly_report_label(r.week_start)));
end;
$$;

-- "Send weekly reports to this client": off for everyone until a manager turns it on.
create function public.set_weekly_report_on(p_client_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_weekly_report_manager(p_client_id);
  update public.clients set weekly_report_on = coalesce(p_on, false), updated_at = now()
  where id = p_client_id and weekly_report_on is distinct from coalesce(p_on, false);
  if found then
    insert into public.activity_log (actor_id, client_id, action, meta)
    values ((select auth.uid()), p_client_id, 'weekly_report.switched', jsonb_build_object('on', coalesce(p_on, false)));
  end if;
end;
$$;

-- Saves who it goes to and claims the report for one email (approved or sent → sending). The server
-- then makes the files, emails them and calls weekly_report_finish_send. While weekly_report_on is
-- off, it only goes to people on the team.
create function public.weekly_report_start_send(p_id uuid, p_to text[], p_cc text[], p_message text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports := private.weekly_report_for_update(p_id);
  v_to text[] := private.report_clean_emails(p_to, 'To');
  v_cc text[] := private.report_clean_emails(p_cc, 'CC');
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_other text;
begin
  if r.status = 'sending' and r.sending_at > now() - interval '10 minutes' then
    raise exception 'The report is being sent right now.' using errcode = '55P03';
  end if;
  if r.status = 'draft' then
    raise exception 'Approve the report before sending it.' using errcode = '22023';
  end if;
  if cardinality(v_to) = 0 then
    raise exception 'Add who the report goes to.' using errcode = '22023';
  end if;
  if char_length(v_message) > 1000 then
    raise exception 'The message is too long (1,000 characters at most).' using errcode = '22023';
  end if;
  if r.send_attempts >= 100 then
    raise exception 'This report was sent too many times.' using errcode = '22023';
  end if;
  if not (select c.weekly_report_on from public.clients c where c.id = r.client_id) then
    select e into v_other from unnest(v_to || v_cc) e
    where not exists (select 1 from public.team_members m where lower(m.email) = e and m.status = 'active')
    limit 1;
    if v_other is not null then
      raise exception 'Sending to this client is off, and % isn''t on your team. Turn sending on first.', left(v_other, 80)
        using errcode = '22023';
    end if;
  end if;
  update public.backlink_weekly_reports
  set status = 'sending', sending_at = now(), send_attempts = send_attempts + 1, send_error = null,
      recipients = v_to, cc = (select coalesce(array_agg(c), '{}') from unnest(v_cc) c where not c = any (v_to)),
      message = v_message, sent_by = (select auth.uid()), updated_at = now()
  where id = p_id
  returning * into r;
  return jsonb_build_object('id', r.id, 'client_id', r.client_id, 'week', r.week_start, 'view_token', r.view_token,
    'recipients', to_jsonb(r.recipients), 'cc', to_jsonb(r.cc), 'message', r.message, 'attempt', r.send_attempts);
end;
$$;

-- ---------------------------------------------------------------------------
-- The server: Monday's drafts, the note and the sender
-- ---------------------------------------------------------------------------

-- Every Monday (agency time): a draft of last week for each client whose weekly links are switched
-- on (a weekly goal, or a weekly post that went live) and that has links to show. Then one message
-- per manager. The reports job calls it every 15 minutes; other days it does nothing.
create function public.weekly_report_queue()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.agency_today();
  v_week date := private.week_start(v_today) - 7;
  v_made uuid[];
begin
  if extract(isodow from v_today) <> 1 then return 0; end if;
  with made as (
    insert into public.backlink_weekly_reports (client_id, week_start, rows)
    select c.id, v_week, x.rows
    from public.clients c
    cross join lateral (select private.weekly_report_rows(c.id, v_week) as rows) x
    where c.stage in ('active', 'onboarding') and c.delete_after is null
      and (c.weekly_links_target > 0 or exists (
        select 1 from public.backlink_posts p where p.client_id = c.id and p.week_start = v_week and p.counted))
      and jsonb_array_length(x.rows) > 0
      and not exists (select 1 from public.backlink_weekly_reports r where r.client_id = c.id and r.week_start = v_week)
    on conflict (client_id, week_start) do nothing
    returning client_id
  )
  select array_agg(client_id) into v_made from made;
  if v_made is null then return 0; end if;

  -- The account manager of each client, or every admin and manager when it has none.
  with who as (
    select m.id as member_id, c.id as client_id
    from public.clients c
    left join public.team_members o on o.id = c.owner_id and o.status = 'active' and o.role in ('admin', 'manager')
    join public.team_members m on m.status = 'active'
      and case when o.id is not null then m.id = o.id else m.role in ('admin', 'manager') end
    where c.id = any (v_made)
  ),
  old as (
    delete from public.notifications n
    where n.kind = 'weekly_report_ready' and n.read_at is null and n.recipient_id in (select w.member_id from who w)
  )
  -- One client: the message opens its report. More: the Weekly links page lists them.
  insert into public.notifications (recipient_id, kind, client_id)
  select w.member_id, 'weekly_report_ready', case when count(*) = 1 then (array_agg(w.client_id))[1] end
  from who w
  group by w.member_id;
  return cardinality(v_made);
end;
$$;

-- Drafts that still need Claude's note; each one is handed out once in 10 minutes.
create function public.weekly_report_claim_notes(p_limit integer, p_id uuid default null)
returns table (id uuid, client_id uuid, week_start date, rows jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with picked as (
    select r.id from public.backlink_weekly_reports r
    where r.status = 'draft' and r.note is null and r.ai_error is null and jsonb_array_length(r.rows) > 0
      and (r.note_claimed_at is null or r.note_claimed_at < now() - interval '10 minutes')
      and (p_id is null or r.id = p_id)
    order by r.created_at
    limit greatest(1, least(coalesce(p_limit, 1), 20))
    for update skip locked
  )
  update public.backlink_weekly_reports r
  set note_claimed_at = now()
  from picked
  where r.id = picked.id
  returning r.id, r.client_id, r.week_start, r.rows;
end;
$$;

-- Claude's note, or why there is none. Never replaces a note that is already there.
create function public.weekly_report_store_note(p_id uuid, p_note text, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.backlink_weekly_reports
  set note = left(nullif(btrim(coalesce(p_note, '')), ''), 1500),
      note_source = case when nullif(btrim(coalesce(p_note, '')), '') is not null then 'ai' end,
      note_at = case when nullif(btrim(coalesce(p_note, '')), '') is not null then now() end,
      note_by = null,
      ai_error = case when nullif(btrim(coalesce(p_note, '')), '') is null
        then left(coalesce(nullif(btrim(p_error), ''), 'The note couldn''t be written.'), 500) end,
      updated_at = now()
  where id = p_id and status = 'draft' and note is null
$$;

-- After the email: sent, or back to where it was with the reason.
-- p: {ok, error, message_id, pdf_path}
create function public.weekly_report_finish_send(p_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports;
begin
  select * into r from public.backlink_weekly_reports where id = p_id for update;
  if r.id is null or r.status <> 'sending' then return; end if;
  if coalesce((p->>'ok')::boolean, false) then
    update public.backlink_weekly_reports
    set status = 'sent', sent_at = now(), sending_at = null, send_error = null, sent_to = recipients || cc,
        email_message_id = left(nullif(p->>'message_id', ''), 200),
        pdf_path = coalesce(left(nullif(p->>'pdf_path', ''), 300), pdf_path), updated_at = now()
    where id = p_id;
    insert into public.activity_log (actor_id, client_id, action, meta)
    values (r.sent_by, r.client_id, 'weekly_report.sent', jsonb_build_object('week', private.weekly_report_label(r.week_start),
      'to', cardinality(r.recipients) + cardinality(r.cc)));
  else
    update public.backlink_weekly_reports
    set status = case when sent_at is not null then 'sent'::public.report_status else 'approved'::public.report_status end,
        sending_at = null, send_error = left(coalesce(nullif(btrim(p->>'error'), ''), 'The email wasn''t sent.'), 1000),
        pdf_path = coalesce(left(nullif(p->>'pdf_path', ''), 300), pdf_path), updated_at = now()
    where id = p_id;
    if r.sent_by is not null then
      insert into public.notifications (recipient_id, kind, client_id) values (r.sent_by, 'weekly_report_failed', r.client_id);
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The private link (/report/week/<token>): no sign-in, the token is the key
-- ---------------------------------------------------------------------------

create function public.weekly_report_page_get(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.backlink_weekly_reports;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9]{22}$' then return null; end if;
  select * into r from public.backlink_weekly_reports
  where view_token = p_token and status in ('approved', 'sending', 'sent');
  if r.id is null then return null; end if;
  if r.status = 'sent' and r.viewed_at is null then
    update public.backlink_weekly_reports set viewed_at = now() where id = r.id;
  end if;
  return (
    select jsonb_build_object('week', r.week_start, 'note', r.note,
      'client', coalesce(nullif(btrim(b.business_name), ''), c.name), 'website', coalesce(b.website, c.website),
      -- The client sees the links, not our post titles or the pages we aimed at.
      'rows', (select coalesce(jsonb_agg(e.v - 'title' - 'target' order by e.n), '[]'::jsonb)
               from jsonb_array_elements(r.rows) with ordinality e (v, n)))
    from public.clients c
    left join public.client_business_profiles b on b.client_id = c.id
    where c.id = r.client_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'private.require_weekly_report_manager(uuid)', 'private.weekly_report_for_update(uuid)',
    'private.weekly_report_rows(uuid, date)', 'private.weekly_report_label(date)',
    'public.make_weekly_report(uuid, date)', 'public.weekly_report_save_note(uuid, text)',
    'public.weekly_report_approve(uuid)', 'public.weekly_report_reopen(uuid)', 'public.set_weekly_report_on(uuid, boolean)',
    'public.weekly_report_start_send(uuid, text[], text[], text)', 'public.weekly_report_queue()',
    'public.weekly_report_claim_notes(integer, uuid)', 'public.weekly_report_store_note(uuid, text, text)',
    'public.weekly_report_finish_send(uuid, jsonb)', 'public.weekly_report_page_get(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  -- The team (each checks the role and the client).
  foreach f in array array[
    'public.make_weekly_report(uuid, date)', 'public.weekly_report_save_note(uuid, text)',
    'public.weekly_report_approve(uuid)', 'public.weekly_report_reopen(uuid)', 'public.set_weekly_report_on(uuid, boolean)',
    'public.weekly_report_start_send(uuid, text[], text[], text)'
  ] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- The reports job and the sender.
  foreach f in array array[
    'public.weekly_report_queue()', 'public.weekly_report_claim_notes(integer, uuid)',
    'public.weekly_report_store_note(uuid, text, text)', 'public.weekly_report_finish_send(uuid, jsonb)'
  ] loop
    execute format('grant execute on function %s to service_role', f);
  end loop;
  -- The client's page.
  execute 'grant execute on function public.weekly_report_page_get(text) to anon, authenticated';
end;
$$;
