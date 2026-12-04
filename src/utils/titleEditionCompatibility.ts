import type { BookInfo } from '../types';
import type { TitleSearchCandidate } from '../../shared/googleBooks';
import type { BibliographicLookupOptions, BibliographicLookupResult } from '../services/bibliographicLookup';
import type { ResearchSource } from './researchSources';
import { amazonAuthorName } from '../../shared/amazonBibliography';
import { canonicalBookIsbn, cleanIsbn } from './isbn';
import { normalizeEdition } from './bibliographicEvaluation';
import { publicationYear } from '../../shared/publicationDate';
import { COVER_FORMATS, normalizeCoverFormat, normalizeLanguage } from './bibliographicNormalization';

export type CompatibilityStatus = 'compatible' | 'conflicting' | 'insufficient';
export type IdentityField = 'isbn' | 'title' | 'subtitle' | 'authors' | 'publisher' | 'year' | 'edition' | 'format' | 'language';
export type IdentityValue = string | number | string[] | undefined;
export type CompatibilityReason = 'equal' | 'presentation_equivalent' | 'missing' | 'invalid_identifier'
  | 'non_book_ean' | 'conflicting_identifiers' | 'different_isbn' | 'different_title' | 'different_authors'
  | 'different_edition' | 'different_format' | 'different_language' | 'review_difference'
  | 'contextual_identity' | 'query_mismatch' | 'unrecognized_value' | 'suggested_language' | 'independent_identifier_unavailable' | 'source_missing';
export interface IdentityFinding {
  field: IdentityField;
  candidateValue: IdentityValue;
  foundValue: IdentityValue;
  source?: ResearchSource;
  reason: CompatibilityReason;
  severity: 'match' | 'missing' | 'review' | 'conflict';
}
export interface IdentifierEligibility {
  status: 'eligible' | 'missing' | 'invalid' | 'conflicting';
  canonicalIsbn?: string;
  eligible: boolean;
  findings: IdentityFinding[];
}
export type RestrictedBibliographicField = 'subtitle' | 'publisher' | 'year' | 'publishedDate' | 'edition' | 'format' | 'language';
export interface EditionCompatibility {
  identityEvidence: 'independent_isbn' | 'contextual' | 'insufficient' | 'conflicting';
  eligibility: 'eligible' | 'eligible_with_restrictions' | 'insufficient' | 'incompatible';
  restrictedFields: RestrictedBibliographicField[];
  status: CompatibilityStatus;
  eligibleForAutomaticEnrichment: boolean;
  source: ResearchSource;
  candidateIdentifiers: IdentifierEligibility;
  sourceIdentifiers: IdentifierEligibility;
  independentSourceIsbn?: string;
  findings: IdentityFinding[];
}

const textKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const missing = (value: IdentityValue): boolean => value == null || (Array.isArray(value) ? !value.length || value.every(v => missing(v))
  : typeof value === 'string' && ['', '-', 'n/a', 'não informado', 'não disponível', 'indisponível', 'null', 'none', 'título não cadastrado'].includes(value.trim().toLowerCase()));
const valueCopy = (value: IdentityValue): IdentityValue => Array.isArray(value) ? [...value] : value;

