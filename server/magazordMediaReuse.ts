import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { isDeepStrictEqual } from 'node:util';
import { duplicateTemplate, type ConflictDiagnostic } from './magazordMediaConflict.js';
import { parseLocalPhotoReference } from '../shared/localPhotoTransport.js';
import { PRICE_HOMOLOGATION } from '../shared/magazordPrice.js';

// Server-only release scope; production, other branches/tenants/stores fail closed.
export const mediaReuseEnabled = (env: NodeJS.ProcessEnv = process.env, store = env.MAGAZORD_STORE_ID): boolean =>
  env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'feature/magazord-homologacao-etapa3' &&
  store === '6058abd1-96e5-465b-a1df-292e5cf76de3' && env.MAGAZORD_STORE_ID === store &&
  resolveMagazordBaseUrl(env.MAGAZORD_BASE_URL) === PRICE_HOMOLOGATION;
export type DuplicateEvidence = { version: 1; httpStatus: 409; candidateId: number; sha256: string;
  fingerprint: string; field: string; observedAt: string };
type Relation = { id: number; order: number; main: boolean; child: string; store: number | null };
export type ReuseJob = { id: string; registration_id: string; store_id: string; actor_id: string;
  environment: string; parent_code: string; child_code: string; image_position: number;
  image_reference: string; fingerprint: string; stage: string; media_id: number | null;
  duplicate_evidence?: DuplicateEvidence | null; reuse_evidence?: any };
export type ReuseContext = { job: ReuseJob; base: string; store: string; actor: string; now: () => number;
  remaining: () => number; authorized: boolean;
  remote: (method: 'GET'|'POST', path: string, body?: unknown) => Promise<any>;
  cas: (stage: string, patch: Record<string, unknown>) => Promise<ReuseJob | undefined> };
const deny = (): never => { throw new Error('media_reuse_blocked'); };
const id = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const hash = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const same = isDeepStrictEqual;

