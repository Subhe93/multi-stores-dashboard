'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount, pageCount } from '@/lib/supplierSync';
import { MEDIA_PROBLEM_STATUSES, MEDIA_SOURCES_PAGE_SIZE, type MediaSourcesPage } from '@/lib/supplierSyncOps';
import { listMediaSources, retryMediaSources } from '@/lib/supplierSyncOps.api';
import { useSupplierError } from './useSupplierError';

interface MediaProblemsTableProps {
  token: string;
  /** Changes whenever a run started or finished: read the list again. */
  version: string;
  runActive: boolean;
  onRefresh: () => void;
}

const ALL = 'all';

/** Pictures that could not be fetched, are gone at the supplier or were set aside as unsafe. The address is never shown, only the file name. */
export function MediaProblemsTable({ token, version, runActive, onRefresh }: MediaProblemsTableProps) {
  const t = useTranslations('supplierSync.media.problems');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const [status, setStatus] = useState(ALL);
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [state, setState] = useState<{ data: MediaSourcesPage | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });

  const statusOptions = useMemo(
    () => [{ value: ALL, label: t('allStatuses') }, ...MEDIA_PROBLEM_STATUSES.map((value) => ({ value, label: t(`status.${value}`) }))],
    [t],
  );

  useEffect(() => {
    let cancelled = false;
    listMediaSources(token, { status: status === ALL ? undefined : status, q: applied, page })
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
  }, [token, status, applied, page, version, attempt]);

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await retryMediaSources(token);
      onRefresh();
    } catch (err) {
      setState((prev) => ({ ...prev, error: describe(err) }));
    } finally {
      setRetrying(false);
    }
  };

  const data = state.data;
  const pages = data ? pageCount(data.total, data.limit || MEDIA_SOURCES_PAGE_SIZE) : 1;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{t('intro')}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-48">
            <SearchableSelect options={statusOptions} value={status} onChange={(v) => { setStatus(v); setPage(1); }} />
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setApplied(query.trim());
              setPage(1);
            }}
          >
            <Input value={query} maxLength={64} onChange={(e) => setQuery(e.target.value)} placeholder={t('search')} aria-label={t('search')} className="h-9 w-56" />
            <Button type="submit" size="sm" variant="outline">
              {t('searchButton')}
            </Button>
          </form>
          <Button size="sm" variant="outline" className="ms-auto" onClick={() => void retry()} disabled={retrying || runActive || !data || data.items.length === 0}>
            {retrying ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            {t('retry')}
          </Button>
        </div>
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
          <div className="flex justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : !data || data.items.length === 0 ? (
          !state.error && <p className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('col.file')}</TableHead>
                  <TableHead>{t('col.models')}</TableHead>
                  <TableHead>{t('col.status')}</TableHead>
                  <TableHead>{t('col.reason')}</TableHead>
                  <TableHead className="text-end">{t('col.attempts')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-[16rem] truncate font-mono text-xs" dir="ltr" title={row.file_name}>{row.file_name || '–'}</TableCell>
                    <TableCell className="font-mono text-xs" dir="ltr">{row.model_codes.join(', ') || '–'}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[11px] font-semibold">{t(`status.${row.status}`)}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{row.error_code ? describeCode(row.error_code) : '–'}</TableCell>
                    <TableCell className="text-end tabular-nums">{formatCount(row.attempts, locale)}</TableCell>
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
