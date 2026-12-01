import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, pilots } from './helpers/magazordCharacteristicsFixture.mjs';

for (const pilot of pilots) {
  test(pilot.parent + ': valid captured 201 + BOTH strict GETs confirms, persists sanitized evidence, never duplicates', async () => {
    const f = fixture(pilot);
    const result = await f.act('send');
    assert.equal(result.http, 200);
    assert.equal(result.body.outcome, 'accepted_value_confirmed');
    assert.equal(result.body.journalRecorded, true);
    assert.equal(result.body.put.kind, 'accepted');
    assert.equal(f.events.length, 3);
    assert.deepEqual(f.events.map(e => e.event_kind), ['attempt_started', 'put_result', 'read_result']);
    const oldJob = structuredClone(f.job);
    await f.act('send'); await f.act('status');
    assert.equal(f.puts, 1);
    assert.deepEqual(f.job, oldJob);
    const diagnostics = JSON.stringify(f.events);
    for (const secret of ['fixture-user', 'fixture-secret', 'sb_secret_fixture', 'Bearer', pilot.author, 'captured contract'])
      assert.ok(!diagnostics.includes(secret), 'Unnecessary sensitive value in diagnostics');
  });
  for (const status of [400, 401, 403, 422]) test(pilot.parent + ': HTTP ' + status + ' is refusal, retained after later GET', async () => {
    const f = fixture(pilot, { putHttp: status, current: { parent: 'empty', child: 'empty' } });
    const result = await f.act('send');
    assert.equal(result.body.outcome, 'put_rejected');
    assert.equal(result.body.put.http, status);
    assert.equal((await f.act('status')).body.outcome, 'put_rejected');
    assert.equal(f.puts, 1);
  });
}
test('201 with individual errors is rejected even when a value is visible', async () => {
  const f = fixture(undefined, { putBody: { status: 'success', data: { caracteristicasAtualizadas: [5], erros: [{ secret: 'do not store' }] } } });
  assert.equal((await f.act('send')).body.outcome, 'put_rejected');
  assert.ok(!JSON.stringify(f.events).includes('do not store'));
});
for (const mode of ['timeout', 'lost', 'invalid_json', 'not_json']) test(mode + ': no retry, indeterminate despite current value', async () => {
  const f = fixture(undefined, { put: mode });
  assert.equal((await f.act('send')).body.outcome, 'indeterminate');
  assert.equal((await f.act('status')).body.outcome, 'value_found_unproven');
  assert.equal(f.puts, 1);
});
test('actual PUT deadline aborts mock transport and remains locked', async () => {
  const f = fixture(undefined, { put: 'actual_timeout', current: { parent: 'empty', child: 'empty' } });
  assert.equal((await f.act('send')).body.put.reason, 'timeout');
  await f.act('send'); assert.equal(f.puts, 1);
});
for (const current of [
  { parent: 'match', child: 'empty' }, { parent: 'empty', child: 'match' },
  { parent: 'divergent', child: 'divergent' }, { parent: 'unavailable', child: 'unavailable' },
  { parent: 'match', child: 'invalid_type' }, { parent: 'duplicate', child: 'match' },
  { parent: 'object', child: 'object' },
]) test('strict GET pair ' + JSON.stringify(current) + ' keeps accepted PUT pending', async () => {
  const f = fixture(undefined, { current });
  const result = await f.act('send');
  assert.equal(result.body.outcome, 'accepted_pending_get');
  assert.equal(result.body.status, 'uncertain');
  assert.equal(result.body.put.kind, 'accepted');
});
for (const pilot of pilots) for (const stage of ['uncertain', 'confirmed']) test(pilot.parent + ': legacy ' + stage + '/manual author never proves old PUT', async () => {
  const f = fixture(pilot, { legacy: true, legacyStage: stage });
  const oldJob = structuredClone(f.job);
  const result = await f.act('status');
  assert.equal(result.body.outcome, 'value_found_unproven');
  assert.equal(result.body.put, null);
  await f.act('send');
  assert.equal(f.puts, 0); assert.deepEqual(f.job, oldJob);
});
test('manual change after refused attempt is found but not attributed', async () => {
  const f = fixture(undefined, { putHttp: 403, current: { parent: 'empty', child: 'empty' } });
  await f.act('send');
  f.setCurrent({ parent: 'match', child: 'match' });
  const later = await f.act('status');
  assert.equal(later.body.outcome, 'value_found_unproven');
  assert.equal(later.body.put.kind, 'rejected'); assert.equal(f.puts, 1);
});
test('parallel duplicate sends race through durable reservation, only one PUT', async () => {
  const f = fixture();
  const results = await Promise.all([f.act('send'), f.act('send')]);
  assert.equal(f.puts, 1);
  assert.ok(results.some(result => result.http === 409));
});
test('nonempty parent preflight prevents child-empty overwrite', async () => {
  const f = fixture(undefined, { preflight: { parent: 'match', child: 'empty' } });
  assert.equal((await f.act('send')).body.code, 'existing_characteristics_require_preservation_review');
  assert.equal(f.puts, 0); assert.equal(f.job, undefined);
});
test('missing proposed migration stops send BEFORE reservation', async () => {
  const f = fixture(undefined, { noDiagnostics: true });
  assert.equal((await f.act('send')).body.code, 'author_diagnostics_unavailable');
  assert.equal(f.job, undefined); assert.equal(f.puts, 0);
});
test('failed start event locks reservation without sending PUT', async () => {
  const f = fixture(undefined, { failEvent: 'attempt_started' });
  assert.equal((await f.act('send')).body.code, 'author_diagnostics_unavailable');
  await f.act('send'); assert.ok(f.job); assert.equal(f.puts, 0);
});
test('failed result persistence remains locked and explicitly reports missing journal', async () => {
  const f = fixture(undefined, { failEvent: 'put_result' });
  const result = await f.act('send');
  assert.equal(result.body.journalRecorded, false);
  assert.equal((await f.act('status')).body.outcome, 'value_found_unproven');
  assert.equal(f.puts, 1);
});
test('insufficient deadline budget stops BEFORE reservation', async () => {
  let clock = 0;
  const f = fixture(undefined, { now: () => { const value = clock; clock = 20000; return value; } });
  assert.equal((await f.act('send')).body.code, 'author_insufficient_time');
  assert.equal(f.job, undefined); assert.equal(f.puts, 0);
});
test('cancelled before dispatch keeps durable lock and sends no PUT', async () => {
  const controller = new AbortController();
  const f = fixture(undefined, { onReserve: () => controller.abort() });
  assert.equal((await f.act('send', { signal: controller.signal })).body.outcome, 'indeterminate');
  await f.act('send'); assert.equal(f.puts, 0);
});
test('prepare/status without attempt do no writes; production and wrong branch stay blocked', async () => {
  const f = fixture();
  assert.equal((await f.act('prepare')).body.status, 'prepared');
  assert.equal((await f.act('status')).body.status, 'not_started');
  assert.ok(f.calls.every(call => call.method === 'GET'));
  for (const env of [{ VERCEL_ENV: 'production' }, { VERCEL_GIT_COMMIT_REF: 'investigacao/magazord-caracteristicas' }]) {
    const blocked = fixture(undefined, { env });
    assert.equal((await blocked.act('send')).http, 403);
    assert.equal(blocked.calls.length, 0);
  }
});

test('deadline includes a stalled PUT JSON body, retains HTTP 201 without claiming acceptance', async () => {
  const f = fixture(undefined, { put: 'stalled_body', current: { parent: 'empty', child: 'empty' } });
  const result = await f.act('send');
  assert.equal(result.body.put.http, 201);
  assert.equal(result.body.put.reason, 'timeout');
  assert.equal(result.body.outcome, 'indeterminate');
  await f.act('send'); assert.equal(f.puts, 1);
});
test('client disconnect after PUT dispatch does not cancel evidence collection or repeat PUT', async () => {
  const controller = new AbortController();
  const f = fixture(undefined, { onPut: () => controller.abort() });
  const result = await f.act('send', { signal: controller.signal });
  assert.equal(result.body.outcome, 'accepted_value_confirmed');
  await f.act('send'); assert.equal(f.puts, 1);
});
