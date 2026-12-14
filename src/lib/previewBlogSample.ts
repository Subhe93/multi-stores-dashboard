// Sample data for the builder preview of the five blog templates (M185,
// plans/blog/M185-BLOG-TEMPLATES-DESIGN.md D6 and 3.6; author template M186
// plans/blog/M186-BLOG-AUTHORS-SCHEMA-DESIGN.md 7.3).
//
// The preview route never reads blog samples itself: the builder reads the
// public blog endpoints with the owner's token (so the DRAFT pilot store
// answers too) and posts the raw answers in `UPDATE_SECTIONS.blog`. The web
// preview (`blogPreviewContext`) turns them into the same context objects the
// live routes build. Structural mirror of the web type `BlogPreviewSample`
// (multi-stores-web/src/lib/blog/templateTypes.ts); the web fixture
// `src/lib/blog/__fixtures__/blogPreviewSample.json` is compared by
// previewBlogSample.test.mjs.
//
// Pure (no React) so the node test runner can load it. Never throws.

import type { PreviewFetcher } from './previewSampleProduct.ts';

/** `GET /storefront/:slug/blog/posts` answer (loosely typed on the dashboard). */
export type PublicPostList = Record<string, unknown> & { items: unknown[] };
/** `GET /storefront/:slug/blog/posts/:postSlug` answer. */
export type PublicPost = Record<string, unknown> & { slug: string };
/** One row of `GET /storefront/:slug/blog/categories`. */
export type PublicCategory = Record<string, unknown> & { slug: string };
/** `GET /storefront/:slug/blog/sidebar` answer. */
export type BlogSidebarData = Record<string, unknown>;

export type BlogPreviewSample =
  | {
      kind: 'listing';
      mode: 'index' | 'category' | 'tag' | 'author';
      list: PublicPostList;
      categories: PublicCategory[];
      sidebar: BlogSidebarData | null;
    }
  | {
      kind: 'post';
      post: PublicPost;
      sidebar: BlogSidebarData | null;
      /** Raw product rows (live product route) keyed by lower-case id; absent when none loaded. */
      products?: Record<string, unknown>;
    }
  | { kind: 'empty' };

/** Most product cards a post sample loads (embeds first, then related products). */
export const BLOG_SAMPLE_MAX_PRODUCTS = 12;

// Product embed markup of the blog body. Mirrors EMBED_RE of
// multi-stores-web/src/lib/blog/body.ts (keep both in sync).
const EMBED_RE =
  /<figure class="ms-product-embed">\s*<a href="product:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})">([^<]*)<\/a>\s*<\/figure>/g;

function plain(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asList(value: unknown): PublicPostList | null {
  const obj = plain(value);
  return obj && Array.isArray(obj.items) ? (obj as PublicPostList) : null;
}

function asPost(value: unknown): PublicPost | null {
  const obj = plain(value);
  return obj && typeof obj.slug === 'string' && obj.slug ? (obj as PublicPost) : null;
}

function asCategories(value: unknown): PublicCategory[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((c): c is PublicCategory => !!plain(c) && typeof (c as { slug?: unknown }).slug === 'string');
}

/** Slug of an author entity (post `author` / card `author`); '' for a typed name or none. */
function authorSlugOf(value: unknown): string {
  const author = plain(value);
  return author && typeof author.slug === 'string' ? author.slug : '';
}

/** True when the list holds no post at all (items and sticky posts). */
function listIsEmpty(list: PublicPostList): boolean {
  const sticky = Array.isArray(list.sticky) ? list.sticky : [];
  return list.items.length === 0 && sticky.length === 0;
}

/** Distinct lower-case product ids of the body embeds, in document order. */
export function blogBodyEmbedIds(html: unknown): string[] {
  if (typeof html !== 'string' || !html) return [];
  const out: string[] = [];
  for (const m of html.matchAll(EMBED_RE)) {
    const id = m[1]!.toLowerCase();
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Product ids a post sample needs cards for: the body embeds first, then the
 * owner's related products (`product` and `custom_product`, as the live
 * post page shows both), lower-cased,
 * deduplicated, at most BLOG_SAMPLE_MAX_PRODUCTS.
 */
export function blogSampleProductIds(post: Record<string, unknown>): string[] {
  const out = blogBodyEmbedIds(post.body_html);
  const related = Array.isArray(post.products) ? post.products : [];
  for (const row of related) {
    const r = plain(row);
    if (!r || (r.kind !== 'product' && r.kind !== 'custom_product') || typeof r.id !== 'string' || !r.id) continue;
    const id = r.id.toLowerCase();
    if (!out.includes(id)) out.push(id);
  }
  return out.slice(0, BLOG_SAMPLE_MAX_PRODUCTS);
}

/** The sample cache key of the builder: store, page type and content locale. */
export function blogPreviewSampleKey(storeSlug: string, pageType: string, locale: string): string {
  return `${storeSlug}\n${pageType}\n${locale}`;
}

async function tryRead(fetcher: PreviewFetcher, endpoint: string): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    return { ok: true, data: await fetcher(endpoint) };
  } catch {
    return { ok: false };
  }
}

