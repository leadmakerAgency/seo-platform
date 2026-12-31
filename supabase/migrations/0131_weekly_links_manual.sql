-- One-time and weekly links, Phase 5: the work itself (docs/plans/backlinks/13-one-time-and-weekly-links.md).
--   One-time  who to contact, what they answered, the price they ask and the email draft
--   Weekly    the hand check's evidence, the catalog's rules and types, a login per weekly site

alter table public.backlink_submissions
  add column price_asked numeric(10, 2) check (price_asked is null or price_asked between 0 and 100000),
  add column pitch_subject text check (pitch_subject is null or char_length(pitch_subject) <= 200),
  add column pitch text check (pitch is null or char_length(pitch) <= 4000);

alter table public.backlink_catalog
  add column rules_note text check (rules_note is null or char_length(rules_note) <= 1000),
  add column rules_url text check (rules_url is null or (rules_url ~* '^https?://[^\s]+$' and char_length(rules_url) <= 1000)),
  add constraint backlink_catalog_weekly_check
    check (cadence = 'one_time' or (kind = 'site' and cardinality(post_types) > 0));

-- The work list accepts the contact fields (0046 + who was asked, the answer and the price).
create or replace function private.apply_submission_patch(p_id uuid, p jsonb)
returns public.submission_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.backlink_submissions;
  was public.submission_status;
  k text;
