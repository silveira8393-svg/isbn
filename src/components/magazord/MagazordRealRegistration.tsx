import type { LocalPhotoSession, PhotoDiagnostic } from '../../services/localPhotoSession';
import type { MediaQueueSnapshot } from '../../services/mediaQueue';
import { captureMediaSelection } from '../../services/operationalMedia';
import { useEffect, useRef, useState } from 'react';
import type { RegistrationDraft, User } from '../../types';
import { registrationInput, registrationPayload } from '../../../shared/magazordRegistration';
import { submitMagazordRegistration } from '../../services/magazordRegistration';
import MagazordAuthor from './MagazordAuthor';
import type { AuthorBibliographyInput } from '../../../shared/magazordAuthorBibliography';
import MagazordPrice from './MagazordPrice';
import MagazordMedia from './MagazordMedia';
import MagazordExistingMedia from './MagazordExistingMedia';

import MagazordSeo from './MagazordSeo';
import { captureSeo, type SeoText } from '../../../shared/magazordSeo';
import { captureBibliographicDraft } from '../../../shared/magazordBibliographicFields';
import { imageReferences } from '../../utils/imageUrls';
import { PriceError, priceCents } from '../../../shared/magazordPrice';

/** Separate action in the existing review; never invokes simulator callbacks or audit-as-simulation. */
export default function MagazordRealRegistration({ draft, user, onBusy, onStarted, onDone, photoSession, imagesReady=false }: {
  imagesReady?: boolean;
  photoSession?: LocalPhotoSession; draft: RegistrationDraft; user?: User; onBusy: (busy: boolean) => void; onStarted: () => void; onDone: () => void;
}) {
  const identity = `${user?.id}:${user?.storeId}`;
  const securityIdentity = JSON.stringify([identity,user?.active,user?.role,user?.environment]);
  const currentIdentity = useRef(securityIdentity); currentIdentity.current = securityIdentity;
  const storageKey = `isbn-magazord-registration:v1:${identity}:${JSON.stringify([draft.parentCode, draft.childCode])}`;
  type Operation = { id: string; input: ReturnType<typeof registrationInput>; identity: string; price?: string; quantity?: number; imageReferences?: string[]; mediaSnapshot?: MediaQueueSnapshot; mediaDiagnostics?: Record<string,PhotoDiagnostic>; seo?: SeoText; bibliography?:AuthorBibliographyInput };
  const [saved] = useState<Operation | null>(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (value?.identity === identity && typeof value.id === 'string') { registrationPayload(value.input); return value; }
    } catch { /* Never clear a potentially partial server operation. */ }
    return null;
  });
  const [brand, setBrand] = useState(saved ? String(saved.input.brandId) : ''), [channel, setChannel] = useState(saved ? String(saved.input.channelId) : '');
  // A restored input cannot reconstruct the backend's tenant-specific derivation configuration.
  const [preview, setPreview] = useState<any>(null), [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false), [started, setStarted] = useState(!!saved), [verified, setVerified] = useState(false);
  const [mediaComplete, setMediaComplete] = useState(false);
  const lock = useRef(false);
  const operation = useRef<Operation | null>(saved);
  useEffect(() => { if (saved) onStarted(); }, []);
  const frozen = started || busy;
  async function act(action: 'preview' | 'create') {
    if (lock.current || !user?.active || verified) return;
    lock.current = true; setBusy(true); onBusy(true); setMessage('');
    try {
      if (!started && !imageReferences([draft.mainImageUrl,...draft.additionalImageUrls]).length) throw new Error('Selecione pelo menos uma imagem antes de confirmar o cadastro.');
      if (!started && (!imagesReady || imageReferences([draft.mainImageUrl,...draft.additionalImageUrls]).some(ref=>!photoSession?.get(ref)?.photo))) throw new Error('Aguarde a preparação e revise todas as imagens antes de confirmar.');
      if (action === 'preview') {
        priceCents(draft.price);
        if (!Number.isSafeInteger(draft.quantity) || draft.quantity < 1 || draft.quantity > 100000) throw new Error('Quantidade inicial inválida.');
        operation.current = { id: crypto.randomUUID(), input: registrationInput(draft, Number(brand), Number(channel)), identity, price: draft.price, quantity: draft.quantity,
          imageReferences: imageReferences([draft.mainImageUrl, ...draft.additionalImageUrls]), seo: captureSeo(draft), bibliography:captureBibliographicDraft(draft) };
      }
      const op = operation.current;
      if (!op || op.identity !== identity) throw new Error('Usuário ou loja mudou. Retorne ao cadastro e confira a sessão.');
      if (action === 'create') {
        if (!started) { priceCents(draft.price); op.price = draft.price; op.quantity = draft.quantity;
          op.imageReferences = imageReferences([draft.mainImageUrl, ...draft.additionalImageUrls]); op.seo = captureSeo(draft); }
        if (!Number.isSafeInteger(op.quantity) || op.quantity < 1 || op.quantity > 100000)
          throw new Error('Quantidade inicial inválida ou ausente da operação preservada.');
        if (!started) { op.mediaSnapshot = captureMediaSelection({registrationId:op.id,childCode:op.input.childCode,user},op.imageReferences ?? [],photoSession); op.mediaDiagnostics=photoSession?.diagnostics(); }
        // Persist before sending, so a reload or lost response keeps the same operation and frozen payload.
        try { sessionStorage.setItem(storageKey, JSON.stringify(op)); }
        catch { throw new Error('Não foi possível preservar a operação nesta aba. Nenhuma criação foi enviada por esta tentativa.'); }
        setStarted(true); onStarted();
      }
      const result = await submitMagazordRegistration(action, op.id, op.input, user);
      if (currentIdentity.current !== securityIdentity) throw new Error('A sessão ou loja mudou. O resultado da operação anterior não será exibido.');
      if (action === 'preview') setPreview(result.payload);
      else { setVerified(true); setMessage(`Pai ${result.parentCode} e Filho ${result.childCode} confirmados na homologação. Processando o preço informado.`); }
    } catch (error) { setMessage(error instanceof PriceError && error.code === 'invalid_price'
      ? 'Informe um preço positivo completo, como 12,00.'
      : error instanceof Error ? error.message : 'Operação não confirmada. Preserve os dados.'); }
    finally { lock.current = false; setBusy(false); onBusy(false); }
  }
  return <section className="space-y-3 rounded-lg border border-amber-300 p-4" aria-label="Cadastro real em homologação">
    <h3 className="font-bold">Cadastro real — somente homologação</h3>
    <p className="text-sm">Cria Pai e Filho inativos, confirma o preço na tabela Padrão (ID 1) e registra uma única entrada inicial de estoque, quando autorizada. As medidas físicas são enviadas no Filho.</p>
    <div className="flex flex-wrap gap-3">
      <label className="text-sm">ID da Marca Magazord <input aria-label="ID da Marca Magazord" type="number" min="1" value={brand} disabled={frozen} onChange={e => { setBrand(e.target.value); setPreview(null); }} className="rounded border p-2" /></label>
      <label className="text-sm">ID da loja/canal Magazord <input aria-label="ID da loja/canal Magazord" type="number" min="1" value={channel} disabled={frozen} onChange={e => { setChannel(e.target.value); setPreview(null); }} className="rounded border p-2" /></label>
    </div>
    <p className="text-xs">O canal numérico não é o UUID da loja ISBN. A derivação Único é definida pela configuração da loja no backend de homologação.</p>
    {!started && <button type="button" disabled={busy || !imagesReady || !user || !brand || !channel} onClick={() => act('preview')} className="rounded border px-4 py-2 text-sm disabled:opacity-50">Consultar códigos e revisar payload real</button>}
    {preview && <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all text-xs" aria-label="Payload real de homologação">{JSON.stringify(preview, null, 2)}</pre>}
    {(preview || started) && !verified && <button type="button" disabled={busy || !started&&!imagesReady || operation.current?.identity !== identity} onClick={() => act('create')} className="rounded bg-amber-700 px-4 py-2 text-sm text-white disabled:opacity-50">{busy ? 'Consultando / confirmando...' : started ? 'Consultar estado / continuar' : 'Confirmar criação real na homologação'}</button>}
    {started && !verified && <p className="text-sm">Operação iniciada: os dados e a chave ficam preservados nesta aba, inclusive após recarregar. Em resultado incerto, consulte o estado com a mesma chave. Se a aba for encerrada, os códigos continuam reservados no backend e exigem reconciliação.</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {verified && user && operation.current && operation.current.identity === identity && <MagazordPrice registrationId={operation.current.id}
      parentCode={operation.current.input.parentCode} childCode={operation.current.input.childCode} price={operation.current.price ?? ''} quantity={operation.current.quantity} user={user}
      onBusy={value => { setBusy(value); onBusy(value); }} />}
    {verified && user && operation.current && operation.current.identity === identity &&
      <MagazordMedia registrationId={operation.current.id} childCode={operation.current.input.childCode}
        references={operation.current.imageReferences ?? imageReferences([draft.mainImageUrl, ...draft.additionalImageUrls])}
        photoSession={photoSession} initialSnapshot={operation.current.mediaSnapshot} initialDiagnostics={operation.current.mediaDiagnostics} onCompletion={setMediaComplete}
        user={user} onBusy={value => { setBusy(value); onBusy(value); }} />}
    {verified && user?.active && operation.current?.identity===identity && <button type="button" disabled={busy || !mediaComplete} onClick={() => { if (!busy && mediaComplete) onDone(); }} className="rounded border px-4 py-2 text-sm">Continuar para outro livro</button>}

    {verified && user && operation.current?.identity===identity && <MagazordAuthor
      registrationId={operation.current.id} user={user} parentCode={operation.current.input.parentCode}
      childCode={operation.current.input.childCode} initialBibliography={operation.current.bibliography}/>}
    {verified && user && operation.current?.identity === identity && <MagazordSeo registrationId={operation.current.id} user={user} snapshot={operation.current.seo} />}
    {user && <MagazordExistingMedia photoSession={photoSession} user={user}
      references={imageReferences([draft.mainImageUrl, ...draft.additionalImageUrls])}
      onBusy={value => { setBusy(value); onBusy(value); }} />}
  </section>;
}
