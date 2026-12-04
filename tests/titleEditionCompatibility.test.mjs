import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: 'ts', contents: `
 export * from './src/utils/titleEditionCompatibility';
 export { mapGoogleBooksResponse, mapGoogleBooksTitleResponse } from './shared/googleBooks';
 export { mapAmazonTitleResponse } from './shared/amazonTitle';
` }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const isbn = '9788595084766', other = '9788535914849';
// Authored facts for a simulated edition, not a statement about a real catalog.
const facts = { id: 'title-fixture', title: 'As Duas Torres', authors: ['J. R. R. Tolkien'],
  publisher: 'HarperCollins Brasil', year: 2019, edition: '1ª edição', format: 'Capa dura', language: 'pt', isbn13: isbn };
const candidate = (extra = {}) => ({ source: 'google_books', key: 'title-fixture', book: { ...facts, ...extra } });
const amazon = (extra = {}) => ({ ...facts, id: 'amazon-spapi-SYNTHETIC1', provider: 'Amazon SP-API',
  rawIdentifiers: [{ type: 'ISBN_13', identifier: isbn }], ...extra });
const compare = (extra = {}, selected = candidate()) => api.evaluateTitleEditionCompatibility(selected, { source: 'amazon', book: amazon(extra) });
const has = (result, field, reason) => result.findings.some(f => f.field === field && f.reason === reason);
const frozen = value => { if (value && typeof value === 'object') { Object.values(value).forEach(frozen); Object.freeze(value); } return value; };

test.beforeEach(t => t.mock.method(globalThis, 'fetch', () => assert.fail('No external calls permitted')));
for (const [name, book, expected, canonical] of [
  ['valid ISBN-13', { isbn13: isbn }, 'eligible', isbn],
  ['valid ISBN-10', { isbn10: '8535914846' }, 'eligible', other],
  ['equivalent pair', { isbn10: '8535914846', isbn13: other }, 'eligible', other],
  ['spaces and hyphens', { isbn13: '978-85-9508-476-6' }, 'eligible', isbn],
  ['missing ISBN', {}, 'missing'],
  ['blank ISBN', { isbn13: ' ' }, 'missing'],
  ['bad check digit', { isbn13: '9788595084767' }, 'invalid'],
  ['bad ISBN-10 check digit', { isbn10: '8535914847' }, 'invalid'],
  ['wrong field length', { isbn13: '8535914846' }, 'invalid'],
  ['conflicting pair', { isbn13: isbn, isbn10: '8535914846' }, 'conflicting'],
  ['non-book EAN', { ean: '7891000315507' }, 'invalid'],
  ['book EAN', { ean: isbn }, 'eligible', isbn],
  ['EAN conflicts with ISBN', { ean: other, isbn13: isbn }, 'conflicting'],
  ['valid ID cannot hide invalid ID', { isbn13: isbn, isbn10: '123' }, 'invalid'],
  ['original identifier conflicts', { isbn13: isbn, rawIdentifiers: [{ type: 'ISBN_13', identifier: other }] }, 'conflicting'],
]) test('identifiers: ' + name, () => {
  const result = api.evaluateCandidateIdentifiers(book);
  assert.equal(result.status, expected); assert.equal(result.eligible, expected === 'eligible'); assert.equal(result.canonicalIsbn, canonical);
});

