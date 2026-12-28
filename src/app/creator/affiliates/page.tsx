'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Handshake, Loader2 } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { AffiliateSettingsCard } from '@/components/affiliates/AffiliateSettingsCard';
import { AffiliatesManager } from '@/components/affiliates/AffiliatesManager';
import { useAuth } from '@/lib/auth';
import { isAppEnabled, useStoreApps } from '@/lib/useStoreApps';

/**
 * Page of the "affiliates" store app: affiliates with their balances,
 * commission lines, recorded payouts and the app settings. While the app is
 * switched off but still available the lists, payouts, voids and
 * adjustments stay usable (balances may still be owed); only new codes and
 * the settings are unavailable.
 */
export default function CreatorAffiliatesPage() {
  const t = useTranslations('creator.affiliates');
  const { token } = useAuth();
  const { apps, loading: appsLoading } = useStoreApps();
  const enabled = isAppEnabled(apps, 'affiliates');
  const app = apps?.find((a) => a.key === 'affiliates');

  if (!token) return null;

  const header = <AppPageHeader icon={Handshake} title={t('title')} subtitle={t('subtitle')} />;

  if (appsLoading && !apps) {
    return (
      <div className="space-y-5">
        {header}
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!app || (!enabled && !app.available)) {
    return (
      <div className="space-y-5">
        {header}
        <AppTurnedOff icon={Handshake} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      {!enabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>{t('appOff')}</span>
          <Link href="/creator/apps" className="font-medium underline">
            {t('appOffLink')}
          </Link>
        </div>
      )}
      {/* useSearchParams (URL tab / filter state) needs a Suspense boundary. */}
      <Suspense>
        <AffiliatesManager token={token} />
      </Suspense>
      {enabled && <AffiliateSettingsCard app={app} token={token} />}
      <p className="text-xs text-muted-foreground">{t('privacyNote')}</p>
    </div>
  );
}
