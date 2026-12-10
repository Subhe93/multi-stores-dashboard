'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FlaskConical, Loader2, RefreshCw } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { ApplyCard } from '@/components/supplier-sync/ApplyCard';
import { CategoryMapTable } from '@/components/supplier-sync/CategoryMapTable';
import { ConnectionCard } from '@/components/supplier-sync/ConnectionCard';
import { ConnectionSettingsCard } from '@/components/supplier-sync/ConnectionSettingsCard';
import { DryRunCard } from '@/components/supplier-sync/DryRunCard';
import { MediaTab } from '@/components/supplier-sync/MediaTab';
import { ModelsTable } from '@/components/supplier-sync/ModelsTable';
import { PricesTab } from '@/components/supplier-sync/PricesTab';
import { RunHistoryTable } from '@/components/supplier-sync/RunHistoryTable';
import { ScheduleTab } from '@/components/supplier-sync/ScheduleTab';
import { TextSettingsCard } from '@/components/supplier-sync/TextSettingsCard';
import { useSupplierError } from '@/components/supplier-sync/useSupplierError';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth';
import {
  RUN_POLL_MS,
  SUPPLIER_TABS,
  isRunActive,
  supplierSyncVisible,
  type SupplierConnectionView,
  type SupplierOverview,
} from '@/lib/supplierSync';
import { getSupplierOverview } from '@/lib/supplierSync.api';
import { useStoreApps } from '@/lib/useStoreApps';
import { useStoreType } from '@/lib/useStoreType';
import { useUrlTab } from '@/lib/useUrlTab';

/**
 * Store owner page of the "supplier_sync" app: the supplier login and the
 * catalog settings, the import (plan with a dry run, then apply), the sale
 * prices (rules, preview, apply, pending changes), the schedules with stock
 * freshness, the picture settings, the models the import
 * knows, the category mapping and the run history. A dry run reads
 * the supplier catalog and reports on it; nothing is added to the store until
 * the owner applies a plan.
 *
 * The page exists only for an independent store with the app available and
 * switched on. Any other store gets the "app is off" card and this page makes
 * no request to the supplier routes.
 */
export default function CreatorSupplierSyncPage() {
  // The tabs read the search params (useUrlTab): keep them inside a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <SupplierSyncScreen />
    </Suspense>
  );
}