/** Comparison only: never rewrite commercial author names or expand initials to given names. */
function authorKey(value: string): string {
  let name = amazonAuthorName(value);
  const parts = value.trim().split(',').map(part => part.trim());
  if (name === value.trim() && parts.length === 2 && /^[\p{L} '\u2019-]+$/u.test(parts[0])
    && /^(?:[a-z]\.?\s*){1,4}$/i.test(parts[1])) name = `${parts[1]} ${parts[0]}`;
  const tokens = name.trim().split(/\s+/);
  // Grouped initials before a surname; full given names are not reduced to their initials.
  return textKey(tokens.map((token, index) => index < tokens.length - 1
    && /^[bcdfghjklmnpqrstvwxyz]{2,4}$/i.test(token)
      ? token.split('').join(' ') : token).join(' '));
}

function titleRelation(left: string, right: string): 'equal' | 'series' | 'different' {
  const a = textKey(left), b = textKey(right);
  if (a === b) return 'equal';
  // Product/volume qualifiers cannot disappear when a delimited collection prefix is removed.
  const qualifiers = (value: string) => [...value.matchAll(/\b(?:box|kit|colecao completa|complete collection|boxed set|guia|resumo|adaptacao|quadrinhos|audiobook|volume|vol|tomo|parte|livro|book)\b|\b\d+\b|\b[ivxlcdm]+\b/g)]
    .map(match => match[0]).sort().join('|');
  if (qualifiers(a) !== qualifiers(b)) return 'different';
  const suffix = (value: string) => {
    const parts = value.split(/:\s*|\s+[–—-]\s+/);
    return parts.slice(1).map((_, index) => textKey(parts.slice(index + 1).join(':')));
  };
  // Exact complete suffix only, never a substring, word overlap or two arbitrary shared subtitles.
  return suffix(left).includes(b) || suffix(right).includes(a) ? 'series' : 'different';
}


/** Validate every retained identifier, including original ISBNs. No query or identifier is invented. */
export function evaluateCandidateIdentifiers(book: Partial<BookInfo> & { ean?: string }): IdentifierEligibility {
  const identifiers = [
    ...(['isbn10', 'isbn13', 'ean'] as const).filter(field => !!book[field]?.trim())
      .map(field => ({ field, value: book[field]!, length: field === 'isbn10' ? 10 : 13 })),
    ...(book.rawIdentifiers || []).filter(id => id.type === 'ISBN_10' || id.type === 'ISBN_13')
      .map(id => ({ field: id.type, value: id.identifier, length: id.type === 'ISBN_10' ? 10 : 13 })),
  ];
  const findings: IdentityFinding[] = [];
  const canonicals = new Set<string>();
  for (const id of identifiers) {
    const canonical = canonicalBookIsbn(id.value);
    if (!canonical || cleanIsbn(id.value).length !== id.length) findings.push({ field: 'isbn', candidateValue: id.value,
      foundValue: undefined, reason: id.field === 'ean' && !/^97[89]/.test(cleanIsbn(id.value)) ? 'non_book_ean' : 'invalid_identifier', severity: 'review' });
    else canonicals.add(canonical);
  }
  if (canonicals.size > 1) findings.push({ field: 'isbn', candidateValue: [...canonicals], foundValue: undefined,
    reason: 'conflicting_identifiers', severity: 'conflict' });
  if (!identifiers.length) findings.push({ field: 'isbn', candidateValue: undefined, foundValue: undefined, reason: 'missing', severity: 'missing' });
  const status = canonicals.size > 1 ? 'conflicting' : findings.some(f => f.severity === 'review') ? 'invalid' : !identifiers.length ? 'missing' : 'eligible';
  return { status, eligible: status === 'eligible', ...(status === 'eligible' ? { canonicalIsbn: [...canonicals][0] } : {}), findings };
}

/** Evidence already present in individual provider contracts; provenance labels alone do not certify query fallbacks. */
function independentIsbn(book: Partial<BookInfo>, source: ResearchSource): string | undefined {
  const canonical = evaluateCandidateIdentifiers(book).canonicalIsbn;
  if (!canonical) return;
  if (source === 'amazon') {
    const raw = (book.rawIdentifiers || []).filter(id => id.type === 'ISBN_10' || id.type === 'ISBN_13');
    if (raw.length && raw.every(id => canonicalBookIsbn(id.identifier) === canonical)) return canonical;
  }
  if (source === 'google_books' && book.provider === 'Google Books' && book.googleBooksReference?.volumeId
    && canonicalBookIsbn(book.googleBooksReference.isbn) === canonical) return canonical;
  // AD_CDISBN is returned by Curitiba; isbn13 alone may be the query fallback.
  if (source === 'curitiba' && book.provenance?.isbn10 === 'distribuidora_curitiba'
    && canonicalBookIsbn(book.isbn10) === canonical) return canonical;
  // BrasilAPI's mapped identifiers are always copied from the query, even when metadata agrees.
}

function formatIdentity(value: string): { value: string; medium: 'physical' | 'digital' } | undefined {
  const normalized = normalizeCoverFormat(value);
  if ((COVER_FORMATS as readonly string[]).includes(normalized)) return { value: normalized, medium: 'physical' };
  const key = textKey(value);
  if (['ebook', 'e book', 'livro digital', 'kindle', 'kindle edition'].includes(key)) return { value: 'digital', medium: 'digital' };
  if (['fisico', 'livro fisico', 'physical', 'printed book'].includes(key)) return { value: 'physical', medium: 'physical' };
  return;
}
const knownLanguages = new Set(['Português', 'Inglês', 'Espanhol', 'Francês', 'Alemão', 'Italiano', 'Japonês', 'Chinês', 'Russo', 'Árabe', 'Latim']);
const suggestedLanguage = (book: Partial<BookInfo>) => book.id?.startsWith('brasilapi-') && book.language === 'pt' && !book.provenance?.language;

/** Query context is supplied by the caller, never inferred from an importer-assigned ISBN. */
export interface EditionQueryContext { queriedIsbn: string }

/** Evaluate identity separately from restrictions on individual contributions. */
export function evaluateTitleEditionCompatibility(candidate: TitleSearchCandidate, incoming: { source: ResearchSource; book: Partial<BookInfo> | null }, context?: EditionQueryContext): EditionCompatibility {
  const { source, book } = incoming;
  const candidateIdentifiers = evaluateCandidateIdentifiers(candidate.book);
  const sourceIdentifiers = evaluateCandidateIdentifiers(book || {});
  const findings: IdentityFinding[] = [];
  const add = (field: IdentityField, candidateValue: IdentityValue, foundValue: IdentityValue,
    reason: CompatibilityReason, severity: IdentityFinding['severity']) => findings.push({ field,
      candidateValue: valueCopy(candidateValue), foundValue: valueCopy(foundValue), source, reason, severity });
  for (const issue of candidateIdentifiers.findings) add('isbn', issue.candidateValue, undefined, issue.reason, issue.severity);
  for (const issue of sourceIdentifiers.findings) add('isbn', undefined, issue.candidateValue, issue.reason, issue.severity);
  const candidateIsbn = candidateIdentifiers.canonicalIsbn;
  const sourceIsbn = sourceIdentifiers.canonicalIsbn;
  const independentSourceIsbn = book ? independentIsbn(book, source) : undefined;
  if (!book) add('isbn', candidateIsbn, undefined, 'source_missing', 'missing');
  if (candidateIsbn && sourceIsbn) add('isbn', candidateIsbn, sourceIsbn,
    candidateIsbn === sourceIsbn ? 'equal' : 'different_isbn', candidateIsbn === sourceIsbn ? 'match' : 'conflict');
  if (!independentSourceIsbn) add('isbn', candidateIsbn, sourceIsbn, 'independent_identifier_unavailable', 'review');
  const referenceIsbn = source === 'google_books' ? book?.googleBooksReference?.isbn
    : source === 'amazon' ? book?.amazonCatalogReference?.isbn : undefined;
  if (candidateIsbn && referenceIsbn && canonicalBookIsbn(referenceIsbn)
    && canonicalBookIsbn(referenceIsbn) !== candidateIsbn) add('isbn', candidateIsbn, referenceIsbn, 'different_isbn', 'conflict');

  const titleMatch = book && !missing(candidate.book.title) && !missing(book.title)
    ? titleRelation(candidate.book.title, book.title!) : undefined;
  for (const field of ['title', 'subtitle', 'authors', 'publisher', 'year', 'edition', 'format', 'language'] as const) {
    const left = candidate.book[field], right = book?.[field];
    if (missing(left) || missing(right)) { add(field, left, right, 'missing', 'missing'); continue; }
    if (field === 'language' && (suggestedLanguage(candidate.book) || (book && suggestedLanguage(book)))) {
      add(field, left, right, 'suggested_language', 'missing'); continue;
    }
    let a: string, b: string;
    if (field === 'authors') {
      a = [...new Set((left as string[]).map(authorKey).filter(Boolean))].sort().join('|');
      b = [...new Set((right as string[]).map(authorKey).filter(Boolean))].sort().join('|');
    } else if (field === 'title' && titleMatch !== 'different') {
      add(field, left, right, left === right ? 'equal' : 'presentation_equivalent', 'match'); continue;
    } else if (field === 'edition') {
      a = normalizeEdition(String(left))!; b = normalizeEdition(String(right))!;
    } else if (field === 'language') {
      a = normalizeLanguage(String(left)); b = normalizeLanguage(String(right));
    } else if (field === 'format') {
      const fa = formatIdentity(String(left)), fb = formatIdentity(String(right));
      if (fa && fb && fa.medium === fb.medium && (fa.value === 'physical' || fb.value === 'physical')) {
        add(field, left, right, 'review_difference', 'review'); continue;
      }
      a = fa?.value || textKey(String(left)); b = fb?.value || textKey(String(right));
    } else { a = textKey(String(left)); b = textKey(String(right)); }
    // Unknown editions/languages/formats and malformed years require review, even when strings agree.
    const recognized = field === 'edition' ? /^\d+ª$/.test(a) && /^\d+ª$/.test(b)
      : field === 'format' ? !!formatIdentity(String(left)) && !!formatIdentity(String(right))
      : field === 'language' ? knownLanguages.has(a) && knownLanguages.has(b)
      : field === 'year' ? /^[12]\d{3}$/.test(a) && /^[12]\d{3}$/.test(b) : !!a && !!b;
    if (!recognized) { add(field, left, right, 'unrecognized_value', 'review'); continue; }
    if (a === b) { add(field, left, right, JSON.stringify(left) === JSON.stringify(right) ? 'equal' : 'presentation_equivalent', 'match'); continue; }
    const conflictReason = { title: 'different_title', authors: 'different_authors', edition: 'different_edition', format: 'different_format', language: 'different_language' } as const;
    if (field in conflictReason) add(field, left, right, conflictReason[field as keyof typeof conflictReason], field === 'language' ? 'review' : 'conflict');
    else add(field, left, right, 'review_difference', 'review');
  }
  // A date must not reintroduce a restricted publication year through a downstream helper.
  const selectedYear = publicationYear(candidate.book.year) || publicationYear(candidate.book.publishedDate);
  if (selectedYear && book?.year != null && publicationYear(book.year) !== selectedYear
    && !findings.some(f => f.field === 'year' && f.severity === 'review')) {
    add('year', selectedYear, book.year, 'review_difference', 'review');
  }
  if (selectedYear && book?.publishedDate && publicationYear(book.publishedDate) !== selectedYear) {
    add('year', selectedYear, book.publishedDate, 'review_difference', 'review');
  }
  const queryMatches = !!candidateIsbn && canonicalBookIsbn(context?.queriedIsbn) === candidateIsbn;
  if (context && !queryMatches) add('isbn', candidateIsbn, context.queriedIsbn, 'query_mismatch', 'review');
  const matches = (field: IdentityField) => findings.some(f => f.field === field && f.severity === 'match');
  // No fuzzy matching. One numeric edition anchor, or two corroborating edition attributes.
  const editionAnchor = matches('edition') || (['publisher', 'format', 'year'] as const).filter(matches).length >= 2;
  const softDifferences = new Set(findings.filter(f => f.severity === 'review'
    && ['publisher', 'year', 'subtitle'].includes(f.field)).map(f => f.field));
  // BrasilAPI is queried by the exact identifier. A returned, distinctive complete title is
  // positive evidence even when author/publisher/edition are the very gaps being enriched.
  const distinctiveTitle = textKey(book?.title || '').split(' ').length >= 3 && textKey(book?.title || '').length >= 12;
  const exactBrasil = source === 'brasil_api' && sourceIsbn === candidateIsbn && distinctiveTitle;
  const secondaryMatches = (['edition', 'publisher', 'format', 'year'] as const).filter(matches).length;
  const contextual = !!book && queryMatches && matches('title') && softDifferences.size <= 1
    && (exactBrasil || (matches('authors') && editionAnchor) || secondaryMatches >= 3);
  // Series-prefix equivalence needs the same independently established or contextual identity.
  if (titleMatch === 'series' && !independentSourceIsbn && !contextual) {
    const finding = findings.find(value => value.field === 'title' && value.severity === 'match');
    if (finding) { finding.reason = 'independent_identifier_unavailable'; finding.severity = 'review'; }
  }
  const conflicting = findings.some(f => f.severity === 'conflict');
  const usableIdentifiers = candidateIdentifiers.eligible && !['invalid', 'conflicting'].includes(sourceIdentifiers.status);
  const established = usableIdentifiers && (!context || queryMatches) && (!!independentSourceIsbn || contextual);
  const status: CompatibilityStatus = conflicting ? 'conflicting' : established ? 'compatible' : 'insufficient';
  const identityEvidence: EditionCompatibility['identityEvidence'] = conflicting ? 'conflicting'
    : !established ? 'insufficient' : independentSourceIsbn ? 'independent_isbn' : 'contextual';
  if (identityEvidence === 'contextual') add('isbn', candidateIsbn, sourceIsbn, 'contextual_identity', 'match');
  const restricted = new Set<RestrictedBibliographicField>();
  for (const finding of findings) if (finding.severity === 'review' && !['isbn', 'title', 'authors'].includes(finding.field)) {
    restricted.add(finding.field as RestrictedBibliographicField);
    if (finding.field === 'year') restricted.add('publishedDate');
  }
  const restrictedFields = [...restricted];
  const eligibility: EditionCompatibility['eligibility'] = conflicting ? 'incompatible' : !established ? 'insufficient'
    : restrictedFields.length ? 'eligible_with_restrictions' : 'eligible';
  return { status, identityEvidence, eligibility, restrictedFields,
    eligibleForAutomaticEnrichment: status === 'compatible', source,
    candidateIdentifiers, sourceIdentifiers, independentSourceIsbn, findings };
}

/** No enriched/merged book is read. Each provider keeps its own decision and reasons. */
export function evaluateLookupEditionCompatibility(candidate: TitleSearchCandidate,
  lookup: Pick<BibliographicLookupResult, 'result' | 'distribuidoraResult' | 'amazonResult' | 'googleBooksResult'>, context?: EditionQueryContext): EditionCompatibility[] {
  return [
    evaluateTitleEditionCompatibility(candidate, { source: 'brasil_api', book: lookup.result.book }, context),
    evaluateTitleEditionCompatibility(candidate, { source: 'curitiba', book: lookup.distribuidoraResult.book }, context),
    evaluateTitleEditionCompatibility(candidate, { source: 'amazon', book: lookup.amazonResult.status === 'success' ? lookup.amazonResult.book : null }, context),
    evaluateTitleEditionCompatibility(candidate, { source: 'google_books', book: lookup.googleBooksResult.status === 'success' ? lookup.googleBooksResult.book : null }, context),
  ];
}

/** Snapshot the selected edition; the optional core policy supplies the actual query ISBN. */
export function createTitleEditionPolicy(candidate: TitleSearchCandidate): NonNullable<BibliographicLookupOptions['sourcePolicy']> {
  const selected = structuredClone(candidate);
  return ({ source, book, queriedIsbn }) => evaluateTitleEditionCompatibility(selected, { source, book }, { queriedIsbn });
}
