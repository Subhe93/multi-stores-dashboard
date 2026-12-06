'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowLeft, FlaskConical, Loader2, RefreshCw, Square } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { ConsentSettingCard } from '@/components/ab-testing/ConsentSettingCard';
import { ExperimentEditor } from '@/components/ab-testing/ExperimentEditor';
import { ExperimentResults } from '@/components/ab-testing/ExperimentResults';
import { ExperimentStatusBadge } from '@/components/ab-testing/ExperimentStatusBadge';
import { useAbError } from '@/components/ab-testing/useAbError';
import { useAbOwnerAccess } from '@/components/ab-testing/useAbOwnerAccess';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/lib/auth';
import { abCan, abOwnerRole, type AbExperimentDetail, type AbResults } from '@/lib/abTesting';
import { ownerAbClient, ownerEndExperiment, ownerGetExperiment, ownerGetResults } from '@/lib/abTesting.api';

/**
 * Owner of a marketplace store: one experiment, READ-ONLY. Results, the code
 * that runs on the store (shown, not editable), the consent setting, and a
 * single action: Stop experiment. Nothing here creates, edits, starts or
 * pauses.
 */
function ReadOnlyExperiment({ token, id }: { token: string; id: string }) {
  const t = useTranslations('creator.abTesting');
  const locale = useLocale();
  const abError = useAbError();

  const [experiment, setExperiment] = useState<AbExperimentDetail | null>(null);
  const [results, setResults] = useState<AbResults | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    setLoadError(null);
    try {
      const [detail, res] = await Promise.all([ownerGetExperiment(token, id), ownerGetResults(token, id)]);
      setExperiment(detail);
      setResults(res);
    } catch (err) {
      setLoadError(abError(err));
    } finally {
      setRefreshing(false);
    }
    // abError is a fresh function each render; leaving it out avoids a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, id]);

  useEffect(() => {
    void load();
  }, [load]);

  const stop = async () => {
    if (!experiment || stopping) return;
    setStopping(true);
    setStopError(null);
    try {
      setExperiment(await ownerEndExperiment(token, experiment.id));
      setConfirmStop(false);
      // The results keep their numbers; re-read them for the final state.
      setResults(await ownerGetResults(token, experiment.id).catch(() => results));
    } catch (err) {
      setStopError(abError(err));
    } finally {
      setStopping(false);
    }
  };

  const back = (
    <Link href="/creator/ab-testing" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5 rtl:-scale-x-100" />
      {t('back')}
    </Link>
  );

  if (!experiment) {
    return (
      <div className="space-y-5">
        {back}
        {loadError ? (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>
        ) : (
          <div className="flex justify-center py-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
    );
  }

  const dateTime = (value: string | null) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  };
  const canStop = abCan(experiment.status, 'owner', 'end');

  return (
    <div className="space-y-5">
      {back}
      <AppPageHeader
        icon={FlaskConical}
        title={experiment.name}
        subtitle={t('detailSubtitle')}
        actions={
          <>
            <ExperimentStatusBadge status={experiment.status} />
            <Button size="sm" variant="outline" onClick={() => void load()} disabled={refreshing}>
              {refreshing ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {t('refresh')}
            </Button>
            {canStop && (
              <Button size="sm" variant="destructive" onClick={() => setConfirmStop(true)}>
                <Square />
                {t('stop')}
              </Button>
            )}
          </>
        }
      />

      {loadError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          {results && <ExperimentResults results={results} />}

          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('codeTitle')}</CardTitle>
              <p className="text-xs text-muted-foreground">{t('codeHint')}</p>
            </CardHeader>
            <CardContent className="space-y-3">
              {(['css', 'js'] as const).map((box) => (
                <details key={box} className="rounded-lg border">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
                    {box === 'css' ? t('css') : t('js')}
                    <span className="ms-2 text-xs font-normal text-muted-foreground tabular-nums">
                      {t('bytes', { bytes: box === 'css' ? experiment.css_bytes : experiment.js_bytes })}
                    </span>
                  </summary>
                  {experiment[box] ? (
                    <pre dir="ltr" className="max-h-96 overflow-auto border-t bg-zinc-50 p-3 text-start font-mono text-xs leading-5 text-zinc-700">
                      {experiment[box]}
                    </pre>
                  ) : (
                    <p className="border-t px-3 py-2 text-xs text-muted-foreground">{t('codeEmpty')}</p>
                  )}
                </details>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('aboutTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <dl className="space-y-1 text-muted-foreground">
                <div className="flex justify-between gap-3">
                  <dt>{t('split')}</dt>
                  <dd className="tabular-nums" dir="ltr">{100 - experiment.split_b} / {experiment.split_b}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{t('startedAt')}</dt>
                  <dd className="tabular-nums">{dateTime(experiment.started_at)}</dd>
                </div>
                {experiment.ended_at && (
                  <div className="flex justify-between gap-3">
                    <dt>{t('endedAt')}</dt>
                    <dd className="tabular-nums">{dateTime(experiment.ended_at)}</dd>
                  </div>
                )}
              </dl>
              <div>
                <p className="mb-1 font-medium">{t('products')}</p>
                {experiment.products.length === 0 ? (
                  <p className="text-muted-foreground">—</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {experiment.products.map((p) => (
                      <li key={`${p.kind}:${p.id}`} className="max-w-full truncate rounded-full border bg-white px-2.5 py-0.5">
                        {p.title || p.slug || '—'}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <p className="text-muted-foreground">{t('readOnlyNote')}</p>
            </CardContent>
          </Card>

          <ConsentSettingCard requireConsent={experiment.settings.require_consent} />
        </div>
      </div>

      <ConfirmDialog
        open={confirmStop}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmStop(false);
            setStopError(null);
          }
        }}
        title={t('confirmStop.title')}
        description={t('confirmStop.text')}
        confirmLabel={t('stop')}
        destructive
        busy={stopping}
        busyLabel={t('stopping')}
        error={stopError}
        onConfirm={stop}
      />
    </div>
  );
}

function ExperimentPage() {
  const t = useTranslations('creator.abTesting');
  const tc = useTranslations('common');
  const abError = useAbError();
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const access = useAbOwnerAccess(token);
  const client = useMemo(() => (token ? ownerAbClient(token) : null), [token]);

  if (!token || !client) return null;

  if (access.loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // A failed settings read says nothing about the store: show the error with
  // a retry instead of presenting an independent store as read-only.
  if (access.failed) {
    return (
      <div className="space-y-5">
        <Link href="/creator/ab-testing" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5 rtl:-scale-x-100" />
          {t('back')}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{abError(access.error)}</span>
          <Button size="sm" variant="outline" className="bg-white" onClick={access.retry}>
            <RefreshCw />
            {tc('retry')}
          </Button>
        </div>
      </div>
    );
  }

  const settings = access.settings;
  // Authoring only on the API's explicit word.
  if (settings && abOwnerRole(settings) === 'owner_author') {
    return (
      <ExperimentEditor
        client={client}
        token={token}
        experimentId={id}
        basePath="/creator/ab-testing"
        ownStore={{ store_id: settings.store_id, store_name: settings.store_name, store_slug: settings.store_slug, app: settings.app, require_consent: settings.settings.require_consent }}
      />
    );
  }

  return <ReadOnlyExperiment token={token} id={id} />;
}

/**
 * Store owner: one A/B experiment. The owner of an independent store gets the
 * authoring screen (setup and results, M181b); the owner of a marketplace
 * store the read-only view with Stop.
 */
export default function CreatorAbTestingExperimentPage() {
  // The editor reads the search params (useUrlTab): keep it inside a Suspense boundary.
  return (
    <Suspense>
      <ExperimentPage />
    </Suspense>
  );
}
