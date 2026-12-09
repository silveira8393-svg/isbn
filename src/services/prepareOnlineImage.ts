import type { User } from '../types';
/** Read-only acquisition, never an upload or journal intent. */
export async function readOnlineImage(reference: string, user: User, signal: AbortSignal): Promise<Blob> {
  if (!user.active) throw new Error('Preparação disponível somente na homologação autenticada.');
  const {supabase}=await import('../lib/supabase');
  const {data,error}=await supabase.auth.getSession(); signal.throwIfAborted();
  if(error || data.session?.user.id!==user.id || !data.session.access_token)throw new Error('Entre novamente para preparar a imagem.');
  const bounded=AbortSignal.any([signal,AbortSignal.timeout(15000)]);
  const response=await fetch('/api/magazord/price?media=1',{method:'POST',redirect:'error',credentials:'same-origin',cache:'no-store',signal:bounded,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token,'x-isbn-store-id':user.storeId},
    body:JSON.stringify({action:'source',reference})});
  const mime=response.headers.get('content-type')?.split(';')[0];
  if(!response.ok || !mime || !['image/jpeg','image/png','image/webp'].includes(mime) || !response.body){void response.body?.cancel();throw new Error('Não foi possível obter a imagem por leitura autorizada. Remova ou substitua a imagem.');}
  const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;
  const cancel=()=>{void reader.cancel();};bounded.addEventListener('abort',cancel,{once:true});
  try{while(true){bounded.throwIfAborted();const {value,done}=await reader.read();bounded.throwIfAborted();if(done)break;size+=value.byteLength;
    if(size>5*1024*1024)throw new Error('Imagem online acima do limite seguro de 5 MiB.');parts.push(value);}}
  finally{bounded.removeEventListener('abort',cancel);void reader.cancel();reader.releaseLock();}
  if(!size)throw new Error('Imagem online vazia.');
  return new Blob(parts as BlobPart[],{type:mime});
}
