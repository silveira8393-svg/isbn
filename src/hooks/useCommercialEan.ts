import { useEffect, useRef, useState } from 'react';
import type { RegistrationDraft, User } from '../types';
import { registrationEanInput } from '../../shared/magazordRegistration.js';
import { commercialEanDecision, commercialEanMessage } from '../../shared/magazordProducts.js';
import { canonicalBookIsbn } from '../utils/isbn.js';
import { lookupMagazordProducts } from '../services/magazordProducts';

export function useCommercialEan(draft: RegistrationDraft, user?: User, enabled = true) {
  const raw = registrationEanInput(draft), ean = canonicalBookIsbn(raw);
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([enabled, draft.condition, raw, user?.id, user?.storeId, user?.active, user?.role, user?.environment, attempt]);
  const current = useRef(key); current.current = key;
  const [state, setState] = useState({ key: '', blocked: true, message: '', pending: false });
  useEffect(() => {
    const controller = new AbortController();
    if (enabled && draft.condition === 'novo' && raw && ean && user?.active && user.storeId) {
      setState({ key, blocked: true, message: `Consultando EAN ${ean}...`, pending: true });
      void lookupMagazordProducts({ kind: 'ean', value: ean }, user, controller.signal, true).then(result => {
        if (controller.signal.aborted || current.current !== key) return;
        const decision = commercialEanDecision(result);
        setState({ key, blocked: !!decision, message: decision ? commercialEanMessage(decision)! : `EAN ${ean} disponível para continuar.`, pending: false });
      });
    } else setState({ key, blocked: true, message: '', pending: false });
    return () => controller.abort();
  }, [key]);
  if (!enabled || draft.condition !== 'novo' || !raw) return { blocked: false, pending: false, message: '', retry: () => setAttempt(a => a + 1) };
  const visible = !ean ? { blocked: true, pending: false, message: 'Informe um EAN/ISBN válido para continuar.' }
    : !user?.active || !user.storeId ? { blocked: true, pending: false, message: 'Entre novamente na loja para verificar o EAN.' }
    : state.key === key ? state : { blocked: true, pending: true, message: `Consultando EAN ${ean}...` };
  return { ...visible, retry: () => setAttempt(a => a + 1) };
}
