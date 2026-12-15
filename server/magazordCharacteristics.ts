import { bibliographicIds } from '../shared/magazordBibliographicFields.js';
import { randomUUID } from 'node:crypto';
import { authorizeAmazonSearch, AmazonAccessError, readLimitedJson } from './amazonAuthorization.js';
import { resolveMagazordBaseUrl } from './magazordBaseUrl.js';
import { SEO_HOMOLOGATION, seoUuid } from '../shared/magazordSeo.js';
import { SeoError } from './magazordSeoAuthorization.js';
import { authorBibliographyHash, assertAuthorBibliography } from './magazordAuthorBibliography.js';
import { authorBibliographyInput, historicalAuthorTarget, type AuthorBibliography } from '../shared/magazordAuthorBibliography.js';
import { canonicalBookIsbn } from '../src/utils/isbn.js';
import { serviceHeaders } from './spapi/supabaseHeaders.js';
import {
  prepareAuthorCharacteristic, prepareBibliographicCharacteristics, analyzeAuthorPut, inspectAuthorRead, inspectBibliographicRead, classifyAuthor, AUTHOR_TIMEOUTS, validAuthorPutObservation,
  validBibliographicRead, type PutObservation, type AuthorRead, type AuthorDiagnostic,
} from '../shared/magazordBibliographicCharacteristics.js';

