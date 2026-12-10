'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Loads one answer of the supplier routes: first load, `reload`, and a read
 * again whenever `version` changes (a run started or finished). A failed read
 * keeps the last answer. Answers of an unmounted component are dropped.
 */
export function useOpsData<T>(load: () => Promise<T>, version: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadRef.current()
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [version, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { data, setData, error, loading, reload };
}
