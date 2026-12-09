import { LOCAL_PHOTO_MAX_BYTES, parseLocalPhotoReference } from '../../shared/localPhotoTransport.js';
import { MEDIA_IMAGE_MAX_PIXELS, MEDIA_IMAGE_MAX_SIDE, MEDIA_IMAGE_MAX_SOURCE_BYTES, MEDIA_IMAGE_MAX_DECODE_PIXELS } from '../../shared/mediaImageLimits.js';
import type { MediaImageFormat } from '../../shared/magazordMedia.js';
import { inspectLocalPhoto, validatePhotoPng, type PhotoFacts } from './localPhotoStructure.js';
import { photoBrowser, type PhotoBrowser, type DecodedPhoto } from './localPhotoBrowser.js';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
export type PhotoProcedure = 'resize'|'compression'|'conversion'|'orientation'|'metadata';
export type PhotoPreparationOptions = { signal?: AbortSignal; removePersonalMetadata?: boolean };
export type PreparedLocalPhoto = Readonly<{
  blob: Blob; format: MediaImageFormat; mime: string; originalSize: number; preparedSize: number;
  originalResolution: Readonly<{width:number;height:number}>; preparedResolution: Readonly<{width:number;height:number}>;
  originalHash: string; transmittedHash: string; reference: string; preserved: boolean; processed: boolean;
  /** Optional for snapshots created before the explicit privacy choice existed. */
  removePersonalMetadata?: boolean;
  procedures?: readonly PhotoProcedure[];
  reasons: readonly ('size'|'resolution'|'orientation'|'metadata')[];
}>;
const abort = (signal?: AbortSignal) => signal?.throwIfAborted();
const resolution = (facts: PhotoFacts) => facts.orientation >= 5
  ? {width:facts.height,height:facts.width} : {width:facts.width,height:facts.height};

