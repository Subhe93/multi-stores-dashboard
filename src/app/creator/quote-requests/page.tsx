'use client';

import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { MessageSquareQuote, Loader2 } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { AppTurnedOff } from '@/components/apps/AppTurnedOff';
import { QuoteRequestsList } from '@/components/quote-requests/QuoteRequestsList';
import { QuoteSettingsPanel } from '@/components/quote-requests/QuoteSettingsPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth';
import { CATALOG_QUOTE_APP_KEY, QUOTE_TABS, quoteRequestsVisible } from '@/lib/quoteRequests';
import { useStoreApps } from '@/lib/useStoreApps';
import { useUrlTab } from '@/lib/useUrlTab';

/**
 * Store owner page of the "catalog_quote" app (Namez Business phase 6): the
 * quote requests sent from the storefront and the app's settings.
 *
 * The page exists only for a store with the app available and switched on.
 * Any other store gets the "app is off" card; the list and the settings
 * panel are not mounted then, so no request reaches the quote request routes.
 */
export default function CreatorQuoteRequestsPage() {
  // The tabs read the search params (useUrlTab): keep them inside a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <QuoteRequestsScreen />
    </Suspense>
  );
}

function QuoteRequestsScreen() {
  const t = useTranslations('quoteRequests');
  const { token } = useAuth();
  const { apps, loading: appsLoading } = useStoreApps();
  const visible = quoteRequestsVisible(apps);
  const app = apps?.find((a) => a.key === CATALOG_QUOTE_APP_KEY);
  const [tab, changeTab] = useUrlTab(QUOTE_TABS, 'requests');

  if (!token) return null;

  const header = <AppPageHeader icon={MessageSquareQuote} title={t('title')} subtitle={t('subtitle')} />;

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

  if (!visible || !app) {
    return (
      <div className="space-y-5">
        {header}
        <AppTurnedOff icon={MessageSquareQuote} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}
      <Tabs value={tab} onValueChange={(v) => changeTab(String(v))}>
        <TabsList variant="line" className="w-full justify-start rounded-none border-b px-0">
          <TabsTrigger value="requests" className="flex-none px-3">
            {t('tabs.requests')}
          </TabsTrigger>
          <TabsTrigger value="settings" className="flex-none px-3">
            {t('tabs.settings')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="pt-4">
          <QuoteRequestsList token={token} />
        </TabsContent>

        <TabsContent value="settings" className="pt-4">
          <QuoteSettingsPanel app={app} token={token} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
