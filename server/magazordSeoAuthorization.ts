import { SEO_HOMOLOGATION, seoUuid, seoId } from '../shared/magazordSeo.js';
import type { SeoJob } from './magazordSeoStore.js';

export class SeoError extends Error {
  constructor(public code: string, public status = 409) { super(code); }
}
export interface SeoPolicy { environment: 'homologation'; store_id: string; channel_id: number; enabled: boolean; policy_version: number }
export function validSeoPolicy(value: any): value is SeoPolicy {
  return !!value && value.environment === 'homologation' && seoUuid(value.store_id) && seoId(value.channel_id)
    && typeof value.enabled === 'boolean' && Number.isSafeInteger(value.policy_version) && value.policy_version > 0;
}
export function seoRuntimeAllowed(env: NodeJS.ProcessEnv, origin?: string): boolean {
  return env.MAGAZORD_BASE_URL?.replace(/\/$/, '') === SEO_HOMOLOGATION && env.VERCEL_ENV === 'preview'
    && env.VERCEL_GIT_COMMIT_REF === 'feature/magazord-homologacao-etapa3'
    && /^isbn-[a-z0-9]+-silveira8393-svgs-projects\.vercel\.app$/.test(env.VERCEL_URL || '')
    && /^dpl_[a-zA-Z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID || '')
    && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(env.VERCEL_GIT_COMMIT_SHA || '')
    && (origin === undefined || origin === 'https://' + env.VERCEL_URL);
}
/** Database-generated CAS evidence, never a browser proof or a legacy release. */
export function seoEvidenceMatches(job: SeoJob): boolean {
  const evidence = job.write_authorization as any;
  const expected = { mode: 'seo_operational_v1', operationId: job.id, registrationId: job.registration_id,
    storeId: job.store_id, actorId: job.actor_id, environment: job.environment, channelId: job.channel_id,
    pageId: job.page_id, fingerprint: job.fingerprint };
  return !!evidence && typeof evidence === 'object' && !Array.isArray(evidence)
    && Object.keys(evidence).sort().join(',') === [...Object.keys(expected), 'policyVersion', 'authorizedAt'].sort().join(',')
    && Object.entries(expected).every(([key, value]) => evidence[key] === value)
    && Number.isSafeInteger(evidence.policyVersion) && evidence.policyVersion > 0
    && typeof evidence.authorizedAt === 'string' && Number.isFinite(Date.parse(evidence.authorizedAt));
}
export function seoOperationalAllowed(env: NodeJS.ProcessEnv, job: SeoJob, policy?: SeoPolicy, origin?: string): boolean {
  if (!seoRuntimeAllowed(env, origin) || job.environment !== 'homologation' || !validSeoPolicy(policy) || !policy.enabled
    || policy.environment !== job.environment || policy.store_id !== job.store_id || policy.channel_id !== job.channel_id
    || !job.snapshot.preserved) return false;
  if (job.stage === 'prepared' && job.revision === 0) {
    const evidence = job.write_authorization;
    return evidence === undefined || !!evidence && typeof evidence === 'object' && !Array.isArray(evidence) && Object.keys(evidence).length === 0;
  }
  return job.stage === 'attempt_started' && job.revision === 1 && seoEvidenceMatches(job)
    && (job.write_authorization as any).policyVersion === policy.policy_version;
}
export function assertSeoOperational(env: NodeJS.ProcessEnv, job: SeoJob, policy?: SeoPolicy, origin?: string): void {
  if (!seoOperationalAllowed(env, job, policy, origin)) throw new SeoError('seo_write_disabled', 403);
}
