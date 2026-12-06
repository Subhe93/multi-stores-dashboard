'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { FlaskConical, Loader2 } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { ExperimentStatusBadge } from '@/components/ab-testing/ExperimentStatusBadge';
import { useAbError } from '@/components/ab-testing/useAbError';
import { DataTable } from '@/components/common/DataTable';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { useAuth } from '@/lib/auth';
import { AB_OWNER_STATUSES, type AbExperimentSummary } from '@/lib/abTesting';
import { ownerListExperiments } from '@/lib/abTesting.api';
import { isAppEnabled, useStoreApps } from '@/lib/useStoreApps';

const PAGE_SIZE = 20;
const ALL = 'ALL';

/**
 * Store owner page of the "ab_testing" app (M181): a READ-ONLY list of the
 * experiments the platform runs on the store. Experiments are written by the
 * platform admin; the owner reads the results and can stop one.
 */
export default function CreatorAbTestingPage() {
  const t = useTranslations('creator.abTesting');
  const ts = useTranslations('abTesting.status');
  const locale = useLocale();
  const abError = useAbError();
  const { token } = useAuth();
  const { apps, loading: appsLoading } = useStoreApps();
  const enabled = isAppEnabled(apps, 'ab_testing');
  const app = apps?.find((a) => a.key === 'ab_testing');
  const available = !!app?.available;

  const [rows, setRows] = useState<AbExperimentSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string>(ALL);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (!token || !available) return;
    const current = ++requestId.current;
    setLoading(true);
    ownerListExperiments(token, { status: status === ALL ? undefined : status, page, limit: PAGE_SIZE })
      .then((res) => {
        if (current !== requestId.current) return;
        setRows(res.items);
        setTotal(res.total);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (current !== requestId.current) return;
        setRows([]);
        setTotal(0);
        setLoadError(abError(err));
      })
      .finally(() => {
        if (current === requestId.current) setLoading(false);
      });
    // abError is a fresh function each render; leaving it out avoids a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, available, status, page]);

  if (!token) return null;

  const header = <AppPageHeader icon={FlaskConical} title={t('title')} subtitle={t('subtitle')} />;

  if (appsLoading && !apps) {
    return (
      <div className="space-y-5">
        {header}
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!app || !available) {
    return (
      <div className="space-y-5">
        {header}
        <AppTurnedOff icon={FlaskConical} />
      </div>
    );
  }

  const nf = new Intl.NumberFormat(locale);
  const date = (value: string | null) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  };

  return (
    <div className="space-y-5">
      {header}
      {!enabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>{t('appOff')}</span>
          <Link href="/creator/apps" className="font-medium underline">
            {t('appOffLink')}
          </Link>
        </div>
      )}
      <p className="rounded-md border bg-zinc-50 px-3 py-2 text-xs text-muted-foreground">{t('readOnlyNote')}</p>
      {loadError && <p className="text-sm text-red-600">{loadError}</p>}

      <DataTable
        columns={[
          {
            key: 'name',
            label: t('columns.name'),
            render: (row: AbExperimentSummary) => (
              <Link href={`/creator/ab-testing/${row.id}`} className="block min-w-0 text-sm font-medium hover:underline">
                {row.name}
              </Link>
            ),
          },
          {
            key: 'products',
            label: t('columns.products'),
            render: (row: AbExperimentSummary) => <span className="text-sm tabular-nums">{nf.format(row.products_count)}</span>,
          },
          {
            key: 'status',
            label: t('columns.status'),
            render: (row: AbExperimentSummary) => <ExperimentStatusBadge status={row.status} />,
          },
          {
            key: 'started',
            label: t('columns.started'),
            render: (row: AbExperimentSummary) => <span className="whitespace-nowrap text-sm">{date(row.started_at)}</span>,
          },
          {
            key: 'visitors',
            label: t('columns.visitors'),
            render: (row: AbExperimentSummary) => (
              <span className="text-sm tabular-nums" dir="ltr">{nf.format(row.visitors.A)} / {nf.format(row.visitors.B)}</span>
            ),
          },
        ]}
        data={rows}
        getRowId={(row: AbExperimentSummary) => row.id}
        rowHref={(row: AbExperimentSummary) => `/creator/ab-testing/${row.id}`}
        actions={
          <div className="w-44">
            <SearchableSelect
              value={status}
              onChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
              options={[{ value: ALL, label: t('allStatuses') }, ...AB_OWNER_STATUSES.map((s) => ({ value: s, label: ts(s) }))]}
            />
          </div>
        }
        pagination={{ total, page, limit: PAGE_SIZE, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }}
        onPageChange={setPage}
        emptyMessage={loading ? t('loading') : t('empty')}
      />
    </div>
  );
}
