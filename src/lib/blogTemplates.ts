// Builder templates of the blog pages (M185,
// plans/blog/M185-BLOG-TEMPLATES-DESIGN.md sections 4.4 and 6.3).
//
// Five singleton page types per store: the blog index (and search), the post
// page, the category archive, the tag archive and (M186) the author archive. Each is created only by an
// owner click through its ensure endpoint (never by opening the builder) and
// holds one fixed "magic" section that renders the core content
// (`blog-listing` / `blog-article`).
//
// Pure module (no React, no fetch) so the node test runner can load it.

import { sectionAppAllowed, type AppRowForSections } from './sectionRequiresApp.ts';
import { blogAuthorPath, blogCategoryPath, blogIndexPath, blogPostPath, blogTagPath } from './blog.ts';

export const BLOG_TEMPLATE_TYPES = [
  'BLOG_INDEX_TEMPLATE',
  'BLOG_POST_TEMPLATE',
  'BLOG_CATEGORY_TEMPLATE',
  'BLOG_TAG_TEMPLATE',
  // M186: author archive (/blog/author/<slug>).
  'BLOG_AUTHOR_TEMPLATE',
] as const;

export type BlogTemplateType = (typeof BLOG_TEMPLATE_TYPES)[number];

export function isBlogTemplateType(type: unknown): type is BlogTemplateType {
  return typeof type === 'string' && (BLOG_TEMPLATE_TYPES as readonly string[]).includes(type.toUpperCase());
}

/** Upper-cased blog template type, or null for any other value. */
function blogTypeOf(type: unknown): BlogTemplateType | null {
  return isBlogTemplateType(type) ? ((type as string).toUpperCase() as BlogTemplateType) : null;
}

export const BLOG_LISTING_SECTION_KEY = 'blog-listing';
export const BLOG_ARTICLE_SECTION_KEY = 'blog-article';

/** Keys of the two magic sections. */
export const BLOG_MAGIC_SECTION_KEYS: readonly string[] = [BLOG_LISTING_SECTION_KEY, BLOG_ARTICLE_SECTION_KEY];

/** The magic section of each template type (the API seeds it on ensure). */
export const BLOG_TEMPLATE_MAGIC_KEY: Record<BlogTemplateType, string> = {
  BLOG_INDEX_TEMPLATE: BLOG_LISTING_SECTION_KEY,
  BLOG_POST_TEMPLATE: BLOG_ARTICLE_SECTION_KEY,
  BLOG_CATEGORY_TEMPLATE: BLOG_LISTING_SECTION_KEY,
  BLOG_TAG_TEMPLATE: BLOG_LISTING_SECTION_KEY,
  BLOG_AUTHOR_TEMPLATE: BLOG_LISTING_SECTION_KEY,
};

/** `POST` ensure endpoint per type (design 2.4). Answers the page row (`id`). */
export const BLOG_TEMPLATE_ENSURE_PATH: Record<BlogTemplateType, string> = {
  BLOG_INDEX_TEMPLATE: '/v2/pages/mine/blog-index-template/ensure',
  BLOG_POST_TEMPLATE: '/v2/pages/mine/blog-post-template/ensure',
  BLOG_CATEGORY_TEMPLATE: '/v2/pages/mine/blog-category-template/ensure',
  BLOG_TAG_TEMPLATE: '/v2/pages/mine/blog-tag-template/ensure',
  BLOG_AUTHOR_TEMPLATE: '/v2/pages/mine/blog-author-template/ensure',
};

/**
 * The blog templates may be shown and created: the `blog` app is available
 * AND enabled. Unknown apps (null, still loading) and a switched-off app
 * (the ensure endpoints would answer 403 BLOG_APP_DISABLED) are refused.
 */
export function blogTemplatesAllowed(apps: readonly AppRowForSections[] | null | undefined): boolean {
  return sectionAppAllowed({ requiresApp: 'blog' }, apps);
}

/** Minimal page row the switcher helpers read. */
export interface BlogSwitcherRow {
  id: string;
  type: string;
  virtual?: boolean;
}

/**
 * Drops the blog template rows unless the templates are allowed. The page
 * being edited is never dropped (the owner opened it, e.g. right before the
 * app was switched off).
 */
