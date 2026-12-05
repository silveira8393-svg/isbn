import { createLocalPhotoPreparer, type PreparedLocalPhoto, type PhotoPreparationOptions } from '../utils/prepareLocalPhoto';

export type PhotoDiagnostic = Omit<PreparedLocalPhoto, 'blob'> & { originalFormat: string; released: boolean };
export type LocalPhotoEntry = { photo?: PreparedLocalPhoto; preview?: string; diagnostic: PhotoDiagnostic };
/** One form owns this transient session. Only metadata may leave it for persistence. */
export function createLocalPhotoSession(prepare = createLocalPhotoPreparer()) {
  const listeners = new Set<() => void>();
  const entries = new Map<string, LocalPhotoEntry>();
  let controller = new AbortController(), generation = 0, busy = false;
  const clear = () => { generation++; controller.abort(); controller = new AbortController();
    for (const entry of entries.values()) if (entry.preview) URL.revokeObjectURL(entry.preview);
    entries.clear(); for (const listener of listeners) listener(); };
  return {
    clear,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    version: () => generation,
    hasBlobs: () => [...entries.values()].some(entry => !!entry.photo),
    async prepare(file: Blob, { removePersonalMetadata = false }: Pick<PhotoPreparationOptions, 'removePersonalMetadata'> = {}) {
      if (busy) throw new Error('Aguarde a preparação das fotografias.');
      busy = true; const current = generation, signal = controller.signal;
      try {
        const photo = await prepare(file, { signal, removePersonalMetadata });
        if (current !== generation) throw new DOMException('Seleção cancelada.', 'AbortError');
        const existing = entries.get(photo.reference);
        if (existing?.photo) return photo.reference;
        const { blob: _, ...metadata } = photo;
        entries.set(photo.reference, { photo, preview: URL.createObjectURL(photo.blob),
          diagnostic: { ...metadata, originalFormat: file.type.replace('image/', ''), released: false } });
        return photo.reference;
      } finally { busy = false; }
    },
    get: (reference: string) => entries.get(reference),
    release(reference: string) {
      const entry = entries.get(reference); if (!entry) return;
      if (entry.preview) URL.revokeObjectURL(entry.preview);
      entry.preview = undefined; entry.photo = undefined; entry.diagnostic = { ...entry.diagnostic, released: true };
    },
    remove(reference: string) { const entry = entries.get(reference); if (entry?.preview) URL.revokeObjectURL(entry.preview); entries.delete(reference); },
    diagnostics() { return Object.fromEntries([...entries].map(([ref, entry]) => [ref, { ...entry.diagnostic }])); },
  };
}
export type LocalPhotoSession = ReturnType<typeof createLocalPhotoSession>;
