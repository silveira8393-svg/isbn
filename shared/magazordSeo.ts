/** Stage 2.2: local review contract. These limits are defensive, not Magazord limits. */
export const SEO_HOMOLOGATION = 'https://homologacaosilveiralab.painel.magazord.com.br/api';
export const seoUuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export const seoId = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
export const seoCode = (v: unknown): v is string => typeof v === 'string' && /^[\p{L}\p{N}][\p{L}\p{N}._ -]{0,24}$/u.test(v) && v.trim() === v;
export type SeoText = { kind: 'absent' | 'null' | 'empty' | 'invalid' } | { kind: 'text'; value: string };
export function seoText(value: unknown, present = value !== undefined): SeoText {
  if (!present) return { kind: 'absent' };
  if (value === null) return { kind: 'null' };
  if (value === '') return { kind: 'empty' };
  if (typeof value !== 'string' || !value.trim() || value.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return { kind: 'invalid' };
  return { kind: 'text', value }; // Preserve the operator's exact text; never trim/truncate it.
}
export function captureSeo(source: { metaDescription?: unknown }): SeoText {
  return seoText(source.metaDescription, Object.hasOwn(source, 'metaDescription'));
}
export interface SeoPage { id: number; storeId: number; metaDescription: SeoText; preserved?: Record<string, unknown> }
export type SeoPageIssue = 'page_not_object'|'page_id_invalid'|'page_store_mismatch'|'meta_description_invalid';
export interface SeoDiagnostic {
  phase:'lookup'|'prepare_lookup'|'read'|'prepare_detail'|'prepare_compare';
  reason:'http_error'|'content_type_invalid'|'json_invalid'|'timeout'|'network_error'|'unexpected_response'|'candidate_not_unique'|'meta_description_mismatch';
  httpStatus:number|null;
  dataShape?:'object'|'array'|'other';
  pageIssue?:SeoPageIssue|'page_id_mismatch';
  listMetaKind?:SeoText['kind'];detailMetaKind?:SeoText['kind'];
}
export interface SeoLookup { diagnostic?:SeoDiagnostic; status: 'not_found' | 'single_candidate' | 'multiple_candidates' | 'inconclusive'; pages: SeoPage[] }
const object = (v: any) => v && typeof v === 'object' && !Array.isArray(v);
export function seoPageIssue(item:any,storeId:number,detail=false):SeoPageIssue|undefined {
  if(!object(item))return 'page_not_object';
  if(!seoId(item.id))return 'page_id_invalid';
  // Listing requires its direct channel. Detail may use the evidenced loja.id shape.
  // Every supplied identity must agree; never coerce strings or ignore conflicts.
  const direct=Object.hasOwn(item,'id_loja'), nested=Object.hasOwn(item,'loja');
  if ((!direct && !detail) || (!direct && !nested)
    || direct && (!seoId(item.id_loja) || item.id_loja!==storeId)
    || detail && nested && (!object(item.loja) || !seoId(item.loja.id) || item.loja.id!==storeId))
    return 'page_store_mismatch';
  if(captureSeo(item).kind==='invalid')return 'meta_description_invalid';
}
export function seoPage(item: any, storeId: number, detail=false): SeoPage | undefined {
  if (seoPageIssue(item,storeId,detail)) return;
  const metaDescription = captureSeo(item);
  if (metaDescription.kind === 'invalid') return;
  const preserved = Object.fromEntries(['titleSeo', 'metaKeywords', 'title', 'url_pagina', 'conteudoEspecifico', 'relacionamento', 'opcoes']
    .filter(key => Object.hasOwn(item, key)).map(key => [key, item[key]]));
  return { id: item.id, storeId, metaDescription, preserved };
}
/** Reuses the previous Preview's filtered, bounded discovery; partial results are inconclusive. */
export function seoPages(body: any, storeId: number): SeoLookup {
  const inconclusive: SeoLookup = { status: 'inconclusive', pages: [] }, d = body?.data;
  if (body?.status !== 'success' || !object(d) || !Array.isArray(d.items) || d.items.length > 25
    || d.page !== 1 || d.limit !== 25 || d.has_more !== false || !Number.isSafeInteger(d.total)
    || d.total !== d.items.length || d.total_pages !== (d.total ? 1 : 0) && !(d.total === 0 && d.total_pages === 1)) return inconclusive;
  const pages = d.items.map((item: unknown) => seoPage(item, storeId));
  if (pages.some((p: SeoPage | undefined) => !p) || new Set(pages.map((p: SeoPage) => p?.id)).size !== pages.length) return inconclusive;
  return { status: pages.length === 0 ? 'not_found' : pages.length === 1 ? 'single_candidate' : 'multiple_candidates', pages };
}
export function sameSeo(a: SeoText, b: SeoText): boolean {
  return a.kind === b.kind && (a.kind !== 'text' || b.kind === 'text' && a.value === b.value);
}
/** Endpoint-only absence representations are compatible before writing, never confirmation. */
export function sameSeoBefore(a: SeoText, b: SeoText): boolean {
  return sameSeo(a,b) || a.kind==='absent' && b.kind==='null' || a.kind==='null' && b.kind==='absent';
}
export function sameSeoFields(a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined): boolean {
  const canonical = (v: any): any => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
  return a !== undefined && b !== undefined && JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
export interface SeoSnapshot { desired: SeoText & { kind: 'text' }; before: SeoText; writeEnabled: false; preserved?: Record<string, unknown> }
export type SeoStage = 'prepared' | 'attempt_started' | 'reconciling' | 'uncertain' | 'confirmed';
export interface SeoResponse {
  diagnostic?:SeoDiagnostic;
  status: SeoLookup['status'] | SeoStage | 'not_started'; writeEnabled: boolean;
  pages?: SeoPage[]; snapshot?: SeoSnapshot; operationId?: string; observed?: 'matches' | 'divergent' | 'inconclusive';
  fingerprint?: string; pageId?: number; channelId?: number; childCode?: string;
}
