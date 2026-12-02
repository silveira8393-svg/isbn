import { seoSchemaDiagnosticEnabled, seoSchemaFields, reportSeoSchemaDiagnostic } from './magazordSeoSchemaDiagnostic.js';
import { readLimitedJson } from './amazonAuthorization.js';
import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { SEO_HOMOLOGATION, seoCode, seoId, seoPage, seoPageIssue, seoPages, type SeoLookup, type SeoDiagnostic } from '../shared/magazordSeo.js';
import { assertSeoRelease, SeoError } from './magazordSeoAuthorization.js';
import { assertSeoJob, type SeoJob } from './magazordSeoStore.js';
export { SeoError } from './magazordSeoAuthorization.js';
export class SeoTransportError extends SeoError {
  constructor(public diagnostic:SeoDiagnostic) {super('seo_read_inconclusive',502);}
}
export function reportSeoDiagnostic(diagnostic:SeoDiagnostic):SeoDiagnostic {
  console.warn('[SEO READ DIAG]',diagnostic);
  return diagnostic;
}
const dataShape=(value:unknown):'object'|'array'|'other'=>Array.isArray(value)?'array':value&&typeof value==='object'?'object':'other';
export function createSeoTransport(env: NodeJS.ProcessEnv, fetcher: typeof fetch = fetch) {
  let schemaCandidate:{id:number;channel:number;code:string}|undefined;
  async function get(path:string,phase:SeoDiagnostic['phase']='lookup',observeStatus?:(status:number)=>void) {
    if (resolveMagazordBaseUrl(env.MAGAZORD_BASE_URL) !== SEO_HOMOLOGATION) throw new SeoError('homologation_only', 403);
    if (!env.MAGAZORD_API_USER || !env.MAGAZORD_API_PASSWORD) throw new SeoError('seo_not_configured', 503);
    const signal=AbortSignal.timeout(10000);
    let response:Response;
    const fail=(reason:SeoDiagnostic['reason'],httpStatus:number|null)=>
      new SeoTransportError(reportSeoDiagnostic({phase,reason,httpStatus}));
    try {
      response=await fetcher(SEO_HOMOLOGATION+path,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal,
        headers:{Accept:'application/json',Authorization:'Basic '+Buffer.from(env.MAGAZORD_API_USER+':'+env.MAGAZORD_API_PASSWORD).toString('base64')}});
    }catch(error){
      throw fail(signal.aborted || error instanceof Error && ['TimeoutError','AbortError'].includes(error.name)?'timeout':'network_error',null);
    }
    observeStatus?.(response.status);
    if(!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')){
      void response.body?.cancel().catch(()=>{});
      throw fail(!response.ok?'http_error':'content_type_invalid',response.status);
    }
    try {return await readLimitedJson(response.body,256*1024,signal);}
    catch(error){throw fail(signal.aborted || error instanceof Error && (['TimeoutError','AbortError'].includes(error.name)||error.message==='timeout')?'timeout':'json_invalid',response.status);}
  }
  return {
    async diagnoseCharacteristics(parentCode: string, childCode: string): Promise<void> {
      // Temporary read-only homologation diagnostic. Responses are never forwarded to browser.
      if (parentCode !== 'LVP021' || childCode !== '9786583856166') return;
      for (const [label, path] of [
        ['catalog', '/v2/site/caracteristica?' + new URLSearchParams({ produtoPaiCodigo: parentCode })],
        ['product', '/v2/site/produto/' + encodeURIComponent(childCode) + '/caracteristica'],
      ] as const) {
        try {
          const body = await get(path);
          const data = body?.data;
          const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
          const author = items.find((item: any) => item?.codigo === 5 || item?.id === 5);
          // Only structure and the specific test characteristic metadata, never other values.
          console.warn('[ISBN CHAR DIAG] Read-only result', {
            endpoint: label, success: body?.status === 'success',
            itemsArray: Array.isArray(data) || Array.isArray(data?.items),
            itemCount: items.length,
            author5Present: !!author,
            author5Name: author?.nome === 'Autor',
            author5Type: Number.isSafeInteger(author?.tipo) ? author.tipo : null,
            author5TypeDescription: typeof author?.tipoDescricao === 'string'
              ? author.tipoDescricao.slice(0, 40) : null,
            author5Keys: author && typeof author === 'object'
              ? Object.keys(author).filter(k => /^[a-zA-Z]{1,30}$/.test(k)).slice(0, 16) : [],
            currentValuesPresent: label === 'product' && items.some((item: any) =>
              item?.valor !== null && item?.valor !== undefined && item?.valor !== ''),
          });
        } catch (error) {
          console.warn('[ISBN CHAR DIAG] Read-only failed', {
            endpoint: label, code: error instanceof SeoError ? error.code : 'unexpected_error',
          });
        }
      }
    },
    async lookup(code: string, channel: number, parentCode?: string, phase:'lookup'|'prepare_lookup'='lookup'): Promise<SeoLookup> {
      if (!seoCode(code) || !seoId(channel) || (parentCode !== undefined && !seoCode(parentCode))) throw new SeoError('invalid_seo_target', 400);
      let httpStatus:number|null=null;
      try {
        const body = await get('/v2/site/paginas?' + new URLSearchParams({ codigoDerivacao: code, id_loja: String(channel), page: '1', limit: '25' }),phase,status=>{httpStatus=status;});
        const result = seoPages(body, channel);
        if(seoSchemaDiagnosticEnabled(env,code,channel)){
          schemaCandidate=result.status==='single_candidate'?{id:result.pages[0].id,channel,code}:undefined;
          const first=Array.isArray(body?.data?.items)&&body.data.items.length===1?body.data.items[0]:undefined;
          reportSeoSchemaDiagnostic({phase:'listing',httpStatus,
            request:{parameterNames:['codigoDerivacao','id_loja','page','limit'],parameterTypes:['string','string','string','string'],
              skuMatchesBoundTarget:code==='9788535929881',channelMatchesBoundTarget:channel===1},
            successEnvelope:body?.status==='success',itemsArray:Array.isArray(body?.data?.items),
            validation:result.status,singleCandidate:!!schemaCandidate,
            ...seoSchemaFields(first,channel,code,schemaCandidate?.id)});
        }
        if (result.status === 'inconclusive') {
          const d = body?.data;
          console.warn('[SEO LOOKUP] Response validation (no product data)', {
            statusOk: body?.status === 'success',
            dataObject: !!d && typeof d === 'object' && !Array.isArray(d),
            itemsArray: Array.isArray(d?.items),
            pageOk: d?.page === 1,
            limitOk: d?.limit === 25,
            hasMoreOk: d?.has_more === false,
            totalInteger: Number.isSafeInteger(d?.total),
            totalMatches: Array.isArray(d?.items) && d?.total === d.items.length,
            totalPagesOk: d?.total_pages === (d?.total ? 1 : 0) || (d?.total === 0 && d?.total_pages === 1),
            itemsWithinLimit: Array.isArray(d?.items) && d.items.length <= 25,
          });
        }
        if(result.status==='inconclusive')return {...result,diagnostic:reportSeoDiagnostic({
          phase,reason:'unexpected_response',httpStatus,dataShape:dataShape(body?.data),
          ...(Array.isArray(body?.data?.items)?{pageIssue:body.data.items.map((item:unknown)=>seoPageIssue(item,channel)).find(Boolean)}:{}),
        })};
        return result;
      } catch (error) {
        console.warn('[SEO LOOKUP] Request failed (no credentials or payload)', {
          code: error instanceof SeoError ? error.code : 'unexpected_error',
        });
        // Diagnostic only: compare the official panel's parent-code query. Never accept
        // this response as authority for a write, and do not expose its payload.
        if (parentCode && parentCode !== code) {
          try {
            const alternative = await get('/v2/site/paginas?' + new URLSearchParams({
              codigoDerivacao: parentCode, page: '1', limit: '100',
            }));
            const d = alternative?.data;
            console.warn('[SEO LOOKUP] Parent-code diagnostic (read-only)', {
              success: alternative?.status === 'success',
              itemsArray: Array.isArray(d?.items),
              singlePage: d?.total === 1 && d?.has_more === false,
              channelMatch: Array.isArray(d?.items) && d.items.length === 1 && d.items[0]?.id_loja === channel,
              hasNumericPageId: Array.isArray(d?.items) && d.items.length === 1 && seoId(d.items[0]?.id),
            });
          } catch (diagnosticError) {
            console.warn('[SEO LOOKUP] Parent-code diagnostic failed', {
              code: diagnosticError instanceof SeoError ? diagnosticError.code : 'unexpected_error',
            });
          }
        }
        return { status: 'inconclusive', pages: [],
          diagnostic:error instanceof SeoTransportError?error.diagnostic:reportSeoDiagnostic({phase,reason:'unexpected_response',httpStatus:null}) };
      }
    },
    async read(id: number, channel: number, phase:'read'|'prepare_detail'='read') {
      if (!seoId(id) || !seoId(channel)) throw new SeoError('invalid_seo_target', 400);
      let httpStatus:number|null=null;
      const body = await get('/v2/site/paginas/' + id,phase,status=>{httpStatus=status;});
      const page = body?.status === 'success' ? seoPage(body.data, channel) : undefined;
      if(schemaCandidate&&schemaCandidate.id===id&&schemaCandidate.channel===channel
        &&seoSchemaDiagnosticEnabled(env,schemaCandidate.code,channel)){
        reportSeoSchemaDiagnostic({phase:'detail',httpStatus,
          request:{parameterNames:['id'],parameterTypes:['string'],idMatchesListedCandidate:id===schemaCandidate.id},
          successEnvelope:body?.status==='success',
          dataShape:dataShape(body?.data),pageIdMatchesListing:body?.data?.id===schemaCandidate.id,
          validation:page?.id===id?'valid':seoPageIssue(body?.data,channel) || 'page_id_mismatch',
          ...seoSchemaFields(body?.data,channel,schemaCandidate.code,id)});
      }
      if (!page || page.id !== id) throw new SeoTransportError(reportSeoDiagnostic({
        phase,reason:'unexpected_response',httpStatus,dataShape:dataShape(body?.data),
        ...(body?.status==='success'?{pageIssue:seoPageIssue(body.data,channel) || 'page_id_mismatch'}:{}),
      }));
      return page;
    },
    async write(job?: SeoJob): Promise<{ status: number }> {
      if (!job) throw new SeoError('seo_write_disabled', 403);
      assertSeoRelease(env, job); assertSeoJob(job);
      if (job.stage !== 'attempt_started' || job.revision !== 1 || !job.snapshot.preserved) throw new SeoError('seo_write_disabled', 403);
      if (!env.MAGAZORD_API_USER || !env.MAGAZORD_API_PASSWORD) throw new SeoError('seo_not_configured', 503);
      const signal = AbortSignal.timeout(4000);
      const r = await fetcher(SEO_HOMOLOGATION + '/v2/site/paginas/' + job.page_id, {
        method: 'PATCH', redirect: 'error', credentials: 'omit', cache: 'no-store', signal,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${env.MAGAZORD_API_USER}:${env.MAGAZORD_API_PASSWORD}`).toString('base64') },
        body: JSON.stringify({ metaDescription: job.snapshot.desired.value }),
      });
      if (r.status !== 200 || !/^application\/json(?:;|$)/i.test(r.headers.get('content-type') || '')) {
        void r.body?.cancel().catch(() => {}); throw new SeoError('seo_outcome_uncertain', 502);
      }
      const body = await readLimitedJson(r.body, 64 * 1024, signal);
      if (body?.status !== 'success') throw new SeoError('seo_outcome_uncertain', 502);
      return { status: r.status }; // Acceptance is not confirmation: the operation must GET the same page.
    },
  };
}
