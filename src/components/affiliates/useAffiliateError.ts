'use client';

import { useTranslations } from 'next-intl';
import { affiliateErrorKey } from '@/lib/affiliates';

/**
 * Friendly message of a failed affiliates request: the translated text of
 * its code under creator.affiliates.errors, the generic message otherwise.
 * Raw API or validator text is never shown.
 */
export function useAffiliateError() {
  const t = useTranslations('creator.affiliates.errors');
  return (err: unknown): string => t(affiliateErrorKey(err, (code) => t.has(code)));
}
