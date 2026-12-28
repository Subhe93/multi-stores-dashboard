'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { UnverifiedBanner, VerifyEmailDialog } from '@/components/auth/UnverifiedBanner';
import { useMyStore } from '@/lib/useMyStore';
import type { NavItem, ShellNav } from '@/components/layout/nav-types';
import { StoreLinkButton } from '@/components/creator/StoreLinkButton';
import { StorefrontEditHandoff } from '@/components/creator/StorefrontEditHandoff';
import { MediaLibraryHost } from '@/components/media/MediaLibraryHost';
import { useAuth } from '@/lib/auth';
import { usePlatformName } from '@/lib/usePlatformName';
import { useStoreType } from '@/lib/useStoreType';
import { isAppEnabled, useStoreApps } from '@/lib/useStoreApps';
import { useImporterHistory } from '@/lib/useImporterHistory';
import { useReviewsPendingCount } from '@/lib/useReviewsPendingCount';
import { pendingBadge } from '@/lib/reviews';
import { supplierSyncVisible } from '@/lib/supplierSync';
import { quoteNewBadge, quoteRequestsVisible } from '@/lib/quoteRequests';
import { useQuoteRequestsNewCount } from '@/lib/useQuoteRequestsNewCount';
import { blogNavVisible } from '@/lib/blog';
import { affiliatesNavVisible } from '@/lib/affiliates';
import { useTranslations } from 'next-intl';
import {
  Home,
  Store,
  Package,
  ClipboardList,
  Tag,
  Landmark,
  FileText,
  Settings,
  Truck,
  Mail,
  Blocks,
  Globe,
  Building2,
  PenLine,
  ListChecks,
  Import,
  PenTool,
  Rss,
  AtSign,
  Users,
  Star,
  FlaskConical,
  RefreshCw,
  MessageSquareQuote,
  Newspaper,
  Handshake,
} from 'lucide-react';

