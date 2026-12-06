'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AbOwnerSettings } from '@/lib/abTesting';
import { ownerGetSettings } from '@/lib/abTesting.api';

interface AbOwnerAccessState {
  /** Null while loading, and when the answer could not be read. */
  settings: AbOwnerSettings | null;
  loading: boolean;
  /** The settings could not be read: the screens fall back to read-only. */
  failed: boolean;
  /** Error of the failed read (for `useAbError`). */
  error: unknown;
}

interface AbOwnerAccess extends AbOwnerAccessState {
  /** Reads the settings again after a failed read. */
  retry: () => void;
}

/**
 * What the signed-in store owner may do with A/B experiments (M181b): the
 * owner of an independent store authors them (`settings.can_manage`), any
 * other owner reads them and can stop one. The API decides; a failed read
 * never grants authoring, and the screens show it with `retry` instead of
 * presenting the store as read-only.
 */
export function useAbOwnerAccess(token: string | null | undefined, enabled = true): AbOwnerAccess {
  const [state, setState] = useState<AbOwnerAccessState>({ settings: null, loading: true, failed: false, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token || !enabled) return;
    let cancelled = false;
    ownerGetSettings(token)
      .then((settings) => {
        if (!cancelled) setState({ settings, loading: false, failed: false, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ settings: null, loading: false, failed: true, error });
      });
    return () => {
      cancelled = true;
    };
  }, [token, enabled, attempt]);

  const retry = useCallback(() => {
    setState({ settings: null, loading: true, failed: false, error: null });
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
