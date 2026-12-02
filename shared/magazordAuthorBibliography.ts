import { canonicalBookIsbn } from '../src/utils/isbn.js';

export interface AuthorBibliographyInput { title: string; isbn: string; author: string }
export interface AuthorBibliography extends AuthorBibliographyInput {
  registration_id: string; store_id: string; actor_id: string; registration_fingerprint: string;
  parent_code: string; child_code: string; category_id: number | null; snapshot_hash: string;
}
export const authorCode = (v: unknown): v is string => typeof v === 'string'
  && /^[\p{L}\p{N}][\p{L}\p{N}._ -]{0,24}$/u.test(v) && v.trim() === v;
export const historicalAuthorTarget = (parent: string, child: string) =>
  ['lvp021','lvp022'].includes(parent.toLowerCase()) || ['9786583856166','9788551006757'].includes(child);
export function authorBibliographyInput(value: unknown): AuthorBibliographyInput {
  const v = value as AuthorBibliographyInput;
  if (!v || typeof v !== 'object' || Array.isArray(v)
    || Object.keys(v).sort().join(',') !== 'author,isbn,title'
    || typeof v.title !== 'string' || !v.title.trim() || v.title !== v.title.trim() || v.title.length > 100
    || typeof v.author !== 'string' || !v.author.trim() || v.author !== v.author.trim() || v.author.length > 250
    || /[\u0000-\u001f\u007f]/.test(v.title + v.author)
    || typeof v.isbn !== 'string' || canonicalBookIsbn(v.isbn) !== v.isbn)
    throw new Error('invalid_author_bibliography');
  return { title: v.title, isbn: v.isbn, author: v.author };
}
/** Length-prefix encoding shared with PostgreSQL; identifiers, source identity and value are all bound. */
export function authorBibliographyParts(v: Omit<AuthorBibliography, 'snapshot_hash'>): string[] {
  return [v.registration_id,v.store_id,v.actor_id,v.registration_fingerprint,
    v.parent_code,v.child_code,v.title,v.isbn,v.author,v.category_id === null ? '' : String(v.category_id)];
}
