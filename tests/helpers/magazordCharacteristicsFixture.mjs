import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mfaToken } from './mfa.mjs';

const output = await build({ entryPoints: ['server/magazordCharacteristics.ts'], bundle: true,
  write: false, platform: 'node', format: 'esm', target: 'node24' });
const { createMagazordCharacteristicsFunction } = await import(
  'data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].text).toString('base64'));
const uid = '11111111-1111-4111-8111-111111111111';
const store = '22222222-2222-4222-8222-222222222222';
const registrationId = '33333333-3333-4333-8333-333333333333';
const base = 'https://homologacaosilveiralab.painel.magazord.com.br/api';
const accepted = { status: 'success', data: { msg: 'captured contract',
  caracteristicasAtualizadas: [5], erros: [] } };
export const pilots = [
  { parent: 'LVP021', child: '9786583856166', author: 'LUIS EDUARDO DE SOUZA', table: 'magazord_author_pilot_jobs' },
  { parent: 'LVP022', child: '9788551006757', author: 'NEIL GAIMAN', table: 'magazord_author_pilot_lvp022_jobs' },
];
export function fixture(pilot = pilots[1], config = {}) {
  const calls = [], events = [];
  let job = config.legacy ? { registration_id: registrationId, store_id: store, actor_id: uid,
    parent_code: pilot.parent, child_code: pilot.child, characteristic_id: 5,
    expected_value: pilot.author, stage: config.legacyStage || 'uncertain' } : undefined;
  let puts = 0, current = config.current || { parent: 'match', child: 'match' };
  const env = { MAGAZORD_BASE_URL: base, MAGAZORD_STORE_ID: store,
    MAGAZORD_API_USER: 'fixture-user', MAGAZORD_API_PASSWORD: 'fixture-secret',
    VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feature/magazord-homologacao-etapa3',
    SUPABASE_URL: 'https://auth.invalid', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', ...config.env };
  function getBody(mode) {
    if (mode === 'unavailable') return new Response('', { status: 503 });
    if (mode === 'object') return Response.json({ status: 'success', data: {} });
    const author = { codigo: 5, tipo: 3, tipoDescricao: 'Texto', valor: pilot.author };
    return Response.json({ status: 'success', data: mode === 'empty' ? [] :
      mode === 'duplicate' ? [author, { ...author, valor: 'other' }] :
      [{ ...author, ...(mode === 'divergent' ? { valor: 'other' } : {}),
        ...(mode === 'invalid_type' ? { tipo: 1 } : {}) }] });
  }
  const fetcher = async (target, init = {}) => {
    const url = new URL(target), method = init.method;
    const value = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: url.href, method, value });
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal instanceof AbortSignal);
    if (url.origin === 'https://auth.invalid') {
      if (url.pathname === '/auth/v1/user') return Response.json({ id: uid });
      if (url.pathname === '/rest/v1/profiles') return Response.json([{ id: uid, active: true }]);
      if (url.pathname === '/rest/v1/store_users') return Response.json([{ user_id: uid, store_id: store, role: 'operator', active: true }]);
      if (url.pathname === '/rest/v1/stores') return Response.json([{ id: store, active: true }]);
      if (url.pathname === '/rest/v1/magazord_registration_jobs') {
        assert.equal(method, 'GET');
        return Response.json([{ id: registrationId, parent_code: pilot.parent, child_code: pilot.child }]);
      }
      if (url.pathname === '/rest/v1/' + pilot.table) {
        assert.equal(init.headers.apikey, 'sb_secret_fixture');
        if (method === 'GET') return Response.json(job ? [job] : []);
        assert.equal(method, 'POST', 'Original journals must NEVER be patched/deleted');
        if (job) return new Response('', { status: 409 });
        job = structuredClone(value);
        config.onReserve?.();
        return Response.json([job], { status: 201 });
      }
      if (url.pathname === '/rest/v1/magazord_author_diagnostic_events') {
        if (config.noDiagnostics) return new Response('', { status: 404 });
        if (method === 'GET' && config.eventSource) return Response.json(await config.eventSource(url.searchParams));
        if (method === 'GET') return Response.json(events.filter(event =>
          [...url.searchParams].every(([key, criterion]) =>
            !criterion.startsWith('eq.') || event[key] === criterion.slice(3))));
        assert.equal(method, 'POST');
        if (config.failEvent === value.event_kind) return new Response('', { status: 503 });
        if (value.event_kind === 'attempt_started' && events.some(e => e.event_kind === value.event_kind))
          return new Response('', { status: 409 });
        if (config.eventSink) {
          try { await config.eventSink(value); }
          catch (error) {
            if (config.throwEventError) throw error;
            return new Response('', { status: 503 });
          }
        }
        events.push(structuredClone(value));
        return Response.json([value], { status: 201 });
      }
      assert.fail('Unexpected mock database path: ' + url.pathname);
    }
    assert.equal(url.origin + '/api', base);
    assert.equal(init.headers.Authorization, 'Basic ' + Buffer.from('fixture-user:fixture-secret').toString('base64'));
    if (method === 'PUT') {
      puts++;
      assert.ok(job, 'Must durably reserve BEFORE PUT');
      assert.ok(events.some(event => event.event_kind === 'attempt_started'), 'Must journal attempt BEFORE PUT');
      assert.equal(url.pathname, '/api/v2/site/produto/' + pilot.parent + '/caracteristica');
      assert.equal(init.headers['Content-Type'], 'application/json');
      assert.deepEqual(value, { caracteristicas: [{ caracteristica: 5, valor: pilot.author }] });
      config.onPut?.();
      if (config.put === 'stalled_body') return new Response(new ReadableStream({ start() {} }),
        { status: 201, headers: { 'Content-Type': 'application/json' } });
      if (config.put === 'timeout') throw new DOMException('fixture timeout', 'TimeoutError');
      if (config.put === 'actual_timeout') return new Promise((_, reject) =>
        init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }));
      if (config.put === 'lost') throw new TypeError('fixture response lost');
      if (config.put === 'invalid_json') return new Response('{', { status: 201, headers: { 'Content-Type': 'application/json' } });
      if (config.put === 'not_json') return new Response('not json', { status: 201, headers: { 'Content-Type': 'text/html' } });
      return Response.json(config.putBody || accepted, { status: config.putHttp || 201 });
    }
    assert.equal(method, 'GET', 'No other Magazord method permitted');
    if (url.pathname === '/api/v2/site/caracteristica') return Response.json({
      status: 'success', data: { items: [{ codigo: 5, nome: 'Autor', tipo: 3, tipoDescricao: 'Texto', ativo: true }], has_more: false },
    });
    const side = url.pathname.includes('/' + pilot.parent + '/') ? 'parent' : 'child';
    assert.equal(url.pathname, '/api/v2/site/produto/' + pilot[side] + '/caracteristica');
    return getBody(!job && puts === 0 ? config.preflight?.[side] || 'empty' : current[side]);
  };
  const handler = createMagazordCharacteristicsFunction({ env, fetcher, now: config.now });
  const request = (action, extra = {}) => new Request('https://isbn.invalid/api/magazord/price?characteristic=1', {
    method: 'POST', headers: { Origin: 'https://isbn.invalid', Authorization: 'Bearer ' + mfaToken(uid),
      'x-isbn-store-id': store, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, registrationId, ...(action === 'send' ? { confirm: true } : {}) }), ...extra,
  });
  const act = async (action, extra) => {
    const response = await handler(request(action, extra));
    return { http: response.status, body: await response.json() };
  };
  return { act, handler, request, calls, events, get puts() { return puts; }, get job() { return job; },
    setCurrent(value) { current = value; } };
}
