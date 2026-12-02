import { BIBLIOGRAPHIC_FIELDS, bibliographicIds, bibliographicPayload, type BibliographicValues } from './magazordBibliographicFields.js';
import { authorCode, historicalAuthorTarget } from './magazordAuthorBibliography.js';
/**
 * Magazord official contract:
 * PUT /v2/site/produto/:codigoProduto/caracteristica
 * { caracteristicas: [{ caracteristica: <numeric id>, valor: <typed value> }] }
 *
 * Only builds a draft. It does not make HTTP requests or enable writes.
 * Source: https://docs.api.magazord.com.br/api/put-produto-x-caracteristicas/
 */
export interface AuthorCharacteristicDraft {
  parentCode: string;
  childCode: string;
  body: { caracteristicas: [{ caracteristica: 5; valor: string }] };
  contractVerified: true;
  requiresExplicitWriteAuthorization: true;
}

const cleanText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 250 &&
  value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);

export function prepareAuthorCharacteristic(input: {
  parentCode: string;
  childCode: string;
  author: string;
  catalogResponse: unknown;
  productResponse: unknown;
}): AuthorCharacteristicDraft {
  if (!authorCode(input.parentCode) || !authorCode(input.childCode)
    || input.parentCode.toLowerCase() === input.childCode.toLowerCase()
    || historicalAuthorTarget(input.parentCode,input.childCode) || !cleanText(input.author))
    throw new Error('invalid_author_pilot_target');

  const catalog = input.catalogResponse as any;
  const product = input.productResponse as any;
  if (catalog?.status !== 'success' || product?.status !== 'success' ||
    !Array.isArray(catalog?.data?.items) || !Array.isArray(product?.data) ||
    catalog.data.has_more !== false)
    throw new Error('inconclusive_characteristic_read');

  const author = catalog.data.items.filter((item: any) =>
    item?.codigo === 5 && item?.nome === 'Autor' && item?.tipo === 3 &&
    item?.tipoDescricao === 'Texto' && item?.ativo === true);
  if (author.length !== 1)
    throw new Error('author_characteristic_unverified');

  // PUT may indirectly update relationships: avoid rewriting unknown existing data.
  if (product.data.length !== 0)
    throw new Error('existing_characteristics_require_preservation_review');

  return {
    parentCode: input.parentCode as AuthorCharacteristicDraft['parentCode'],
    childCode: input.childCode as AuthorCharacteristicDraft['childCode'],
    body: { caracteristicas: [{ caracteristica: 5, valor: input.author }] },
    contractVerified: true,
    requiresExplicitWriteAuthorization: true,
  };
}

/**
 * HTTP 201 is not enough: the Magazord response includes per-field errors.
 * Do not trust this for final confirmation; read both parent and child with the same strict validator.
 */
export function inspectAuthorPutResponse(body: unknown, httpStatus: number): 'accepted' | 'inconclusive' {
  return analyzeAuthorPut(body, httpStatus).kind === 'accepted' ? 'accepted' : 'inconclusive';
}

/** Exactly one ID 5, with the same schema and value in every confirmation path. */
export function confirmAuthorAfterGet(body: unknown, expectedValue: string): boolean {
  const response = body as any;
  if (!cleanText(expectedValue) || response?.status !== 'success' || !Array.isArray(response.data)) return false;
  const authors = response.data.filter((item: any) => item?.codigo === 5);
  return authors.length === 1 && authors[0]?.tipo === 3 && authors[0]?.tipoDescricao === 'Texto'
    && authors[0]?.valor === expectedValue;
}

export const AUTHOR_TIMEOUTS = Object.freeze({
  client: 32000, server: 28000, put: 4500, read: 3500, journal: 2000,
  // Reserve + start event + PUT + result event + parallel GETs + observation event, plus margin.
  minimumSendBudget: 16500,
});
export type PutObservation = {
  kind: 'accepted' | 'rejected' | 'indeterminate';
  http: number | null;
  json: 'valid' | 'invalid' | 'not_json' | 'unavailable';
  updatedIds: number[];
  errorsPresent: boolean | null;
  reason: string;
  expectedIds?:number[];
  responseSummary?: {root:'object'|'array'|'other';status:'success'|'other'|'missing';
    updatedCount:number|null;errorCount:number|null};
};
export type AuthorRead = {
  http: number | null;
  dataShape: 'array' | 'object' | 'other' | 'unavailable';
  characteristicCount: number | null;
  fields?:{id:number;found:boolean;valueMatches:boolean}[];
  allValuesMatch?:boolean;
  author5Found: boolean;
  author5ValueMatches: boolean;
  reason: 'matched' | 'absent' | 'divergent_or_invalid' | 'invalid_response' | 'http_rejected' | 'timeout' | 'network_error';
};
export type AuthorDiagnostic = { parent: AuthorRead; child: AuthorRead };
export type AuthorOutcome = 'put_rejected' | 'accepted_pending_get' | 'accepted_value_confirmed'
  | 'indeterminate' | 'value_found_unproven';

