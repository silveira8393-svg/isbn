import test, { before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixture, pilots } from './helpers/magazordCharacteristicsFixture.mjs';

// Optional engine for ordinary CI; Stage 3 supplies it and must have zero skips.
const cachedModule = resolve('node_modules/.sql-validation/package/dist/index.js');
const modulePath = process.env.ISBN_AUTHOR_PGLITE_MODULE || (existsSync(cachedModule) ? cachedModule : undefined);
const sqlTest = (name, run) => test(name, {
  skip: modulePath ? false : 'Set ISBN_AUTHOR_PGLITE_MODULE to run isolated PostgreSQL validation',
}, run);
let db;
const registration = '33333333-3333-4333-8333-333333333333';
const actor = '11111111-1111-4111-8111-111111111111', store = '22222222-2222-4222-8222-222222222222';
const table = 'public.magazord_author_diagnostic_events';
const accepted = { kind: 'accepted', http: 201, json: 'valid', updatedIds: [5], errorsPresent: false, reason: 'accepted_contract' };
const matched = { http: 200, dataShape: 'array', characteristicCount: 1, author5Found: true, author5ValueMatches: true, reason: 'matched' };
function start(patch = {}) {
  const id = crypto.randomUUID();
  return { id, attempt_id: id, registration_id: registration, store_id: store, actor_id: actor,
    parent_code: 'LVP022', child_code: '9788551006757', event_kind: 'attempt_started',
    prior_state: 'not_started', endpoint: '/v2/site/produto/LVP022/caracteristica',
    observed_at: new Date().toISOString(), elapsed_ms: 1, ...patch };
}
function result(anchor, patch = {}) {
  return { ...anchor, id: crypto.randomUUID(), event_kind: 'put_result', prior_state: 'attempt_started',
    put_result: structuredClone(accepted), ...patch };
}
function readEvent(anchor, patch = {}) {
  return { ...anchor, id: crypto.randomUUID(), event_kind: 'read_result', prior_state: 'put_result',
    reads: { parent: structuredClone(matched), child: structuredClone(matched) },
    outcome: 'accepted_value_confirmed', reason: 'accepted_and_both_reads_match', ...patch };
}
async function insert(value) {
  const columns = Object.keys(value);
  return db.query('insert into ' + table + ' (' + columns.join(',') + ') values (' +
    columns.map((_, i) => '$' + (i + 1)).join(',') + ') returning *',
  Object.values(value).map(v => v !== null && typeof v === 'object' ? JSON.stringify(v) : v));
}
async function rejects(action, code) {
  await db.exec('savepoint rejected_input');
  try {
    await assert.rejects(action, typeof code === 'string' ? { code } : code);
  } finally { await db.exec('rollback to savepoint rejected_input; release savepoint rejected_input;'); }
}
async function eventSource(query) {
  const filters = [...query].filter(([, value]) => value.startsWith('eq.'));
  const allowed = ['registration_id','store_id','actor_id','parent_code','attempt_id','event_kind'];
  assert.ok(filters.every(([key]) => allowed.includes(key)));
  return (await db.query('select * from ' + table + ' where ' +
    filters.map(([key], index) => key + '=$' + (index + 1)).join(' and ') + ' limit 2',
    filters.map(([, value]) => value.slice(3)))).rows;
}
before(async () => {
  if (!modulePath) return;
  const { PGlite } = await import(pathToFileURL(resolve(modulePath)).href);
  db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create role diagnostic_probe;'
    + 'grant usage on schema public to anon,authenticated,service_role,diagnostic_probe;');
  await db.exec(await readFile('supabase/setup/magazord_registration_journal.sql', 'utf8'));
  await db.exec(await readFile('supabase/setup/PROPOSTA_magazord_author_diagnostic_events.sql', 'utf8'));
  console.log('SQL engine:', (await db.query('select version() as version')).rows[0].version);
});
after(async () => { await db?.close(); });
async function seedRegistration(parent, child, id = registration, verified = true) {
  await db.query('insert into public.magazord_registration_jobs '
    + "(id,store_id,actor_id,parent_code,child_code,fingerprint) values ($1,$2,$3,$4,$5,repeat('a',64))",
    [id, store, actor, parent, child]);
  if (verified) for (const stage of ['parent_started','parent_confirmed','child_started','verified'])
    await db.query('update public.magazord_registration_jobs set stage=$1 where id=$2', [stage, id]);
}
beforeEach(async context => {
  if (!db) return;
  await db.exec('begin');
  const pilot = context.name.startsWith('LVP021:') ? pilots[0] : context.name.startsWith('LVP023 ')
    ? { parent: 'LVP023', child: '9780000000002' } : pilots[1];
  await seedRegistration(pilot.parent, pilot.child);
});
afterEach(async () => { if (db) await db.exec('rollback'); });

