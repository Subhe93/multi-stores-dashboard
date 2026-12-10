'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SUPPLIER_SYNC_HREF, formatCount, formatDateTime, pageCount, type SupplierRunsPage } from '@/lib/supplierSync';
import { listSupplierRuns } from '@/lib/supplierSync.api';
import { RunStatusBadge } from './RunStatus';
import { useSupplierError } from './useSupplierError';

interface RunHistoryTableProps {
  token: string;
  /** Changes whenever a run started, finished or was cancelled: reload. */
  version: string;
}

/** Earlier runs of the connection, newest first, with a link to each report. */
export function RunHistoryTable({ token, version }: RunHistoryTableProps) {
  const t = useTranslations('supplierSync.history');
  const tc = useTranslations('common');
  const tk = useTranslations('supplierSync.kind');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ data: SupplierRunsPage | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    listSupplierRuns(token, page)
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState((prev) => ({ data: prev.data, error: describe(err), loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // `describe` only reads stable translators.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, page, version, attempt]);

  const data = state.data;
  const pages = data ? pageCount(data.total, data.limit) : 1;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {state.error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <span>{state.error}</span>
            <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw />
              {tc('retry')}
            </Button>
          </div>
        )}
        {state.loading && !data ? (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : !data || data.items.length === 0 ? (
          !state.error && <p className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('date')}</TableHead>
                  <TableHead>{t('kind')}</TableHead>
                  <TableHead>{t('status')}</TableHead>
                  <TableHead className="text-end">{t('models')}</TableHead>
                  <TableHead className="text-end">{t('variants')}</TableHead>
                  <TableHead className="text-end">{t('issues')}</TableHead>
                  <TableHead className="text-end" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(run.created_at, locale) ?? '–'}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      {tk(run.kind)} · {run.mode === 'APPLY' ? tk('APPLY') : tk('DRY_RUN')}
                    </TableCell>
                    <TableCell>
                      <RunStatusBadge status={run.status} />
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{formatCount(run.models, locale)}</TableCell>
                    <TableCell className="text-end tabular-nums">{formatCount(run.variants, locale)}</TableCell>
                    <TableCell className="text-end tabular-nums">{formatCount(run.issue_count, locale)}</TableCell>
                    <TableCell className="text-end">
                      <Link
                        href={`${SUPPLIER_SYNC_HREF}/runs/${encodeURIComponent(run.id)}`}
                        className="text-xs font-medium text-primary underline underline-offset-2"
                      >
                        {run.has_report ? t('open') : t('details')}
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {data && pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-xs">
            <span className="text-muted-foreground">{t('pageOf', { page, pages })}</span>
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              {tc('previous')}
            </Button>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              {tc('next')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
