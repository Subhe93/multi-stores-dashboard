'use client';

import { useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { FlaskConical, Loader2, Plus, RefreshCw } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { ExperimentList } from '@/components/ab-testing/ExperimentList';
import { useAbError } from '@/components/ab-testing/useAbError';
import { useAbOwnerAccess } from '@/components/ab-testing/useAbOwnerAccess';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { abOwnerRole } from '@/lib/abTesting';
import { ownerAbClient, ownerListExperiments } from '@/lib/abTesting.api';
import { isAppEnabled, useStoreApps } from '@/lib/useStoreApps';

/**
 * Store owner page of the "ab_testing" app: the experiments of the own store.
 *
 * - Independent store (M181b): the owner authors them alone: create, edit,
 *   duplicate, delete a draft, start, pause, resume, end, results.
 * - Marketplace store: the platform team writes them; the owner reads them
 *   and can stop one (short notice on top).
 *
 * The API says which one applies (`can_manage`); the app must be available
 * (admin) in both cases.
 */
export default function CreatorAbTestingPage() {
  const t = useTranslations('creator.abTesting');
  const tc = useTranslations('common');
  const abError = useAbError();
  const { token } = useAuth();
  const { apps, loading: appsLoading } = useStoreApps();
  const enabled = isAppEnabled(apps, 'ab_testing');
  const app = apps?.find((a) => a.key === 'ab_testing');
  const available = !!app?.available;
  const access = useAbOwnerAccess(token, available);
  const author = abOwnerRole(access.settings) === 'owner_author';
  // Authoring API only for the owner who may author; null keeps the rows read-only.
  const client = useMemo(() => (token && author ? ownerAbClient(token) : null), [token, author]);

  const list = useCallback(
    (params: { status?: string; search?: string; page: number; limit: number }) => {
      if (!token) return Promise.reject(new Error('Not signed in'));
      return ownerListExperiments(token, params);
    },
    [token],
  );

  if (!token) return null;

  const header = (
    <AppPageHeader
      icon={FlaskConical}
      title={t('title')}
      subtitle={author ? t('authorSubtitle') : t('subtitle')}
      actions={
        author ? (
          <Link href="/creator/ab-testing/new" className={buttonVariants({ size: 'sm' })}>
            <Plus />
            {t('new')}
          </Link>
        ) : undefined
      }
    />
  );

  if ((appsLoading && !apps) || (available && access.loading)) {
    return (
      <div className="space-y-5">
        {header}
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!app || !available) {
    return (
      <div className="space-y-5">
        {header}
        <AppTurnedOff icon={FlaskConical} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      {!enabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>{author ? t('appOffAuthor') : t('appOff')}</span>
          <Link href="/creator/apps" className="font-medium underline">
            {t('appOffLink')}
          </Link>
        </div>
      )}
      {/* A failed settings read is an error with a retry, never the marketplace notice. */}
      {access.failed && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{abError(access.error)}</span>
          <Button size="sm" variant="outline" className="bg-white" onClick={access.retry}>
            <RefreshCw />
            {tc('retry')}
          </Button>
        </div>
      )}
      {!author && !access.failed && (
        <p className="rounded-md border bg-zinc-50 px-3 py-2 text-xs text-muted-foreground">
          {access.settings?.manage_blocked_reason === 'NOT_INDEPENDENT' ? t('marketplaceNote') : t('readOnlyNote')}
        </p>
      )}

      <ExperimentList basePath="/creator/ab-testing" list={list} client={client} />
    </div>
  );
}
