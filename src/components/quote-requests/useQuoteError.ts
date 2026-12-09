'use client';

import { useTranslations } from 'next-intl';
import { quoteErrorKey } from '@/lib/quoteRequests';

/**
 * Friendly message of a failed quote request call: the translated sentence
 * of the API code, the rate-limit sentence, or the generic message. Raw API
 * or validator text is never shown.
 */
export function useQuoteError() {
  const t = useTranslations('errors');
  const tq = useTranslations('quoteRequests.errors');
  return {
    describe: (err: unknown): string => {
      const { namespace, key } = quoteErrorKey(err, (code) => t.has(code));
      return namespace === 'own' ? tq('tooMany') : t(key);
    },
  };
}
