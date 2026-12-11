import type { RegistrationDraft } from '../types';
import { registrationPayload } from '../../shared/magazordRegistration.js';

export const registrationStorageKey = (identity: string, draft: Pick<RegistrationDraft, 'parentCode' | 'childCode'>) =>
  `isbn-magazord-registration:v1:${identity}:${JSON.stringify([draft.parentCode, draft.childCode])}`;

export function loadPreservedRegistration(storageKey: string, identity: string) {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    if (value?.identity === identity && typeof value.id === 'string') { registrationPayload(value.input); return value; }
  } catch { /* Never clear a potentially partial server operation. */ }
  return null;
}
