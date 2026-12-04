import type { BookInfo, User } from '../types';
import type { EditionCompatibility } from '../utils/titleEditionCompatibility';
import { searchBookByIsbnBrasilApi } from '../services/brasilApi';
import { searchBookByIsbnDistribuidoraCuritiba, mergeBookWithDistribuidora, type DistribuidoraSearchResult } from '../services/distribuidoraCuritiba';
import { searchAmazonOfficial, complementWithAmazon } from '../services/amazonOfficial';
import { searchGoogleBooks, complementWithGoogleBooks } from '../services/googleBooks';
import { researchOutcome, type ResearchSource, type ResearchState } from '../utils/researchSources';
import { attachBookSourceLinks } from '../utils/bookSourceLinks';

export interface BibliographicLookupOptions {
  signal: AbortSignal;
  sameActor: () => boolean;
  isCurrent: () => boolean;
  onSourceState: (source: ResearchSource, state: ResearchState) => void;
  onCuritibaResult: (result: DistribuidoraSearchResult) => void;
  complementImages: (book: BookInfo | null) => Promise<BookInfo | null>;
  /** Opt-in only. Evaluate individual responses before any contribution or associated effect. */
  sourcePolicy?: (input: { source: ResearchSource; book: Partial<BookInfo> | null; queriedIsbn: string }) => EditionCompatibility;
}

/** Existing ISBN pipeline by default. Only an explicit policy restricts individual contributions.
 * Input is already cleaned by App. Amazon/Google remain eager; Brasil -> Curitiba sequential.
 */
