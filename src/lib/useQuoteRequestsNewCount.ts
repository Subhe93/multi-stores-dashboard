'use client';

import { useEffect, useState } from 'react';
import { getQuoteNewCount } from '@/lib/quoteRequests.api';

// Fired after a state change or a delete so the menu badge follows at once.
const CHANGE_EVENT = 'ms-quote-requests-changed';

/** Tells every mounted `useQuoteRequestsNewCount()` to ask again. */
export function notifyQuoteRequestsChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Number of NEW quote requests (menu badge). Asked on mount, when the window
 * regains focus and after each change. `active` false (app not switched on)
 * makes no request and reports 0; a failed request keeps the last value.
 */
export function useQuoteRequestsNewCount(token: string | null | undefined, active: boolean): number {
  // Keyed by token so another account in the same tab never shows this count.
  const [state, setState] = useState<{ token: string; count: number } | null>(null);

  useEffect(() => {
    if (!token || !active) return;
    let cancelled = false;
    const load = () => {
      getQuoteNewCount(token)
        .then((count) => {
          if (!cancelled) setState({ token, count });
        })
        .catch(() => {
          // Best effort: the badge is a hint, never an error surface.
        });
    };
    load();
    window.addEventListener('focus', load);
    window.addEventListener(CHANGE_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
      window.removeEventListener(CHANGE_EVENT, load);
    };
  }, [token, active]);

  if (!token || !active || !state || state.token !== token) return 0;
  return state.count;
}
