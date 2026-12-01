import { authorizeAmazonSearch, AmazonAccessError, readLimitedJson } from './amazonAuthorization.js';
import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { SEO_HOMOLOGATION, seoUuid } from '../shared/magazordSeo.js';
import { SeoError } from './magazordSeoAuthorization.js';
import { createSeoStore } from './magazordSeoStore.js';
import { serviceHeaders } from './spapi/supabaseHeaders.js';
import {
  prepareAuthorCharacteristic, inspectAuthorPutResponse, confirmAuthorAfterGet,
} from '../shared/magazordBibliographicCharacteristics.js';

type Stage = 'attempt_started' | 'uncertain' | 'confirmed';
type PilotJob = {
  registration_id: string; store_id: string; actor_id: string;
  parent_code: string; child_code: string;
  characteristic_id: 5; expected_value: string; stage: Stage;
};

/**
 * Single-use, persisted PUT for one verified book in Preview only.
 * Any ambiguous outcome is locked; there are no automatic retries.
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
      const deadline = AbortSignal.timeout(28000);
      const fetcher: typeof fetch = (input, init) => upstream(input, {
        ...init, signal: AbortSignal.any([deadline, AbortSignal.timeout(init?.method === 'PUT' ? 4500 : 5500),
          ...(init?.signal ? [init.signal] : [])]),
      });
      await authorizeAmazonSearch(request, env, fetcher);
      const actor = JSON.parse(Buffer.from(request.headers.get('authorization')!.split('.')[1], 'base64url').toString()).sub;
      if (!seoUuid(actor)) throw new SeoError('store_access_denied', 403);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || ''))
        throw new SeoError('json_required', 415);
      const body = await readLimitedJson(request.body, 4096, AbortSignal.any([deadline, AbortSignal.timeout(1000)]));
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || !['prepare', 'send', 'status'].includes(body.action) || !seoUuid(body.registrationId)
        || Object.keys(body).some(k => !['action', 'registrationId', ...(body.action === 'send' ? ['confirm'] : [])].includes(k))
        || (body.action === 'send' && body.confirm !== true))
        throw new SeoError('invalid_characteristic_request', 400);

      const registration = await createSeoStore(env, fetcher).registration(body.registrationId, storeId!, actor);
      const pilot = registration?.parent_code === 'LVP022' && registration?.child_code === '9788551006757'
        ? { parent: 'LVP022', child: '9788551006757', author: 'NEIL GAIMAN',
            table: 'magazord_author_pilot_lvp022_jobs' }
        : registration?.parent_code === 'LVP021' && registration?.child_code === '9786583856166'
          ? { parent: 'LVP021', child: '9786583856166', author: 'LUIS EDUARDO DE SOUZA',
              table: 'magazord_author_pilot_jobs' } : null;
      if (!registration || !pilot)
        throw new SeoError('registration_not_verified', 403);
      if (!env.MAGAZORD_API_USER || !env.MAGAZORD_API_PASSWORD || !env.SUPABASE_SERVICE_ROLE_KEY)
        throw new SeoError('characteristic_not_configured', 503);
      const credentials = 'Basic ' + Buffer.from(env.MAGAZORD_API_USER + ':' + env.MAGAZORD_API_PASSWORD).toString('base64');
      const supabase = new URL(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '');
      if (supabase.protocol !== 'https:' || supabase.username || supabase.password || supabase.port
        || supabase.pathname !== '/' || supabase.search || supabase.hash)
        throw new SeoError('characteristic_not_configured', 503);
      const table = new URL('/rest/v1/' + pilot.table, supabase);
      const selector = () => ({
        registration_id: 'eq.' + registration.id,
        store_id: 'eq.' + storeId,
        actor_id: 'eq.' + actor,
      });
      async function db(method: 'GET' | 'POST' | 'PATCH', query: Record<string, string>, value?: unknown): Promise<any[]> {
        const endpoint = new URL(table); endpoint.search = new URLSearchParams(query).toString();
        const response = await fetcher(endpoint, {
          method, redirect: 'error', credentials: 'omit', cache: 'no-store',
          headers: { ...serviceHeaders(env.SUPABASE_SERVICE_ROLE_KEY!), Prefer: 'return=representation' },
          ...(value !== undefined ? { body: JSON.stringify(value) } : {}),
        });
        if (!response.ok) {
          void response.body?.cancel().catch(() => {});
          if (response.status === 409 && method === 'POST') throw new SeoError('author_already_attempted', 409);
          throw new SeoError('author_journal_unavailable', 503);
        }
        const rows = await readLimitedJson(response.body, 64000, deadline);
        if (!Array.isArray(rows)) throw new SeoError('author_journal_unavailable', 503);
        return rows;
      }
      const load = async (): Promise<PilotJob | undefined> => {
        const rows = await db('GET', { ...selector(), select: '*', limit: '2' });
        if (rows.length > 1) throw new SeoError('author_journal_unavailable', 503);
        const job = rows[0];
        if (job && (job.parent_code !== pilot.parent || job.child_code !== pilot.child
          || job.characteristic_id !== 5 || job.expected_value !== pilot.author
          || !['attempt_started', 'uncertain', 'confirmed'].includes(job.stage)))
          throw new SeoError('author_journal_unavailable', 503);
        return job;
      };
      async function get(path: string): Promise<any> {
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
      // The official Magazord panel updates characteristics against the parent product.
      // The child SKU remains the read-back target used in the original pilot.
      const productReadPath = '/v2/site/produto/' + encodeURIComponent(registration.child_code) + '/caracteristica';
      const productWritePath = '/v2/site/produto/' + encodeURIComponent(registration.parent_code) + '/caracteristica';
      const transition = async (stage: 'uncertain' | 'confirmed') => {
        const rows = await db('PATCH', { ...selector(), stage: 'in.(attempt_started,uncertain)', select: '*' },
          { stage, updated_at: new Date().toISOString() });
        if (rows.length !== 1) throw new SeoError('author_journal_unavailable', 503);
      };
      async function status(job: PilotJob): Promise<Response> {
        if (job.stage === 'confirmed') return reply({ status: 'confirmed', author: job.expected_value });
        // Read-only reconciliation of BOTH SKU and parent; never trigger a second PUT.
        const diagnose = async (code: string): Promise<{
          http: number | null; dataShape: 'array' | 'object' | 'other' | 'unavailable';
          characteristicCount: number | null; author5Found: boolean; author5ValueMatches: boolean;
        }> => {
          let response: Response;
          try {
            response = await fetcher(SEO_HOMOLOGATION + '/v2/site/produto/' +
              encodeURIComponent(code) + '/caracteristica', {
              method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store',
              headers: { Accept: 'application/json', Authorization: credentials },
            });
          } catch {
            return { http: null, dataShape: 'unavailable', characteristicCount: null,
              author5Found: false, author5ValueMatches: false };
          }
          const info = { http: response.status, dataShape: 'unavailable' as const,
            characteristicCount: null as number | null, author5Found: false, author5ValueMatches: false };
          if (response.status !== 200 ||
            !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
            void response.body?.cancel().catch(() => {});
            return info;
          }
          try {
            const payload = await readLimitedJson(response.body, 256 * 1024, deadline);
            const data = payload?.status === 'success' ? payload.data : undefined;
            const items = Array.isArray(data) ? data : [];
            const authorItems = items.filter((item: any) => item?.codigo === 5);
            return {
              http: response.status,
              dataShape: Array.isArray(data) ? 'array' as const : data && typeof data === 'object'
                ? 'object' as const : 'other' as const,
              characteristicCount: Array.isArray(data) ? items.length : null,
              author5Found: authorItems.length === 1,
              author5ValueMatches: authorItems.length === 1 && authorItems[0]?.valor === job.expected_value,
            };
          } catch { return info; }
        };
        const child = await diagnose(registration.child_code);
        const parent = await diagnose(registration.parent_code);
        console.info('[ISBN CHAR READ DIAG]', {
          childHttp: child.http, parentHttp: parent.http, childShape: child.dataShape,
          parentShape: parent.dataShape, childCount: child.characteristicCount,
          parentCount: parent.characteristicCount, childAuthorFound: child.author5Found,
          parentAuthorFound: parent.author5Found, childMatch: child.author5ValueMatches,
          parentMatch: parent.author5ValueMatches,
        });
        // Only the intended SKU is authoritative for confirmation.
        if (child.http === 200 && child.author5ValueMatches) {
          try {
            await transition('confirmed');
            return reply({ status: 'confirmed', author: job.expected_value });
          } catch { /* Persisted attempt remains locked on journal error. */ }
        }
        return reply({ status: 'uncertain', author: job.expected_value,
          diagnostic: { child, parent } });
      }

      const existing = await load();
      if (body.action === 'status') return existing ? status(existing) : reply({ status: 'not_started' });
      if (existing) return status(existing);
      const catalog = await get('/v2/site/caracteristica?' + new URLSearchParams({
        produtoPaiCodigo: registration.parent_code,
      }));
      const current = await get(productReadPath);
      const draft = prepareAuthorCharacteristic({
        parentCode: registration.parent_code, childCode: registration.child_code,
        author: pilot.author, catalogResponse: catalog, productResponse: current,
      });
      if (body.action === 'prepare') return reply({
        status: 'prepared', parentCode: registration.parent_code, childCode: registration.child_code,
        characteristicId: 5, author: draft.body.caracteristicas[0].valor,
        putPayload: draft.body, contractVerified: draft.contractVerified,
      });

      // First durable reservation wins. Any later request, on any deployment, must never PUT again.
      const inserted = await db('POST', {}, {
        registration_id: registration.id, store_id: storeId, actor_id: actor,
        parent_code: pilot.parent, child_code: pilot.child,
        characteristic_id: 5, expected_value: pilot.author, stage: 'attempt_started',
      });
      if (inserted.length !== 1 || inserted[0]?.registration_id !== registration.id)
        throw new SeoError('author_journal_unavailable', 503);
      let accepted = false;
      let putHttp: number | null = null;
      let putJson = false;
      try {
        const response = await fetcher(SEO_HOMOLOGATION + productWritePath, {
          method: 'PUT', redirect: 'error', credentials: 'omit', cache: 'no-store',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: credentials },
          body: JSON.stringify(draft.body),
        });
        putHttp = response.status;
        putJson = /^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '');
        if (response.status === 201 && putJson) {
          const outcome = await readLimitedJson(response.body, 64000, deadline);
          accepted = inspectAuthorPutResponse(outcome, response.status) === 'accepted';
        } else void response.body?.cancel().catch(() => {});
      } catch { /* Partial network failure is permanently uncertain until GET reconciliation. */ }

      // Whether the HTTP result was accepted or not, only GET confirms a successful write.
      try {
        const verified = await get(productReadPath);
        if (confirmAuthorAfterGet(verified, draft.body.caracteristicas[0].valor)) {
          await transition('confirmed');
          return reply({ status: 'confirmed', author: draft.body.caracteristicas[0].valor });
        }
      } catch { /* Never repeat PUT. */ }
      try { await transition('uncertain'); } catch { /* attempt_started still prevents retries */ }
      // No credentials, book values, or remote error body in logs.
      console.warn('[ISBN CHAR WRITE] Attempt not confirmed', {
        accepted, putHttp, putJson, writeTarget: 'parent',
      });
      return reply({ status: 'uncertain', author: draft.body.caracteristicas[0].valor });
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
