import { authorizeAmazonSearch, AmazonAccessError, readLimitedJson } from './amazonAuthorization.js';
import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { SEO_HOMOLOGATION, seoUuid } from '../shared/magazordSeo.js';
import { SeoError } from './magazordSeoAuthorization.js';
import { createSeoStore } from './magazordSeoStore.js';
import { prepareAuthorCharacteristic } from '../shared/magazordBibliographicCharacteristics.js';

/**
 * Isolated read-only preparation for the Autor characteristic of LVP021.
 * No PUT is implemented in this route. An ambiguous preflight must fail closed.
 */
export function createMagazordCharacteristicsFunction(
  options: { env?: NodeJS.ProcessEnv; fetcher?: typeof fetch } = {},
) {
  const env = options.env || process.env;
  const upstream = options.fetcher || fetch;
  const reply = (body: object, status = 200) => Response.json(
    { ...body, writeEnabled: false },
    { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } },
  );
  return async (request: Request): Promise<Response> => {
    try {
      const url = new URL(request.url);
      if (request.method !== 'POST' || url.pathname !== '/api/magazord/price'
        || url.search !== '?characteristic=1') throw new SeoError('invalid_characteristic_request', 400);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site')
        throw new SeoError('origin_denied', 403);
      if (resolveMagazordBaseUrl(env.MAGAZORD_BASE_URL) !== SEO_HOMOLOGATION
        || env.VERCEL_ENV !== 'preview' || env.VERCEL_GIT_COMMIT_REF !== 'feature/magazord-homologacao-etapa3')
        throw new SeoError('homologation_only', 403);
      const storeId = request.headers.get('x-isbn-store-id');
      if (!seoUuid(storeId) || storeId !== env.MAGAZORD_STORE_ID) throw new SeoError('store_access_denied', 403);
      const deadline = AbortSignal.timeout(20000);
      const fetcher: typeof fetch = (input, init) => upstream(input, {
        ...init, signal: AbortSignal.any([deadline, AbortSignal.timeout(5000), ...(init?.signal ? [init.signal] : [])]),
      });
      await authorizeAmazonSearch(request, env, fetcher);
      const actor = JSON.parse(Buffer.from(request.headers.get('authorization')!.split('.')[1], 'base64url').toString()).sub;
      if (!seoUuid(actor)) throw new SeoError('store_access_denied', 403);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || ''))
        throw new SeoError('json_required', 415);
      const body = await readLimitedJson(request.body, 4096, AbortSignal.any([deadline, AbortSignal.timeout(1000)]));
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || body.action !== 'prepare' || !seoUuid(body.registrationId)
        || Object.keys(body).some(k => !['action', 'registrationId'].includes(k)))
        throw new SeoError('invalid_characteristic_request', 400);

      const journal = createSeoStore(env, fetcher);
      const registration = await journal.registration(body.registrationId, storeId!, actor);
      if (!registration || registration.parent_code !== 'LVP021' || registration.child_code !== '9786583856166')
        throw new SeoError('registration_not_verified', 403);
      if (!env.MAGAZORD_API_USER || !env.MAGAZORD_API_PASSWORD) throw new SeoError('characteristic_not_configured', 503);
      const credentials = 'Basic ' + Buffer.from(env.MAGAZORD_API_USER + ':' + env.MAGAZORD_API_PASSWORD).toString('base64');
      async function get(path: string): Promise<unknown> {
        const response = await fetcher(SEO_HOMOLOGATION + path, {
          method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store',
          headers: { Accept: 'application/json', Authorization: credentials },
        });
        if (response.status !== 200 || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
          void response.body?.cancel().catch(() => {});
          throw new SeoError('characteristic_read_inconclusive', 502);
        }
        return readLimitedJson(response.body, 256 * 1024, deadline);
      }
      const catalog = await get('/v2/site/caracteristica?' + new URLSearchParams({
        produtoPaiCodigo: registration.parent_code,
      }));
      const current = await get('/v2/site/produto/' + encodeURIComponent(registration.child_code) + '/caracteristica');
      const draft = prepareAuthorCharacteristic({
        parentCode: registration.parent_code, childCode: registration.child_code,
        author: 'LUIS EDUARDO DE SOUZA', catalogResponse: catalog, productResponse: current,
      });
      return reply({
        status: 'prepared', parentCode: registration.parent_code, childCode: registration.child_code,
        characteristicId: draft.body.caracteristicas[0].caracteristica,
        author: draft.body.caracteristicas[0].valor,
        putPayload: draft.body, contractVerified: draft.contractVerified,
      });
    } catch (error) {
      if (error instanceof SeoError) return reply({ code: error.code }, error.status);
      if (error instanceof AmazonAccessError) return reply({
        code: error.status === 401 ? 'unauthenticated' : 'access_denied',
      }, error.status);
      if (error instanceof Error && [
        'invalid_author_pilot_target', 'inconclusive_characteristic_read',
        'author_characteristic_unverified', 'existing_characteristics_require_preservation_review',
      ].includes(error.message)) return reply({ code: error.message }, 409);
      return reply({ code: 'characteristic_read_inconclusive' }, 503);
    }
  };
}
