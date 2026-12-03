import type { BookInfo } from '../src/types.js';
import { canonicalBookIsbn, cleanIsbn } from '../src/utils/isbn.js';
import { normalizeLanguage } from '../src/utils/bibliographicNormalization.js';
import { normalizePublicationDate } from './publicationDate.js';

export const GOOGLE_BOOKS_SOURCE = 'Google Books';
export type GoogleBooksResult = {
  status: 'success' | 'not_found' | 'unavailable' | 'invalid_query';
  book: BookInfo | null;
  diagnostic: { code: string; httpStatus?: number; durationMs?: number };
};
type RecordValue = Record<string, unknown>;
const object = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const text = (value: unknown, max = 500): string | undefined => typeof value === 'string' && value.trim()
  && value.length <= max && !/[<>\x00-\x1f]/.test(value) ? value.trim() : undefined;

/** Exact Google Books image endpoint; preserve returned parameters, never invent a cover URL. */
export function googleBooksCoverUrl(value: unknown, volumeId?: string): string | undefined {
  if (typeof value!=='string' || value.length>2048 || /[\x00-\x20\x7f]/.test(value)) return;
  try {
    const url=new URL(value), params=url.searchParams, id=params.get('id');
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.port || url.hash
      || !['books.google.com','books.google.com.br'].includes(url.hostname) || url.pathname!=='/books/content'
      || !id || !/^[\w-]{1,100}$/.test(id) || volumeId!==undefined && id!==volumeId) return;
    const rules: Record<string,RegExp> = {
      id:/^[\w-]{1,100}$/, jscmd:/^viewapi$/, img:/^1$/, zoom:/^\d{1,2}$/,
      edge:/^(?:curl|flat)$/, source:/^[\w-]{1,40}$/, printsec:/^(?:frontcover|backcover)$/,
      w:/^[1-9]\d{0,4}$/, h:/^[1-9]\d{0,4}$/, imgtk:/^[\w-]{1,1500}$/,
    };
    for (const [key,entry] of params)
      if (!rules[key]?.test(entry) || params.getAll(key).length!==1) return;
    if (params.get('img')!=='1' && params.get('jscmd')!=='viewapi') return;
    url.protocol='https:';
    return url.href;
  } catch { return; }
}

/** Keep only product-specific URLs returned by the API, bound to the selected volume. */
function volumeUrl(value: unknown, id: string, image = false): string | undefined {
  if (image) return googleBooksCoverUrl(value,id);
  if (typeof value !== 'string' || /[\x00-\x20\x7f]/.test(value)) return;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port || url.hash
      || !['books.google.com', 'books.google.com.br'].includes(url.hostname) || url.searchParams.get('id') !== id
      || !(image ? ['/books/content'] : ['/books', '/books/edition', '/ebooks']).includes(url.pathname)) return;
    if ([...url.searchParams.keys()].some(key => /^(?:key|token|access_token|auth|authorization|session|sid|callback)$/i.test(key))) return;
    if (image && url.searchParams.get('jscmd') !== 'viewapi' && url.searchParams.get('img') !== '1') return;
    // The API often returns HTTP; use the same resource over HTTPS, without inventing its path.
    url.protocol = 'https:';
    return url.href;
  } catch { return; }
}

/** Choose one exact edition; never union metadata from different volume records. */
export function mapGoogleBooksResponse(payload: unknown, searchedIsbn: string): GoogleBooksResult {
  const expected = canonicalBookIsbn(searchedIsbn), data = object(payload);
  if (!expected) return { status: 'invalid_query', book: null, diagnostic: { code: 'invalid_isbn' } };
  if (data.kind !== 'books#volumes' || !Number.isSafeInteger(data.totalItems) || Number(data.totalItems) < 0
    || (data.items !== undefined && !Array.isArray(data.items))
    || (Number(data.totalItems) > 0 && !Array.isArray(data.items))) {
    return { status: 'unavailable', book: null, diagnostic: { code: 'invalid_response' } };
  }
  for (const item of Array.isArray(data.items) ? data.items : []) {
    const volume = object(item), info = object(volume.volumeInfo), id = text(volume.id, 100);
    if (!id || !/^[\w-]+$/.test(id)) continue;
    const ids = (Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : []).map(object)
      .filter(identifier => ['ISBN_10', 'ISBN_13'].includes(String(identifier.type)));
    if (!ids.length || ids.some(identifier => typeof identifier.identifier !== 'string'
      || cleanIsbn(identifier.identifier).length !== (identifier.type === 'ISBN_10' ? 10 : 13)
      || canonicalBookIsbn(identifier.identifier) !== expected)) continue;
    const title = text(info.title);
    if (!title) continue;
    const book = mapVolumeFacts(info, id, title, expected);
    const isbn10 = ids.find(identifier => identifier.type === 'ISBN_10');
    if (isbn10) { book.isbn10 = cleanIsbn(String(isbn10.identifier)); book.provenance!.isbn10 = GOOGLE_BOOKS_SOURCE; }
    return { status: 'success', book, diagnostic: { code: 'exact_isbn' } };
  }
  return { status: 'not_found', book: null, diagnostic: { code: Number(data.totalItems) === 0 ? 'no_results' : 'no_exact_isbn' } };
}

