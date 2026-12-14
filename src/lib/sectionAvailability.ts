// Which sections the builder's "Add section" palette offers for a page type.
// Pure (only the shared product-content list is imported) so the node test
// runner can load it.

import { isProductContentSectionAllowed } from '@multi-stores/core/product-content';

export type BuilderPageType =
  | 'HOME'
  | 'STATIC'
  | 'LANDING'
  | 'PRODUCT_TEMPLATE'
  | 'CATALOG_TEMPLATE'
  | 'COLLECTION_TEMPLATE'
  // M180: the content page owned by one product.
  | 'PRODUCT_CONTENT'
  | 'HEADER'
  | 'FOOTER'
  // M185: the builder templates of the blog pages (store app `blog`).
  | 'BLOG_INDEX_TEMPLATE'
  | 'BLOG_POST_TEMPLATE'
  | 'BLOG_CATEGORY_TEMPLATE'
  | 'BLOG_TAG_TEMPLATE'
  // M186: author archive template.
  | 'BLOG_AUTHOR_TEMPLATE';

/** The availability-related part of a section schema. */
export interface SectionAvailability {
  /** Section key. Needed on PRODUCT_CONTENT, whose palette is an allow-list of keys. */
  id?: string;
  pageTypes?: readonly BuilderPageType[];
  chrome?: boolean;
  /** Feature gate: hidden unless the caller enables it (see AvailabilityOptions). */
  gate?: 'layout-containers';
}

export interface AvailabilityOptions {
  /**
   * Offer the nested layout containers (layout-row / -column / -grid). Off by
   * default so the palette stays as before until the tree builder and the
   * per-store flag are wired in.
   */
  layoutContainers?: boolean;
}

function isChromePageType(pageType: BuilderPageType): boolean {
  return pageType === 'HEADER' || pageType === 'FOOTER';
}

/**
 * - `pageTypes` set: the section shows only on those page types.
 * - `pageTypes` omitted: every page type EXCEPT HEADER/FOOTER, so page-content
 *   sections don't pollute the chrome builders. Chrome-only sections set
 *   pageTypes: ['HEADER'] or ['FOOTER'].
 * - `chrome: true`: additionally allowed in HEADER and FOOTER, whatever the
 *   rule above says (embed-code: content pages plus the store chrome).
 * - `gate` set: hidden unless the matching option is enabled.
 * - PRODUCT_CONTENT (M180) ignores all of the above: only the keys of the
 *   shared allow-list (@multi-stores/core/product-content) are offered, never
 *   a container, a chrome section or the slot itself. The API enforces the
 *   same list.
 */
export function isAvailableForPageType(
  schema: SectionAvailability,
  pageType: BuilderPageType,
  options: AvailabilityOptions = {},
): boolean {
  if (pageType === 'PRODUCT_CONTENT') return isProductContentSectionAllowed(schema.id);
  if (schema.gate === 'layout-containers' && !options.layoutContainers) return false;
  if (schema.chrome && isChromePageType(pageType)) return true;
  if (schema.pageTypes && schema.pageTypes.length > 0) {
    return schema.pageTypes.includes(pageType);
  }
  return !isChromePageType(pageType);
}
