import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mfaToken } from './mfa.mjs';

const output = await build({ stdin:{resolveDir:process.cwd(),contents:"export * from './server/magazordCharacteristics';export * from './server/magazordAuthorBibliography';"}, bundle: true,
  write: false, platform: 'node', format: 'esm', target: 'node24' });
const { createMagazordCharacteristicsFunction,authorBibliographyHash } = await import(
  'data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].text).toString('base64'));
const uid = '11111111-1111-4111-8111-111111111111';
const store = '22222222-2222-4222-8222-222222222222';
const registrationId = '33333333-3333-4333-8333-333333333333';
const base = 'https://homologacaosilveiralab.painel.magazord.com.br/api';
const accepted = { status: 'success', data: { msg: 'captured contract',
  caracteristicasAtualizadas: [5], erros: [] } };
export const pilots = [
  {parent:'LVP023',child:'9788528617931',author:'DANIEL WALLACE',title:'STAR WARS - LIVRO DOS SITH - BERTRAND',table:'magazord_author_jobs'},
  {parent:'LVP024',child:'9788535914849',author:'GEORGE ORWELL',title:'1984',table:'magazord_author_jobs'},
];
export {authorBibliographyHash};
export function fixture(pilot = pilots[0], config = {}) {
  const calls = [], events = [];
  let metadata=config.noBibliography?undefined:{
    registration_id:registrationId,store_id:store,actor_id:uid,registration_fingerprint:'a'.repeat(64),
    parent_code:pilot.parent,child_code:pilot.child,title:pilot.title,isbn:pilot.child,
    author:pilot.author,category_id:7,snapshot_hash:'',
  };
  if(metadata) metadata.snapshot_hash=authorBibliographyHash(metadata);
  if(metadata && config.metadataPatch) Object.assign(metadata,config.metadataPatch);
  let job = config.legacy ? { registration_id: registrationId, store_id: store, actor_id: uid,
    parent_code: pilot.parent, child_code: pilot.child, characteristic_id: 5,
    bibliography_hash:metadata?.snapshot_hash,stage:'attempt_started',id:crypto.randomUUID() } : undefined;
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
        return Response.json([{id:registrationId,parent_code:pilot.parent,child_code:pilot.child,
          store_id:store,actor_id:uid,stage:'verified',fingerprint:'a'.repeat(64),...config.registrationPatch}]);
      }
      if (url.pathname.startsWith('/rest/v1/magazord_author_') && config.storage) {
        try { return Response.json(await config.storage(url.pathname.split('/').pop(),method,url.searchParams,value)); }
        catch(error) { if(config.throwStorageError) throw error; return new Response('',{status:error.code==='23505'?409:503}); }
      }
      if (url.pathname === '/rest/v1/magazord_author_bibliography') {
        if (config.failMetadata) return new Response('',{status:503});
        if (method==='GET') return Response.json(metadata?[metadata]:[]);
        assert.equal(method,'POST');
        if(metadata)return new Response('',{status:409});
        metadata=structuredClone(value);return Response.json([metadata],{status:201});
      }
      if (url.pathname === '/rest/v1/' + pilot.table) {
        assert.equal(init.headers.apikey, 'sb_secret_fixture');
        if (method === 'GET') return Response.json(job ? [{...job,...config.jobReadPatch}] : []);
        assert.equal(method, 'POST', 'Original journals must NEVER be patched/deleted');
        if (job) return new Response('', { status: 409 });
        job = structuredClone(value);
        config.onReserve?.();
        if (config.lostReservation) throw new TypeError('fixture reservation response lost');
        return Response.json([{...job,...config.jobInsertPatch}], { status: 201 });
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
      assert.ok(job || config.storage, 'Must durably reserve BEFORE PUT');
      assert.ok(config.storage || events.some(event => event.event_kind === 'attempt_started'), 'Must journal attempt BEFORE PUT');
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
      status: 'success', data: { items: [{codigo:5,nome:'Autor',tipo:3,tipoDescricao:'Texto',ativo:true,categorias:[7],...config.catalogPatch}], has_more: false },
    });
    if (url.pathname==='/api/v2/site/produto/'+pilot.parent) return Response.json({
      status:'success',data:{codigo:pilot.parent,nome:pilot.title,categorias:[7],...config.parentPatch}});
    if (url.pathname==='/api/v2/site/produtoDerivacoes') return Response.json({
      status:'success',data:{page:1,limit:100,has_more:false,total:1,items:[
        {codigo:pilot.child,nome:pilot.title,tipoRegistro:'filho',agrupador:pilot.parent,ean:pilot.child,...config.childPatch}
      ]}});
    const side = url.pathname.includes('/' + pilot.parent + '/') ? 'parent' : 'child';
    assert.equal(url.pathname, '/api/v2/site/produto/' + pilot[side] + '/caracteristica');
    return getBody(!job && puts === 0 ? config.preflight?.[side] || 'empty' : current[side]);
  };
  const handler = createMagazordCharacteristicsFunction({ env, fetcher, now: config.now });
  const request = (action, extra = {}) => new Request('https://isbn.invalid/api/magazord/price?characteristic=1', {
    method: 'POST', headers: { Origin: 'https://isbn.invalid', Authorization: 'Bearer ' + mfaToken(uid),
      'x-isbn-store-id': store, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, registrationId, ...(action==='send'?{confirm:true,fingerprint:metadata?.snapshot_hash}:action==='capture'
      ?{confirm:true,bibliography:{title:pilot.title,isbn:pilot.child,author:pilot.author}}:{}) }), ...extra,
  });
  const act = async (action, extra) => {
    const response = await handler(request(action, extra));
    return { http: response.status, body: await response.json() };
  };
  return { act, handler, request, calls, events, get metadata(){return metadata;},get puts() { return puts; }, get job() { return job; },
    setCurrent(value) { current = value; } };
}
