'use client';

import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDateTime, type SupplierConnectionView, type SupplierConnectorView, type SupplierOverview } from '@/lib/supplierSync';
import { getSupplierSchedules } from '@/lib/supplierSyncOps.api';
import { CatalogScheduleCard, StockScheduleCard } from './ScheduleCard';
import { LimitsCard } from './LimitsCard';
import { StockCard } from './StockCard';
import { useOpsData } from './useOpsData';
import { useSupplierError } from './useSupplierError';

interface ScheduleTabProps {
  token: string;
  overview: SupplierOverview;
  connector: SupplierConnectorView;
  runVersion: string;
  onRefresh: () => void;
  onConnectionChange: (connection: SupplierConnectionView) => void;
}

/** The "Schedule and stock" tab: nightly import, stock check, stock freshness, the failure mail and the call cap. */
export function ScheduleTab({ token, overview, connector, runVersion, onRefresh, onConnectionChange }: ScheduleTabProps) {
  const t = useTranslations('supplierSync.schedule');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const schedules = useOpsData(() => getSupplierSchedules(token), runVersion);
  const data = schedules.data;
  const held = !!data?.hold;
  // The sync process beacon: a schedule only runs while it is seen.
  const processMissing = !!data && !overview.sync_process?.seen_recently && !overview.runner.seen_recently;

  return (
    <div className="space-y-5">
      {!!schedules.error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{describe(schedules.error)}</span>
          <Button size="sm" variant="outline" className="bg-white" onClick={schedules.reload}>
            <RefreshCw />
            {tc('retry')}
          </Button>
        </div>
      )}
      {schedules.loading && !data && (
        <div className="flex justify-center py-6">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      )}
      {data?.hold && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {t('hold', { date: formatDateTime(data.hold.at, locale) ?? '–' })}
            {data.hold.note ? ` ${data.hold.note}` : ''}
          </span>
        </div>
      )}
      {processMissing && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{t('processMissing')}</span>
        </div>
      )}
      {(!!data || !!schedules.error) && (
        <>
          <CatalogScheduleCard token={token} item={data?.catalog ?? null} held={held} onSaved={schedules.reload} />
          <StockScheduleCard token={token} item={data?.stock ?? null} held={held} onSaved={schedules.reload} />
        </>
      )}
      <StockCard token={token} overview={overview} runVersion={runVersion} onRefresh={onRefresh} />
      <LimitsCard token={token} connector={connector} connection={overview.connection} calls={data?.calls_24h ?? null} onChange={onConnectionChange} />
    </div>
  );
}