begin
  select * into s from public.backlink_submissions where id = p_id for update;
  if not found then
    raise exception 'This listing no longer exists. Reload the page.' using errcode = 'P0002';
  end if;
  perform private.require_backlinks_worker(s.client_id);
  was := s.status;

  for k in select jsonb_object_keys(coalesce(p, '{}')) loop
    if k not in ('status', 'block_reason', 'block_note', 'assigned_to', 'follow_up_on', 'listing_url', 'link_kind',
                 'submitted_on', 'live_on', 'login_id', 'cost_usd', 'cost_note', 'notes', 'contact_name', 'contact_email', 'contact_url',
                 'outreach_status', 'contacted_on', 'price_asked', 'pitch_subject', 'pitch') then
      raise exception 'Unknown field %.', k using errcode = '22023';
    end if;
  end loop;

  if p ? 'status' then s.status := (p->>'status')::public.submission_status; end if;
  if p ? 'block_reason' then s.block_reason := nullif(p->>'block_reason', '')::public.submission_block; end if;
  if p ? 'block_note' then s.block_note := nullif(btrim(p->>'block_note'), ''); end if;
  if p ? 'follow_up_on' then s.follow_up_on := nullif(p->>'follow_up_on', '')::date; end if;
  if p ? 'listing_url' then s.listing_url := nullif(btrim(p->>'listing_url'), ''); end if;
  if p ? 'link_kind' then s.link_kind := nullif(p->>'link_kind', '')::public.link_kind; end if;
  if p ? 'submitted_on' then s.submitted_on := nullif(p->>'submitted_on', '')::date; end if;
  if p ? 'live_on' then s.live_on := nullif(p->>'live_on', '')::date; end if;
  if p ? 'cost_usd' then s.cost_usd := nullif(p->>'cost_usd', '')::numeric; end if;
  if p ? 'cost_note' then s.cost_note := nullif(btrim(p->>'cost_note'), ''); end if;
  if p ? 'notes' then s.notes := nullif(btrim(p->>'notes'), ''); end if;
  if p ? 'contact_name' then s.contact_name := nullif(btrim(p->>'contact_name'), ''); end if;
  if p ? 'contact_email' then s.contact_email := nullif(lower(btrim(p->>'contact_email')), ''); end if;
  if p ? 'contact_url' then s.contact_url := nullif(btrim(p->>'contact_url'), ''); end if;
  if p ? 'contacted_on' then s.contacted_on := nullif(p->>'contacted_on', '')::date; end if;
  if p ? 'price_asked' then s.price_asked := nullif(p->>'price_asked', '')::numeric; end if;
  if p ? 'pitch_subject' then s.pitch_subject := nullif(btrim(p->>'pitch_subject'), ''); end if;
  if p ? 'pitch' then s.pitch := nullif(btrim(p->>'pitch'), ''); end if;
  if p ? 'outreach_status' then
    s.outreach_status := coalesce(nullif(p->>'outreach_status', ''), 'not_started');
    if s.outreach_status = 'not_started' then
      s.contacted_on := null;
    else
      s.contacted_on := coalesce(s.contacted_on, private.agency_today());
    end if;
  end if;
  if s.contact_email is not null and s.contact_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'That doesn''t look like an email address.' using errcode = '22023';
  end if;
  if s.contact_url is not null and s.contact_url !~* '^https?://[^\s]+$' then
    raise exception 'Use a full link starting with https://' using errcode = '22023';
  end if;
  if s.contacted_on is not null and s.contacted_on > private.agency_today() then
    raise exception 'The contact date can''t be in the future.' using errcode = '22023';
  end if;
  if p ? 'assigned_to' then
    s.assigned_to := nullif(p->>'assigned_to', '')::uuid;
    if s.assigned_to is not null and not exists (
      select 1 from public.team_members m where m.id = s.assigned_to and m.status = 'active' and m.role in ('admin', 'manager', 'va')
    ) then
      raise exception 'Assign it to an active admin, manager or VA.' using errcode = '22023';
    end if;
  end if;
  if p ? 'login_id' then
    s.login_id := nullif(p->>'login_id', '')::uuid;
    if s.login_id is not null and not exists (select 1 from public.client_logins l where l.id = s.login_id and l.client_id = s.client_id) then
      raise exception 'That login belongs to another client.' using errcode = '22023';
    end if;
  end if;

  if s.listing_url is not null and s.listing_url !~* '^https?://[^\s]+$' then
    raise exception 'Use a full link starting with https://' using errcode = '22023';
  end if;
  if s.live_on is not null and s.live_on > private.agency_today() then
    raise exception 'The live date can''t be in the future.' using errcode = '22023';
  end if;
  if s.status = 'submitted' then
    s.submitted_on := coalesce(s.submitted_on, private.agency_today());
  end if;
  if s.status = 'live' then
    if s.listing_url is null then
      raise exception 'Add the listing URL before marking it live.' using errcode = 'P0001';
    end if;
    s.live_on := coalesce(s.live_on, private.agency_today());
  elsif was = 'live' then
    s.live_on := null;
  end if;
  if s.status = 'blocked' and s.block_reason is null then
    raise exception 'Pick why it''s blocked.' using errcode = '22023';
  end if;
  if s.status <> 'blocked' then
    s.block_reason := null;
    s.block_note := null;
  end if;
  if s.status <> 'skipped' and not exists (
    select 1 from public.backlink_opportunities o where o.id = s.opportunity_id and o.status = 'approved'
  ) then
    raise exception 'This place is no longer approved. Approve it again first.' using errcode = 'P0001';
  end if;

  update public.backlink_submissions set
    status = s.status, block_reason = s.block_reason, block_note = s.block_note, assigned_to = s.assigned_to,
    follow_up_on = s.follow_up_on, listing_url = s.listing_url, link_kind = s.link_kind,
    submitted_on = s.submitted_on, live_on = s.live_on, login_id = s.login_id, cost_usd = s.cost_usd,
    cost_note = s.cost_note, notes = s.notes, contact_name = s.contact_name, contact_email = s.contact_email,
    contact_url = s.contact_url, outreach_status = s.outreach_status, contacted_on = s.contacted_on,
    price_asked = s.price_asked, pitch_subject = s.pitch_subject, pitch = s.pitch, updated_at = now(), updated_by = private.current_member_or_null()
  where id = p_id;
  return was;
end;
$$;

-- ... and the history shows them.
create or replace function private.backlink_submission_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ch jsonb := '{}';
  note text := nullif(current_setting('app.submission_note', true), '');
