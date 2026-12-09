'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { quoteMailBadgeClass, quoteStatusBadgeClass, type QuoteMailStateKey, type QuoteStatus } from '@/lib/quoteRequests';

/** State pill of a quote request (list and detail). */
export function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  const ts = useTranslations('quoteRequests.status');
  return (
    <Badge variant="outline" className={`text-[11px] font-semibold ${quoteStatusBadgeClass(status)}`}>
      {ts(status)}
    </Badge>
  );
}

/** Send result of one mail; `prefix` names the mail where both are shown side by side. */
export function QuoteMailBadge({ state, prefix }: { state: QuoteMailStateKey; prefix?: string }) {
  const tm = useTranslations('quoteRequests.mailState');
  return (
    <Badge variant="outline" className={`text-[11px] font-medium ${quoteMailBadgeClass(state)}`}>
      {prefix ? `${prefix}: ${tm(state)}` : tm(state)}
    </Badge>
  );
}
