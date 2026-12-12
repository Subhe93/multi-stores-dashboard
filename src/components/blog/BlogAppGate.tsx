'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Loader2, Newspaper } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { useAuth } from '@/lib/auth';
import { isAppEnabled, useStoreApps } from '@/lib/useStoreApps';
import type { MyStoreAppView } from '@/lib/storeApps.registry';

/**
 * Shared frame of the blog screens (M184): header, the app gate and the
 * "app is off" notice. While the app is available but switched off, the
 * screens stay usable read-only (list, open, delete), as the API allows.
 */
export function BlogAppGate({
  title,
  subtitle,
  actions,
  showHeader = true,
  children,
}: {
  title: string;
  subtitle: string;
  actions?: (ctx: { readOnly: boolean }) => ReactNode;
  showHeader?: boolean;
  children: (ctx: { token: string; readOnly: boolean; app: MyStoreAppView }) => ReactNode;
}) {
  const t = useTranslations('blog.list');
  const { token } = useAuth();
  const { apps, loading } = useStoreApps();
  const app = apps?.find((a) => a.key === 'blog');
  const enabled = isAppEnabled(apps, 'blog');

  if (!token) return null;

  const header = (readOnly: boolean) =>
    showHeader ? <AppPageHeader icon={Newspaper} title={title} subtitle={subtitle} actions={actions?.({ readOnly })} /> : null;

  if (loading && !apps) {
    return (
      <div className="space-y-5">
        {header(true)}
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!app || (!enabled && !app.available)) {
    return (
      <div className="space-y-5">
        {header(true)}
        <AppTurnedOff icon={Newspaper} />
      </div>
    );
  }

  const readOnly = !enabled;
  return (
    <div className="space-y-5">
      {header(readOnly)}
      {readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>{t('appOff')}</span>
          <Link href="/creator/apps" className="font-medium underline">
            {t('appOffLink')}
          </Link>
        </div>
      )}
      {children({ token, readOnly, app })}
    </div>
  );
}
