import type { User } from '../types';
import type { RegistrationInput } from '../../shared/magazordRegistration';
import { registrationValidationMessage } from '../../shared/magazordRegistration.js';
import { commercialEanMessage } from '../../shared/magazordProducts.js';
import type { CommercialReview } from '../../shared/magazordCommercialFlow.js';

export async function submitMagazordRegistration(action: 'preview' | 'create' | 'status', operationId: string, input: RegistrationInput, user: User, commercial?: CommercialReview) {
  const { supabase } = await import('../lib/supabase');
  const { data, error } = await supabase.auth.getSession();
  if (!user.active || !user.storeId || error || data.session?.user.id !== user.id) throw new Error('Entre novamente na loja para continuar.');
  const response = await fetch('/api/magazord/registration', { method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.timeout(55000), headers: { 'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`, 'x-isbn-store-id': user.storeId }, body: JSON.stringify({ action, operationId, input, ...(commercial ? {commercial:{...commercial,input:undefined}} : {}) }) });
  const result = await response.json();
  if (!response.ok) {
    const eanMessage = commercialEanMessage(result);
    if (eanMessage) throw new Error(eanMessage);
    const validationMessage = result.code === 'invalid_registration' ? registrationValidationMessage(result.fields) : undefined;
    if (validationMessage) throw new Error(validationMessage);
    const messages: Record<string, string> = {
      commercial_review_invalid: 'A revisão comercial não é válida. Confira os dados antes de iniciar.',
      commercial_environment_disabled: 'Fluxo comercial não habilitado neste ambiente ou loja.',
      commercial_price_disabled: 'Preço não habilitado para o canal e tabela desta loja.',
      commercial_category_inconclusive: 'Não foi possível comprovar o vínculo das características com a categoria. Cadastro não iniciado.',
      commercial_category_incompatible: 'Características incompatíveis com a categoria selecionada. Cadastro não iniciado.',
      commercial_journal_unavailable: 'Uma etapa do cadastro está indisponível. Cadastro não iniciado; consulte o responsável.',
      seo_write_disabled: 'Meta Description não habilitada para esta loja e canal.',
      homologation_only: 'Cadastro real permitido somente na homologação. Produção bloqueada.',
      commercial_code_conflict: 'Código Pai ou Filho já utilizado. Confira os códigos comerciais; o ISBN pode se repetir.',
      code_reserved: 'Código comercial reservado por outra operação. Reconcilie a operação anterior antes de continuar.',
      operation_payload_changed: 'Os dados desta operação mudaram. Preserve os dados e reconcilie os códigos antes de iniciar outra operação.',
      invalid_registration: 'Confira os códigos (até 25 caracteres), título (até 100), origem fiscal e IDs obrigatórios.',
      invalid_catalog_reference: 'Marca, categoria ou loja/canal não confirmados na homologação.',
      channel_not_configured: 'Vínculo da loja ISBN com o canal de homologação não configurado no backend.',
      channel_access_denied: 'O canal informado não corresponde ao vínculo de homologação autorizado para esta loja ISBN.',
      journal_not_configured: 'Diário persistente não configurado no backend. Nenhuma nova criação foi iniciada.',
      journal_unavailable: 'Diário persistente indisponível. O resultado anterior deve ser reconciliado antes de continuar.',
    };
    throw new Error(messages[result.code] || 'Cadastro não confirmado. Mantenha os dados e use “Consultar estado / continuar”; não troque os códigos de uma operação parcial.');
  }
  if (action === 'status' && result.environment === 'homologation' && result.status === 'state'
    && ['not_started','prepared','parent_started','parent_confirmed','child_started'].includes(result.stage)) return result;
  if (result.environment !== 'homologation' || result.status !== (action === 'preview' ? 'preview' : 'verified')
    || (action !== 'preview' && (result.parentCode !== input.parentCode || result.childCode !== input.childCode)))
    throw new Error('Resposta sem confirmação válida. Preserve os dados e consulte o estado da operação.');
  return result;
}