test('simulated As Duas Torres: case, whitespace, punctuation, author initials, publisher and edition presentation agree', () => {
  const result = compare({ title: '  AS  DUAS TORRES! ', authors: ['J R R TOLKIEN'], publisher: 'HARPERCOLLINS BRASIL', edition: '1', language: 'Português', format: 'Hardcover', year: '2019' });
  assert.equal(result.status, 'compatible'); assert.equal(result.eligibleForAutomaticEnrichment, true);
  for (const field of ['title', 'authors', 'publisher', 'edition', 'language', 'format', 'year']) assert.ok(has(result, field, 'presentation_equivalent'));
});
test('author order, compact dotted initials and equivalent edition suffixes agree', () => {
  const result = compare({ authors: ['J.R.R. Tolkien', 'Autora B'], edition: '1st' }, candidate({ authors: ['Autora B', 'J R R Tolkien'], edition: '1st' }));
  assert.ok(has(result, 'authors', 'presentation_equivalent'));
  assert.ok(has(result, 'edition', 'unrecognized_value')); assert.equal(result.eligibility, 'eligible_with_restrictions');
  assert.ok(result.restrictedFields.includes('edition'));
  assert.equal(compare({ edition: '1 ed.' }).status, 'compatible');
});
for (const [field, value, reason] of [
  ['title', 'O Hobbit', 'different_title'],
  ['authors', ['Outro Autor'], 'different_authors'],
  ['authors', ['J Tolkien'], 'different_authors'],
  ['edition', '2ª edição', 'different_edition'],
  ['format', 'Capa comum', 'different_format'],
  ['format', 'ebook', 'different_format'],
]) test('proven conflict: ' + field + ' ' + JSON.stringify(value), () => {
  const result = compare({ [field]: value });
  assert.equal(result.status, 'conflicting'); assert.equal(result.eligibleForAutomaticEnrichment, false); assert.ok(has(result, field, reason));
  const finding = result.findings.find(f => f.reason === reason);
  assert.equal(finding.source, 'amazon'); assert.deepEqual(finding.candidateValue, facts[field]); assert.deepEqual(finding.foundValue, value);
});
for (const [field, value] of [['publisher', 'Outra editora'], ['year', 2020], ['subtitle', 'Outro subtítulo']]) test('review only: ' + field, () => {
  const result = compare({ [field]: value }, candidate({ subtitle: 'Um subtítulo' }));
  assert.equal(result.status, 'compatible'); assert.ok(has(result, field, 'review_difference')); assert.equal(result.eligibleForAutomaticEnrichment, true);
  assert.equal(result.eligibility, 'eligible_with_restrictions'); assert.ok(result.restrictedFields.includes(field));
});
test('distinct canonical ISBN is a conflict even when all bibliographic facts agree', () => {
  const result = compare({ isbn13: other, rawIdentifiers: [{ type: 'ISBN_13', identifier: other }] });
  assert.equal(result.status, 'conflicting'); assert.ok(has(result, 'isbn', 'different_isbn'));
});
test('invalid selected ISBN blocks automatic enrichment', () => {
  const result = compare({}, candidate({ isbn13: '9788595084767' }));
  assert.equal(result.status, 'insufficient'); assert.equal(result.eligibleForAutomaticEnrichment, false);
});
test('equivalent ISBN-10 and ISBN-13 compare through the canonical identifier', () => {
  const result = compare({ isbn13: other, rawIdentifiers: [{ type: 'ISBN_10', identifier: '8535914846' }] }, candidate({ isbn13: undefined, isbn10: '8535914846' }));
  assert.equal(result.status, 'compatible'); assert.equal(result.independentSourceIsbn, other);
});
for (const field of ['format', 'language', 'subtitle', 'publisher', 'year', 'edition', 'authors', 'title']) test('missing ' + field + ' is not a conflict with established ISBN identity', () => {
  const result = compare({ [field]: undefined });
  assert.equal(result.status, 'compatible'); assert.ok(has(result, field, 'missing'));
});
test('complementary fields can be compared without changing or enriching either book', () => {
  const result = compare({ subtitle: 'Complemento', publisher: undefined }, candidate({ publisher: 'Editora', subtitle: undefined }));
  assert.equal(result.status, 'compatible'); assert.ok(has(result, 'subtitle', 'missing'));
});
test('missing ISBN identity remains insufficient despite identical metadata', () => {
  const result = compare({ isbn13: undefined, rawIdentifiers: undefined });
  assert.equal(result.status, 'insufficient'); assert.ok(has(result, 'isbn', 'independent_identifier_unavailable'));
  assert.equal(compare({}, candidate({ isbn13: undefined })).status, 'insufficient');
});
test('Amazon ISBN assigned by importer is not independent evidence without original identifiers', () => {
  const result = compare({ rawIdentifiers: undefined, amazonCatalogReference: { asin: 'SYNTHETIC1', isbn, marketplaceId: 'A2Q3Y263D00KWC' } });
  assert.equal(result.status, 'insufficient'); assert.equal(result.independentSourceIsbn, undefined);
});
test('BrasilAPI query ISBN and suggested pt cannot certify ISBN or conflict with confirmed English', () => {
  const book = { ...facts, id: 'brasilapi-' + isbn, language: 'pt' };
  const result = api.evaluateTitleEditionCompatibility(candidate({ language: 'en' }), { source: 'brasil_api', book });
  assert.equal(result.status, 'insufficient'); assert.ok(has(result, 'language', 'suggested_language'));
  assert.equal(result.independentSourceIsbn, undefined); assert.ok(!has(result, 'language', 'different_language'));
});
test('suggested language on selected book is also ignored as identity evidence', () => {
  const result = compare({ language: 'en' }, candidate({ id: 'brasilapi-' + isbn }));
  assert.equal(result.status, 'compatible'); assert.ok(has(result, 'language', 'suggested_language'));
});
test('Curitiba fallback ISBN-13 cannot be certified by a generic provider label', () => {
  const book = { ...facts, provider: 'Distribuidora Curitiba', provenance: { isbn13: 'distribuidora_curitiba' } };
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'curitiba', book });
  assert.equal(result.status, 'insufficient'); assert.equal(result.independentSourceIsbn, undefined);
});
test('Curitiba returned AD_CDISBN provides independent identity under the existing contract', () => {
  const book = { ...facts, isbn13: other, isbn10: '8535914846', provider: 'Distribuidora Curitiba', provenance: { isbn10: 'distribuidora_curitiba' } };
  const result = api.evaluateTitleEditionCompatibility(candidate({ isbn13: other }), { source: 'curitiba', book });
  assert.equal(result.status, 'compatible'); assert.equal(result.independentSourceIsbn, other);
});
const payload = (info) => ({ kind: 'books#volumes', totalItems: 1, items: [{ id: 'synthetic-volume', volumeInfo: { title: facts.title, authors: facts.authors, publisher: facts.publisher, language: 'pt', ...info } }] });
test('real Google Books mappings: selected title and individually validated ISBN response agree', () => {
  const response = payload({ industryIdentifiers: [{ type: 'ISBN_13', identifier: isbn }] });
  const selected = api.mapGoogleBooksTitleResponse(response).candidates[0];
  const incoming = api.mapGoogleBooksResponse(response, isbn);
  assert.equal(incoming.status, 'success');
  const result = api.evaluateTitleEditionCompatibility(selected, { source: 'google_books', book: incoming.book });
  assert.equal(result.status, 'compatible'); assert.equal(result.independentSourceIsbn, isbn);
});
test('Google query-derived canonical ISBN can be certified through validated ISBN-10 mapping', () => {
  const response = payload({ industryIdentifiers: [{ type: 'ISBN_10', identifier: '8535914846' }] });
  const incoming = api.mapGoogleBooksResponse(response, other);
  assert.equal(api.evaluateTitleEditionCompatibility(candidate({ isbn13: other }), { source: 'google_books', book: incoming.book }).status, 'compatible');
});
test('Google missing reference remains unconfirmed and another reference ISBN blocks identity', () => {
  for (const reference of [undefined, { volumeId: 'v', isbn: other }]) {
    const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'google_books', book: { ...facts, provider: 'Google Books', googleBooksReference: reference } });
    assert.equal(result.status, reference ? 'conflicting' : 'insufficient'); assert.equal(result.independentSourceIsbn, undefined);
  }
});
test('publication year is not inferred from arbitrary dates or commercial release fields', () => {
  const result = compare({ year: undefined, publishedDate: '2025-01-01', releaseDate: '2025-01-01' });
  assert.equal(result.status, 'compatible'); assert.ok(has(result, 'year', 'missing'));
  assert.equal(compare({ year: '2025-01-01' }).eligibility, 'eligible_with_restrictions');
});
for (const field of ['format', 'edition', 'language']) test('unknown ' + field + ' requires review instead of fabricated equivalence', () => {
  const result = compare({ [field]: 'Texto desconhecido' }, candidate({ [field]: 'Texto desconhecido' }));
  assert.equal(result.eligibility, 'eligible_with_restrictions'); assert.ok(has(result, field, 'unrecognized_value'));
  assert.ok(result.restrictedFields.includes(field));
});
test('generic physical format does not prove hardcover but digital remains incompatible', () => {
  assert.equal(compare({ format: 'Livro físico' }).eligibility, 'eligible_with_restrictions');
  assert.equal(compare({ format: 'Livro digital' }, candidate({ format: 'Livro físico' })).status, 'conflicting');
});
test('each source is classified independently, without reading merged data or ambiguous Amazon facts', () => {
  const lookup = { result: { book: { ...facts, id: 'brasilapi-' + isbn } }, distribuidoraResult: { book: null },
    amazonResult: { status: 'success', book: amazon({ title: 'Outro livro' }) },
    googleBooksResult: api.mapGoogleBooksResponse(payload({ industryIdentifiers: [{ type: 'ISBN_13', identifier: isbn }] }), isbn),
    enrichedBook: amazon() };
  const results = api.evaluateLookupEditionCompatibility(candidate(), lookup);
  assert.deepEqual(results.map(r => [r.source, r.status]), [['brasil_api', 'insufficient'], ['curitiba', 'insufficient'], ['amazon', 'conflicting'], ['google_books', 'compatible']]);
  lookup.amazonResult.status = 'ambiguous';
  assert.equal(api.evaluateLookupEditionCompatibility(candidate(), lookup)[2].status, 'insufficient');
});
test('deep frozen inputs remain intact; output diagnostic arrays do not alias original authors', () => {
  const selected = frozen(candidate()), book = frozen(amazon());
  const before = JSON.stringify([selected, book]);
  const result = api.evaluateTitleEditionCompatibility(selected, { source: 'amazon', book });
  assert.equal(JSON.stringify([selected, book]), before);
  result.findings.find(f => f.field === 'authors').candidateValue.push('Changed diagnostic');
  assert.equal(JSON.stringify([selected, book]), before);
  assert.ok(!JSON.stringify(result).includes('rawIdentifiers'));
});

