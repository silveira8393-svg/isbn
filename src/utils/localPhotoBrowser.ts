export type DecodedPhoto = { source: CanvasImageSource; width: number; height: number; close(): void };
export type PhotoEncoding = { width: number; height: number; mime: string; quality?: number };
export type PhotoBrowser = {
  decode(blob: Blob): Promise<DecodedPhoto>;
  encode(image: DecodedPhoto, options: PhotoEncoding): Promise<Blob | null>;
  hash(bytes: ArrayBuffer): Promise<string>;
};
/** Native APIs only. No imports of the Storage client, persistence or HTTP transports. */
export const photoBrowser: PhotoBrowser = {
  async hash(bytes) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  },
  async decode(blob) {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    }
    const url = URL.createObjectURL(blob), image = new Image();
    try {
      image.src = url; await image.decode();
      return { source: image, width: image.naturalWidth, height: image.naturalHeight,
        close: () => { image.src = ''; URL.revokeObjectURL(url); } };
    } catch (error) { image.src = ''; URL.revokeObjectURL(url); throw error; }
  },
  async encode(image, { width, height, mime, quality }) {
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    try {
      const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
      if (!context) throw new Error('Canvas indisponível.');
      context.clearRect(0, 0, width, height); context.drawImage(image.source, 0, 0, width, height);
      // No JPEG conversion is requested for inputs that may have transparency.
      return 'convertToBlob' in canvas ? await canvas.convertToBlob({type:mime,quality})
        : await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
    } finally { canvas.width = 1; canvas.height = 1; }
  },
};
