import { registrationPayload, type RegistrationInput } from './magazordRegistration.js';
import { authorBibliographyInput, type AuthorBibliographyInput } from './magazordAuthorBibliography.js';
import { priceCents, priceUuid } from './magazordPrice.js';
import type { SeoText } from './magazordSeo.js';
import type { MediaQueueSnapshot } from '../src/services/mediaQueue.js';

export const COMMERCIAL_STEPS = ['preflight','registration','characteristics','price','stock','media','seo'] as const;
export type CommercialStep = typeof COMMERCIAL_STEPS[number];
export type CommercialStatus = 'waiting'|'running'|'confirmed'|'not_applicable'|'failed'|'uncertain'|'intervention';
export interface CommercialReview {
  version: 1; id: string; identity: string; input: RegistrationInput; price: string; quantity: number;
  bibliography: AuthorBibliographyInput; seo: SeoText; media: MediaQueueSnapshot;
}
export interface CommercialProgress { steps: Record<CommercialStep, CommercialStatus>; associated: number; total: number; complete: boolean; message?: string }
export const hasBibliography = (review: CommercialReview) => !!Object.keys(review.bibliography.bibliographic_values || {}).length;
export function assertCommercialReview(review: CommercialReview) {
  if (!review || review.version !== 1 || !priceUuid(review.id) || typeof review.identity !== 'string') throw Error('commercial_review_invalid');
  const payload = registrationPayload(review.input); priceCents(review.price);
  if (!Number.isSafeInteger(review.quantity) || review.quantity < 1 || review.quantity > 100000) throw Error('commercial_quantity_invalid');
  if (review.bibliography.title !== review.input.title || review.bibliography.condition !== review.input.condition) throw Error('commercial_bibliography_invalid');
  if (hasBibliography(review)) authorBibliographyInput(review.bibliography);
  else if(review.bibliography.author!==''||review.bibliography.isbn!=='')throw Error('commercial_bibliography_invalid');
  if (review.bibliography.bibliographic_values?.['12'] && review.bibliography.bibliographic_values['12'] !== payload.child.ean)
    throw Error('commercial_bibliography_invalid');
  if (!review.seo || !['text','absent','null','empty'].includes(review.seo.kind)
    || review.seo.kind === 'text' && (typeof review.seo.value !== 'string' || !review.seo.value.trim() || review.seo.value.length > 5000)) throw Error('commercial_seo_invalid');
  if (!review.media || review.media.version !== 1 || !Array.isArray(review.media.items) || !review.media.items.length || review.media.items.length > 20
    || review.media.items.some((item,index) => !item || item.id !== 'image-'+index || !['local','reference'].includes(item.kind) || typeof item.reference !== 'string' || !item.reference)) throw Error('commercial_images_invalid');
  const identity=JSON.parse(review.identity);
  if(!Array.isArray(identity)||identity[2]!==true||review.media.scope!==JSON.stringify([review.id,review.input.childCode,identity[0],identity[1],identity[3],identity[4]??'']))
    throw Error('commercial_images_invalid');
  return payload;
}
export function assertCommercialSession(value: {review:CommercialReview;media:MediaQueueSnapshot;registrationAttempted:boolean}) {
  assertCommercialReview(value.review);
  if(typeof value.registrationAttempted!=='boolean'||value.media?.version!==1||value.media.scope!==value.review.media.scope
    || !Array.isArray(value.media.items)||value.media.items.length!==value.review.media.items.length
    ||value.media.items.some((item,index)=>item.id!==value.review.media.items[index].id||item.kind!==value.review.media.items[index].kind||item.reference!==value.review.media.items[index].reference))
    throw Error('commercial_images_changed');
}
export function commercialProgress(review: CommercialReview): CommercialProgress {
  return { steps: Object.fromEntries(COMMERCIAL_STEPS.map(step => [step, step === 'characteristics' && !hasBibliography(review)
    || step === 'seo' && review.seo.kind !== 'text' ? 'not_applicable' : 'waiting'])) as CommercialProgress['steps'], associated: 0, total: review.media.items.length, complete: false };
}
export const commercialIdentity = (user: { id: string; storeId?: string; active: boolean; role?: unknown; environment?: unknown }) =>
  JSON.stringify([user.id,user.storeId,user.active,user.role,user.environment]);

export class CommercialIssue extends Error {
  constructor(public status: 'failed'|'uncertain'|'intervention', message: string) { super(message); }
}
