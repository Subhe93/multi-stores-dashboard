'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { QuotePaymentMethod } from '@/lib/quoteRequests';
import { getConfiguredPaymentMethods } from '@/lib/quoteRequests.api';

/**
 * A catalog store must take no payment. This card reads the store's public
 * payment config and its cash-on-delivery switch and warns when card
 * payment, cash on delivery or Kustom is still configured. The server refuses
 * orders of a catalog store in any case; the warning is the second guard.
 */
export function PaymentMethodWarning({ token }: { token: string }) {
  const t = useTranslations('quoteRequests.settings.payment');
  const [state, setState] = useState<{ methods: QuotePaymentMethod[] | null; failed: boolean }>({ methods: null, failed: false });

  useEffect(() => {
    let cancelled = false;
    getConfiguredPaymentMethods(token)
      .then((methods) => {
        if (!cancelled) setState({ methods, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ methods: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (state.failed) {
    return <p className="rounded-md border bg-zinc-50 px-3 py-2 text-xs text-muted-foreground">{t('checkFailed')}</p>;
  }
  if (!state.methods) return null;

  if (state.methods.length === 0) {
    return (
      <p className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>{t('ok')}</span>
      </p>
    );
  }

  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="space-y-1.5">
        <p className="text-sm font-semibold">{t('title')}</p>
        <p>{t('body')}</p>
        <ul className="list-disc space-y-0.5 ps-4">
          {state.methods.map((method) => (
            <li key={method}>{t(`methods.${method}`)}</li>
          ))}
        </ul>
        <Link href="/creator/settings" className="inline-block font-medium underline underline-offset-2">
          {t('link')}
        </Link>
      </div>
    </div>
  );
}