export async function lookupBibliography(cleaned: string, searchActor: User, options: BibliographicLookupOptions) {
  const { signal, sameActor, isCurrent, onSourceState: showSource, onCuritibaResult, complementImages, sourcePolicy } = options;
  const sourceEvaluations: Partial<Record<ResearchSource, EditionCompatibility>> = {};
  const policyCurrent = () => !signal.aborted && isCurrent() && sameActor();
  if (sourcePolicy && !policyCurrent()) return null;
  const selectSource = <T extends Partial<BookInfo>>(source: ResearchSource, book: T | null): T | null => {
    if (!sourcePolicy) return book;
    if (!policyCurrent()) return null;
    // Neither evaluation nor projection can mutate a provider's original response.
    const decision = sourcePolicy({ source, book: structuredClone(book), queriedIsbn: cleaned });
    sourceEvaluations[source] = structuredClone(decision);
    if (!book || !decision.eligibleForAutomaticEnrichment) return null;
    const selected = structuredClone(book);
    const restricted = new Set(decision.restrictedFields);
    if (restricted.has('year') || restricted.has('publishedDate')) { restricted.add('year'); restricted.add('publishedDate'); }
    for (const field of restricted) { delete selected[field]; if (selected.provenance) delete selected.provenance[field]; }
    return selected;
  };
  const showOutcome = (source: ResearchSource, original: Partial<BookInfo> | null, selected: Partial<BookInfo> | null, state: ResearchState) => {
    if (!sourcePolicy || policyCurrent()) showSource(source, sourcePolicy && original && !selected ? 'review_required' : state);
  };
  showSource('amazon', 'querying');
  const amazonPending = searchAmazonOfficial(cleaned, searchActor).then(value => {
    const book = selectSource('amazon', sourcePolicy && value.status !== 'success' ? null : value.book);
    showOutcome('amazon', value.book, book, researchOutcome(book, cleaned, value.status));
    return sourcePolicy ? { ...value, book, ...(!book ? { candidates: undefined } : {}) } : value;
  });
  showSource('google_books', 'querying');
  const googleBooksPending = searchGoogleBooks(cleaned, signal).then(value => {
    const book = selectSource('google_books', sourcePolicy && value.status !== 'success' ? null : value.book);
    showOutcome('google_books', value.book, book, researchOutcome(book, cleaned, value.status, value.diagnostic.httpStatus, value.diagnostic.code));
    return sourcePolicy ? { ...value, book } : value;
  });
  showSource('brasil_api', 'querying');
  const originalBrasil = await searchBookByIsbnBrasilApi(cleaned).catch(() => ({
    book: null, diagnostic: { status: 'FALHA_CONEXAO' },
  }));
  if (sourcePolicy && !policyCurrent()) return null;
  const result = sourcePolicy ? { ...originalBrasil, book: selectSource('brasil_api', originalBrasil.book) } : originalBrasil;
  showOutcome('brasil_api', originalBrasil.book, result.book, researchOutcome(result.book, cleaned, undefined, result.diagnostic.status));
  showSource('curitiba', 'querying');
  const originalCuritiba: DistribuidoraSearchResult = await searchBookByIsbnDistribuidoraCuritiba(cleaned).catch(() => ({
    book: null, diagnostic: { provider: 'Distribuidora Curitiba', status: 'FALHA_CONEXAO', state: 'unavailable', responseTimeMs: 0 },
  }));
  if (sourcePolicy && !policyCurrent()) return null;
  const curitibaBook = selectSource('curitiba', originalCuritiba.book);
  const distribuidoraResult = sourcePolicy ? { ...originalCuritiba, book: curitibaBook,
    ...(!curitibaBook ? { gallery: undefined } : {}) } : originalCuritiba;
  showOutcome('curitiba', originalCuritiba.book, curitibaBook, researchOutcome(curitibaBook, cleaned, distribuidoraResult.diagnostic.state, distribuidoraResult.diagnostic.status));
  if (!sourcePolicy || curitibaBook) onCuritibaResult(sourcePolicy ? structuredClone(distribuidoraResult) : distribuidoraResult);
  const identifiers = cleaned.length === 13 ? { isbn13: cleaned } : { isbn10: cleaned };
  const isbnBook: BookInfo = { id: `isbn-${cleaned}`, title: '', ...identifiers };
  const primaryBook = result.book || distribuidoraResult.book ? {
    ...(distribuidoraResult.book ? mergeBookWithDistribuidora(result.book || isbnBook, distribuidoraResult.book) : result.book!),
    ...identifiers,
  } : null;
  const amazonResult = await amazonPending;
  if (sourcePolicy && !policyCurrent()) return null;
  const amazonBook = sameActor() ? amazonResult.book : null;
  const bibliographicBook = complementWithAmazon(primaryBook, amazonBook);
  const googleBooksResult = await googleBooksPending;
  if (sourcePolicy && !policyCurrent()) return null;
  const googleBooksBook = sameActor() ? googleBooksResult.book : null;
  const googleComplement = complementWithGoogleBooks(bibliographicBook, googleBooksBook, cleaned);
  const canComplementImages = sameActor() && amazonResult.status !== 'ambiguous' && (!sourcePolicy || !!amazonBook);
  const completed = canComplementImages ? await complementImages(sourcePolicy ? structuredClone(googleComplement) : googleComplement) : googleComplement;
  if (!isCurrent() || (sourcePolicy && (signal.aborted || !sameActor()))) return null;
  // The existing image helper also fills facts. In policy mode those unevaluated facts must not
  // restore restricted attributes; only image fields from an admitted Amazon source are applied.
  const imageBook = sourcePolicy ? googleComplement && completed ? { ...googleComplement,
    coverUrl: completed.coverUrl, thumbnailUrl: completed.thumbnailUrl,
    additionalImages: completed.additionalImages, amazonImages: completed.amazonImages } : googleComplement : completed;
  const resolvedBook = sameActor() ? imageBook : primaryBook;
  const enrichedBook = resolvedBook ? attachBookSourceLinks(resolvedBook, cleaned,
    [result.book, distribuidoraResult.book, amazonBook, googleBooksBook]) : null;
  const failedStatus = (status: number | string) => status !== 404 && !(typeof status === 'number' && status >= 200 && status < 300);
  const brasilFailure = failedStatus(result.diagnostic.status);
  const curitibaFailure = distribuidoraResult.diagnostic.state === 'unavailable' || failedStatus(distribuidoraResult.diagnostic.status);
  const amazonFailure = amazonResult.status === 'unavailable';
  const googleBooksFailure = googleBooksResult.status === 'unavailable';
  const technicalFailure = brasilFailure || curitibaFailure || amazonFailure || (!enrichedBook && googleBooksFailure);

  // Rejected books/candidates/gallery are absent from operational outputs. Diagnostics remain.
  return {
    result: { book: result.book, diagnostic: { status: result.diagnostic.status,
      ...(result.diagnostic.status === 400 && 'isbnRejected' in result.diagnostic && result.diagnostic.isbnRejected === true
        ? { isbnRejected: true as const } : {}) } },
    distribuidoraResult: { book: distribuidoraResult.book,
      diagnostic: { status: distribuidoraResult.diagnostic.status, state: distribuidoraResult.diagnostic.state },
      ...('gallery' in distribuidoraResult && distribuidoraResult.gallery ? { gallery: distribuidoraResult.gallery } : {}) },
    amazonResult,
    googleBooksResult: { book: googleBooksResult.book, status: googleBooksResult.status,
      diagnostic: { code: googleBooksResult.diagnostic.code, httpStatus: googleBooksResult.diagnostic.httpStatus } },
    amazonBook, googleBooksBook, isbnBook, enrichedBook,
    brasilFailure, curitibaFailure, amazonFailure, googleBooksFailure, technicalFailure,
    ...(sourcePolicy ? { sourceEvaluations } : {}),
  };
}

export type BibliographicLookupResult = NonNullable<Awaited<ReturnType<typeof lookupBibliography>>>;
