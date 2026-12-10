import { createHash } from 'node:crypto';
import { readLimitedJson } from './amazonAuthorization.js';
import { safeRemoteCode } from './magazordMediaRuntime.js';

export type ConflictDiagnostic = {
  bodyRead: 'json_ok'|'non_json'|'invalid_json'|'too_large'|'timeout'|'read_failed';
  remoteCode?: string; remoteMessage?: string; returnedMediaId?: number;
  returnedMediaIdField?: 'existingMediaId'|'data.id'|'data.midiaId'|'message'|'error.message'|'msg';
  transmittedName?: string; transmittedSha256: string;
};
// Exact templates only: never copy arbitrary remote text or interpolate its variables.
const messages = new Map([
  ['Invalid image', 'Invalid image'], ['Arquivo já existe', 'Arquivo já existe'],
  ['File already exists', 'File already exists'], ['Imagem já cadastrada', 'Imagem já cadastrada'],
]);
const duplicateMessage = /^Já existe uma mídia cadastrada no sistema\. Verifique a Mídia com o id \[([0-9]{1,16})\]\.(?![\s\S])/;
export const duplicateTemplate = 'Já existe uma mídia cadastrada no sistema. Verifique a Mídia com o id [ID].';
const positiveId = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v) ? Number(v) : v;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : undefined;
};
/** Best effort only. The caller supplies the existing <=500ms signal and validated bytes/name. */
export async function uploadConflictDiagnostic(response: Response, signal: AbortSignal | (() => AbortSignal),
  name: string, bytes: Uint8Array): Promise<ConflictDiagnostic> {
  const diagnostic: ConflictDiagnostic = { bodyRead: 'read_failed',
    transmittedSha256: createHash('sha256').update(bytes).digest('hex') };
  // Limit disclosure to hash-only names and known non-personal ISBN/LVP product codes.
  if (name.length <= 100 && /^(?:(?:[0-9]{10,13}|LVP[0-9]{1,20}(?:F[0-9]{1,20})?)(?:-USADO)?_[0-9]{2}_)?[a-f0-9]{32}\.(jpg|png|webp)$/.test(name))
    diagnostic.transmittedName = name;
  if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    diagnostic.bodyRead = 'non_json'; void response.body?.cancel().catch(() => {}); return diagnostic;
  }
  let readSignal: AbortSignal | undefined;
  try {
    readSignal = typeof signal === 'function' ? signal() : signal;
    const body = await readLimitedJson(response.body, 16384, readSignal);
    diagnostic.bodyRead = 'json_ok';
    const code = safeRemoteCode(body); if (code) diagnostic.remoteCode = code;
    // Candidates are untrusted diagnostics, not proof of an existing media or permission to link.
    const candidates: [NonNullable<ConflictDiagnostic['returnedMediaIdField']>, unknown][] = [
      ['existingMediaId', body?.existingMediaId], ['data.id', body?.data?.id], ['data.midiaId', body?.data?.midiaId],
    ];
    for (const [field, value] of [['message', body?.message], ['error.message', body?.error?.message], ['msg', body?.msg]] as const) {
      if (typeof value !== 'string') continue;
      const fixed = messages.get(value);
      if (fixed && !diagnostic.remoteMessage) diagnostic.remoteMessage = fixed;
      const match = duplicateMessage.exec(value);
      if (match) {
        // Keep invalid numeric candidates in conflict detection, but never log them or the raw message.
        candidates.push([field, match[1]]);
        if (positiveId(match[1]) !== undefined) diagnostic.remoteMessage = duplicateTemplate;
      }
    }
    const present = candidates.filter(([, v]) => v !== undefined && v !== null);
    const ids = present.map(([, v]) => positiveId(v));
    if (present.length && ids.every(id => id !== undefined) && new Set(ids).size === 1) {
      diagnostic.returnedMediaId = ids[0]; diagnostic.returnedMediaIdField = present[0][0];
    }
  } catch (error) {
    diagnostic.bodyRead = readSignal?.aborted || error instanceof DOMException && ['TimeoutError','AbortError'].includes(error.name) ? 'timeout'
      : error instanceof Error && error.message === 'body_limit' ? 'too_large'
      : error instanceof SyntaxError || error instanceof TypeError ? 'invalid_json' : 'read_failed';
  }
  return diagnostic;
}