function SupplierSyncScreen() {
  const t = useTranslations('supplierSync');
  const tc = useTranslations('common');
  const { describe } = useSupplierError();
  const { token } = useAuth();
  const { apps, loading: appsLoading } = useStoreApps();
  const { storeType, loading: typeLoading } = useStoreType();
  const visible = supplierSyncVisible(apps, storeType);
  const [tab, changeTab] = useUrlTab(SUPPLIER_TABS, 'connection');

  const [overview, setOverview] = useState<SupplierOverview | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  // One overview request at a time; answers of an unmounted page are dropped.
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(() => {
    if (!token || !visible || inFlight.current) return;
    inFlight.current = true;
    getSupplierOverview(token)
      .then((next) => {
        if (!alive.current) return;
        setOverview(next);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        // A failed poll keeps the last answer on screen.
        if (alive.current) setLoadError(err);
      })
      .finally(() => {
        inFlight.current = false;
      });
  }, [token, visible]);

  // First load (and retry).
  useEffect(() => {
    reload();
  }, [reload, attempt]);

  // While a run is queued or running: poll every 5 s, only in a visible tab.
  const active = isRunActive(overview?.active_run);
  // Changes when a run started, finished or was cancelled: the lists read again.
  const runVersion = `${overview?.active_run?.id ?? ''}:${overview?.active_run?.status ?? ''}:${overview?.last_finished_run?.id ?? ''}`;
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

  const applyConnection = useCallback(
    (connection: SupplierConnectionView) => {
      setOverview((prev) => (prev ? { ...prev, connection } : prev));
      // Removing the login cancels a queued run: read the run state again.
      if (!connection.credentials_saved) reload();
    },
    [reload],
  );

  if (!token) return null;

  const header = <AppPageHeader icon={RefreshCw} title={t('title')} subtitle={t('subtitle')} />;

  if ((appsLoading && !apps) || (typeLoading && !storeType)) {
    return (
      <div className="space-y-5">
        {header}
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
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

  const connector = overview ? (overview.connectors.find((c) => c.key === overview.connection?.connector_key) ?? overview.connectors[0]) : null;

  return (
    <div className="space-y-5">
      {header}

      {!!loadError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{describe(loadError)}</span>
          <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
            <RefreshCw />
            {tc('retry')}
          </Button>
        </div>
      )}

      {!overview ? (
        !loadError && (
          <div className="flex justify-center py-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )
      ) : !connector ? (
        <p className="rounded-md border bg-zinc-50 px-3 py-2 text-sm text-muted-foreground">{t('noConnector')}</p>
      ) : (
        <>
          {connector.shapes_source !== 'probe' && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{t('report.synthetic')}</span>
            </div>
          )}
          <Tabs value={tab} onValueChange={(v) => changeTab(String(v))}>
            <TabsList variant="line" className="w-full justify-start rounded-none border-b px-0">
              <TabsTrigger value="connection" className="flex-none px-3">
                {t('tabs.connection')}
              </TabsTrigger>
              <TabsTrigger value="import" className="flex-none px-3">
                {t('tabs.import')}
                {active && <span className="ms-1 size-1.5 rounded-full bg-sky-500" aria-hidden />}
              </TabsTrigger>
              <TabsTrigger value="prices" className="flex-none px-3">
                {t('tabs.prices')}
              </TabsTrigger>
              <TabsTrigger value="schedule" className="flex-none px-3">
                {t('tabs.schedule')}
              </TabsTrigger>
              <TabsTrigger value="media" className="flex-none px-3">
                {t('tabs.media')}
              </TabsTrigger>
              <TabsTrigger value="models" className="flex-none px-3">
                {t('tabs.models')}
              </TabsTrigger>
              <TabsTrigger value="categories" className="flex-none px-3">
                {t('tabs.categories')}
              </TabsTrigger>
              <TabsTrigger value="runs" className="flex-none px-3">
                {t('tabs.runs')}
                {active && <span className="ms-1 size-1.5 rounded-full bg-sky-500" aria-hidden />}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="connection" className="space-y-5 pt-4">
              <ConnectionCard token={token} connector={connector} connection={overview.connection} onChange={applyConnection} />
              <ConnectionSettingsCard token={token} connector={connector} connection={overview.connection} onChange={applyConnection} />
              {overview.connection && <TextSettingsCard token={token} overview={overview} />}
            </TabsContent>

            <TabsContent value="import" className="space-y-5 pt-4">
              <ApplyCard token={token} overview={overview} onRefresh={reload} />
            </TabsContent>

            <TabsContent value="prices" className="space-y-5 pt-4">
              <PricesTab token={token} overview={overview} runVersion={runVersion} onRefresh={reload} />
            </TabsContent>

            <TabsContent value="schedule" className="space-y-5 pt-4">
              <ScheduleTab token={token} overview={overview} connector={connector} runVersion={runVersion} onRefresh={reload} onConnectionChange={applyConnection} />
            </TabsContent>

            <TabsContent value="media" className="space-y-5 pt-4">
              <MediaTab token={token} overview={overview} runVersion={runVersion} onRefresh={reload} />
            </TabsContent>

            <TabsContent value="models" className="space-y-5 pt-4">
              <ModelsTable token={token} runActive={active} version={runVersion} />
            </TabsContent>

            <TabsContent value="categories" className="space-y-5 pt-4">
              <CategoryMapTable token={token} runActive={active} version={runVersion} />
            </TabsContent>

            <TabsContent value="runs" className="space-y-5 pt-4">
              <DryRunCard token={token} overview={overview} onRefresh={reload} />
              <RunHistoryTable
                token={token}
                version={`${overview.active_run?.id ?? ''}:${overview.active_run?.status ?? ''}:${overview.last_finished_run?.id ?? ''}`}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
