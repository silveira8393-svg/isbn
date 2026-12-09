import { assertSeoJob, type SeoJob, type SeoStore } from './magazordSeoStore.js';
import { sameSeo, sameSeoBefore, sameSeoFields, type SeoPage, type SeoLookup, type SeoStage } from '../shared/magazordSeo.js';
import { SeoError } from './magazordSeoAuthorization.js';

/** Shared lifecycle. Mutation ports enforce the scoped operational policy and persisted CAS evidence. */
export async function executeSeoOperation(job: SeoJob, ports: {
  store: Pick<SeoStore, 'advance'>; lookup: () => Promise<SeoLookup>; read: () => Promise<SeoPage>;
  write: (record: SeoJob) => Promise<{ status: number }>; authorize: () => void | Promise<void>; remainingMs: () => number;
  reconcileOnly?: boolean; requirePreservation?: boolean;
}): Promise<{ status: SeoStage; observed?: 'matches' | 'divergent' | 'inconclusive' }> {
  assertSeoJob(job); let record = job;
  const advance = async (next: SeoStage) => {
    const updated = await ports.store.advance(record, next);
    if (!updated) throw new SeoError('seo_operation_in_progress');
    assertSeoJob(updated);
    if (updated.id !== record.id || updated.fingerprint !== record.fingerprint || updated.stage !== next || updated.revision !== record.revision + 1)
      throw new SeoError('seo_journal_unavailable', 503);
    record = updated;
  };
  const target = async () => {
    const found = await ports.lookup();
    if (found.status !== 'single_candidate' || found.pages[0]?.id !== record.page_id || found.pages[0]?.storeId !== record.channel_id) throw new SeoError('seo_target_changed');
  };
  const read = async () => {
    const page = await ports.read();
    if (page.id !== record.page_id || page.storeId !== record.channel_id) throw new SeoError('seo_target_changed');
    return page;
  };
  const uncertain = async () => { await advance('uncertain'); return { status: 'uncertain' as const, observed: 'inconclusive' as const }; };
  let attemptedHere = false;
  if (record.stage === 'prepared') {
    if (ports.reconcileOnly) return { status: 'prepared' };
    await ports.authorize();
    if (ports.requirePreservation && !record.snapshot.preserved) throw new SeoError('seo_preservation_review_required');
    await target(); const before = await read();
    if (!sameSeoBefore(before.metaDescription, record.snapshot.before)
      || record.snapshot.preserved && !sameSeoFields(before.preserved, record.snapshot.preserved)) throw new SeoError('seo_before_changed');
    // Handler caps: 3 policy GETs + CAS + final persistence (5 x 2s), PATCH (4s), GET (3s), plus 1s margin.
    if (ports.remainingMs() < 18000) throw new SeoError('seo_budget_insufficient', 503);
    await ports.authorize();
    await advance('attempt_started'); // A lost CAS response must STOP before the PATCH.
    attemptedHere = true;
    let accepted = false;
    try { accepted = (await ports.write(record)).status === 200; }
    catch { /* Includes lost response, timeout, HTTP rejection and policy revocation. */ }
    if (!accepted) return await uncertain();
  }
  // Persisted attempts are read-only forever, even when the previous PATCH might not have run.
  if (!attemptedHere && record.stage !== 'confirmed') await advance('reconciling');
  let observed: 'matches' | 'divergent' | 'inconclusive' = 'inconclusive';
  try {
    if (!attemptedHere) await target();
    const after = await read();
    observed = sameSeo(after.metaDescription, record.snapshot.desired)
      && (!record.snapshot.preserved || sameSeoFields(after.preserved, record.snapshot.preserved)) ? 'matches' : 'divergent';
  } catch { /* Never infer absence, reset intent or resend a mutation after a lost GET. */ }
  const next = observed === 'matches' ? 'confirmed' : 'uncertain';
  if (record.stage !== 'confirmed') await advance(next);
  return { status: next, observed };
}
