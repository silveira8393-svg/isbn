import { normalizePublicationDate } from '../../shared/publicationDate';
import { evaluateTitleEditionCompatibility, type EditionCompatibility } from './titleEditionCompatibility';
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
 * remaining omissions from the candidate, retaining consolidated priorities and content rules.
 * No raw/rejected provider response is accepted by this function.
 */
export function complementSelectedTitle(selected: BookInfo, admitted: BookInfo | null, evaluations: Partial<Record<string, EditionCompatibility>> = {}): BookInfo {
  if (!admitted) return structuredClone(selected);
  const merged = structuredClone(admitted);
  const present = (value: unknown) => value != null && (typeof value === 'string'
    ? !!value.trim() && !['-', 'n/a', 'nao informado', 'nao disponivel', 'indisponivel', 'null', 'none', 'titulo nao cadastrado'].includes(value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()) : Array.isArray(value) ? value.length > 0
      : typeof value === 'number' ? Number.isFinite(value) && value > 0 : true);
  const candidate = titleEditionCandidate(selected);
  const own = evaluateTitleEditionCompatibility(candidate, { source: candidate.source, book: selected });
  const restricted = new Set([...own.restrictedFields, ...Object.values(evaluations)
    .filter(value => value?.eligibleForAutomaticEnrichment).flatMap(value => value!.restrictedFields)]);
  if (restricted.has('year') || restricted.has('publishedDate')) { restricted.add('year'); restricted.add('publishedDate'); }
  const skipped = new Set<string>(['provenance', 'sourceLinks', 'editionReferences', 'bibliographicWarnings', ...restricted]);
  if (present(admitted.weight)) skipped.add('weightUnit');
  if (['width', 'height', 'depth'].some(key => present(admitted[key as keyof BookInfo]))) {
    skipped.add('dimensionsUnit');
    if (selected.dimensionsUnit !== admitted.dimensionsUnit) ['width', 'height', 'depth'].forEach(key => skipped.add(key));
  }
  merged.provenance = { ...merged.provenance };
  for (const [key, value] of Object.entries(selected)) {
    if (skipped.has(key) || !present(value) || present(admitted[key as keyof BookInfo])) continue;
    if (key === 'publishedDate' && !normalizePublicationDate(String(value))) continue;
    merged[key as keyof BookInfo] = structuredClone(value) as never;
    if (selected.provenance?.[key]) merged.provenance[key] = selected.provenance[key];
    else delete merged.provenance[key];
  }
  // Units follow the copied measurements, never a unit left over from an empty source field.
  if (!present(admitted.weight) && present(merged.weight)) merged.weightUnit = selected.weightUnit;
  if (!['width', 'height', 'depth'].some(key => present(admitted[key as keyof BookInfo]))) {
    merged.dimensionsUnit = selected.dimensionsUnit;
  }
  for (const key of ['amazonTitleReference', 'curitibaTitleReference', 'googleBooksReference'] as const) {
    if (selected[key]) merged[key] = structuredClone(selected[key]) as never;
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
