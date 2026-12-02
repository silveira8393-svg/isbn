import { canonicalBookIsbn } from '../src/utils/isbn.js';
import type { RegistrationDraft } from '../src/types.js';

/** Contract restricted by the server to Silveira Lab Preview; never a production ID mapping. */
export const BIBLIOGRAPHIC_FIELDS = [
  {id:5,name:'Autor'}, {id:6,name:'Editora'}, {id:7,name:'Ano'},
  {id:8,name:'Idioma'}, {id:9,name:'Páginas'}, {id:10,name:'Formato'},
  {id:11,name:'ISBN'}, {id:12,name:'EAN13'}, {id:13,name:'Edição'},
] as const;
export type BibliographicValues = Record<string,string>;
export type BookBibliographicCondition = 'novo'|'usado';
export const bibliographicIds = (values:BibliographicValues) => Object.keys(values).map(Number).sort((a,b)=>a-b);
export function validEan13(value:string):boolean {
  return /^[0-9]{13}$/.test(value) && value!=='0000000000000'
    && [...value].reduce((sum,digit,i)=>sum+Number(digit)*(i%2?3:1),0)%10===0;
}
export function assertBibliographicValues(values:unknown,condition:unknown):asserts values is BibliographicValues {
  if (!['novo','usado'].includes(String(condition)) || !values || typeof values!=='object' || Array.isArray(values)
    || !Object.keys(values).length || Object.keys(values).length>9) throw new Error('invalid_bibliographic_values');
  for(const [id,value] of Object.entries(values)) {
    if (!BIBLIOGRAPHIC_FIELDS.some(field=>String(field.id)===id) || typeof value!=='string'
      || !value.trim() || value!==value.trim() || value.length>250 || /[\u0000-\u001f\u007f]/.test(value))
      throw new Error('invalid_bibliographic_values');
    if (id==='7' && !/^[12][0-9]{3}$/.test(value)
      || id==='9' && (!/^[1-9][0-9]{0,5}$/.test(value) || Number(value)>100000)
      || id==='11' && canonicalBookIsbn(value)!==value
      || id==='12' && (condition!=='novo' || !validEan13(value)))
      throw new Error('bibliographic_value_invalid_'+id);
  }
  const v=values as BibliographicValues;
  if (v['11'] && v['12'] && v['11']!==v['12']) throw new Error('bibliographic_value_invalid_12');
}
export function bibliographicPayload(values:BibliographicValues) {
  return {caracteristicas:bibliographicIds(values).map(id=>({caracteristica:id,valor:values[String(id)]}))};
}
/** Form seed only: validation happens on explicit capture, not on commercial product creation. */
export function captureBibliographicDraft(draft:Partial<RegistrationDraft>) {
  const values:BibliographicValues={};
  const rawIsbn=draft.isbn13 || draft.isbn10;
  const fields:Record<string,unknown>={'5':draft.authors?.join('; '),'6':draft.publisher,'7':draft.year,
    '8':draft.language,'9':draft.pageCount,'10':draft.format,
    '11':rawIsbn?(canonicalBookIsbn(rawIsbn) || rawIsbn):undefined,'12':draft.condition==='novo'?draft.ean:undefined,'13':draft.edition};
  for(const [id,value] of Object.entries(fields))
    if(value!==undefined && value!==null && String(value).trim())values[id]=String(value).trim();
  return {title:draft.title?.trim() || '',isbn:values['11'] || '',author:values['5'] || '',
    condition:draft.condition || 'novo',bibliographic_values:values};
}
