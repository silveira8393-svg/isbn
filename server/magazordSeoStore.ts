import { createHash } from 'node:crypto';
import { readLimitedJson } from './amazonAuthorization.js';
import { serviceHeaders } from './spapi/supabaseHeaders.js';
import { seoCode, seoId, seoText, seoUuid, type SeoSnapshot, type SeoStage } from '../shared/magazordSeo.js';
import { assertSeoOperational, seoEvidenceMatches, validSeoPolicy, type SeoPolicy, SeoError } from './magazordSeoAuthorization.js';

export interface SeoJob {
  id: string; registration_id: string; store_id: string; actor_id: string; environment: 'homologation';
  parent_code: string; child_code: string; channel_id: number; page_id: number;
  snapshot: SeoSnapshot; fingerprint: string; stage: SeoStage; revision: number;
  write_authorization?: unknown;
}
export interface SeoStore {
  registration(id: string, store: string, actor: string): Promise<{ id: string; parent_code: string; child_code: string } | undefined>;
  find(registration: string, store: string, actor: string): Promise<SeoJob | undefined>;
  reserve(job: SeoJob): Promise<SeoJob>;
  policy(job: Pick<SeoJob, 'store_id'|'channel_id'>): Promise<SeoPolicy | undefined>;
  advance(job: SeoJob, next: SeoStage): Promise<SeoJob | undefined>;
}
export function seoFingerprint(job: Omit<SeoJob, 'id' | 'stage' | 'revision' | 'fingerprint'> | SeoJob): string {
  const canonical = (v: any): any => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, canonical(v[k])])) : v;
  const { registration_id, store_id, actor_id, environment, parent_code, child_code, channel_id, page_id, snapshot } = job;
  return createHash('sha256').update(JSON.stringify(canonical({ registration_id, store_id, actor_id, environment, parent_code, child_code, channel_id, page_id, snapshot }))).digest('hex');
}
export function assertSeoJob(job: SeoJob) {
  const before = job.snapshot?.before;
  const validBefore = before && ['absent', 'null', 'empty', 'text'].includes(before.kind)
    && (before.kind !== 'text' || seoText(before.value).kind === 'text');
  if (![job.id, job.registration_id, job.store_id, job.actor_id].every(seoUuid) || job.environment !== 'homologation'
    || !seoCode(job.parent_code) || !seoCode(job.child_code) || job.parent_code.toLowerCase() === job.child_code.toLowerCase()
    || !seoId(job.channel_id) || !seoId(job.page_id) || job.snapshot?.writeEnabled !== false
    || job.snapshot?.desired?.kind !== 'text' || seoText(job.snapshot.desired.value).kind !== 'text' || !validBefore
    || job.snapshot.preserved !== undefined && (!job.snapshot.preserved || typeof job.snapshot.preserved !== 'object' || Array.isArray(job.snapshot.preserved))
    || !['prepared', 'attempt_started', 'reconciling', 'uncertain', 'confirmed'].includes(job.stage) || !Number.isSafeInteger(job.revision) || job.revision < 0
    || job.fingerprint !== seoFingerprint(job)) throw new SeoError('seo_snapshot_changed');
}
/** Only this independent SEO journal is writable. Commercial records are always GET-only. */
export function createSeoStore(env: NodeJS.ProcessEnv, fetcher: typeof fetch = fetch): SeoStore {
  let base: URL;
  try { base = new URL(env.SUPABASE_URL || env.VITE_SUPABASE_URL || ''); } catch { throw new SeoError('seo_journal_unavailable', 503); }
  if (base.protocol !== 'https:' || base.username || base.password || base.port || base.search || base.hash || base.pathname !== '/' || !env.SUPABASE_SERVICE_ROLE_KEY)
    throw new SeoError('seo_journal_unavailable', 503);
  async function call(table: 'magazord_registration_jobs' | 'magazord_seo_jobs' | 'magazord_seo_operational_policies', method: 'GET' | 'POST' | 'PATCH', query: Record<string, string>, body?: unknown): Promise<any[]> {
    if (table !== 'magazord_seo_jobs' && method !== 'GET') throw new SeoError('commercial_journal_read_only');
    const url = new URL('/rest/v1/' + table, base); url.search = new URLSearchParams(query).toString();
    const signal = AbortSignal.timeout(5000);
    const r = await fetcher(url, { method, signal, redirect: 'error', credentials: 'omit', cache: 'no-store',
      headers: { ...serviceHeaders(env.SUPABASE_SERVICE_ROLE_KEY!), Prefer: 'return=representation' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!r.ok) { void r.body?.cancel(); throw new SeoError(r.status === 409 ? 'seo_reserved' : 'seo_journal_unavailable', r.status === 409 ? 409 : 503); }
    const rows = await readLimitedJson(r.body, 256 * 1024, signal);
    if (!Array.isArray(rows)) throw new SeoError('seo_journal_unavailable', 503);
    return rows;
  }
  const scope = (id: string, store: string, actor: string) => ({ registration_id: `eq.${id}`, store_id: `eq.${store}`, actor_id: `eq.${actor}`, select: '*', limit: '2' });
  const store: SeoStore = {
    async registration(id, store, actor) {
      const rows = await call('magazord_registration_jobs', 'GET', { id: `eq.${id}`, store_id: `eq.${store}`, actor_id: `eq.${actor}`, stage: 'eq.verified', select: 'id,parent_code,child_code', limit: '2' });
      if (rows.length !== 1 || rows[0].id !== id || !seoCode(rows[0].parent_code) || !seoCode(rows[0].child_code)) return;
      return rows[0];
    },
    async find(id, s, a) {
      const rows = await call('magazord_seo_jobs', 'GET', scope(id, s, a));
      if (rows.length > 1) throw new SeoError('seo_journal_unavailable', 503);
      if (rows[0]) { assertSeoJob(rows[0]); if (rows[0].registration_id !== id || rows[0].store_id !== s || rows[0].actor_id !== a) throw new SeoError('seo_snapshot_changed'); }
      return rows[0];
    },
    async reserve(job) {
      assertSeoJob(job);
      if (job.stage !== 'prepared' || job.revision !== 0) throw new SeoError('seo_write_disabled', 403);
      const existing = await store.find(job.registration_id, job.store_id, job.actor_id);
      if (existing) return existing;
      try { const rows = await call('magazord_seo_jobs', 'POST', {}, job); if (rows.length === 1) { assertSeoJob(rows[0]); return rows[0]; } }
      catch (error) { if (error instanceof SeoError && error.code === 'seo_reserved') { const current = await store.find(job.registration_id, job.store_id, job.actor_id); if (current) return current; } throw error; }
      throw new SeoError('seo_journal_unavailable', 503);
    },
    async policy(job) {
      let rows: any[];
      try { rows = await call('magazord_seo_operational_policies', 'GET', {
        environment: 'eq.homologation', store_id: 'eq.' + job.store_id, channel_id: 'eq.' + job.channel_id,
        select: 'environment,store_id,channel_id,enabled,policy_version', limit: '2',
      }); } catch { throw new SeoError('seo_policy_unavailable', 503); }
      if (rows.length > 1 || rows[0] && (!validSeoPolicy(rows[0]) || rows[0].store_id !== job.store_id || rows[0].channel_id !== job.channel_id))
        throw new SeoError('seo_policy_unavailable', 503);
      return rows[0];
    },
    async advance(job, next) {
      assertSeoJob(job);
      if (job.stage === 'prepared' && next === 'attempt_started') assertSeoOperational(env, job, await store.policy(job));
      else if (!['attempt_started', 'reconciling', 'uncertain'].includes(job.stage) || !['reconciling', 'uncertain', 'confirmed'].includes(next)) throw new SeoError('seo_write_disabled', 403);
      const rows = await call('magazord_seo_jobs', 'PATCH', { ...scope(job.registration_id, job.store_id, job.actor_id), id: `eq.${job.id}`,
        fingerprint: `eq.${job.fingerprint}`, stage: `eq.${job.stage}`, revision: `eq.${job.revision}` }, { stage: next, revision: job.revision + 1 });
      if (rows.length === 0) return undefined;
      if (rows.length !== 1) throw new SeoError('seo_journal_unavailable', 503);
      assertSeoJob(rows[0]);
      if (rows[0].id !== job.id || rows[0].fingerprint !== job.fingerprint || rows[0].stage !== next || rows[0].revision !== job.revision + 1) throw new SeoError('seo_journal_unavailable', 503);
      if (next === 'attempt_started' && !seoEvidenceMatches(rows[0])) throw new SeoError('seo_journal_unavailable', 503);
      return rows[0];
    },
  };
  return store;
}
