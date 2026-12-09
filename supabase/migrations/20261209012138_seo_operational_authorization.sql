-- SEO only. No job updates, policy activation or Magazord requests.
begin;
-- Fail rather than silently install against an incompatible journal.
do $$
begin
  if to_regclass('public.magazord_seo_jobs') is null
    or not exists (select 1 from pg_class where oid='public.magazord_seo_jobs'::regclass and relrowsecurity)
    or not exists (select 1 from pg_trigger where tgrelid='public.magazord_seo_jobs'::regclass
      and tgname='magazord_guard_seo_progress' and tgenabled='O') then
    raise exception 'seo_journal_schema_incompatible';
  end if;
end;
$$;

create table public.magazord_seo_operational_policies (
  environment text not null check (environment='homologation'),
  store_id uuid not null,
  channel_id integer not null check (channel_id>0),
  enabled boolean not null default false,
  policy_version bigint not null default 1 check (policy_version between 1 and 9007199254740991),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by name not null default current_user,
  primary key(environment,store_id,channel_id)
);
alter table public.magazord_seo_operational_policies enable row level security;
revoke all on public.magazord_seo_operational_policies from public,anon,authenticated,service_role;
grant select on public.magazord_seo_operational_policies to service_role;

-- Invoker functions; no new SECURITY DEFINER or UPDATE grant to the application.
-- Shared/exclusive transaction advisory locks serialize policy changes with CAS.
-- SELECT FOR SHARE would require an unnecessary UPDATE privilege on the policy.
create function public.magazord_guard_seo_policy() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if tg_op in ('DELETE','TRUNCATE') or current_user <> 'postgres' then
    raise check_violation using message='seo_policy_owner_only_no_delete';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('isbn-seo-policy:' || new.environment || ':' || new.store_id::text || ':' || new.channel_id::text,0));
  if tg_op='INSERT' then
    if new.enabled or new.policy_version<>1 then
      raise check_violation using message='seo_policy_initially_disabled';
    end if;
    new.created_at=clock_timestamp();
  else
    if new.environment<>old.environment or new.store_id<>old.store_id or new.channel_id<>old.channel_id
      or new.created_at<>old.created_at or new.policy_version<>old.policy_version
      or old.policy_version>=9007199254740991 then
      raise check_violation using message='seo_policy_immutable_or_invalid_version';
    end if;
    new.policy_version=old.policy_version+1;
  end if;
  new.updated_at=clock_timestamp();
  new.updated_by=current_user;
  return new;
end;
$$;
create trigger magazord_guard_seo_policy before insert or update or delete on public.magazord_seo_operational_policies
for each row execute function public.magazord_guard_seo_policy();
create trigger magazord_guard_seo_policy_truncate before truncate on public.magazord_seo_operational_policies
for each statement execute function public.magazord_guard_seo_policy();
revoke all on function public.magazord_guard_seo_policy() from public,anon,authenticated,service_role;

create or replace function public.magazord_guard_seo_progress() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  policy public.magazord_seo_operational_policies%rowtype;
  registration public.magazord_registration_jobs%rowtype;
begin
  -- Authorization cannot be supplied/replaced by a caller, even the owner.
  if (to_jsonb(new)-'stage'-'revision'-'updated_at') <> (to_jsonb(old)-'stage'-'revision'-'updated_at') then
    raise check_violation using message='seo_write_disabled_or_invalid_transition';
  end if;
  if old.stage='prepared' and new.stage='attempt_started' then
    if old.revision<>0 or new.revision<>1 or old.environment<>'homologation'
      or old.write_authorization<>'{}'::jsonb
      or jsonb_typeof(old.snapshot->'preserved') is distinct from 'object' then
      raise check_violation using message='seo_write_disabled';
    end if;
    perform pg_advisory_xact_lock_shared(hashtextextended('isbn-seo-policy:' || old.environment || ':' || old.store_id::text || ':' || old.channel_id::text,0));
    select * into policy from public.magazord_seo_operational_policies
      where environment=old.environment and store_id=old.store_id and channel_id=old.channel_id;
    if not found or not policy.enabled then
      raise check_violation using message='seo_write_disabled';
    end if;
    select * into registration from public.magazord_registration_jobs where id=old.registration_id;
    if not found or registration.stage<>'verified' or registration.store_id<>old.store_id
      or registration.actor_id<>old.actor_id or registration.parent_code<>old.parent_code or registration.child_code<>old.child_code then
      raise check_violation using message='seo_registration_not_verified';
    end if;
    new.write_authorization=jsonb_build_object(
      'mode','seo_operational_v1','policyVersion',policy.policy_version,
      'operationId',old.id,'registrationId',old.registration_id,'storeId',old.store_id,'actorId',old.actor_id,
      'environment',old.environment,'channelId',old.channel_id,'pageId',old.page_id,
      'fingerprint',old.fingerprint,'authorizedAt',clock_timestamp());
  elsif old.stage not in ('attempt_started','reconciling','uncertain')
    or new.stage not in ('reconciling','uncertain','confirmed') or new.revision<>old.revision+1 then
    raise check_violation using message='seo_write_disabled_or_invalid_transition';
  end if;
  new.updated_at=clock_timestamp();
  return new;
end;
$$;
revoke all on function public.magazord_guard_seo_progress() from public,anon,authenticated;
grant execute on function public.magazord_guard_seo_progress() to service_role;
-- No policy rows inserted: every scope remains denied by default.
commit;
