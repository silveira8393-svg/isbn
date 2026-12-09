import { createHash } from 'node:crypto';
import { LOCAL_PHOTO_MAX_BYTES, parseLocalPhotoReference } from '../shared/localPhotoTransport.js';
import type { MediaImage } from '../shared/magazordMedia.js';
import { validateMediaImage } from './magazordMediaImage.js';
import { priceUuid } from '../shared/magazordPrice.js';

export class LocalPhotoError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
const fail = (code: string, status = 400): never => { throw new LocalPhotoError(code, status); };
const prefix = 'x-isbn-media-';
const keys = ['registration-id', 'operation-id', 'position', 'reference', 'format', 'sha256'];
/** Headers carry only strict ASCII metadata. Binary requests imply action=upload. */
export function localPhotoMetadata(request: Request) {
  for (const key of request.headers.keys()) {
    if (key.startsWith(prefix) && !keys.includes(key.slice(prefix.length))) fail('invalid_local_photo_metadata');
  }
  const get = (key: string) => request.headers.get(prefix + key) || '';
  const reference = get('reference'), identity = parseLocalPhotoReference(reference);
  const registrationId = get('registration-id'), operationId = get('operation-id'), position = get('position');
  if (!priceUuid(registrationId) || !priceUuid(operationId) || !/^(?:[0-9]|1[0-9])$/.test(position)
    || !identity || get('format') !== identity.format || get('sha256') !== identity.transmittedHash
    || request.headers.has('content-encoding')) fail('invalid_local_photo_metadata');
  return { action: 'upload', registrationId, operationId, position: Number(position), reference };
}
/** Called only after authorization and journal/context checks. Never reads without a bound. */
export async function readLocalPhoto(request: Request, signal: AbortSignal): Promise<MediaImage> {
  if (signal.aborted) return fail('local_photo_read_unavailable', 408);
  const identity = parseLocalPhotoReference(request.headers.get(prefix + 'reference'))!;
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^(0|[1-9][0-9]*)$/.test(declared) || !Number.isSafeInteger(Number(declared))))
    return fail('invalid_local_photo_length');
  if (declared !== null && Number(declared) > LOCAL_PHOTO_MAX_BYTES) return fail('local_photo_too_large', 413);
  if (!request.body) return fail('invalid_local_photo_body');
  const reader = request.body.getReader(), parts: Uint8Array[] = [];
  let total = 0;
  const hash = createHash('sha256');
  let abort!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    abort = () => { void reader.cancel().catch(() => {}); reject(new LocalPhotoError('local_photo_read_unavailable', 408)); };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (signal.aborted) return fail('local_photo_read_unavailable', 408);
      if (done) break;
      total += value.byteLength;
      if (total > LOCAL_PHOTO_MAX_BYTES) return fail('local_photo_too_large', 413);
      hash.update(value); parts.push(value);
    }
  } catch (error) {
    if (error instanceof LocalPhotoError) throw error;
    return fail('invalid_local_photo_body');
  } finally {
    signal.removeEventListener('abort', abort);
    void reader.cancel().catch(() => {}); reader.releaseLock();
  }
  if (!total || (declared !== null && total !== Number(declared))) return fail('invalid_local_photo_length');
  if (hash.digest('hex') !== identity.transmittedHash) return fail('local_photo_hash_mismatch');
  const bytes = new Uint8Array(Buffer.concat(parts));
  try { validateMediaImage(bytes, identity.format, true); } catch { return fail('media_source_invalid', 409); }
  return { bytes, format: identity.format, name: identity.transmittedHash.slice(0, 32) + '.' + identity.format };
}
