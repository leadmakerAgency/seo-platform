-- Target locations (docs/plans/target-locations/00-plan.md), step 1 of 2.
-- AI visibility gets its own target locations: the countries (already there) plus the cities or
-- areas to name in questions. Nothing is taken from the client's address or from the Backlinks
-- places any more. Additive: safe with the code that's live now. 0101 drops the old functions
-- after the deploy.
--
--   aiv_projects.places        cities / areas to name in suggested questions (up to 10)
--   start_aiv_project          first setup with the countries and places a person picked
--                              (replaces seed_aiv_from_setup, which guessed them)
--   save_aiv_project           saves places; questions of a removed country move to the first
--                              country (or are archived when the same question is already there)
--   private.aiv_run_params     a run takes only questions whose country is still a target

alter table public.aiv_projects
  add column if not exists places text[] not null default '{}';

alter table public.aiv_projects
  drop constraint if exists aiv_projects_places_check;
alter table public.aiv_projects
  add constraint aiv_projects_places_check check (cardinality(places) <= 10);

comment on column public.aiv_projects.countries is
  'Target countries (1-3), picked by a person on the AI visibility page. Never the client''s address.';
comment on column public.aiv_projects.places is
  'Cities or areas to name in suggested questions, picked by a person. Empty = national questions.';

-- Existing projects keep suggesting what they suggested until now: the active Backlinks cities and
-- regions, when the brief has local customers (or there is no brief).
update public.aiv_projects p
set places = coalesce((
  select array_agg(a.label order by a.created_at)
  from (
    select left(btrim(t.label), 80) as label, t.created_at
    from public.backlink_targets t
    where t.client_id = p.client_id and t.active and t.kind in ('city', 'region')
    order by t.created_at
    limit 10
  ) a
), '{}')
where p.places = '{}'
  and not exists (
    select 1 from public.backlink_briefs b
    where b.client_id = p.client_id and not ('local' = any (b.reach))
  );

-- ISO codes, upper case, in the order given, without repeats.
create or replace function private.aiv_country_list(p jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(c order by ord), '{}') from (
    select upper(btrim(x)) as c, min(ord) as ord
    from jsonb_array_elements_text(case jsonb_typeof(p) when 'array' then p else '[]'::jsonb end) with ordinality as e(x, ord)
    where upper(btrim(x)) ~ '^[A-Z]{2}$'
    group by upper(btrim(x))
  ) a
$$;

revoke execute on function private.aiv_country_list(jsonb) from public, anon;
grant execute on function private.aiv_country_list(jsonb) to authenticated, service_role;

-- Snapshot of what a run covers: only questions asked from a country that is still a target.
create or replace function private.aiv_run_params(p_client_id uuid, p_prompt_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'caps', jsonb_build_object('max_usd', s.aiv_max_run_usd),
    'models', to_jsonb(p.models),
    'countries', to_jsonb(p.countries),
    'language', p.language,
    'project_version', p.version,
    'claude_model', s.aiv_claude_model,
    'perplexity_model', s.aiv_perplexity_model,
    'prompt_ids', coalesce((
      select jsonb_agg(q.id order by q.created_at) from public.aiv_prompts q
      where q.client_id = p_client_id and q.status = 'active'
        and q.country = any (p.countries)
        and (p_prompt_ids is null or q.id = any (p_prompt_ids))
    ), '[]'::jsonb)
  )
  from public.aiv_projects p, public.dfs_settings s
  where p.client_id = p_client_id and s.id
$$;

