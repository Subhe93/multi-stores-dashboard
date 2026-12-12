'use client';

import { useTranslations } from 'next-intl';
import { blogErrorKey } from '@/lib/blog';

/**
 * Friendly message of a failed blog request: `errors.<CODE>` when the code
 * is translated, the generic message otherwise. Raw API or validator text is
 * never shown. `params` of the error body fill the placeholders.
 */
export function useBlogError() {
  const t = useTranslations('errors');
  return (err: unknown): string => {
    const key = blogErrorKey(err, (code) => t.has(code));
    const payload = (err as { payload?: { params?: Record<string, unknown> } } | null)?.payload;
    const params = payload?.params ?? {};
    const values: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(params)) if (typeof v === 'string' || typeof v === 'number') values[k] = v;
    try {
      return t(key, values);
    } catch {
      return t('generic');
    }
  };
}
