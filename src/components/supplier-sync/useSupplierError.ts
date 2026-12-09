'use client';

import { useTranslations } from 'next-intl';
import { supplierCodeKey, supplierErrorKey } from '@/lib/supplierSync';

/**
 * Friendly message of a failed supplier request (`describe`) or of a stored
 * error code (`describeCode`): the translated sentence of the code, or the
 * generic message. Raw API or validator text is never shown.
 */
export function useSupplierError() {
  const t = useTranslations('errors');
  const tr = useTranslations('supplierSync.runErrors');
  const has = (code: string) => t.has(code);
  return {
    describe: (err: unknown): string => t(supplierErrorKey(err, has)),
    describeCode: (code: string | null | undefined): string => {
      const { namespace, key } = supplierCodeKey(code, has);
      return namespace === 'runErrors' ? tr(key) : t(key);
    },
  };
}
