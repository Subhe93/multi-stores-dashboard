'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertCircle, AlertTriangle, Loader2, Play, RefreshCw, Square } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowCheckbox } from '@/components/common/RowCheckbox';
import {
  SUPPLIER_SYNC_HREF,
  dryRunBlocker,
  formatCount,
  formatDateTime,
  isRunActive,
  showRunnerMissing,
  type SupplierOverview,
} from '@/lib/supplierSync';
import { cancelSupplierRun } from '@/lib/supplierSync.api';
import { getStockSummary, startStockRun } from '@/lib/supplierSyncOps.api';
import { hoursSince, stockFreshness } from '@/lib/supplierSyncOps';
import { RunProgress, RunStatusBadge } from './RunStatus';
import { useOpsData } from './useOpsData';
import { useSupplierError } from './useSupplierError';

interface StockCardProps {
  token: string;
  overview: SupplierOverview;
  /** Changes whenever a run started, finished or was cancelled. */
  runVersion: string;
  onRefresh: () => void;
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-white px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

/**
 * Stock freshness (how many variants have a known number, when the last good
 * read was) and the manual stock check. A check only reads and reports; the
 * write is a second, confirmed step. A number the owner types for a synced
 * variant is overwritten by the next stock write.
 */
export function StockCard({ token, overview, runVersion, onRefresh }: StockCardProps) {
  const t = useTranslations('supplierSync.stock');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const summary = useOpsData(() => getStockSummary(token), runVersion);
  const [busy, setBusy] = useState<'dry' | 'apply' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [acceptGuard, setAcceptGuard] = useState(false);

  const active = overview.active_run;
  const stockActive = isRunActive(active) && active?.kind === 'STOCK';
  const last = overview.last_finished_run?.kind === 'STOCK' ? overview.last_finished_run : null;
  const blocker = dryRunBlocker(overview);
  const data = summary.data;
  const freshness = data ? stockFreshness(data) : null;
  const age = data ? hoursSince(data.last_ok_at) : null;

  const start = async (mode: 'DRY_RUN' | 'APPLY') => {
    if (busy || blocker) return;
    setConfirmOpen(false);
    setBusy(mode === 'APPLY' ? 'apply' : 'dry');
    setError(null);
    try {
      await startStockRun(token, mode, acceptGuard);
      setAcceptGuard(false);
      onRefresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!active || busy) return;
    setBusy('cancel');
    setError(null);
    try {
      await cancelSupplierRun(token, active.id);
      onRefresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
        <p className="text-xs text-muted-foreground">{t('intro')}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {!!summary.error && !data && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <span>{describe(summary.error)}</span>
            <Button size="sm" variant="outline" className="bg-white" onClick={summary.reload}>
              <RefreshCw />
              {tc('retry')}
            </Button>
          </div>
        )}
        {summary.loading && !data && (
          <div className="flex justify-center py-4">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
        {data && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge
                variant="outline"
                className={`text-[11px] font-semibold ${
                  freshness === 'fresh' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : freshness === 'stale' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                }`}
              >
                {t(`freshness.${freshness ?? 'never'}`)}
              </Badge>
              <span className="text-muted-foreground">
                {data.last_ok_at ? t('lastRead', { date: formatDateTime(data.last_ok_at, locale) ?? '–', hours: formatCount(age ?? 0, locale) }) : t('neverRead')}
              </span>
            </div>
            {freshness === 'stale' && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{t('staleNotice', { hours: formatCount(data.stale_after_h, locale) })}</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Tile label={t('tiles.variants')} value={formatCount(data.variants, locale)} />
              <Tile label={t('tiles.known')} value={formatCount(data.known, locale)} />
              <Tile label={t('tiles.unknown')} value={formatCount(data.unknown, locale)} />
              <Tile label={t('tiles.zero')} value={formatCount(data.zero, locale)} />
              <Tile label={t('tiles.incoming')} value={formatCount(data.with_incoming, locale)} />
            </div>
            <p className="text-[11px] text-muted-foreground">{t('unknownHint')}</p>
          </>
        )}

        {stockActive && active ? (
          <div className="space-y-3 rounded-lg border bg-zinc-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <RunStatusBadge status={active.status} />
                <span className="text-xs text-muted-foreground">{active.mode === 'APPLY' ? t('runApply') : t('runDry')}</span>
              </div>
              <Button size="sm" variant="outline" className="bg-white" onClick={() => void cancel()} disabled={busy !== null}>
                {busy === 'cancel' ? <Loader2 className="animate-spin" /> : <Square />}
                {tc('cancel')}
              </Button>
            </div>
            <RunProgress run={active} />
            {showRunnerMissing(overview) && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{t('runnerMissing')}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void start('DRY_RUN')} disabled={busy !== null || blocker !== null || isRunActive(active)}>
                {busy === 'dry' ? <Loader2 className="animate-spin" /> : <Play />}
                {t('check')}
              </Button>
              <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={busy !== null || blocker !== null || isRunActive(active)}>
                {busy === 'apply' ? <Loader2 className="animate-spin" /> : <Play />}
                {t('apply')}
              </Button>
            </div>
            {blocker && <p className="text-xs text-muted-foreground">{t(`blocker.${blocker}`)}</p>}
            <p className="text-[11px] text-muted-foreground">{t('applyNeedsCheck')}</p>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        )}

        {last && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-xs">
            <RunStatusBadge status={last.status} />
            <span className="text-muted-foreground">{last.mode === 'APPLY' ? t('runApply') : t('runDry')}</span>
            <span className="text-muted-foreground">{formatDateTime(last.finished_at ?? last.created_at, locale) ?? '–'}</span>
            <Link href={`${SUPPLIER_SYNC_HREF}/runs/${encodeURIComponent(last.id)}`} className="font-medium text-primary underline underline-offset-2">
              {last.has_report ? t('openReport') : t('openRun')}
            </Link>
            {last.status === 'FAILED' && last.error_code && (
              <span role="alert" className="flex basis-full items-start gap-1.5 text-destructive">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {describeCode(last.error_code)}
              </span>
            )}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('confirm.title')}
        description={t('confirm.description')}
        confirmLabel={t('confirm.confirm')}
        busy={busy === 'apply'}
        onConfirm={() => void start('APPLY')}
      >
        <label className="flex cursor-pointer items-start gap-2 text-xs">
          <RowCheckbox checked={acceptGuard} onChange={() => setAcceptGuard((v) => !v)} aria-label={t('confirm.acceptGuard')} className="mt-0.5" />
          <span>
            <span className="block font-medium">{t('confirm.acceptGuard')}</span>
            <span className="block text-muted-foreground">{t('confirm.acceptGuardHint')}</span>
          </span>
        </label>
      </ConfirmDialog>
    </Card>
  );
}
