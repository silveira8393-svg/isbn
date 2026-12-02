import { seoSchemaDiagnosticEnabled } from './magazordSeoSchemaDiagnostic.js';
import { randomUUID } from 'node:crypto';
import { authorizeAmazonSearch, AmazonAccessError, readLimitedJson } from './amazonAuthorization.js';
import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { SEO_HOMOLOGATION, captureSeo, sameSeo, seoId, seoUuid } from '../shared/magazordSeo.js';
import { createSeoTransport, SeoError, SeoTransportError, reportSeoDiagnostic } from './magazordSeoTransport.js';
import { assertSeoJob, createSeoStore, seoFingerprint, type SeoJob, type SeoStore } from './magazordSeoStore.js';
import { seoReleaseAllowed, assertSeoRelease } from './magazordSeoAuthorization.js';
import { executeSeoOperation } from './magazordSeoOperation.js';

/** Selective reuse of the earlier Preview lookup: same-origin/AAL2, fixed host and filtered GET.
 * Writes require matching, short-lived owner/backend approval of one exact Preview operation. */
export function createMagazordSeoFunction(options: { env?: NodeJS.ProcessEnv; fetcher?: typeof fetch; journal?: SeoStore } = {}) {
  const env = options.env || process.env;
  return async (request: Request): Promise<Response> => {
    const reply = (body: object, status = 200, writeEnabled = false) => Response.json({ ...body, writeEnabled }, { status, headers: {
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...(status === 405 ? { Allow: 'POST' } : {}),
    } });
    try {
      if (request.method !== 'POST') return reply({ code: 'method_not_allowed' }, 405);
      const url = new URL(request.url);
      if (url.pathname !== '/api/magazord/price' || url.search !== '?seo=1') throw new SeoError('invalid_seo_request', 400);
      // Browser POSTs must provide the exact application origin, including in local development.
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new SeoError('origin_denied', 403);
      if (resolveMagazordBaseUrl(env.MAGAZORD_BASE_URL) !== SEO_HOMOLOGATION) throw new SeoError('homologation_only', 403);
      const storeId = request.headers.get('x-isbn-store-id');
      if (!seoUuid(storeId) || storeId !== env.MAGAZORD_STORE_ID) throw new SeoError('store_access_denied', 403);
      const started = Date.now(), deadline = AbortSignal.timeout(28000), underlying = options.fetcher || fetch;
      const fetcher: typeof fetch = (input, init) => {
        const target = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        const cap = AbortSignal.timeout(target.origin === new URL(SEO_HOMOLOGATION).origin ? init?.method === 'PATCH' ? 4000 : 3000 : 2000);
        return underlying(input, { ...init, signal: AbortSignal.any([deadline, cap, ...(init?.signal ? [init.signal] : [])]) });
      };
      await authorizeAmazonSearch(request, env, fetcher);
      const actor = JSON.parse(Buffer.from(request.headers.get('authorization')!.split('.')[1], 'base64url').toString()).sub;
      if (!seoUuid(actor)) throw new SeoError('store_access_denied', 403);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) throw new SeoError('json_required', 415);
      const body = await readLimitedJson(request.body, 32 * 1024, AbortSignal.any([deadline, AbortSignal.timeout(1000)]));
      if (['write', 'patch', 'create', 'simulate'].includes(body?.action)
        || body?.action === 'send' && !env.MAGAZORD_SEO_HOMOLOGATION_RELEASE) throw new SeoError('seo_write_disabled', 403);
      if (!body || typeof body !== 'object' || Array.isArray(body) || !['lookup', 'prepare', 'status', 'reconcile', 'send'].includes(body.action)
        || !seoUuid(body.registrationId) || Object.keys(body).some(k => !['action', 'registrationId', ...(body.action === 'prepare' ? ['metaDescription'] : []), ...(body.action === 'send' ? ['operationId', 'fingerprint'] : [])].includes(k))
        || body.action === 'send' && (!seoUuid(body.operationId) || !/^[a-f0-9]{64}$/.test(body.fingerprint || '')))
        throw new SeoError('invalid_seo_request', 400);
      const journal = options.journal || createSeoStore(env, fetcher);
      const registration = await journal.registration(body.registrationId, storeId, actor);
      if (!registration) throw new SeoError('registration_not_verified');
      let channels: any;
      try { channels = JSON.parse(env.MAGAZORD_HOMOLOGATION_CHANNELS || ''); } catch { throw new SeoError('channel_not_configured', 503); }
      if (!channels || typeof channels !== 'object' || Array.isArray(channels) || !Object.hasOwn(channels, storeId) || !seoId(channels[storeId])) throw new SeoError('channel_not_configured', 503);
      const channel = channels[storeId], transport = createSeoTransport(env, fetcher);
      const validate = (job: SeoJob) => {
        assertSeoJob(job);
        if (job.registration_id !== registration.id || job.store_id !== storeId || job.actor_id !== actor || job.channel_id !== channel
          || job.parent_code !== registration.parent_code || job.child_code !== registration.child_code) throw new SeoError('seo_snapshot_changed');
      };
      if (body.action === 'lookup') {
        await transport.diagnoseCharacteristics(registration.parent_code, registration.child_code);
        const diagnostic=registration.parent_code==='LVP027'&&seoSchemaDiagnosticEnabled(env,registration.child_code,channel);
        const found=await transport.lookup(registration.child_code,channel,diagnostic?undefined:registration.parent_code);
        if(diagnostic&&found.status==='single_candidate'){
          try {await transport.read(found.pages[0].id,channel,'prepare_detail');}
          catch(error){
            return reply({...found,diagnostic:error instanceof SeoTransportError?error.diagnostic:
              reportSeoDiagnostic({phase:'prepare_detail',reason:'unexpected_response',httpStatus:null})});
          }
        }
        return reply(found);
      }
      const existing = await journal.find(registration.id, storeId, actor);
      if (existing) validate(existing);
      const state = (job: SeoJob) => reply({ status: job.stage, operationId: job.id, snapshot: job.snapshot,
        fingerprint: job.fingerprint, pageId: job.page_id, channelId: job.channel_id, childCode: job.child_code }, 200,
        job.stage === 'prepared' && !!job.snapshot.preserved && seoReleaseAllowed(env, job, url.origin));
      if (body.action === 'prepare') {
        const desired = captureSeo(body);
        if (desired.kind !== 'text') throw new SeoError('seo_text_' + desired.kind, 400);
        if (existing) {
          if (!sameSeo(existing.snapshot.desired, desired)) throw new SeoError('seo_snapshot_changed');
          return state(existing);
        }
        const found = await transport.lookup(registration.child_code, channel, undefined, 'prepare_lookup');
        if (found.status !== 'single_candidate') return reply({...found,diagnostic:found.diagnostic ||
          reportSeoDiagnostic({phase:'prepare_lookup',reason:'candidate_not_unique',httpStatus:null})});
        let page;
        try { page = await transport.read(found.pages[0].id, channel, 'prepare_detail'); }
        catch(error) { return reply({status:'inconclusive',pages:[],diagnostic:error instanceof SeoTransportError?error.diagnostic:
          reportSeoDiagnostic({phase:'prepare_detail',reason:'unexpected_response',httpStatus:null})}); }
        if (!sameSeo(page.metaDescription, found.pages[0].metaDescription)) return reply({status:'inconclusive',pages:[],
          diagnostic:reportSeoDiagnostic({phase:'prepare_compare',reason:'meta_description_mismatch',httpStatus:null,
            listMetaKind:found.pages[0].metaDescription.kind,detailMetaKind:page.metaDescription.kind})});
        const identity = { registration_id: registration.id, store_id: storeId, actor_id: actor, environment: 'homologation' as const,
          parent_code: registration.parent_code, child_code: registration.child_code, channel_id: channel, page_id: page.id,
          snapshot: { desired, before: page.metaDescription, preserved: page.preserved, writeEnabled: false as const } };
        const candidate: SeoJob = { id: randomUUID(), ...identity, fingerprint: seoFingerprint(identity), stage: 'prepared', revision: 0 };
        const job = await journal.reserve(candidate); validate(job);
        if (job.fingerprint !== candidate.fingerprint) throw new SeoError('seo_snapshot_changed');
        return state(job);
      }
      if (!existing) return reply({ status: 'not_started' });
      if (body.action === 'status' || body.action === 'reconcile' && existing.stage === 'prepared') return state(existing);
      if (body.action === 'send' && (body.operationId !== existing.id || body.fingerprint !== existing.fingerprint)) throw new SeoError('seo_snapshot_changed');
      const outcome = await executeSeoOperation(existing, { store: journal,
        lookup: () => transport.lookup(existing.child_code, existing.channel_id), read: () => transport.read(existing.page_id, existing.channel_id),
        write: transport.write, authorize: () => { if (!seoReleaseAllowed(env, existing, url.origin)) throw new SeoError('seo_write_disabled', 403); assertSeoRelease(env, existing); },
        remainingMs: () => 28000 - (Date.now() - started), reconcileOnly: body.action !== 'send', requirePreservation: true });
      return reply({ ...outcome, operationId: existing.id, snapshot: existing.snapshot, fingerprint: existing.fingerprint,
        pageId: existing.page_id, channelId: existing.channel_id, childCode: existing.child_code });
    } catch (error) {
      if (error instanceof SeoError) return reply({ code: error.code }, error.status);
      if (error instanceof AmazonAccessError) return reply({ code: error.status === 401 ? 'unauthenticated' : 'access_denied' }, error.status);
      return reply({ code: 'seo_outcome_uncertain' }, 503);
    }
  };
}
