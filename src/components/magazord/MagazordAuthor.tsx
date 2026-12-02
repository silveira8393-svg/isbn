import { useRef, useState } from 'react';
import type { User } from '../../types';
import type { AuthorBibliographyInput } from '../../../shared/magazordAuthorBibliography';
import { historicalAuthorTarget } from '../../../shared/magazordAuthorBibliography';
import { requestMagazordAuthor, type AuthorOperation } from '../../services/magazordCharacteristics';

export default function MagazordAuthor({ registrationId, user, parentCode, childCode, initialBibliography }: {
  registrationId: string; user: User; parentCode: string; childCode: string; initialBibliography?: AuthorBibliographyInput;
}) {
  const [bibliography,setBibliography]=useState<AuthorBibliographyInput>(initialBibliography || {title:'',isbn:'',author:''});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AuthorOperation>();
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const sent = useRef(false);
  async function act(action: 'capture' | 'prepare' | 'send' | 'status') {
    if (lock.current || !user.active || (action === 'send' && (sent.current || result?.status !== 'prepared'))) return;
    if (action === 'send' || action === 'capture') {
      const author = action==='capture' ? bibliography.author : result?.status==='prepared' ? result.author : '';
      const approved = window.confirm(
        (action==='capture' ? 'Preservar esta bibliografia revisada, de forma imutável: Autor = ' : 'Confirmar uma única gravação de Autor = ') + author + ' no produto ' + parentCode + ' / ' + childCode + ' da HOMOLOGAÇÃO?'
      );
      if (!approved) return;
      if (action==='send') sent.current = true;
    }
    lock.current = true; setBusy(true); setMessage('');
    try {
      const next = await requestMagazordAuthor(action, registrationId, user, parentCode, childCode, {
        bibliography:action==='capture'?bibliography:undefined,
        fingerprint:result?.status==='prepared'?result.fingerprint:undefined,
        expectedAuthor:action==='send'&&result?.status==='prepared'?result.author:undefined,
      });
      setResult(next);
      if (next.status === 'uncertain') setMessage(
        'Resultado incerto: não clique em gravar novamente. Use Consultar confirmação do Autor.'
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Operação indisponível; consulte a confirmação.');
      if (action === 'send') setResult(undefined);
    } finally { lock.current = false; setBusy(false); }
  }
  if (historicalAuthorTarget(parentCode,childCode)) return <p role="status" className="text-sm">
    Produto histórico: novas tentativas de Autor estão permanentemente bloqueadas.</p>;
  return <section className="space-y-2 rounded border border-sky-300 p-3" aria-label="Característica bibliográfica Autor">
    <h4 className="text-sm font-semibold">Característica bibliográfica — Autor (homologação)</h4>
    <p className="text-xs">Operação limitada ao {parentCode}. Uma única tentativa de PUT, protegida por diário persistente, e confirmação por GET.</p>
    {(result===undefined || result.status==='bibliography_missing') && <div className="space-y-2 rounded border p-2">
      <p className="text-xs">Revise os dados bibliográficos. Ao preservá-los, eles ficam vinculados a este cadastro e não podem ser substituídos pelo navegador. Isso ainda não envia o Autor à Magazord.</p>
      {(['title','isbn','author'] as const).map(field=><label key={field} className="block text-sm">
        {{title:'Título exato do produto',isbn:'ISBN-13 bibliográfico',author:'Autor revisado'}[field]}
        <input value={bibliography[field]} disabled={busy}
          onChange={e=>setBibliography(current=>({...current,[field]:e.target.value}))}
          className="block w-full rounded border p-2" />
      </label>)}
      <button type="button" disabled={busy||!user.active} onClick={()=>void act('capture')} className="rounded border px-3 py-2 text-sm">
        Preservar bibliografia revisada
      </button>
    </div>}
    {result?.status==='captured' && <p role="status" className="text-sm">Bibliografia preservada: {result.title} — {result.isbn} — {result.author}. Valide antes de gravar.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!user.active || busy} onClick={() => void act('prepare')}
        className="rounded border px-3 py-2 text-sm disabled:opacity-50">
        {busy ? 'Verificando...' : 'Validar característica Autor'}
      </button>
      <button type="button" disabled={!user.active || busy || result?.status !== 'prepared' || sent.current}
        onClick={() => void act('send')} className="rounded border border-blue-700 px-3 py-2 text-sm disabled:opacity-50">
        Gravar Autor uma única vez — HOMOLOGAÇÃO
      </button>
      <button type="button" disabled={!user.active || busy} onClick={() => void act('status')}
        className="rounded border px-3 py-2 text-sm disabled:opacity-50">
        Consultar confirmação do Autor
      </button>
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
    {result?.status === 'prepared' && <div className="space-y-1 text-sm" role="status">
      <p>Produto: {result.parentCode} / {result.childCode}</p>
      <p>Característica ID {result.characteristicId}: {result.author}</p>
      <p>Payload pronto; nenhum PUT enviado por esta preparação.</p>
    </div>}
    {(result?.status === 'confirmed' || result?.status === 'uncertain') && <div role="status" className="space-y-2 text-sm">
      <p className="font-semibold">{{
        put_rejected: 'PUT recusado pela Magazord. Não reenvie a tentativa.',
        accepted_pending_get: 'PUT aceito; confirmação por GET ainda pendente.',
        accepted_value_confirmed: 'PUT aceito e Autor observado nos GETs do Pai e do Filho imediatamente após a tentativa.',
        indeterminate: 'Resultado indeterminado. Não reenvie a tentativa.',
        value_found_unproven: 'Autor encontrado posteriormente. Esta leitura não comprova que a tentativa gravou o valor.',
      }[result.outcome]}</p>
      {result.put?.reason==='timeout' && <p>Timeout na comunicação do PUT. O resultado permanece indeterminado; não reenvie.</p>}
      {!result.journalRecorded && <p className="text-amber-800">Diagnóstico não persistido. Preserve a tentativa e não reenvie.</p>}
      <div className="rounded border p-2 text-xs">
        <p>GET Código Filho: HTTP {result.diagnostic.child.http ?? 'sem resposta'} —
          {result.diagnostic.child.dataShape}, {result.diagnostic.child.characteristicCount ?? '?'} características,
          Autor: {result.diagnostic.child.author5ValueMatches ? 'valor e tipo esperados' : result.diagnostic.child.author5Found ? 'valor ou tipo divergente' : 'não confirmado'}.</p>
        <p>GET Código Pai: HTTP {result.diagnostic.parent.http ?? 'sem resposta'} —
          {result.diagnostic.parent.dataShape}, {result.diagnostic.parent.characteristicCount ?? '?'} características,
          Autor: {result.diagnostic.parent.author5ValueMatches ? 'valor e tipo esperados' : result.diagnostic.parent.author5Found ? 'valor ou tipo divergente' : 'não confirmado'}.</p>
        <p>Nenhum reenvio automático. A presença do valor não comprova isoladamente a autoria da gravação.</p>
      </div>
    </div>}
    {result?.status === 'not_started' && <p role="status" className="text-sm">Nenhuma tentativa PUT registrada.</p>}
  </section>;
}