/**
 * Product rows for the post's embeds and related products: the id -> slug
 * map of the store's sitemap data (the same source as the storefront link
 * rewriter), then the live product route per id in parallel. Failed or
 * unknown products are skipped. Null when nothing could be loaded.
 */
async function loadSampleProducts(
  fetcher: PreviewFetcher,
  store: string,
  locale: string,
  ids: string[],
): Promise<Record<string, unknown> | null> {
  if (ids.length === 0) return null;
  const sitemap = await tryRead(fetcher, `/storefront/${store}/sitemap-data`);
  if (!sitemap.ok) return null;
  const rows = Array.isArray(plain(sitemap.data)?.products) ? (plain(sitemap.data)!.products as unknown[]) : [];
  const slugById = new Map<string, string>();
  for (const row of rows) {
    const r = plain(row);
    if (!r || typeof r.id !== 'string') continue;
    const slugs = plain(r.slugs);
    const own = slugs && typeof slugs[locale] === 'string' && slugs[locale] ? (slugs[locale] as string) : '';
    const slug = own || (typeof r.slug === 'string' ? r.slug : '');
    if (slug) slugById.set(r.id.toLowerCase(), slug);
  }
  const q = `?locale=${encodeURIComponent(locale)}`;
  const loaded = await Promise.all(
    ids.map(async (id) => {
      const slug = slugById.get(id);
      if (!slug) return null;
      const res = await tryRead(fetcher, `/storefront/${store}/products/${encodeURIComponent(slug)}${q}`);
      if (!res.ok) return null;
      const product = plain(res.data);
      // Only the expected product may stand for the id.
      if (!product || typeof product.id !== 'string' || product.id.toLowerCase() !== id) return null;
      return [id, product] as const;
    }),
  );
  const out: Record<string, unknown> = {};
  for (const entry of loaded) if (entry) out[entry[0]] = entry[1];
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Raw sample of a blog template for the builder preview (design 3.6), read
 * with the owner's token through `fetcher`. `{ kind: 'empty' }` when the
 * store has no public post in `locale`; null on any failure of a core read
 * (the preview then keeps its placeholder) or for a page type that is not a
 * blog template. The sidebar is optional (null when its read fails), the
 * category list of the index and tag samples too ([] when its read fails).
 * Never throws.
 */
export async function loadPreviewBlogSample(
  fetcher: PreviewFetcher,
  storeSlug: string,
  pageType: string | null | undefined,
  locale: string,
): Promise<BlogPreviewSample | null> {
  try {
    if (!storeSlug || !locale) return null;
    const type = (pageType || '').toUpperCase();
    if (
      type !== 'BLOG_INDEX_TEMPLATE' &&
      type !== 'BLOG_POST_TEMPLATE' &&
      type !== 'BLOG_CATEGORY_TEMPLATE' &&
      type !== 'BLOG_TAG_TEMPLATE' &&
      type !== 'BLOG_AUTHOR_TEMPLATE'
    ) {
      return null;
    }
    const store = encodeURIComponent(storeSlug);
    const base = `/storefront/${store}/blog`;
    const L = encodeURIComponent(locale);
    const postsUrl = (extra: Record<string, string> = {}) => {
      const q = new URLSearchParams({ locale, ...extra });
      return `${base}/posts?${q.toString()}`;
    };
    const readSidebar = async (): Promise<BlogSidebarData | null> => {
      const res = await tryRead(fetcher, `${base}/sidebar?locale=${L}`);
      return res.ok ? plain(res.data) : null;
    };
    const readCategories = async (): Promise<PublicCategory[] | null> => {
      const res = await tryRead(fetcher, `${base}/categories?locale=${L}`);
      return res.ok ? asCategories(res.data) : null;
    };
    /** The index sample (also the fallback of the category / tag samples). */
    const indexSample = async (categories?: PublicCategory[] | null): Promise<BlogPreviewSample | null> => {
      const [listRes, cats, sidebar] = await Promise.all([
        tryRead(fetcher, postsUrl({ sticky: '1' })),
        categories !== undefined ? Promise.resolve(categories) : readCategories(),
        readSidebar(),
      ]);
      const list = listRes.ok ? asList(listRes.data) : null;
      if (!list) return null;
      if (listIsEmpty(list)) return { kind: 'empty' };
      return { kind: 'listing', mode: 'index', list, categories: cats ?? [], sidebar };
    };
    /** The first post in `locale`: undefined when there is none, null on failure. */
    const firstPost = async (): Promise<PublicPost | null | undefined> => {
      const res = await tryRead(fetcher, postsUrl({ limit: '1' }));
      const list = res.ok ? asList(res.data) : null;
      if (!list) return null;
      const card = plain(list.items[0]);
      const slug = card && typeof card.slug === 'string' ? card.slug : '';
      if (!slug) return undefined;
      const postRes = await tryRead(fetcher, `${base}/posts/${encodeURIComponent(slug)}?locale=${L}`);
      return postRes.ok ? asPost(postRes.data) : null;
    };

    if (type === 'BLOG_INDEX_TEMPLATE') return await indexSample();

    if (type === 'BLOG_CATEGORY_TEMPLATE') {
      const categories = await readCategories();
      if (!categories) return null;
      const count = (c: PublicCategory) => (typeof c.post_count === 'number' ? c.post_count : 0);
      const pick =
        categories.find((c) => c.depth === 1 && count(c) > 0) ?? categories.find((c) => count(c) > 0) ?? null;
      if (!pick) return await indexSample(categories);
      const [listRes, sidebar] = await Promise.all([tryRead(fetcher, postsUrl({ category: pick.slug })), readSidebar()]);
      const list = listRes.ok ? asList(listRes.data) : null;
      if (!list) return null;
      return { kind: 'listing', mode: 'category', list, categories, sidebar };
    }

    if (type === 'BLOG_TAG_TEMPLATE') {
      const post = await firstPost();
      if (post === null) return null;
      if (post === undefined) return { kind: 'empty' };
      const tags = Array.isArray(post.tags) ? post.tags : [];
      const tag = tags.map(plain).find((t) => t && typeof t.slug === 'string' && t.slug);
      if (!tag) return await indexSample();
      const [listRes, categories, sidebar] = await Promise.all([
        tryRead(fetcher, postsUrl({ tag: tag.slug as string })),
        readCategories(),
        readSidebar(),
      ]);
      const list = listRes.ok ? asList(listRes.data) : null;
      if (!list) return null;
      return { kind: 'listing', mode: 'tag', list, categories: categories ?? [], sidebar };
    }

    if (type === 'BLOG_AUTHOR_TEMPLATE') {
      const post = await firstPost();
      if (post === null) return null;
      if (post === undefined) return { kind: 'empty' };
      let slug = authorSlugOf(post.author);
      if (!slug) {
        // The first post has no author entity: the first card that has one.
        const res = await tryRead(fetcher, postsUrl({ limit: '12' }));
        const cards = res.ok ? asList(res.data) : null;
        if (!cards) return null;
        for (const card of cards.items) {
          slug = authorSlugOf(plain(card)?.author);
          if (slug) break;
        }
      }
      if (!slug) return await indexSample();
      const [listRes, categories, sidebar] = await Promise.all([
        tryRead(fetcher, postsUrl({ author: slug })),
        readCategories(),
        readSidebar(),
      ]);
      const list = listRes.ok ? asList(listRes.data) : null;
      if (!list) return null;
      return { kind: 'listing', mode: 'author', list, categories: categories ?? [], sidebar };
    }

    // BLOG_POST_TEMPLATE
    const post = await firstPost();
    if (post === null) return null;
    if (post === undefined) return { kind: 'empty' };
    const [sidebar, products] = await Promise.all([
      readSidebar(),
      loadSampleProducts(fetcher, store, locale, blogSampleProductIds(post)).catch(() => null),
    ]);
    return products ? { kind: 'post', post, sidebar, products } : { kind: 'post', post, sidebar };
  } catch {
    return null;
  }
}