export function analyzeAuthorPut(body: unknown, http: number,
  json: PutObservation['json'] = 'valid', expectedIds?:number[]): PutObservation {
  const response = body as any;
  const updatedIds = Array.isArray(response?.data?.caracteristicasAtualizadas)
    ? response.data.caracteristicasAtualizadas.filter((id: unknown) =>
      Number.isSafeInteger(id) && Number(id) > 0).slice(0, 16) : [];
  const errorsPresent = Array.isArray(response?.data?.erros) ? response.data.erros.length > 0 : null;
  const accepted = http === 201 && json === 'valid' && response?.status === 'success'
    && Array.isArray(response?.data?.caracteristicasAtualizadas)
    && response.data.caracteristicasAtualizadas.length === (expectedIds || [5]).length
    && [...updatedIds].sort((a,b)=>a-b).join(',') === (expectedIds || [5]).join(',') && errorsPresent === false;
  const rejected = http >= 400 && http < 500 || http === 201 && json === 'valid' && errorsPresent === true;
  return {
    kind: accepted ? 'accepted' : rejected ? 'rejected' : 'indeterminate',
    http, json, updatedIds, errorsPresent, ...(expectedIds?{expectedIds}:{}),
    ...(json==='valid'?{responseSummary:{
      root:Array.isArray(body)?'array' as const:body&&typeof body==='object'?'object' as const:'other' as const,
      status:response?.status==='success'?'success' as const:response?.status===undefined?'missing' as const:'other' as const,
      updatedCount:Array.isArray(response?.data?.caracteristicasAtualizadas)?response.data.caracteristicasAtualizadas.length:null,
      errorCount:Array.isArray(response?.data?.erros)?response.data.erros.length:null,
    }}:{}),
    reason: accepted ? 'accepted_contract' : http >= 400 && http < 500 ? 'http_rejected'
      : rejected ? 'individual_errors' : 'unexpected_response',
  };
}

export function inspectAuthorRead(body: unknown, http: number, expectedValue: string): AuthorRead {
  const response = body as any;
  const data = response?.data;
  const valid = http === 200 && response?.status === 'success' && Array.isArray(data);
  const found = valid && data.filter((item: any) => item?.codigo === 5).length === 1;
  const matched = valid && confirmAuthorAfterGet(body, expectedValue);
  return {
    http, dataShape: Array.isArray(data) ? 'array' : data && typeof data === 'object' ? 'object' : 'other',
    characteristicCount: valid ? data.length : null,
    author5Found: !!found, author5ValueMatches: !!matched,
    reason: http !== 200 ? 'http_rejected' : !valid ? 'invalid_response' : matched ? 'matched'
      : valid && !data.some((item: any) => item?.codigo === 5) ? 'absent' : 'divergent_or_invalid',
  };
}

/** Presence is evidence of current state, never proof of the source of a later manual change. */
export function classifyAuthor(put: PutObservation | undefined, reads: AuthorDiagnostic, immediate: boolean):
  { outcome: AuthorOutcome; reason: string } {
  const parent = reads.parent.allValuesMatch ?? reads.parent.author5ValueMatches,
    child = reads.child.allValuesMatch ?? reads.child.author5ValueMatches;
  if (!immediate && (parent || child)) return { outcome: 'value_found_unproven', reason: 'later_presence_not_attributable' };
  if (put?.kind === 'rejected') return { outcome: 'put_rejected', reason: put.reason };
  if (put?.kind === 'accepted') return {
    outcome: parent && child && immediate ? 'accepted_value_confirmed' : 'accepted_pending_get',
    reason: parent && child ? 'accepted_and_both_reads_match' : parent ? 'parent_only'
      : child ? 'child_only' : 'get_not_confirmed',
  };
  return { outcome: 'indeterminate', reason: put?.reason || 'historical_put_evidence_missing' };
}

