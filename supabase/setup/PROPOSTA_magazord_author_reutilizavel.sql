-- PROPOSTA: aplicar somente após revisão e autorização externa.
-- Pré-requisitos: diário comercial e PROPOSTA_magazord_author_diagnostic_events.sql.
-- Evolução aditiva: não modifica linhas dos diários LVP021/LVP022.
begin;
create function public.magazord_author_isbn13(value text) returns boolean
language plpgsql immutable security invoker set search_path=pg_catalog as $$
declare total integer := 0; i integer;
begin
  if value is null or value !~ '^97[89][0-9]{10}$' then return false; end if;
  for i in 1..13 loop
    total := total + substring(value,i,1)::integer * case when i % 2 = 0 then 3 else 1 end;
  end loop;
  return total % 10 = 0;
end; $$;
create table public.magazord_author_bibliography (
  registration_id uuid primary key references public.magazord_registration_jobs(id),
  store_id uuid not null, actor_id uuid not null,
  registration_fingerprint text not null check (registration_fingerprint ~ '^[a-f0-9]{64}$'),
  parent_code text not null check (length(parent_code) between 1 and 25 and btrim(parent_code)=parent_code),
  child_code text not null check (length(child_code) between 1 and 25 and btrim(child_code)=child_code),
  title text not null check (length(title) between 1 and 100 and btrim(title)=title and title !~ '[[:cntrl:]]'),
  isbn text not null check (public.magazord_author_isbn13(isbn)),
  author text not null check (length(author) between 1 and 250 and btrim(author)=author and author !~ '[[:cntrl:]]'),
  category_id integer check (category_id > 0),
  source text not null default 'operator_reviewed' check (source='operator_reviewed'),
  snapshot_hash text not null check (snapshot_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  check (lower(parent_code) <> lower(child_code)),
  check (lower(parent_code) not in ('lvp021','lvp022') and child_code not in ('9786583856166','9788551006757')),
  unique(registration_id,store_id,actor_id,parent_code,child_code,snapshot_hash)
);
create function public.magazord_guard_author_bibliography() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare registration public.magazord_registration_jobs%rowtype; part text; canonical text := '';
begin
  if tg_op <> 'INSERT' then raise check_violation using message='author_bibliography_immutable'; end if;
  select * into registration from public.magazord_registration_jobs where id=new.registration_id for key share;
  if not found or registration.stage <> 'verified'
    or (registration.store_id,registration.actor_id,registration.parent_code,registration.child_code,registration.fingerprint)
      is distinct from (new.store_id,new.actor_id,new.parent_code,new.child_code,new.registration_fingerprint)
    then raise check_violation using message='author_bibliography_scope'; end if;
  foreach part in array array[new.registration_id::text,new.store_id::text,new.actor_id::text,
    new.registration_fingerprint,new.parent_code,new.child_code,new.title,new.isbn,new.author,coalesce(new.category_id::text,'')]
  loop canonical := canonical || octet_length(part)::text || ':' || part; end loop;
  if new.snapshot_hash is distinct from encode(sha256(convert_to(canonical,'UTF8')),'hex')
    then raise check_violation using message='author_bibliography_integrity'; end if;
  return new;
end; $$;
create trigger magazord_guard_author_bibliography before insert or update or delete
on public.magazord_author_bibliography for each row execute function public.magazord_guard_author_bibliography();
create trigger magazord_guard_author_bibliography_truncate before truncate
on public.magazord_author_bibliography for each statement execute function public.magazord_guard_author_bibliography();

create table public.magazord_author_jobs (
  id uuid primary key,
  registration_id uuid not null unique,
  store_id uuid not null,actor_id uuid not null,parent_code text not null,child_code text not null,
  bibliography_hash text not null,
  characteristic_id integer not null check (characteristic_id=5),
  stage text not null check (stage='attempt_started'),
  created_at timestamptz not null default now(),
  foreign key(registration_id,store_id,actor_id,parent_code,child_code,bibliography_hash)
    references public.magazord_author_bibliography(registration_id,store_id,actor_id,parent_code,child_code,snapshot_hash),
  unique(id,registration_id,store_id,actor_id,parent_code,child_code,bibliography_hash)
);
-- Prevent a second registration/actor from bypassing the permanent target lock.
create unique index magazord_author_one_target on public.magazord_author_jobs(store_id,lower(parent_code));
create function public.magazord_guard_author_job() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare registration public.magazord_registration_jobs%rowtype;
begin
  if tg_op <> 'INSERT' then raise check_violation using message='author_attempt_immutable'; end if;
  if lower(new.parent_code) in ('lvp021','lvp022') or new.child_code in ('9786583856166','9788551006757')
    then raise check_violation using message='historical_author_blocked'; end if;
  select * into registration from public.magazord_registration_jobs where id=new.registration_id for key share;
  if not found or registration.stage <> 'verified'
    or (registration.store_id,registration.actor_id,registration.parent_code,registration.child_code)
      is distinct from (new.store_id,new.actor_id,new.parent_code,new.child_code)
    then raise check_violation using message='author_attempt_scope'; end if;
  return new;
end; $$;
create trigger magazord_guard_author_job before insert or update or delete
on public.magazord_author_jobs for each row execute function public.magazord_guard_author_job();
create trigger magazord_guard_author_job_truncate before truncate
on public.magazord_author_jobs for each statement execute function public.magazord_guard_author_job();

alter table public.magazord_author_bibliography enable row level security;
alter table public.magazord_author_jobs enable row level security;
revoke all on public.magazord_author_bibliography,public.magazord_author_jobs from public,anon,authenticated,service_role;
grant select,insert on public.magazord_author_bibliography,public.magazord_author_jobs to service_role;
revoke all on function public.magazord_author_isbn13(text),public.magazord_guard_author_bibliography(),
  public.magazord_guard_author_job() from public,anon,authenticated;
grant execute on function public.magazord_author_isbn13(text) to service_role;

-- The previous proposal used an unnamed CHECK limited to two pilots. Fail closed if it cannot be identified.
do $$
declare old_constraint text; found_count integer;
begin
  select count(*),min(conname) into found_count,old_constraint from pg_constraint
    where conrelid='public.magazord_author_diagnostic_events'::regclass and contype='c'
      and pg_get_constraintdef(oid) like '%LVP021%' and pg_get_constraintdef(oid) like '%LVP022%';
  if found_count <> 1 then raise exception 'author_diagnostic_schema_requires_review'; end if;
  execute format('alter table public.magazord_author_diagnostic_events drop constraint %I',old_constraint);
end; $$;
alter table public.magazord_author_diagnostic_events
  add column bibliography_hash text check (bibliography_hash is null or bibliography_hash ~ '^[a-f0-9]{64}$'),
  add constraint author_diagnostic_codes check (
    length(parent_code) between 1 and 25 and btrim(parent_code)=parent_code
    and length(child_code) between 1 and 25 and btrim(child_code)=child_code and lower(parent_code)<>lower(child_code)),
  add constraint author_diagnostic_attempt_binding foreign key
    (attempt_id,registration_id,store_id,actor_id,parent_code,child_code,bibliography_hash)
    references public.magazord_author_jobs(id,registration_id,store_id,actor_id,parent_code,child_code,bibliography_hash);
-- NULL bibliography_hash exempts existing historical rows from the new FK. No UPDATE/backfill is performed.
create or replace function public.magazord_guard_author_diagnostic_event() returns trigger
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
  if lower(new.parent_code) in ('lvp021','lvp022') or new.child_code in ('9786583856166','9788551006757') then
    raise check_violation using message='historical_author_blocked';
  end if;
  if new.bibliography_hash is null or not exists (
    select 1 from public.magazord_author_jobs j where j.id=new.attempt_id
      and (j.registration_id,j.store_id,j.actor_id,j.parent_code,j.child_code,j.bibliography_hash)
        is not distinct from (new.registration_id,new.store_id,new.actor_id,new.parent_code,new.child_code,new.bibliography_hash))
    then raise check_violation using message='author_diagnostic_attempt_binding'; end if;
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

create function public.magazord_author_valid_put_core(value jsonb)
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

create or replace function public.magazord_author_valid_put(value jsonb)
returns boolean language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
declare summary jsonb;
begin
  if jsonb_typeof(value) is distinct from 'object' then return false; end if;
  if value ? 'responseSummary' then
    summary := value->'responseSummary';
    if jsonb_typeof(summary) is distinct from 'object'
      or not summary ?& array['root','status','updatedCount','errorCount']
      or summary - array['root','status','updatedCount','errorCount'] <> '{}'::jsonb
      or jsonb_typeof(summary->'root') is distinct from 'string'
      or jsonb_typeof(summary->'status') is distinct from 'string'
      or not coalesce(summary->>'root' in ('object','array','other'),false)
      or not coalesce(summary->>'status' in ('success','other','missing'),false)
      or not (summary->'updatedCount'='null'::jsonb or public.magazord_author_json_integer(summary->'updatedCount',0,9007199254740991))
      or not (summary->'errorCount'='null'::jsonb or public.magazord_author_json_integer(summary->'errorCount',0,9007199254740991))
      then return false; end if;
    return public.magazord_author_valid_put_core(value-'responseSummary');
  end if;
  return public.magazord_author_valid_put_core(value);
end; $$;
revoke all on function public.magazord_author_valid_put_core(jsonb) from public,anon,authenticated;
grant execute on function public.magazord_author_valid_put_core(jsonb) to service_role;

commit;
