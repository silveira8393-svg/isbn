import { SEO_HOMOLOGATION, captureSeo, seoId } from '../shared/magazordSeo.js';

/** Temporary, opt-in schema evidence for one existing homologation product. Never authorizes a write. */
export function seoSchemaDiagnosticEnabled(env:NodeJS.ProcessEnv,code:string,channel:number):boolean {
  return env.MAGAZORD_SEO_SCHEMA_DIAGNOSTIC==='LVP027'
    &&env.VERCEL_ENV==='preview'&&['feature/magazord-homologacao-etapa3','investigacao/magazord-caracteristicas'].includes(env.VERCEL_GIT_COMMIT_REF || '')
    &&env.MAGAZORD_BASE_URL?.replace(/\/$/,'')===SEO_HOMOLOGATION
    &&code==='9788535929881'&&channel===1;
}
function field(value:unknown,present:boolean,expected?:string|number) {
  return {present,type:!present?'absent':value===null?'null':Array.isArray(value)?'array':typeof value,
    ...(expected===undefined?{}:{matchesExpected:present&&value===expected,
      canonicalNumericStringMatches:present&&typeof expected==='number'&&typeof value==='string'
        &&/^[1-9][0-9]*$/.test(value)&&value===String(expected)})};
}
export function seoSchemaFields(value:unknown,channel:number,code:string,id?:number) {
  const item=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
  const fields:Record<string,ReturnType<typeof field>>={};
  for(const name of ['id','id_loja','idLoja','lojaId','loja','codigoDerivacao','codigo_derivacao','metaDescription']){
    const expected=name==='id'?id:['id_loja','idLoja','lojaId'].includes(name)?channel
      :['codigoDerivacao','codigo_derivacao'].includes(name)?code:undefined;
    fields[name]=field(item[name],Object.hasOwn(item,name),expected);
  }
  const loja=item.loja;
  if(loja&&typeof loja==='object'&&!Array.isArray(loja))
    fields['loja.id']=field((loja as Record<string,unknown>).id,Object.hasOwn(loja,'id'),channel);
  return {fields,metaDescriptionKind:captureSeo(item).kind,idIsPositiveInteger:seoId(item.id)};
}
export function reportSeoSchemaDiagnostic(diagnostic:object) {
  // All callers construct this from bounded field facts; never pass raw responses, values or errors.
  console.warn('[SEO SCHEMA DIAG]',diagnostic);
}
