import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../shared/magazordBibliographicCharacteristics.ts', import.meta.url), 'utf8');
const compiled = transformSync(source, { loader: 'ts', format: 'esm', target: 'node24' }).code;
const { prepareAuthorCharacteristic } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

const valid = () => ({
  parentCode: 'LVP021', childCode: '9786583856166', author: 'LUIS EDUARDO DE SOUZA',
  catalogResponse: { status: 'success', data: { items: [{ codigo: 5, nome: 'Autor', tipoDescricao: 'Texto' }] } },
  productResponse: { status: 'success', data: [] },
});

test('prepares only the explicit author field and no network write', () => {
  const draft = prepareAuthorCharacteristic(valid());
  assert.deepEqual(draft, { sku: '9786583856166', characteristic: { id: 5, value: 'LUIS EDUARDO DE SOUZA', type: 'Texto' },
    putPayloadVerified: false, requiresExplicitWriteAuthorization: true });
});

test('rejects different product and unaudited existing characteristics', () => {
  assert.throws(() => prepareAuthorCharacteristic({ ...valid(), childCode: 'other' }), /invalid_author_pilot_target/);
  assert.throws(() => prepareAuthorCharacteristic({
    ...valid(), productResponse: { status: 'success', data: [{ codigo: 2, valor: 'A' }] },
  }), /existing_characteristics_require_preservation_review/);
});

test('rejects unverifiable API responses and wrong characteristics', () => {
  assert.throws(() => prepareAuthorCharacteristic({ ...valid(), catalogResponse: { status: 'success', data: [] } }), /inconclusive/);
  assert.throws(() => prepareAuthorCharacteristic({
    ...valid(), catalogResponse: { status: 'success', data: { items: [{ codigo: 5, nome: 'Cor', tipoDescricao: 'Texto' }] } },
  }), /author_characteristic_unverified/);
});
