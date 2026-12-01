import { useRef, useState } from 'react';
import type { User } from '../../types';
import { requestMagazordAuthor, type AuthorOperation } from '../../services/magazordCharacteristics';

export default function MagazordAuthor({ registrationId, user, parentCode, childCode }: {
  registrationId: string; user: User; parentCode: string; childCode: string;
}) {
  const author = parentCode === 'LVP022' && childCode === '9788551006757' ? 'NEIL GAIMAN' : 'LUIS EDUARDO DE SOUZA';
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AuthorOperation>();
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const sent = useRef(false);
  async function act(action: 'prepare' | 'send' | 'status') {
    if (lock.current || !user.active || (action === 'send' && (sent.current || result?.status !== 'prepared'))) return;
    if (action === 'send') {
      const approved = window.confirm(
        'Confirmar uma única gravação de Autor = ' + author + ' no produto ' + parentCode + ' / ' + childCode + ' da HOMOLOGAÇÃO?'
      );
      if (!approved) return;
      sent.current = true;
    }
    lock.current = true; setBusy(true); setMessage('');
    try {
      const next = await requestMagazordAuthor(action, registrationId, user, parentCode, childCode);
      setResult(next);
      if (next.status === 'uncertain') setMessage(
        'Resultado incerto: não clique em gravar novamente. Use Consultar confirmação do Autor.'
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Operação indisponível; consulte a confirmação.');
      if (action === 'send') setResult(undefined);
    } finally { lock.current = false; setBusy(false); }
  }
  return <section className="space-y-2 rounded border border-sky-300 p-3" aria-label="Característica bibliográfica Autor">
    <h4 className="text-sm font-semibold">Característica bibliográfica — Autor (homologação)</h4>
    <p className="text-xs">Operação limitada ao {parentCode}. Uma única tentativa de PUT, protegida por diário persistente, e confirmação por GET.</p>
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
    {result?.status === 'confirmed' && <p role="status" className="text-sm font-semibold text-green-800">
      Autor encontrado na Magazord por GET: {result.author}. {parentCode === 'LVP021' ? 'Este valor foi preenchido manualmente no painel; a tentativa PUT anterior não foi comprovada.' : 'Valor presente no produto; a confirmação por GET não comprova isoladamente a origem da gravação.'}
    </p>}
    {result?.status === 'uncertain' && <div role="status" className="space-y-2 text-sm text-amber-800">
      <p className="font-semibold">Tentativa registrada sem confirmação. Não reenvie o PUT.</p>
      {result.diagnostic && <div className="rounded border border-amber-200 p-2 text-xs">
        <p>GET Código Filho: HTTP {result.diagnostic.child.http ?? 'sem resposta'} —
          {result.diagnostic.child.dataShape}, {result.diagnostic.child.characteristicCount ?? '?'} características,
          Autor: {result.diagnostic.child.author5Found ? result.diagnostic.child.author5ValueMatches ? 'valor esperado' : 'valor diferente' : 'não encontrado'}.</p>
        <p>GET Código Pai: HTTP {result.diagnostic.parent.http ?? 'sem resposta'} —
          {result.diagnostic.parent.dataShape}, {result.diagnostic.parent.characteristicCount ?? '?'} características,
          Autor: {result.diagnostic.parent.author5Found ? result.diagnostic.parent.author5ValueMatches ? 'valor esperado' : 'valor diferente' : 'não encontrado'}.</p>
        <p>Diagnóstico somente leitura; não houve nova tentativa de gravação.</p>
      </div>}
    </div>}
    {result?.status === 'not_started' && <p role="status" className="text-sm">Nenhuma tentativa PUT registrada.</p>}
  </section>;
}
