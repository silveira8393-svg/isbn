import { createHash } from 'node:crypto';
import { authorBibliographyInput, authorBibliographyParts, authorCode, historicalAuthorTarget,
  type AuthorBibliography } from '../shared/magazordAuthorBibliography.js';
import { seoUuid } from '../shared/magazordSeo.js';

export function authorBibliographyHash(value: Omit<AuthorBibliography, 'snapshot_hash'>): string {
  const canonical = authorBibliographyParts(value).map(v => Buffer.byteLength(v, 'utf8') + ':' + v).join('');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
export function assertAuthorBibliography(value: AuthorBibliography, registration: {
  id: string; parent_code: string; child_code: string; fingerprint: string;
}, store: string, actor: string) {
  authorBibliographyInput({ title: value?.title, isbn: value?.isbn, author: value?.author,
    ...(value?.bibliographic_values!=null?{condition:value.condition,bibliographic_values:value.bibliographic_values}:{}) });
  if (!value || !seoUuid(value.registration_id) || value.registration_id !== registration.id
    || (value.condition!=null)!==(value.bibliographic_values!=null)
    || value.store_id !== store || value.actor_id !== actor
    || value.parent_code !== registration.parent_code || value.child_code !== registration.child_code
    || value.registration_fingerprint !== registration.fingerprint
    || !/^[a-f0-9]{64}$/.test(registration.fingerprint)
    || !authorCode(value.parent_code) || !authorCode(value.child_code)
    || historicalAuthorTarget(value.parent_code,value.child_code)
    || !(value.category_id === null || Number.isSafeInteger(value.category_id) && value.category_id > 0)
    || value.snapshot_hash !== authorBibliographyHash(value))
    throw new Error('author_bibliography_integrity');
}
