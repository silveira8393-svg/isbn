-- PROPOSTA ADITIVA: validar/revisar antes de qualquer aplicação no Supabase real.
-- Pré-requisitos: diário comercial, diagnóstico Autor e Autor reutilizável.
-- Não atualiza fotografias, reservas ou eventos existentes.
begin;

create function public.magazord_historical_bibliographic_target(parent text,child text) returns boolean
language sql immutable security invoker set search_path=pg_catalog as $$
  select lower(parent) in ('lvp021','lvp022','lvp025','lvp026')
    or child in ('9786583856166','9788551006757','9786554481311');
$$;
create function public.magazord_valid_bibliographic_values(value jsonb,condition text) returns boolean
language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
declare item record; total integer; i integer; code text;
begin
  if condition is null or condition not in ('novo','usado') or jsonb_typeof(value) is distinct from 'object'
    then return false; end if;
  if value='{}'::jsonb then return false; end if;
  for item in select * from jsonb_each(value) loop
    if item.key not in ('5','6','7','8','9','10','11','12','13') or jsonb_typeof(item.value) is distinct from 'string'
      then return false; end if;
    code := item.value #>> '{}';
    if length(code) not between 1 and 250 or btrim(code)<>code or code ~ '[[:cntrl:]]' then return false; end if;
    if item.key='7' and code !~ '^[12][0-9]{3}$' then return false; end if;
    if item.key='9' then
      if code !~ '^[1-9][0-9]{0,5}$' then return false; end if;
      if code::integer>100000 then return false; end if;
    end if;
    if item.key='11' and not public.magazord_author_isbn13(code) then return false; end if;
    if item.key='12' then
      if condition<>'novo' or code !~ '^[0-9]{13}$' or code='0000000000000' then return false; end if;
      total:=0;
      for i in 1..13 loop total:=total+substring(code,i,1)::integer*case when i%2=0 then 3 else 1 end; end loop;
      if total%10<>0 then return false; end if;
    end if;
  end loop;
  return not (value ? '11' and value ? '12') or value->>'11'=value->>'12';
end; $$;

alter table public.magazord_author_bibliography
  add column condition text,
  add column bibliographic_values jsonb,
  drop constraint magazord_author_bibliography_author_check,
  drop constraint magazord_author_bibliography_isbn_check,
  add constraint bibliographic_snapshot_version check (
    (condition is null and bibliographic_values is null and length(author) between 1 and 250
      and btrim(author)=author and author !~ '[[:cntrl:]]' and public.magazord_author_isbn13(isbn))
    or
    (condition is not null and bibliographic_values is not null
      and public.magazord_valid_bibliographic_values(bibliographic_values,condition)
      and author=coalesce(bibliographic_values->>'5','') and isbn=coalesce(bibliographic_values->>'11',''))
  );

create or replace function public.magazord_guard_author_bibliography() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare registration public.magazord_registration_jobs%rowtype; part text; canonical text := '';
begin
  if tg_op <> 'INSERT' then raise check_violation using message='author_bibliography_immutable'; end if;
  select * into registration from public.magazord_registration_jobs where id=new.registration_id for key share;
  if not found or registration.stage <> 'verified'
    or (registration.store_id,registration.actor_id,registration.parent_code,registration.child_code,registration.fingerprint)
      is distinct from (new.store_id,new.actor_id,new.parent_code,new.child_code,new.registration_fingerprint)
    then raise check_violation using message='author_bibliography_scope'; end if;
  if public.magazord_historical_bibliographic_target(new.parent_code,new.child_code)
    then raise check_violation using message='historical_author_blocked'; end if;
  foreach part in array array[new.registration_id::text,new.store_id::text,new.actor_id::text,
    new.registration_fingerprint,new.parent_code,new.child_code,new.title,new.isbn,new.author,coalesce(new.category_id::text,'')]
  loop canonical := canonical || octet_length(part)::text || ':' || part; end loop;
  if new.bibliographic_values is not null then
    foreach part in array array['bibliographic-v2',new.condition] loop
      canonical := canonical || octet_length(part)::text || ':' || part;
    end loop;
    for part in select key from jsonb_object_keys(new.bibliographic_values) as keys(key) order by key::integer loop
      canonical := canonical || octet_length(part)::text || ':' || part
        || octet_length(new.bibliographic_values->>part)::text || ':' || (new.bibliographic_values->>part);
    end loop;
  end if;
  if new.snapshot_hash is distinct from encode(sha256(convert_to(canonical,'UTF8')),'hex')
    then raise check_violation using message='author_bibliography_integrity'; end if;
  return new;
