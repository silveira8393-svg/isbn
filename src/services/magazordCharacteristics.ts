import type { User } from '../types';
import { seoUuid } from '../../shared/magazordSeo';
import { AUTHOR_TIMEOUTS, validAuthorPutObservation, type AuthorDiagnostic, type AuthorOutcome, type PutObservation } from '../../shared/magazordBibliographicCharacteristics';

export interface AuthorPreflight {
  status: 'prepared';
  parentCode: 'LVP021' | 'LVP022';
  childCode: '9786583856166' | '9788551006757';
  characteristicId: 5;
  author: string;
  putPayload: { caracteristicas: [{ caracteristica: 5; valor: string }] };
  contractVerified: true;
  writeEnabled: false;
}

/** Single attempt and subsequent evidence, always scoped to the verified pilot. */
export type AuthorOperation = AuthorPreflight | {
  status: 'not_started'; writeEnabled: false;
} | {
  status: 'confirmed' | 'uncertain';
  parentCode: string; childCode: string; author: string; attemptId: string | null;
  outcome: AuthorOutcome; reason: string; journalRecorded: boolean;
  diagnostic: AuthorDiagnostic; put: PutObservation | null; writeEnabled: false;
};

export async function requestMagazordAuthor(action: 'prepare' | 'send' | 'status',
  registrationId: string, user: User, parentCode: string, childCode: string): Promise<AuthorOperation> {
  if (!seoUuid(registrationId) || !user.active || !seoUuid(user.storeId))
    throw new Error('Cadastro de homologação inválido.');
  const { supabase } = await import('../lib/supabase');
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== user.id || !data.session.access_token)
    throw new Error('Entre novamente para revisar as características.');
  let response: Response;
  try { response = await fetch('/api/magazord/price?characteristic=1', {
    method: 'POST', redirect: 'error', credentials: 'same-origin', cache: 'no-store',
    signal: AbortSignal.timeout(AUTHOR_TIMEOUTS.client),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token,
      'x-isbn-store-id': user.storeId },
    body: JSON.stringify({ action, registrationId, ...(action === 'send' ? { confirm: true } : {}) }),
  }); } catch { throw new Error('Comunicação interrompida. Não reenvie a gravação; consulte a confirmação do Autor.'); }
  let result: any;
  try { result = await response.json(); } catch { throw new Error('Resposta da revisão bibliográfica inválida.'); }
  if (!response.ok) {
    const messages: Record<string, string> = {
      registration_not_verified: 'Cadastro não confirmado nesta loja ou sessão.',
      author_characteristic_unverified: 'Característica Autor mudou ou deixou de estar disponível.',
      inconclusive_characteristic_read: 'A resposta da Magazord não permite confirmar as características.',
      existing_characteristics_require_preservation_review: 'O produto já possui características. Revisão necessária antes de atualizar.',
      characteristic_read_inconclusive: 'A leitura das características não foi conclusiva.',
      author_already_attempted: 'Já existe uma tentativa registrada. Consulte o estado; não envie novamente.',
      author_diagnostics_unavailable: 'Diagnóstico persistente indisponível. Não repita a operação.',
      author_insufficient_time: 'Prazo insuficiente para iniciar com segurança. Nenhum PUT foi iniciado nesta solicitação.',
      author_request_cancelled: 'Solicitação cancelada antes da reserva. Nenhum PUT foi iniciado.',
      author_journal_unavailable: 'Diário de envio indisponível. Não repita a operação.',
    };
    throw new Error(messages[result?.code] || 'Não foi possível preparar a característica Autor.');
  }
  if (result?.writeEnabled !== false) throw new Error('Resposta de homologação inválida.');
  const author = parentCode === 'LVP022' && childCode === '9788551006757' ? 'NEIL GAIMAN' :
    parentCode === 'LVP021' && childCode === '9786583856166' ? 'LUIS EDUARDO DE SOUZA' : null;
  if (!author) throw new Error('Produto fora do piloto de homologação.');
  if (result?.status === 'not_started') return result as AuthorOperation;
  if (['confirmed', 'uncertain'].includes(result?.status)) {
    const reads = [result?.diagnostic?.parent, result?.diagnostic?.child];
    if (result.parentCode !== parentCode || result.childCode !== childCode || result.author !== author
      || !(result.attemptId === null || seoUuid(result.attemptId)) || typeof result.journalRecorded !== 'boolean'
      || !['put_rejected', 'accepted_pending_get', 'accepted_value_confirmed', 'indeterminate',
        'value_found_unproven'].includes(result.outcome)
      || typeof result.reason !== 'string' || result.reason.length > 80
      || result.put !== null && !validAuthorPutObservation(result.put)
      || reads.some(read => !read || typeof read.author5Found !== 'boolean' || typeof read.author5ValueMatches !== 'boolean'
        || !['array', 'object', 'other', 'unavailable'].includes(read.dataShape)
        || !(read.http === null || Number.isInteger(read.http) && read.http >= 100 && read.http <= 599)
        || !(read.characteristicCount === null || Number.isSafeInteger(read.characteristicCount) && read.characteristicCount >= 0))
      || (result.status === 'confirmed') !== (result.outcome === 'accepted_value_confirmed')
      || result.status === 'confirmed' && (result.put?.kind !== 'accepted'
        || !reads.every(read => read.author5ValueMatches)))
      throw new Error('Diagnóstico bibliográfico inesperado. Não reenvie a gravação.');
    return result as AuthorOperation;
  }
  if (result?.status !== 'prepared' ||
    !author || result?.parentCode !== parentCode || result?.childCode !== childCode ||
    result?.characteristicId !== 5 || result?.contractVerified !== true ||
    result?.author !== author ||
    result?.putPayload?.caracteristicas?.length !== 1 ||
    result.putPayload.caracteristicas[0]?.caracteristica !== 5 ||
    result.putPayload.caracteristicas[0]?.valor !== result.author)
    throw new Error('Preparação bibliográfica inesperada. Nenhuma alteração foi enviada.');
  return result as AuthorPreflight;
}
