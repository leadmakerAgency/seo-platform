-- 0132_manual_site_relevance: a one-time site added by hand keeps what the relevance check said
-- (docs/plans/backlinks/13-one-time-and-weekly-links.md, Phase 5 and 4.8 step 5). Same function as
-- 0046 plus the four review fields, so the grants stay as they are.

create or replace function public.add_manual_site(p_client_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := lower(btrim(coalesce(p->>'site_key', '')));
  v_domain text := lower(btrim(coalesce(p->>'domain', '')));
  v_url text := btrim(coalesce(p->>'url', ''));
  v_name text := btrim(coalesce(p->>'name', ''));
  v_type public.directory_type := coalesce(nullif(p->>'type', ''), 'other')::public.directory_type;
  v_cost text := coalesce(nullif(p->>'cost_type', ''), 'unknown');
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_fit smallint;
  v_step text := nullif(p->>'what_to_do', '');
  d public.directories;
  res text;
  own text;
  opp uuid;
begin
  perform private.require_backlinks_worker(p_client_id);
  if v_key !~ '^[a-z0-9][a-z0-9.-]*[a-z0-9](/[^\s]*)?$' or char_length(v_key) > 300 or position(':' in v_key) > 0 then
    raise exception 'That doesn''t look like a website address.' using errcode = '22023';
  end if;
  if v_domain !~ '^[a-z0-9][a-z0-9.-]*\.[a-z0-9-]+$' or char_length(v_domain) > 253 then
    raise exception 'That doesn''t look like a website address.' using errcode = '22023';
  end if;
  if v_url !~* '^https?://[^\s]+$' or char_length(v_url) > 2000 then
    raise exception 'Use a full link starting with https://' using errcode = '22023';
  end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'Give the site a name (up to 120 characters).' using errcode = '22023';
  end if;
  if v_cost not in ('free', 'paid', 'unknown') then
    raise exception 'Unknown cost.' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'Keep the note under 1,000 characters.' using errcode = '22023';
  end if;
  if coalesce(p->>'ai_fit', '') ~ '^[1-5]$' then v_fit := (p->>'ai_fit')::smallint; end if;
  if v_step not in ('submit_listing', 'claim_profile', 'join', 'ask_to_be_added', 'pitch_article', 'be_a_guest', 'paid_listing') then v_step := null; end if;
  select private.website_host(website) into own from public.clients where id = p_client_id;
  if own is not null and (v_domain = own or own like '%.' || v_domain) then
    raise exception 'That''s the client''s own website.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.clients c where c.id <> p_client_id
             and private.website_host(c.website) in (v_domain, 'www.' || v_domain)) then
    raise exception 'That''s another agency client''s website.' using errcode = 'P0001';
  end if;

  insert into public.directories (site_key, domain, rank_target, name, type, type_source, submit_url, cost_type, notes)
  values (v_key, v_domain, v_domain, v_name, v_type, 'manual',
    case when char_length(v_url) <= 500 then v_url end, v_cost, v_note)
  on conflict (site_key) do nothing;
  select * into d from public.directories where site_key = v_key;
  if d.status = 'blocked' and not private.has_role('{admin,manager}') then
    raise exception 'This site is blocked for all clients (%). Ask a manager.', coalesce(d.blocked_reason, 'no reason given')
      using errcode = 'P0001';
  end if;

  res := private.manual_approve(p_client_id, d.id, v_url, v_name);
  if res like 'refused:%' then
    raise exception 'This place was % for this client before. Restore it in Standard Search first.',
      case split_part(res, ':', 2) when 'rejected' then 'rejected' else 'hidden' end
      using errcode = 'P0001';
  end if;
  select id into opp from public.backlink_opportunities where client_id = p_client_id and directory_id = d.id;
  -- What "Check it fits this client" said. A search's own review, when there is one, stays.
  update public.backlink_opportunities set
    ai_fit = coalesce(ai_fit, v_fit),
    matches = coalesce(matches, nullif(left(btrim(coalesce(p->>'matches', '')), 200), '')),
    ai_reason = coalesce(ai_reason, nullif(left(btrim(coalesce(p->>'ai_reason', '')), 200), '')),
    what_to_do = coalesce(what_to_do, v_step)
  where id = opp;

  if coalesce((p->>'suggest')::boolean, false) and not exists (select 1 from public.backlink_catalog where directory_id = d.id) then
    insert into public.backlink_catalog (directory_id, kind, category, name, home_url, active, suggestion_status,
      suggested_by, suggested_client_id, notes, created_by, updated_by)
    values (d.id, 'site',
      case d.type
        when 'maps' then 'maps_core' when 'review_site' then 'b2b_reviews' when 'marketplace' then 'software'
        when 'social' then 'social_profile' when 'news_blog' then 'publishing' when 'podcast' then 'podcast'
        when 'community' then 'community' when 'sponsorship' then 'local_play' when 'guest_post' then 'marketplace_paid'
        when 'industry_directory' then 'professional' else 'citation'
      end::public.catalog_category,
      v_name, case when char_length(v_url) <= 500 then v_url end, false, 'pending',
      private.current_member_or_null(), p_client_id, v_note, private.current_member_or_null(), private.current_member_or_null());
  end if;

  perform private.log_backlinks(p_client_id, 'backlink.manual_added', jsonb_build_object('site', v_name, 'result', res));
  return jsonb_build_object('result', res, 'opportunity_id', opp,
    'submission_id', (select s.id from public.backlink_submissions s where s.opportunity_id = opp));
end;
$$;