test('real Amazon title mapping preserves original ISBNs for canonical candidate eligibility', () => {
  const selected = api.mapAmazonTitleResponse({ query: facts.title, items: [{
    source: 'amazon_spapi_catalog_2022-04-01', marketplaceId: 'A2Q3Y263D00KWC', asin: 'SYNTHETIC1',
    title: facts.title, authors: facts.authors, publisher: facts.publisher, language: 'pt', isbn13: isbn,
  }] }).candidates[0];
  assert.equal(selected.source, 'amazon'); assert.ok(selected.book.rawIdentifiers.length);
  assert.equal(api.evaluateCandidateIdentifiers(selected.book).canonicalIsbn, isbn);
  assert.equal(compare({}, selected).status, 'compatible');
});
test('conflicting original Amazon identifiers survive even when title mapper omits display ISBNs', () => {
  const selected = api.mapAmazonTitleResponse({ query: facts.title, items: [{
    source: 'amazon_spapi_catalog_2022-04-01', marketplaceId: 'A2Q3Y263D00KWC', asin: 'SYNTHETIC1',
    title: facts.title, isbn13: isbn, isbn10: '8535914846',
  }] }).candidates[0];
  assert.equal(selected.book.isbn13, undefined);
  assert.equal(api.evaluateCandidateIdentifiers(selected.book).status, 'conflicting');
  assert.equal(compare({}, selected).status, 'conflicting');
});
test('partial Curitiba result from the shared core is accepted without inventing required BookInfo fields', () => {
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'curitiba', book: { isbn13: isbn, language: 'en' } });
  assert.equal(result.status, 'insufficient'); assert.ok(has(result, 'title', 'missing'));
  assert.ok(result.restrictedFields.includes('language'));
});

