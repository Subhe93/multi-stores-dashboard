'use client';

import { useTranslations } from 'next-intl';
import { abErrorDetail } from '@/lib/abTesting';

/**
 * Friendly message of an A/B experiments API error. Errors that carry details
 * (the other experiment's name, the size limit) get the specific text; every
 * other code is resolved under `errors.<code>`; an unknown code falls back to
 * the generic message, never to the raw server text of a coded error.
 */
export function useAbError() {
  const t = useTranslations('abTesting.errorDetail');
  const te = useTranslations('errors');
  return (err: unknown): string => {
    const e = err as { code?: string; message?: string; payload?: Record<string, unknown> } | null | undefined;
    const detail = abErrorDetail(e?.code, e?.payload);
    if (detail) return t(detail.key, detail.values);
    if (e?.code && te.has(e.code)) return te(e.code);
    return te('generic');
  };
}
