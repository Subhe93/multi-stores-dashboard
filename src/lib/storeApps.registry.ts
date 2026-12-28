// Mirror of multi-stores-shared/src/constants/store-apps.ts — keep in sync.
//
// Static registry of the optional "Store Apps" a store can switch on. The API
// holds the source of truth for availability/enabled state; this file only
// describes each app so the dashboard can render names, badges and
// dependency hints without an extra request.

export const STORE_APP_KEYS = ['markets', 'b2b', 'invoices', 'importer', 'personalization', 'production', 'designer', 'feeds', 'zoho_mail', 'product_layout', 'reviews', 'product_content', 'ab_testing', 'supplier_sync', 'catalog_quote', 'blog', 'smart_search', 'affiliates'] as const;

export type StoreAppKey = (typeof STORE_APP_KEYS)[number];

export interface StoreAppDefinition {
  key: StoreAppKey;
  // i18n keys under `creator.apps.items.<key>` (same strings the API returns
  // as name_key / description_key).
  nameKey: string;
  descriptionKey: string;
  // Only INDEPENDENT stores may enable the app.
  requiresIndependent: boolean;
  // Apps that must be enabled before this one can be switched on.
  dependsOn: StoreAppKey[];
}

export const STORE_APPS: Record<StoreAppKey, StoreAppDefinition> = {
  markets: {
    key: 'markets',
    nameKey: 'creator.apps.items.markets.name',
    descriptionKey: 'creator.apps.items.markets.description',
    requiresIndependent: true,
    dependsOn: [],
  },
  b2b: {
    key: 'b2b',
    nameKey: 'creator.apps.items.b2b.name',
    descriptionKey: 'creator.apps.items.b2b.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  invoices: {
    key: 'invoices',
    nameKey: 'creator.apps.items.invoices.name',
    descriptionKey: 'creator.apps.items.invoices.description',
    requiresIndependent: true,
    dependsOn: [],
  },
  importer: {
    key: 'importer',
    nameKey: 'creator.apps.items.importer.name',
    descriptionKey: 'creator.apps.items.importer.description',
    requiresIndependent: true,
    dependsOn: ['markets'],
  },
  personalization: {
    key: 'personalization',
    nameKey: 'creator.apps.items.personalization.name',
    descriptionKey: 'creator.apps.items.personalization.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  production: {
    key: 'production',
    nameKey: 'creator.apps.items.production.name',
    descriptionKey: 'creator.apps.items.production.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  designer: {
    key: 'designer',
    nameKey: 'creator.apps.items.designer.name',
    descriptionKey: 'creator.apps.items.designer.description',
    requiresIndependent: true,
    dependsOn: [],
  },
  feeds: {
    key: 'feeds',
    nameKey: 'creator.apps.items.feeds.name',
    descriptionKey: 'creator.apps.items.feeds.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  zoho_mail: {
    key: 'zoho_mail',
    nameKey: 'creator.apps.items.zoho_mail.name',
    descriptionKey: 'creator.apps.items.zoho_mail.description',
    requiresIndependent: true,
    dependsOn: [],
  },
  // Beta: product template built from separate blocks inside Row / Column /
  // Grid containers. Gates the builder only (BuilderLayout layoutContainers).
  product_layout: {
    key: 'product_layout',
    nameKey: 'creator.apps.items.product_layout.name',
    descriptionKey: 'creator.apps.items.product_layout.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  // M171: verified-buyer product reviews, moderated on /creator/reviews.
  reviews: {
    key: 'reviews',
    nameKey: 'creator.apps.items.reviews.name',
    descriptionKey: 'creator.apps.items.reviews.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  // M180: per-product page content built in the page builder and rendered
  // inside the product template. Switching it off hides published content on
  // the storefront; the content itself is kept.
  product_content: {
    key: 'product_content',
    nameKey: 'creator.apps.items.product_content.name',
    descriptionKey: 'creator.apps.items.product_content.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  // M181: A/B experiments on product pages. Unavailable and off by default.
  // The platform admin writes experiments for any store (/admin/ab-testing).
  // M181b: the owner of an independent store writes the own ones alone
  // (/creator/ab-testing); the owner of a marketplace store gets a read-only
  // list and results page with a Stop button.
  ab_testing: {
    key: 'ab_testing',
    nameKey: 'creator.apps.items.ab_testing.name',
    descriptionKey: 'creator.apps.items.ab_testing.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  // Namez Business: supplier catalog sync (listing index of a synced
  // catalog in this version). Independent-only. Unavailable and off by
  // default: the admin makes it available per store. Phase 1 screen:
  // /creator/supplier-sync (supplier login, dry run, dry-run report).
  supplier_sync: {
    key: 'supplier_sync',
    nameKey: 'creator.apps.items.supplier_sync.name',
    descriptionKey: 'creator.apps.items.supplier_sync.description',
    requiresIndependent: true,
    dependsOn: [],
  },
  // Namez Business phase 6: catalog mode with quote requests. The store shows
  // products and prices but takes no orders; visitors send a quote request.
  // Independent-only. Unavailable and off by default. Screens:
  // /creator/quote-requests (request list, request detail, settings).
  catalog_quote: {
    key: 'catalog_quote',
    nameKey: 'creator.apps.items.catalog_quote.name',
    descriptionKey: 'creator.apps.items.catalog_quote.description',
    requiresIndependent: true,
    dependsOn: [],
  },
  // M184: store blog with posts per locale, categories, tags, related
  // products and the latest-posts section. Any store type. Unavailable and
  // off by default. Screens: /creator/blog (posts and settings),
  // /creator/blog/categories, /creator/blog/tags.
  blog: {
    key: 'blog',
    nameKey: 'creator.apps.items.blog.name',
    descriptionKey: 'creator.apps.items.blog.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  // Smart search (plans/smart-search): storefront product search from a
  // per-store index with typo tolerance and relevance order. Any store type.
  // Unavailable and off by default.
  smart_search: {
    key: 'smart_search',
    nameKey: 'creator.apps.items.smart_search.name',
    descriptionKey: 'creator.apps.items.smart_search.description',
    requiresIndependent: false,
    dependsOn: [],
  },
  // Affiliates (plans/affiliate/PHASE1-PLAN.md): coupons linked to customer
  // accounts, commissions, manual payouts. Independent-only. Unavailable and
  // off by default. Screen: /creator/affiliates (affiliates, commissions,
  // payouts and the settings card).
  affiliates: {
    key: 'affiliates',
    nameKey: 'creator.apps.items.affiliates.name',
    descriptionKey: 'creator.apps.items.affiliates.description',
    requiresIndependent: true,
    dependsOn: [],
  },
};

// Apps not built yet: kept in the registry (the API still returns them) but
// hidden from every dashboard surface (creator catalog, admin pages). Empty
// since M4.4 (the importer is visible; admins still make it available per store).
export const HIDDEN_APPS: readonly StoreAppKey[] = [];

export function isHiddenApp(key: StoreAppKey): boolean {
  return HIDDEN_APPS.includes(key);
}

// Registry keys the dashboard renders (registry order, hidden apps removed).
export const VISIBLE_STORE_APP_KEYS: readonly StoreAppKey[] = STORE_APP_KEYS.filter((key) => !isHiddenApp(key));

// Dashboard page holding each app's own settings ("Open settings" target).
export const STORE_APP_HREFS: Record<StoreAppKey, string | null> = {
  markets: '/creator/markets',
  b2b: '/creator/b2b',
  invoices: '/creator/invoices?tab=settings',
  importer: '/creator/importer',
  personalization: '/creator/personalization',
  production: '/creator/production?tab=settings',
  designer: '/creator/designer?tab=settings',
  feeds: '/creator/feeds',
  zoho_mail: '/creator/zoho-mail',
  // No settings page; the containers and blocks appear in the theme builder.
  product_layout: null,
  // Moderation list plus the auto-publish setting.
  reviews: '/creator/reviews',
  // No settings page; the content is built from each product's own form.
  product_content: null,
  // Read-only list and results of the store's experiments.
  ab_testing: '/creator/ab-testing',
  // Supplier login, catalog settings and dry runs.
  supplier_sync: '/creator/supplier-sync',
  // Request form options, number prefix, mail texts and the payment warning.
  catalog_quote: '/creator/quote-requests?tab=settings',
  // Post list with the blog settings card under it.
  blog: '/creator/blog',
  // No settings page; index status and rebuild sit on the app card.
  smart_search: null,
  // Affiliates, commissions, payouts and the settings card.
  affiliates: '/creator/affiliates',
};

export function isStoreAppKey(value: unknown): value is StoreAppKey {
  return typeof value === 'string' && (STORE_APP_KEYS as readonly string[]).includes(value);
}

// ─── API view shapes ─────────────────────────────────────────────────────────

export type StoreAppBlockedReason = 'NOT_AVAILABLE' | 'REQUIRES_INDEPENDENT' | 'DEPENDENCY_MISSING';

/**
 * Creator view: GET /stores/my/apps returns every registry key. Apps the admin
 * has not made available come back with `available: false`,
 * `can_enable: false` and `blocked_reason: 'NOT_AVAILABLE'`.
 * `enabled` is already the effective value (available && enabled).
 */
export interface MyStoreAppView {
  key: StoreAppKey;
  name_key: string;
  description_key: string;
  available: boolean;
  enabled: boolean;
  settings: Record<string, unknown>;
  enabled_at: string | null;
  requires_independent: boolean;
  depends_on: StoreAppKey[];
  can_enable: boolean;
  blocked_reason: StoreAppBlockedReason | null;
}

/**
 * Admin view: GET /stores/by-creator/:creatorId/apps (every registry key).
 * `enabled` is the raw creator toggle, so a row can be available=false and
 * enabled=true at the same time.
 */
export interface AdminStoreAppView {
  key: StoreAppKey;
  name_key: string;
  description_key: string;
  available: boolean;
  enabled: boolean;
  requires_independent: boolean;
  depends_on: StoreAppKey[];
}
