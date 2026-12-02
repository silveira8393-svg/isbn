import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const user = { id: '11111111-1111-4111-8111-111111111111', storeId: '22222222-2222-4222-8222-222222222222', active: true };
const registration = '33333333-3333-4333-8333-333333333333';
const output = await build({ entryPoints: ['src/services/magazordCharacteristics.ts'], bundle: true,
  write: false, platform: 'node', format: 'esm', plugins: [{ name: 'mock-session', setup(b) {
    b.onResolve({ filter: /lib\/supabase$/ }, () => ({ path: 'session', namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const supabase = { auth: { getSession: async () => ({ data: {session: {user:{id:' + JSON.stringify(user.id) + '},access_token:"synthetic"}}}) } };' }));
  } }] });
const { requestMagazordAuthor } = await import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].text).toString('base64'));
const request = action => requestMagazordAuthor(action, registration, user,'LVP023','9788528617931',{fingerprint:'a'.repeat(64),expectedAuthor:'DANIEL WALLACE'});
const read = { http: 200, dataShape: 'array', characteristicCount: 1, author5Found: true,
  author5ValueMatches: true, reason: 'matched' };
const valid = () => ({ status: 'confirmed', writeEnabled: false, parentCode: 'LVP023',
  childCode: '9788528617931', author: 'DANIEL WALLACE', attemptId: registration,
  fingerprint:'a'.repeat(64),outcome: 'accepted_value_confirmed', reason: 'accepted_and_both_reads_match', journalRecorded: true,
  diagnostic: { parent: read, child: read },
  put: { kind: 'accepted', http: 201, json: 'valid', updatedIds: [5], errorsPresent: false, reason: 'accepted_contract' } });
test('client sends exact scoped action once, accepts complete confirmed evidence', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  let count = 0;
  globalThis.fetch = async (url, init) => {
    count++; assert.equal(url, '/api/magazord/price?characteristic=1');
    assert.deepEqual(JSON.parse(init.body), {action:'send',registrationId:registration,confirm:true,fingerprint:'a'.repeat(64)});
    assert.equal(init.method, 'POST'); assert.ok(init.signal instanceof AbortSignal);
    return Response.json(valid());
  };
  assert.equal((await request('send')).outcome, 'accepted_value_confirmed');
  assert.equal(count, 1);
});
test('client rejects wrong pilot, false confirmation, and missing strict evidence', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  for (const mutate of [
    v => { v.parentCode = 'LVP021'; }, v => { v.author = 'another'; },
    v => { v.put.kind = 'indeterminate'; }, v => { v.diagnostic.parent.author5ValueMatches = false; },
    v => { v.outcome = 'unexpected'; }, v => { v.attemptId = 'invalid'; },
  ]) {
    const value = structuredClone(valid()); mutate(value);
    globalThis.fetch = async () => Response.json(value);
    await assert.rejects(request('status'), /inesperado/);
  }
});
test('client transport loss never retries and explicitly prohibits resending', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  let count = 0;
  globalThis.fetch = async () => { count++; throw new DOMException('mock timeout', 'TimeoutError'); };
  await assert.rejects(request('send'), /Não reenvie/);
  assert.equal(count, 1);
});