end; $$;
create or replace function public.magazord_guard_author_job() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare registration public.magazord_registration_jobs%rowtype;
begin
  if tg_op <> 'INSERT' then raise check_violation using message='author_attempt_immutable'; end if;
  if public.magazord_historical_bibliographic_target(new.parent_code,new.child_code)
    then raise check_violation using message='historical_author_blocked'; end if;
  select * into registration from public.magazord_registration_jobs where id=new.registration_id for key share;
  if not found or registration.stage <> 'verified'
    or (registration.store_id,registration.actor_id,registration.parent_code,registration.child_code)
      is distinct from (new.store_id,new.actor_id,new.parent_code,new.child_code)
    then raise check_violation using message='author_attempt_scope'; end if;
  return new;
end; $$;
create function public.magazord_author_valid_read_legacy(value jsonb)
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
create function public.magazord_author_valid_put_legacy(value jsonb)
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
create or replace function public.magazord_author_valid_put(value jsonb) returns boolean
language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
declare ids jsonb; transformed jsonb; item jsonb; last_id integer:=4;
begin
  if jsonb_typeof(value) is distinct from 'object' then return false; end if;
  if not value ? 'expectedIds' then return public.magazord_author_valid_put_legacy(value); end if;
  ids:=value->'expectedIds';
  if jsonb_typeof(ids) is distinct from 'array' then return false; end if;
  if jsonb_array_length(ids) not between 1 and 9 then return false; end if;
  for item in select * from jsonb_array_elements(ids) loop
    if not public.magazord_author_json_integer(item,5,13) then return false; end if;
    if (item #>> '{}')::integer<=last_id then return false; end if;
    last_id:=(item #>> '{}')::integer;
  end loop;
  transformed:=value-'expectedIds';
  if value->>'kind'='accepted' then
    if jsonb_typeof(value->'updatedIds') is distinct from 'array' then return false; end if;
    if (select jsonb_agg(updated_item order by updated_item::text::numeric) from jsonb_array_elements(value->'updatedIds') updated_item)
      is distinct from ids then return false; end if;
    transformed:=jsonb_set(transformed,'{updatedIds}','[5]'::jsonb);
  end if;
  return public.magazord_author_valid_put_legacy(transformed);
exception when invalid_text_representation then return false;
end; $$;

create or replace function public.magazord_author_valid_read(value jsonb) returns boolean
language plpgsql immutable security invoker set search_path=pg_catalog,public as $$
declare field jsonb; last_id integer:=4; all_match boolean:=true; any_found boolean:=false;
  author_found boolean:=false; author_matches boolean:=false; transformed jsonb;
begin
  if jsonb_typeof(value) is distinct from 'object' then return false; end if;
  if not value ? 'fields' and not value ? 'allValuesMatch' then return public.magazord_author_valid_read_legacy(value); end if;
  if jsonb_typeof(value->'fields') is distinct from 'array'
    or jsonb_typeof(value->'allValuesMatch') is distinct from 'boolean' then return false; end if;
  if jsonb_array_length(value->'fields') not between 1 and 9 then return false; end if;
  for field in select * from jsonb_array_elements(value->'fields') loop
    if jsonb_typeof(field) is distinct from 'object' or not field ?& array['id','found','valueMatches']
      or field-array['id','found','valueMatches']<>'{}'::jsonb
      or not public.magazord_author_json_integer(field->'id',5,13)
      or jsonb_typeof(field->'found') is distinct from 'boolean'
      or jsonb_typeof(field->'valueMatches') is distinct from 'boolean' then return false; end if;
    if (field->>'id')::integer<=last_id then return false; end if;
    last_id:=(field->>'id')::integer;
    if (field->>'valueMatches')::boolean and not (field->>'found')::boolean then return false; end if;
    all_match:=all_match and (field->>'valueMatches')::boolean;
    any_found:=any_found or (field->>'found')::boolean;
    if last_id=5 then author_found:=(field->>'found')::boolean;author_matches:=(field->>'valueMatches')::boolean;end if;
  end loop;
  if value->'author5Found' is distinct from to_jsonb(author_found)
    or value->'author5ValueMatches' is distinct from to_jsonb(author_matches)
    or value->'allValuesMatch' is distinct from to_jsonb(all_match) then return false; end if;
  if all_match and not public.magazord_author_json_integer(value->'characteristicCount',jsonb_array_length(value->'fields'),9007199254740991)
    then return false; end if;
  transformed:=(value-array['fields','allValuesMatch'])
    ||jsonb_build_object('author5Found',any_found,'author5ValueMatches',all_match);
  return public.magazord_author_valid_read_legacy(transformed);
end; $$;
create or replace function public.magazord_guard_author_diagnostic_event() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  registration public.magazord_registration_jobs%rowtype;
  original public.magazord_author_diagnostic_events%rowtype;
  put jsonb;
  expected_ids jsonb; side jsonb;
  parent_matches boolean;
  child_matches boolean;
  immediate boolean;
  expected_outcome text;
  expected_reason text;
begin
  if tg_op <> 'INSERT' then
    raise check_violation using message = 'author_diagnostic_append_only';
  end if;
  if public.magazord_historical_bibliographic_target(new.parent_code,new.child_code) then
    raise check_violation using message='historical_author_blocked';
  end if;
  if new.bibliography_hash is null or not exists (
    select 1 from public.magazord_author_jobs j where j.id=new.attempt_id
      and (j.registration_id,j.store_id,j.actor_id,j.parent_code,j.child_code,j.bibliography_hash)
        is not distinct from (new.registration_id,new.store_id,new.actor_id,new.parent_code,new.child_code,new.bibliography_hash))
    then raise check_violation using message='author_diagnostic_attempt_binding'; end if;
  select jsonb_agg(key::integer order by key::integer) into expected_ids
    from public.magazord_author_bibliography b
    cross join lateral jsonb_object_keys(b.bibliographic_values) as keys(key)
    where b.registration_id=new.registration_id;
  if expected_ids is not null then
    if new.event_kind='put_result' and new.put_result->'expectedIds' is distinct from expected_ids
      then raise check_violation using message='bibliographic_put_scope'; end if;
    if new.event_kind='read_result' then
      foreach side in array array[new.reads->'parent',new.reads->'child'] loop
        if (select jsonb_agg((item->>'id')::integer order by (item->>'id')::integer)
          from jsonb_array_elements(side->'fields') item) is distinct from expected_ids
          then raise check_violation using message='bibliographic_read_scope'; end if;
      end loop;
    end if;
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
    parent_matches := coalesce((new.reads->'parent'->>'allValuesMatch')::boolean,(new.reads->'parent'->>'author5ValueMatches')::boolean);
    child_matches := coalesce((new.reads->'child'->>'allValuesMatch')::boolean,(new.reads->'child'->>'author5ValueMatches')::boolean);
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
revoke all on function public.magazord_historical_bibliographic_target(text,text),
  public.magazord_valid_bibliographic_values(jsonb,text),
  public.magazord_author_valid_read_legacy(jsonb),public.magazord_author_valid_put_legacy(jsonb)
  from public,anon,authenticated;
grant execute on function public.magazord_historical_bibliographic_target(text,text),
  public.magazord_valid_bibliographic_values(jsonb,text),
  public.magazord_author_valid_read_legacy(jsonb),public.magazord_author_valid_put_legacy(jsonb)
  to service_role;
-- Existing table RLS, append-only grants, unique indexes and FKs remain in force.
commit;
