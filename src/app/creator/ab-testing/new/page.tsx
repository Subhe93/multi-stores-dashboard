'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, FlaskConical, Loader2, RefreshCw } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { ExperimentForm } from '@/components/ab-testing/ExperimentForm';
import { useAbError } from '@/components/ab-testing/useAbError';
import { useAbOwnerAccess } from '@/components/ab-testing/useAbOwnerAccess';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import { ownerAbClient } from '@/lib/abTesting.api';

/**
 * Owner of an independent store: create an A/B experiment on the own store
 * (saved as a draft). The owner of a marketplace store gets the notice
 * instead of the form; the API refuses the request anyway.
 */
export default function CreatorAbTestingNewPage() {
  const t = useTranslations('creator.abTesting');
  const tc = useTranslations('common');
  const router = useRouter();
  const abError = useAbError();
  const { token } = useAuth();
  const access = useAbOwnerAccess(token);
  const client = useMemo(() => (token ? ownerAbClient(token) : null), [token]);

  if (!token || !client) return null;

  const back = (
    <Link href="/creator/ab-testing" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5 rtl:-scale-x-100" />
      {t('back')}
    </Link>
  );
  const settings = access.settings;

  if (access.loading) {
    return (
      <div className="space-y-5">
        {back}
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!settings || !settings.can_manage) {
    return (
      <div className="space-y-5">
        {back}
        <AppPageHeader icon={FlaskConical} title={t('newTitle')} subtitle={t('newSubtitle')} />
        {settings ? (
          <p className="rounded-md border bg-zinc-50 px-3 py-2 text-sm text-muted-foreground">{t('marketplaceNote')}</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <span>{abError(access.error)}</span>
            <Button size="sm" variant="outline" className="bg-white" onClick={access.retry}>
              <RefreshCw />
              {tc('retry')}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {back}
      <AppPageHeader icon={FlaskConical} title={t('newTitle')} subtitle={t('newSubtitle')} />
      <ExperimentForm
        client={client}
        token={token}
        ownStore={{ store_id: settings.store_id, store_name: settings.store_name, store_slug: settings.store_slug, app: settings.app, require_consent: settings.settings.require_consent }}
        experiment={null}
        onOpen={(detail) => router.replace(`/creator/ab-testing/${detail.id}`)}
        onDeleted={() => router.replace('/creator/ab-testing')}
      />
    </div>
  );
}
