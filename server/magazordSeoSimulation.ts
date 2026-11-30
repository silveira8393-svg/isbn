/** Offline fixture driver ONLY. Never imported by an API route, client or real transport. */
import { assertSeoJob, type SeoJob, type SeoStore } from './magazordSeoStore.js';
import { type SeoLookup, type SeoPage, type SeoStage } from '../shared/magazordSeo.js';
import { SeoError } from './magazordSeoTransport.js';
import { executeSeoOperation } from './magazordSeoOperation.js';

export function seoPatchPlan(job: SeoJob) {
  assertSeoJob(job);
  return { method: 'PATCH' as const, path: '/api/v2/site/paginas/' + job.page_id, body: { metaDescription: job.snapshot.desired.value } };
}
export async function simulateSeoOperation(job: SeoJob, ports: {
  mode: 'local_fixture'; store: Pick<SeoStore, 'reserve' | 'advance'>;
  lookupFixture: () => Promise<SeoLookup>; readFixture: (id: number) => Promise<SeoPage>;
  patchFixture: (plan: ReturnType<typeof seoPatchPlan>) => Promise<{ status: number }>;
  reconcileOnly?: boolean;
}): Promise<SeoStage> {
  if (ports.mode !== 'local_fixture') throw new SeoError('seo_write_disabled', 403);
  assertSeoJob(job);
  let record = await ports.store.reserve(job); assertSeoJob(record);
  if (record.fingerprint !== job.fingerprint || record.id !== job.id) throw new SeoError('seo_snapshot_changed');
  return (await executeSeoOperation(record, { store: ports.store, lookup: ports.lookupFixture,
    read: () => ports.readFixture(record.page_id), write: candidate => ports.patchFixture(seoPatchPlan(candidate)),
    authorize() {}, remainingMs: () => Infinity, reconcileOnly: ports.reconcileOnly })).status;
}
