import { Fragment, useEffect, useRef, useState } from 'react';
import type { User, RegistrationDraft } from '../../types';
import { imageReferences } from '../../utils/imageUrls';
import ImagesSection from './ImagesSection';
import { useLocalPhotoSession } from '../../hooks/useLocalPhotoSession';
import type { LocalPhotoSession } from '../../services/localPhotoSession';
import { lookupMagazordMedia } from '../../services/magazordMedia';
import MagazordMedia from './MagazordMedia';
import MagazordSeo from './MagazordSeo';
import MagazordAuthor from './MagazordAuthor';
import { seoText } from '../../../shared/magazordSeo';

/** Recovery across Preview URLs: only ISBN journal reads; never recatalog a Magazord product. */
export default function MagazordExistingMedia({user,references,onBusy,photoSession: suppliedPhotos}:{
 photoSession?:LocalPhotoSession;user:User;references:string[];onBusy?:(busy:boolean)=>void;
}){
 const [parent,setParent]=useState('');
 const [child,setChild]=useState('');
 const [found,setFound]=useState<{registrationId:string;parentCode:string;childCode:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [seoDraft,setSeoDraft]=useState('');
 const ownPhotos=useLocalPhotoSession(user),photos=suppliedPhotos??ownPhotos;
 const [selection,setSelection]=useState({mainImageUrl:references[0],additionalImageUrls:references.slice(1),imageSelectionManual:true});
 const [frozen,setFrozen]=useState(false);
 const [pendingPhotos,setPendingPhotos]=useState(0),[preparing,setPreparing]=useState(false);
 const access=JSON.stringify([user.id,user.storeId,user.active,user.role,user.environment]);
 const latest=useRef({user,found,selection});latest.current={user,found,selection};
 const lookupGeneration=useRef(0);
 useEffect(()=>{lookupGeneration.current++;setFound(null);setFrozen(false);setPendingPhotos(0);setPreparing(false);setBusy(false);
   return()=>{lookupGeneration.current++;};},[access]);
 useEffect(()=>{const original=new Set(references);return()=>{
   for(const ref of imageReferences([latest.current.selection.mainImageUrl,...latest.current.selection.additionalImageUrls]))if(!original.has(ref))photos.remove(ref);
 };},[found?.registrationId]);
 const images=imageReferences([selection.mainImageUrl,...selection.additionalImageUrls]);
 async function lookup(){
  if(busy||!user.active)return;
  setBusy(true);onBusy?.(true);setMessage('');setFound(null);
  const generation=++lookupGeneration.current,identity=JSON.stringify([user.id,user.storeId,user.active,user.role,user.environment]);
  setFrozen(false);setSelection({mainImageUrl:references[0],additionalImageUrls:references.slice(1),imageSelectionManual:true});setSeoDraft('');
  try{
   const result=await lookupMagazordMedia(parent,child,user);
   if(generation!==lookupGeneration.current||identity!==JSON.stringify([latest.current.user.id,latest.current.user.storeId,latest.current.user.active,latest.current.user.role,latest.current.user.environment]))return;
   setFound(result);setMessage('Cadastro confirmado no diário ISBN. Selecione e prepare as imagens abaixo.');
  }catch(error){if(generation===lookupGeneration.current)setMessage(error instanceof Error?error.message:'Cadastro não localizado.');}
  finally{if(generation===lookupGeneration.current){setBusy(false);onBusy?.(false)}}
 }
 return <section className="space-y-3 rounded border border-slate-300 p-3" aria-label="Retomar imagens de produto existente">
  <h4 className="font-bold">Retomar imagens de livro já homologado</h4>
  <p className="text-sm">Utilize os códigos Pai e Filho confirmados anteriormente. Esta consulta acessa apenas o diário ISBN, sem criar outro produto e sem consultar a Magazord.</p>
  <div className="flex flex-wrap gap-2">
   <label className="text-sm">Código Pai
    <input className="block rounded border p-2" value={parent} disabled={busy||!!found}
      onChange={e=>setParent(e.target.value)} placeholder="Ex.: LVP013"/>
   </label>
   <label className="text-sm">Código Filho
    <input className="block rounded border p-2" value={child} disabled={busy||!!found}
      onChange={e=>setChild(e.target.value)} placeholder="Ex.: 9788532530837"/>
   </label>
  </div>
  {!found?<button type="button" className="rounded border px-3 py-2 text-sm"
    disabled={busy||!parent.trim()||!child.trim()} onClick={()=>void lookup()}>
    {busy?'Consultando o diário...':'Localizar cadastro homologado'}
   </button>:<button type="button" disabled={busy} className="rounded border px-3 py-2 text-sm"
    onClick={()=>{lookupGeneration.current++;setFound(null);setFrozen(false);setSeoDraft('');setMessage('');}}>Selecionar outro cadastro</button>}
  {message&&<p className="text-sm" role="status">{message}</p>}
  {found&&<Fragment key={found.registrationId}>
   <p className="text-sm">Imagens disponíveis no formulário: {images.length}</p>
   <fieldset disabled={frozen} className="min-w-0">
    <ImagesSection draft={selection as RegistrationDraft} user={user} photoSession={photos}
      onChange={updates=>setSelection(current=>({...current,...updates}))} onPendingPhotosChange={setPendingPhotos} onUploadBusyChange={value=>{setPreparing(value);onBusy?.(value);}}/>
   </fieldset>
   <MagazordAuthor registrationId={found.registrationId}
     parentCode={found.parentCode} childCode={found.childCode} user={user}/>


   <MagazordMedia registrationId={found.registrationId}
     childCode={found.childCode} references={images} selectionBusy={preparing||pendingPhotos>0} photoSession={photos} onFrozen={()=>setFrozen(true)} user={user} onBusy={onBusy}/>
   <div className="space-y-2 rounded border border-amber-300 p-3">
    <p className="font-semibold text-sm">Retomar Meta Description do cadastro confirmado</p>
    <p className="text-xs">Informe novamente o texto SEO revisado. Este campo não utiliza automaticamente os dados de outro cadastro. Consultar e preparar não enviam alterações à Magazord.</p>
    <label className="block text-sm">Meta Description revisada
     <textarea value={seoDraft} maxLength={160} onChange={event=>setSeoDraft(event.target.value)}
       aria-label="Meta Description revisada para cadastro recuperado"
       className="mt-1 block w-full rounded border p-2" rows={3}/>
    </label>
    <p className="text-xs">{seoDraft.length}/160 caracteres. Confira o texto antes de preservar a revisão.</p>
    <MagazordSeo registrationId={found.registrationId} user={user}
      snapshot={seoText(seoDraft)}/>
   </div>
  </Fragment>}
 </section>;
}