for (const source of ['brasil_api', 'curitiba']) test('contextual: ' + source + ' accepts sufficient evidence without claiming an independent ISBN', () => {
  const book = frozen({ ...facts, id: source === 'brasil_api' ? 'brasilapi-' + isbn : 'curitiba-result' });
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source, book }, { queriedIsbn: isbn });
  assert.equal(result.status, 'compatible'); assert.equal(result.identityEvidence, 'contextual');
  assert.equal(result.independentSourceIsbn, undefined); assert.equal(result.eligibleForAutomaticEnrichment, true);
  assert.ok(has(result, 'isbn', 'contextual_identity'));
});
for (const source of ['brasil_api', 'curitiba']) test('contextual: ' + source + ' rejects title-only and insufficient edition evidence', () => {
  for (const book of [{ title: facts.title }, { title: facts.title, authors: facts.authors },
    { title: facts.title, authors: facts.authors, format: facts.format }]) {
    const result = api.evaluateTitleEditionCompatibility(candidate(), { source, book }, { queriedIsbn: isbn });
    assert.equal(result.identityEvidence, 'insufficient'); assert.equal(result.eligibleForAutomaticEnrichment, false);
  }
});
for (const [name, extra] of [
  ['numeric edition', { publisher: undefined, year: undefined, format: undefined }],
  ['publisher and format', { edition: undefined, year: undefined }],
  ['publisher and year', { edition: undefined, format: undefined }],
  ['format and year', { edition: undefined, publisher: undefined }],
]) test('contextual anchor: ' + name + ' does not require all attributes', () => {
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'brasil_api', book: { ...facts, ...extra } }, { queriedIsbn: isbn });
  assert.equal(result.identityEvidence, 'contextual'); assert.equal(result.eligibleForAutomaticEnrichment, true);
});
for (const queriedIsbn of [undefined, other, 'invalid']) test('contextual refuses absent or mismatched actual query: ' + queriedIsbn, () => {
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'curitiba', book: facts }, queriedIsbn === undefined ? undefined : { queriedIsbn });
  assert.equal(result.eligibleForAutomaticEnrichment, false);
});
for (const [field, value] of [['isbn13', other], ['edition', '2'], ['format', 'ebook'], ['title', 'Outra obra'], ['authors', ['Outra pessoa']]]) test('contextual anchors never override contradictory ' + field, () => {
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'curitiba', book: { ...facts, [field]: value } }, { queriedIsbn: isbn });
  assert.equal(result.identityEvidence, 'conflicting'); assert.equal(result.eligibility, 'incompatible');
});
for (const [field, value] of [['year', 2020], ['publisher', 'Outra editora'], ['subtitle', 'Outro subtítulo']]) test('contextual isolated restriction keeps other valid facts: ' + field, () => {
  const result = api.evaluateTitleEditionCompatibility(candidate({ subtitle: 'Subtítulo selecionado' }),
    { source: 'brasil_api', book: { ...facts, [field]: value } }, { queriedIsbn: isbn });
  assert.equal(result.identityEvidence, 'contextual'); assert.equal(result.eligibility, 'eligible_with_restrictions');
  assert.ok(result.restrictedFields.includes(field));
  if (field === 'year') assert.ok(result.restrictedFields.includes('publishedDate'));
});
test('contextual multiple edition-related discrepancies remain insufficient', () => {
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'curitiba', book: { ...facts, publisher: 'Outra', year: 2020 } }, { queriedIsbn: isbn });
  assert.equal(result.eligibility, 'insufficient');
});
test('contextual missing response ISBN can be supported, but an invalid identifier cannot', () => {
  const incoming = { source: 'curitiba', book: { ...facts, isbn13: undefined } };
  assert.equal(api.evaluateTitleEditionCompatibility(candidate(), incoming, { queriedIsbn: isbn }).identityEvidence, 'contextual');
  incoming.book.isbn13 = '9788595084767';
  assert.equal(api.evaluateTitleEditionCompatibility(candidate(), incoming, { queriedIsbn: isbn }).eligibility, 'insufficient');
});
test('independent ISBN cannot override a mismatched invocation context', () => {
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'amazon', book: amazon() }, { queriedIsbn: other });
  assert.equal(result.eligibility, 'insufficient'); assert.ok(has(result, 'isbn', 'query_mismatch'));
});
test('publishedDate cannot bypass a year restriction, even when the displayed year matches', () => {
  const result = compare({ year: 2019, publishedDate: '2020-01-01' });
  assert.equal(result.identityEvidence, 'independent_isbn'); assert.equal(result.eligibility, 'eligible_with_restrictions');
  assert.deepEqual(new Set(result.restrictedFields), new Set(['year', 'publishedDate']));
});
test('policy snapshots the selected edition and never fabricates provenance', () => {
  const selected = candidate(); const policy = api.createTitleEditionPolicy(selected);
  selected.book.title = 'Changed after capture';
  const book = frozen({ ...facts, id: 'brasilapi-' + isbn }); const before = JSON.stringify(book);
  const result = policy({ source: 'brasil_api', book, queriedIsbn: isbn });
  assert.equal(result.identityEvidence, 'contextual'); assert.equal(result.independentSourceIsbn, undefined);
  assert.equal(JSON.stringify(book), before); assert.equal(book.provenance, undefined);
});