/** Only the bounded parser's exact duplicate template and conflict-free candidate are eligible. */
export function duplicateEvidence(status: number, diagnostic: ConflictDiagnostic | undefined,
  fingerprint: string, now: number): DuplicateEvidence | undefined {
  if (status !== 409 || diagnostic?.bodyRead !== 'json_ok' || diagnostic.remoteMessage !== duplicateTemplate ||
      !id(diagnostic.returnedMediaId) || !diagnostic.returnedMediaIdField || !hash(diagnostic.transmittedSha256) || !hash(fingerprint)) return;
  return { version: 1, httpStatus: 409, candidateId: diagnostic.returnedMediaId,
    sha256: diagnostic.transmittedSha256, fingerprint, field: diagnostic.returnedMediaIdField,
    observedAt: new Date(now).toISOString() };
}
function authorization(c: ReuseContext) {
  const j = c.job, d = j.duplicate_evidence;
  // Existing authenticated registration permissions plus the server-only operational gate.
  if (c.authorized !== true || c.base !== PRICE_HOMOLOGATION || j.environment !== 'homologation' ||
      j.store_id !== c.store || j.actor_id !== c.actor || !d || d.version !== 1 || d.httpStatus !== 409 ||
      !id(d.candidateId) || !hash(d.sha256) || d.fingerprint !== j.fingerprint) deny();
  const reference = parseLocalPhotoReference(j.image_reference);
  if (reference && reference.transmittedHash !== d.sha256) deny();
  return d;
}
function items(body: any): any[] {
  if (body?.status !== 'success') return deny();
  const rows = Array.isArray(body.data) ? body.data : body.data?.items;
  if (!Array.isArray(rows) || rows.length >= 100 || body.data?.hasMore === true || body.data?.has_more === true ||
      (body.data?.total !== undefined && body.data.total !== rows.length)) return deny();
  return rows;
}
const relationPath = (j: ReuseJob) => '/v2/site/produto/' + encodeURIComponent(j.parent_code) + '/derivacao/' + encodeURIComponent(j.child_code) + '/midia';
async function relations(c: ReuseContext, j: ReuseJob, parent = false): Promise<Relation[]> {
  const rows = items(await c.remote('GET', (parent ? '/v2/site/produto/' + encodeURIComponent(j.parent_code) + '/midias' : relationPath(j)) + '?limit=100&page=1'));
  const result = rows.map(r => {
    if (!id(r.midia) || (!parent && r.produtoDerivacaoCodigo !== j.child_code) || typeof r.produtoDerivacaoCodigo !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N}._ -]{0,24}$/u.test(r.produtoDerivacaoCodigo) || !Number.isSafeInteger(r.ordem) || r.ordem < 0 ||
        typeof r.principal !== 'boolean' || !(r.loja === null || id(r.loja))) return deny();
    return { id: r.midia, order: r.ordem, main: r.principal, child: r.produtoDerivacaoCodigo, store: r.loja };
  }).sort((a,b) => a.child.localeCompare(b.child) || a.order - b.order || a.id - b.id);
  for(const child of new Set(result.map(r=>r.child))){
    const group=result.filter(r=>r.child===child);
    if(new Set(group.map(r=>r.id)).size!==group.length || new Set(group.map(r=>r.order)).size!==group.length || group.filter(r=>r.main).length!==1) deny();
  }
  return result;
}
async function candidate(c: ReuseContext, candidateId: number) {
  const rows = items(await c.remote('GET', '/v2/site/midia?id_midia=' + candidateId + '&limit=2&page=1'));
  if (rows.length !== 1 || rows[0].id !== candidateId || rows[0].tipo !== 6 || rows[0].tipoMidia !== 1 ||
      !['image/jpeg','image/png','image/webp'].includes(rows[0].mimeType)) deny();
  // Do not fetch CDN bytes, trust filenames or persist arbitrary metadata/URLs.
  return { id: candidateId, tipo: 6, tipoMidia: 1, mimeType: rows[0].mimeType };
}
/** Resolve this exact duplicate observation without any new upload. */
export async function resolveMediaReuse(c: ReuseContext) {
  const d = authorization(c);
  if (c.job.stage !== 'upload_started' || c.job.media_id !== null || c.job.reuse_evidence || c.remaining() < 16000) deny();
  const metadata = await candidate(c,d.candidateId);
  const beforeTarget = await relations(c,c.job);
  const beforeTargetParent = await relations(c,c.job,true);
  if(!same(beforeTargetParent.filter(r=>r.child===c.job.child_code),beforeTarget)) deny();
  if (beforeTarget.some(r=>r.id === d.candidateId) ||
      beforeTarget.length !== c.job.image_position || beforeTarget.length >= 20) deny();
  const evidence = { version: 1, origin: 'reused', fingerprint: c.job.fingerprint, candidateId: d.candidateId,
    sha256: d.sha256, verifiedAt: new Date(c.now()).toISOString(),
    metadata, beforeTarget, beforeTargetParent };
  const updated = await c.cas('upload_started',{stage:'uploaded',media_id:d.candidateId,reuse_evidence:evidence});
  if (!updated || updated.stage !== 'uploaded' || updated.media_id !== d.candidateId || !same(updated.reuse_evidence,evidence)) deny();
  return updated!;
}
function validAfter(before: Relation[], after: Relation[], candidateId: number, position: number) {
  const addition = after.find(r=>r.id === candidateId);
  return after.length === before.length + 1 && same(after.filter(r=>r.id !== candidateId),before) && !!addition &&
    addition.main === (position === 0) && (!before.length || addition.order > Math.max(...before.map(r=>r.order))) &&
    (!before.length || addition.store === before[0].store);
}
/** For reused jobs only. A lost response keeps link_started; reconciliation is GET-only. */
export async function linkReusedMedia(c: ReuseContext, reconcile = false) {
  const d = authorization(c), p = c.job.reuse_evidence;
  if (!p || p.version !== 1 || p.origin !== 'reused' || p.fingerprint !== c.job.fingerprint || p.candidateId !== d.candidateId ||
      p.sha256 !== d.sha256 || c.job.media_id !== d.candidateId ||
      c.job.stage !== (reconcile ? 'link_started' : 'uploaded') || c.remaining() < 21000) deny();
  await candidate(c,d.candidateId);
  const beforeTarget = await relations(c,c.job);
  const beforeTargetParent = await relations(c,c.job,true);
  if(!same(beforeTargetParent.filter(r=>r.child===c.job.child_code),beforeTarget)) deny();
  if (!reconcile) {
    if (!same(beforeTarget,p.beforeTarget) || !same(beforeTargetParent,p.beforeTargetParent)) deny();
    if(c.remaining() < 21000) deny();
    const started = await c.cas('uploaded',{stage:'link_started'});
    if (!started || started.stage !== 'link_started') deny();
    // Exactly one POST, no retry even if its response is lost.
    const result = await c.remote('POST',relationPath(c.job),{midiaId:[d.candidateId]});
    if (result?.status !== 'success') deny();
  }
  const afterTarget = reconcile ? beforeTarget : await relations(c,c.job);
  const afterTargetParent = reconcile ? beforeTargetParent : await relations(c,c.job,true);
  const addition=afterTarget.find(r=>r.id===d.candidateId);
  if(afterTargetParent.length!==p.beforeTargetParent.length+1 ||
     !same(afterTargetParent.filter(r=>!(r.id===d.candidateId&&r.child===c.job.child_code)),p.beforeTargetParent) ||
     !same(afterTargetParent.find(r=>r.id===d.candidateId&&r.child===c.job.child_code),addition)) deny();
  if (!validAfter(p.beforeTarget,afterTarget,d.candidateId,c.job.image_position)) deny();
  const evidence = {...p,confirmedAt:new Date(c.now()).toISOString()};
  const updated = await c.cas('link_started',{stage:'linked',reuse_evidence:evidence});
  if (!updated || updated.stage !== 'linked' || !same(updated.reuse_evidence,evidence)) deny();
  return updated!;
}
