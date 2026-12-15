import { BIBLIOGRAPHIC_FIELDS, assertBibliographicValues, bibliographicIds, bibliographicPayload, type BibliographicValues, type BookBibliographicCondition } from '../../shared/magazordBibliographicFields';
import type { User } from '../types';
import { seoUuid } from '../../shared/magazordSeo';
import { AUTHOR_TIMEOUTS, validAuthorPutObservation, validBibliographicRead, type AuthorDiagnostic, type AuthorOutcome, type PutObservation } from '../../shared/magazordBibliographicCharacteristics';
import { authorBibliographyInput, type AuthorBibliographyInput } from '../../shared/magazordAuthorBibliography';

interface BibliographicResponse { bibliographic_values?:BibliographicValues;condition?:BookBibliographicCondition;
  confirmationRecorded?:boolean;currentVerification?:'matched'|'divergent'|'inconclusive' }
export interface AuthorPreflight extends BibliographicResponse {
  status: 'prepared'; parentCode:string; childCode:string; characteristicId:5; author:string;
  fingerprint:string; putPayload:{caracteristicas:{caracteristica:number;valor:string}[]};
  contractVerified:true; writeEnabled:false;
}
export type AuthorOperation = (AuthorPreflight
  | {status:'bibliography_missing';parentCode:string;childCode:string;writeEnabled:false}
  | {status:'captured';parentCode:string;childCode:string;author:string;title:string;isbn:string;fingerprint:string;writeEnabled:false}
  | {status:'not_started';writeEnabled:false}
  | {status:'confirmed'|'uncertain';parentCode:string;childCode:string;author:string;attemptId:string|null;
    outcome:AuthorOutcome;reason:string;journalRecorded:boolean;diagnostic:AuthorDiagnostic;
    put:PutObservation|null;fingerprint:string;writeEnabled:false}) & BibliographicResponse;
export async function requestMagazordAuthor(action:'capture'|'prepare'|'send'|'status',
  registrationId:string,user:User,parentCode:string,childCode:string,
  options:{bibliography?:AuthorBibliographyInput;fingerprint?:string;expectedAuthor?:string}={}):Promise<AuthorOperation> {
  if (!seoUuid(registrationId) || !user.active || !seoUuid(user.storeId))
    throw new Error('Cadastro de homologação inválido.');
  if (action==='capture') {
    try {authorBibliographyInput(options.bibliography);}
    catch(error) {
      const code=error instanceof Error?error.message:'';
      const id=/^bibliographic_value_invalid_([0-9]+)$/.exec(code)?.[1];
      const field=BIBLIOGRAPHIC_FIELDS.find(field=>field.id===Number(id));
      throw new Error(field?field.name+': valor inválido. Revise o dado bibliográfico.'
        :'Bibliografia inválida. Revise os valores, o título, o ISBN e a condição NOVO/USADO.');
    }
  }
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
  }); } catch { throw new Error('Comunicação interrompida. Não reenvie a gravação; consulte a confirmação bibliográfica.'); }
  let v:any; try {v=await response.json();} catch {throw new Error('Resposta bibliográfica inválida. Não reenvie a gravação.');}
  if (!response.ok) {
    const messages:Record<string,string>={
      historical_author_blocked:'Este produto histórico está bloqueado permanentemente para novas tentativas bibliográficas.',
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
    const fieldError=/^bibliographic_(catalog_invalid|category_invalid|value_invalid)_([0-9]+)$/.exec(v?.code || '');
    const field=fieldError?BIBLIOGRAPHIC_FIELDS.find(field=>field.id===Number(fieldError[2])):undefined;
    if(field)throw new Error(field.name+': '+(fieldError![1]==='catalog_invalid'?'ID, nome, tipo Texto ou situação ativa não confirmados.'
      :fieldError![1]==='category_invalid'?'vínculo com a categoria não confirmado.':'valor bibliográfico inválido.'));
    if(v?.code==='bibliographic_commercial_ean_mismatch')throw new Error('EAN comercial incompatível com a condição ou com o EAN13 revisado.');
    throw new Error(messages[v?.code] || 'Operação bibliográfica não confirmada. Não reenvie a gravação.');
  }
  const invalid=()=>new Error('Diagnóstico bibliográfico inesperado. Não reenvie a gravação.');
  if (v?.writeEnabled!==false) throw invalid();
  if (v.status==='not_started') return v;
  if (v.parentCode!==parentCode || v.childCode!==childCode) throw invalid();
  if (v.status==='bibliography_missing') return v;
  if (options.expectedAuthor!==undefined && v.author!==options.expectedAuthor) throw invalid();
  if (typeof v.author!=='string' || !v.bibliographic_values && !v.author.trim() || v.author.length>250
    || !/^[a-f0-9]{64}$/.test(v.fingerprint || '')) throw invalid();
  if (action==='send' && v.fingerprint!==options.fingerprint) throw invalid();
  if(v.bibliographic_values!==undefined) {
    assertBibliographicValues(v.bibliographic_values,v.condition);
    if(v.author!==(v.bibliographic_values['5'] || ''))throw invalid();
  }
  if (v.status==='captured') {
    authorBibliographyInput({title:v.title,isbn:v.isbn,author:v.author,
      ...(v.bibliographic_values?{condition:v.condition,bibliographic_values:v.bibliographic_values}:{})}); return v;
  }
  if (v.status==='prepared') {
    const expected=bibliographicPayload(v.bibliographic_values || {'5':v.author});
    if(v.characteristicId!==5||v.contractVerified!==true||JSON.stringify(v.putPayload)!==JSON.stringify(expected))throw invalid();
    return v;
  }
  if (!['confirmed','uncertain'].includes(v.status) || typeof v.journalRecorded!=='boolean'
    || !(v.attemptId===null || seoUuid(v.attemptId)) || typeof v.reason!=='string' || v.reason.length>80
    || !['put_rejected','accepted_pending_get','accepted_value_confirmed','indeterminate','value_found_unproven'].includes(v.outcome)
    || v.put!==null && !validAuthorPutObservation(v.put)) throw invalid();
  if (v.confirmationRecorded!==undefined || v.currentVerification!==undefined) {
    if (typeof v.confirmationRecorded!=='boolean' || !['matched','divergent','inconclusive'].includes(v.currentVerification)
      || v.confirmationRecorded && (v.put?.kind!=='accepted' || !seoUuid(v.attemptId))
      || (v.status==='confirmed')!==(v.confirmationRecorded && v.currentVerification==='matched')) throw invalid();
  }
  const reads=[v.diagnostic?.parent,v.diagnostic?.child];
  if(v.bibliographic_values && (reads.some(r=>!r||!validBibliographicRead(r,v.bibliographic_values))
    || v.put!==null && JSON.stringify(v.put.expectedIds)!==JSON.stringify(bibliographicIds(v.bibliographic_values))))throw invalid();
  if (reads.some(r=>!r || typeof r.author5Found!=='boolean' || typeof r.author5ValueMatches!=='boolean'
    || !['array','object','other','unavailable'].includes(r.dataShape)
    || !(r.http===null || Number.isInteger(r.http) && r.http>=100 && r.http<=599)
    || !(r.characteristicCount===null || Number.isSafeInteger(r.characteristicCount) && r.characteristicCount>=0))
    || (v.status==='confirmed')!==(v.outcome==='accepted_value_confirmed')
    || v.status==='confirmed' && (v.put?.kind!=='accepted' || !reads.every(r=>r.allValuesMatch ?? r.author5ValueMatches))) throw invalid();
  return v;
}
