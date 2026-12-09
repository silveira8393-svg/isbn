import type { User } from '../types';
import { magazordMedia, MediaRequestError, type MediaResult, type MediaStage } from './magazordMedia';
import { prepareLocalPhoto, type PreparedLocalPhoto } from '../utils/prepareLocalPhoto';
import { LOCAL_PHOTO_MAX_BYTES, parseLocalPhotoReference } from '../../shared/localPhotoTransport';
import { MEDIA_IMAGE_MAX_PIXELS } from '../../shared/mediaImageLimits';
import { priceUuid } from '../../shared/magazordPrice';

export type MediaQueueContext={registrationId:string;childCode:string;user:User;sessionKey?:string};
export type MediaQueueInput={id:string;kind:'reference';reference:string}|{id:string;kind:'local';file?:Blob;photo?:PreparedLocalPhoto};
type Observation={observedAt?:string;observationStale?:boolean;isbnHttpStatus?:number;magazordHttpStatus?:number};
type PhotoMetadata=Omit<PreparedLocalPhoto,'blob'|'preserved'|'processed'|'reasons'>;
export type QueueActivity='waiting_preparation'|'prepared'|'checking'|'transmitting'|'awaiting_link'|'linking'|'linked'|'retryable_failure'|'uncertain'|'needs_selection'|'cancelled';
export type MediaQueueSnapshot={version:1;scope:string;items:({id:string;kind:'reference'|'local';reference:string;operationId?:string;lastKnownStage?:MediaStage;photo?:PhotoMetadata}&Observation)[]};
type Item=Observation&{id:string;kind:'reference'|'local';position:number;reference?:string;operationId?:string;stage?:MediaStage;activity:QueueActivity;
 file?:Blob;photo?:PreparedLocalPhoto;metadata?:PhotoMetadata;linked:boolean;message?:string;released?:boolean};
type RequestMedia=typeof magazordMedia;
type Options={context:MediaQueueContext;getContext:()=>MediaQueueContext|null;items?:MediaQueueInput[];saved?:MediaQueueSnapshot;
 restoredPhoto?:(reference:string)=>PreparedLocalPhoto|undefined;prepare?:typeof prepareLocalPhoto;request?:RequestMedia;onProgress?:(progress:MediaQueueProgress)=>void;onRelease?:(id:string)=>void;saveSnapshot?:(snapshot:MediaQueueSnapshot)=>void|Promise<void>};
export type MediaQueueProgress={total:number;waitingPreparation:number;prepared:number;transmitting:number|null;awaitingAssociation:number;associated:number;
 recoverableFailures:number;uncertain:number;needsSelection:number;busy:boolean;mediaStatus:'empty'|'pending'|'partial'|'complete';
 items:Readonly<{id:string;kind:string;position:number;reference?:string;operationId?:string;lastKnownStage?:MediaStage;activity:QueueActivity;message?:string}&Observation>[]};