begin
  if tg_op = 'INSERT' then
    insert into public.backlink_submission_events (submission_id, client_id, actor_id, to_status, note)
    values (new.id, new.client_id, private.current_member_or_null(), new.status, note);
    return null;
  end if;
  if old.assigned_to is distinct from new.assigned_to then ch := ch || jsonb_build_object('assigned_to', new.assigned_to); end if;
  if old.follow_up_on is distinct from new.follow_up_on then ch := ch || jsonb_build_object('follow_up_on', new.follow_up_on); end if;
  if old.listing_url is distinct from new.listing_url then ch := ch || jsonb_build_object('listing_url', new.listing_url); end if;
  if old.link_kind is distinct from new.link_kind then ch := ch || jsonb_build_object('link_kind', new.link_kind); end if;
  if old.submitted_on is distinct from new.submitted_on then ch := ch || jsonb_build_object('submitted_on', new.submitted_on); end if;
  if old.live_on is distinct from new.live_on then ch := ch || jsonb_build_object('live_on', new.live_on); end if;
  if old.login_id is distinct from new.login_id then ch := ch || jsonb_build_object('login', new.login_id is not null); end if;
  if old.cost_usd is distinct from new.cost_usd then ch := ch || jsonb_build_object('cost_usd', new.cost_usd); end if;
  if old.block_reason is distinct from new.block_reason then ch := ch || jsonb_build_object('block_reason', new.block_reason); end if;
  if old.outreach_status is distinct from new.outreach_status then ch := ch || jsonb_build_object('outreach_status', new.outreach_status); end if;
  if old.price_asked is distinct from new.price_asked then ch := ch || jsonb_build_object('price_asked', new.price_asked); end if;
  if old.notes is distinct from new.notes then ch := ch || jsonb_build_object('notes', true); end if;
  if old.status is distinct from new.status or ch <> '{}' then
    insert into public.backlink_submission_events (submission_id, client_id, actor_id, from_status, to_status, change, note)
    values (new.id, new.client_id, private.current_member_or_null(),
      case when old.status is distinct from new.status then old.status end,
      case when old.status is distinct from new.status then new.status end,
      ch, coalesce(note, case when new.status = 'blocked' and old.status is distinct from new.status then new.block_note end));
  end if;
  return null;
end;
$$;