-- First setup. The person picks the target countries (and, for local clients, the places) on the
-- setup card; the rest is filled from what the agency already knows about the business. Does
-- nothing when a project exists.
create or replace function public.start_aiv_project(p_client_id uuid, p_countries text[], p_places text[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.clients;
  bp public.client_business_profiles;
  br public.backlink_briefs;
  v_countries text[] := private.aiv_country_list(to_jsonb(coalesce(p_countries, '{}')));
  v_places text[] := private.aiv_text_list(to_jsonb(coalesce(p_places, '{}')), 10, 80);
  v_brand text;
  r record;
  slot smallint := 1;
begin
  perform private.require_aiv_manager(p_client_id);
  if cardinality(v_countries) not between 1 and 3 then
    raise exception 'Choose 1 to 3 target countries.' using errcode = '22023';
  end if;
  if exists (select 1 from public.aiv_projects where client_id = p_client_id) then
    return false;
  end if;
  select * into c from public.clients where id = p_client_id;
  select * into bp from public.client_business_profiles where client_id = p_client_id;
  select * into br from public.backlink_briefs where client_id = p_client_id;
  v_brand := left(private.aiv_norm_text(coalesce(nullif(bp.business_name, ''), c.name)), 80);

  insert into public.aiv_projects (client_id, brand_name, description, industry, personas, countries, places, updated_by, next_run_at)
  values (p_client_id, v_brand, left(nullif(private.aiv_norm_text(bp.description), ''), 600),
    left(nullif(private.aiv_norm_text(coalesce(c.industry, bp.primary_category)), ''), 80),
    case when br.audience is not null and btrim(br.audience) <> '' then array[left(btrim(br.audience), 80)] else '{}' end,
    v_countries, v_places, private.current_member_or_null(), private.aiv_next_run_at('weekly', 1::smallint));

  insert into public.aiv_brands (client_id, is_own, display_name, tracked_names, domains, color_slot, source, created_by)
  values (p_client_id, true, v_brand, array[v_brand],
    coalesce(array_remove(array[private.website_host(c.website)], null), '{}'), 0, 'team', private.current_member_or_null())
  on conflict do nothing;

  for r in
    select cc.domain, coalesce(nullif(btrim(cc.name), ''), initcap(split_part(cc.domain, '.', 1))) as name
    from public.client_competitors cc
    where cc.client_id = p_client_id and cc.active
    order by cc.created_at
    limit 7
  loop
    insert into public.aiv_brands (client_id, is_own, display_name, tracked_names, domains, color_slot, source, created_by)
    values (p_client_id, false, left(r.name, 80), array[left(r.name, 60)], array[lower(r.domain)], slot, 'competitors',
      private.current_member_or_null())
    on conflict do nothing;
    slot := slot + 1;
  end loop;

  perform private.log_backlinks(p_client_id, 'ai.project_saved',
    jsonb_build_object('seeded', true, 'countries', to_jsonb(v_countries)));
  return true;
end;
$$;

revoke execute on function public.start_aiv_project(uuid, text[], text[]) from public, anon;
grant execute on function public.start_aiv_project(uuid, text[], text[]) to authenticated, service_role;

-- p: {brand_name, description, industry, personas[], brand_identity[], models[], countries[], places[],
--     language, frequency, run_weekday, paused, own_names[], own_domains[]}
create or replace function public.save_aiv_project(p_client_id uuid, p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  old public.aiv_projects;
  v_brand text := private.aiv_norm_text(p->>'brand_name');
  v_models public.aiv_model[];
  v_countries text[] := private.aiv_country_list(p->'countries');
  v_places text[];
  v_freq text := coalesce(nullif(p->>'frequency', ''), 'weekly');
  v_weekday smallint := coalesce((p->>'run_weekday')::smallint, 1);
  v_paused boolean := coalesce((p->>'paused')::boolean, false);
  v_lang text := coalesce(nullif(p->>'language', ''), 'en');
  v_names text[];
  v_domains text[];
  v_next timestamptz;
  v_version integer;
  v_moved integer := 0;
  v_archived integer := 0;
  q record;
begin
  perform private.require_aiv_manager(p_client_id);
  if char_length(v_brand) not between 1 and 80 then
    raise exception 'Give the brand name (up to 80 characters).' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct m::public.aiv_model), '{}') into v_models
    from jsonb_array_elements_text(coalesce(p->'models', '[]')) m
    where m in ('chatgpt', 'gemini', 'ai_overview', 'ai_mode', 'claude', 'perplexity');
  if cardinality(v_models) = 0 then
    raise exception 'Pick at least one AI platform.' using errcode = '22023';
  end if;
  if cardinality(v_countries) not between 1 and 3 then
    raise exception 'Choose 1 to 3 target countries.' using errcode = '22023';
  end if;
  if v_freq not in ('weekly', 'twice_weekly', 'daily') then
    raise exception 'Unknown frequency.' using errcode = '22023';
  end if;
  select * into old from public.aiv_projects where client_id = p_client_id for update;
  if v_freq <> 'weekly' and v_freq is distinct from old.frequency and not private.has_role('{admin}') then
    raise exception 'Only admins can check a client more often than weekly.' using errcode = '42501';
  end if;
  if v_weekday not between 0 and 6 or v_lang !~ '^[a-z]{2}(-[A-Z]{2})?$' then
    raise exception 'Check the schedule and language.' using errcode = '22023';
  end if;
  if char_length(coalesce(p->>'description', '')) > 600 or char_length(coalesce(p->>'industry', '')) > 80 then
    raise exception 'Keep the description under 600 characters and the industry under 80.' using errcode = '22023';
  end if;
  -- Places: only changed when sent (older callers don't send them).
  v_places := case when p ? 'places' then private.aiv_text_list(p->'places', 10, 80) else coalesce(old.places, '{}') end;

  v_next := case
    when old.client_id is null or old.next_run_at is null or old.frequency <> v_freq or old.run_weekday <> v_weekday
      or (old.paused and not v_paused)
    then private.aiv_next_run_at(v_freq, v_weekday)
    else old.next_run_at end;

  insert into public.aiv_projects as t (client_id, brand_name, description, industry, personas, brand_identity, models,
    countries, places, language, frequency, run_weekday, next_run_at, paused, updated_by)
  values (p_client_id, v_brand, nullif(private.aiv_norm_text(p->>'description'), ''),
    nullif(private.aiv_norm_text(p->>'industry'), ''),
    private.aiv_text_list(p->'personas', 8, 80), private.aiv_text_list(p->'brand_identity', 8, 40),
    v_models, v_countries, v_places, v_lang, v_freq, v_weekday, v_next, v_paused, private.current_member_or_null())
  on conflict (client_id) do update set
    brand_name = excluded.brand_name, description = excluded.description, industry = excluded.industry,
    personas = excluded.personas, brand_identity = excluded.brand_identity, models = excluded.models,
    countries = excluded.countries, places = excluded.places, language = excluded.language,
    frequency = excluded.frequency, run_weekday = excluded.run_weekday, next_run_at = excluded.next_run_at,
    paused = excluded.paused, updated_by = excluded.updated_by, updated_at = now(), version = t.version + 1
  returning version into v_version;

  -- Questions asked from a country that is no longer a target: ask them from the first target
  -- country instead; when the same question is already asked there, archive the extra one.
  for q in
    select id, text, status from public.aiv_prompts
    where client_id = p_client_id and not (country = any (v_countries))
    order by created_at, id
  loop
    if exists (select 1 from public.aiv_prompts o
               where o.client_id = p_client_id and o.id <> q.id
                 and lower(o.text) = lower(q.text) and o.country = v_countries[1]) then
      if q.status = 'active' then
        update public.aiv_prompts set status = 'archived', archived_at = now() where id = q.id;
        v_archived := v_archived + 1;
      end if;
    else
      update public.aiv_prompts set country = v_countries[1] where id = q.id;
      v_moved := v_moved + 1;
    end if;
  end loop;

  v_names := private.aiv_text_list(coalesce(p->'own_names', '[]') || to_jsonb(array[v_brand]), 10, 60);
  select coalesce(array_agg(distinct h), '{}') into v_domains from (
    select private.aiv_host(x) h from jsonb_array_elements_text(coalesce(p->'own_domains', '[]')) x
    union all
    select private.website_host(c.website) from public.clients c where c.id = p_client_id
  ) d where h is not null and h ~ '^[a-z0-9.-]+\.[a-z]{2,}$';
  insert into public.aiv_brands as ab (client_id, is_own, display_name, tracked_names, domains, color_slot, source, created_by)
  values (p_client_id, true, v_brand, v_names, v_domains[1:10], 0, 'team', private.current_member_or_null())
  on conflict (client_id) where is_own do update set
    display_name = excluded.display_name,
    tracked_names = case when p ? 'own_names' then excluded.tracked_names
                         else (select coalesce(array_agg(distinct x), '{}') from unnest(ab.tracked_names || array[v_brand]) x) end,
    domains = case when p ? 'own_domains' then excluded.domains else ab.domains end,
    active = true, updated_at = now();

  perform private.log_backlinks(p_client_id, 'ai.project_saved', jsonb_build_object('version', v_version));
  return jsonb_build_object('version', v_version, 'next_run_at', v_next, 'moved', v_moved, 'archived', v_archived);
end;
$$;