const stages:MediaStage[]=['not_started','prepared','upload_started','uploaded','link_started','linked'];
const idValid=(id:unknown)=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
const scope=(c:MediaQueueContext)=>JSON.stringify([c.registrationId,c.childCode,c.user.id,c.user.storeId,c.user.role,c.user.environment??'']);
const identity=(c:MediaQueueContext)=>JSON.stringify([scope(c),c.user.active,c.sessionKey??'']);
const unavailable=()=>new Error('Operação de mídia inválida ou pertencente a outro contexto.');
function reference(value:string){
 const url=new URL(value);
 if(url.protocol==='http:'&&url.hostname==='books.google.com')url.protocol='https:';
 if(url.protocol!=='https:'||url.username||url.password||url.hash)throw unavailable();
 return url.href; // No fetch or browser copy; the unchanged backend allowlist remains authoritative.
}
function metadata(photo:PreparedLocalPhoto|PhotoMetadata):PhotoMetadata {
 const ref=parseLocalPhotoReference(photo.reference);
 if(!ref||photo.originalHash!==ref.originalHash||photo.transmittedHash!==ref.transmittedHash||photo.format!==ref.format
   ||photo.mime!==({jpg:'image/jpeg',png:'image/png',webp:'image/webp'}[ref.format])||!Number.isSafeInteger(photo.preparedSize)
   ||(photo.removePersonalMetadata!==undefined&&typeof photo.removePersonalMetadata!=='boolean')
   ||photo.preparedSize<1||photo.preparedSize>LOCAL_PHOTO_MAX_BYTES||!Number.isSafeInteger(photo.originalSize)||photo.originalSize<1)throw unavailable();
 const dimensions=(v:{width:number;height:number})=>{if(!v||!Number.isInteger(v.width)||!Number.isInteger(v.height)||v.width<1||v.height<1||!Number.isSafeInteger(v.width*v.height))throw unavailable();return Object.freeze({width:v.width,height:v.height});};
 if(photo.procedures!==undefined && (!Array.isArray(photo.procedures)||photo.procedures.length>5
   ||new Set(photo.procedures).size!==photo.procedures.length||photo.procedures.some(p=>!['resize','compression','conversion','orientation','metadata'].includes(p))))throw unavailable();
 const originalResolution=dimensions(photo.originalResolution),preparedResolution=dimensions(photo.preparedResolution);
 if(preparedResolution.width*preparedResolution.height>MEDIA_IMAGE_MAX_PIXELS)throw unavailable();
 return Object.freeze({reference:photo.reference,format:photo.format,mime:photo.mime,originalHash:photo.originalHash,transmittedHash:photo.transmittedHash,
 originalSize:photo.originalSize,preparedSize:photo.preparedSize,originalResolution,preparedResolution,
 ...(photo.procedures?{procedures:Object.freeze([...photo.procedures])}:{}),
 ...(photo.removePersonalMetadata!==undefined?{removePersonalMetadata:photo.removePersonalMetadata}:{})});
}
function capture(photo:PreparedLocalPhoto){const meta=metadata(photo);
 if(!(photo.blob instanceof Blob)||photo.blob.size!==meta.preparedSize||photo.blob.type!==meta.mime)throw unavailable();
 return Object.freeze({...meta,blob:photo.blob,preserved:!!photo.preserved,processed:!!photo.processed,reasons:Object.freeze([...photo.reasons])});
}
const prePostCodes=new Set(['media_source_invalid','media_source_unavailable','media_source_denied','media_source_too_large','media_preparation_unavailable',
 'local_photo_too_large','local_photo_hash_mismatch','invalid_local_photo_length','invalid_local_photo_metadata','local_photo_read_unavailable','previous_media_not_linked']);