export default function CreatorLayout({ children }: { children: React.ReactNode }) {
  const { user, token, logout } = useAuth();
  const platformName = usePlatformName();
  const t = useTranslations('nav');
  const pathname = usePathname();
  const router = useRouter();
  // Store-required redirect: without a store every creator route leads to
  // the onboarding page, and the sidebar stays hidden until it exists.
  const { missing: storeMissing } = useMyStore();
  const onboarding = pathname === '/creator/onboarding';
  useEffect(() => {
    if (storeMissing && !onboarding) router.replace('/creator/onboarding');
  }, [storeMissing, onboarding, router]);
  // Independent stores sell only their own products, so marketplace-only
  // entries (provider catalog, imported products) are hidden from the nav.
  const { storeType } = useStoreType();
  const isIndependent = storeType === 'INDEPENDENT';
  // Store apps gate their own nav entries (markets only while enabled).
  const { apps } = useStoreApps();
  const marketsEnabled = isAppEnabled(apps, 'markets');
  const b2bEnabled = isAppEnabled(apps, 'b2b');
  const personalizationEnabled = isAppEnabled(apps, 'personalization');
  const productionEnabled = isAppEnabled(apps, 'production');
  const feedsEnabled = isAppEnabled(apps, 'feeds');
  const zohoMailEnabled = isAppEnabled(apps, 'zoho_mail');
  // Invoices stay reachable (read-only) while the app is merely available,
  // so issued documents remain accessible after it is switched off (L1).
  const invoicesVisible =
    isAppEnabled(apps, 'invoices') || !!apps?.some((a) => a.key === 'invoices' && a.available);
  // Importer: shown while available or enabled (the page explains how to turn it on).
  const importerOffered =
    isAppEnabled(apps, 'importer') || !!apps?.some((a) => a.key === 'importer' && a.available);
  // Also kept while the store has import runs or redirects (read-only page).
  const importerHistory = useImporterHistory(token, user?.id, !!apps && !importerOffered);
  const importerVisible = importerOffered || importerHistory;
  // Designer: shown while available or enabled (the page explains how to turn it on).
  const designerVisible =
    isAppEnabled(apps, 'designer') || !!apps?.some((a) => a.key === 'designer' && a.available);

  // Reviews (M171): shown while available or enabled, so existing reviews stay
  // moderatable after the app is switched off. The badge counts pending reviews.
  const reviewsVisible =
    isAppEnabled(apps, 'reviews') || !!apps?.some((a) => a.key === 'reviews' && a.available);
  const reviewsPending = useReviewsPendingCount(token, reviewsVisible);
  // A/B experiments (M181, M181b): authoring for the owner of an independent
  // store, read-only for a marketplace store; shown while available or
  // enabled, so past results stay readable after the app is switched off.
  const abTestingVisible =
    isAppEnabled(apps, 'ab_testing') || !!apps?.some((a) => a.key === 'ab_testing' && a.available);
  // Supplier catalog (Namez Business): only for an independent store whose
  // app is available AND switched on. False for every other store, so their
  // menu is unchanged.
  const supplierSyncShown = supplierSyncVisible(apps, storeType);
  // Quote requests (Namez Business): only while the catalog_quote app is
  // available AND switched on. False for every other store: no menu item and
  // no request for the badge count.
  const quoteRequestsShown = quoteRequestsVisible(apps);
  const quoteRequestsNew = useQuoteRequestsNewCount(token, quoteRequestsShown);
  // Blog (M184): shown while available or enabled, so existing posts stay
  // listable and deletable after the app is switched off (reviews rule).
  const blogVisible = blogNavVisible(apps);
  // Affiliates: shown while available or enabled, so balances, payouts and
  // adjustments stay reachable after the app is switched off (reviews rule).
  const affiliatesVisible = affiliatesNavVisible(apps);

  // Products section: the parent links to the store's own product list.
  // Marketplace-only entries are hidden for independent stores, which get
  // their own-products list instead.
  const productsItem: NavItem = isIndependent
    ? {
        label: t('products'),
        href: '/creator/products/own',
        icon: <Package className="w-4 h-4" />,
        children: [
          { label: t('addProduct'), href: '/creator/products/own/new' },
          { label: t('collections'), href: '/creator/categories' },
          { label: t('bundles'), href: '/creator/bundles' },
        ],
      }
    : {
        label: t('products'),
        href: '/creator/custom-products',
        icon: <Package className="w-4 h-4" />,
        children: [
          { label: t('exploreProviderProducts'), href: '/creator/products/browse' },
          { label: t('addProduct'), href: '/creator/products/own/new' },
          { label: t('collections'), href: '/creator/categories' },
          { label: t('bundles'), href: '/creator/bundles' },
        ],
      };

  // Store apps, Shopify style: every app page lives in the Apps group.
  const appItems: NavItem[] = [
    // Optional store apps the admin made available; the creator switches
    // them on here and each enabled app gets its own page.
    { label: t('manageApps'), href: '/creator/apps', icon: <Blocks className="w-4 h-4" /> },
    // Markets app: per-country domains, currencies and locales.
    ...(marketsEnabled
      ? [{ label: t('markets'), href: '/creator/markets', icon: <Globe className="w-4 h-4" /> }]
      : []),
    // Production app: per-order production queue and checklist settings.
    ...(productionEnabled
      ? [{ label: t('production'), href: '/creator/production', icon: <ListChecks className="w-4 h-4" /> }]
      : []),
    // Invoices app: issued invoices/credit notes, backlog, seller profile.
    ...(invoicesVisible
      ? [{ label: t('invoices'), href: '/creator/invoices', icon: <FileText className="w-4 h-4" /> }]
      : []),
    // Personalization app: settings, presets and the field library.
    ...(personalizationEnabled
      ? [{ label: t('personalization'), href: '/creator/personalization', icon: <PenLine className="w-4 h-4" /> }]
      : []),
    // Designer app: design templates, fonts, print queue and settings.
    ...(designerVisible
      ? [{ label: t('designer'), href: '/creator/designer', icon: <PenTool className="w-4 h-4" /> }]
      : []),
    // Importer app: WooCommerce sources, import runs and redirects.
    ...(importerVisible
      ? [{ label: t('importer'), href: '/creator/importer', icon: <Import className="w-4 h-4" /> }]
      : []),
    // B2B app: business-buyer settings, reverse charge, EC sales list.
    ...(b2bEnabled
      ? [{ label: t('b2b'), href: '/creator/b2b', icon: <Building2 className="w-4 h-4" /> }]
      : []),
    // Feeds app: Google Merchant / Meta catalog feed URLs and settings.
    ...(feedsEnabled
      ? [{ label: t('feeds'), href: '/creator/feeds', icon: <Rss className="w-4 h-4" /> }]
      : []),
    // Reviews app: moderation list; the badge is hidden at 0.
    ...(reviewsVisible
      ? [{
          label: t('productReviews'),
          href: '/creator/reviews',
          icon: <Star className="w-4 h-4" />,
          badge: pendingBadge(reviewsPending),
        }]
      : []),
    // A/B experiments app: the owner's experiments list.
    ...(abTestingVisible
      ? [{ label: t('abTesting'), href: '/creator/ab-testing', icon: <FlaskConical className="w-4 h-4" /> }]
      : []),
    // Supplier catalog app: supplier login, dry runs and their reports.
    ...(supplierSyncShown
      ? [{ label: t('supplierSync'), href: '/creator/supplier-sync', icon: <RefreshCw className="w-4 h-4" /> }]
      : []),
    // Quote requests app: requests sent from the catalog store; the badge is hidden at 0.
    ...(quoteRequestsShown
      ? [{
          label: t('quoteRequests'),
          href: '/creator/quote-requests',
          icon: <MessageSquareQuote className="w-4 h-4" />,
          badge: quoteNewBadge(quoteRequestsNew),
        }]
      : []),
    // Blog app: posts, categories, tags and the blog settings.
    ...(blogVisible
      ? [{
          label: t('blog'),
          href: '/creator/blog',
          icon: <Newspaper className="w-4 h-4" />,
          children: [
            { label: t('blogCategories'), href: '/creator/blog/categories' },
            { label: t('blogTags'), href: '/creator/blog/tags' },
            // M186: blog authors (author pages + post bylines).
            { label: t('blogAuthors'), href: '/creator/blog/authors' },
          ],
        }]
      : []),
    // Affiliates app: affiliates, commission lines, payouts and settings.
    ...(affiliatesVisible
      ? [{ label: t('affiliates'), href: '/creator/affiliates', icon: <Handshake className="w-4 h-4" /> }]
      : []),
    // Zoho Mail app: send the store's emails from its own Zoho mailbox.
    ...(zohoMailEnabled
      ? [{ label: t('zohoMail'), href: '/creator/zoho-mail', icon: <AtSign className="w-4 h-4" /> }]
      : []),
  ];

  const nav: ShellNav = {
    groups: [
      {
        id: 'main',
        items: [
          { label: t('home'), href: '/creator', icon: <Home className="w-4 h-4" />, exact: true },
          { label: t('orders'), href: '/creator/orders', icon: <ClipboardList className="w-4 h-4" /> },
          { label: t('customers'), href: '/creator/customers', icon: <Users className="w-4 h-4" /> },
          productsItem,
          { label: t('discounts'), href: '/creator/promotions', icon: <Tag className="w-4 h-4" /> },
          {
            label: t('finances'),
            href: '/creator/earnings',
            icon: <Landmark className="w-4 h-4" />,
            children: [{ label: t('taxes'), href: '/creator/taxes' }],
          },
          {
            label: t('onlineStore'),
            href: '/creator/store',
            icon: <Store className="w-4 h-4" />,
            children: [
              { label: t('themes'), href: '/creator/themes' },
              { label: t('templates'), href: '/creator/templates' },
              { label: t('pages'), href: '/creator/pages' },
              { label: t('legalPages'), href: '/creator/legal' },
              { label: t('redirects'), href: '/creator/redirects' },
              { label: t('menus'), href: '/creator/menus' },
              { label: t('landingPages'), href: '/creator/landing-pages' },
              { label: t('translations'), href: '/creator/translations' },
            ],
          },
          { label: t('shipping'), href: '/creator/shipping', icon: <Truck className="w-4 h-4" /> },
          // Every store type: order notifications address + delivery log. The
          // own-sender and template sections inside are independent-only.
          { label: t('email'), href: '/creator/email', icon: <Mail className="w-4 h-4" /> },
        ],
      },
      { id: 'apps', title: t('appsGroup'), items: appItems },
    ],
    footerItems: [
      { label: t('settings'), href: '/creator/settings', icon: <Settings className="w-4 h-4" /> },
    ],
  };

  return (
    <ProtectedRoute allowedRoles={['CREATOR']}>
      <AppShell
        nav={nav}
        user={{
          label: user?.creator?.display_name || user?.email || 'Creator',
          email: user?.email,
          role: 'CREATOR',
          roleLabel: t('creatorDashboard'),
        }}
        brandTitle={platformName}
        onLogout={logout}
        headerExtras={storeMissing ? undefined : <StoreLinkButton />}
        hideNav={storeMissing || onboarding}
      >
        {/* Storefront links open with the owner edit-button hand-off. */}
        <StorefrontEditHandoff />
        <UnverifiedBanner />
        <VerifyEmailDialog />
        {/* Media library dialog (M179); opened by pickMedia from any creator page. */}
        <MediaLibraryHost />
        {storeMissing && !onboarding ? null : children}
      </AppShell>
    </ProtectedRoute>
  );
}
