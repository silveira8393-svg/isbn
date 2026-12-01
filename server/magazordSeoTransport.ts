import { readLimitedJson } from './amazonAuthorization.js';
import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { SEO_HOMOLOGATION, seoCode, seoId, seoPage, seoPages, type SeoLookup } from '../shared/magazordSeo.js';
import { assertSeoRelease, SeoError } from './magazordSeoAuthorization.js';
import { assertSeoJob, type SeoJob } from './magazordSeoStore.js';
export { SeoError } from './magazordSeoAuthorization.js';
export function createSeoTransport(env: NodeJS.ProcessEnv, fetcher: typeof fetch = fetch) {
  async function get(path: string) {
    if (resolveMagazordBaseUrl(env.MAGAZORD_BASE_URL) !== SEO_HOMOLOGATION) throw new SeoError('homologation_only', 403);
    if (!env.MAGAZORD_API_USER || !env.MAGAZORD_API_PASSWORD) throw new SeoError('seo_not_configured', 503);
    const signal = AbortSignal.timeout(10000);
    const r = await fetcher(SEO_HOMOLOGATION + path, { method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store', signal,
      headers: { Accept: 'application/json', Authorization: 'Basic ' + Buffer.from(`${env.MAGAZORD_API_USER}:${env.MAGAZORD_API_PASSWORD}`).toString('base64') } });
    if (!r.ok || !/^application\/json(?:;|$)/i.test(r.headers.get('content-type') || '')) {
      console.warn('[SEO LOOKUP] HTTP response rejected (no payload)', {
        status: r.status,
        contentTypeJson: /^application\/json(?:;|$)/i.test(r.headers.get('content-type') || ''),
      });
      void r.body?.cancel(); throw new SeoError('seo_read_inconclusive', 502);
    }
    return readLimitedJson(r.body, 256 * 1024, signal);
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
    async lookup(code: string, channel: number, parentCode?: string): Promise<SeoLookup> {
      if (!seoCode(code) || !seoId(channel) || (parentCode !== undefined && !seoCode(parentCode))) throw new SeoError('invalid_seo_target', 400);
      try {
        const body = await get('/v2/site/paginas?' + new URLSearchParams({ codigoDerivacao: code, id_loja: String(channel), page: '1', limit: '25' }));
        const result = seoPages(body, channel);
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
        return { status: 'inconclusive', pages: [] };
      }
    },
    async read(id: number, channel: number) {
      if (!seoId(id) || !seoId(channel)) throw new SeoError('invalid_seo_target', 400);
      const body = await get('/v2/site/paginas/' + id);
      const page = body?.status === 'success' ? seoPage(body.data, channel) : undefined;
      if (!page || page.id !== id) throw new SeoError('seo_read_inconclusive', 502);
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
