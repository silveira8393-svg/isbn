/**
 * Prepares an isolated Magazord characteristic payload. This module has no network
 * effects and intentionally does not authorize PUT or make any changes remotely.
 *
 * API: PUT /v2/site/produto/{codigoProduto}/caracteristica
 * The public docs do not disclose a reliable request-body schema.
 * This module builds a verified field/value mapping, NOT a PUT-ready body.
 *
 * This first pilot accepts only a product with no existing characteristic values.
 * A future update to populated products needs a reviewed merge and category audit.
 */
export interface AuthorCharacteristicDraft {
  sku: string;
  characteristic: { id: number; value: string; type: 'Texto' };
  putPayloadVerified: false;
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
  // The pilot is explicitly scoped to the verified homologation book.
  if (input.parentCode !== 'LVP021' || input.childCode !== '9786583856166' || !cleanText(input.author))
    throw new Error('invalid_author_pilot_target');
  const catalog = input.catalogResponse as any;
  const product = input.productResponse as any;
  if (catalog?.status !== 'success' || product?.status !== 'success' ||
      !Array.isArray(catalog?.data?.items) || !Array.isArray(product?.data))
    throw new Error('inconclusive_characteristic_read');
  const author = catalog.data.items.filter((item: any) =>
    item?.codigo === 5 && item?.nome === 'Autor' && item?.tipoDescricao === 'Texto');
  if (author.length !== 1)
    throw new Error('author_characteristic_unverified');
  // PUT can update relationships; refuse to prepare a destructive replacement.
  if (product.data.length !== 0)
    throw new Error('existing_characteristics_require_preservation_review');
  return {
    sku: input.childCode,
    characteristic: { id: 5, value: input.author, type: 'Texto' },
    putPayloadVerified: false,
    requiresExplicitWriteAuthorization: true,
  };
}
