import type { MediaImageFormat } from './magazordMedia.js';

export { MEDIA_IMAGE_MAX_BYTES as LOCAL_PHOTO_MAX_BYTES } from './mediaImageLimits.js';
// Original hash is declarative; transmitted hash is verified by the server.
export function parseLocalPhotoReference(value: unknown): { originalHash: string; format: MediaImageFormat; transmittedHash: string } | null {
  if (typeof value !== 'string') return null;
  const match = /^local-photo:v1:([0-9a-f]{64}):(jpg|png|webp):([0-9a-f]{64})$/.exec(value);
  return match ? { originalHash: match[1], format: match[2] as MediaImageFormat, transmittedHash: match[3] } : null;
}
