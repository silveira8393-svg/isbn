import type { User } from '../types';
import { seoUuid, type SeoResponse, type SeoText } from '../../shared/magazordSeo';

export async function requestMagazordSeo(action: 'lookup' | 'prepare' | 'status' | 'reconcile' | 'send', registrationId: string, user: User, text?: SeoText,
  proof?: { operationId: string; fingerprint: string }): Promise<SeoResponse> {
  const { supabase } = await import('../lib/supabase');
  const { data, error } = await supabase.auth.getSession();
  if (!user.active || !user.storeId || error || data.session?.user.id !== user.id) throw new Error('Entre novamente na loja para revisar o SEO.');
  if (action === 'prepare' && text?.kind !== 'text') throw new Error('Informe uma Meta Description revisada. Limpeza e valores ausentes permanecem bloqueados.');
  if (action === 'send' && (!proof || !seoUuid(proof.operationId) || !/^[a-f0-9]{64}$/.test(proof.fingerprint))) throw new Error('Atualização SEO sem operação revisada. Consulte o estado.');
  const response = await fetch('/api/magazord/price?seo=1', { method: 'POST', redirect: 'error', credentials: 'same-origin', cache: 'no-store',
    signal: AbortSignal.timeout(30000), headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}`, 'x-isbn-store-id': user.storeId },
    body: JSON.stringify({ action, registrationId, ...(action === 'prepare' && text?.kind === 'text' ? { metaDescription: text.value } : {}), ...(action === 'send' ? proof : {}) }) });
  const result = await response.json();
  if (!response.ok) {
    const messages: Record<string, string> = {
      seo_write_disabled: 'A gravação de SEO permanece bloqueada nesta etapa.',
      seo_snapshot_changed: 'A revisão preservada ou seu vínculo mudou. Consulte o estado antes de continuar.',
      seo_journal_unavailable: 'Diário SEO indisponível. Preserve a revisão e consulte o estado.',
      registration_not_verified: 'O cadastro precisa estar confirmado para esta loja e operador.',
      seo_operation_in_progress: 'Outra consulta avançou a operação. Preserve os dados e consulte o estado.',
      seo_before_changed: 'A página mudou desde a revisão. Nenhuma atualização foi enviada por esta tentativa.',
      seo_preservation_review_required: 'Esta revisão antiga não contém a comparação dos demais campos SEO. Atualização bloqueada.',
    };
    throw new Error(messages[result?.code] || 'SEO não confirmado. Preserve a revisão; não repita a gravação.');
  }
  if (typeof result?.writeEnabled !== 'boolean' || !['not_found', 'single_candidate', 'multiple_candidates', 'inconclusive', 'not_started', 'prepared', 'attempt_started', 'reconciling', 'uncertain', 'confirmed'].includes(result.status)
    || result.writeEnabled === true && (result.status !== 'prepared' || !seoUuid(result.operationId) || !/^[a-f0-9]{64}$/.test(result.fingerprint || '')
      || !Number.isSafeInteger(result.pageId) || result.pageId <= 0 || !Number.isSafeInteger(result.channelId) || result.channelId <= 0 || !result.childCode || !result.snapshot?.preserved)
    || (result.pages !== undefined && !Array.isArray(result.pages))
    || (result.snapshot && (result.snapshot.writeEnabled !== false || result.snapshot.desired?.kind !== 'text' || typeof result.snapshot.desired.value !== 'string')))
    throw new Error('Resposta SEO inválida. Preserve a revisão.');
  return result;
}
