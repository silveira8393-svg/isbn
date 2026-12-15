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
    assert.equal((await f.act('send')).body.status, 'confirmed');
    assert.equal((await f.act('status')).body.status, 'confirmed');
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

const jointBibliography = count => ({title:pilots[0].title,isbn:pilots[0].child,author:pilots[0].author,condition:'novo',
  bibliographic_values:{'5':pilots[0].author,'6':'Editora','7':'2020','8':'Português','9':'200','10':'Brochura',
    '11':pilots[0].child,'12':pilots[0].child,...(count===9?{'13':'1'}:{})}});
for (const count of [8,9]) test(count+' fields: real handler preserves original confirmation on repeated status/send without another PUT',async()=>{
  const f=fixture(undefined,{bibliography:jointBibliography(count)});
  const sent=await f.act('send');assert.equal(sent.body.status,'confirmed');
  const original=structuredClone(f.events),job=structuredClone(f.job);
  for(const action of ['status','status','send','status']) {
    const response=await f.act(action);assert.equal(response.http,200);assert.equal(response.body.status,'confirmed');
    assert.equal(response.body.confirmationRecorded,true);assert.equal(response.body.currentVerification,'matched');
    assert.equal(response.body.diagnostic.child.fields.length,count);assert.equal(response.body.fingerprint,f.metadata.snapshot_hash);
  }
  assert.equal(f.puts,1);assert.deepEqual(f.events.slice(0,3),original);assert.deepEqual(f.job,job);
});

for(const [name,mutate] of [
  ['missing confirmation',f=>f.events.splice(2,1)],
  ['missing PUT',f=>f.events.splice(1,1)],
  ['missing start',f=>f.events.splice(0,1)],
  ['wrong attempt',f=>{f.events[2].attempt_id=crypto.randomUUID();}],
  ['wrong registration',f=>{f.events[2].registration_id=crypto.randomUUID();}],
  ['wrong store',f=>{f.events[2].store_id=crypto.randomUUID();}],
  ['wrong actor',f=>{f.events[2].actor_id=crypto.randomUUID();}],
  ['wrong parent',f=>{f.events[2].parent_code='OTHER';}],
  ['wrong child',f=>{f.events[2].child_code='OTHER';}],
  ['wrong hash',f=>{f.events[2].bibliography_hash='b'.repeat(64);}],
  ['wrong endpoint',f=>{f.events[2].endpoint='/other';}],
  ['later confirmation',f=>{f.events[2].prior_state='attempt_started';}],
  ['wrong outcome',f=>{f.events[2].outcome='value_found_unproven';}],
  ['wrong reason',f=>{f.events[2].reason='later_presence_not_attributable';}],
  ['invalid event ID',f=>{f.events[2].id='invalid';}],
  ['invalid timestamp',f=>{f.events[2].observed_at='invalid';}],
  ['reversed evidence',f=>{f.events[2].elapsed_ms=-1;}],
  ['duplicate proof',f=>{f.events.push({...structuredClone(f.events[2]),id:crypto.randomUUID()});}],
  ['parent not matched',f=>{f.events[2].reads.parent.fields[1].valueMatches=false;}],
  ['child not matched',f=>{f.events[2].reads.child.allValuesMatch=false;}],
  ['invalid original HTTP',f=>{f.events[2].reads.parent.http=503;}],
  ['invalid original count',f=>{f.events[2].reads.child.characteristicCount=9.5;}],
  ['wrong PUT binding',f=>{f.events[1].actor_id=crypto.randomUUID();}],
  ['different PUT fields',f=>{f.events[1].put_result.expectedIds=[5];f.events[1].put_result.updatedIds=[5];}],
]) test('original proof fails closed: '+name,async()=>{
  const f=fixture(undefined,{bibliography:jointBibliography(9)});assert.equal((await f.act('send')).body.status,'confirmed');
  mutate(f);const result=await f.act('status');assert.notEqual(result.body.status,'confirmed');
  assert.equal(result.body.confirmationRecorded,false);assert.equal(f.puts,1);
});

for(const [current,verification] of [
  [{parent:'match',child:'wrong_13'},'divergent'],[{parent:'empty',child:'match'},'divergent'],
  [{parent:'match',child:'unavailable'},'inconclusive'],[{parent:'object',child:'match'},'inconclusive'],
]) test('current verification blocks without deleting original proof: '+verification+JSON.stringify(current),async()=>{
  const f=fixture(undefined,{bibliography:jointBibliography(9)});await f.act('send');
  const original=structuredClone(f.events[2]);f.setCurrent(current);
  const later=await f.act('status');assert.equal(later.body.status,'uncertain');
  assert.equal(later.body.confirmationRecorded,true);assert.equal(later.body.currentVerification,verification);
  assert.deepEqual(f.events[2],original);assert.equal(f.puts,1);
  f.setCurrent({parent:'match',child:'match'});assert.equal((await f.act('status')).body.status,'confirmed');assert.equal(f.puts,1);
});