sqlTest('valid sequence, PostgreSQL constraints and indexes are present', async () => {
  const anchor = start(); await insert(anchor); await insert(result(anchor)); await insert(readEvent(anchor));
  assert.equal((await db.query('select * from ' + table)).rows.length, 3);
  await rejects(() => insert(readEvent(anchor)), '23505');
  const indexes = (await db.query("select indexname from pg_indexes where tablename='magazord_author_diagnostic_events'")).rows;
  assert.ok(indexes.some(row => row.indexname === 'magazord_author_one_diagnostic_attempt'));
  assert.ok(indexes.some(row => row.indexname === 'magazord_author_one_put_result'));
});
sqlTest('unique attempt, unique PUT, FK, registration stage and scope reject invalid events', async () => {
  const anchor = start(); await insert(anchor);
  await rejects(() => insert(start()), '23505');
  const put = result(anchor); await insert(put);
  await rejects(() => insert(result(anchor)), '23505');
  await rejects(() => insert(result(anchor, { attempt_id: crypto.randomUUID() })));
  await rejects(() => insert(start({ registration_id: crypto.randomUUID() })));
  for (const patch of [{ store_id: crypto.randomUUID() }, { actor_id: crypto.randomUUID() },
    { child_code: 'wrong' }, { endpoint: '/wrong' }, { parent_code: 'LVP023' }])
    await rejects(() => insert(start(patch)));
  const unverified = crypto.randomUUID();
  await seedRegistration(pilots[0].parent, pilots[0].child, unverified, false);
  await rejects(() => insert(start({ registration_id: unverified, parent_code: pilots[0].parent,
    child_code: pilots[0].child, endpoint: '/v2/site/produto/LVP021/caracteristica' })), '23514');
});
sqlTest('NULL, fractions, extra fields and fake accepted JSON never pass validation', async () => {
  const anchor = start(); await insert(anchor);
  const cases = [
    { kind: null }, { json: null }, { reason: null }, { updatedIds: [5.1] },
    { updatedIds: [9007199254740992] }, { updatedIds: null }, { updatedIds: 'not-array' },
    { http: 201.5 }, { http: null }, { http: 200 }, { errorsPresent: true },
    { reason: 'timeout' }, { authorization: 'must not store' },
  ];
  for (const patch of cases)
    await rejects(() => insert(result(anchor, { put_result: { ...accepted, ...patch } })), '23514');
});
sqlTest('invalid GET types and fabricated persistence confirmation never pass', async () => {
  const anchor = start(); await insert(anchor); await insert(result(anchor));
  for (const patch of [{ reason: null }, { dataShape: null }, { http: 200.5 }, { characteristicCount: 1.5 },
    { author5Found: false }, { http: 403 }, { token: 'forbidden' }]) {
    const event = readEvent(anchor);
    Object.assign(event.reads.parent, patch);
    await rejects(() => insert(event), '23514');
  }
  const noMatch = readEvent(anchor); noMatch.reads.parent.author5ValueMatches = false;
  noMatch.reads.parent.reason = 'divergent_or_invalid';
  await rejects(() => insert(noMatch), '23514');
});
sqlTest('read cannot precede PUT evidence or claim confirmation for rejected PUT', async () => {
  const anchor = start(); await insert(anchor);
  await rejects(() => insert(readEvent(anchor)), '23514');
  await insert(result(anchor, { put_result: { kind: 'rejected', http: 403, json: 'valid',
    updatedIds: [], errorsPresent: null, reason: 'http_rejected' } }));
  await rejects(() => insert(readEvent(anchor)), '23514');
});
sqlTest('RLS and grants are independent, anon/authenticated cannot access, service is append-only', async () => {
  const anchor = start(); await insert(anchor);
  assert.equal((await db.query("select relrowsecurity from pg_class where oid=$1::regclass", [table])).rows[0].relrowsecurity, true);
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set local role ' + role);
    await rejects(() => db.query('select * from ' + table), '42501');
    await rejects(() => insert(result(anchor)), '42501');
    await db.exec('reset role');
  }
  await db.exec('grant select,insert on ' + table + ' to diagnostic_probe;'
    + 'grant select on public.magazord_registration_jobs to diagnostic_probe;'
    + 'create policy probe_commercial_read on public.magazord_registration_jobs for select to diagnostic_probe using (true);'
    + 'grant execute on function public.magazord_author_json_integer(jsonb,numeric,numeric),'
    + 'public.magazord_author_valid_put(jsonb),public.magazord_author_valid_read(jsonb) to diagnostic_probe;'
    + 'set local role diagnostic_probe');
  assert.equal((await db.query('select * from ' + table)).rows.length, 0);
  await rejects(() => insert(start()), { code: '42501', message: /row-level security/ });
  await db.exec('reset role;set local role service_role');
  assert.equal((await db.query('select * from ' + table)).rows.length, 1);
  await insert(result(anchor));
  for (const sql of ['update ' + table + ' set elapsed_ms=2', 'delete from ' + table, 'truncate ' + table])
    await rejects(() => db.exec(sql), '42501');
  await db.exec('reset role');
  for (const sql of ['update ' + table + ' set elapsed_ms=2', 'delete from ' + table, 'truncate ' + table])
    await rejects(() => db.exec(sql), '23514');
});
for (const pilot of pilots) sqlTest(pilot.parent + ': actual backend JSON inserts as service_role into PostgreSQL', async () => {
  await db.exec('set local role service_role');
  const f = fixture(pilot, { eventSink: insert, eventSource, throwEventError: true });
  const response = await f.act('send');
  assert.equal(response.body.outcome, 'accepted_value_confirmed');
  assert.equal(response.body.journalRecorded, true);
  assert.equal((await db.query('select * from ' + table)).rows.length, 3);
  await f.act('status'); await f.act('send');
  assert.equal(f.puts, 1);
});
for (const failEvent of ['attempt_started', 'put_result', 'read_result'])
  sqlTest('SQL persistence failure at ' + failEvent + ' never unlocks a duplicate PUT', async () => {
    await db.exec('set local role service_role');
    const f = fixture(undefined, { eventSource, eventSink: async event => {
      await db.exec('savepoint diagnostic_write');
      try {
        await insert(event.event_kind === failEvent ? { ...event, elapsed_ms: -1 } : event);
        await db.exec('release savepoint diagnostic_write');
      } catch (error) {
        await db.exec('rollback to savepoint diagnostic_write; release savepoint diagnostic_write;');
        assert.equal(error.code, '23514');
        throw error;
      }
    } });
    await f.act('send');
    const previous = f.puts;
    await f.act('send'); await f.act('status');
    assert.equal(f.puts, previous);
    assert.equal(f.puts, failEvent === 'attempt_started' ? 0 : 1);
    assert.equal(f.job.stage, 'attempt_started');
  });

