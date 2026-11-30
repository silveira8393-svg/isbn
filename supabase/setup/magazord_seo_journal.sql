-- Stage 2.4, local preparation only. No migration is applied remotely.
begin;
create table public.magazord_seo_jobs (
  id uuid primary key,
  registration_id uuid not null unique references public.magazord_registration_jobs(id),
  store_id uuid not null,
  actor_id uuid not null,
  environment text not null check (environment = 'homologation'),
  parent_code text not null check (length(parent_code) between 1 and 25),
  child_code text not null check (length(child_code) between 1 and 25),
  channel_id integer not null check (channel_id > 0),
  page_id integer not null check (page_id > 0),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'
    and snapshot ?& array['desired','before','writeEnabled']
    and snapshot->'writeEnabled' = 'false'::jsonb
    and jsonb_typeof(snapshot->'desired') = 'object'
    and (snapshot->'desired') ?& array['kind','value']
    and snapshot->'desired'->>'kind' = 'text'
    and jsonb_typeof(snapshot->'desired'->'value') = 'string'
    and length(btrim(snapshot->'desired'->>'value')) between 1 and 5000
    and jsonb_typeof(snapshot->'before') = 'object'
    and (snapshot->'before') ? 'kind'
    and snapshot->'before'->>'kind' in ('absent','null','empty','text')
    and (snapshot->'before'->>'kind' <> 'text' or
      (snapshot->'before' ? 'value' and jsonb_typeof(snapshot->'before'->'value') = 'string'
       and length(btrim(snapshot->'before'->>'value')) between 1 and 5000))),
  stage text not null default 'prepared' check (stage in ('prepared','attempt_started','reconciling','uncertain','confirmed')),
  revision integer not null default 0 check (revision >= 0),
  write_authorization jsonb not null default '{}'::jsonb check (jsonb_typeof(write_authorization) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(environment,channel_id,page_id),
  check (lower(parent_code) <> lower(child_code))
);
alter table public.magazord_seo_jobs enable row level security;
revoke all on public.magazord_seo_jobs from public,anon,authenticated,service_role;
grant select,insert on public.magazord_seo_jobs to service_role;
grant update(stage,revision) on public.magazord_seo_jobs to service_role;

create function public.magazord_guard_seo_insert() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare registration public.magazord_registration_jobs%rowtype;
begin
  if new.stage <> 'prepared' or new.revision <> 0 or new.write_authorization <> '{}'::jsonb then
    raise check_violation using message = 'seo_write_disabled';
  end if;
  select * into registration from public.magazord_registration_jobs where id = new.registration_id for share;
  if not found or registration.stage <> 'verified' or registration.store_id <> new.store_id
    or registration.actor_id <> new.actor_id or registration.parent_code <> new.parent_code
    or registration.child_code <> new.child_code then
    raise check_violation using message = 'seo_registration_not_verified';
  end if;
  return new;
end;
$$;
create trigger magazord_guard_seo_insert before insert on public.magazord_seo_jobs
for each row execute function public.magazord_guard_seo_insert();

create function public.magazord_guard_seo_progress() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  if (to_jsonb(new) - 'stage' - 'revision' - 'updated_at' - 'write_authorization') <>
     (to_jsonb(old) - 'stage' - 'revision' - 'updated_at' - 'write_authorization') then
    raise check_violation using message = 'seo_write_disabled_or_invalid_transition';
  end if;
  if new.write_authorization <> old.write_authorization then
    -- Only the database owner can authorize/revoke one still-prepared operation.
    -- The application role cannot UPDATE this column, even with BYPASSRLS.
    if current_user <> 'postgres' or old.stage <> 'prepared' or new.stage <> old.stage or new.revision <> old.revision then
      raise check_violation using message = 'seo_authorization_owner_only';
    end if;
  elsif old.stage = 'prepared' and new.stage = 'attempt_started' then
    if old.revision <> 0 or new.revision <> 1 or not (old.snapshot ? 'preserved')
      or jsonb_typeof(old.snapshot->'preserved') <> 'object'
      or (select count(*) from jsonb_object_keys(old.write_authorization)) <> 12
      or old.write_authorization->>'operationId' is distinct from old.id::text
      or old.write_authorization->>'registrationId' is distinct from old.registration_id::text
      or old.write_authorization->>'storeId' is distinct from old.store_id::text
      or old.write_authorization->>'actorId' is distinct from old.actor_id::text
      or old.write_authorization->>'channelId' is distinct from old.channel_id::text
      or old.write_authorization->>'pageId' is distinct from old.page_id::text
      or old.write_authorization->>'fingerprint' is distinct from old.fingerprint
      or coalesce(old.write_authorization->>'commitSha','') !~ '^[a-f0-9]{40}([a-f0-9]{24})?$'
      or coalesce(old.write_authorization->>'previewHost','') !~ '^isbn-[a-z0-9]+-silveira8393-svgs-projects[.]vercel[.]app$'
      or coalesce(old.write_authorization->>'deploymentId','') !~ '^dpl_[a-zA-Z0-9]+$'
      or not (old.write_authorization ?& array['issuedAt','expiresAt'])
      or jsonb_typeof(old.write_authorization->'issuedAt') is distinct from 'string'
      or jsonb_typeof(old.write_authorization->'expiresAt') is distinct from 'string'
      or ((old.write_authorization->>'issuedAt')::timestamptz <= clock_timestamp()
        and (old.write_authorization->>'expiresAt')::timestamptz > clock_timestamp()
        and (old.write_authorization->>'expiresAt')::timestamptz > (old.write_authorization->>'issuedAt')::timestamptz
        and (old.write_authorization->>'expiresAt')::timestamptz <= (old.write_authorization->>'issuedAt')::timestamptz + interval '15 minutes') is not true then
      raise check_violation using message = 'seo_write_disabled';
    end if;
  elsif old.stage not in ('attempt_started','reconciling','uncertain') or new.stage not in ('reconciling','uncertain','confirmed')
    or new.revision <> old.revision + 1 then
    raise check_violation using message = 'seo_write_disabled_or_invalid_transition';
  end if;
  new.updated_at = now();
  return new;
end;
$$;
create trigger magazord_guard_seo_progress before update on public.magazord_seo_jobs
for each row execute function public.magazord_guard_seo_progress();
revoke all on function public.magazord_guard_seo_insert(),public.magazord_guard_seo_progress() from public,anon,authenticated;
grant execute on function public.magazord_guard_seo_insert(),public.magazord_guard_seo_progress() to service_role;
commit;
