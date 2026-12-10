'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { AlertCircle, ArrowLeft, ClipboardList, Loader2, RefreshCw, Square } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { OpsRunReport } from '@/components/supplier-sync/OpsRunReport';
import { RunReport } from '@/components/supplier-sync/RunReport';
import { RunProgress, RunStatusBadge } from '@/components/supplier-sync/RunStatus';
import { useSupplierError } from '@/components/supplier-sync/useSupplierError';
import { Card, CardContent } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import {
  RUN_POLL_MS,
  SUPPLIER_SYNC_HREF,
  formatCount,
  formatDateTime,
  isRunActive,
  supplierSyncVisible,
  type SupplierReport,
  type SupplierRunView,
} from '@/lib/supplierSync';
import { cancelSupplierRun, getSupplierRun, getSupplierRunReport } from '@/lib/supplierSync.api';
import { isOpsRunKind } from '@/lib/supplierSyncOps';
import { useStoreApps } from '@/lib/useStoreApps';
import { useStoreType } from '@/lib/useStoreType';

/**
 * One supplier run: its status while it is queued or running (polled every
 * 5 s in a visible tab), and the dry-run report once it finished. Same gate
 * as the main page: no request to the supplier routes unless the app is on
 * for an independent store.
 */
export default function CreatorSupplierRunPage() {
  const t = useTranslations('supplierSync');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const { apps, loading: appsLoading } = useStoreApps();
  const { storeType, loading: typeLoading } = useStoreType();
  const visible = supplierSyncVisible(apps, storeType);

  const [run, setRun] = useState<SupplierRunView | null>(null);
  const [runError, setRunError] = useState<unknown>(null);
  const [report, setReport] = useState<SupplierReport | null>(null);
  const [reportError, setReportError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(() => {
    if (!token || !visible || !id || inFlight.current) return;
    inFlight.current = true;
    getSupplierRun(token, id)
      .then((next) => {
        if (!alive.current) return;
        setRun(next);
        setRunError(null);
      })
      .catch((err: unknown) => {
        if (alive.current) setRunError(err);
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, [token, visible, id]);

  useEffect(() => {
    reload();
  }, [reload, attempt]);

  const active = isRunActive(run);
  useEffect(() => {
    if (!active) return;
    const tick = () => {
      if (document.visibilityState === 'visible') reload();
    };
    const timer = window.setInterval(tick, RUN_POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [active, reload]);

  // The report is read once, when the finished run has one.
  // Stock, media and scheduled runs have their own report shape (OpsRunReport).
  const opsRun = !!run && isOpsRunKind(run.kind);
  const hasReport = !!run?.has_report && !active && !opsRun;
  useEffect(() => {
    if (!token || !visible || !id || !hasReport) return;
    let cancelled = false;
    getSupplierRunReport(token, id)
      .then((next) => {
        if (cancelled) return;
        setReport(next);
        setReportError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setReportError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token, visible, id, hasReport, attempt]);

  const cancel = async () => {
    if (!token || !run || cancelling) return;
    setCancelling(true);
    try {
      setRun(await cancelSupplierRun(token, run.id));
      setRunError(null);
    } catch (err) {
      setRunError(err);
    } finally {
      setCancelling(false);
    }
  };

  if (!token) return null;

  const header = (
    <AppPageHeader
      icon={ClipboardList}
      title={t('report.title')}
      subtitle={t('dryRun.intro')}
      actions={
        <Link href={`${SUPPLIER_SYNC_HREF}?tab=runs`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <ArrowLeft className="rtl:rotate-180" />
          {tc('back')}
        </Link>
      }
    />
  );

  const spinner = (
    <div className="flex justify-center py-12">
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    </div>
  );

  if ((appsLoading && !apps) || (typeLoading && !storeType)) {
    return (
      <div className="space-y-5">
        {header}
        {spinner}
      </div>
    );
  }

  if (!visible) {
    return (
      <div className="space-y-5">
        {header}
        <AppTurnedOff icon={RefreshCw} />
      </div>
    );
  }

  const failure = runError ?? reportError;

  return (
    <div className="space-y-5">
      {header}

      {!!failure && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{describe(failure)}</span>
          <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
            <RefreshCw />
            {tc('retry')}
          </Button>
        </div>
      )}

      {!run ? (
        !runError && spinner
      ) : (
        <>
          <Card className="shadow-none">
            <CardContent className="space-y-3 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <RunStatusBadge status={run.status} />
                  <span>{t('run.created', { date: formatDateTime(run.created_at, locale) ?? '–' })}</span>
                  {run.finished_at && <span>{t('run.finished', { date: formatDateTime(run.finished_at, locale) ?? '–' })}</span>}
                  <span>{t('run.issues', { count: formatCount(run.issue_count, locale) })}</span>
                </div>
                {active && (
                  <Button size="sm" variant="outline" onClick={() => void cancel()} disabled={cancelling}>
                    {cancelling ? <Loader2 className="animate-spin" /> : <Square />}
                    {t('dryRun.cancel')}
                  </Button>
                )}
              </div>
              {active && <RunProgress run={run} />}
              {run.status === 'FAILED' && run.error_code && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{describeCode(run.error_code)}</span>
                </div>
              )}
              {!active && !run.has_report && <p className="text-xs text-muted-foreground">{t('run.noReport')}</p>}
            </CardContent>
          </Card>

          {opsRun && !active && <OpsRunReport token={token} run={run} />}
          {hasReport && (report ? <RunReport token={token} runId={run.id} report={report} /> : !reportError && spinner)}
        </>
      )}
    </div>
  );
}
