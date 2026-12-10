-- Local preparation only. No backfill, activation, new table or remote application.
begin;
alter table public.magazord_media_jobs
  add column duplicate_evidence jsonb,
  add column reuse_evidence jsonb;
-- Operational authorization stays in the backend gate and existing registration permissions.
revoke update on public.magazord_media_jobs from service_role;
grant update(stage,media_id,duplicate_evidence,reuse_evidence) on public.magazord_media_jobs to service_role;

create function public.magazord_guard_media_reuse_insert() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if new.duplicate_evidence is not null or new.reuse_evidence is not null then
    raise check_violation using message='invalid_media_initial_evidence';
  end if;
  return new;
end; $$;
create trigger magazord_guard_media_reuse_insert before insert on public.magazord_media_jobs
for each row execute function public.magazord_guard_media_reuse_insert();
revoke all on function public.magazord_guard_media_reuse_insert() from public,anon,authenticated;
grant execute on function public.magazord_guard_media_reuse_insert() to service_role;

create or replace function public.magazord_guard_media_progress() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare d jsonb; p jsonb;
begin
  if (to_jsonb(new)-'stage'-'media_id'-'updated_at'-'duplicate_evidence'-'reuse_evidence') <>
     (to_jsonb(old)-'stage'-'media_id'-'updated_at'-'duplicate_evidence'-'reuse_evidence') then
    raise check_violation using message='immutable_media_identity';
  end if;
  -- One immutable observation, only after the single upload intent. No automatic release.
  if old.stage='upload_started' and new.stage=old.stage and new.media_id is null
     and old.duplicate_evidence is null and new.duplicate_evidence is not null
     and new.reuse_evidence is not distinct from old.reuse_evidence then
    d=new.duplicate_evidence;
    if not coalesce(jsonb_typeof(d)='object' and d->>'version'='1' and d->>'httpStatus'='409'
       and d->>'candidateId' ~ '^[1-9][0-9]{0,15}$' and (d->>'candidateId')::numeric<=9007199254740991
       and d->>'sha256' ~ '^[a-f0-9]{64}$' and d->>'fingerprint'=old.fingerprint
       and (old.image_reference not like 'local-photo:%' or old.image_reference ~ ('^local-photo:v1:[a-f0-9]{64}:(jpg|png|webp):'||(d->>'sha256')||'$'))
       and d->>'field' in ('existingMediaId','data.id','data.midiaId','message','error.message','msg')
       and (d->>'observedAt')::timestamptz<=now()+interval '5 seconds'
       and d- 'version'-'httpStatus'-'candidateId'-'sha256'-'fingerprint'-'field'-'observedAt'='{}'::jsonb,false) then
      raise check_violation using message='invalid_media_duplicate_evidence';
    end if;
    new.updated_at=now(); return new;
  end if;
  if new.duplicate_evidence is distinct from old.duplicate_evidence then
    raise check_violation using message='immutable_media_duplicate_evidence';
  end if;
  -- Reuse resolution uses the same upload_started -> uploaded CAS, with immutable proof.
  if old.stage='upload_started' and new.stage='uploaded' and old.duplicate_evidence is not null then
    d=old.duplicate_evidence; p=new.reuse_evidence;
    if old.reuse_evidence is not null or not coalesce(p->>'version'='1' and p->>'origin'='reused' and p->>'fingerprint'=old.fingerprint
       and p->>'candidateId'=d->>'candidateId' and new.media_id=(d->>'candidateId')::bigint
       and p->>'sha256'=d->>'sha256'
       and jsonb_typeof(p->'beforeTarget')='array'
       and jsonb_array_length(p->'beforeTarget')=old.image_position
       and jsonb_typeof(p->'beforeTargetParent')='array'
       and p->'metadata'->>'id'=d->>'candidateId' and p->'metadata'->>'tipo'='6' and p->'metadata'->>'tipoMidia'='1'
       and p->'metadata'->>'mimeType' in ('image/jpeg','image/png','image/webp')
       and (p->>'verifiedAt')::timestamptz between now()-interval '30 seconds' and now()+interval '5 seconds'
       and p-'version'-'origin'-'fingerprint'-'candidateId'-'sha256'-'verifiedAt'-'metadata'-'beforeTarget'-'beforeTargetParent'='{}'::jsonb,false) then
      raise check_violation using message='invalid_media_reuse_resolution';
    end if;
    new.updated_at=now(); return new;
  end if;
  if new.reuse_evidence is distinct from old.reuse_evidence then
    if not coalesce(old.stage='link_started' and new.stage='linked' and old.reuse_evidence is not null
       and new.reuse_evidence-'confirmedAt'=old.reuse_evidence and old.reuse_evidence->>'confirmedAt' is null
       and (new.reuse_evidence->>'confirmedAt')::timestamptz between now()-interval '30 seconds' and now()+interval '5 seconds',false) then
      raise check_violation using message='immutable_media_reuse_evidence';
    end if;
  elsif old.reuse_evidence is not null and new.stage='linked' then
    raise check_violation using message='media_reuse_confirmation_required';
  end if;
  if not (
    (old.stage='prepared' and new.stage='upload_started' and new.media_id is null)
    or (old.stage='upload_started' and new.stage='uploaded' and new.media_id>0 and old.duplicate_evidence is null and new.reuse_evidence is null)
    or (old.stage='uploaded' and new.stage='link_started' and new.media_id=old.media_id)
    or (old.stage='link_started' and new.stage='linked' and new.media_id=old.media_id)
  ) then raise check_violation using message='invalid_media_transition'; end if;
  new.updated_at=now(); return new;
end; $$;
comment on column public.magazord_media_jobs.duplicate_evidence is 'Bounded exact HTTP409 observation; not operational authorization. No historical backfill.';
comment on column public.magazord_media_jobs.reuse_evidence is 'Backend verification and GET confirmation; no image, raw response or credential.';
commit;
