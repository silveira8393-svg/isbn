import type { BookInfo } from '../types';
import type { TitleSearchCandidate } from '../../shared/googleBooks';
import { bookSourceLinks } from './bookSourceLinks';
import { editionReferences } from './editionReferences';
import { imageReferences } from './imageUrls';

/** The operation owns a detached, frozen snapshot; later UI/provider changes cannot replace it. */
export function captureTitleEdition(book: BookInfo): BookInfo {
  const freeze = <T,>(value: T): T => {
    if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
  };
  return freeze(structuredClone(book));
}

export function titleEditionCandidate(book: BookInfo): TitleSearchCandidate {
  const source = book.amazonTitleReference || book.provider === 'Amazon SP-API' ? 'amazon'
    : book.curitibaTitleReference || book.provider === 'Distribuidora Curitiba' ? 'curitiba' : 'google_books';
  return { source, key: book.id, book };
}

/** Provider priorities have already been resolved by the shared core. Fill the selected edition's
 * omissions from that filtered result, retaining its original values and existing content rules.
 * No raw/rejected provider response is accepted by this function.
 */
export function complementSelectedTitle(selected: BookInfo, admitted: BookInfo | null): BookInfo {
  if (!admitted) return structuredClone(selected);
  const merged = structuredClone(admitted);
  const present = (value: unknown) => value != null && (typeof value === 'string'
    ? !!value.trim() && value !== 'Título não cadastrado' : Array.isArray(value) ? value.length > 0
      : typeof value === 'number' ? Number.isFinite(value) && value > 0 : true);
  merged.provenance = { ...merged.provenance };
  for (const [key, value] of Object.entries(selected)) {
    if (['provenance', 'sourceLinks', 'editionReferences', 'bibliographicWarnings'].includes(key) || !present(value)) continue;
    merged[key as keyof BookInfo] = structuredClone(value) as never;
    if (selected.provenance?.[key]) merged.provenance[key] = selected.provenance[key];
    else delete merged.provenance[key];
  }
  const images = imageReferences([selected.coverUrl, selected.thumbnailUrl, ...(selected.additionalImages || []),
    admitted.coverUrl, admitted.thumbnailUrl, ...(admitted.additionalImages || [])]);
  if (images.length) {
    merged.coverUrl = images[0]; merged.thumbnailUrl = images[0]; merged.additionalImages = images.slice(1);
  }
  merged.sourceLinks = bookSourceLinks({ ...merged, sourceLinks: [...(selected.sourceLinks || []), ...(admitted.sourceLinks || [])] });
  merged.editionReferences = editionReferences({ ...merged,
    editionReferences: [...editionReferences(selected), ...editionReferences(admitted)] });
  merged.bibliographicWarnings = [...new Set([...(selected.bibliographicWarnings || []), ...(admitted.bibliographicWarnings || [])])];
  return merged;
}
