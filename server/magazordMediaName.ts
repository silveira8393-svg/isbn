import { createHash } from 'node:crypto';
import type { MediaImage } from '../shared/magazordMedia.js';

/** Immutable adoption boundary. Never advance this date on subsequent deployments. */
export const MEDIA_NAME_ADOPTED_AT = '2026-12-09T20:41:00Z';
type NamingJob = { child_code: string; image_position: number; created_at?: string };

/** Derived only from persisted identity and validated transmitted bytes; no retry authority. */
export function magazordMediaName(job: NamingJob, image: MediaImage): string {
  const created = typeof job.created_at === 'string' ? Date.parse(job.created_at) : NaN;
  if (!Number.isFinite(created)) throw new Error('invalid_media_naming_timestamp');
  const hash = createHash('sha256').update(image.bytes).digest('hex').slice(0, 32);
  if (created < Date.parse(MEDIA_NAME_ADOPTED_AT)) return hash + '.' + image.format;
  if (typeof job.child_code !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N}._ -]{0,24}$/u.test(job.child_code)
    || job.child_code.trim() !== job.child_code || !Number.isInteger(job.image_position)
    || job.image_position < 0 || job.image_position > 19) throw new Error('invalid_media_naming_identity');
  // Safe literal codes never start with underscore. Escaped UTF-8 uses that reserved
  // prefix, making both domains disjoint and preserving every byte without normalization.
  const child = /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(job.child_code) ? job.child_code
    : '_' + Buffer.from(job.child_code, 'utf8').toString('hex');
  const sequence = String(job.image_position + 1).padStart(2, '0');
  const name = child + '_' + sequence + '_' + hash + '.' + image.format;
  if (name.length > 100) throw new Error('media_name_too_long');
  return name;
}