export function filterBlogTemplatePages<T extends BlogSwitcherRow>(
  pages: readonly T[],
  apps: readonly AppRowForSections[] | null | undefined,
  currentPageId: string | null | undefined,
): T[] {
  if (blogTemplatesAllowed(apps)) return pages.slice();
  return pages.filter((p) => !isBlogTemplateType(p.type) || p.id === currentPageId);
}

/** Template types that have no row yet, in the fixed type order. */
export function missingBlogTemplateTypes(pages: readonly BlogSwitcherRow[]): BlogTemplateType[] {
  const present = new Set(pages.map((p) => blogTypeOf(p.type)).filter(Boolean));
  return BLOG_TEMPLATE_TYPES.filter((type) => !present.has(type));
}

/** Id of the virtual switcher entry of a missing type (never a real uuid). */
export const virtualBlogTemplateId = (type: BlogTemplateType): string => `virtual:${type}`;

/** A switcher entry of a template that does not exist yet (created on click). */
export interface VirtualBlogTemplateRow {
  id: string;
  slug: string;
  status: 'DRAFT';
  type: BlogTemplateType;
  translations: { locale: string; title: string }[];
  virtual: true;
}

/**
 * The switcher list: the existing rows (blog rows only when allowed, never
 * dropping the current page) plus one virtual entry per missing blog type
 * when allowed. Nothing is created here.
 */
export function blogSwitcherPages<T extends BlogSwitcherRow>(
  pages: readonly T[],
  apps: readonly AppRowForSections[] | null | undefined,
  currentPageId: string | null | undefined,
): Array<T | VirtualBlogTemplateRow> {
  const kept = filterBlogTemplatePages(pages, apps, currentPageId);
  if (!blogTemplatesAllowed(apps)) return kept;
  const virtual: VirtualBlogTemplateRow[] = missingBlogTemplateTypes(kept).map((type) => ({
    id: virtualBlogTemplateId(type),
    slug: '',
    status: 'DRAFT',
    type,
    translations: [],
    virtual: true,
  }));
  return [...kept, ...virtual];
}

/**
 * The "Add section" palette hides a magic section the page already holds
 * (hidden copies count too): a template has exactly one.
 */
export function paletteHidesExistingMagic(
  sectionKey: string,
  sections: readonly { section_key: string }[] | null | undefined,
): boolean {
  if (!BLOG_MAGIC_SECTION_KEYS.includes(sectionKey)) return false;
  return (sections ?? []).some((s) => s.section_key === sectionKey);
}

/** Duplicate is refused for the magic sections (one per template). */
export function sectionCannotBeDuplicated(sectionKey: string | null | undefined): boolean {
  return !!sectionKey && BLOG_MAGIC_SECTION_KEYS.includes(sectionKey);
}

/**
 * Storefront path "View" opens before a sample is known: the blog index for
 * every template type (each serves many URLs).
 */
export function blogTemplateViewPath(type?: unknown): string {
  void type;
  return blogIndexPath();
}

/** The part of the preview sample `blogSamplePath` reads (see previewBlogSample.ts). */
type SampleForPath =
  | { kind: 'listing'; mode: string; list: unknown }
  | { kind: 'post'; post: unknown }
  | { kind: 'empty' }
  | null
  | undefined;

function slugOf(value: unknown): string {
  const slug = value && typeof value === 'object' ? (value as { slug?: unknown }).slug : undefined;
  return typeof slug === 'string' ? slug : '';
}

/**
 * Store-relative path of the page the preview sample shows (without the
 * locale prefix): post -> /blog/<slug>, category -> /blog/category/<slug>,
 * tag -> /blog/tag/<slug>, author -> /blog/author/<slug>, index (and empty)
 * -> /blog. Null without a sample.
 */
export function blogSamplePath(sample: SampleForPath): string | null {
  if (!sample) return null;
  if (sample.kind === 'post') {
    const slug = slugOf(sample.post);
    return slug ? blogPostPath(slug) : blogIndexPath();
  }
  if (sample.kind === 'listing') {
    const list = sample.list as { category?: unknown; tag?: unknown; author?: unknown } | null;
    if (sample.mode === 'category') {
      const slug = slugOf(list?.category);
      if (slug) return blogCategoryPath(slug);
    }
    if (sample.mode === 'tag') {
      const slug = slugOf(list?.tag);
      if (slug) return blogTagPath(slug);
    }
    if (sample.mode === 'author') {
      const slug = slugOf(list?.author);
      if (slug) return blogAuthorPath(slug);
    }
    return blogIndexPath();
  }
  return blogIndexPath();
}