/** Sequential manager: caller must explicitly authorize run; the journal remains authoritative. */
export function createMediaQueue({context,getContext,items:inputs=[],saved,restoredPhoto,prepare=prepareLocalPhoto,request=magazordMedia,onProgress,onRelease,saveSnapshot}:Options){
 if(!priceUuid(context.registrationId)||!priceUuid(context.user.id)||!priceUuid(context.user.storeId)||!context.user.active||!context.childCode||!['developer','admin','operator'].includes(context.user.role))throw unavailable();
 const boundScope=scope(context),boundIdentity=identity(context),user=Object.freeze({...context.user});
 const registrationId=context.registrationId,childCode=context.childCode;
 if(saved&&(inputs.length||saved.version!==1||saved.scope!==boundScope||!Array.isArray(saved.items)))throw unavailable();
 const source=saved?saved.items:inputs;
 if(source.length>20||new Set(source.map(x=>x.id)).size!==source.length)throw unavailable();
 const items:Item[]=source.map((input,position)=>{
   if(!idValid(input.id)||!['reference','local'].includes(input.kind))throw unavailable();
   const item:Item={id:input.id,kind:input.kind,position,activity:'waiting_preparation',linked:false};
   if(saved){const value=saved.items[position];
     if(value.operationId&&!priceUuid(value.operationId)||value.lastKnownStage&&!stages.includes(value.lastKnownStage))throw unavailable();
     item.reference=value.kind==='local'?metadata(value.photo!).reference:reference(value.reference);
     if(item.reference!==value.reference)throw unavailable();
     item.metadata=value.kind==='local'?metadata(value.photo!):undefined;item.operationId=value.operationId;item.stage=value.lastKnownStage;
     const restored=restoredPhoto?.(item.reference);
     if(restored&&item.kind==='local'){item.photo=capture(restored);if(item.photo.reference!==item.reference)throw unavailable();}
     item.observedAt=typeof value.observedAt==='string'&&Number.isFinite(Date.parse(value.observedAt))?value.observedAt:undefined;
     item.observationStale=true; // A saved observation is historical until status succeeds.
     item.activity='checking'; // Persisted metadata is not a new confirmation from the journal.
   }else if(input.kind==='reference'){item.reference=reference((input as Extract<MediaQueueInput,{kind:'reference'}>).reference);item.activity='prepared';}
   else {const local=input as Extract<MediaQueueInput,{kind:'local'}>;
     if(!!local.file===!!local.photo)throw unavailable();
     if(local.photo){item.photo=capture(local.photo);item.metadata=metadata(item.photo);item.reference=item.photo.reference;item.activity='prepared';}
     else {if(!(local.file instanceof Blob))throw unavailable();item.file=local.file;}
   }
   return item;
 });
 inputs=[]; // Do not keep a second internal array of File/Blob owners.
 let running=false,disposed=false,generation=0,controller:AbortController|undefined;
 function progress():MediaQueueProgress{
   const associated=items.filter(x=>x.linked&&!x.observationStale).length;
   return {total:items.length,waitingPreparation:items.filter(x=>!!x.file&&!x.photo).length,prepared:items.filter(x=>!!x.photo).length,
     transmitting:items.find(x=>x.activity==='transmitting')?.position??null,awaitingAssociation:items.filter(x=>x.stage==='uploaded'&&!x.linked).length,
     associated,recoverableFailures:items.filter(x=>x.activity==='retryable_failure').length,uncertain:items.filter(x=>x.activity==='uncertain').length,
     needsSelection:items.filter(x=>x.activity==='needs_selection').length,busy:running,
     mediaStatus:!items.length?'empty':associated===items.length?'complete':associated?'partial':'pending',
     items:items.map(x=>Object.freeze({id:x.id,kind:x.kind,position:x.position,reference:x.reference,operationId:x.operationId,lastKnownStage:x.stage,observedAt:x.observedAt,observationStale:x.observationStale??true,isbnHttpStatus:x.isbnHttpStatus,magazordHttpStatus:x.magazordHttpStatus,activity:x.activity,message:x.message}))};
 }
 const emit=()=>{try{if(disposed||!getContext()||identity(getContext()!)!==boundIdentity)return;onProgress?.(progress());}catch{/* Observers cannot trigger replays or alter a confirmation. */}};
 const clear=()=>{for(const item of items){item.file=undefined;item.photo=undefined;}};
 function check(gen:number,signal:AbortSignal){
   const current=getContext();
   if(!current||identity(current)!==boundIdentity){disposed=true;clear();controller?.abort();throw new DOMException('O usuário, loja, sessão ou cadastro mudou. Consulte o estado no contexto correto.','AbortError');}
   if(disposed||gen!==generation)throw new DOMException('Operação local cancelada.','AbortError');signal.throwIfAborted();
 }
 function release(item:Item){item.photo=undefined;item.file=undefined;
   if(item.kind==='local'&&!item.released){item.released=true;try{onRelease?.(item.id);}catch{/* Cleanup failure is never a reason to upload again. */}}
 }
 function accept(item:Item,result:MediaResult){
   if(!result||!priceUuid(result.operationId)||result.childCode!==childCode||result.position!==item.position||!stages.includes(result.stage)
     ||!['prepared','uploaded','linked'].includes(result.status)||item.operationId&&result.operationId!==item.operationId
     ||result.status==='linked'&&result.stage!=='linked'||result.status==='uploaded'&&!['uploaded','link_started'].includes(result.stage))throw unavailable();
   if(item.stage&&stages.indexOf(item.stage)>=2&&stages.indexOf(result.stage)<stages.indexOf(item.stage))throw new Error('O estado do diário regrediu. Não reenvie; solicite revisão.');
   item.operationId=result.operationId;item.stage=result.stage;item.linked=result.stage==='linked';
   item.observedAt=new Date().toISOString();item.observationStale=false;
   item.activity=item.linked?'linked':result.stage==='uploaded'?'awaiting_link':['upload_started','link_started'].includes(result.stage)?'uncertain':'prepared';item.message=undefined;
   if(item.linked)release(item);emit();
 }
 async function call(item:Item,action:'prepare'|'status'|'upload'|'link',gen:number,signal:AbortSignal){
   check(gen,signal);
   if(action==='upload'||action==='link'){item.observationStale=true;item.isbnHttpStatus=undefined;item.magazordHttpStatus=undefined;emit();}
   const result=await request(action,registrationId,item.position,item.reference!,user,action==='prepare'?undefined:item.operationId,
     {signal,photo:action==='upload'&&item.kind==='local'?item.photo:undefined,isCurrent:()=>{try{check(gen,signal);return true;}catch{return false;}}});
   check(gen,signal);accept(item,result);
 }
 async function refresh(item:Item,gen:number,signal:AbortSignal){
   item.activity='checking';emit();
   if(!item.operationId)await call(item,'prepare',gen,signal);
   await call(item,'status',gen,signal);
 }
 function snapshot():MediaQueueSnapshot{
   if(items.some(x=>!x.reference))throw new Error('Prepare as fotografias antes de preservar os metadados da fila.');
   return {version:1,scope:boundScope,items:items.map(x=>({id:x.id,kind:x.kind,reference:x.reference!,operationId:x.operationId,lastKnownStage:x.stage,observedAt:x.observedAt,observationStale:x.observationStale,
     ...(x.metadata?{photo:metadata(x.metadata)}:{})}))};
 }
 async function prepareItem(item:Item,gen:number,signal:AbortSignal){
   if(item.reference)return;
   check(gen,signal);const photo=await prepare(item.file!,{signal});check(gen,signal);
   item.photo=capture(photo);item.metadata=metadata(item.photo);item.reference=item.photo.reference;item.file=undefined;item.activity='prepared';emit();
 }
 async function preserve(gen:number,signal:AbortSignal){check(gen,signal);await saveSnapshot?.(snapshot());check(gen,signal);}
 function begin(signal?:AbortSignal){if(disposed)throw unavailable();if(running)throw new Error('Esta fila já está em execução.');
   running=true;const gen=++generation;controller=new AbortController();const combined=AbortSignal.any([controller.signal,...(signal?[signal]:[])]);return {gen,signal:combined};}
 function failure(item:Item,error:unknown,writing?:'upload'|'link'){

   if(disposed)return;
   item.observationStale=true;
   if(error instanceof MediaRequestError){item.isbnHttpStatus=error.isbnHttpStatus;item.magazordHttpStatus=error.magazordHttpStatus;}
   const cancelled=error instanceof DOMException&&error.name==='AbortError';
   item.activity=['upload_started','link_started'].includes(item.stage!)||writing&&!(error instanceof MediaRequestError&&prePostCodes.has(error.code))?'uncertain':cancelled?'cancelled':'retryable_failure';
   item.message=cancelled&&writing?'Cancelamento local não confirma cancelamento remoto. Consulte o diário antes de continuar.':error instanceof Error?error.message:'Operação não confirmada. Consulte o diário.';emit();
 }
 return {
   getProgress:progress,
   getPrepared:(id:string)=>items.find(x=>x.id===id)?.photo,
   /** Explicit, metadata-only export; caller may store it using the existing session mechanism. */
   getSnapshot:snapshot,
   /** Reads status only: no photo preparation, upload, association or queue continuation. */
   async consultStatus(options:{signal?:AbortSignal}={}){
     const op=begin(options.signal);emit();
     try{
       for(const item of items){
         check(op.gen,op.signal);
         if(!item.reference){item.message='Imagem ainda não preparada; nenhum diário consultado.';emit();continue;}
         item.activity='checking';item.observationStale=true;emit();
         try{await call(item,'status',op.gen,op.signal);}
         catch(error){check(op.gen,op.signal);failure(item,error);item.activity='uncertain';emit();}
       }
       if(items.every(item=>item.reference))await preserve(op.gen,op.signal);
     }catch(error){if(!disposed&&op.gen===generation){for(const item of items)failure(item,error);}}
     finally{running=false;emit();}
     return progress();
   },
   async prepare(options:{signal?:AbortSignal}={}){
     const op=begin(options.signal);let current:Item|undefined;
     try{for(const item of items){current=item;await prepareItem(item,op.gen,op.signal);}await preserve(op.gen,op.signal);}
     catch(error){if(current)failure(current,error);else throw error;}
     finally{running=false;emit();}return progress();
   },
   async run(options:{signal?:AbortSignal}={}){
     const op=begin(options.signal);let current:Item|undefined,writing:'upload'|'link'|undefined;emit();
     try{for(const item of items){current=item;await prepareItem(item,op.gen,op.signal);}
       await preserve(op.gen,op.signal);
       for(const item of items){current=item;writing=undefined;check(op.gen,op.signal);
       await refresh(item,op.gen,op.signal);
       if(item.linked)continue;
       if(item.stage==='upload_started'||item.stage==='link_started')throw new Error('Resultado remoto incerto. Não reenvie; solicite conferência/reconciliação.');
       if(item.stage==='not_started'||item.stage==='prepared'){
         if(item.kind==='local'&&!item.photo){item.activity='needs_selection';item.message='Selecione novamente o original. Os hashes original e transmitido precisam corresponder à referência preservada.';emit();break;}
         await preserve(op.gen,op.signal);item.activity='transmitting';writing='upload';emit();await call(item,'upload',op.gen,op.signal);
         if(!['uploaded','linked'].includes(item.stage!))throw new Error('Upload sem confirmação inequívoca. Consulte o diário antes de continuar.');writing=undefined;
       }
       if(item.linked)continue;
       if(item.stage!=='uploaded')throw unavailable();
       await preserve(op.gen,op.signal);item.activity='linking';writing='link';emit();await call(item,'link',op.gen,op.signal);
       if(!item.linked)throw new Error('Associação não confirmada. Consulte o diário antes de continuar.');writing=undefined;
     }}catch(error){if(current)failure(current,error,writing);else if(!disposed)throw error;}
     finally{
       if(!disposed&&op.gen===generation&&!op.signal.aborted&&items.every(item=>item.reference)){
         try{await preserve(op.gen,op.signal);}catch(error){if(current)failure(current,error,writing);}
       }
       running=false;emit();
     }
     return progress();
   },
   /** Explicit recovery only: refresh state first, never require bytes after uploaded/linked. */
   async reselect(id:string,file:Blob,options:{signal?:AbortSignal}={}){
     const item=items.find(x=>x.id===id);if(!item||item.kind!=='local'||!item.metadata)throw unavailable();
     const op=begin(options.signal);
     try{
       await refresh(item,op.gen,op.signal);
       if(item.stage!=='uploaded'&&!item.linked){
       if(item.stage==='upload_started'||item.stage==='link_started')throw new Error('Operação incerta. Nova seleção não autoriza reenvio.');
       let data:ArrayBuffer|undefined=await file.arrayBuffer();check(op.gen,op.signal);
       const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');data=undefined;check(op.gen,op.signal);
       if(hash!==item.metadata.originalHash)throw new Error('O arquivo selecionado não corresponde ao hash original esperado.');
       const photo=capture(await prepare(file,{signal:op.signal,removePersonalMetadata:item.metadata.removePersonalMetadata ?? true}));check(op.gen,op.signal);
       if(photo.reference!==item.reference||photo.originalHash!==item.metadata.originalHash||photo.transmittedHash!==item.metadata.transmittedHash)
         throw new Error('O reprocessamento produziu bytes diferentes da referência preservada. Não substitua a operação; solicite revisão.');
       item.photo=photo;item.file=undefined;item.activity='prepared';item.message=undefined;emit();
       }
     }catch(error){failure(item,error);if(!['upload_started','link_started'].includes(item.stage!)&&!disposed){item.activity='needs_selection';emit();}}
     finally{running=false;emit();}
     return progress();
   },
   cancel(){generation++;controller?.abort();},
   dispose(){generation++;controller?.abort();disposed=true;clear();},
 };
}
