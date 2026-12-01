import type { User } from '../types';
import { seoUuid } from '../../shared/magazordSeo';

export interface AuthorPreflight {
  status: 'prepared';
  parentCode: 'LVP021';
  childCode: '9786583856166';
  characteristicId: 5;
  author: string;
  putPayload: { caracteristicas: [{ caracteristica: 5; valor: string }] };
  contractVerified: true;
  writeEnabled: false;
}

/** Only the read-only Magazord characteristic preflight is exposed to the app. */
export type AuthorOperation = AuthorPreflight | {
  status: 'confirmed' | 'uncertain' | 'not_started';
  author?: string;
  diagnostic?: {
    child: { http: number | null; dataShape: string; characteristicCount: number | null;
      author5Found: boolean; author5ValueMatches: boolean };
    parent: { http: number | null; dataShape: string; characteristicCount: number | null;
      author5Found: boolean; author5ValueMatches: boolean };
  };
  writeEnabled: false;
};

export async function requestMagazordAuthor(action: 'prepare' | 'send' | 'status',
  registrationId: string, user: User): Promise<AuthorOperation> {
  if (!seoUuid(registrationId) || !user.active || !seoUuid(user.storeId))
    throw new Error('Cadastro de homologação inválido.');
  const { supabase } = await import('../lib/supabase');
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== user.id || !data.session.access_token)
    throw new Error('Entre novamente para revisar as características.');
  const response = await fetch('/api/magazord/price?characteristic=1', {
    method: 'POST', redirect: 'error', credentials: 'same-origin', cache: 'no-store',
    signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token,
      'x-isbn-store-id': user.storeId },
    body: JSON.stringify({ action, registrationId, ...(action === 'send' ? { confirm: true } : {}) }),
  });
  let result: any;
  try { result = await response.json(); } catch { throw new Error('Resposta da revisão bibliográfica inválida.'); }
  if (!response.ok) {
    const messages: Record<string, string> = {
      registration_not_verified: 'Cadastro LVP021 não confirmado nesta loja ou sessão.',
      author_characteristic_unverified: 'Característica Autor mudou ou deixou de estar disponível.',
      inconclusive_characteristic_read: 'A resposta da Magazord não permite confirmar as características.',
      existing_characteristics_require_preservation_review: 'O produto já possui características. Revisão necessária antes de atualizar.',
      characteristic_read_inconclusive: 'A leitura das características não foi conclusiva.',
      author_already_attempted: 'Já existe uma tentativa registrada. Consulte o estado; não envie novamente.',
      author_journal_unavailable: 'Diário de envio indisponível. Não repita a operação.',
    };
    throw new Error(messages[result?.code] || 'Não foi possível preparar a característica Autor.');
  }
  if (result?.writeEnabled !== false) throw new Error('Resposta de homologação inválida.');
  if (['confirmed', 'uncertain', 'not_started'].includes(result?.status)) return result as AuthorOperation;
  if (result?.status !== 'prepared' ||
    result?.parentCode !== 'LVP021' || result?.childCode !== '9786583856166' ||
    result?.characteristicId !== 5 || result?.contractVerified !== true ||
    result?.author !== 'LUIS EDUARDO DE SOUZA' ||
    result?.putPayload?.caracteristicas?.length !== 1 ||
    result.putPayload.caracteristicas[0]?.caracteristica !== 5 ||
    result.putPayload.caracteristicas[0]?.valor !== result.author)
    throw new Error('Preparação bibliográfica inesperada. Nenhuma alteração foi enviada.');
  return result as AuthorPreflight;
}
