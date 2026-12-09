'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, Loader2, RefreshCw, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowCheckbox } from '@/components/common/RowCheckbox';
import { formatCount, pageCount } from '@/lib/supplierSync';
import {
  PENDING_PAGE_SIZE,
  PENDING_STATUSES,
  ageDays,
  formatMoney,
  formatPct,
  pendingBadgeClass,
  type PendingDecision,
  type PendingPricesAnswer,
  type PendingStatus,
} from '@/lib/supplierSyncPrices';
import { decidePendingPrices, listPendingPrices } from '@/lib/supplierSyncPrices.api';
import { useSupplierError } from './useSupplierError';

interface PendingPricesTableProps {
  token: string;
  /** A run is queued or running: a decision waits for the run (the API refuses it meanwhile). */
  runActive: boolean;
  /** Changes whenever a run finished: the list is read again. */
  version: string;
  /** Tells the page the pending count changed. */
  onChanged: () => void;
}

/**
 * The large supplier-side price changes waiting for the owner. Each row shows
 * the stored price and the one the supplier's new price would give. An
 * approved row is priced by the next price run; a rejected one keeps its price
 * until the supplier's price moves again.
 */
export function PendingPricesTable({ token, runActive, version, onChanged }: PendingPricesTableProps) {
  const t = useTranslations('supplierSync.prices.pending');
  const ts = useTranslations('supplierSync.prices.pendingStatus');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [status, setStatus] = useState<PendingStatus>('PENDING');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [confirmAll, setConfirmAll] = useState<PendingDecision | null>(null);
  const [state, setState] = useState<{ data: PendingPricesAnswer | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    listPendingPrices(token, { status, page })
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState((s) => ({ data: s.data, error: describe(err), loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // `describe` only turns an error into a sentence; it must not restart the read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, status, page, attempt, version]);

  const data = state.data;
  const pages = data ? pageCount(data.total, data.limit || PENDING_PAGE_SIZE) : 1;
  const rows = data?.items ?? [];
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.supplier_sku));
  const off = runActive || busy;

  const pick = useCallback((sku: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) next.delete(sku);
      else next.add(sku);
      return next;
    });
  }, []);

  const decide = async (skus: readonly string[] | 'all', decision: PendingDecision) => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    setDone(null);
    try {
      const changed = await decidePendingPrices(token, skus, decision);
      setDone(changed);
      setSelected(new Set());
      setConfirmAll(null);
      setAttempt((n) => n + 1);
      onChanged();
    } catch (err) {
      setActionError(describe(err));
      setConfirmAll(null);
    } finally {
      setBusy(false);
    }
  };

  const pendingTotal = data?.by_status.PENDING ?? 0;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('intro')}</p>

        <div role="radiogroup" aria-label={t('filter')} className="flex flex-wrap gap-2">
          {PENDING_STATUSES.map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              role="radio"
              aria-checked={status === s}
              variant={status === s ? 'default' : 'outline'}
              onClick={() => {
                setStatus(s);
                setPage(1);
                setSelected(new Set());
              }}
            >
              {ts(s)}
              {data && <span className="ms-1.5 tabular-nums opacity-70">{formatCount(data.by_status[s] ?? 0, locale)}</span>}
            </Button>
          ))}
        </div>

        {runActive && <p className="text-xs text-amber-700">{t('runActive')}</p>}
        {done !== null && (
          <p className="text-xs text-emerald-700" role="status">
            {t('decided', { count: formatCount(done, locale) })}
          </p>
        )}
        {(state.error || actionError) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <span>{actionError ?? state.error}</span>
            {state.error && !actionError && (
              <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
                <RefreshCw />
                {tc('retry')}
              </Button>
            )}
          </div>
        )}

        {status === 'PENDING' && rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={off || selected.size === 0} onClick={() => void decide([...selected], 'approve')}>
              <Check />
              {t('approveSelected', { count: formatCount(selected.size, locale) })}
            </Button>
            <Button size="sm" variant="outline" disabled={off || selected.size === 0} onClick={() => void decide([...selected], 'reject')}>
              <X />
              {t('rejectSelected', { count: formatCount(selected.size, locale) })}
            </Button>
            <span className="flex-1" />
            <Button size="sm" variant="outline" disabled={off || pendingTotal === 0} onClick={() => setConfirmAll('approve')}>
              {t('approveAll')}
            </Button>
            <Button size="sm" variant="outline" disabled={off || pendingTotal === 0} onClick={() => setConfirmAll('reject')}>
              {t('rejectAll')}
            </Button>
          </div>
        )}

        {state.loading && !data ? (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          !state.error && <p className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {status === 'PENDING' && (
                    <TableHead className="w-8">
                      <RowCheckbox
                        checked={allSelected}
                        indeterminate={selected.size > 0}
                        disabled={off}
                        aria-label={t('selectAll')}
                        onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.supplier_sku)))}
                      />
                    </TableHead>
                  )}
                  <TableHead>{t('col.item')}</TableHead>
                  <TableHead>{t('col.model')}</TableHead>
                  <TableHead className="text-end">{t('col.before')}</TableHead>
                  <TableHead className="text-end">{t('col.after')}</TableHead>
                  <TableHead className="text-end">{t('col.change')}</TableHead>
                  <TableHead>{t('col.age')}</TableHead>
                  <TableHead>{t('col.status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const days = ageDays(r.updated_at, now);
                  return (
                    <TableRow key={`${r.supplier_sku}:${r.currency}`}>
                      {status === 'PENDING' && (
                        <TableCell>
                          <RowCheckbox checked={selected.has(r.supplier_sku)} disabled={off} aria-label={t('select', { item: r.supplier_sku })} onChange={() => pick(r.supplier_sku)} />
                        </TableCell>
                      )}
                      <TableCell><bdi dir="ltr" className="font-mono text-xs">{r.supplier_sku}</bdi></TableCell>
                      <TableCell><bdi dir="ltr" className="font-mono text-xs">{r.model_code}</bdi></TableCell>
                      <TableCell className="text-end tabular-nums">{formatMoney(r.old_amount, r.currency, locale)}</TableCell>
                      <TableCell className="text-end font-medium tabular-nums">{formatMoney(r.new_amount, r.currency, locale)}</TableCell>
                      <TableCell className="text-end tabular-nums">{formatPct(r.change_pct, locale)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{days === null ? '–' : days === 0 ? t('today') : t('days', { days: formatCount(days, locale) })}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[11px] ${pendingBadgeClass(r.status)}`}>{ts(r.status)}</Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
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

      <ConfirmDialog
        open={confirmAll !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmAll(null);
        }}
        title={confirmAll === 'reject' ? t('confirmReject.title') : t('confirmApprove.title')}
        description={confirmAll === 'reject' ? t('confirmReject.description', { count: formatCount(pendingTotal, locale) }) : t('confirmApprove.description', { count: formatCount(pendingTotal, locale) })}
        confirmLabel={confirmAll === 'reject' ? t('rejectAll') : t('approveAll')}
        busy={busy}
        onConfirm={() => {
          if (confirmAll) void decide('all', confirmAll);
        }}
      />
    </Card>
  );
}