test('contextual evidence never overrides another ISBN retained in an edition reference', () => {
 for (const [source, reference] of [['google_books','googleBooksReference'],['amazon','amazonCatalogReference']]) {
  const book = { ...facts, [reference]: { isbn: other, volumeId: 'v', asin: 'SYNTHETIC1' } };
  const result = api.evaluateTitleEditionCompatibility(candidate(), { source, book }, { queriedIsbn: isbn });
  assert.equal(result.eligibility,'incompatible'); assert.ok(has(result,'isbn','different_isbn'));
 }
});

test('source year cannot contradict the selected publication date when candidate.year is absent', () => {
 const result = compare({ year: 2020, publishedDate: undefined }, candidate({ year: undefined, publishedDate: '2019-01-01' }));
 assert.equal(result.identityEvidence,'independent_isbn'); assert.equal(result.eligibility,'eligible_with_restrictions');
 assert.deepEqual(new Set(result.restrictedFields),new Set(['year','publishedDate']));
});

test('BrasilAPI without an edition field can restrict publisher while matching title, authors, year and format', () => {
 const book = { ...facts, id: 'brasilapi-' + isbn, edition: undefined, publisher: 'Other publisher' };
 const result = api.evaluateTitleEditionCompatibility(candidate(), { source: 'brasil_api', book }, { queriedIsbn: isbn });
 assert.equal(result.identityEvidence,'contextual'); assert.equal(result.eligibility,'eligible_with_restrictions');
 assert.deepEqual(result.restrictedFields,['publisher']); assert.equal(result.independentSourceIsbn,undefined);
});