-- The catalog says One-time, Weekly or both, what to post there and what the rules allow.
create or replace function public.save_catalog_site(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_dir uuid;
  v_cat public.catalog_category := (p->>'category')::public.catalog_category;
  v_key text;
  v_domain text;
  v_url text;
begin
  perform private.require_backlinks_manager();
  if v_cat is null then
    raise exception 'Pick a category.' using errcode = '22023';
  end if;
  if p->>'cadence' in ('weekly', 'both') then
    if p->>'kind' = 'play' then
      raise exception 'A play has no fixed site to post on, so it can only be One-time.' using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(p->'post_types', '[]')) = 0 then
      raise exception 'Pick what to post there.' using errcode = '22023';
    end if;
  end if;
  if v_id is null then
    v_key := lower(btrim(coalesce(p->>'site_key', '')));
    v_domain := lower(btrim(coalesce(p->>'domain', '')));
    v_url := btrim(coalesce(p->>'home_url', ''));
    if char_length(v_key) < 3 or char_length(v_domain) < 3 then
      raise exception 'Add the site''s address.' using errcode = '22023';
    end if;
    insert into public.directories (site_key, domain, rank_target, name, type, type_source, submit_url, cost_type)
    values (v_key, v_domain, v_domain, left(btrim(p->>'name'), 200), private.catalog_directory_type(v_cat), 'manual',
      nullif(btrim(coalesce(p->>'submit_url', '')), ''),
      case when p->>'pricing' in ('free', 'freemium') then 'free'
           when p->>'pricing' in ('paid', 'membership', 'lead_fees', 'trial') then 'paid' else 'unknown' end)
    on conflict (site_key) do nothing;
    select id into v_dir from public.directories where site_key = v_key;
    if exists (select 1 from public.backlink_catalog where directory_id = v_dir) then
      raise exception 'This site is already in the catalog.' using errcode = '23505';
    end if;
    insert into public.backlink_catalog (directory_id, category, name, created_by, updated_by)
    values (v_dir, v_cat, btrim(p->>'name'), private.current_member_or_null(), private.current_member_or_null())
    returning id into v_id;
  elsif not exists (select 1 from public.backlink_catalog where id = v_id) then
    raise exception 'This catalog entry no longer exists.' using errcode = 'P0002';
  end if;

  update public.backlink_catalog set
    kind = coalesce(nullif(p->>'kind', '')::public.catalog_kind, kind),
    category = v_cat,
    name = btrim(coalesce(p->>'name', name)),
    home_url = case when p ? 'home_url' then nullif(btrim(p->>'home_url'), '') else home_url end,
    submit_url = case when p ? 'submit_url' then nullif(btrim(p->>'submit_url'), '') else submit_url end,
    countries = case when p ? 'countries' then array(select distinct upper(btrim(x)) from jsonb_array_elements_text(p->'countries') x where btrim(x) <> '') else countries end,
    reach = case when p ? 'reach' then array(select distinct x from jsonb_array_elements_text(p->'reach') x) else reach end,
    buyer = case when p ? 'buyer' then array(select distinct x from jsonb_array_elements_text(p->'buyer') x) else buyer end,
    offering = case when p ? 'offering' then array(select distinct x from jsonb_array_elements_text(p->'offering') x) else offering end,
    industries = case when p ? 'industries' then array(select distinct lower(btrim(x)) from jsonb_array_elements_text(p->'industries') x where btrim(x) <> '') else industries end,
    pricing = coalesce(nullif(p->>'pricing', '')::public.catalog_pricing, pricing),
    price_note = case when p ? 'price_note' then nullif(btrim(p->>'price_note'), '') else price_note end,
    typical_link = coalesce(nullif(p->>'typical_link', '')::public.link_kind, typical_link),
    priority = coalesce(nullif(p->>'priority', '')::smallint, priority),
    benefits = case when p ? 'benefits' then array(select distinct x from jsonb_array_elements_text(p->'benefits') x) else benefits end,
    needs = case when p ? 'needs' then array(select distinct x from jsonb_array_elements_text(p->'needs') x) else needs end,
    how_to = case when p ? 'how_to' then nullif(btrim(p->>'how_to'), '') else how_to end,
    warnings = case when p ? 'warnings' then nullif(btrim(p->>'warnings'), '') else warnings end,
    notes = case when p ? 'notes' then nullif(btrim(p->>'notes'), '') else notes end,
    post_types = case when p ? 'post_types' then array(select distinct x::public.backlink_post_type from jsonb_array_elements_text(p->'post_types') x) else post_types end,
    cadence = coalesce(nullif(p->>'cadence', ''), cadence),
    rules_note = case when p ? 'rules_note' then nullif(btrim(p->>'rules_note'), '') else rules_note end,
    rules_url = case when p ? 'rules_url' then nullif(btrim(p->>'rules_url'), '') else rules_url end,
    active = coalesce((p->>'active')::boolean, active),
    sort = coalesce(nullif(p->>'sort', '')::integer, sort),
    suggestion_status = case when suggestion_status = 'pending' and coalesce((p->>'active')::boolean, false) then 'accepted' else suggestion_status end,
    updated_at = now(),
    updated_by = private.current_member_or_null()
  where id = v_id
  returning directory_id into v_dir;

  -- Keep the shared library row's start page and cost in step.
  update public.directories d set
    submit_url = coalesce((select c.submit_url from public.backlink_catalog c where c.id = v_id), d.submit_url),
    cost_type = case (select c.pricing from public.backlink_catalog c where c.id = v_id)
      when 'free' then 'free' when 'freemium' then 'free'
      when 'paid' then 'paid' when 'membership' then 'paid' when 'lead_fees' then 'paid' when 'trial' then 'paid'
      else d.cost_type end,
    updated_at = now()
  where d.id = v_dir;

  perform private.log_backlinks(null, 'catalog.site_saved', jsonb_build_object('site', (select name from public.backlink_catalog where id = v_id)));
  return v_id;
end;
$$;