export function validAuthorPutObservation(value: unknown): value is PutObservation {
  const p = value as PutObservation;
  return !!p && ['accepted', 'rejected', 'indeterminate'].includes(p.kind)
    && (p.http === null || Number.isInteger(p.http) && p.http >= 100 && p.http <= 599)
    && ['valid', 'invalid', 'not_json', 'unavailable'].includes(p.json)
    && Array.isArray(p.updatedIds) && p.updatedIds.length <= 16
    && p.updatedIds.every(id => Number.isSafeInteger(id) && id > 0)
    && (p.errorsPresent === null || typeof p.errorsPresent === 'boolean')
    && ['accepted_contract', 'http_rejected', 'individual_errors', 'unexpected_response',
      'not_sent_cancelled_or_budget', 'timeout', 'network_error', 'invalid_json'].includes(p.reason)
    && (p.expectedIds===undefined || Array.isArray(p.expectedIds) && p.expectedIds.length>0 && p.expectedIds.length<=9
      && p.expectedIds.every((id,i)=>Number.isInteger(id)&&id>=5&&id<=13&&(i===0||id>p.expectedIds![i-1])))
    && (p.responseSummary===undefined || !!p.responseSummary
      && Object.keys(p.responseSummary).sort().join(',')==='errorCount,root,status,updatedCount'
      && ['object','array','other'].includes(p.responseSummary.root)
      && ['success','other','missing'].includes(p.responseSummary.status)
      && [p.responseSummary.updatedCount,p.responseSummary.errorCount].every(n=>n===null||Number.isSafeInteger(n)&&n>=0))
    && (p.kind === 'accepted' ? p.http === 201 && p.json === 'valid'
      && [...p.updatedIds].sort((a,b)=>a-b).join(',') === (p.expectedIds || [5]).join(',') && p.errorsPresent === false && p.reason === 'accepted_contract'
      : p.kind === 'rejected' ? p.reason === 'http_rejected' && p.http !== null && p.http >= 400 && p.http < 500
        || p.reason === 'individual_errors' && p.http === 201 && p.json === 'valid' && p.errorsPresent === true
      : ['unexpected_response','not_sent_cancelled_or_budget','timeout','network_error','invalid_json'].includes(p.reason));
}


export function prepareBibliographicCharacteristics(input:{
  parentCode:string;childCode:string;values:BibliographicValues;categoryId:number|null;
  catalogResponse:unknown;productResponse:unknown;
}) {
  const catalog=input.catalogResponse as any, product=input.productResponse as any;
  if(!authorCode(input.parentCode)||!authorCode(input.childCode)||historicalAuthorTarget(input.parentCode,input.childCode))
    throw new Error('invalid_author_pilot_target');
  if(catalog?.status!=='success'||!Array.isArray(catalog.data?.items)||catalog.data.has_more!==false
    ||product?.status!=='success'||!Array.isArray(product.data))throw new Error('inconclusive_characteristic_read');
  for(const field of BIBLIOGRAPHIC_FIELDS){
    const items=catalog.data.items.filter((item:any)=>item?.codigo===field.id);
    const item=items[0];
    if(items.length!==1||item.nome!==field.name||item.tipo!==3||item.tipoDescricao!=='Texto'||item.ativo!==true)
      throw new Error('bibliographic_catalog_invalid_'+field.id);
    if(item.categorias!==undefined && (!Array.isArray(item.categorias)
      || !item.categorias.every((id:unknown)=>Number.isSafeInteger(id)&&Number(id)>0)
      || input.categoryId===null || !item.categorias.includes(input.categoryId)))
      throw new Error('bibliographic_category_invalid_'+field.id);
  }
  // Fail closed for any existing value: the API has no documented atomic compare-and-swap.
  if(product.data.length)throw new Error('existing_characteristics_require_preservation_review');
  return {body:bibliographicPayload(input.values),contractVerified:true as const};
}
export function inspectBibliographicRead(body:unknown,http:number,values:BibliographicValues):AuthorRead {
  const read=inspectAuthorRead(body,http,values['5'] || '');
  const data=(body as any)?.data;
  const valid=http===200&&(body as any)?.status==='success'&&Array.isArray(data);
  const fields=bibliographicIds(values).map(id=>{
    const items=valid?data.filter((item:any)=>item?.codigo===id):[];
    return {id,found:items.length===1,valueMatches:items.length===1&&items[0].tipo===3
      &&items[0].tipoDescricao==='Texto'&&items[0].valor===values[String(id)]};
  });
  const allValuesMatch=fields.every(field=>field.valueMatches);
  return {...read,author5Found:fields.find(field=>field.id===5)?.found || false,
    author5ValueMatches:fields.find(field=>field.id===5)?.valueMatches || false,fields,allValuesMatch,reason:!valid?read.reason:allValuesMatch?'matched'
    :fields.every(field=>!field.found)?'absent':'divergent_or_invalid'};
}
export function validBibliographicRead(read:AuthorRead,values:BibliographicValues):boolean {
  const ids=bibliographicIds(values);
  return Array.isArray(read.fields) && read.fields.length===ids.length
    && read.fields.every((field,i)=>field.id===ids[i]&&typeof field.found==='boolean'
      &&typeof field.valueMatches==='boolean'&&(!field.valueMatches||field.found&&read.http===200&&read.dataShape==='array'))
    && read.allValuesMatch===read.fields.every(field=>field.valueMatches)
    && read.author5Found===(read.fields.find(field=>field.id===5)?.found || false)
    && read.author5ValueMatches===(read.fields.find(field=>field.id===5)?.valueMatches || false)
    && (!read.allValuesMatch || read.reason==='matched' && Number(read.characteristicCount)>=ids.length);
}