// Synthetic reproductions of the observed conditions, not recovered provider payloads.
const selectedRealistic = (extra = {}) => candidate({ title: 'O Senhor dos Anéis: As duas torres', authors: ['Tolkien, J.R.R.'], publisher: undefined, language: 'en', ...extra });
for (const title of ['As duas torres', 'AS DUAS TORRES!', 'O Senhor dos Aneis — As duas torres']) test('2.5.2 bounded collection title: '+title, () => {
 const result=compare({title,authors:['J R R TOLKIEN']},selectedRealistic());
 assert.equal(result.eligibleForAutomaticEnrichment,true);assert.ok(has(result,'title','presentation_equivalent'));
});
for (const author of ['Tolkien, J.R.R.','TOLKIEN, JRR','JRR Tolkien','J R R TOLKIEN','jrr tolkien']) test('2.5.2 author initials and inversion: '+author,()=>{
 const result=compare({authors:[author]},candidate({authors:['J. R. R. Tolkien']}));assert.equal(result.eligibleForAutomaticEnrichment,true);
});
for(const title of ['O Senhor dos Anéis: O retorno do rei','As duas torres volume 2','O Senhor dos Anéis: As duas torres tomo II','As duas torres parte 2','As duas torres 2','Box: As duas torres','Kit: As duas torres','Coleção completa: As duas torres','Guia: As duas torres','Série: As duas torres: estudo','As duas torres ilustradas']) test('2.5.2 different volume/product is blocked: '+title,()=>{
 assert.equal(compare({title},selectedRealistic()).eligibility,'incompatible');
});
for(const authors of [['J Tolkien'],['John Tolkien'],['Jane Tolkien'],['J R R Other'],['Tolkien']]) test('2.5.2 distinct or incomplete author remains blocked: '+authors,()=>{
 assert.equal(compare({authors},selectedRealistic()).eligibility,'incompatible');
});
test('2.5.2 independent ISBN permits isolated language restriction, never a different ISBN or medium',()=>{
 const result=compare({language:'en'});assert.equal(result.eligibility,'eligible_with_restrictions');assert.deepEqual(result.restrictedFields,['language']);assert.ok(result.findings.some(f=>f.reason==='different_language'&&f.severity==='review'));
 assert.equal(compare({format:'ebook'}).eligibility,'incompatible');
 assert.equal(compare({isbn13:other,rawIdentifiers:[{type:'ISBN_13',identifier:other}]}).eligibility,'incompatible');
});
test('2.5.2 Brasil exact-query context can enrich missing attributes with distinctive bounded title',()=>{
 const result=api.evaluateTitleEditionCompatibility(selectedRealistic(),{source:'brasil_api',book:{id:'brasilapi-'+isbn,isbn13:isbn,title:'As duas torres',format:'Formato desconhecido',pageCount:464}},{queriedIsbn:isbn});
 assert.equal(result.identityEvidence,'contextual');assert.equal(result.eligibility,'eligible_with_restrictions');assert.deepEqual(result.restrictedFields,['format']);assert.equal(result.independentSourceIsbn,undefined);
});
test('2.5.2 contextual lookup requires positive evidence, not just no contradiction',()=>{
 for(const book of [{isbn13:isbn},{isbn13:isbn,title:'Torres'},{isbn13:isbn,title:'As duas torres'}]) {
  const result=api.evaluateTitleEditionCompatibility(selectedRealistic(),{source:'curitiba',book},{queriedIsbn:isbn});assert.equal(result.eligibleForAutomaticEnrichment,false);
 }
 const r=api.evaluateTitleEditionCompatibility(selectedRealistic(),{source:'brasil_api',book:{isbn13:isbn,title:'Torres'}},{queriedIsbn:isbn});assert.equal(r.eligibleForAutomaticEnrichment,false);
});
for(const independent of [false,true]) test('2.5.2 Curitiba confirmed versus fallback ISBN: '+independent,()=>{
 const book={...facts,title:'As duas torres',authors:['J R R TOLKIEN'],language:'pt',publisher:undefined,...(independent?{isbn10:'8595084769',provenance:{isbn10:'distribuidora_curitiba'}}:{})};
 const result=api.evaluateTitleEditionCompatibility(selectedRealistic(),{source:'curitiba',book},{queriedIsbn:isbn});
 assert.equal(result.identityEvidence,independent?'independent_isbn':'contextual');assert.equal(result.eligibility,'eligible_with_restrictions');assert.deepEqual(result.restrictedFields,['language']);
});
test('2.5.2 Curitiba fallback can use matching numeric edition/year/format with absent authors',()=>{
 const result=api.evaluateTitleEditionCompatibility(selectedRealistic(),{source:'curitiba',book:{...facts,authors:undefined,publisher:undefined,language:undefined}},{queriedIsbn:isbn});assert.equal(result.identityEvidence,'contextual');
});
test('2.5.2 Google independently confirmed edition keeps contributions while restricting year/date/language',()=>{
 const book={...facts,provider:'Google Books',googleBooksReference:{volumeId:'synthetic',isbn},year:2020,publishedDate:'2020-01-01'};
 const result=api.evaluateTitleEditionCompatibility(selectedRealistic(),{source:'google_books',book},{queriedIsbn:isbn});assert.equal(result.eligibility,'eligible_with_restrictions');assert.deepEqual(new Set(result.restrictedFields),new Set(['year','publishedDate','language']));
});
