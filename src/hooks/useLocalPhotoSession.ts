import { useEffect, useRef, useState } from 'react';
import type { User } from '../types';
import { supabase } from '../lib/supabase';
import { createLocalPhotoSession } from '../services/localPhotoSession';

export function useLocalPhotoSession(user?: User, target = '') {
  const [session] = useState(createLocalPhotoSession);
  const authIdentity = useRef<string | null>(null);
  const identity = JSON.stringify([user?.id, user?.storeId, user?.role, user?.active, user?.environment, target]);
  useEffect(() => {
    const auth = supabase.auth.onAuthStateChange?.((event, authSession) => {
      let next: string | null = authSession?.user.id ?? null;
      try {
        const payload = authSession?.access_token.split('.')[1];
        if (payload) next = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).session_id ?? next;
      } catch { /* Identity tracking only; authorization remains with the backend. */ }
      if (event === 'SIGNED_OUT' || event === 'USER_UPDATED' || (authIdentity.current && next !== authIdentity.current)) session.clear();
      authIdentity.current = next;
    });
    const warn = (event: BeforeUnloadEvent) => { if (session.hasBlobs()) {event.preventDefault();event.returnValue='';} };
    if (typeof window !== 'undefined') window.addEventListener('beforeunload',warn);
    return () => { if (typeof window !== 'undefined') window.removeEventListener('beforeunload',warn); session.clear(); auth?.data.subscription.unsubscribe(); };
  }, [session, identity]);
  return session;
}
