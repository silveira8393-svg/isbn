import { createLocalPhotoPreparer, type PreparedLocalPhoto, type PhotoPreparationOptions } from '../utils/prepareLocalPhoto';

export type PhotoDiagnostic = Omit<PreparedLocalPhoto, 'blob'> & { originalFormat: string; released: boolean };
export type LocalPhotoEntry = { photo?: PreparedLocalPhoto; preview?: string; diagnostic: PhotoDiagnostic };
/** One form owns this transient session. Only metadata may leave it for persistence. */
export function createLocalPhotoSession(prepare = createLocalPhotoPreparer()) {
  const listeners = new Set<() => void>();
  const entries = new Map<string, LocalPhotoEntry>();
  const sources = new Map<string,string>();
  let controller = new AbortController(), generation = 0, busy = false;
  const clear = () => { generation++; controller.abort(); controller = new AbortController();
    for (const entry of entries.values()) if (entry.preview) URL.revokeObjectURL(entry.preview);
    entries.clear(); sources.clear(); for (const listener of listeners) listener(); };
  const session = {
    clear,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    version: () => generation,
    hasBlobs: () => [...entries.values()].some(entry => !!entry.photo),
    async prepare(file: Blob, { removePersonalMetadata = false, signal: externalSignal }: PhotoPreparationOptions = {}) {
      if (busy) throw new Error('Aguarde a preparação das fotografias.');
      busy = true; const current = generation, signal = AbortSignal.any([controller.signal,...(externalSignal?[externalSignal]:[])]);
      try {
        const photo = await prepare(file, { signal, removePersonalMetadata });
        if (current !== generation) throw new DOMException('Seleção cancelada.', 'AbortError');
        signal.throwIfAborted();
        const existing = entries.get(photo.reference);
        if (existing?.photo) return photo.reference;
        const { blob: _, ...metadata } = photo;
        entries.set(photo.reference, { photo, preview: URL.createObjectURL(photo.blob),
          diagnostic: { ...metadata, originalFormat: file.type.replace('image/', ''), released: false } });
        return photo.reference;
      } finally { busy = false; }
    },
    pruneSources(selected: string[]) {
      for(const [source,reference] of sources)if(!selected.includes(source)){
        sources.delete(source);
        if(!selected.includes(reference) && ![...sources.values()].includes(reference))session.remove(reference);
      }
    },
    resolve: (reference: string) => sources.get(reference) ?? reference,
    async prepareReference(reference: string, load: (signal: AbortSignal) => Promise<Blob>, signal?: AbortSignal): Promise<string> {
      const existing = sources.get(reference);
      if (existing && entries.get(existing)?.photo) return existing;
      const current=generation, combined=AbortSignal.any([controller.signal,...(signal?[signal]:[])]);
      const blob=await load(combined); combined.throwIfAborted();
      if(current!==generation)throw new DOMException('Seleção cancelada.','AbortError');
      const result=await session.prepare(blob,{signal:combined}); combined.throwIfAborted();
      if(current!==generation)throw new DOMException('Seleção cancelada.','AbortError');
      sources.set(reference,result); return result;
    },
    get: (reference: string) => entries.get(sources.get(reference) ?? reference),
    release(reference: string) {
      const entry = entries.get(reference); if (!entry) return;
      if (entry.preview) URL.revokeObjectURL(entry.preview);
      entry.preview = undefined; entry.photo = undefined; entry.diagnostic = { ...entry.diagnostic, released: true };
    },
    remove(reference: string) { const entry = entries.get(reference); if (entry?.preview) URL.revokeObjectURL(entry.preview); entries.delete(reference); },
    diagnostics() { return Object.fromEntries([...entries].map(([ref, entry]) => [ref, { ...entry.diagnostic }])); },
  };
  return session;
}
export type LocalPhotoSession = ReturnType<typeof createLocalPhotoSession>;
