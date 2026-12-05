// Builder rules of a product's own content page (page type PRODUCT_CONTENT,
// M180): what the page is called, where "back" leads, which presets fit.
// Pure (only the shared product-content module is imported) so the node test
// runner can load it. The section palette rule lives in sectionAvailability.ts
// and the inspector rule (no H1) in inspectorFields.ts.

import {
  PRODUCT_CONTENT_PAGE_TYPE,
  PRODUCT_CONTENT_SLOT_KEY,
  isProductContentSectionAllowed,
} from '@multi-stores/core/product-content';

/** Owner of a content page, as `GET /v2/pages/:id` returns it (`product`). */
export interface ContentPageProduct {
  kind: 'product' | 'custom_product';
  id: string;
  slug: string | null;
  titles: { locale: string; title: string }[];
}

export function isProductContentPage(pageType: string | null | undefined): boolean {
  return (pageType || '').toUpperCase() === PRODUCT_CONTENT_PAGE_TYPE;
}

/** The slot section of the product template (never offered inside a container). */
export function isProductContentSlot(sectionKey: string | null | undefined): boolean {
  return sectionKey === PRODUCT_CONTENT_SLOT_KEY;
}

/** Reads the `product` block of a page payload; null for anything malformed. */
export function readContentPageProduct(value: unknown): ContentPageProduct | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const kind = raw.kind === 'custom_product' ? 'custom_product' : raw.kind === 'product' ? 'product' : null;
  if (!kind) return null;
  const titles = Array.isArray(raw.titles)
    ? raw.titles
        .filter((row): row is { locale: string; title: string } => {
          const r = row as { locale?: unknown; title?: unknown } | null;
          return !!r && typeof r.locale === 'string' && typeof r.title === 'string';
        })
        .map((row) => ({ locale: row.locale, title: row.title }))
    : [];
  return { kind, id: raw.id, slug: typeof raw.slug === 'string' && raw.slug ? raw.slug : null, titles };
}

/**
 * The product name shown as the builder title: the edited content locale,
 * else the store's primary locale, else the first title that is not blank.
 * Empty when the product has no usable title (the caller shows the page-type
 * label then).
 */
export function contentPageTitle(
  product: ContentPageProduct | null | undefined,
  activeLocale: string,
  primaryLocale: string,
): string {
  if (!product) return '';
  const filled = product.titles.filter((row) => row.title.trim().length > 0);
  const pick = (locale: string) => filled.find((row) => row.locale.toLowerCase() === locale.toLowerCase());
  return (pick(activeLocale) ?? pick(primaryLocale) ?? filled[0])?.title.trim() ?? '';
}

/** Anchor of the content card on the product form. */
export const PRODUCT_CONTENT_CARD_ANCHOR = 'product-page-content';

/**
 * Where the builder's back arrow leads on a content page: the owning
 * product's form, at the content card. Null when there is no own product to
 * go back to (the caller keeps the browser's "back").
 */
export function contentPageBackHref(product: ContentPageProduct | null | undefined): string | null {
  if (!product || product.kind !== 'product') return null;
  return `/creator/products/own/${encodeURIComponent(product.id)}#${PRODUCT_CONTENT_CARD_ANCHOR}`;
}

/** Builder URL of a content page. */
export function contentBuilderHref(pageId: string): string {
  return `/builder/${encodeURIComponent(pageId)}`;
}

/**
 * A preset fits a content page when every one of its sections is an allowed
 * section at the page root (the API refuses anything else on this page type).
 */
export function presetFitsProductContent(preset: {
  sections: readonly { section_key: string; children?: readonly unknown[] }[];
}): boolean {
  return (
    preset.sections.length > 0 &&
    preset.sections.every(
      (s) => isProductContentSectionAllowed(s.section_key) && !(s.children && s.children.length > 0),
    )
  );
}
