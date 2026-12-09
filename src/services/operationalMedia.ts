import { createMediaQueue, type MediaQueueContext } from './mediaQueue';
import type { LocalPhotoSession } from './localPhotoSession';
import { imageReferences } from '../utils/imageUrls';
import { parseLocalPhotoReference } from '../../shared/localPhotoTransport';

/** Capture order and metadata before product creation, never bytes or object URLs. */
export function captureMediaSelection(context: MediaQueueContext, references: string[], photos?: LocalPhotoSession) {
  const selected = imageReferences(references).map(reference => photos?.resolve(reference) ?? reference);
  if (!selected.length || selected.length > 20) throw new Error('Selecione entre uma e vinte imagens antes de confirmar.');
  const queue = createMediaQueue({ context, getContext: () => context, items: selected.map((reference, index) => {
    if (!parseLocalPhotoReference(reference)) return { id: 'image-' + index, kind: 'reference' as const, reference };
    const photo = photos?.get(reference)?.photo;
    if (!photo) throw new Error('Fotografia local indisponível. Volte à seleção antes de iniciar uma nova operação.');
    return { id: 'image-' + index, kind: 'local' as const, photo };
  }) });
  return queue.getSnapshot();
}
