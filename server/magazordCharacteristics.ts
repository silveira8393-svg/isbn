import { randomUUID } from 'node:crypto';
import { authorizeAmazonSearch, AmazonAccessError, readLimitedJson } from './amazonAuthorization.js';
import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { SEO_HOMOLOGATION, seoUuid } from '../shared/magazordSeo.js';
import { SeoError } from './magazordSeoAuthorization.js';
import { createSeoStore } from './magazordSeoStore.js';
import { serviceHeaders } from './spapi/supabaseHeaders.js';
import {
  prepareAuthorCharacteristic, analyzeAuthorPut, inspectAuthorRead, classifyAuthor, AUTHOR_TIMEOUTS, validAuthorPutObservation,
  type PutObservation, type AuthorRead, type AuthorDiagnostic,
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
  options: { env?: NodeJS.ProcessEnv; fetcher?: typeof fetch; now?: () => number } = {},
) {
  const env = options.env || process.env;
  const upstream = options.fetcher || fetch;
  const now = options.now || Date.now;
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
      const started = now();
      const deadline = AbortSignal.timeout(AUTHOR_TIMEOUTS.server);
      const remaining = () => AUTHOR_TIMEOUTS.server - (now() - started);
      const responseSignals = new WeakMap<Response, AbortSignal>();
      const fetcher: typeof fetch = async (input, init) => {
        const signal = AbortSignal.any([deadline, AbortSignal.timeout(init?.method === 'PUT' ? AUTHOR_TIMEOUTS.put
          : String(input).includes('/rest/v1/magazord_author_') ? AUTHOR_TIMEOUTS.journal : AUTHOR_TIMEOUTS.read),
          ...(init?.signal ? [init.signal] : [])]);
        const response = await upstream(input, { ...init, signal });
        responseSignals.set(response, signal);
        return response;
      };
      const responseSignal = (response: Response) => responseSignals.get(response) || deadline;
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
        const rows = await readLimitedJson(response.body, 64000, responseSignal(response));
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
        return readLimitedJson(response.body, 256 * 1024, responseSignal(response));
      }
      const productPath = (code: string) => '/v2/site/produto/' + encodeURIComponent(code) + '/caracteristica';
      const productWritePath = productPath(pilot.parent);
      const eventsTable = new URL('/rest/v1/magazord_author_diagnostic_events', supabase);
      const failureReason = (error: unknown): 'timeout' | 'network_error' =>
        deadline.aborted || error instanceof Error && (error.name === 'TimeoutError'
          || error.name === 'AbortError' || error.message === 'timeout') ? 'timeout' : 'network_error';
      async function events(method: 'GET' | 'POST', query: Record<string, string>, value?: object): Promise<any[]> {
        const endpoint = new URL(eventsTable); endpoint.search = new URLSearchParams(query).toString();
        const response = await fetcher(endpoint, {
          method, redirect: 'error', credentials: 'omit', cache: 'no-store',
          headers: { ...serviceHeaders(env.SUPABASE_SERVICE_ROLE_KEY!), Prefer: 'return=representation' },
          ...(value ? { body: JSON.stringify(value) } : {}),
        });
        if (!response.ok) {
          void response.body?.cancel().catch(() => {});
          throw new SeoError('author_diagnostics_unavailable', 503);
        }
        const rows = await readLimitedJson(response.body, 64000, responseSignal(response));
        if (!Array.isArray(rows)) throw new SeoError('author_diagnostics_unavailable', 503);
        return rows;
      }
      const eventScope = { ...selector(), parent_code: 'eq.' + pilot.parent, select: '*', limit: '2' };
      async function record(attemptId: string, kind: 'attempt_started' | 'put_result' | 'read_result',
        priorState: string, details: object = {}) {
        const id = kind === 'attempt_started' ? attemptId : randomUUID();
        const rows = await events('POST', {}, {
          id, attempt_id: attemptId, registration_id: registration.id, store_id: storeId, actor_id: actor,
          parent_code: pilot.parent, child_code: pilot.child, event_kind: kind, prior_state: priorState,
          endpoint: productWritePath, observed_at: new Date().toISOString(),
          elapsed_ms: Math.max(0, now() - started), ...details,
        });
        if (rows.length !== 1 || rows[0]?.id !== id) throw new SeoError('author_diagnostics_unavailable', 503);
      }
      async function readProduct(code: string): Promise<AuthorRead> {
        let http: number | null = null;
        try {
          const response = await fetcher(SEO_HOMOLOGATION + productPath(code), {
            method: 'GET', redirect: 'error', credentials: 'omit', cache: 'no-store',
            headers: { Accept: 'application/json', Authorization: credentials },
          });
          http = response.status;
          if (http !== 200 || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
            void response.body?.cancel().catch(() => {});
            return { http, dataShape: 'unavailable', characteristicCount: null,
              author5Found: false, author5ValueMatches: false, reason: http === 200 ? 'invalid_response' : 'http_rejected' };
          }
          let payload: unknown;
          try { payload = await readLimitedJson(response.body, 256 * 1024, responseSignal(response)); }
          catch (error) {
            return { http, dataShape: 'unavailable', characteristicCount: null, author5Found: false,
              author5ValueMatches: false, reason: responseSignal(response).aborted || failureReason(error) === 'timeout' ? 'timeout' : 'invalid_response' };
          }
          return inspectAuthorRead(payload, http, pilot.author);
        } catch (error) {
          return { http, dataShape: 'unavailable', characteristicCount: null,
            author5Found: false, author5ValueMatches: false, reason: failureReason(error) };
        }
      }
      async function reconcile(attemptId: string | undefined, put: PutObservation | undefined,
        immediate: boolean, priorState: string): Promise<Response> {
        const [parent, child] = await Promise.all([readProduct(pilot.parent), readProduct(pilot.child)]);
        const diagnostic: AuthorDiagnostic = { parent, child };
        const classification = classifyAuthor(put, diagnostic, immediate);
        let journalRecorded = false;
        if (attemptId) {
          try {
            await record(attemptId, 'read_result', priorState, {
              put_result: null, reads: diagnostic, ...classification,
              reason: classification.reason,
            });
            journalRecorded = true;
          } catch { /* Original reservation and any PUT result remain immutable; never resend. */ }
        }
        return reply({
          status: classification.outcome === 'accepted_value_confirmed' ? 'confirmed' : 'uncertain',
          author: pilot.author, parentCode: pilot.parent, childCode: pilot.child, attemptId: attemptId || null,
          diagnostic, put: put || null, ...classification, journalRecorded,
        });
      }
      const existing = await load();
      if (existing) {
        // Legacy rows are never patched or promoted on the strength of a later/manual value.
        let attemptId: string | undefined;
        let put: PutObservation | undefined;
        try {
          const starts = await events('GET', { ...eventScope, event_kind: 'eq.attempt_started' });
          if (starts.length === 1 && seoUuid(starts[0].attempt_id)) {
            attemptId = starts[0].attempt_id;
            const results = await events('GET', {
              ...eventScope, attempt_id: 'eq.' + attemptId, event_kind: 'eq.put_result',
            });
            if (results.length === 1 && validAuthorPutObservation(results[0].put_result)) put = results[0].put_result;
          }
        } catch { /* Missing diagnostics on historical attempts are explicitly unproven. */ }
        return reconcile(attemptId, put, false, existing.stage);
      }
      if (body.action === 'status') return reply({ status: 'not_started' });
      const catalog = await get('/v2/site/caracteristica?' + new URLSearchParams({
        produtoPaiCodigo: registration.parent_code,
      }));
      // Both targets must be empty: a child-only preflight could overwrite existing parent data.
      const [parentCurrent, childCurrent] = await Promise.all([
        get(productPath(pilot.parent)), get(productPath(pilot.child)),
      ]);
      const input = { parentCode: pilot.parent, childCode: pilot.child, author: pilot.author,
        catalogResponse: catalog };
      prepareAuthorCharacteristic({ ...input, productResponse: parentCurrent });
      const draft = prepareAuthorCharacteristic({ ...input, productResponse: childCurrent });
      if (body.action === 'prepare') return reply({
        status: 'prepared', parentCode: pilot.parent, childCode: pilot.child,
        characteristicId: 5, author: pilot.author, putPayload: draft.body, contractVerified: draft.contractVerified,
      });
      if (request.signal.aborted) throw new SeoError('author_request_cancelled', 409);
      // Migration must be reviewed/applied before any new send. Its absence fails closed, before reserving.
      const previousAttempts = await events('GET', { ...eventScope, event_kind: 'eq.attempt_started' });
      if (previousAttempts.length !== 0) throw new SeoError('author_already_attempted', 409);
      if (remaining() < AUTHOR_TIMEOUTS.minimumSendBudget) throw new SeoError('author_insufficient_time', 503);
      const inserted = await db('POST', {}, {
        registration_id: registration.id, store_id: storeId, actor_id: actor,
        parent_code: pilot.parent, child_code: pilot.child,
        characteristic_id: 5, expected_value: pilot.author, stage: 'attempt_started',
      });
      if (inserted.length !== 1 || inserted[0]?.registration_id !== registration.id)
        throw new SeoError('author_journal_unavailable', 503);
      const attemptId = randomUUID();
      // A failed/ambiguous reservation or event insert locks the operation, with NO PUT.
      await record(attemptId, 'attempt_started', 'not_started');
      let put: PutObservation = {
        kind: 'indeterminate', http: null, json: 'unavailable', updatedIds: [], errorsPresent: null,
        reason: 'not_sent_cancelled_or_budget',
      };
      // A client disconnect before dispatch stops the send; after dispatch, collect evidence under server deadline.
      if (!request.signal.aborted && remaining() >= AUTHOR_TIMEOUTS.minimumSendBudget - 4500) {
        try {
          const response = await fetcher(SEO_HOMOLOGATION + productWritePath, {
            method: 'PUT', redirect: 'error', credentials: 'omit', cache: 'no-store',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: credentials },
            body: JSON.stringify(draft.body),
          });
          put = analyzeAuthorPut(undefined, response.status, 'not_json');
          if (/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
            try { put = analyzeAuthorPut(await readLimitedJson(response.body, 64000, responseSignal(response)), response.status); }
            catch (error) {
              put = analyzeAuthorPut(undefined, response.status, 'invalid');
              if (put.kind !== 'rejected') put.reason = responseSignal(response).aborted || failureReason(error) === 'timeout' ? 'timeout' : 'invalid_json';
            }
          } else void response.body?.cancel().catch(() => {});
        } catch (error) { put.reason = failureReason(error); }
      }
      // Persist the sanitized HTTP evidence BEFORE read-back. Never store raw payloads/headers/values.
      try { await record(attemptId, 'put_result', 'attempt_started', { put_result: put }); }
      catch {
        const response = await reconcile(undefined, put, true, 'attempt_started');
        const payload = await response.json();
        return reply({ ...payload, attemptId, journalRecorded: false });
      }
      return reconcile(attemptId, put, true, 'put_result');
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
