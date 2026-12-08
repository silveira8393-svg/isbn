import { useEffect, useRef, useState } from 'react';
import type { User } from '../../types';
import { createMediaQueue, type MediaQueueSnapshot, type MediaQueueProgress } from '../../services/mediaQueue';
import { captureMediaSelection } from '../../services/operationalMedia';
import { useLocalPhotoSession } from '../../hooks/useLocalPhotoSession';
import type { LocalPhotoSession, PhotoDiagnostic } from '../../services/localPhotoSession';

/** One explicit commercial confirmation starts the sequential queue for the frozen selection. */
export default function MagazordMedia({ registrationId, childCode, references, user, onBusy, photoSession: suppliedPhotos, initialSnapshot, initialDiagnostics, selectionBusy=false, onCompletion, onFrozen }:{
  registrationId:string;childCode:string;references:string[];user:User;onBusy?:(busy:boolean)=>void;
  selectionBusy?:boolean;photoSession?:LocalPhotoSession;initialSnapshot?:MediaQueueSnapshot;initialDiagnostics?:Record<string,PhotoDiagnostic>;onCompletion?:(complete:boolean)=>void;onFrozen?:()=>void;
}) {
  const ownPhotos = useLocalPhotoSession(user, registrationId), photos = suppliedPhotos ?? ownPhotos;
  const identity = JSON.stringify([registrationId,childCode,user.id,user.storeId,user.active,user.role,user.environment]);
  const latest = useRef({identity,user,photos}); latest.current = {identity,user,photos};
  const manager = useRef<ReturnType<typeof createMediaQueue> | null>(null);
  const active = useRef(true), locked = useRef(false);
  const [progress,setProgress] = useState<MediaQueueProgress | null>(null);
  const [message,setMessage] = useState('');
  const [diagnostics,setDiagnostics] = useState<Record<string,PhotoDiagnostic>>({});
  const diagnosticsRef = useRef<Record<string,PhotoDiagnostic>>(initialDiagnostics ?? {});
  const key = 'isbn-magazord-media:v2:' + user.id + ':' + user.storeId + ':' + registrationId;
  useEffect(() => {
    active.current = true; setProgress(null); onCompletion?.(false);
    const unsubscribe = photos.subscribe(() => {manager.current?.dispose();manager.current=null;setProgress(null);onCompletion?.(false);onBusy?.(false);setMessage('A sessão mudou. Consulte a operação preservada antes de continuar.');});
    return () => { unsubscribe(); active.current = false; manager.current?.dispose(); manager.current = null; onBusy?.(false); };
  }, [identity]);
  function queue() {
    if (manager.current) return manager.current;
    const context = { registrationId, childCode, user, sessionKey: String(photos.version()) };
    let snapshot = initialSnapshot;
    const stored = sessionStorage.getItem(key);
    if (stored) { const value = JSON.parse(stored); snapshot = value.snapshot; diagnosticsRef.current=value.diagnostics ?? {};setDiagnostics(diagnosticsRef.current); }
    if (!snapshot) {
      // Respect selections frozen by the preceding manual UI; never replace an existing reservation.
      const old = sessionStorage.getItem('isbn-magazord-media:v1:' + user.id + ':' + user.storeId + ':' + registrationId);
      const frozen: string[] = old ? JSON.parse(old) : references;
      snapshot = captureMediaSelection(context, frozen, photos);
    }
    if (!snapshot?.items.length) throw new Error('Selecione pelo menos uma imagem.');
    manager.current = createMediaQueue({context, saved:snapshot,
      getContext: () => active.current && latest.current.identity === identity ? {
        registrationId,childCode,user:latest.current.user,sessionKey:String(latest.current.photos.version())
      } : null,
      restoredPhoto: ref => photos.get(ref)?.photo,
      saveSnapshot: value => {
        // Only whitelisted queue metadata and preparation diagnostics are persisted.
        sessionStorage.setItem(key, JSON.stringify({snapshot:value,diagnostics:{...diagnosticsRef.current,...photos.diagnostics()}}));
      },
      onRelease: id => {
        const reference = manager.current?.getSnapshot().items.find(item => item.id === id)?.reference;
        if (reference) photos.release(reference);
      },
      onProgress: value => { if (!active.current || latest.current.identity !== identity) return;
        setProgress(value); diagnosticsRef.current={...diagnosticsRef.current,...photos.diagnostics()}; setDiagnostics(diagnosticsRef.current);
        onCompletion?.(value.mediaStatus === 'complete');
      },
    });
    onFrozen?.(); return manager.current;
  }
  async function run(reselection?:{id:string;file:File},statusOnly=false) {
    if (locked.current || !user.active || selectionBusy) return;
    locked.current = true; onBusy?.(true); setMessage('');
    try {
      const q = queue();
      if (statusOnly) await q.consultStatus();
      else if (reselection) await q.reselect(reselection.id,reselection.file);
      else await q.run();
    } catch(error) { if (active.current && latest.current.identity === identity) setMessage(error instanceof Error ? error.message : 'Operação não confirmada. Preserve os metadados.'); }
    finally { locked.current = false; if (active.current && latest.current.identity === identity) onBusy?.(false); }
  }
  const busy = progress?.busy || locked.current;
  const labels = {empty:'Sem imagens',pending:'Mídia pendente',partial:'Mídia parcialmente concluída',complete:'Todas as imagens selecionadas estão linked'};
  return <section className="space-y-3 rounded border p-3" aria-label="Imagens em homologação">
    <h4 className="font-bold">Imagens — homologação</h4>
    <p className="text-sm">Produto Filho: {childCode}. A primeira posição é a capa. Confirme uma vez para enviar e associar a seleção em sequência.</p>
    <p role="status">{progress ? labels[progress.mediaStatus] : 'Mídia aguardando confirmação.'}</p>
    <p className="text-sm">Total: {progress?.total ?? references.length}. Em preparação: {progress?.waitingPreparation ?? 0}.
      Aguardando envio: {progress?.items.filter(i=>['prepared','checking'].includes(i.activity)).length ?? references.length}.
      Em processamento: {progress?.items.find(i=>['transmitting','linking'].includes(i.activity))?.position != null ? (progress!.items.find(i=>['transmitting','linking'].includes(i.activity))!.position + 1) : 'nenhuma'}.
      Associadas: {progress?.associated ?? 0}. Falhas recuperáveis: {progress?.recoverableFailures ?? 0}.
      Incertas: {progress?.uncertain ?? 0}. Nova seleção: {progress?.needsSelection ?? 0}.</p>
    {selectionBusy && <p role="status" className="text-sm">Confirme ou remova as prévias pendentes antes de iniciar a mídia.</p>}
    {message && <p role="alert" className="text-sm text-amber-800">{message}</p>}
    <button type="button" disabled={!!busy || selectionBusy || !user.active || (!references.length && !initialSnapshot)} onClick={()=>void run()}
      className="rounded bg-amber-700 px-3 py-2 text-sm text-white">{progress ? 'Continuar envio e associação' : 'Confirmar envio das imagens selecionadas'}</button>
    <button type="button" disabled={!!busy || selectionBusy || !user.active || (!references.length && !initialSnapshot)} onClick={()=>void run(undefined,true)}
      className="rounded border px-3 py-2 text-sm">Consultar estado</button>
    {progress?.items.map(item=><p key={'observation-'+item.id} role="status" className="text-sm">
      Posição {item.position+1}: último estágio observado: {item.lastKnownStage ?? 'não consultado'}.
      Horário da observação: {item.observedAt ? new Date(item.observedAt).toLocaleString('pt-BR') : 'indisponível'}.
      {item.observationStale ? ' Observação desatualizada; consulte o estado.' : ' Observação obtida nesta sessão.'}
      {item.isbnHttpStatus!==undefined && <> Última falha — HTTP ISBN: {item.isbnHttpStatus}; HTTP Magazord: {item.magazordHttpStatus ?? 'não informado'}.</>}
    </p>)}
    {busy && <button type="button" onClick={()=>{manager.current?.cancel();setMessage('Cancelamento local solicitado. Isso não confirma cancelamento na Magazord; consulte o diário antes de continuar.');}}
      className="rounded border px-3 py-2 text-sm">Cancelar processamento local</button>}
    {progress?.items.filter(i=>i.activity==='needs_selection').map(item=><label key={item.id} className="block text-sm">
      Selecionar novamente o original da posição {item.position+1}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={event=>{
        const file=event.target.files?.[0];event.target.value='';if(file)void run({id:item.id,file});
      }}/>
    </label>)}
    {progress?.items.filter(i=>i.message).map(item=><p key={item.id} role="status" className="text-sm">Posição {item.position+1}: {item.message}</p>)}
    {(progress?.uncertain ?? 0)>0 && <p className="text-sm text-amber-800">Resultado incerto: não reenvie nem substitua referências. Solicite conferência/reconciliação do diário.</p>}
    {user.environment==='development' && <details className="text-xs"><summary>Diagnóstico de homologação das fotografias locais</summary>
      {(progress?.items ?? []).filter(item=>item.kind==='local').map(item=>{
        const d=diagnostics[item.reference!];return <p key={item.id} className="break-all">Posição {item.position+1}: {d ?
          JSON.stringify({originalFormat:d.originalFormat,preparedFormat:d.format,originalBytes:d.originalSize,transmittedBytes:d.preparedSize,
            originalResolution:d.originalResolution,preparedResolution:d.preparedResolution,preserved:d.preserved,processed:d.processed,reasons:d.reasons,
            released:d.released || (item.lastKnownStage==='linked' && !photos.get(item.reference!)?.photo)}) : 'Metadados de preparação indisponíveis nesta aba.'} Estado: {item.activity}; último estágio observado: {item.lastKnownStage}; linked: {String(item.lastKnownStage==='linked')}.</p>;
      })}
    </details>}
  </section>;
}
