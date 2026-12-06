'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, FlaskConical, Loader2, RefreshCw } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { ExperimentForm } from '@/components/ab-testing/ExperimentForm';
import { ExperimentResults } from '@/components/ab-testing/ExperimentResults';
import { ExperimentStatusBadge } from '@/components/ab-testing/ExperimentStatusBadge';
import { useAbError } from '@/components/ab-testing/useAbError';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth';
import type { AbExperimentDetail, AbResults } from '@/lib/abTesting';
import { adminGetExperiment, adminGetResults } from '@/lib/abTesting.api';
import { useUrlTab } from '@/lib/useUrlTab';

const TABS = ['setup', 'results'] as const;

function ExperimentPage() {
  const t = useTranslations('admin.abTesting');
  const router = useRouter();
  const abError = useAbError();
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const [tab, setTab] = useUrlTab(TABS, 'setup');

  const [experiment, setExperiment] = useState<AbExperimentDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [results, setResults] = useState<AbResults | null>(null);
  const [resultsError, setResultsError] = useState<string | null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);

  useEffect(() => {
    if (!token || !id) return;
    let cancelled = false;
    setExperiment(null);
    setLoadError(null);
    setResults(null);
    adminGetExperiment(token, id)
      .then((detail) => {
        if (!cancelled) setExperiment(detail);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(abError(err));
      });
    return () => {
      cancelled = true;
    };
    // abError is a fresh function each render; leaving it out avoids a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, id]);

  const loadResults = useCallback(async () => {
    if (!token || !id) return;
    setResultsLoading(true);
    setResultsError(null);
    try {
      setResults(await adminGetResults(token, id));
    } catch (err) {
      setResultsError(abError(err));
    } finally {
      setResultsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, id]);

  // Results are read when the tab is opened, and again after a status change.
  const status = experiment?.status;
  useEffect(() => {
    if (tab === 'results' && experiment) void loadResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, status, loadResults]);

  if (!token) return null;

  const back = (
    <Link href="/admin/ab-testing" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5 rtl:-scale-x-100" />
      {t('back')}
    </Link>
  );

  if (loadError) {
    return (
      <div className="space-y-5">
        {back}
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>
      </div>
    );
  }

  if (!experiment) {
    return (
      <div className="space-y-5">
        {back}
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {back}
      <AppPageHeader
        icon={FlaskConical}
        title={experiment.name}
        subtitle={experiment.store_name}
        actions={<ExperimentStatusBadge status={experiment.status} />}
      />

      <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
        <TabsList variant="line" className="w-full justify-start rounded-none border-b px-0">
          <TabsTrigger value="setup" className="flex-none px-3">
            {t('tabs.setup')}
          </TabsTrigger>
          <TabsTrigger value="results" className="flex-none px-3">
            {t('tabs.results')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="setup" className="pt-4" keepMounted>
          {/* Remounted per experiment so a duplicate opens with its own state. */}
          <ExperimentForm
            key={experiment.id}
            token={token}
            experiment={experiment}
            onChanged={setExperiment}
            onOpen={(detail) => router.push(`/admin/ab-testing/${detail.id}`)}
            onDeleted={() => router.replace('/admin/ab-testing')}
          />
        </TabsContent>

        <TabsContent value="results" className="space-y-4 pt-4">
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={() => void loadResults()} disabled={resultsLoading}>
              {resultsLoading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {t('refresh')}
            </Button>
          </div>
          {resultsError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{resultsError}</p>}
          {results ? (
            <ExperimentResults results={results} />
          ) : (
            !resultsError && (
              <div className="flex justify-center py-12">
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </div>
            )
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Platform admin: one A/B experiment (setup and results). */
export default function AdminAbTestingExperimentPage() {
  // useUrlTab reads the search params: keep it inside a Suspense boundary.
  return (
    <Suspense>
      <ExperimentPage />
    </Suspense>
  );
}