test('later matching values cannot create original confirmation after incomplete immediate GETs',async()=>{
  const f=fixture(undefined,{bibliography:jointBibliography(8),current:{parent:'match',child:'empty'}});
  assert.equal((await f.act('send')).body.status,'uncertain');f.setCurrent({parent:'match',child:'match'});
  for(let i=0;i<2;i++){const later=await f.act('status');assert.equal(later.body.status,'uncertain');assert.equal(later.body.confirmationRecorded,false);}
  assert.equal(f.puts,1);
});

test('changed registration fingerprint or bibliography snapshot cannot reuse confirmed proof',async()=>{
 for(const key of ['registration_fingerprint','snapshot_hash']){
  const f=fixture(undefined,{bibliography:jointBibliography(9)});await f.act('send');f.metadata[key]='b'.repeat(64);
  assert.equal((await f.act('status')).body.code,'author_bibliography_integrity');assert.equal(f.puts,1);
 }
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
for (const parent of ['LVP021','LVP022','lvp021','lvp022'])
  test(parent+': historical target is permanently blocked before persistence or PUT',async()=>{
    const f=fixture({...pilots[0],parent});
    for(const action of ['capture','prepare','send','status'])
      assert.equal((await f.act(action)).body.code,'historical_author_blocked');
    assert.equal(f.puts,0);assert.equal(f.job,undefined);
    assert.ok(f.calls.every(call=>call.method==='GET'));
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

test('bibliography capture verifies product identity and persists an immutable, scoped snapshot',async()=>{
  const f=fixture(undefined,{noBibliography:true});
  assert.equal((await f.act('prepare')).body.status,'bibliography_missing');
  const captured=await f.act('capture');
  assert.equal(captured.body.status,'captured');assert.equal(f.metadata.author,'DANIEL WALLACE');
  assert.equal((await f.act('send')).body.outcome,'accepted_value_confirmed');
  assert.equal(f.puts,1);
});
for(const config of [
  {metadataPatch:{author:'WRONG AUTHOR'}},{metadataPatch:{store_id:'44444444-4444-4444-8444-444444444444'}},
  {registrationPatch:{actor_id:'44444444-4444-4444-8444-444444444444'}},
  {parentPatch:{nome:'OTHER BOOK'}},{childPatch:{agrupador:'OTHER PARENT'}},
  {childPatch:{ean:'9788535914849'}},{catalogPatch:{categorias:[99]}},{parentPatch:{categorias:[8]}},
  {failMetadata:true},
]) test('identity, author integrity, store and category isolation '+JSON.stringify(config),async()=>{
  const f=fixture(undefined,config);const result=await f.act('send');
  assert.ok(result.http>=400);assert.equal(f.puts,0);assert.equal(f.job,undefined);
});
test('browser cannot send an arbitrary author or mutate frozen bibliography',async()=>{
  const f=fixture();
  const send=f.request('send');
  const bad=new Request(send,{body:JSON.stringify({action:'send',registrationId:'33333333-3333-4333-8333-333333333333',
    confirm:true,fingerprint:f.metadata.snapshot_hash,author:'WRONG'})});
  assert.equal((await f.handler(bad)).status,400);
  const capture=f.request('capture');
  const body=JSON.parse(await capture.text());body.bibliography.author='WRONG AUTHOR';
  assert.equal((await f.handler(new Request(f.request('capture'),{body:JSON.stringify(body)}))).status,409);
  assert.equal(f.puts,0);
});

for (const patch of [
  {id:'invalid'}, {registration_id:'44444444-4444-4444-8444-444444444444'},
  {store_id:'44444444-4444-4444-8444-444444444444'}, {actor_id:'44444444-4444-4444-8444-444444444444'},
  {parent_code:'OTHER'}, {child_code:'OTHER'}, {characteristic_id:6}, {bibliography_hash:'b'.repeat(64)},
]) test('mismatched reservation response fails closed '+JSON.stringify(patch),async()=>{
  for (const config of [{jobInsertPatch:patch},{legacy:true,jobReadPatch:patch}]) {
    const f=fixture(undefined,config);
    assert.equal((await f.act('send')).body.code,'author_journal_unavailable');
    assert.equal(f.puts,0);
  }
});
test('lost reservation response leaves permanent lock without dispatching PUT',async()=>{
  const f=fixture(undefined,{lostReservation:true});
  assert.ok((await f.act('send')).http>=400);
  assert.ok(f.job);
  await f.act('send');await f.act('status');
  assert.equal(f.puts,0);
});
