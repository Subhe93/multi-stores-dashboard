'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Loader2, Play, Square } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import {
  MAX_MODEL_LIMIT,
  SUPPLIER_SYNC_HREF,
  dryRunBlocker,
  formatDateTime,
  parseModelLimit,
  showRunnerMissing,
  type SupplierOverview,
} from '@/lib/supplierSync';
import { cancelSupplierRun, startSupplierDryRun } from '@/lib/supplierSync.api';
import { RunProgress, RunStatusBadge } from './RunStatus';
import { useSupplierError } from './useSupplierError';

interface DryRunCardProps {
  token: string;
  overview: SupplierOverview;
  /** Asks the page to read the overview again (after start and cancel). */
  onRefresh: () => void;
}

/**
 * Starts a dry run and shows the active one. A dry run reads the supplier
 * catalog and reports what it holds; no product is created or changed. The
 * page polls the overview while a run is active, so this card only renders.
 */
export function DryRunCard({ token, overview, onRefresh }: DryRunCardProps) {
  const t = useTranslations('supplierSync.dryRun');
  const th = useTranslations('supplierSync.history');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  // The outlet choice starts from the connection setting.
  const [outletChoice, setOutletChoice] = useState<boolean | null>(null);
  const [stockCheck, setStockCheck] = useState(true);
  const [limitText, setLimitText] = useState('');
  const [busy, setBusy] = useState<'start' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const active = overview.active_run;
  const last = overview.last_finished_run;
  const blocker = dryRunBlocker(overview);
  const limit = parseModelLimit(limitText);
  const includeOutlet = outletChoice ?? overview.connection?.config.include_outlet === true;
  const development = overview.connection?.config.environment === 'development';

  const start = async () => {
    if (busy || blocker || limit === 'invalid') return;
    setBusy('start');
    setError(null);
    try {
      await startSupplierDryRun(token, { includeOutlet, stockCheck, modelLimit: limit });
      onRefresh();
    } catch (err) {
      setError(describe(err));
      // A refused start may mean the state moved on (a run already active).
      onRefresh();
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (busy || !active) return;
    setBusy('cancel');
    setError(null);
    try {
      await cancelSupplierRun(token, active.id);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
      onRefresh();
    }
  };

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('intro')}</p>

        {active ? (
          <div className="space-y-3 rounded-lg border bg-zinc-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <RunStatusBadge status={active.status} />
              <Button size="sm" variant="outline" className="bg-white" onClick={() => void cancel()} disabled={busy !== null}>
                {busy === 'cancel' ? <Loader2 className="animate-spin" /> : <Square />}
                {t('cancel')}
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
          <div className="space-y-4">
            {development && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{t('developmentNotice')}</span>
              </div>
            )}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <label htmlFor="supplier-include-outlet" className="block text-sm font-medium">{t('includeOutlet')}</label>
                <p className="text-xs text-muted-foreground">{t('includeOutletHint')}</p>
              </div>
              <ToggleSwitch id="supplier-include-outlet" checked={includeOutlet} onChange={setOutletChoice} disabled={busy !== null} label={t('includeOutlet')} />
            </div>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <label htmlFor="supplier-stock-check" className="block text-sm font-medium">{t('stockCheck')}</label>
                <p className="text-xs text-muted-foreground">{t('stockCheckHint')}</p>
              </div>
              <ToggleSwitch id="supplier-stock-check" checked={stockCheck} onChange={setStockCheck} disabled={busy !== null} label={t('stockCheck')} />
            </div>
            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="supplier-model-limit" className="text-xs">{t('modelLimit')}</Label>
              <Input
                id="supplier-model-limit"
                dir="ltr"
                inputMode="numeric"
                value={limitText}
                onChange={(e) => setLimitText(e.target.value.replace(/[^\d]/g, '').slice(0, 5))}
                placeholder={t('modelLimitPlaceholder')}
                aria-invalid={limit === 'invalid'}
                className="h-9"
              />
              <p className={`text-[11px] ${limit === 'invalid' ? 'text-red-600' : 'text-muted-foreground'}`}>
                {limit === 'invalid' ? t('modelLimitInvalid', { max: MAX_MODEL_LIMIT }) : t('modelLimitHint')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={() => void start()} disabled={busy !== null || blocker !== null || limit === 'invalid'}>
                {busy === 'start' ? <Loader2 className="animate-spin" /> : <Play />}
                {t('start')}
              </Button>
              {blocker === 'needsVerified' && <p className="text-xs text-amber-700">{t('needsVerified')}</p>}
            </div>
          </div>
        )}

        <div aria-live="polite">{error && <p role="alert" className="text-xs text-red-600">{error}</p>}</div>

        {last && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">{t('lastRun')}</span>
              <RunStatusBadge status={last.status} />
              <span className="text-muted-foreground">{formatDateTime(last.finished_at ?? last.created_at, locale) ?? ''}</span>
              {last.status === 'FAILED' && last.error_code && <span className="text-red-600">{describeCode(last.error_code)}</span>}
            </div>
            <Link href={`${SUPPLIER_SYNC_HREF}/runs/${encodeURIComponent(last.id)}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              {th('open')}
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
