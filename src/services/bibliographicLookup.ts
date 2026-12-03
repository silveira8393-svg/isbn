import type { BookInfo, User } from '../types';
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
}

/** Existing ISBN pipeline only. The caller owns lifecycle, optional image work and operational effects.
 * Input is already cleaned by App; do not introduce stronger validation in this extraction.
 * Keep Amazon/Google eager and Brasil -> Curitiba sequential, independently of merge priority.
 */
export async function lookupBibliography(cleaned: string, searchActor: User, options: BibliographicLookupOptions) {
  const { signal, sameActor, isCurrent, onSourceState: showSource, onCuritibaResult, complementImages } = options;
  showSource('amazon', 'querying');
  const amazonPending = searchAmazonOfficial(cleaned, searchActor).then(value => {
    showSource('amazon', researchOutcome(value.book, cleaned, value.status)); return value;
  });
  showSource('google_books', 'querying');
  const googleBooksPending = searchGoogleBooks(cleaned, signal).then(value => {
    showSource('google_books', researchOutcome(value.book, cleaned, value.status, value.diagnostic.httpStatus, value.diagnostic.code)); return value;
  });
  showSource('brasil_api', 'querying');
  const result = await searchBookByIsbnBrasilApi(cleaned).catch(() => ({
    book: null, diagnostic: { status: 'FALHA_CONEXAO' },
  }));
  showSource('brasil_api', researchOutcome(result.book, cleaned, undefined, result.diagnostic.status));
  // Preserve the source order and enrichment rules, including when BrasilAPI has no book.
  showSource('curitiba', 'querying');
  const distribuidoraResult: DistribuidoraSearchResult = await searchBookByIsbnDistribuidoraCuritiba(cleaned).catch(() => ({
    book: null, diagnostic: { provider: 'Distribuidora Curitiba', status: 'FALHA_CONEXAO', state: 'unavailable', responseTimeMs: 0 },
  }));
  showSource('curitiba', researchOutcome(distribuidoraResult.book, cleaned, distribuidoraResult.diagnostic.state, distribuidoraResult.diagnostic.status));
  onCuritibaResult(distribuidoraResult);
  const identifiers = cleaned.length === 13 ? { isbn13: cleaned } : { isbn10: cleaned };
  const isbnBook: BookInfo = { id: `isbn-${cleaned}`, title: '', ...identifiers };
  const primaryBook = result.book || distribuidoraResult.book ? {
    ...(distribuidoraResult.book ? mergeBookWithDistribuidora(result.book || isbnBook, distribuidoraResult.book) : result.book!),
    ...identifiers,
  } : null;
  const amazonResult = await amazonPending;
  // Never carry an account/store's supplementary data into a newer identity.
  const amazonBook = sameActor() ? amazonResult.book : null;
  const bibliographicBook = complementWithAmazon(primaryBook, amazonBook);
  const googleBooksResult = await googleBooksPending;
  const googleBooksBook = sameActor() ? googleBooksResult.book : null;
  const googleComplement = complementWithGoogleBooks(bibliographicBook, googleBooksBook, cleaned);
  const imageBook = sameActor() && amazonResult.status !== 'ambiguous'
    ? await complementImages(googleComplement) : googleComplement;
  if (!isCurrent()) return null;
  const resolvedBook = sameActor() ? imageBook : primaryBook;
  const enrichedBook = resolvedBook ? attachBookSourceLinks(resolvedBook, cleaned,
    [result.book, distribuidoraResult.book, amazonBook, googleBooksBook]) : null;
  const failedStatus = (status: number | string) => status !== 404 && !(typeof status === 'number' && status >= 200 && status < 300);
  const brasilFailure = failedStatus(result.diagnostic.status);
  const curitibaFailure = distribuidoraResult.diagnostic.state === 'unavailable' || failedStatus(distribuidoraResult.diagnostic.status);
  const amazonFailure = amazonResult.status === 'unavailable';
  const googleBooksFailure = googleBooksResult.status === 'unavailable';
  const technicalFailure = brasilFailure || curitibaFailure || amazonFailure || (!enrichedBook && googleBooksFailure);

  // Explicit diagnostic projections exclude provider error bodies/messages and request URLs.
  return {
    result: { book: result.book, diagnostic: { status: result.diagnostic.status } },
    distribuidoraResult: { book: distribuidoraResult.book,
      diagnostic: { status: distribuidoraResult.diagnostic.status, state: distribuidoraResult.diagnostic.state },
      ...('gallery' in distribuidoraResult && distribuidoraResult.gallery ? { gallery: distribuidoraResult.gallery } : {}) },
    amazonResult,
    googleBooksResult: { book: googleBooksResult.book, status: googleBooksResult.status,
      diagnostic: { code: googleBooksResult.diagnostic.code, httpStatus: googleBooksResult.diagnostic.httpStatus } },
    amazonBook, googleBooksBook, isbnBook, enrichedBook,
    brasilFailure, curitibaFailure, amazonFailure, googleBooksFailure, technicalFailure,
  };
}

export type BibliographicLookupResult = NonNullable<Awaited<ReturnType<typeof lookupBibliography>>>;
