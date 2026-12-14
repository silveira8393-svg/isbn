import { useEffect, useRef, useState } from 'react';
import type { RegistrationDraft, User } from '../../types';
import type { LocalPhotoSession } from '../../services/localPhotoSession';
import { registrationInput, RegistrationValidationError, registrationValidationMessage } from '../../../shared/magazordRegistration.js';
import { captureBibliographicDraft } from '../../../shared/magazordBibliographicFields.js';
import { captureSeo } from '../../../shared/magazordSeo.js';
import { CommercialIssue, commercialIdentity, assertCommercialReview, assertCommercialSession, commercialProgress, COMMERCIAL_STEPS, type CommercialProgress } from '../../../shared/magazordCommercialFlow.js';
import { captureMediaSelection } from '../../services/operationalMedia';
import { imageReferences } from '../../utils/imageUrls';
import { commercialPorts, commercialStorageKey, createCommercialCoordinator, type CommercialSession, type CommercialMode, type CommercialPorts } from '../../services/magazordCommercialFlow';

export default function MagazordCommercialFlow({draft,user,photoSession,imagesReady,onBusy,onStarted,onDone}: {
  draft: RegistrationDraft; user?: User; photoSession?: LocalPhotoSession; imagesReady: boolean;
  onBusy: (busy:boolean)=>void; onStarted:()=>void; onDone:()=>void;
}) {
  const identity=user?commercialIdentity(user):'', key=user?commercialStorageKey(user,draft.parentCode,draft.childCode):'';
  const latest=useRef({identity,key,photoVersion:photoSession?.version()});latest.current={identity,key,photoVersion:photoSession?.version()};
  const [loaded]=useState<{session?:CommercialSession;error?:string}>(()=>{
    try {
      const raw=key?sessionStorage.getItem(key):null;if(!raw)return {};
      const value=JSON.parse(raw) as CommercialSession;assertCommercialSession(value);
      if(value.review.identity!==identity || !value.media || typeof value.registrationAttempted!=='boolean')throw Error();
      return {session:value};
    } catch {return {error:'Revisão preservada inválida ou de outra sessão. Solicite conferência; não inicie outra operação.'};}
  });
  const session=useRef<CommercialSession|undefined>(loaded.session), manager=useRef<ReturnType<typeof createCommercialCoordinator>>();
  const portsRef=useRef<CommercialPorts>();
  const lock=useRef(false), mounted=useRef(true), started=useRef(!!loaded.session?.registrationAttempted);
  const invalidated=useRef(false);
  const [brand,setBrand]=useState(loaded.session?String(loaded.session.review.input.brandId):'');
  const [channel,setChannel]=useState(loaded.session?String(loaded.session.review.input.channelId):'');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(loaded.error || '');
  const [progress,setProgress]=useState<CommercialProgress|undefined>(loaded.session?commercialProgress(loaded.session.review):undefined);
  useEffect(()=>{
    mounted.current=true;if(started.current)onStarted();
    const unsubscribe=photoSession?.subscribe(()=>{
      invalidated.current=true;portsRef.current?.dispose?.();
      setProgress(value=>value?{...value,complete:false,steps:Object.fromEntries(Object.entries(value.steps).map(([step,status])=>[step,status==='running'?'intervention':status])) as CommercialProgress['steps']}:value);
      setMessage('A sessão de imagens ou autenticação mudou. Preserve a operação e recarregue para consultar o estado.');
    });
    return ()=>{unsubscribe?.();mounted.current=false;portsRef.current?.dispose?.();};
  },[]);
  async function execute(mode:CommercialMode) {
    if(lock.current || invalidated.current || !user?.active || loaded.error || latest.current.identity!==identity || latest.current.key!==key)return;
    lock.current=true;setBusy(true);onBusy(true);setMessage('');
    try {
      if(!session.current) {
        if(mode==='consult')throw Error('Ainda não há revisão comercial preservada.');
        const references=imageReferences([draft.mainImageUrl,...draft.additionalImageUrls]);
        if(!imagesReady || !references.length || references.some(ref=>!photoSession?.get(ref)?.photo))
          throw Error('Aguarde a preparação e revise todas as imagens antes de confirmar.');
        const id=crypto.randomUUID();
        const review={version:1 as const,id,identity,input:registrationInput(draft,Number(brand),Number(channel)),price:draft.price,quantity:draft.quantity,
          bibliography:captureBibliographicDraft(draft),seo:captureSeo(draft),media:captureMediaSelection({registrationId:id,childCode:draft.childCode,user},references,photoSession)};
        assertCommercialReview(review);
        session.current={review,registrationAttempted:false,media:review.media};
      }
      const frozen=session.current, photoVersion=photoSession?.version();
      const isCurrent=()=>mounted.current&&!invalidated.current&&latest.current.identity===identity&&latest.current.key===key&&photoSession?.version()===photoVersion;
      const save=(value:CommercialSession)=>{
        if(!isCurrent())throw new CommercialIssue('intervention','A sessão mudou. Preserve a operação.');
        const stored=sessionStorage.getItem(key);
        if(stored && JSON.stringify(JSON.parse(stored).review)!==JSON.stringify(value.review))
          throw new CommercialIssue('intervention','Outra revisão foi preservada nesta aba. Recarregue para consultá-la sem substituir os dados.');
        sessionStorage.setItem(key,JSON.stringify(value));
      };
      if(!manager.current) {
        let coordinator:ReturnType<typeof createCommercialCoordinator>;
        const ports=commercialPorts({session:frozen,user,photos:photoSession,isCurrent,save,
          images:(associated,total)=>coordinator.images(associated,total)});
        portsRef.current=ports;
        coordinator=createCommercialCoordinator({session:frozen,ports,isCurrent,save,onProgress:value=>{
          if(!isCurrent())return;setProgress(value);
          if(frozen.registrationAttempted&&!started.current){started.current=true;onStarted();}
        }});manager.current=coordinator;
      }
      const result=await manager.current.execute(mode);
      if(isCurrent()) {setProgress(result);setMessage(result.message || (result.complete?'Cadastro confirmado em todas as etapas.':
        'Fluxo interrompido. Consulte o estado e retome apenas as etapas permitidas.'));}
    } catch(error) { if(mounted.current&&latest.current.identity===identity){
      setProgress(value=>value?{...value,complete:false}:value);
      setMessage(error instanceof RegistrationValidationError ? registrationValidationMessage(error.fields) || 'Revise os dados obrigatórios.'
        : error instanceof CommercialIssue?error.message:'Não foi possível preparar a revisão. Confira preço, quantidade, bibliografia, imagens e armazenamento desta aba. Preserve operações já iniciadas.');
    } }
    finally {lock.current=false;if(mounted.current){setBusy(false);onBusy(false);}}
  }
  const validIdentity=!!user&&latest.current.identity===identity&&session.current?.review.identity===identity
    &&key===commercialStorageKey(user,session.current.review.input.parentCode,session.current.review.input.childCode);
  const plan=session.current?commercialProgress(session.current.review).steps:undefined;
  const complete=!!progress?.complete&&validIdentity&&!invalidated.current&&COMMERCIAL_STEPS.every(step=>progress.steps[step]==='confirmed'
    ||plan?.[step]==='not_applicable'&&progress.steps[step]==='not_applicable')
    &&progress.associated===progress.total&&progress.total===session.current?.review.media.items.length;
  const names={preflight:'Pré-validação',registration:'Cadastro e descrição',characteristics:'Características bibliográficas',price:'Preço',stock:'Estoque inicial',media:'Imagens',seo:'Meta Description'};
  const labels={waiting:'Aguardando',running:'Em execução',confirmed:'Confirmado',not_applicable:'Não aplicável',failed:'Falha',uncertain:'Resultado incerto',intervention:'Necessita intervenção'};
  if(session.current && session.current.review.identity!==identity)return <p role="status">A sessão ou loja mudou. Preserve a operação e entre novamente para consultá-la.</p>;
  return <section aria-label="Cadastro único na Magazord" className="space-y-3 rounded border p-4">
    {!session.current && <div className="flex gap-3">
      <label>Marca Magazord <input aria-label="ID da Marca Magazord" type="number" min="1" value={brand} disabled={busy} onChange={e=>setBrand(e.target.value)} className="rounded border p-2"/></label>
      <label>Canal Magazord <input aria-label="ID da loja/canal Magazord" type="number" min="1" value={channel} disabled={busy} onChange={e=>setChannel(e.target.value)} className="rounded border p-2"/></label>
    </div>}
    {!complete && <button type="button" disabled={busy||invalidated.current||!user?.active||!!loaded.error||(!session.current&&(!imagesReady||!brand||!channel))}
      onClick={()=>void execute('run')} className="rounded bg-blue-700 px-4 py-2 text-white">{session.current?'Retomar cadastro preservado':'Cadastrar na Magazord'}</button>}
    {session.current && <button type="button" disabled={busy||invalidated.current||!user?.active||!!loaded.error} onClick={()=>void execute('consult')} className="ml-2 rounded border px-4 py-2">Consultar estado</button>}
    {session.current && !session.current.registrationAttempted && <button type="button" disabled={busy} onClick={()=>{
      if(lock.current||session.current?.registrationAttempted)return;
      try {
        const stored=sessionStorage.getItem(key);
        if(stored&&JSON.parse(stored).review?.id!==session.current?.review.id)throw Error();
        sessionStorage.removeItem(key);
      } catch {setMessage('A revisão não pôde ser liberada. Preserve os dados e recarregue para consultar o estado.');return;}
      portsRef.current?.dispose?.();portsRef.current=undefined;manager.current=undefined;session.current=undefined;
      setProgress(undefined);setMessage('Revisão liberada para correção; nenhuma criação foi iniciada.');
    }} className="ml-2 rounded border px-4 py-2">Corrigir revisão</button>}
    <ol aria-live="polite">{COMMERCIAL_STEPS.map(step=><li key={step}>{names[step]}: {labels[progress?.steps[step] || 'waiting']}</li>)}</ol>
    <p>Imagens associadas: {progress?.associated ?? 0}/{progress?.total ?? imageReferences([draft.mainImageUrl,...draft.additionalImageUrls]).length}</p>
    {message&&<p role="status">{message}</p>}
    {progress?.steps.media==='intervention'&&session.current?.media.items.filter(item=>item.kind==='local').map((item,index)=><label key={item.id} className="block text-sm">
      Recuperar fotografia original {index+1}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={async event=>{
        const file=event.target.files?.[0];event.target.value='';if(!file||lock.current||!portsRef.current?.reselectImage)return;
        lock.current=true;setBusy(true);onBusy(true);
        try{await portsRef.current.reselectImage(item.id,file);if(mounted.current)setMessage('Fotografia conferida. A operação preservada pode ser retomada.');}
        catch{if(mounted.current)setMessage('Fotografia não recuperada. Preserve o original e consulte o responsável.');}
        finally{lock.current=false;if(mounted.current){setBusy(false);onBusy(false);}}
      }}/>
    </label>)}
    {complete&&<button type="button" disabled={busy} onClick={()=>{if(!busy&&complete)onDone();}} className="rounded border px-4 py-2">Cadastrar outro livro</button>}
  </section>;
}
