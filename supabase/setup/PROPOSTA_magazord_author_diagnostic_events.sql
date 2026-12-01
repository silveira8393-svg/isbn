-- PROPOSTA FINAL DA ETAPA 3: validada somente em PostgreSQL local/PGlite.
-- Nenhuma autorização de execução externa. Não altera tabelas ou históricos dos pilotos.
begin;

-- Validators always return true/false, never SQL NULL (CHECK accepts NULL).
create function public.magazord_author_json_integer(value jsonb, minimum numeric, maximum numeric)
returns boolean language plpgsql immutable security invoker set search_path = pg_catalog as $$
declare n numeric;
begin
  if jsonb_typeof(value) is distinct from 'number' then return false; end if;
  n := (value #>> '{}')::numeric;
  return n >= minimum and n <= maximum and n = trunc(n);
end;
$$;

create function public.magazord_author_valid_put(value jsonb)
returns boolean language plpgsql immutable security invoker set search_path = pg_catalog, public as $$
declare item jsonb; kind text; reason text;
begin
  if jsonb_typeof(value) is distinct from 'object' then return false; end if;
  if not value ?& array['kind','http','json','updatedIds','errorsPresent','reason']
    or value - array['kind','http','json','updatedIds','errorsPresent','reason'] <> '{}'::jsonb
    or jsonb_typeof(value->'kind') is distinct from 'string'
    or jsonb_typeof(value->'json') is distinct from 'string'
    or jsonb_typeof(value->'reason') is distinct from 'string'
    or jsonb_typeof(value->'updatedIds') is distinct from 'array' then return false; end if;
  if not coalesce(value->>'kind' in ('accepted','rejected','indeterminate'),false)
    or not coalesce(value->>'json' in ('valid','invalid','not_json','unavailable'),false)
    or not coalesce(jsonb_typeof(value->'errorsPresent') in ('boolean','null'),false)
    or not (value->'http' = 'null'::jsonb or public.magazord_author_json_integer(value->'http',100,599))
    or jsonb_array_length(value->'updatedIds') > 16 then return false; end if;
  for item in select * from jsonb_array_elements(value->'updatedIds') loop
    if not public.magazord_author_json_integer(item,1,9007199254740991) then return false; end if;
  end loop;
  kind := value->>'kind'; reason := value->>'reason';
  if kind = 'accepted' then
    return value->'http' = '201'::jsonb and value->>'json' = 'valid'
      and value->'updatedIds' = '[5]'::jsonb and value->'errorsPresent' = 'false'::jsonb
      and reason = 'accepted_contract';
  elsif kind = 'rejected' then
    return (reason = 'http_rejected' and public.magazord_author_json_integer(value->'http',400,499))
      or (reason = 'individual_errors' and value->'http' = '201'::jsonb
        and value->>'json' = 'valid' and value->'errorsPresent' = 'true'::jsonb);
  end if;
  return reason in ('unexpected_response','not_sent_cancelled_or_budget','timeout','network_error','invalid_json');
end;
$$;

create function public.magazord_author_valid_read(value jsonb)
returns boolean language plpgsql immutable security invoker set search_path = pg_catalog, public as $$
declare reason text; matches boolean; found boolean;
begin
  if jsonb_typeof(value) is distinct from 'object' then return false; end if;
  if not value ?& array['http','dataShape','characteristicCount','author5Found','author5ValueMatches','reason']
    or value - array['http','dataShape','characteristicCount','author5Found','author5ValueMatches','reason'] <> '{}'::jsonb
    or jsonb_typeof(value->'dataShape') is distinct from 'string'
    or jsonb_typeof(value->'reason') is distinct from 'string'
    or jsonb_typeof(value->'author5Found') is distinct from 'boolean'
    or jsonb_typeof(value->'author5ValueMatches') is distinct from 'boolean' then return false; end if;
  if not coalesce(value->>'dataShape' in ('array','object','other','unavailable'),false)
    or not (value->'http' = 'null'::jsonb or public.magazord_author_json_integer(value->'http',100,599))
    or not (value->'characteristicCount' = 'null'::jsonb
      or public.magazord_author_json_integer(value->'characteristicCount',0,9007199254740991))
    then return false; end if;
  reason := value->>'reason';
  found := (value->>'author5Found')::boolean;
  matches := (value->>'author5ValueMatches')::boolean;
  if matches or reason = 'matched' then
    return matches and found and reason = 'matched' and value->'http' = '200'::jsonb
      and value->>'dataShape' = 'array'
      and public.magazord_author_json_integer(value->'characteristicCount',1,9007199254740991);
  elsif reason = 'absent' then
    return not found and value->'http' = '200'::jsonb and value->>'dataShape' = 'array'
      and public.magazord_author_json_integer(value->'characteristicCount',0,9007199254740991);
  elsif reason = 'divergent_or_invalid' then
    return value->'http' = '200'::jsonb and value->>'dataShape' = 'array'
      and public.magazord_author_json_integer(value->'characteristicCount',1,9007199254740991);
  end if;
  return not found and reason in ('invalid_response','http_rejected','timeout','network_error');
end;
$$;

create table public.magazord_author_diagnostic_events (
  id uuid primary key,
  attempt_id uuid not null references public.magazord_author_diagnostic_events(id),
  registration_id uuid not null references public.magazord_registration_jobs(id),
  store_id uuid not null,
  actor_id uuid not null,
  parent_code text not null,
  child_code text not null,
  event_kind text not null check (event_kind in ('attempt_started','put_result','read_result')),
  prior_state text not null check (prior_state in ('not_started','attempt_started','uncertain','confirmed','put_result')),
  endpoint text not null,
  observed_at timestamptz not null check (isfinite(observed_at)),
  created_at timestamptz not null default now(),
  elapsed_ms integer not null check (elapsed_ms >= 0),
  put_result jsonb,
  reads jsonb,
  outcome text check (outcome in ('put_rejected','accepted_pending_get','accepted_value_confirmed',
    'indeterminate','value_found_unproven')),
  reason text check (reason in ('later_presence_not_attributable','http_rejected','individual_errors',
    'accepted_and_both_reads_match','parent_only','child_only','get_not_confirmed',
    'not_sent_cancelled_or_budget','timeout','network_error','invalid_json','unexpected_response',
    'historical_put_evidence_missing')),
  check ((parent_code = 'LVP021' and child_code = '9786583856166')
    or (parent_code = 'LVP022' and child_code = '9788551006757')),
  check (endpoint = '/v2/site/produto/' || parent_code || '/caracteristica'),
  check (
    (event_kind = 'attempt_started' and id = attempt_id and prior_state = 'not_started'
      and put_result is null and reads is null and outcome is null and reason is null)
    or (event_kind = 'put_result' and id <> attempt_id and prior_state = 'attempt_started'
      and put_result is not null and reads is null and outcome is null and reason is null)
    or (event_kind = 'read_result' and id <> attempt_id and prior_state <> 'not_started'
      and put_result is null and reads is not null and outcome is not null and reason is not null)
  ),
  check (put_result is null or public.magazord_author_valid_put(put_result) is true),
  check (reads is null or (
    jsonb_typeof(reads) = 'object' and reads ?& array['parent','child']
    and reads - array['parent','child'] = '{}'::jsonb
    and public.magazord_author_valid_read(reads->'parent') is true
    and public.magazord_author_valid_read(reads->'child') is true
  ) is true)
);
create unique index magazord_author_one_diagnostic_attempt
  on public.magazord_author_diagnostic_events(registration_id,store_id,parent_code)
  where event_kind = 'attempt_started';
create unique index magazord_author_one_put_result
  on public.magazord_author_diagnostic_events(attempt_id) where event_kind = 'put_result';
create unique index magazord_author_one_immediate_read
  on public.magazord_author_diagnostic_events(attempt_id)
  where event_kind = 'read_result' and prior_state = 'put_result';
create index magazord_author_diagnostic_scope
  on public.magazord_author_diagnostic_events(registration_id,store_id,actor_id,parent_code,event_kind);
alter table public.magazord_author_diagnostic_events enable row level security;
revoke all on public.magazord_author_diagnostic_events from public,anon,authenticated,service_role;
grant select,insert on public.magazord_author_diagnostic_events to service_role;

create function public.magazord_guard_author_diagnostic_event() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  registration public.magazord_registration_jobs%rowtype;
  original public.magazord_author_diagnostic_events%rowtype;
  put jsonb;
  parent_matches boolean;
  child_matches boolean;
  immediate boolean;
  expected_outcome text;
  expected_reason text;
begin
  if tg_op <> 'INSERT' then
    raise check_violation using message = 'author_diagnostic_append_only';
  end if;
  select * into registration from public.magazord_registration_jobs where id = new.registration_id;
  if not found or registration.stage is distinct from 'verified'
    or (registration.store_id,registration.actor_id,registration.parent_code,registration.child_code)
      is distinct from (new.store_id,new.actor_id,new.parent_code,new.child_code) then
    raise check_violation using message = 'author_diagnostic_registration_mismatch';
  end if;
  if new.event_kind <> 'attempt_started' then
    select * into original from public.magazord_author_diagnostic_events where id = new.attempt_id;
    if not found or original.event_kind <> 'attempt_started'
      or (original.registration_id,original.store_id,original.actor_id,original.parent_code,original.child_code)
        is distinct from (new.registration_id,new.store_id,new.actor_id,new.parent_code,new.child_code) then
      raise check_violation using message = 'author_diagnostic_attempt_mismatch';
    end if;
  end if;
  if new.event_kind = 'read_result' then
    if not (jsonb_typeof(new.reads) = 'object' and new.reads ?& array['parent','child']
      and public.magazord_author_valid_read(new.reads->'parent')
      and public.magazord_author_valid_read(new.reads->'child')) is true then
      raise check_violation using message = 'author_diagnostic_invalid_read';
    end if;
    select put_result into put from public.magazord_author_diagnostic_events
      where attempt_id = new.attempt_id and event_kind = 'put_result';
    immediate := new.prior_state = 'put_result';
    if immediate and put is null then
      raise check_violation using message = 'author_diagnostic_put_evidence_missing';
    end if;
    parent_matches := (new.reads->'parent'->>'author5ValueMatches')::boolean;
    child_matches := (new.reads->'child'->>'author5ValueMatches')::boolean;
    if not immediate and (parent_matches or child_matches) then
      expected_outcome := 'value_found_unproven'; expected_reason := 'later_presence_not_attributable';
    elsif put->>'kind' = 'rejected' then
      expected_outcome := 'put_rejected'; expected_reason := put->>'reason';
    elsif put->>'kind' = 'accepted' then
      expected_outcome := case when parent_matches and child_matches and immediate
        then 'accepted_value_confirmed' else 'accepted_pending_get' end;
      expected_reason := case when parent_matches and child_matches then 'accepted_and_both_reads_match'
        when parent_matches then 'parent_only' when child_matches then 'child_only' else 'get_not_confirmed' end;
    else
      expected_outcome := 'indeterminate'; expected_reason := coalesce(put->>'reason','historical_put_evidence_missing');
    end if;
    if new.outcome is distinct from expected_outcome or new.reason is distinct from expected_reason then
      raise check_violation using message = 'author_diagnostic_classification_mismatch';
    end if;
  end if;
  return new;
end;
$$;
create trigger magazord_guard_author_diagnostic_event
before insert or update or delete on public.magazord_author_diagnostic_events
for each row execute function public.magazord_guard_author_diagnostic_event();
create trigger magazord_guard_author_diagnostic_truncate
before truncate on public.magazord_author_diagnostic_events
for each statement execute function public.magazord_guard_author_diagnostic_event();
revoke all on function public.magazord_author_json_integer(jsonb,numeric,numeric) from public,anon,authenticated;
revoke all on function public.magazord_author_valid_put(jsonb) from public,anon,authenticated;
revoke all on function public.magazord_author_valid_read(jsonb) from public,anon,authenticated;
revoke all on function public.magazord_guard_author_diagnostic_event() from public,anon,authenticated;
grant execute on function public.magazord_author_json_integer(jsonb,numeric,numeric) to service_role;
grant execute on function public.magazord_author_valid_put(jsonb) to service_role;
grant execute on function public.magazord_author_valid_read(jsonb) to service_role;
commit;
