'use client';

import { useTranslations } from 'next-intl';
import { supplierCodeKey, supplierErrorKey } from '@/lib/supplierSync';
import { isApplyGuardCode } from '@/lib/supplierSyncApply';
import { isOpsRunErrorCode } from '@/lib/supplierSyncOps';
import { isPriceGuardCode } from '@/lib/supplierSyncPrices';

/**
 * Friendly message of a failed supplier request (`describe`) or of a stored
 * error code (`describeCode`): the translated sentence of the code, or the
 * generic message. Raw API or validator text is never shown.
 *
 * A stock or media run stopped by a guard, a failure streak or the storage quota is the same.
 * An import or a price run that a guard stopped stores the guard code as its error; those
 * sentences live next to the issue labels (`supplierSync.issueCode`).
 */
export function useSupplierError() {
  const t = useTranslations('errors');
  const tr = useTranslations('supplierSync.runErrors');
  const ti = useTranslations('supplierSync.issueCode');
  const has = (code: string) => t.has(code);
  return {
    describe: (err: unknown): string => t(supplierErrorKey(err, has)),
    describeCode: (code: string | null | undefined): string => {
      if (code && (isApplyGuardCode(code) || isPriceGuardCode(code) || isOpsRunErrorCode(code))) return ti(code);
      const { namespace, key } = supplierCodeKey(code, has);
      return namespace === 'runErrors' ? tr(key) : t(key);
    },
  };
}
