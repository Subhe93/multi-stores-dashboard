'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  AlertCircle,
  ArrowUpRight,
  AtSign,
  Blocks,
  Building2,
  Download,
  FileText,
  FlaskConical,
  Globe,
  Handshake,
  LayoutList,
  LayoutTemplate,
  ListChecks,
  MessageSquareQuote,
  Newspaper,
  PenLine,
  PenTool,
  RefreshCw,
  Rss,
  Search,
  Star,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { sanitizeStoreApps, setCachedStoreApps } from '@/lib/useStoreApps';
import { STORE_APP_HREFS, isHiddenApp, type MyStoreAppView, type StoreAppKey } from '@/lib/storeApps.registry';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SmartSearchIndexStatus } from '@/components/smart-search/SmartSearchIndexStatus';
import { listAffiliates } from '@/lib/affiliates.api';

const APP_ICONS: Record<StoreAppKey, LucideIcon> = {
  markets: Globe,
  b2b: Building2,
  invoices: FileText,
  importer: Download,
  personalization: PenLine,
  production: ListChecks,
  designer: PenTool,
  feeds: Rss,
  zoho_mail: AtSign,
  product_layout: LayoutTemplate,
  reviews: Star,
  product_content: LayoutList,
  ab_testing: FlaskConical,
  supplier_sync: RefreshCw,
  catalog_quote: MessageSquareQuote,
  blog: Newspaper,
  smart_search: Search,
  affiliates: Handshake,
};

// Apps that stop the store from taking orders: switching one on asks first
// (texts under creator.apps.items.<key>.confirm*).
const CONFIRM_ENABLE_APPS: ReadonlySet<StoreAppKey> = new Set<StoreAppKey>(['catalog_quote']);

/**
 * Store-app catalog: one card per app with its enable switch. Settings live
 * on each app's own page, reached through "Open settings" once enabled.
 */
