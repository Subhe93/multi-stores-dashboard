'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { AffiliateCommissionStatus, AffiliateVoidReason } from '@/lib/affiliates.types';

const STYLES: Record<AffiliateCommissionStatus, string> = {
  UNPAID: 'bg-zinc-50 text-zinc-600 border-zinc-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  APPROVED: 'bg-sky-50 text-sky-700 border-sky-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  VOID: 'bg-zinc-100 text-zinc-500 border-zinc-200',
};

/** Commission status pill; a VOID line also names its reason. */
export function CommissionStatusBadge({
  status,
  voidReason,
}: {
  status: AffiliateCommissionStatus;
  voidReason?: AffiliateVoidReason | null;
}) {
  const t = useTranslations('creator.affiliates');
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Badge variant="outline" className={`text-[11px] font-semibold ${STYLES[status] ?? ''}`}>
        {t(`commissionStatus.${status}`)}
      </Badge>
      {status === 'VOID' && voidReason && (
        <span className="text-[11px] text-muted-foreground">{t(`voidReasons.${voidReason}`)}</span>
      )}
    </span>
  );
}
