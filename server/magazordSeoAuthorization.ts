import { SEO_HOMOLOGATION, seoUuid } from '../shared/magazordSeo.js';
import type { SeoJob } from './magazordSeoStore.js';

export class SeoError extends Error {
  constructor(public code: string, public status = 409) { super(code); }
}
/** Two independent, matching approvals: backend Preview configuration AND owner-written journal receipt.
 * This is not a token or a boolean switch. It cannot authorize another operation or production. */
export function seoReleaseAllowed(env: NodeJS.ProcessEnv, job: SeoJob, origin?: string, now = Date.now()): boolean {
  try {
    if (env.MAGAZORD_BASE_URL?.replace(/\/$/, '') !== SEO_HOMOLOGATION || env.VERCEL_ENV !== 'preview'
      || env.VERCEL_GIT_COMMIT_REF !== 'feature/magazord-homologacao-etapa3'
      || !/^isbn-[a-z0-9]+-silveira8393-svgs-projects\.vercel\.app$/.test(env.VERCEL_URL || '')
      || !/^dpl_[a-zA-Z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID || '')
      || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(env.VERCEL_GIT_COMMIT_SHA || '')
      || origin !== undefined && origin !== 'https://' + env.VERCEL_URL
      || !env.MAGAZORD_SEO_HOMOLOGATION_RELEASE || env.MAGAZORD_SEO_HOMOLOGATION_RELEASE.length > 4096) return false;
    const release = JSON.parse(env.MAGAZORD_SEO_HOMOLOGATION_RELEASE), receipt = job.write_authorization as any;
    const expected = { operationId: job.id, registrationId: job.registration_id, storeId: job.store_id, actorId: job.actor_id,
      channelId: job.channel_id, pageId: job.page_id, fingerprint: job.fingerprint, commitSha: env.VERCEL_GIT_COMMIT_SHA };
    if (!release || typeof release !== 'object' || Array.isArray(release) || !receipt || typeof receipt !== 'object' || Array.isArray(receipt)
      || Object.keys(release).sort().join(',') !== Object.keys(expected).sort().join(',')
      || Object.keys(receipt).sort().join(',') !== [...Object.keys(release), 'previewHost', 'deploymentId', 'issuedAt', 'expiresAt'].sort().join(',')
      || ![job.id, job.registration_id, job.store_id, job.actor_id].every(seoUuid)
      || !Object.entries(expected).every(([k, v]) => release[k] === v)
      || !Object.keys(release).every(k => receipt[k] === release[k])
      || receipt.previewHost !== env.VERCEL_URL || receipt.deploymentId !== env.VERCEL_DEPLOYMENT_ID) return false;
    // Deployment identity is approved in the database AFTER the immutable Preview exists.
    // The backend binding uses its reviewed Git SHA, known before deployment; no redeploy loop.
    const issued = Date.parse(receipt.issuedAt), expires = Date.parse(receipt.expiresAt);
    return typeof receipt.issuedAt === 'string' && typeof receipt.expiresAt === 'string'
      && Number.isFinite(issued) && Number.isFinite(expires) && issued <= now && now < expires && expires - issued <= 15 * 60_000 && expires > issued;
  } catch { return false; }
}
export function assertSeoRelease(env: NodeJS.ProcessEnv, job: SeoJob) {
  if (!seoReleaseAllowed(env, job)) throw new SeoError('seo_write_disabled', 403);
}