/** Map a single volume, without combining editions or sources. */
function mapVolumeFacts(info: RecordValue, id: string, title: string, expected = ''): BookInfo {
    const book: BookInfo = { id: `google-books-${id}`, title, ...(expected ? { isbn13: expected } : {}), provider: GOOGLE_BOOKS_SOURCE, provenance: {} };
    const subtitle = text(info.subtitle), publisher = text(info.publisher);
    const authors = [...new Set((Array.isArray(info.authors) ? info.authors : []).map(author => text(author)).filter((v): v is string => !!v))];
    if (subtitle) book.subtitle = subtitle;
    if (publisher) book.publisher = publisher;
    if (authors.length) book.authors = authors;
    const date = normalizePublicationDate(info.publishedDate);
    if (date && +date.slice(0, 4) >= 1450 && +date.slice(0, 4) <= new Date().getFullYear() + 1) {
      book.publishedDate = date; book.year = +date.slice(0, 4);
    }
    if (typeof info.pageCount === 'number' && Number.isSafeInteger(info.pageCount) && info.pageCount > 0 && info.pageCount <= 20000) book.pageCount = info.pageCount;
    const language = text(info.language, 30);
    if (language) book.language = normalizeLanguage(language);
    const infoLink = volumeUrl(info.infoLink, id), previewLink = volumeUrl(info.previewLink, id);
    const images = object(info.imageLinks);
    const coverUrl = ['thumbnail', 'smallThumbnail', 'small', 'medium', 'large', 'extraLarge']
      .map(key => volumeUrl(images[key], id, true)).find(Boolean);
    const categories = [...new Set((Array.isArray(info.categories) ? info.categories : []).map(category => text(category)).filter((value): value is string => !!value))];
    const mainCategory = text(info.mainCategory);
    book.googleBooksReference = { volumeId: id, isbn: expected, infoLink, previewLink, coverUrl,
      ...(categories.length ? { categories } : {}), ...(mainCategory ? { mainCategory } : {}),
      descriptionAvailable: typeof info.description === 'string' && !!info.description.trim(), contentReviewRequired: true };
    if (book.googleBooksReference.descriptionAvailable || coverUrl) book.bibliographicWarnings = [
      'Google Books: descrição/capa disponíveis como referência; direitos de uso comercial exigem verificação.'];
    // Descriptions/covers are references for rights review, never automatic commercial content.
    const links: NonNullable<BookInfo['sourceLinks']> = [];
    if (infoLink) links.push({ source: 'google_books', kind: 'info', url: infoLink, isbn: expected });
    if (previewLink) links.push({ source: 'google_books', kind: 'preview', url: previewLink, isbn: expected });
    if (links.length) book.sourceLinks = links;
    for (const field of Object.keys(book)) if (!['id', 'provider', 'provenance'].includes(field)) book.provenance![field] = GOOGLE_BOOKS_SOURCE;
    return book;
}

export type TitleSearchSource = 'google_books' | 'curitiba' | 'amazon';
export type TitleSearchCandidate = { source: TitleSearchSource; key: string; book: BookInfo };
export type GoogleBooksTitleResult = {
  status: GoogleBooksResult['status']; candidates: TitleSearchCandidate[];
  diagnostic: GoogleBooksResult['diagnostic'];
};

export function normalizeTitleQuery(value: unknown): string | undefined {
  const title = text(value, 200)?.replace(/\s+/g, ' ');
  return title && title.length >= 2 ? title : undefined;
}

export function mapGoogleBooksTitleResponse(payload: unknown): GoogleBooksTitleResult {
  const data = object(payload);
  if (data.kind !== 'books#volumes' || !Number.isSafeInteger(data.totalItems) || Number(data.totalItems) < 0
    || (data.items !== undefined && !Array.isArray(data.items)) || (Number(data.totalItems) > 0 && !Array.isArray(data.items)))
    return { status: 'unavailable', candidates: [], diagnostic: { code: 'invalid_response' } };
  const candidates: TitleSearchCandidate[] = [];
  for (const item of (Array.isArray(data.items) ? data.items : []).slice(0, 20)) {
    const volume = object(item), info = object(volume.volumeInfo), id = text(volume.id, 100), title = text(info.title);
    if (!id || !/^[\w-]+$/.test(id) || !title || candidates.some(candidate => candidate.key === id)) continue;
    const ids = (Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : []).map(object)
      .filter(identifier => ['ISBN_10', 'ISBN_13'].includes(String(identifier.type)))
      .filter(identifier => typeof identifier.identifier === 'string'
        && cleanIsbn(identifier.identifier).length === (identifier.type === 'ISBN_10' ? 10 : 13)
        && canonicalBookIsbn(identifier.identifier));
    const canonical = [...new Set(ids.map(identifier => canonicalBookIsbn(String(identifier.identifier))))];
    const book = mapVolumeFacts(info, id, title, canonical.length === 1 ? canonical[0] : undefined);
    if (canonical.length === 1) {
      const isbn10 = ids.find(identifier => identifier.type === 'ISBN_10');
      if (isbn10) book.isbn10 = cleanIsbn(String(isbn10.identifier));
    }
    if (canonical.length > 1) book.bibliographicWarnings = [...(book.bibliographicWarnings || []), 'ISBNs conflitantes nesta edição; confira manualmente.'];
    if (book.isbn10) book.provenance!.isbn10 = GOOGLE_BOOKS_SOURCE;
    candidates.push({ source: 'google_books', key: id, book });
  }
  return { status: candidates.length ? 'success' : 'not_found', candidates,
    diagnostic: { code: candidates.length ? 'title_candidates' : Number(data.totalItems) > 0 ? 'no_usable_results' : 'no_results' } };
}
