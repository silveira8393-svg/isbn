import {useEffect,useState} from 'react';
import type {User} from '../../types';
import type {LocalPhotoSession} from '../../services/localPhotoSession';
import {readOnlineImage} from '../../services/prepareOnlineImage';
import {parseLocalPhotoReference} from '../../../shared/localPhotoTransport';
import {imagePreparationReview} from '../../utils/imagePreparationReview';
/** Preparation is automatic in review, before the existing final confirmation. */
export default function PreparedImagesReview({references,session,user,onReady}:{references:string[];session:LocalPhotoSession;user?:User;onReady:(ready:boolean)=>void}){
 const [state,setState]=useState<{key:string;error?:string;done?:boolean}>({key:''});
 const key=JSON.stringify([references,user?.id,user?.storeId,user?.active,user?.role,user?.environment]);
 useEffect(()=>{const controller=new AbortController();session.pruneSources(references);onReady(false);setState({key});
  const unsubscribe=session.subscribe(()=>{controller.abort();onReady(false);setState({key,error:'A sessão mudou. Retorne à seleção e revise as imagens novamente.'});});
  void(async()=>{for(let i=0;i<references.length;i++){
    try{const reference=references[i];if(parseLocalPhotoReference(reference)){if(!session.get(reference)?.photo)throw new Error('Arquivo preparado indisponível.');}
      else{if(!user)throw new Error('Entre na homologação para preparar a imagem.');await session.prepareReference(reference,signal=>readOnlineImage(reference,user,signal),controller.signal);}
    }catch(error){throw new Error(`Imagem ${i+1}: ${error instanceof Error?error.message:'não foi possível adequar.'} Remova ou substitua esta imagem.`);}
   }
   const hashes=references.map(reference=>session.get(reference)?.photo?.transmittedHash);
   const duplicate=hashes.findIndex((hash,index)=>hashes.indexOf(hash)!==index);
   if(duplicate>=0)throw new Error(`Imagem ${duplicate+1}: bytes preparados idênticos aos da imagem ${hashes.indexOf(hashes[duplicate])+1}. Remova ou substitua esta imagem para evitar upload duplicado.`);
   controller.signal.throwIfAborted();setState({key,done:true});onReady(references.length>0);
  })().catch(error=>{if(!controller.signal.aborted)setState({key,error:error.message});});
  return()=>{controller.abort();unsubscribe();onReady(false);};
 },[key,session,onReady]);
 const rows=imagePreparationReview(references,session),modified=rows.flatMap((row,i)=>row.modified?[i+1]:[]);
 return <div aria-label="Preparação das imagens" className="space-y-2 text-sm">
  {state.key!==key || !state.done&&!state.error ? <p role="status">Verificando e preparando as imagens antes da confirmação...</p>:null}
  {state.error&&<p role="alert">{state.error}</p>}
  {state.key===key&&state.done&&<><p>Imagens verificadas para envio. Os arquivos preparados serão mantidos nesta sessão.</p>
   {modified.length>0&&<p>As imagens {modified.join(', ')} passaram por adequações automáticas para atender aos requisitos de envio à Magazord.</p>}
   <ul>{rows.map(row=><li key={row.label}>{row.label}: {row.modified?row.procedures.join('; ')||'Adequação automática':'Original preservado integralmente'}. {row.before} → {row.after}</li>)}</ul></>}
 </div>;
}
