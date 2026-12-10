'use client';

import { useTranslations } from 'next-intl';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isRunActive, type SupplierOverview } from '@/lib/supplierSync';
import { getMediaSummary } from '@/lib/supplierSyncOps.api';
import { MediaProblemsTable } from './MediaProblemsTable';
import { MediaRunCard } from './MediaRunCard';
import { MediaSettingsCard } from './MediaSettingsCard';
import { useOpsData } from './useOpsData';
import { useSupplierError } from './useSupplierError';

interface MediaTabProps {
  token: string;
  overview: SupplierOverview;
  runVersion: string;
  onRefresh: () => void;
}

/** The "Pictures" tab: mode and permission, storage and the media run, and the pictures that failed. */
export function MediaTab({ token, overview, runVersion, onRefresh }: MediaTabProps) {
  const tc = useTranslations('common');
  const { describe } = useSupplierError();
  const summary = useOpsData(() => getMediaSummary(token), runVersion);
  const data = summary.data;
  const runActive = isRunActive(overview.active_run);

  return (
    <div className="space-y-5">
      {!!summary.error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{describe(summary.error)}</span>
          <Button size="sm" variant="outline" className="bg-white" onClick={summary.reload}>
            <RefreshCw />
            {tc('retry')}
          </Button>
        </div>
      )}
      {summary.loading && !data && (
        <div className="flex justify-center py-8">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      )}
      {data && (
        <>
          <MediaSettingsCard token={token} summary={data} runActive={runActive} onSaved={summary.setData} />
          <MediaRunCard token={token} overview={overview} summary={data} onRefresh={onRefresh} />
          <MediaProblemsTable token={token} version={runVersion} runActive={runActive} onRefresh={onRefresh} />
        </>
      )}
    </div>
  );
}