sqlTest('foreign keys enforce integrity independently of the application trigger', async () => {
  await db.exec('alter table ' + table + ' disable trigger user');
  await rejects(() => insert(start({ registration_id: crypto.randomUUID() })), '23503');
  const anchor = start(); await insert(anchor);
  await rejects(() => insert(result(anchor, { attempt_id: crypto.randomUUID() })), '23503');
  await db.exec('alter table ' + table + ' enable trigger user');
});
sqlTest('SQL stays compatible with the backend for all refusal, uncertain and asymmetric GET outcomes', async () => {
  await db.exec('set local role service_role');
  const cases = [
    ...[400,401,403,422].map(putHttp => ({ putHttp, current: { parent: 'empty', child: 'empty' } })),
    ...['lost','timeout','invalid_json','not_json'].map(put => ({ put })),
    { putBody: { status: 'success', data: { caracteristicasAtualizadas: [5], erros: [{}] } } },
    ...[
      { parent: 'match', child: 'empty' }, { parent: 'empty', child: 'match' },
      { parent: 'divergent', child: 'divergent' }, { parent: 'unavailable', child: 'unavailable' },
      { parent: 'duplicate', child: 'match' }, { parent: 'invalid_type', child: 'match' },
      { parent: 'object', child: 'object' },
    ].map(current => ({ current })),
  ];
  for (const config of cases) {
    await db.exec('savepoint backend_scenario');
    const f = fixture(undefined, { ...config, eventSink: insert, eventSource, throwEventError: true });
    const response = await f.act('send');
    assert.equal(response.body.journalRecorded, true, JSON.stringify(config));
    f.setCurrent({ parent: 'match', child: 'match' });
    assert.equal((await f.act('status')).body.outcome, 'value_found_unproven');
    assert.equal((await db.query('select count(*)::integer as n from ' + table)).rows[0].n, 4);
    await db.exec('rollback to savepoint backend_scenario;release savepoint backend_scenario');
  }
});
sqlTest('committed diagnostic followed by lost acknowledgement never causes another PUT', async () => {
  await db.exec('set local role service_role');
  const f = fixture(undefined, { eventSource, eventSink: async event => {
    await insert(event);
    if (event.event_kind === 'put_result') throw new Error('mock acknowledgement lost after commit');
  } });
  const first = await f.act('send');
  assert.equal(first.body.journalRecorded, false);
  const later = await f.act('status');
  assert.equal(later.body.put.kind, 'accepted', 'Persisted evidence must be read back from PostgreSQL');
  await f.act('send');
  assert.equal(f.puts, 1);
});
sqlTest('LVP023 is not implicitly authorized by either SQL or the backend', async () => {
  await rejects(() => insert(start({ parent_code: 'LVP023', child_code: '9780000000002',
    endpoint: '/v2/site/produto/LVP023/caracteristica' })), '23514');
  const f = fixture({ parent: 'LVP023', child: '9780000000002', author: 'FICTITIOUS AUTHOR', table: 'forbidden' });
  assert.equal((await f.act('send')).body.code, 'registration_not_verified');
  assert.equal(f.puts, 0); assert.equal(f.job, undefined);
});
