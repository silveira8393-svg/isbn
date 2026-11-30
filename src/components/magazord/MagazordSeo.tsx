import { useRef, useState } from 'react';
import type { User } from '../../types';
import type { SeoResponse, SeoText } from '../../../shared/magazordSeo';
import { requestMagazordSeo } from '../../services/magazordSeo';

const statuses: Record<SeoResponse['status'], string> = {
  not_found: 'Página ainda não encontrada. Nenhuma página será criada automaticamente.',
  single_candidate: 'Uma página candidata encontrada. A gravação continua bloqueada.',
  multiple_candidates: 'Mais de uma página encontrada. Atualização bloqueada.',
  inconclusive: 'Consulta inconclusiva. Isso não comprova ausência de página.',
  not_started: 'Nenhuma revisão SEO preservada.', prepared: 'Revisão SEO preservada; nenhuma gravação enviada.',
  attempt_started: 'Tentativa histórica sem confirmação. Somente reconciliação por leitura.',
  reconciling: 'Reconciliação histórica pendente. Consulte novamente com a mesma operação.',
  uncertain: 'Resultado incerto. Preserve a operação e consulte a confirmação.', confirmed: 'Texto confirmado por leitura da página preservada.',
};
const textStates = { absent: 'Não informado', null: 'Valor nulo', empty: 'Texto apagado: limpeza remota bloqueada', invalid: 'Texto inválido para preparação', text: 'Texto revisado' };
export default function MagazordSeo({ registrationId, user, snapshot }: { registrationId: string; user: User; snapshot?: SeoText }) {
  const identity = `${user.id}:${user.storeId}:${user.active}:${registrationId}`;
  const current = useRef(identity); current.current = identity;
  const lock = useRef(false);
  const attempted = useRef(new Set<string>());
  const [state, setState] = useState<{ identity: string; result?: SeoResponse; message?: string }>({ identity });
  const [busy, setBusy] = useState(false);
  const visible = state.identity === identity ? state : undefined;
  async function act(action: 'lookup' | 'prepare' | 'status' | 'reconcile' | 'send') {
    if (lock.current || !user.active) return;
    const result = visible?.result;
    if (action === 'send' && (!result?.writeEnabled || result.status !== 'prepared' || !result.operationId || !result.fingerprint || attempted.current.has(result.operationId))) return;
    lock.current = true; setBusy(true);
    try {
      const proof = action === 'send' ? { operationId: result!.operationId!, fingerprint: result!.fingerprint! } : undefined;
      if (proof) attempted.current.add(proof.operationId);
      const response = await requestMagazordSeo(action, registrationId, user, action === 'prepare' ? snapshot : undefined, proof);
      if (current.current === identity) setState({ identity, result: response });
    } catch (error) {
      if (current.current === identity) setState(previous => ({ ...(previous.identity === identity ? previous : { identity }), message: error instanceof Error ? error.message : 'Revisão SEO indisponível.' }));
    } finally { lock.current = false; setBusy(false); }
  }
  const desired = visible?.result?.snapshot?.desired || snapshot;
  const canSend = visible?.result?.status === 'prepared' && visible.result.writeEnabled === true && !!visible.result.operationId
    && !!visible.result.fingerprint && !attempted.current.has(visible.result.operationId);
  return <section aria-label="Meta Description Magazord" className="space-y-3 rounded-lg border border-amber-300 p-4">
    <h3 className="font-bold">Meta Description — preparação</h3>
    <p>A gravação fica bloqueada por padrão. Uma liberação específica de homologação permite uma única tentativa do texto e da página revisados.</p>
    {!snapshot && <p>Cadastro anterior sem snapshot SEO. Consulte a revisão preservada; o formulário atual não será usado como substituto.</p>}
    {desired && <p className="whitespace-pre-wrap break-words">{desired.kind === 'text' ? desired.value : textStates[desired.kind]}</p>}
    {visible?.result?.pageId && <p>SKU: {visible.result.childCode}. Canal: {visible.result.channelId}. Página: {visible.result.pageId}.</p>}
    {visible?.result?.snapshot && <p className="whitespace-pre-wrap break-words">Valor anterior: {visible.result.snapshot.before.kind === 'text' ? visible.result.snapshot.before.value : textStates[visible.result.snapshot.before.kind]}.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy || !user.active} onClick={() => void act('lookup')} className="rounded border px-3 py-2">Consultar página SEO</button>
      <button type="button" disabled={busy || !user.active || snapshot?.kind !== 'text' || !!visible?.result?.snapshot} onClick={() => void act('prepare')} className="rounded border px-3 py-2">Preservar revisão SEO</button>
      <button type="button" disabled={busy || !user.active} onClick={() => void act('status')} className="rounded border px-3 py-2">Consultar revisão SEO</button>
      <button type="button" disabled={busy || !user.active || !canSend} onClick={canSend ? () => void act('send') : undefined} className="rounded border px-3 py-2 disabled:opacity-50">
        {canSend ? 'Confirmar atualização única da Meta Description' : 'Gravar Meta Description — bloqueado'}</button>
      {['attempt_started', 'reconciling', 'uncertain', 'confirmed'].includes(visible?.result?.status || '') &&
        <button type="button" disabled={busy || !user.active} onClick={() => void act('reconcile')} className="rounded border px-3 py-2">Consultar confirmação SEO</button>}
    </div>
    {busy && <p role="status">Consultando SEO...</p>}
    {visible?.message && <p role="status">{visible.message}</p>}
    {visible?.result && <p role="status">{statuses[visible.result.status]}</p>}
  </section>;
}
