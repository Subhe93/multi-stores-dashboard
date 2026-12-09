'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { formatCount, progressPercent, runBadgeClass, runStage, type RunStatus, type SupplierRunView } from '@/lib/supplierSync';

/** Status pill of a supplier run (dry-run card, history, report page). */
export function RunStatusBadge({ status }: { status: RunStatus }) {
  const ts = useTranslations('supplierSync.runStatus');
  return (
    <Badge variant="outline" className={`text-[11px] font-semibold ${runBadgeClass(status)}`}>
      {ts(status)}
    </Badge>
  );
}

/**
 * Progress of a queued or running run: what it is doing, how far it is, and
 * a bar (indeterminate while there is no total yet).
 */
export function RunProgress({ run }: { run: SupplierRunView }) {
  const t = useTranslations('supplierSync.dryRun');
  const tStage = useTranslations('supplierSync.stage');
  const locale = useLocale();
  const stage = runStage(run);
  const percent = progressPercent(run);
  const label =
    run.status === 'QUEUED' ? t('queued') : run.cancel_requested ? t('cancelling') : stage ? tStage(stage) : t('running');
  const total = run.progress?.total ?? 0;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        {run.status === 'RUNNING' && total > 0 && (
          <span className="tabular-nums text-muted-foreground">
            {t('progressOf', { done: formatCount(run.progress?.done ?? 0, locale), total: formatCount(total, locale) })}
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(percent !== null ? { 'aria-valuenow': percent } : {})}
        className="h-1.5 overflow-hidden rounded-full bg-zinc-100"
      >
        {percent !== null ? (
          <div className="h-full rounded-full bg-sky-500 transition-[width] duration-500" style={{ width: `${percent}%` }} />
        ) : (
          <div className="h-full w-full animate-pulse rounded-full bg-zinc-300" />
        )}
      </div>
    </div>
  );
}
