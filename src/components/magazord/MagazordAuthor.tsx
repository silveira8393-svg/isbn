import { useState } from 'react';
import type { User } from '../../types';
import { prepareMagazordAuthor, type AuthorPreflight } from '../../services/magazordCharacteristics';

export default function MagazordAuthor({ registrationId, user }: { registrationId: string; user: User }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AuthorPreflight>();
  const [message, setMessage] = useState('');
  async function prepare() {
    if (busy || !user.active) return;
    setBusy(true); setResult(undefined); setMessage('');
    try { setResult(await prepareMagazordAuthor(registrationId, user)); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Pré-validação indisponível.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-2 rounded border border-sky-300 p-3" aria-label="Característica bibliográfica Autor">
    <h4 className="text-sm font-semibold">Característica bibliográfica — Autor (homologação)</h4>
    <p className="text-xs">Validação do LVP021 pela API, exclusivamente leitura. O envio da característica ainda está bloqueado.</p>
    <button type="button" disabled={!user.active || busy} onClick={() => void prepare()}
      className="rounded border px-3 py-2 text-sm disabled:opacity-50">
      {busy ? 'Validando Autor...' : 'Validar característica Autor (sem gravar)'}
    </button>
    {message && <p role="status" className="text-sm">{message}</p>}
    {result && <div className="space-y-1 text-sm" role="status">
      <p>Produto: {result.parentCode} / {result.childCode}</p>
      <p>Característica ID {result.characteristicId}: {result.author}</p>
      <p>Payload preparado e conferido. Nenhuma gravação executada.</p>
    </div>}
  </section>;
}