/** A preparer owns one decode at a time. This is not an upload queue or an operation manager. */
export function createLocalPhotoPreparer(browser: PhotoBrowser = photoBrowser) {
  let busy = false;
  return async (original: Blob, { signal, removePersonalMetadata = false }: PhotoPreparationOptions = {}): Promise<PreparedLocalPhoto> => {
    abort(signal);
    if (busy) throw new Error('Outra fotografia está sendo preparada. Aguarde a conclusão.');
    busy = true; let decoded: DecodedPhoto | undefined;
    try {
      if (original.size > MEDIA_IMAGE_MAX_SOURCE_BYTES) throw new Error('A imagem excede o limite seguro de obtenção (20.000.000 bytes).');
      if (!original.size) throw new Error('A fotografia está vazia.');
      if (!(Object.values(MIME) as string[]).includes(original.type)) throw new Error('Selecione uma fotografia JPEG, PNG ou WebP.');
      let bytes: ArrayBuffer | undefined = await original.arrayBuffer(); abort(signal);
      const originalHash = await browser.hash(bytes); abort(signal);
      const facts = inspectLocalPhoto(new Uint8Array(bytes));
      if (facts.width * facts.height > MEDIA_IMAGE_MAX_DECODE_PIXELS) throw new Error('A imagem excede o limite seguro de decodificação (40 milhões de pixels).');
      if (MIME[facts.format] !== original.type) throw new Error('O MIME não corresponde ao conteúdo da fotografia.');
      await validatePhotoPng(facts, signal); abort(signal);
      facts.png = undefined; bytes = undefined;
      const oriented = resolution(facts), reasons: PreparedLocalPhoto['reasons'][number][] = [];
      if (original.size > LOCAL_PHOTO_MAX_BYTES) reasons.push('size');
      if (facts.width*facts.height > MEDIA_IMAGE_MAX_PIXELS || oriented.width > MEDIA_IMAGE_MAX_SIDE || oriented.height > MEDIA_IMAGE_MAX_SIDE) reasons.push('resolution');
      if (facts.orientation !== 1) reasons.push('orientation');
      if (removePersonalMetadata && facts.metadata) reasons.push('metadata');
      try { decoded = await browser.decode(original); }
      catch { abort(signal); throw new Error('Não foi possível decodificar a fotografia neste navegador.'); }
      abort(signal);
      if (decoded.width !== oriented.width || decoded.height !== oriented.height)
        throw new Error('O navegador não confirmou as dimensões e a orientação da fotografia.');
      const finish = (blob: Blob, format: MediaImageFormat, size: {width:number;height:number}, hash: string, preserved: boolean, outputMetadata = facts.metadata): PreparedLocalPhoto => {
        const reference = `local-photo:v1:${originalHash}:${format}:${hash}`;
        if (!parseLocalPhotoReference(reference)) throw new Error('Não foi possível identificar a fotografia.');
        return Object.freeze({blob,format,mime:MIME[format],originalSize:original.size,preparedSize:blob.size,
          originalResolution:Object.freeze({width:facts.width,height:facts.height}),preparedResolution:Object.freeze(size),
          originalHash,transmittedHash:hash,reference,preserved,processed:!preserved,removePersonalMetadata,reasons:Object.freeze(reasons),procedures:Object.freeze(preserved ? [] : [
            ...(size.width !== oriented.width || size.height !== oriented.height ? ['resize' as const] : []),
            ...(blob.size < original.size && format === facts.format && format !== 'png' ? ['compression' as const] : []),
            ...(format !== facts.format ? ['conversion' as const] : []),
            ...(facts.orientation !== 1 ? ['orientation' as const] : []),
            ...(facts.metadata && !outputMetadata ? ['metadata' as const] : []),
          ])});
      };
      if (!reasons.length) return finish(original, facts.format, oriented, originalHash, true);
      const scale = Math.min(1, MEDIA_IMAGE_MAX_SIDE/oriented.width, MEDIA_IMAGE_MAX_SIDE/oriented.height, Math.sqrt(MEDIA_IMAGE_MAX_PIXELS/(oriented.width*oriented.height)));
      const firstWidth = Math.max(1,Math.floor(oriented.width*scale)), firstHeight = Math.max(1,Math.floor(oriented.height*scale));
      const firstLongest = Math.max(firstWidth,firstHeight), minimumLongest = Math.min(1600,firstLongest);
      // Never work from a previously encoded attempt. All draws use the one oriented original decode.
      let longest = firstLongest;
      for (let step = 0; step < 12; step++) {
        const ratio = longest/Math.max(oriented.width,oriented.height);
        const width = Math.max(1,Math.floor(oriented.width*ratio)), height = Math.max(1,Math.floor(oriented.height*ratio));
        const formats: MediaImageFormat[] = facts.alpha ? ['png','webp']
          : facts.format === 'png' ? ['png','webp','jpg'] : facts.format === 'webp' ? ['webp','jpg'] : ['jpg','webp'];
        for (const format of formats) {
          for (const quality of format === 'png' ? [undefined] : [0.95,0.92,0.88]) {
            abort(signal); let blob: Blob | null;
            try { blob = await browser.encode(decoded, {width,height,mime:MIME[format],quality}); }
            catch { abort(signal); continue; }
            abort(signal);
            if (!blob || blob.type !== MIME[format] || !blob.size || blob.size > LOCAL_PHOTO_MAX_BYTES) continue;
            const output = await blob.arrayBuffer(); abort(signal);
            let verified: PhotoFacts;
            try { verified = inspectLocalPhoto(new Uint8Array(output)); await validatePhotoPng(verified,signal); }
            catch { abort(signal); continue; }
            if (verified.format !== format || verified.width !== width || verified.height !== height
              || verified.width > MEDIA_IMAGE_MAX_SIDE || verified.height > MEDIA_IMAGE_MAX_SIDE || verified.width*verified.height > MEDIA_IMAGE_MAX_PIXELS || verified.orientation !== 1 || (removePersonalMetadata && verified.metadata)) continue;
            const hash = await browser.hash(output); abort(signal);
            return finish(blob,format,{width,height},hash,false,verified.metadata);
          }
        }
        if (longest <= minimumLongest) break;
        longest = Math.max(minimumLongest,Math.floor(longest*0.85));
      }
      throw new Error('Não foi possível preparar a foto dentro dos limites com qualidade adequada. Selecione outra fotografia.');
    } finally { try { decoded?.close(); } finally { busy = false; } }
  };
}

/** Isolated entry point; deliberately not imported by the registration UI. */
export const prepareLocalPhoto = createLocalPhotoPreparer();
