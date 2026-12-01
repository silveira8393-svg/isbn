/**
 * Magazord official contract:
 * PUT /v2/site/produto/:codigoProduto/caracteristica
 * { caracteristicas: [{ caracteristica: <numeric id>, valor: <typed value> }] }
 *
 * Only builds a draft. It does not make HTTP requests or enable writes.
 * Source: https://docs.api.magazord.com.br/api/put-produto-x-caracteristicas/
 */
export interface AuthorCharacteristicDraft {
  parentCode: 'LVP021' | 'LVP022';
  childCode: '9786583856166' | '9788551006757';
  body: { caracteristicas: [{ caracteristica: 5; valor: string }] };
  contractVerified: true;
  requiresExplicitWriteAuthorization: true;
}

const cleanText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 250 &&
  value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);

export function prepareAuthorCharacteristic(input: {
  parentCode: string;
  childCode: string;
  author: string;
  catalogResponse: unknown;
  productResponse: unknown;
}): AuthorCharacteristicDraft {
  // Strict pilot: no external product can be targeted by this draft.
  const allowed = input.parentCode === 'LVP021' && input.childCode === '9786583856166' &&
    input.author === 'LUIS EDUARDO DE SOUZA' ||
    input.parentCode === 'LVP022' && input.childCode === '9788551006757' &&
    input.author === 'NEIL GAIMAN';
  if (!allowed || !cleanText(input.author))
    throw new Error('invalid_author_pilot_target');

  const catalog = input.catalogResponse as any;
  const product = input.productResponse as any;
  if (catalog?.status !== 'success' || product?.status !== 'success' ||
    !Array.isArray(catalog?.data?.items) || !Array.isArray(product?.data) ||
    catalog.data.has_more !== false)
    throw new Error('inconclusive_characteristic_read');

  const author = catalog.data.items.filter((item: any) =>
    item?.codigo === 5 && item?.nome === 'Autor' && item?.tipo === 3 &&
    item?.tipoDescricao === 'Texto' && item?.ativo === true);
  if (author.length !== 1)
    throw new Error('author_characteristic_unverified');

  // PUT may indirectly update relationships: avoid rewriting unknown existing data.
  if (product.data.length !== 0)
    throw new Error('existing_characteristics_require_preservation_review');

  return {
    parentCode: input.parentCode as AuthorCharacteristicDraft['parentCode'],
    childCode: input.childCode as AuthorCharacteristicDraft['childCode'],
    body: { caracteristicas: [{ caracteristica: 5, valor: input.author }] },
    contractVerified: true,
    requiresExplicitWriteAuthorization: true,
  };
}

/**
 * HTTP 201 is not enough: the Magazord response includes per-field errors.
 * Do not trust this for final confirmation; always GET the SKU again.
 */
export function inspectAuthorPutResponse(body: unknown, httpStatus: number): 'accepted' | 'inconclusive' {
  const response = body as any;
  // Verified against the Magazord homologation panel's successful HTTP 201 response.
  if (httpStatus !== 201 || response?.status !== 'success' ||
      !response.data || !Array.isArray(response.data.caracteristicasAtualizadas) ||
      response.data.caracteristicasAtualizadas.length !== 1 ||
      response.data.caracteristicasAtualizadas[0] !== 5 ||
      !Array.isArray(response.data.erros) || response.data.erros.length !== 0)
    return 'inconclusive';
  return 'accepted';
}

export function confirmAuthorAfterGet(body: unknown, expectedValue: string): boolean {
  const response = body as any;
  if (!cleanText(expectedValue) || response?.status !== 'success' || !Array.isArray(response.data)) return false;
  return response.data.filter((item: any) => item?.codigo === 5 &&
    item?.tipo === 3 && item?.tipoDescricao === 'Texto' &&
    item?.valor === expectedValue).length === 1;
}
