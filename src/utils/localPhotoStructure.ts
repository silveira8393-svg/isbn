import type { MediaImageFormat } from '../../shared/magazordMedia.js';

export type PhotoFacts = { format: MediaImageFormat; width: number; height: number; alpha: boolean;
  /** Known personal/opaque metadata blocks; color profiles alone do not set this flag. */
  orientation: number; metadata: boolean; png?: { data: Uint8Array[]; rows: { length: number; count: number }[] } };
const invalid = (): never => { throw new Error('A fotografia está corrompida ou tem uma estrutura não suportada.'); };
const text = (b: Uint8Array, start: number, length: number) => String.fromCharCode(...b.subarray(start, start + length));
const crc32 = (b: Uint8Array) => { let crc = 0xffffffff;
  for (const n of b) { crc ^= n; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
};
/** Reads only TIFF orientation; the module never edits EXIF or treats original metadata as trusted. */
function orientation(b: Uint8Array) {
  const offset = text(b, 0, 6) === 'Exif\0\0' ? 6 : 0;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const little = text(b, offset, 2) === 'II';
  if (!little && text(b, offset, 2) !== 'MM') return invalid();
  const u16 = (p: number) => p >= offset && p + 2 <= b.length ? view.getUint16(p, little) : invalid();
  const u32 = (p: number) => p >= offset && p + 4 <= b.length ? view.getUint32(p, little) : invalid();
  if (u16(offset + 2) !== 42) return invalid();
  const start = offset + u32(offset + 4), count = u16(start); let found = 1;
  if (start < offset + 8 || start + 2 + 12 * count + 4 > b.length) return invalid();
  for (let i = 0; i < count; i++) { const p = start + 2 + 12 * i;
    if (u16(p) === 0x112) { if (u16(p + 2) !== 3 || u32(p + 4) !== 1) return invalid();
      found = u16(p + 8); if (found < 1 || found > 8) return invalid(); }
  }
  return found;
}
/** Browser-safe container inspection. Native decoding and PNG raster validation are separate. */
export function inspectLocalPhoto(b: Uint8Array): PhotoFacts {
  if (b.length < 12) return invalid();
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (p: number) => view.getUint16(p), u32 = (p: number) => view.getUint32(p);
  let width = 0, height = 0, alpha = false, metadata = false, orient = 1;
  const dims = (w: number, h: number) => { if (!w || !h || !Number.isSafeInteger(w * h)) invalid(); width = w; height = h; };
  if (b[0] === 255 && b[1] === 216) {
    let p = 2, frame = false, scan = false;
    while (p < b.length) {
      if (b[p++] !== 255) return invalid(); while (b[p] === 255) p++;
      const marker = b[p++];
      if (marker === 217) { if (!frame || !scan || p !== b.length) return invalid();
        return { format: 'jpg', width, height, alpha, orientation: orient, metadata }; }
      if (!marker || marker === 216) return invalid();
      if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
      if (p + 2 > b.length) return invalid();
      const n = u16(p); if (n < 2 || p + n > b.length) return invalid();
      // ICC payloads remain opaque: validate container bounds, not a browser-specific profile catalog.
      const icc = marker === 226 && n >= 16 && text(b, p + 2, 12) === 'ICC_PROFILE\0';
      if (((marker >= 225 && marker <= 239) || marker === 254) && !icc) metadata = true;
      if (marker === 224 && (n < 16 || text(b,p+2,5) !== 'JFIF\0' || n !== 16+3*b[p+14]*b[p+15])) metadata = true;
      if (marker === 225 && text(b, p + 2, 6) === 'Exif\0\0') orient = orientation(b.subarray(p + 2, p + n));
      if ([192, 193, 194].includes(marker)) { if (n < 11 || n !== 8 + 3 * b[p + 7]) return invalid();
        dims(u16(p + 5), u16(p + 3)); frame = true; }
      if (marker === 218) { if (!frame || n < 6 || n !== 6 + 2 * b[p + 2]) return invalid(); scan = true; }
      p += n;
      if (marker === 218) { const start = p;
        while (p < b.length) { if (b[p] !== 255) { p++; continue; }
          if (b[p + 1] === 0 || (b[p + 1] >= 208 && b[p + 1] <= 215)) { p += 2; continue; } break; }
        if (p === start) return invalid();
      }
    }
    return invalid();
  }
  if (text(b, 0, 8) === '\x89PNG\r\n\x1a\n') {
    let p = 8, depth = 0, color = 0, interlace = 0, ended = false;
    const data: Uint8Array[] = [];
    while (p + 12 <= b.length) {
      const n = u32(p), type = text(b, p + 4, 4);
      if (n > b.length - p - 12 || crc32(b.subarray(p + 4, p + 8 + n)) !== u32(p + 8 + n)) return invalid();
      if (p === 8 && type !== 'IHDR') return invalid();
      if (type === 'IHDR') {
        if (p !== 8 || n !== 13) return invalid(); dims(u32(p + 8), u32(p + 12));
        depth = b[p + 16]; color = b[p + 17]; interlace = b[p + 20];
        const depths: Record<number, number[]> = {0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
        if (!depths[color]?.includes(depth) || b[p + 18] || b[p + 19] || interlace > 1) return invalid();
        alpha = color === 4 || color === 6;
      }
      if (type === 'tRNS') alpha = true;
      if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') return invalid(); // No silent first-frame conversion.
      if (!['IHDR','IDAT','IEND','PLTE','tRNS','iCCP','gAMA','cHRM','sRGB','pHYs','sBIT','bKGD','hIST'].includes(type)) metadata = true;
      if (type === 'eXIf') orient = orientation(b.subarray(p + 8, p + 8 + n));
      if (type === 'IDAT') data.push(b.subarray(p + 8, p + 8 + n));
      p += n + 12; if (type === 'IEND') { if (n || p !== b.length) return invalid(); ended = true; break; }
    }
    if (!ended || !data.length) return invalid();
    const channels: Record<number, number> = {0:1,2:3,3:1,4:2,6:4};
    const passes = interlace ? [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]] : [[0,0,1,1]];
    const rows: { length: number; count: number }[] = [];
    for (const [x,y,dx,dy] of passes) { const w = Math.max(0, Math.ceil((width-x)/dx)), h = Math.max(0, Math.ceil((height-y)/dy));
      if (w && h) rows.push({ length: 1 + Math.ceil(w*channels[color]*depth/8), count: h }); }
    return { format: 'png', width, height, alpha, orientation: orient, metadata, png: { data, rows } };
  }
  if (text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WEBP' && view.getUint32(4, true) === b.length - 8) {
    let p = 12, image = false, canvas = false;
    while (p + 8 <= b.length) {
      const type = text(b, p, 4), n = view.getUint32(p + 4, true), s = p + 8;
      if (n > b.length - s) return invalid();
      if (type === 'VP8 ') {
        if (image || n < 11 || b[s] & 1 || text(b, s+3, 3) !== '\x9d\x01\x2a') return invalid();
        const w = view.getUint16(s+6, true)&16383, h = view.getUint16(s+8, true)&16383;
        if ((view.getUint32(s, true)&0xffffff) >>> 5 > n-10) return invalid();
        if (!canvas) dims(w,h); else if (w !== width || h !== height) return invalid(); image = true;
      } else if (type === 'VP8L') {
        if (image || n < 6 || b[s] !== 47 || b[s+4] >>> 5) return invalid();
        const bits = view.getUint32(s+1, true), w = (bits&16383)+1, h = ((bits>>>14)&16383)+1;
        alpha ||= !!(bits & 0x10000000); if (!canvas) dims(w,h); else if (w !== width || h !== height) return invalid(); image = true;
      } else if (type === 'VP8X') {
        if (p !== 12 || n !== 10 || b[s] & 2) return invalid();
        const u24 = (i: number) => b[i] + b[i+1]*256 + b[i+2]*65536;
        dims(u24(s+4)+1,u24(s+7)+1); canvas = true; alpha ||= !!(b[s]&16);
      } else if (type === 'EXIF') { metadata = true; orient = orientation(b.subarray(s,s+n)); }
      else if (type === 'XMP ') metadata = true;
      else if (type === 'ICCP') { /* Technical color profile; container bounds checked above. */ }
      else if (type === 'ALPH') alpha = true; else return invalid();
      p = s + n + n%2;
    }
    if (!image || p !== b.length) return invalid();
    return { format: 'webp', width, height, alpha, orientation: orient, metadata };
  }
  throw new Error('Selecione uma fotografia JPEG, PNG ou WebP válida.');
}

/** Native, streaming PNG inflate with exact scanline size/filter checks; no unbounded raster buffer. */
export async function validatePhotoPng(facts: PhotoFacts, signal?: AbortSignal) {
  if (!facts.png) return;
  if (typeof DecompressionStream !== 'function') throw new Error('Este navegador não oferece a validação PNG necessária.');
  const { data, rows } = facts.png;
  const expected = rows.reduce((n, row) => n + row.length * row.count, 0);
  const reader = new Blob(data as BlobPart[]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let total = 0, pass = 0, line = 0, offset = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', abort, {once:true});
  try {
    while (true) {
      signal?.throwIfAborted(); const {done,value} = await reader.read(); signal?.throwIfAborted(); if (done) break;
      if (total + value.length > expected) return invalid();
      for (const byte of value) {
        if (!offset && byte > 4) return invalid();
        offset++; if (offset === rows[pass].length) { offset = 0; line++; if (line === rows[pass].count) { pass++; line = 0; } }
      }
      total += value.length;
    }
    if (total !== expected) return invalid();
  } finally { signal?.removeEventListener('abort', abort); void reader.cancel().catch(() => {}); reader.releaseLock(); }
}
