'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount, formatDateTime, issueBadgeClass, issueLevelKey, pageCount, type SupplierIssuesPage, type SupplierRunView } from '@/lib/supplierSync';
import { listSupplierRunIssues } from '@/lib/supplierSync.api';
import { formatBytes, mediaReportCounts, reportIssueTotals, stockReportCounts } from '@/lib/supplierSyncOps';
import { getOpsRunReport } from '@/lib/supplierSyncOps.api';
import { useSupplierError } from './useSupplierError';

interface OpsRunReportProps {
  token: string;
  run: SupplierRunView;
}

const BYTE_KEYS = /(^|\.)bytes/;

/**
 * Report of a stock, media or scheduled import run. The shape of these
 * reports is read tolerantly: every number of the run's own block is listed
 * under its name, then the issues of the run, paged. Costs and prices never
 * appear in these blocks.
 */
export function OpsRunReport({ token, run }: OpsRunReportProps) {
  const t = useTranslations('supplierSync.opsReport');
  const ti = useTranslations('supplierSync.issueCode');
  const tl = useTranslations('supplierSync.issueLevel');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [raw, setRaw] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [issues, setIssues] = useState<SupplierIssuesPage | null>(null);

  useEffect(() => {
    if (!run.has_report) return;
    let cancelled = false;
    getOpsRunReport(token, run.id)
      .then((next) => {
        if (!cancelled) setRaw(next);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(describe(err));
      });
    return () => {
      cancelled = true;
    };
    // `describe` only reads stable translators.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, run.id, run.has_report]);

  useEffect(() => {
    if (run.issue_count === 0) return;
    let cancelled = false;
    listSupplierRunIssues(token, run.id, { page })
      .then((next) => {
        if (!cancelled) setIssues(next);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(describe(err));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, run.id, run.issue_count, page]);

  const counts = (run.kind === 'MEDIA' ? mediaReportCounts(raw) : run.kind === 'STOCK' ? stockReportCounts(raw) : null) ?? run.ops_stats ?? null;
  const totals = reportIssueTotals(raw);
  const label = (key: string) => (t.has(`stat.${key}`) ? t(`stat.${key}`) : key.replace(/[._]/g, ' '));
  const value = (key: string, n: number) => (BYTE_KEYS.test(key) ? formatBytes(n, locale) : formatCount(n, locale));
  const pages = issues ? pageCount(issues.total, issues.limit) : 1;
  const codeLabel = (code: string) => (ti.has(code) ? ti(code) : code);

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">{t(`kind.${run.kind}`)}</CardTitle>
          <p className="text-xs text-muted-foreground">{run.mode === 'APPLY' ? t('applied') : t('planned')} · {formatDateTime(run.finished_at ?? run.created_at, locale) ?? '–'}</p>
        </CardHeader>
        <CardContent className="space-y-3">
          {run.has_report && !raw && !error && (
            <div className="flex justify-center py-4">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {counts ? (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.entries(counts).map(([key, n]) => (
                <div key={key} className="rounded-lg border bg-white px-3 py-2">
                  <dt className="text-[11px] text-muted-foreground">{label(key)}</dt>
                  <dd className="text-base font-semibold tabular-nums">{value(key, n)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            !run.has_report && <p className="text-xs text-muted-foreground">{t('noNumbers')}</p>
          )}
          {Object.keys(totals.by_code).length > 0 && (
            <ul className="flex flex-wrap gap-1.5 text-xs">
              {Object.entries(totals.by_code)
                .sort((a, b) => b[1] - a[1])
                .map(([code, n]) => (
                  <li key={code}>
                    <Badge variant="outline" className="text-[11px]">{codeLabel(code)} ({formatCount(n, locale)})</Badge>
                  </li>
                ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">{t('issues')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {run.issue_count === 0 ? (
            <p className="text-xs text-muted-foreground">{t('noIssues')}</p>
          ) : !issues ? (
            <div className="flex justify-center py-4">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('col.level')}</TableHead>
                      <TableHead>{t('col.issue')}</TableHead>
                      <TableHead>{t('col.ref')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {issues.items.map((issue) => (
                      <TableRow key={issue.id}>
                        <TableCell>
                          <Badge variant="outline" className={`text-[11px] font-semibold ${issueBadgeClass(issue.level)}`}>{tl(issueLevelKey(issue.level))}</Badge>
                        </TableCell>
                        <TableCell className="text-xs">{codeLabel(issue.code)}</TableCell>
                        <TableCell className="font-mono text-xs" dir="ltr">{issue.supplier_ref ?? '–'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {pages > 1 && (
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
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