type AuthorJob = {
  id: string;
  registration_id: string; store_id: string; actor_id: string;
  parent_code: string; child_code: string;
  characteristic_id: 5; bibliography_hash: string; stage: 'attempt_started';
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
      const body = await readLimitedJson(request.body, 16384, AbortSignal.any([deadline, AbortSignal.timeout(1000)]));
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || !['capture', 'prepare', 'send', 'status'].includes(body.action) || !seoUuid(body.registrationId)
        || Object.keys(body).some(k => !['action', 'registrationId', ...(body.action === 'send' ? ['confirm','fingerprint'] : body.action === 'capture' ? ['confirm','bibliography'] : [])].includes(k))
        || (['send','capture'].includes(body.action) && body.confirm !== true))
        throw new SeoError('invalid_characteristic_request', 400);

      if (!env.MAGAZORD_API_USER || !env.MAGAZORD_API_PASSWORD || !env.SUPABASE_SERVICE_ROLE_KEY)
        throw new SeoError('characteristic_not_configured', 503);
      const dbBase = new URL(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '');
      if (dbBase.protocol !== 'https:' || dbBase.username || dbBase.password || dbBase.port
        || dbBase.pathname !== '/' || dbBase.search || dbBase.hash) throw new SeoError('characteristic_not_configured', 503);
      async function rows(tableName: string, method: 'GET' | 'POST', query: Record<string,string>, value?: object) {
        const endpoint = new URL('/rest/v1/' + tableName, dbBase);
        endpoint.search = new URLSearchParams(query).toString();
        const response = await fetcher(endpoint, { method, redirect:'error', credentials:'omit',cache:'no-store',
          headers: { ...serviceHeaders(env.SUPABASE_SERVICE_ROLE_KEY!), Prefer:'return=representation' },
          ...(value ? { body: JSON.stringify(value) } : {}) });
        if (!response.ok) {
          void response.body?.cancel().catch(() => {});
          throw new SeoError(response.status === 409 ? 'author_already_attempted' : 'author_journal_unavailable',
            response.status === 409 ? 409 : 503);
        }
        const result = await readLimitedJson(response.body,64000,responseSignal(response));
        if (!Array.isArray(result)) throw new SeoError('author_journal_unavailable',503);
        return result;
      }
      const registrationRows = await rows('magazord_registration_jobs','GET', {
        id:'eq.'+body.registrationId,store_id:'eq.'+storeId,actor_id:'eq.'+actor,stage:'eq.verified',select:'*',limit:'2',
      });
      const registration = registrationRows[0];
      if (registrationRows.length !== 1 || registration.id !== body.registrationId || registration.store_id !== storeId
        || registration.actor_id !== actor || registration.stage !== 'verified'
        || !/^[a-f0-9]{64}$/.test(registration.fingerprint || ''))
        throw new SeoError('registration_not_verified',403);
      if (historicalAuthorTarget(registration.parent_code,registration.child_code))
        throw new SeoError('historical_author_blocked',403);
      const scope = { registration_id:'eq.'+registration.id,store_id:'eq.'+storeId,actor_id:'eq.'+actor };
      const bibliographies = await rows('magazord_author_bibliography','GET',{...scope,select:'*',limit:'2'});
      if (bibliographies.length > 1) throw new SeoError('author_bibliography_integrity',409);
      let bibliography: AuthorBibliography | undefined = bibliographies[0];
      if (bibliography) assertAuthorBibliography(bibliography,registration,storeId!,actor);
      const target = { parent: registration.parent_code as string, child: registration.child_code as string,
        author: bibliography?.author || '', table:'magazord_author_jobs' };
      const credentials = 'Basic ' + Buffer.from(env.MAGAZORD_API_USER + ':' + env.MAGAZORD_API_PASSWORD).toString('base64');
      const supabase = new URL(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '');
      if (supabase.protocol !== 'https:' || supabase.username || supabase.password || supabase.port
        || supabase.pathname !== '/' || supabase.search || supabase.hash)
        throw new SeoError('characteristic_not_configured', 503);
      const table = new URL('/rest/v1/' + target.table, supabase);
      const selector = () => ({
        registration_id: 'eq.' + registration.id,
        store_id: 'eq.' + storeId,
        actor_id: 'eq.' + actor,
      });
      async function db(method: 'GET' | 'POST', query: Record<string, string>, value?: unknown): Promise<any[]> {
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
      const load = async (): Promise<AuthorJob | undefined> => {
        const rows = await db('GET', { ...selector(), select: '*', limit: '2' });
        if (rows.length > 1) throw new SeoError('author_journal_unavailable', 503);
        const job = rows[0];
        if (job && (!seoUuid(job.id) || job.registration_id !== registration.id
          || job.store_id !== storeId || job.actor_id !== actor
          || job.parent_code !== target.parent || job.child_code !== target.child
          || job.characteristic_id !== 5 || job.bibliography_hash !== bibliography!.snapshot_hash
          || !['attempt_started'].includes(job.stage)))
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
      async function identity(expected: { title: string; isbn: string; category_id: number | null; condition?:string|null; bibliographic_values?:Record<string,string>|null }) {
        const [parent, childList] = await Promise.all([
          get('/v2/site/produto/'+encodeURIComponent(target.parent)),
          get('/v2/site/produtoDerivacoes?'+new URLSearchParams({codigo:target.child,limit:'100',page:'1'})),
        ]);
        const p = parent?.status === 'success' ? parent.data : undefined;
        const data = childList?.status === 'success' ? childList.data : undefined;
        const children = Array.isArray(data?.items) ? data.items.filter((x: any) => x?.codigo === target.child) : [];
        const child = children[0];
        if (!p || p.codigo !== target.parent || p.nome !== expected.title
          || !data || data.page !== 1 || data.limit !== 100 || data.has_more !== false || data.total !== data.items.length
          || children.length !== 1 || child.agrupador !== target.parent || child.nome !== expected.title
          || typeof child.tipoRegistro !== 'string' || child.tipoRegistro.toLowerCase() !== 'filho'
          || (expected.isbn && child.ean && canonicalBookIsbn(child.ean) !== expected.isbn)
          || (expected.isbn && canonicalBookIsbn(target.child) && canonicalBookIsbn(target.child) !== expected.isbn))
          throw new SeoError('author_product_identity_mismatch',409);
        if (expected.condition==='usado' && child.ean
          || expected.bibliographic_values?.['12'] && child.ean!==expected.bibliographic_values['12'])
          throw new SeoError('bibliographic_commercial_ean_mismatch',409);
        let category: number | null = null;
        if (p.categorias !== undefined) {
          if (!Array.isArray(p.categorias) || p.categorias.length !== 1
            || !Number.isSafeInteger(p.categorias[0]) || p.categorias[0] <= 0)
            throw new SeoError('author_category_inconclusive',409);
          category = p.categorias[0];
        }
        if (expected.category_id !== null && category !== expected.category_id)
          throw new SeoError('author_product_identity_mismatch',409);
        return category;
      }
      if (body.action === 'capture') {
        const input = authorBibliographyInput(body.bibliography);
        const category = await identity({...input,category_id:null});
        const value: AuthorBibliography = { ...input,registration_id:registration.id,store_id:storeId!,actor_id:actor,
          registration_fingerprint:registration.fingerprint,parent_code:target.parent,child_code:target.child,
          category_id:category,snapshot_hash:'' };
        value.snapshot_hash = authorBibliographyHash(value);
        if (bibliography && bibliography.snapshot_hash !== value.snapshot_hash)
          throw new SeoError('author_bibliography_immutable',409);
        if (!bibliography) {
          const saved = await rows('magazord_author_bibliography','POST',{},value);
          if (saved.length !== 1) throw new SeoError('author_journal_unavailable',503);
          assertAuthorBibliography(saved[0],registration,storeId!,actor);
          if (saved[0].snapshot_hash !== value.snapshot_hash) throw new SeoError('author_bibliography_integrity',409);
        }
        return reply({status:'captured',parentCode:target.parent,childCode:target.child,author:input.author,
          title:input.title,isbn:input.isbn,fingerprint:value.snapshot_hash,
          ...(input.bibliographic_values?{bibliographic_values:input.bibliographic_values,condition:input.condition}:{})});
      }
      if (!bibliography) return reply({status:'bibliography_missing',parentCode:target.parent,childCode:target.child});
      target.author = bibliography.author;
      const values=bibliography.bibliographic_values;
      const expectedIds=values?bibliographicIds(values):undefined;
      const responseBibliography=values?{bibliographic_values:values,condition:bibliography.condition}:{};
      const unavailableFields=values?{fields:bibliographicIds(values).map(id=>({id,found:false,valueMatches:false})),allValuesMatch:false}:{};
      const interpretPut=(body:unknown,http:number,json:PutObservation['json']='valid')=>analyzeAuthorPut(body,http,json,expectedIds);
      const productPath = (code: string) => '/v2/site/produto/' + encodeURIComponent(code) + '/caracteristica';
      const productWritePath = productPath(target.parent);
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
      const eventScope = { ...selector(), parent_code: 'eq.' + target.parent, select: '*', limit: '2' };
      async function record(attemptId: string, kind: 'attempt_started' | 'put_result' | 'read_result',
        priorState: string, details: object = {}) {
        const id = kind === 'attempt_started' ? attemptId : randomUUID();
        const rows = await events('POST', {}, {
          id, attempt_id: attemptId, registration_id: registration.id, store_id: storeId, actor_id: actor,
          parent_code: target.parent, child_code: target.child, bibliography_hash:bibliography!.snapshot_hash,event_kind: kind, prior_state: priorState,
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
              author5Found: false, author5ValueMatches: false, ...unavailableFields, reason: http === 200 ? 'invalid_response' : 'http_rejected' };
          }
          let payload: unknown;
          try { payload = await readLimitedJson(response.body, 256 * 1024, responseSignal(response)); }
          catch (error) {
            return { http, dataShape: 'unavailable', characteristicCount: null, author5Found: false,
              author5ValueMatches: false, ...unavailableFields, reason: responseSignal(response).aborted || failureReason(error) === 'timeout' ? 'timeout' : 'invalid_response' };
          }
          return values?inspectBibliographicRead(payload,http,values):inspectAuthorRead(payload, http, target.author);
        } catch (error) {
          return { http, dataShape: 'unavailable', characteristicCount: null,
            author5Found: false, author5ValueMatches: false, ...unavailableFields, reason: failureReason(error) };
        }
      }
      async function reconcile(attemptId: string | undefined, put: PutObservation | undefined,
        immediate: boolean, priorState: string, confirmationRecorded = false): Promise<Response> {
        const [parent, child] = await Promise.all([readProduct(target.parent), readProduct(target.child)]);
        const diagnostic: AuthorDiagnostic = { parent, child };
        const matched = (read: AuthorRead) => values ? validBibliographicRead(read, values) && read.allValuesMatch
          : read.http === 200 && read.dataShape === 'array' && read.reason === 'matched'
            && read.author5Found && read.author5ValueMatches && Number(read.characteristicCount) >= 1;
        const currentVerification = [parent, child].every(matched) ? 'matched'
          : [parent, child].some(read => read.http !== 200 || read.dataShape !== 'array'
            || ['invalid_response','timeout','network_error'].includes(read.reason)) ? 'inconclusive' : 'divergent';
        const classification = confirmationRecorded && currentVerification === 'matched'
          ? { outcome: 'accepted_value_confirmed' as const, reason: 'recorded_confirmation_and_current_reads_match' }
          : confirmationRecorded ? { outcome: 'accepted_pending_get' as const,
            reason: currentVerification === 'divergent' ? 'recorded_confirmation_current_values_divergent'
              : 'recorded_confirmation_current_read_inconclusive' }
          : classifyAuthor(put, diagnostic, immediate);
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
          author: target.author, parentCode: target.parent, childCode: target.child, attemptId: attemptId || null,
          ...responseBibliography,diagnostic, put: put || null, fingerprint:bibliography!.snapshot_hash,...classification, journalRecorded,
          ...(!immediate ? { confirmationRecorded, currentVerification } : {}),
        });
      }
      const existing = await load();
      if (existing) {
        // The reservation is permanent; later/manual presence cannot promote it to a confirmed write.
        let attemptId: string | undefined;
        let put: PutObservation | undefined;
        let confirmationRecorded = false;
        try {
          const bound = (event: any, kind: string, prior: string) => event && seoUuid(event.id)
            && event.attempt_id === existing.id && event.registration_id === registration.id
            && event.store_id === storeId && event.actor_id === actor && event.parent_code === target.parent
            && event.child_code === target.child && event.bibliography_hash === bibliography.snapshot_hash
            && event.endpoint === productWritePath && event.event_kind === kind && event.prior_state === prior
            && Number.isFinite(Date.parse(event.observed_at)) && Number.isSafeInteger(event.elapsed_ms) && event.elapsed_ms >= 0;
          const starts = await events('GET', { ...eventScope, event_kind: 'eq.attempt_started' });
          if (starts.length === 1 && starts[0].id === existing.id && starts[0].attempt_id === existing.id
            && starts[0].registration_id === registration.id && starts[0].store_id === storeId
            && starts[0].actor_id === actor && starts[0].parent_code === target.parent
            && starts[0].child_code === target.child && starts[0].bibliography_hash === bibliography.snapshot_hash) {
            attemptId = starts[0].attempt_id;
            const results = await events('GET', {
              ...eventScope, attempt_id: 'eq.' + attemptId, event_kind: 'eq.put_result',
            });
            if (results.length === 1 && validAuthorPutObservation(results[0].put_result)) {
              const result = results[0]; put = result.put_result;
              if (put!.kind === 'accepted' && bound(starts[0], 'attempt_started', 'not_started')
                && bound(result, 'put_result', 'attempt_started')
                && JSON.stringify(put!.expectedIds || [5]) === JSON.stringify(expectedIds || [5])) {
                const confirmations = await events('GET', { ...eventScope, attempt_id: 'eq.' + attemptId,
                  event_kind: 'eq.read_result', prior_state: 'eq.put_result', outcome: 'eq.accepted_value_confirmed' });
                const proof = confirmations[0];
                const originalReadMatches = (read: AuthorRead) => !!read && read.http === 200 && read.dataShape === 'array'
                  && Number.isSafeInteger(read.characteristicCount) && read.reason === 'matched'
                  && (values ? validBibliographicRead(read, values) && read.allValuesMatch
                    : read.author5Found === true && read.author5ValueMatches === true
                      && Number.isSafeInteger(read.characteristicCount) && Number(read.characteristicCount) >= 1);
                confirmationRecorded = confirmations.length === 1 && bound(proof, 'read_result', 'put_result')
                  && proof.outcome === 'accepted_value_confirmed' && proof.reason === 'accepted_and_both_reads_match'
                  && proof.put_result === null && originalReadMatches(proof.reads?.parent) && originalReadMatches(proof.reads?.child)
                  && Date.parse(starts[0].observed_at) <= Date.parse(result.observed_at)
                  && Date.parse(result.observed_at) <= Date.parse(proof.observed_at)
                  && starts[0].elapsed_ms <= result.elapsed_ms && result.elapsed_ms <= proof.elapsed_ms;
              }
            }
          }
        } catch { /* Missing diagnostics on historical attempts are explicitly unproven. */ }
        return reconcile(attemptId, put, false, existing.stage, confirmationRecorded);
      }
      if (body.action === 'status') return reply({ status: 'not_started' });
      await identity(bibliography);
      const catalog = await get('/v2/site/caracteristica?' + new URLSearchParams({
        produtoPaiCodigo: registration.parent_code,
      }));
      // Both targets must be empty: a child-only preflight could overwrite existing parent data.
      const [parentCurrent, childCurrent] = await Promise.all([
        get(productPath(target.parent)), get(productPath(target.child)),
      ]);
      let draft;
      if(values) {
        const input={parentCode:target.parent,childCode:target.child,values,categoryId:bibliography.category_id,catalogResponse:catalog};
        prepareBibliographicCharacteristics({...input,productResponse:parentCurrent});
        draft=prepareBibliographicCharacteristics({...input,productResponse:childCurrent});
      } else {
        const categoryIds = catalog?.data?.items?.find((x:any)=>x?.codigo===5)?.categorias;
        if(categoryIds!==undefined&&(!Array.isArray(categoryIds)||!categoryIds.every((id:unknown)=>Number.isSafeInteger(id)&&Number(id)>0)
          ||bibliography.category_id===null||!categoryIds.includes(bibliography.category_id)))
          throw new SeoError('author_category_incompatible',409);
        const input={parentCode:target.parent,childCode:target.child,author:target.author,catalogResponse:catalog};
        prepareAuthorCharacteristic({...input,productResponse:parentCurrent});
        draft=prepareAuthorCharacteristic({...input,productResponse:childCurrent});
      }
      if (body.action === 'prepare') return reply({
        status: 'prepared', parentCode: target.parent, childCode: target.child,
        ...responseBibliography,fingerprint:bibliography.snapshot_hash,characteristicId: 5, author: target.author, putPayload: draft.body, contractVerified: draft.contractVerified,
      });
      if (body.fingerprint !== bibliography.snapshot_hash) throw new SeoError('author_bibliography_integrity',409);
      if (request.signal.aborted) throw new SeoError('author_request_cancelled', 409);
      // Migration must be reviewed/applied before any new send. Its absence fails closed, before reserving.
      const previousAttempts = await events('GET', { ...eventScope, event_kind: 'eq.attempt_started' });
      if (previousAttempts.length !== 0) throw new SeoError('author_already_attempted', 409);
      if (remaining() < AUTHOR_TIMEOUTS.minimumSendBudget) throw new SeoError('author_insufficient_time', 503);
      const reservation = {
        registration_id: registration.id, store_id: storeId, actor_id: actor,
        parent_code: target.parent, child_code: target.child,
        id: randomUUID(),characteristic_id: 5,bibliography_hash:bibliography.snapshot_hash,stage:'attempt_started',
      };
      const inserted = await db('POST', {}, reservation);
      if (inserted.length !== 1 || Object.entries(reservation).some(([key,value]) => inserted[0]?.[key] !== value))
        throw new SeoError('author_journal_unavailable', 503);
      const attemptId = reservation.id;
      // A failed/ambiguous reservation or event insert locks the operation, with NO PUT.
      await record(attemptId, 'attempt_started', 'not_started');
      let put: PutObservation = {
        kind: 'indeterminate', ...(expectedIds?{expectedIds}:{}), http: null, json: 'unavailable', updatedIds: [], errorsPresent: null,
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
          put = interpretPut(undefined, response.status, 'not_json');
          if (/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
            try { put = interpretPut(await readLimitedJson(response.body, 64000, responseSignal(response)), response.status); }
            catch (error) {
              put = interpretPut(undefined, response.status, 'invalid');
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
      if (error instanceof Error && /^(bibliographic_(catalog_invalid|category_invalid|value_invalid)_([5-9]|1[0-3])|invalid_bibliographic_values)$/.test(error.message))
        return reply({code:error.message},409);
      if (error instanceof Error && [
        'invalid_author_pilot_target', 'invalid_author_bibliography','author_bibliography_integrity','inconclusive_characteristic_read',
        'author_characteristic_unverified', 'existing_characteristics_require_preservation_review',
      ].includes(error.message)) return reply({ code: error.message }, 409);
      return reply({ code: 'characteristic_read_inconclusive' }, 503);
    }
  };
}
