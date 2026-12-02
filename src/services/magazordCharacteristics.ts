import type { User } from '../types';
import { seoUuid } from '../../shared/magazordSeo';
import { AUTHOR_TIMEOUTS, validAuthorPutObservation, type AuthorDiagnostic, type AuthorOutcome, type PutObservation } from '../../shared/magazordBibliographicCharacteristics';
import { authorBibliographyInput, type AuthorBibliographyInput } from '../../shared/magazordAuthorBibliography';

export interface AuthorPreflight {
  status: 'prepared'; parentCode:string; childCode:string; characteristicId:5; author:string;
  fingerprint:string; putPayload:{caracteristicas:[{caracteristica:5;valor:string}]};
  contractVerified:true; writeEnabled:false;
}
export type AuthorOperation = AuthorPreflight
  | {status:'bibliography_missing';parentCode:string;childCode:string;writeEnabled:false}
  | {status:'captured';parentCode:string;childCode:string;author:string;title:string;isbn:string;fingerprint:string;writeEnabled:false}
  | {status:'not_started';writeEnabled:false}
  | {status:'confirmed'|'uncertain';parentCode:string;childCode:string;author:string;attemptId:string|null;
    outcome:AuthorOutcome;reason:string;journalRecorded:boolean;diagnostic:AuthorDiagnostic;
    put:PutObservation|null;fingerprint:string;writeEnabled:false};
export async function requestMagazordAuthor(action:'capture'|'prepare'|'send'|'status',
  registrationId:string,user:User,parentCode:string,childCode:string,
  options:{bibliography?:AuthorBibliographyInput;fingerprint?:string;expectedAuthor?:string}={}):Promise<AuthorOperation> {
  if (!seoUuid(registrationId) || !user.active || !seoUuid(user.storeId))
    throw new Error('Cadastro de homologação inválido.');
  if (action==='capture') authorBibliographyInput(options.bibliography);
  if (action==='send' && !/^[a-f0-9]{64}$/.test(options.fingerprint || ''))
    throw new Error('Valide os dados bibliográficos antes de confirmar a gravação.');
  const {supabase}=await import('../lib/supabase');
  const {data,error}=await supabase.auth.getSession();
  if (error || data.session?.user.id!==user.id || !data.session.access_token)
    throw new Error('Entre novamente para revisar as características.');
  let response:Response;
  try { response=await fetch('/api/magazord/price?characteristic=1',{
    method:'POST',redirect:'error',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(AUTHOR_TIMEOUTS.client),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token,'x-isbn-store-id':user.storeId},
    body:JSON.stringify({action,registrationId,...(action==='send'?{confirm:true,fingerprint:options.fingerprint}
      :action==='capture'?{confirm:true,bibliography:options.bibliography}:{})}),
  }); } catch { throw new Error('Comunicação interrompida. Não reenvie a gravação; consulte a confirmação do Autor.'); }
  let v:any; try {v=await response.json();} catch {throw new Error('Resposta bibliográfica inválida. Não reenvie a gravação.');}
  if (!response.ok) {
    const messages:Record<string,string>={
      historical_author_blocked:'Este produto histórico está bloqueado permanentemente para novas tentativas de Autor.',
      author_bibliography_integrity:'A integridade ou o vínculo da bibliografia mudou. Não envie a gravação.',
      author_bibliography_immutable:'Já existe bibliografia preservada diferente. Não é permitido substituí-la.',
      author_product_identity_mismatch:'Título, ISBN ou vínculo Pai/Filho não corresponde ao produto verificado.',
      author_category_incompatible:'Autor não foi confirmado como compatível com a categoria do produto.',
      author_category_inconclusive:'Não foi possível verificar a categoria do produto com segurança.',
      author_already_attempted:'Uma tentativa já foi reservada. Não reenvie a gravação.',
      author_journal_unavailable:'Persistência indisponível. Preserve a operação e não reenvie.',
      author_diagnostics_unavailable:'Diagnóstico persistente indisponível. Não reenvie a operação.',
      existing_characteristics_require_preservation_review:'Há características existentes. A gravação está bloqueada para preservá-las.',
      author_characteristic_unverified:'A característica Autor ID 5, Texto, não foi confirmada.',
      author_insufficient_time:'Prazo insuficiente para iniciar com segurança.',
      registration_not_verified:'Cadastro não confirmado nesta loja e para este usuário.',
    };
    throw new Error(messages[v?.code] || 'Operação bibliográfica não confirmada. Não reenvie a gravação.');
  }
  const invalid=()=>new Error('Diagnóstico bibliográfico inesperado. Não reenvie a gravação.');
  if (v?.writeEnabled!==false) throw invalid();
  if (v.status==='not_started') return v;
  if (v.parentCode!==parentCode || v.childCode!==childCode) throw invalid();
  if (v.status==='bibliography_missing') return v;
  if (options.expectedAuthor!==undefined && v.author!==options.expectedAuthor) throw invalid();
  if (typeof v.author!=='string' || !v.author.trim() || v.author.length>250
    || !/^[a-f0-9]{64}$/.test(v.fingerprint || '')) throw invalid();
  if (action==='send' && v.fingerprint!==options.fingerprint) throw invalid();
  if (v.status==='captured') {
    authorBibliographyInput({title:v.title,isbn:v.isbn,author:v.author}); return v;
  }
  if (v.status==='prepared') {
    if (v.characteristicId!==5 || v.contractVerified!==true || v.putPayload?.caracteristicas?.length!==1
      || v.putPayload.caracteristicas[0]?.caracteristica!==5 || v.putPayload.caracteristicas[0]?.valor!==v.author) throw invalid();
    return v;
  }
  if (!['confirmed','uncertain'].includes(v.status) || typeof v.journalRecorded!=='boolean'
    || !(v.attemptId===null || seoUuid(v.attemptId)) || typeof v.reason!=='string' || v.reason.length>80
    || !['put_rejected','accepted_pending_get','accepted_value_confirmed','indeterminate','value_found_unproven'].includes(v.outcome)
    || v.put!==null && !validAuthorPutObservation(v.put)) throw invalid();
  const reads=[v.diagnostic?.parent,v.diagnostic?.child];
  if (reads.some(r=>!r || typeof r.author5Found!=='boolean' || typeof r.author5ValueMatches!=='boolean'
    || !['array','object','other','unavailable'].includes(r.dataShape)
    || !(r.http===null || Number.isInteger(r.http) && r.http>=100 && r.http<=599)
    || !(r.characteristicCount===null || Number.isSafeInteger(r.characteristicCount) && r.characteristicCount>=0))
    || (v.status==='confirmed')!==(v.outcome==='accepted_value_confirmed')
    || v.status==='confirmed' && (v.put?.kind!=='accepted' || !reads.every(r=>r.author5ValueMatches))) throw invalid();
  return v;
}
