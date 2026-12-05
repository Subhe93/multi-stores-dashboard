// Shared types for the builder UI. Mirror of the storefront's SectionInstance,
// plus dashboard-only state shape (which locale is being edited, etc.).

import type { BuilderPageType } from '@/lib/sectionAvailability';

export type { BuilderPageType };

export interface SectionInstance {
  id: string;
  section_key: string;
  settings: Record<string, unknown>;
  // Scoped to siblings (same parent_id).
  sort_order: number;
  // Parent layout container (layout-row / layout-column / layout-grid).
  // Absent or null = root of the page. See lib/sectionTree.ts.
  parent_id?: string | null;
  is_hidden?: boolean;
  // Server returns rows; we collapse into a map on load for easier editing.
  translations: { locale: string; content: Record<string, unknown> }[];
}

export interface BuilderPage {
  id: string;
  type: BuilderPageType;
  slug: string | null;
  static_kind: string | null;
  status: 'DRAFT' | 'PUBLISHED';
  /** Set once the page was published (the storefront serves that version). */
  published_version_id?: string | null;
  seo: Record<string, unknown>;
  translations: PageTranslationRow[];
  /**
   * M180: the product a PRODUCT_CONTENT page belongs to (GET /v2/pages/:id).
   * Absent on every other page type.
   */
  product?: BuilderPageProduct | null;
}

/** Owner of a PRODUCT_CONTENT page, as the API returns it. */
export interface BuilderPageProduct {
  kind: 'product' | 'custom_product';
  id: string;
  /** Storefront slug in the store's primary locale (else the first one). */
  slug: string | null;
  titles: { locale: string; title: string }[];
}

export interface PageTranslationRow {
  locale: string;
  title?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
}

export type DevicePreset = 'mobile' | 'tablet' | 'desktop';

export const DEVICE_WIDTHS: Record<DevicePreset, number> = {
  mobile: 390,
  tablet: 768,
  desktop: 1280,
};