export default function CreatorAppsPage() {
  const t = useTranslations('creator.apps');
  // Root translator so API error codes can be resolved under `errors.<code>`.
  const tRoot = useTranslations();
  const { token } = useAuth();

  const [apps, setApps] = useState<MyStoreAppView[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Key of the app whose PUT is in flight (one at a time keeps the optimistic
  // revert simple).
  const [saving, setSaving] = useState<StoreAppKey | null>(null);
  // Error shown under the card that failed; cleared on the next toggle.
  const [errors, setErrors] = useState<Partial<Record<StoreAppKey, string>>>({});
  // App waiting for the owner's "yes" before it is switched on.
  const [confirmEnable, setConfirmEnable] = useState<MyStoreAppView | null>(null);
  // Affiliates app with unpaid balances, waiting for the owner's "yes" before it is switched off.
  const [confirmDisable, setConfirmDisable] = useState<MyStoreAppView | null>(null);

  const describeError = useCallback(
    (err: unknown): string => {
      if (err instanceof ApiError && err.code && tRoot.has(`errors.${err.code}`)) return tRoot(`errors.${err.code}`);
      if (err instanceof Error && err.message) return err.message;
      return t('saveFailed');
    },
    [t, tRoot],
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api<MyStoreAppView[]>('/stores/my/apps', { token })
      .then((list) => {
        if (cancelled) return;
        const next = sanitizeStoreApps(list) ?? [];
        setApps(next);
        setCachedStoreApps(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // Resolved inline so the effect only depends on the token.
        if (err instanceof ApiError && err.code && tRoot.has(`errors.${err.code}`)) setLoadError(tRoot(`errors.${err.code}`));
        else if (err instanceof Error && err.message) setLoadError(err.message);
        else setLoadError(t('saveFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- translators are stable for the mounted locale
  }, [token]);

  const handleToggle = async (app: MyStoreAppView, next: boolean) => {
    if (!token || !apps || saving) return;
    if (next && !app.can_enable) return;
    setSaving(app.key);
    setErrors((prev) => ({ ...prev, [app.key]: undefined }));
    // Optimistic update — revert on failure.
    const previous = apps;
    setApps(previous.map((a) => (a.key === app.key ? { ...a, enabled: next } : a)));
    try {
      // The API returns the full refreshed list: sibling rows' can_enable /
      // blocked_reason change when one app toggles (e.g. markets → importer).
      const result = await api<MyStoreAppView[]>(`/stores/my/apps/${app.key}`, {
        method: 'PUT',
        token,
        body: JSON.stringify({ enabled: next }),
      });
      const refreshed = sanitizeStoreApps(result) ?? previous;
      setApps(refreshed);
      setCachedStoreApps(refreshed);
    } catch (err) {
      setApps(previous);
      setErrors((prev) => ({ ...prev, [app.key]: describeError(err) }));
    } finally {
      setSaving(null);
    }
  };

  const appName = (key: StoreAppKey) => t(`items.${key}.name`);

  // An app in CONFIRM_ENABLE_APPS asks before it is switched on; every other
  // toggle goes straight through as before.
  // Switching the affiliates app off while balances are unpaid warns first;
  // the data stays reachable, but no new commissions are earned.
  const confirmAffiliatesOff = async (app: MyStoreAppView) => {
    if (!token) return;
    let unpaid = false;
    try {
      unpaid = (await listAffiliates(token)).has_unpaid_balance;
    } catch {
      unpaid = false;
    }
    if (unpaid) setConfirmDisable(app);
    else void handleToggle(app, false);
  };

  const requestToggle = (app: MyStoreAppView, next: boolean) => {
    if (!next && app.key === 'affiliates') {
      void confirmAffiliatesOff(app);
      return;
    }
    if (next && CONFIRM_ENABLE_APPS.has(app.key)) setConfirmEnable(app);
    else void handleToggle(app, next);
  };

  // The API returns every registry key; only apps the admin made available
  // (and that are not hidden as unfinished) are shown to the creator.
  const visibleApps = (apps ?? []).filter((a) => a.available && !isHiddenApp(a.key));

  const blockedText = (app: MyStoreAppView): string | null => {
    if (app.can_enable || app.enabled) return null;
    if (app.blocked_reason === 'REQUIRES_INDEPENDENT') return t('blockedRequiresIndependent');
    if (app.blocked_reason === 'DEPENDENCY_MISSING') {
      return t('blockedDependencyMissing', { apps: app.depends_on.map(appName).join(', ') });
    }
    return null;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Card key={i} className="shadow-none">
              <CardHeader className="pb-3">
                <Skeleton className="h-4 w-32" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-5 w-9 rounded-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : loadError ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : visibleApps.length === 0 ? (
        <Card className="shadow-none">
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Blocks className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t('empty')}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleApps.map((app) => {
            const isSaving = saving === app.key;
            const blocked = blockedText(app);
            // Switching off is always allowed; switching on needs can_enable.
            const disabled = isSaving || saving !== null || (!app.enabled && !app.can_enable);
            const error = errors[app.key];
            const Icon = APP_ICONS[app.key];
            const href = STORE_APP_HREFS[app.key];
            return (
              <Card key={app.key} className="shadow-none">
                <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3 space-y-0">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-white">
                      <Icon className="size-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <CardTitle className="text-sm font-semibold">{appName(app.key)}</CardTitle>
                      <p className="text-xs text-muted-foreground">{t(`items.${app.key}.description`)}</p>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={app.enabled}
                    disabled={disabled}
                    onChange={(next) => requestToggle(app, next)}
                    label={appName(app.key)}
                  />
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {app.enabled ? (
                      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                        {t('enabled')}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] bg-zinc-50 text-zinc-600 border-zinc-200">
                        {t('disabled')}
                      </Badge>
                    )}
                    {app.requires_independent && (
                      <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">
                        {t('requiresIndependent')}
                      </Badge>
                    )}
                    {app.depends_on.length > 0 && (
                      <Badge variant="outline" className="text-[10px] bg-sky-50 text-sky-700 border-sky-200">
                        {t('dependsOn', { apps: app.depends_on.map(appName).join(', ') })}
                      </Badge>
                    )}
                  </div>
                  {blocked && <p className="text-[11px] text-amber-700">{blocked}</p>}
                  {error && <p className="text-[11px] text-red-600">{error}</p>}
                  {/* No settings page: the index status and rebuild live on the card. */}
                  {app.enabled && app.key === 'smart_search' && token && !isSaving && <SmartSearchIndexStatus token={token} settings={app.settings} />}
                  {app.enabled && href && (
                    <div className="flex justify-end border-t pt-3">
                      <Link href={href} className={buttonVariants({ size: 'sm' })}>
                        {t('openSettings')}
                        <ArrowUpRight className="rtl:-scale-x-100" />
                      </Link>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {confirmDisable && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirmDisable(null);
          }}
          title={t('items.affiliates.confirmDisableTitle')}
          description={t('items.affiliates.confirmDisableBody')}
          confirmLabel={t('items.affiliates.confirmDisableAction')}
          destructive
          onConfirm={() => {
            const app = confirmDisable;
            setConfirmDisable(null);
            void handleToggle(app, false);
          }}
        />
      )}
      {confirmEnable && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirmEnable(null);
          }}
          title={t(`items.${confirmEnable.key}.confirmTitle`)}
          description={t(`items.${confirmEnable.key}.confirmBody`)}
          confirmLabel={t(`items.${confirmEnable.key}.confirmAction`)}
          onConfirm={() => {
            const app = confirmEnable;
            setConfirmEnable(null);
            void handleToggle(app, true);
          }}
        />
      )}
    </div>
  );
}
