'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { AbStatus } from '@/lib/abTesting';

const STYLES: Record<AbStatus, string> = {
  DRAFT: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  RUNNING: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAUSED: 'bg-amber-50 text-amber-700 border-amber-200',
  ENDED: 'bg-sky-50 text-sky-700 border-sky-200',
};

/** Status pill of an A/B experiment (lists, form header, results). */
export function ExperimentStatusBadge({ status }: { status: AbStatus }) {
  const t = useTranslations('abTesting.status');
  return (
    <Badge variant="outline" className={`text-[11px] font-semibold ${STYLES[status]}`}>
      {t(status)}
    </Badge>
  );
}
