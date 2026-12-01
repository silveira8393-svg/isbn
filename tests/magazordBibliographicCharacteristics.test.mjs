import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../shared/magazordBibliographicCharacteristics.ts', import.meta.url), 'utf8');
const compiled = transformSync(source, { loader: 'ts', format: 'esm', target: 'node24' }).code;
const { prepareAuthorCharacteristic, inspectAuthorPutResponse, confirmAuthorAfterGet, validAuthorPutObservation } =
  await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

const valid = () => ({
  parentCode: 'LVP021', childCode: '9786583856166', author: 'LUIS EDUARDO DE SOUZA',
  catalogResponse: { status: 'success', data: { items: [{
    codigo: 5, nome: 'Autor', tipo: 3, tipoDescricao: 'Texto', ativo: true,
  }], has_more: false } },
  productResponse: { status: 'success', data: [] },
});

test('builds only documented and scoped author PUT payload', () => {
  assert.deepEqual(prepareAuthorCharacteristic(valid()), {
    parentCode: 'LVP021',
    childCode: '9786583856166',
    body: { caracteristicas: [{ caracteristica: 5, valor: 'LUIS EDUARDO DE SOUZA' }] },
    contractVerified: true,
    requiresExplicitWriteAuthorization: true,
  });
});

test('prepares isolated LVP022 Coraline author, not old LVP021 author', () => {
  const draft = prepareAuthorCharacteristic({
    ...valid(), parentCode: 'LVP022', childCode: '9788551006757', author: 'NEIL GAIMAN',
  });
  assert.deepEqual(draft, {
    parentCode: 'LVP022', childCode: '9788551006757',
    body: { caracteristicas: [{ caracteristica: 5, valor: 'NEIL GAIMAN' }] },
    contractVerified: true, requiresExplicitWriteAuthorization: true,
  });
  assert.throws(() => prepareAuthorCharacteristic({
    ...valid(), parentCode: 'LVP022', childCode: '9788551006757',
  }), /invalid_author_pilot_target/);
});

test('rejects another product or existing characteristics', () => {
  assert.throws(() => prepareAuthorCharacteristic({ ...valid(), childCode: 'other' }), /invalid_author_pilot_target/);
  assert.throws(() => prepareAuthorCharacteristic({
    ...valid(), productResponse: { status: 'success', data: [{ codigo: 2, valor: 'A' }] },
  }), /existing_characteristics_require_preservation_review/);
});

test('rejects malformed, partial, inactive or different-type catalog', () => {
  assert.throws(() => prepareAuthorCharacteristic({
    ...valid(), catalogResponse: { status: 'success', data: { items: [], has_more: true } },
  }), /inconclusive/);
  assert.throws(() => prepareAuthorCharacteristic({
    ...valid(), catalogResponse: { status: 'success', data: {
      items: [{ codigo: 5, nome: 'Autor', tipo: 1, tipoDescricao: 'Lista', ativo: true }], has_more: false,
    } },
  }), /author_characteristic_unverified/);
});

test('does not call HTTP 201 successful if characteristic has an error', () => {
  const accepted = { status: 'success', data: { caracteristicasAtualizadas: [5], erros: [] } };
  assert.equal(inspectAuthorPutResponse(accepted, 201), 'accepted');
  assert.equal(inspectAuthorPutResponse(accepted, 200), 'inconclusive');
  assert.equal(inspectAuthorPutResponse({
    ...accepted, status: 'Success',
  }, 201), 'inconclusive');
  assert.equal(inspectAuthorPutResponse({
    ...accepted, data: { caracteristicasAtualizadas: [], erros: [] },
  }, 201), 'inconclusive');
  assert.equal(inspectAuthorPutResponse({
    ...accepted, data: { caracteristicasAtualizadas: [5, 7], erros: [] },
  }, 201), 'inconclusive');
  assert.equal(inspectAuthorPutResponse({
    ...accepted, data: { caracteristicasAtualizadas: [5], erros: [{ codigo: 5, motivo: 'invalid' }] },
  }, 201), 'inconclusive');
});

test('only a subsequent GET confirms the stored author value', () => {
  const item = { codigo: 5, tipo: 3, tipoDescricao: 'Texto', valor: 'LUIS EDUARDO DE SOUZA' };
  assert.equal(confirmAuthorAfterGet({ status: 'success', data: [item] }, item.valor), true);
  assert.equal(confirmAuthorAfterGet({ status: 'success', data: [item] }, 'another author'), false);
  assert.equal(confirmAuthorAfterGet({ status: 'success', data: [] }, item.valor), false);
});

test('persisted PUT observation rejects inconsistent classifications before use', () => {
  const accepted = { kind: 'accepted', http: 201, json: 'valid', updatedIds: [5], errorsPresent: false, reason: 'accepted_contract' };
  assert.equal(validAuthorPutObservation(accepted), true);
  for (const patch of [{ reason: 'timeout' }, { kind: 'rejected' }, { kind: 'indeterminate' },
    { http: 201.5 }, { errorsPresent: true }, { updatedIds: [5.1] }])
    assert.equal(validAuthorPutObservation({ ...accepted, ...patch }), false);
});