-- Weekly sites: keep what the check saw; a catalog site brings its rules along (0127).
create or replace function public.save_post_site(p_client_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_member_or_null();
  s public.backlink_post_sites;
  c public.backlink_catalog;
  d public.directories;
  v_key text := lower(btrim(coalesce(p->>'site_key', '')));
  v_domain text := lower(btrim(coalesce(p->>'domain', '')));
  v_url text := btrim(coalesce(p->>'url', ''));
  v_space text := lower(btrim(coalesce(p->>'space_key', '')));
  own text;
  types public.backlink_post_type[];
begin
  perform private.require_backlinks_worker(p_client_id);
  if p ? 'post_types' then
    types := array(select distinct x::public.backlink_post_type from jsonb_array_elements_text(p->'post_types') x);
  end if;

  if nullif(p->>'id', '') is null then
    if nullif(p->>'catalog_id', '') is not null then
      select * into c from public.backlink_catalog where id = (p->>'catalog_id')::uuid and active and kind = 'site' and cadence in ('weekly', 'both');
      if c.id is null then
        raise exception 'This site isn''t in the weekly catalog. Reload the page.' using errcode = 'P0002';
      end if;
      select * into d from public.directories where id = c.directory_id;
      v_url := coalesce(c.home_url, c.submit_url, 'https://' || d.site_key);
      types := coalesce(types, c.post_types);
    else
      if v_key !~ '^[a-z0-9][a-z0-9.-]*[a-z0-9](/[^\s]*)?$' or char_length(v_key) > 300
         or v_domain !~ '^[a-z0-9][a-z0-9.-]*\.[a-z0-9-]+$' or v_url !~* '^https?://[^\s]+$' or char_length(v_url) > 2000 then
        raise exception 'That doesn''t look like a website address.' using errcode = '22023';
      end if;
      if char_length(btrim(coalesce(p->>'name', ''))) not between 1 and 120 then
        raise exception 'Give the site a name (up to 120 characters).' using errcode = '22023';
      end if;
      select private.website_host(website) into own from public.clients where id = p_client_id;
      if own is not null and (v_domain = own or own like '%.' || v_domain) then
        raise exception 'That''s the client''s own website.' using errcode = 'P0001';
      end if;
      insert into public.directories (site_key, domain, rank_target, name, type, type_source)
      values (v_key, v_domain, v_domain, btrim(p->>'name'), coalesce(nullif(p->>'type', ''), 'community')::public.directory_type, 'manual')
      on conflict (site_key) do nothing;
      select * into d from public.directories where site_key = v_key;
    end if;
    if d.status = 'blocked' and not d.weekly_ok then
      raise exception 'This site is blocked for all clients (%). Ask a manager.', coalesce(d.blocked_reason, 'no reason given')
        using errcode = 'P0001';
    end if;
    select * into s from public.backlink_post_sites
      where client_id = p_client_id and directory_id = d.id and space_key = v_space for update;
    if s.id is null then
      insert into public.backlink_post_sites (client_id, directory_id, catalog_id, space_key, found_in, added_from, status,
        found_url, found_title, post_types, decided_by, decided_at, created_by, updated_by)
      values (p_client_id, d.id, coalesce(c.id, (select x.id from public.backlink_catalog x where x.directory_id = d.id)),
        v_space, '{manual}', case when c.id is null then 'hand' else 'catalog' end, 'active',
        v_url, left(d.name, 300), coalesce(types, '{}'), me, now(), me, me)
      returning * into s;
    elsif s.status in ('suggested', 'more') then
      update public.backlink_post_sites set status = 'active', rank_standard = null, rank_ai = null,
        found_in = array(select distinct x from unnest(s.found_in || 'manual'::text) x), decided_by = me, decided_at = now()
        where id = s.id;
    elsif s.status in ('rejected', 'hidden') then
      raise exception 'This place was % for this client before. Restore it first.',
        case s.status when 'rejected' then 'rejected' else 'hidden' end using errcode = 'P0001';
    end if;
  else
    select * into s from public.backlink_post_sites where id = (p->>'id')::uuid and client_id = p_client_id for update;
    if s.id is null then
      raise exception 'This site no longer exists. Reload the page.' using errcode = 'P0002';
    end if;
  end if;

  if nullif(p->>'login_id', '') is not null and not exists (
    select 1 from public.client_logins l where l.id = (p->>'login_id')::uuid and l.client_id = p_client_id) then
    raise exception 'That login belongs to another client.' using errcode = '22023';
  end if;
  update public.backlink_post_sites set
    space_name = case when p ? 'space_name' then nullif(btrim(p->>'space_name'), '') else space_name end,
    space_url = case when p ? 'space_url' then nullif(btrim(p->>'space_url'), '') else space_url end,
    post_types = coalesce(types, post_types),
    topic_fit = case when p ? 'topic_fit' then nullif(p->>'topic_fit', '')::smallint else topic_fit end,
    country_fit = case when p ? 'country_fit' then nullif(p->>'country_fit', '')::smallint else country_fit end,
    verdict = case when p ? 'verdict' then nullif(p->>'verdict', '') else verdict end,
    matches = case when p ? 'matches' then nullif(btrim(p->>'matches'), '') else matches end,
    why = case when p ? 'why' then nullif(btrim(p->>'why'), '') else why end,
    rules_note = case when p ? 'rules_note' then nullif(btrim(p->>'rules_note'), '') else coalesce(rules_note, c.rules_note) end,
    rules_url = case when p ? 'rules_url' then nullif(btrim(p->>'rules_url'), '') else coalesce(rules_url, c.rules_url) end,
    evidence = case when jsonb_typeof(p->'evidence') = 'array' then p->'evidence' else evidence end,
    checked_page = case when p ? 'checked_page' then (p->>'checked_page')::boolean else checked_page end,
    min_gap_days = coalesce(nullif(p->>'min_gap_days', '')::smallint, min_gap_days),
    max_per_week = coalesce(nullif(p->>'max_per_week', '')::smallint, max_per_week),
    login_id = case when p ? 'login_id' then nullif(p->>'login_id', '')::uuid else login_id end,
    notes = case when p ? 'notes' then nullif(btrim(p->>'notes'), '') else notes end,
    updated_at = now(), updated_by = me
  where id = s.id;
  if nullif(p->>'id', '') is null then
    perform private.log_backlinks(p_client_id, 'backlink.weekly_site_added',
      jsonb_build_object('site', coalesce(nullif(btrim(p->>'space_name'), ''), d.name)));
  end if;
  return s.id;
end;
$$;

-- The account made on a weekly site goes to the vault (same as add_backlink_login, 0048).
create or replace function public.add_post_site_login(
  p_post_site_id uuid, p_site_name text, p_site_url text, p_username text, p_password text, p_has_2fa boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.backlink_post_sites;
  secret uuid;
  new_id uuid;
begin
  select * into s from public.backlink_post_sites where id = p_post_site_id;
  if not found then
    raise exception 'This site no longer exists. Reload the page.' using errcode = 'P0002';
  end if;
  perform private.require_backlinks_worker(s.client_id);
  if char_length(btrim(coalesce(p_site_name, ''))) not between 1 and 120 then
    raise exception 'Name the site (up to 120 characters).' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_username, ''))) not between 1 and 200 then
    raise exception 'Enter the username or email (up to 200 characters).' using errcode = 'P0001';
  end if;
  if coalesce(char_length(p_password), 0) not between 1 and 500 then
    raise exception 'Enter the password (up to 500 characters).' using errcode = 'P0001';
  end if;
  if p_site_url is not null and btrim(p_site_url) <> '' and (btrim(p_site_url) !~* '^https?://[^\s]+$' or char_length(p_site_url) > 500) then
    raise exception 'Use a full link starting with https://' using errcode = 'P0001';
  end if;
  secret := vault.create_secret(p_password, null, 'Client login (weekly site)');
  insert into public.client_logins (client_id, site_name, site_url, username, secret_id, has_2fa, source, created_by)
  values (s.client_id, btrim(p_site_name), nullif(btrim(coalesce(p_site_url, '')), ''), btrim(p_username), secret,
    coalesce(p_has_2fa, false), 'team', (select auth.uid()))
  returning id into new_id;
  update public.backlink_post_sites set login_id = new_id, updated_at = now(),
    updated_by = private.current_member_or_null()
  where id = p_post_site_id;
  perform private.log_onboarding(s.client_id, 'vault.added', jsonb_build_object('site', btrim(p_site_name)));
  return new_id;
end;
$$;
revoke execute on function public.add_post_site_login(uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.add_post_site_login(uuid, text, text, text, text, boolean) to authenticated;
