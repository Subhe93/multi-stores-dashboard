// Store blog app (M184), dashboard side: contract types of the owner API
// (plans/blog/BLOG-DESIGN.md section 9.2), response normalisers, list URL
// state, editor form <-> write body, category tree helpers, SERP preview
// clipping, store-timezone conversion and the blog settings defaults.
// Pure module (no React, no fetch): covered by src/lib/blog.test.mjs.

import { encodeSlugForUrl, sanitizeTitle } from '@multi-stores/core/slug';

// ─── Contract types (9.2) ───────────────────────────────────────────────────

export const BLOG_APP_KEY = 'blog' as const;
export const BLOG_HREF = '/creator/blog';
export const BLOG_API_BASE = '/stores/my/blog';

/**
 * Menu rule of the blog (reviews rule): shown while the app is available or
 * enabled, so existing posts stay listable and deletable after it is off.
 */
export function blogNavVisible(apps: readonly { key: string; available: boolean; enabled: boolean }[] | null | undefined): boolean {
  return !!apps?.some((a) => a.key === BLOG_APP_KEY && (a.available || a.enabled));
}

export type BlogPostStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED';
export const BLOG_STATUSES: readonly BlogPostStatus[] = ['DRAFT', 'SCHEDULED', 'PUBLISHED'];

export type BlogWidget = 'search' | 'recent' | 'categories' | 'tags';
export const BLOG_WIDGETS: readonly BlogWidget[] = ['search', 'recent', 'categories', 'tags'];

export interface BlogSettings {
  title: Record<string, string>;
  description: Record<string, string>;
  show_author: boolean;
  show_reading_time: boolean;
  show_share: boolean;
  posts_per_page: number;
  sidebar_widgets: BlogWidget[];
  sidebar_recent_count: number;
  sidebar_category_counts: boolean;
  sidebar_tag_limit: number;
}

export interface OwnerPostTranslation {
  locale: string;
  title: string;
  slug: string;
  excerpt: string | null;
  body: string;
  cover_alt: string | null;
  meta_title: string | null;
  meta_desc: string | null;
  is_published: boolean;
  auto_excerpt: string;
  reading_minutes: number;
  images_without_alt: number;
}

export type BlogProductKind = 'product' | 'custom_product';

export interface OwnerPostProduct {
  kind: BlogProductKind;
  id: string;
  title: string;
  image_url: string | null;
  status: string;
}

export interface BlogTermTranslationRef {
  locale: string;
  name: string;
  slug: string;
}

export interface OwnerTagRef {
  id: string;
  translations: BlogTermTranslationRef[];
}

export interface OwnerPost {
  id: string;
  status: BlogPostStatus;
  published_at: string | null;
  is_public: boolean;
  is_featured: boolean;
  category_id: string | null;
  cover_url: string | null;
  /** M186: author entity of the post (null = the store is the author). */
  author_id: string | null;
  author: OwnerPostAuthor | null;
  /** M184 typed name; legacy display fallback while `author_id` is null. */
  author_name: string | null;
  tags: OwnerTagRef[];
  products: OwnerPostProduct[];
  translations: OwnerPostTranslation[];
  created_at: string;
  updated_at: string;
}

/** Author of a post as the owner post read carries it (M186). */
export interface OwnerPostAuthor {
  id: string;
  name: string;
  slug: string;
  avatar_url: string | null;
}

export interface OwnerPostListItem {
  id: string;
  status: BlogPostStatus;
  is_public: boolean;
  is_featured: boolean;
  published_at: string | null;
  updated_at: string;
  title: string;
  locales: string[];
  category: { id: string; name: string } | null;
  cover_url: string | null;
  author: { id: string; name: string } | null;
  author_name: string | null;
}

export interface BlogListMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface BlogPostCounts {
  DRAFT: number;
  SCHEDULED: number;
  PUBLISHED: number;
}

export interface OwnerPostList {
  items: OwnerPostListItem[];
  meta: BlogListMeta;
  counts: BlogPostCounts;
}

export type BlogTagInput = { id: string } | { new_name: string; locale: string };

export interface BlogPostWriteTranslation {
  locale: string;
  title: string;
  slug: string | null;
  excerpt: string | null;
  body: string;
  cover_alt: string | null;
  meta_title: string | null;
  meta_desc: string | null;
  is_published: boolean;
}

export interface BlogPostWrite {
  expected_updated_at?: string;
  category_id: string | null;
  cover_url: string | null;
  /** M186: null = no author entity (the store, or the legacy typed name). */
  author_id: string | null;
  author_name: string | null;
  is_featured: boolean;
  tags: BlogTagInput[];
  products: { kind: BlogProductKind; id: string }[];
  translations: BlogPostWriteTranslation[];
}

export type RemovalRedirect =
  | { kind: 'blog' }
  | { kind: 'none' }
  | { kind: 'category'; id: string }
  | { kind: 'product'; id: string };

export interface OwnerCategoryTranslation {
  locale: string;
  name: string;
  slug: string;
  description: string | null;
  meta_title: string | null;
  meta_desc: string | null;
}

export interface OwnerCategory {
  id: string;
  parent_id: string | null;
  depth: number;
  sort_order: number;
  post_count: number;
  updated_at: string;
  translations: OwnerCategoryTranslation[];
}

export interface BlogCategoryWrite {
  expected_updated_at?: string;
  parent_id: string | null;
  translations: {
    locale: string;
    name: string;
    slug: string | null;
    description: string | null;
    meta_title: string | null;
    meta_desc: string | null;
  }[];
}

export interface OwnerTag {
  id: string;
  post_count: number;
  updated_at: string;
  translations: { locale: string; name: string; slug: string; description: string | null }[];
}

export interface OwnerTagList {
  items: OwnerTag[];
  meta: BlogListMeta;
}

export interface BlogTagWrite {
  expected_updated_at?: string;
  translations: { locale: string; name: string; slug: string | null; description: string | null }[];
}

// ─── Authors (M186, plans/blog/M186-BLOG-AUTHORS-SCHEMA-DESIGN.md 3.2) ─────

/** Profile link keys, in the API's fixed order. */
export const BLOG_AUTHOR_LINK_KEYS = ['website', 'instagram', 'linkedin', 'x', 'facebook', 'tiktok', 'youtube'] as const;
export type BlogAuthorLinkKey = (typeof BLOG_AUTHOR_LINK_KEYS)[number];
export type BlogAuthorLinks = Partial<Record<BlogAuthorLinkKey, string>>;

export interface OwnerAuthorTranslation {
  locale: string;
  name: string | null;
  job_title: string | null;
  bio: string | null;
}

export interface OwnerAuthor {
  id: string;
  name: string;
  slug: string;
  /** `/uploads/...` path. */
  avatar_url: string | null;
  links: BlogAuthorLinks;
  sort_order: number;
  /** Posts of any status with this author. */
  post_count: number;
  /** Locales where the author page exists (>= 1 public post), primary first. */
  public_locales: string[];
  updated_at: string;
  translations: OwnerAuthorTranslation[];
}

export interface OwnerAuthorList {
  items: OwnerAuthor[];
  meta: BlogListMeta;
}

/** Body of POST / PUT /authors: PUT is a full replace, so every field is sent. */
export interface BlogAuthorWrite {
  expected_updated_at?: string;
  name: string;
  slug: string | null;
  avatar_url: string | null;
  sort_order: number;
  links: Partial<Record<BlogAuthorLinkKey, string>>;
  translations: { locale: string; name: string | null; job_title: string | null; bio: string | null }[];
}

// ─── Limits (3.3) ───────────────────────────────────────────────────────────

export const BLOG_LIMITS = {
  title: 200,
  excerpt: 500,
  metaTitle: 120,
  metaDesc: 320,
  metaTitleGuide: 60,
  metaDescGuide: 160,
  coverAlt: 200,
  author: 80,
  // M186 authors.
  authorJobTitle: 100,
  authorBio: 1000,
  authorLink: 500,
  authorsPerStore: 200,
  authorOrderMax: 9999,
  tagsPerPost: 20,
  tagName: 50,
  termDescription: 1000,
  categoryName: 80,
  products: 8,
  featured: 3,
  categoryDepth: 3,
  blogTitle: 80,
  blogDescription: 300,
  search: 100,
} as const;

export const BLOG_LIST_LIMIT = 25;
export const BLOG_TAG_LIST_LIMIT = 50;
export const BLOG_AUTHOR_LIST_LIMIT = 50;

// ─── Small readers ──────────────────────────────────────────────────────────

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const bool = (v: unknown): boolean => v === true;
const int = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const statusOf = (v: unknown): BlogPostStatus =>
  v === 'SCHEDULED' || v === 'PUBLISHED' ? v : 'DRAFT';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

// ─── Normalisers ────────────────────────────────────────────────────────────

function termTranslations(raw: unknown): BlogTermTranslationRef[] {
  return arr(raw)
    .filter(isRecord)
    .map((t) => ({ locale: str(t.locale), name: str(t.name), slug: str(t.slug) }))
    .filter((t) => t.locale);
}

function postAuthorOf(raw: unknown): OwnerPostAuthor | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  return { id: str(raw.id), name: str(raw.name), slug: str(raw.slug), avatar_url: strOrNull(raw.avatar_url) };
}

export function normalizeOwnerPost(raw: unknown): OwnerPost | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  return {
    id: str(raw.id),
    status: statusOf(raw.status),
    published_at: strOrNull(raw.published_at),
    is_public: bool(raw.is_public),
    is_featured: bool(raw.is_featured),
    category_id: strOrNull(raw.category_id),
    cover_url: strOrNull(raw.cover_url),
    author_id: strOrNull(raw.author_id),
    author: postAuthorOf(raw.author),
    author_name: strOrNull(raw.author_name),
    tags: arr(raw.tags)
      .filter(isRecord)
      .map((t) => ({ id: str(t.id), translations: termTranslations(t.translations) }))
      .filter((t) => t.id),
    products: arr(raw.products)
      .filter(isRecord)
      .map((p) => ({
        kind: (p.kind === 'custom_product' ? 'custom_product' : 'product') as BlogProductKind,
        id: str(p.id),
        title: str(p.title),
        image_url: strOrNull(p.image_url),
        status: str(p.status),
      }))
      .filter((p) => p.id),
    translations: arr(raw.translations)
      .filter(isRecord)
      .map((t) => ({
        locale: str(t.locale),
        title: str(t.title),
        slug: str(t.slug),
        excerpt: strOrNull(t.excerpt),
        body: str(t.body),
        cover_alt: strOrNull(t.cover_alt),
        meta_title: strOrNull(t.meta_title),
        meta_desc: strOrNull(t.meta_desc),
        is_published: bool(t.is_published),
        auto_excerpt: str(t.auto_excerpt),
        reading_minutes: Math.max(1, int(t.reading_minutes, 1)),
        images_without_alt: Math.max(0, int(t.images_without_alt, 0)),
      }))
      .filter((t) => t.locale),
    created_at: str(raw.created_at),
    updated_at: str(raw.updated_at),
  };
}

function listMeta(raw: Rec, fallbackLimit: number): BlogListMeta {
  const total = Math.max(0, int(raw.total));
  const limit = Math.max(1, int(raw.limit, fallbackLimit));
  const page = Math.max(1, int(raw.page, 1));
  return { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export function normalizeOwnerPostList(raw: unknown): OwnerPostList {
  const r = isRecord(raw) ? raw : {};
  const counts = isRecord(r.counts) ? r.counts : {};
  return {
    items: arr(r.items)
      .filter(isRecord)
      .map((i) => ({
        id: str(i.id),
        status: statusOf(i.status),
        is_public: bool(i.is_public),
        is_featured: bool(i.is_featured),
        published_at: strOrNull(i.published_at),
        updated_at: str(i.updated_at),
        title: str(i.title),
        locales: arr(i.locales).filter((l): l is string => typeof l === 'string'),
        category: isRecord(i.category) && str(i.category.id) ? { id: str(i.category.id), name: str(i.category.name) } : null,
        cover_url: strOrNull(i.cover_url),
        author: isRecord(i.author) && str(i.author.id) ? { id: str(i.author.id), name: str(i.author.name) } : null,
        author_name: strOrNull(i.author_name),
      }))
      .filter((i) => i.id),
    meta: listMeta(r, BLOG_LIST_LIMIT),
    counts: {
      DRAFT: Math.max(0, int(counts.DRAFT)),
      SCHEDULED: Math.max(0, int(counts.SCHEDULED)),
      PUBLISHED: Math.max(0, int(counts.PUBLISHED)),
    },
  };
}

export function normalizeOwnerCategory(raw: unknown): OwnerCategory | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  return {
    id: str(raw.id),
    parent_id: strOrNull(raw.parent_id),
    depth: Math.min(BLOG_LIMITS.categoryDepth, Math.max(1, int(raw.depth, 1))),
    sort_order: int(raw.sort_order),
    post_count: Math.max(0, int(raw.post_count)),
    updated_at: str(raw.updated_at),
    translations: arr(raw.translations)
      .filter(isRecord)
      .map((t) => ({
        locale: str(t.locale),
        name: str(t.name),
        slug: str(t.slug),
        description: strOrNull(t.description),
        meta_title: strOrNull(t.meta_title),
        meta_desc: strOrNull(t.meta_desc),
      }))
      .filter((t) => t.locale),
  };
}

export function normalizeOwnerCategories(raw: unknown): OwnerCategory[] {
  return arr(raw)
    .map(normalizeOwnerCategory)
    .filter((c): c is OwnerCategory => c !== null);
}

export function normalizeOwnerTag(raw: unknown): OwnerTag | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  return {
    id: str(raw.id),
    post_count: Math.max(0, int(raw.post_count)),
    updated_at: str(raw.updated_at),
    translations: arr(raw.translations)
      .filter(isRecord)
      .map((t) => ({ locale: str(t.locale), name: str(t.name), slug: str(t.slug), description: strOrNull(t.description) }))
      .filter((t) => t.locale),
  };
}

export function normalizeOwnerTagList(raw: unknown): OwnerTagList {
  const r = isRecord(raw) ? raw : {};
  return {
    items: arr(r.items)
      .map(normalizeOwnerTag)
      .filter((t): t is OwnerTag => t !== null),
    meta: listMeta(r, BLOG_TAG_LIST_LIMIT),
  };
}

/** Only http(s) URLs of the known keys, in the fixed key order. */
function authorLinksOf(raw: unknown): BlogAuthorLinks {
  const out: BlogAuthorLinks = {};
  if (!isRecord(raw)) return out;
  for (const key of BLOG_AUTHOR_LINK_KEYS) {
    const v = raw[key];
    if (typeof v === 'string' && v.trim()) out[key] = v.trim();
  }
  return out;
}

export function normaliseOwnerAuthor(raw: unknown): OwnerAuthor | null {
  if (!isRecord(raw) || !str(raw.id)) return null;
  return {
    id: str(raw.id),
    name: str(raw.name),
    slug: str(raw.slug),
    avatar_url: strOrNull(raw.avatar_url),
    links: authorLinksOf(raw.links),
    sort_order: int(raw.sort_order),
    post_count: Math.max(0, int(raw.post_count)),
    public_locales: arr(raw.public_locales).filter((l): l is string => typeof l === 'string' && l !== ''),
    updated_at: str(raw.updated_at),
    translations: arr(raw.translations)
      .filter(isRecord)
      .map((t) => ({
        locale: str(t.locale),
        name: strOrNull(t.name),
        job_title: strOrNull(t.job_title),
        bio: strOrNull(t.bio),
      }))
      .filter((t) => t.locale),
  };
}

/** The API answers `{ items, total, page, limit }` (3.2). */
export function normaliseOwnerAuthorList(raw: unknown): OwnerAuthorList {
  const r = isRecord(raw) ? raw : {};
  return {
    items: arr(r.items)
      .map(normaliseOwnerAuthor)
      .filter((a): a is OwnerAuthor => a !== null),
    meta: listMeta(r, BLOG_AUTHOR_LIST_LIMIT),
  };
}

// ─── Status shown to the owner ──────────────────────────────────────────────

/**
 * Badge of a post: from `is_public` first (a past-due SCHEDULED post is
 * already public, 9.2), then the stored status.
 */
export function blogStatusView(post: Pick<OwnerPost, 'status' | 'is_public'>): BlogPostStatus {
  if (post.is_public) return 'PUBLISHED';
  return post.status;
}

/** Buttons of the Publish card by state (5.1). */
export type BlogPublishAction = 'saveDraft' | 'publish' | 'schedule' | 'update' | 'publishNow' | 'unschedule' | 'unpublish';

export function blogPublishActions(status: BlogPostStatus | null, isPublic: boolean): BlogPublishAction[] {
  if (status === null || status === 'DRAFT') return ['saveDraft', 'publish', 'schedule'];
  if (status === 'SCHEDULED' && !isPublic) return ['update', 'publishNow', 'unschedule'];
  return ['update', 'unpublish'];
}

// ─── List URL state ─────────────────────────────────────────────────────────

export type BlogStatusTab = 'all' | 'draft' | 'scheduled' | 'published';
export const BLOG_STATUS_TABS: readonly BlogStatusTab[] = ['all', 'draft', 'scheduled', 'published'];

export interface BlogListState {
  tab: BlogStatusTab;
  category: string;
  tag: string;
  /** M186: author id, `none` (posts without an author) or '' (all). */
  author: string;
  locale: string;
  localeMode: 'has' | 'missing';
  q: string;
  page: number;
}

const LOCALE_RE = /^[a-z]{2}(-[a-z]{2})?$/i;

/** Author filter value of the posts without an author entity (API `author_id=none`). */
export const BLOG_NO_AUTHOR = 'none';

export function parseBlogListState(params: URLSearchParams): BlogListState {
  const tab = params.get('tab');
  const page = Number(params.get('page'));
  const locale = params.get('locale') ?? '';
  return {
    tab: (BLOG_STATUS_TABS as readonly string[]).includes(tab ?? '') ? (tab as BlogStatusTab) : 'all',
    category: isUuid(params.get('category')) ? String(params.get('category')).toLowerCase() : '',
    tag: isUuid(params.get('tag')) ? String(params.get('tag')).toLowerCase() : '',
    author: params.get('author') === BLOG_NO_AUTHOR ? BLOG_NO_AUTHOR : isUuid(params.get('author')) ? String(params.get('author')).toLowerCase() : '',
    locale: LOCALE_RE.test(locale) ? locale.toLowerCase() : '',
    localeMode: params.get('missing') === '1' ? 'missing' : 'has',
    q: (params.get('q') ?? '').trim().slice(0, BLOG_LIMITS.search),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

export function serializeBlogListState(state: BlogListState): string {
  const p = new URLSearchParams();
  if (state.tab !== 'all') p.set('tab', state.tab);
  if (state.category) p.set('category', state.category);
  if (state.tag) p.set('tag', state.tag);
  if (state.author) p.set('author', state.author);
  if (state.locale) {
    p.set('locale', state.locale);
    if (state.localeMode === 'missing') p.set('missing', '1');
  }
  if (state.q) p.set('q', state.q);
  if (state.page > 1) p.set('page', String(state.page));
  return p.toString();
}

/** Applies a patch; any change other than the page goes back to page 1. */
export function patchBlogListState(state: BlogListState, patch: Partial<BlogListState>): BlogListState {
  const next = { ...state, ...patch };
  if (!('page' in patch)) next.page = 1;
  return next;
}

/** `GET /stores/my/blog/posts` query (leading `?`). */
export function blogPostListQuery(state: BlogListState, limit = BLOG_LIST_LIMIT): string {
  const p = new URLSearchParams();
  if (state.tab !== 'all') p.set('status', state.tab.toUpperCase());
  if (state.category) p.set('category_id', state.category);
  if (state.tag) p.set('tag_id', state.tag);
  if (state.author) p.set('author_id', state.author);
  if (state.locale) p.set(state.localeMode === 'missing' ? 'missing_locale' : 'locale', state.locale);
  if (state.q) p.set('q', state.q);
  p.set('page', String(state.page));
  p.set('limit', String(limit));
  return `?${p.toString()}`;
}

export function isBlogListFiltered(state: BlogListState): boolean {
  return !!(state.category || state.tag || state.author || state.locale || state.q);
}

export function blogTabCount(counts: BlogPostCounts, tab: BlogStatusTab): number {
  if (tab === 'all') return counts.DRAFT + counts.SCHEDULED + counts.PUBLISHED;
  return counts[tab.toUpperCase() as BlogPostStatus];
}

/** `GET /stores/my/blog/tags` query (leading `?`). */
export function blogTagListQuery(opts: { q?: string; locale?: string; page?: number; limit?: number }): string {
  const p = new URLSearchParams();
  const q = (opts.q ?? '').trim().slice(0, BLOG_LIMITS.search);
  if (q) p.set('q', q);
  if (opts.locale && LOCALE_RE.test(opts.locale)) p.set('locale', opts.locale);
  p.set('page', String(Math.max(1, Math.trunc(opts.page ?? 1))));
  p.set('limit', String(Math.min(200, Math.max(1, Math.trunc(opts.limit ?? BLOG_TAG_LIST_LIMIT)))));
  return `?${p.toString()}`;
}

/** `GET /stores/my/blog/authors` query (leading `?`). */
export function blogAuthorListQuery(opts: { q?: string; page?: number; limit?: number }): string {
  const p = new URLSearchParams();
  const q = (opts.q ?? '').trim().slice(0, BLOG_LIMITS.search);
  if (q) p.set('q', q);
  p.set('page', String(Math.max(1, Math.trunc(opts.page ?? 1))));
  p.set('limit', String(Math.min(BLOG_LIMITS.authorsPerStore, Math.max(1, Math.trunc(opts.limit ?? BLOG_AUTHOR_LIST_LIMIT)))));
  return `?${p.toString()}`;
}

/** DELETE query value of a removal redirect (D17). */
export function removalRedirectParam(target: RemovalRedirect): string {
  if (target.kind === 'category' || target.kind === 'product') return `${target.kind}:${target.id}`;
  return target.kind;
}

// ─── Text helpers ───────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

/** Visible text of editor HTML (tags removed, common entities decoded, whitespace collapsed). */
export function htmlToPlainText(html: string | null | undefined): string {
  return String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_m, e: string) => ENTITIES[e] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when the editor HTML holds no text and no media. */
export function isBlankHtml(html: string | null | undefined): boolean {
  const h = String(html ?? '');
  if (/<(img|iframe|video|figure|table|hr)\b/i.test(h)) return false;
  return htmlToPlainText(h) === '';
}

/** Clips to `max` characters, at a word boundary when one is close, with "…". */
export function clipText(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Number of `<img>` tags without a non-empty alt text (publish warning, A11). */
export function countImagesWithoutAlt(html: string | null | undefined): number {
  let n = 0;
  for (const m of String(html ?? '').matchAll(/<img\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
    const alt = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1] ?? '');
    const value = alt ? (alt[1] ?? alt[2] ?? alt[3] ?? '') : '';
    if (!value.trim()) n += 1;
  }
  return n;
}

/** Character counter state: within the guidance, over it, or over the hard limit. */
export function counterTone(length: number, guide: number, hard: number): 'ok' | 'long' | 'over' {
  if (length > hard) return 'over';
  if (length > guide) return 'long';
  return 'ok';
}

// ─── Slugs and storefront paths (9.4) ───────────────────────────────────────

/** WordPress slug of a title or typed slug in the content locale. */
export function blogSlugFrom(text: string | null | undefined, locale: string): string {
  return sanitizeTitle(String(text ?? ''), { locale });
}

/** Slug shown under the title: the typed one, else the one the title gives. */
export function blogSlugPreview(slugInput: string, title: string, locale: string): string {
  return blogSlugFrom(slugInput.trim() ? slugInput : title, locale);
}

export const blogIndexPath = (): string => '/blog';
export const blogPostPath = (slug: string): string => `/blog/${encodeSlugForUrl(slug)}`;
export const blogCategoryPath = (slug: string): string => `/blog/category/${encodeSlugForUrl(slug)}`;
export const blogTagPath = (slug: string): string => `/blog/tag/${encodeSlugForUrl(slug)}`;
export const blogAuthorPath = (slug: string): string => `/blog/author/${encodeSlugForUrl(slug)}`;

/**
 * Store-relative path in `locale`: the primary locale has no prefix, any
 * other one `/<locale>` (same rule as the dashboard's product links; market
 * stores redirect to their own prefix on the storefront).
 */
export function localizedStorePath(path: string, locale: string, primaryLocale: string): string {
  if (!locale || locale === primaryLocale) return path;
  return `/${locale}${path}`;
}

// ─── SERP preview ───────────────────────────────────────────────────────────

export const SERP_TITLE_MAX = 60;
export const SERP_DESC_MAX = 160;

export interface SerpPreview {
  url: string;
  title: string;
  description: string;
}

/** Google result preview of a translation (5.1): fallbacks title -> excerpt -> body text. */
export function serpPreview(input: {
  host: string;
  slug: string;
  title: string;
  metaTitle?: string | null;
  metaDesc?: string | null;
  excerpt?: string | null;
  autoExcerpt?: string | null;
  body?: string | null;
}): SerpPreview {
  const host = input.host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const crumbs = [host, 'blog', input.slug].filter(Boolean).join(' › ');
  const title = (input.metaTitle ?? '').trim() || input.title.trim();
  const description =
    (input.metaDesc ?? '').trim() ||
    (input.excerpt ?? '').trim() ||
    htmlToPlainText(input.body) ||
    (input.autoExcerpt ?? '').trim();
  return { url: crumbs, title: clipText(title, SERP_TITLE_MAX), description: clipText(description, SERP_DESC_MAX) };
}

// ─── Editor form ────────────────────────────────────────────────────────────

export interface BlogTranslationForm {
  locale: string;
  title: string;
  slug: string;
  /** True once the owner typed the slug: it stops following the title. */
  slugTouched: boolean;
  excerpt: string;
  body: string;
  cover_alt: string;
  meta_title: string;
  meta_desc: string;
  is_published: boolean;
  /** Read-only values of the last save. */
  auto_excerpt: string;
  reading_minutes: number;
}

export type BlogTagChip =
  | { kind: 'existing'; id: string; translations: BlogTermTranslationRef[] }
  | { kind: 'new'; new_name: string; locale: string };

export interface BlogProductChip {
  kind: BlogProductKind;
  id: string;
  title: string;
  image_url: string | null;
  status: string;
}

export interface BlogPostForm {
  category_id: string | null;
  cover_url: string | null;
  /** M186: chosen author entity (null = the store). */
  author_id: string | null;
  /** M184 typed name, kept untouched while no author is chosen (legacy). */
  author_name: string;
  is_featured: boolean;
  tags: BlogTagChip[];
  products: BlogProductChip[];
  translations: Record<string, BlogTranslationForm>;
}

export function emptyTranslationForm(locale: string, primaryLocale: string): BlogTranslationForm {
  return {
    locale,
    title: '',
    slug: '',
    slugTouched: false,
    excerpt: '',
    body: '',
    cover_alt: '',
    meta_title: '',
    meta_desc: '',
    // "Show this language": on for the primary locale, off for the others (D4).
    is_published: locale === primaryLocale,
    auto_excerpt: '',
    reading_minutes: 1,
  };
}

/** Store content locales, primary first, distinct. */
export function storeContentLocales(primary: string, secondary: readonly string[] | null | undefined): string[] {
  const out = [primary];
  for (const l of secondary ?? []) if (l && !out.includes(l)) out.push(l);
  return out;
}

export function emptyPostForm(locales: readonly string[], primaryLocale: string): BlogPostForm {
  return {
    category_id: null,
    cover_url: null,
    author_id: null,
    author_name: '',
    is_featured: false,
    tags: [],
    products: [],
    translations: Object.fromEntries(locales.map((l) => [l, emptyTranslationForm(l, primaryLocale)])),
  };
}

/**
 * Form of a stored post. Every store locale gets a tab; a stored translation
 * of a locale the store no longer has is kept too (so a save does not delete
 * it without the owner seeing it).
 */
export function postFormFromOwner(post: OwnerPost, locales: readonly string[], primaryLocale: string): BlogPostForm {
  const form = emptyPostForm(locales, primaryLocale);
  for (const t of post.translations) {
    form.translations[t.locale] = {
      locale: t.locale,
      title: t.title,
      slug: t.slug,
      slugTouched: t.slug !== '',
      excerpt: t.excerpt ?? '',
      body: t.body,
      cover_alt: t.cover_alt ?? '',
      meta_title: t.meta_title ?? '',
      meta_desc: t.meta_desc ?? '',
      is_published: t.is_published,
      auto_excerpt: t.auto_excerpt,
      reading_minutes: t.reading_minutes,
    };
  }
  // A stored post: languages without a translation stay hidden until written.
  for (const l of locales) {
    if (!post.translations.some((t) => t.locale === l)) form.translations[l]!.is_published = false;
  }
  form.category_id = post.category_id;
  form.cover_url = post.cover_url;
  form.author_id = post.author_id;
  // M186 D9: a post linked to an author keeps its old typed name only as a
  // server-side fallback. The form drops it, so choosing "Your store (no
  // author)" sends no name (the API would otherwise still show it) and the
  // legacy notice stays hidden.
  form.author_name = post.author_id ? '' : (post.author_name ?? '');
  form.is_featured = post.is_featured;
  form.tags = post.tags.map((t) => ({ kind: 'existing', id: t.id, translations: t.translations }));
  form.products = post.products.map((p) => ({ ...p }));
  return form;
}

const POST_FORM_FIELDS = ['category_id', 'cover_url', 'author_id', 'author_name', 'is_featured', 'tags', 'products'] as const;
const TRANSLATION_EDIT_FIELDS = ['title', 'excerpt', 'body', 'cover_alt', 'meta_title', 'meta_desc', 'is_published'] as const;
const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Form after a save the owner kept typing through: `server` is the form of
 * the stored post, `base` the form the save sent, `current` the form now.
 * Every field the owner changed since the save started keeps the owner's
 * value; every other field takes the stored one (server slugs, new tag ids).
 * Without this, rebuilding the form from the saved post would drop those
 * edits silently.
 */
export function mergeEditedDuringSave(server: BlogPostForm, base: BlogPostForm, current: BlogPostForm): BlogPostForm {
  const out: BlogPostForm = { ...server, translations: { ...server.translations } };
  const mutable = out as unknown as Record<string, unknown>;
  for (const key of POST_FORM_FIELDS) {
    if (!sameValue(current[key], base[key])) mutable[key] = current[key];
  }
  const locales = new Set([...Object.keys(server.translations), ...Object.keys(current.translations)]);
  for (const locale of locales) {
    const cur = current.translations[locale];
    if (!cur) continue;
    const before = base.translations[locale];
    const stored = server.translations[locale];
    if (!stored) {
      // Not stored (nothing written when the save started): the owner's tab as is.
      out.translations[locale] = cur;
      continue;
    }
    const merged: BlogTranslationForm = { ...stored };
    for (const key of TRANSLATION_EDIT_FIELDS) {
      if (!before || !sameValue(cur[key], before[key])) (merged as unknown as Record<string, unknown>)[key] = cur[key];
    }
    if (!before || cur.slug !== before.slug || cur.slugTouched !== before.slugTouched) {
      merged.slug = cur.slug;
      merged.slugTouched = cur.slugTouched;
    }
    out.translations[locale] = merged;
  }
  return out;
}

/** A translation counts as written when it has a title, text or an excerpt. */
export function isTranslationWritten(t: BlogTranslationForm | undefined): boolean {
  if (!t) return false;
  return t.title.trim() !== '' || !isBlankHtml(t.body) || t.excerpt.trim() !== '';
}

const textOrNull = (v: string): string | null => {
  const t = v.trim();
  return t === '' ? null : t;
};

/** Locale order of the form: store locales first, then any extra stored one. */
export function formLocales(form: BlogPostForm, locales: readonly string[]): string[] {
  const out = [...locales];
  for (const l of Object.keys(form.translations)) if (!out.includes(l)) out.push(l);
  return out;
}

/**
 * Body of POST / PUT /posts (9.2). `translations` is the complete set: only
 * written languages are sent, so an emptied tab deletes its translation.
 */
export function postWriteBody(form: BlogPostForm, locales: readonly string[], expectedUpdatedAt?: string | null): BlogPostWrite {
  const translations: BlogPostWriteTranslation[] = [];
  for (const locale of formLocales(form, locales)) {
    const t = form.translations[locale];
    if (!t || !isTranslationWritten(t)) continue;
    translations.push({
      locale,
      title: t.title.trim(),
      slug: t.slugTouched ? textOrNull(t.slug) : null,
      excerpt: textOrNull(t.excerpt),
      body: isBlankHtml(t.body) ? '' : t.body,
      cover_alt: textOrNull(t.cover_alt),
      meta_title: textOrNull(t.meta_title),
      meta_desc: textOrNull(t.meta_desc),
      is_published: t.is_published,
    });
  }
  const body: BlogPostWrite = {
    category_id: form.category_id,
    cover_url: form.cover_url,
    // M186 8.1: choosing an author clears the typed name; otherwise the
    // legacy name is sent back unchanged.
    author_id: form.author_id ?? null,
    author_name: form.author_id ? null : textOrNull(form.author_name),
    is_featured: form.is_featured,
    tags: form.tags.map((t) => (t.kind === 'existing' ? { id: t.id } : { new_name: t.new_name.trim(), locale: t.locale })),
    products: form.products.map((p) => ({ kind: p.kind, id: p.id })),
    translations,
  };
  if (expectedUpdatedAt) body.expected_updated_at = expectedUpdatedAt;
  return body;
}

// ─── Tags in the editor ─────────────────────────────────────────────────────

/** Name of a tag in `locale`; else the first name, flagged as missing in that locale. */
export function tagChipLabel(chip: BlogTagChip, locale: string): { name: string; missing: boolean } {
  if (chip.kind === 'new') return { name: chip.new_name, missing: chip.locale !== locale };
  const own = chip.translations.find((t) => t.locale === locale && t.name);
  if (own) return { name: own.name, missing: false };
  return { name: chip.translations.find((t) => t.name)?.name ?? '', missing: true };
}

const tagKey = (s: string, locale: string) => blogSlugFrom(s, locale) || s.trim().toLowerCase();

/**
 * Adds a tag chip. An existing tag (by id), or a new name typed in the
 * active locale; a typed name equal (by slug) to a chip of that locale is a
 * duplicate. Returns the same list when nothing is added.
 */
export function addTagChip(list: BlogTagChip[], chip: BlogTagChip): BlogTagChip[] {
  if (list.length >= BLOG_LIMITS.tagsPerPost) return list;
  if (chip.kind === 'existing') {
    if (list.some((c) => c.kind === 'existing' && c.id === chip.id)) return list;
    return [...list, chip];
  }
  const name = chip.new_name.trim().slice(0, BLOG_LIMITS.tagName);
  if (!name) return list;
  const key = tagKey(name, chip.locale);
  const dup = list.some((c) =>
    c.kind === 'new'
      ? c.locale === chip.locale && tagKey(c.new_name, c.locale) === key
      : c.translations.some((t) => t.locale === chip.locale && (t.slug === key || tagKey(t.name, chip.locale) === key)),
  );
  return dup ? list : [...list, { kind: 'new', new_name: name, locale: chip.locale }];
}

export function removeTagChip(list: BlogTagChip[], index: number): BlogTagChip[] {
  return list.filter((_c, i) => i !== index);
}

// ─── Related products ───────────────────────────────────────────────────────

export function addProductChip(list: BlogProductChip[], chip: BlogProductChip): BlogProductChip[] {
  if (list.length >= BLOG_LIMITS.products) return list;
  if (list.some((p) => p.kind === chip.kind && p.id === chip.id)) return list;
  return [...list, chip];
}

/** Moves item `index` by `delta` (-1 up, +1 down); same list at the edges. */
export function moveItem<T>(list: readonly T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item as T);
  return next;
}

// ─── Publish warnings (5.1, A11) ────────────────────────────────────────────

export type BlogPublishWarning = { kind: 'noCover' } | { kind: 'imagesNoAlt'; locale: string; count: number };

/** Non-blocking warnings for the languages that will be shown. */
export function blogPublishWarnings(form: BlogPostForm, locales: readonly string[]): BlogPublishWarning[] {
  const out: BlogPublishWarning[] = [];
  if (!form.cover_url) out.push({ kind: 'noCover' });
  for (const locale of formLocales(form, locales)) {
    const t = form.translations[locale];
    if (!t || !t.is_published || !isTranslationWritten(t)) continue;
    const count = countImagesWithoutAlt(t.body);
    if (count > 0) out.push({ kind: 'imagesNoAlt', locale, count });
  }
  return out;
}

// ─── Errors ─────────────────────────────────────────────────────────────────

const errCode = (err: unknown): string | undefined => {
  if (!isRecord(err) && !(err instanceof Error)) return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && code ? code : undefined;
};

/** `errors.<CODE>` when the code is translated, else `generic` (raw API text is never shown). */
export function blogErrorKey(err: unknown, hasTranslation: (code: string) => boolean): string {
  const code = errCode(err);
  return code && hasTranslation(code) ? code : 'generic';
}

/** The "edited elsewhere" answers (409). */
export function isBlogChanged(err: unknown): boolean {
  const code = errCode(err);
  return (
    code === 'BLOG_POST_CHANGED' ||
    code === 'BLOG_CATEGORY_CHANGED' ||
    code === 'BLOG_TAG_CHANGED' ||
    code === 'BLOG_AUTHOR_CHANGED'
  );
}

export function isBlogAppOff(err: unknown): boolean {
  return errCode(err) === 'STORE_APP_NOT_ENABLED';
}

/** Editor field ids an error can point at. */
export type BlogEditorField =
  | 'title'
  | 'slug'
  | 'excerpt'
  | 'body'
  | 'cover_alt'
  | 'meta_title'
  | 'meta_desc'
  | 'author'
  | 'cover'
  | 'category'
  | 'tags'
  | 'products'
  | 'schedule';

const TEXT_FIELDS: Record<string, BlogEditorField> = {
  excerpt: 'excerpt',
  meta_title: 'meta_title',
  meta_desc: 'meta_desc',
  cover_alt: 'cover_alt',
  author_name: 'author',
  author: 'author',
  title: 'title',
};

/**
 * Where a failed save points: the locale tab and field to open (friendly
 * errors rule). `params` of the error body carry `locale` / `field`.
 */
export function blogErrorTarget(err: unknown, primaryLocale: string): { locale: string | null; field: BlogEditorField | null } {
  const code = errCode(err);
  const payload = isRecord(err) && isRecord((err as Rec).payload) ? ((err as Rec).payload as Rec) : null;
  const params = payload && isRecord(payload.params) ? payload.params : isRecord(err) && isRecord((err as Rec).params) ? ((err as Rec).params as Rec) : {};
  const locale = typeof params.locale === 'string' && params.locale ? params.locale : null;
  switch (code) {
    case 'BLOG_TITLE_REQUIRED':
    case 'BLOG_TITLE_TOO_LONG':
      return { locale, field: 'title' };
    case 'BLOG_PRIMARY_TRANSLATION_REQUIRED':
      return { locale: locale ?? primaryLocale, field: 'title' };
    case 'BLOG_BODY_TOO_LONG':
    case 'BLOG_TOO_MANY_PRODUCT_EMBEDS':
      return { locale, field: 'body' };
    case 'BLOG_TEXT_TOO_LONG':
      return { locale, field: TEXT_FIELDS[str(params.field)] ?? null };
    case 'BLOG_COVER_INVALID':
      return { locale: null, field: 'cover' };
    case 'BLOG_CATEGORY_NOT_FOUND':
      return { locale: null, field: 'category' };
    case 'BLOG_AUTHOR_NOT_FOUND':
      return { locale: null, field: 'author' };
    case 'BLOG_TAG_INVALID':
    case 'BLOG_TOO_MANY_TAGS':
    case 'BLOG_TAG_NOT_FOUND':
    case 'BLOG_TAG_LIMIT':
      return { locale, field: 'tags' };
    case 'BLOG_TOO_MANY_PRODUCTS':
    case 'BLOG_PRODUCT_NOT_FOUND':
      return { locale: null, field: 'products' };
    case 'BLOG_SCHEDULE_INVALID':
      return { locale: null, field: 'schedule' };
    case 'BLOG_LOCALE_INVALID':
    case 'BLOG_LOCALE_DUPLICATE':
      return { locale, field: null };
    default:
      return { locale: null, field: null };
  }
}

/** Every error code of the design (4.4); each has an `errors.<CODE>` text. */
export const BLOG_ERROR_CODES = [
  'BLOG_NOT_FOUND',
  'BLOG_QUERY_INVALID',
  'BLOG_POST_NOT_FOUND',
  'BLOG_CATEGORY_NOT_FOUND',
  'BLOG_TAG_NOT_FOUND',
  'BLOG_POST_CHANGED',
  'BLOG_CATEGORY_CHANGED',
  'BLOG_TAG_CHANGED',
  'BLOG_CATEGORY_PARENT_INVALID',
  'BLOG_CATEGORY_TOO_DEEP',
  'BLOG_CATEGORY_ORDER_INVALID',
  'BLOG_TERM_TRANSLATION_REQUIRED',
  'BLOG_TAG_NAME_TAKEN',
  'BLOG_TITLE_REQUIRED',
  'BLOG_TITLE_TOO_LONG',
  'BLOG_LOCALE_INVALID',
  'BLOG_LOCALE_DUPLICATE',
  'BLOG_BODY_TOO_LONG',
  'BLOG_TEXT_TOO_LONG',
  'BLOG_COVER_INVALID',
  'BLOG_TAG_INVALID',
  'BLOG_TOO_MANY_TAGS',
  'BLOG_TOO_MANY_PRODUCTS',
  'BLOG_PRODUCT_NOT_FOUND',
  'BLOG_TOO_MANY_PRODUCT_EMBEDS',
  'BLOG_PRIMARY_TRANSLATION_REQUIRED',
  'BLOG_SCHEDULE_INVALID',
  'BLOG_CATEGORY_NAME_REQUIRED',
  'BLOG_POST_LIMIT',
  'BLOG_CATEGORY_LIMIT',
  'BLOG_TAG_LIMIT',
  'BLOG_FEATURED_LIMIT',
  'BLOG_REDIRECT_TARGET_INVALID',
  // M186 authors.
  'BLOG_AUTHOR_NOT_FOUND',
  'BLOG_AUTHOR_CHANGED',
  'BLOG_AUTHOR_NAME_REQUIRED',
  'BLOG_AUTHOR_SLUG_TAKEN',
  'BLOG_AUTHOR_LINK_INVALID',
  'BLOG_AUTHOR_AVATAR_INVALID',
  'BLOG_AUTHOR_LIMIT',
] as const;

// ─── Category tree (D19) ────────────────────────────────────────────────────

/** Name of a term in `locale`, else the primary locale, else any name. */
export function termName(
  translations: readonly { locale: string; name: string }[],
  locale: string,
  primaryLocale: string,
): string {
  const pick = (l: string) => translations.find((t) => t.locale === l && t.name.trim())?.name;
  return pick(locale) ?? pick(primaryLocale) ?? translations.find((t) => t.name.trim())?.name ?? '';
}

/**
 * Depth-first tree order (siblings by sort_order, then id). Orphans (parent
 * unknown) are treated as roots, so nothing disappears from the screen.
 */
export function categoryTreeOrder(cats: readonly OwnerCategory[]): OwnerCategory[] {
  const ids = new Set(cats.map((c) => c.id));
  const byParent = new Map<string | null, OwnerCategory[]>();
  for (const c of cats) {
    const parent = c.parent_id && ids.has(c.parent_id) && c.parent_id !== c.id ? c.parent_id : null;
    const list = byParent.get(parent) ?? [];
    list.push(c);
    byParent.set(parent, list);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.sort_order - b.sort_order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: OwnerCategory[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const c of byParent.get(parent) ?? []) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push({ ...c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 1);
  // A cycle in bad data: list the rest as roots.
  for (const c of cats) if (!seen.has(c.id)) out.push({ ...c, depth: 1, parent_id: null });
  return out;
}

/** Ids of every descendant of `id` (not `id` itself). */
export function categoryDescendants(cats: readonly OwnerCategory[], id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const current = stack.pop();
    for (const c of cats) {
      if (c.parent_id === current && !out.has(c.id) && c.id !== id) {
        out.add(c.id);
        stack.push(c.id);
      }
    }
  }
  return out;
}

/** Depth of a category (root = 1), following parents (cycle-safe). */
export function categoryDepth(cats: readonly OwnerCategory[], id: string): number {
  const byId = new Map(cats.map((c) => [c.id, c]));
  let depth = 0;
  let current: string | null = id;
  const seen = new Set<string>();
  while (current && byId.has(current) && !seen.has(current)) {
    seen.add(current);
    depth += 1;
    current = byId.get(current)!.parent_id;
  }
  return Math.max(1, depth);
}

/** Levels of the subtree rooted at `id` (a leaf = 1). */
export function categoryHeight(cats: readonly OwnerCategory[], id: string): number {
  let best = 1;
  const walk = (parent: string, level: number, seen: Set<string>) => {
    best = Math.max(best, level);
    for (const c of cats) {
      if (c.parent_id === parent && !seen.has(c.id)) {
        seen.add(c.id);
        walk(c.id, level + 1, seen);
      }
    }
  };
  walk(id, 1, new Set([id]));
  return best;
}

/** "Root › Child › Leaf" label of a category in `locale`. */
export function categoryPathLabel(
  cats: readonly OwnerCategory[],
  id: string,
  locale: string,
  primaryLocale: string,
): string {
  const byId = new Map(cats.map((c) => [c.id, c]));
  const names: string[] = [];
  let current: string | null = id;
  const seen = new Set<string>();
  while (current && byId.has(current) && !seen.has(current)) {
    seen.add(current);
    const c: OwnerCategory = byId.get(current)!;
    names.unshift(termName(c.translations, locale, primaryLocale) || '—');
    current = c.parent_id;
  }
  return names.join(' › ');
}

export type ParentBlockReason = 'self' | 'descendant' | 'tooDeep';

/**
 * Parent choices of a category dialog (`editingId` null = new category):
 * itself, its descendants and parents that would push the branch past
 * depth 3 are disabled with a reason (the API checks the same, 3.3).
 */
export function categoryParentOptions(
  cats: readonly OwnerCategory[],
  editingId: string | null,
  locale: string,
  primaryLocale: string,
): { id: string; label: string; depth: number; blocked: ParentBlockReason | null }[] {
  const ordered = categoryTreeOrder(cats);
  const descendants = editingId ? categoryDescendants(cats, editingId) : new Set<string>();
  const height = editingId ? categoryHeight(cats, editingId) : 1;
  return ordered.map((c) => {
    let blocked: ParentBlockReason | null = null;
    if (editingId && c.id === editingId) blocked = 'self';
    else if (descendants.has(c.id)) blocked = 'descendant';
    else if (c.depth + height > BLOG_LIMITS.categoryDepth) blocked = 'tooDeep';
    return { id: c.id, label: categoryPathLabel(cats, c.id, locale, primaryLocale), depth: c.depth, blocked };
  });
}

/**
 * `PUT /categories/order` body after moving a category among its siblings,
 * or null at the edge.
 */
export function moveCategoryAmongSiblings(
  cats: readonly OwnerCategory[],
  id: string,
  delta: -1 | 1,
): { parent_id: string | null; ids: string[] } | null {
  const self = cats.find((c) => c.id === id);
  if (!self) return null;
  const siblings = categoryTreeOrder(cats).filter((c) => (c.parent_id ?? null) === (self.parent_id ?? null));
  const index = siblings.findIndex((c) => c.id === id);
  const to = index + delta;
  if (index < 0 || to < 0 || to >= siblings.length) return null;
  return { parent_id: self.parent_id ?? null, ids: moveItem(siblings.map((c) => c.id), index, delta) };
}

/** Category options of the editor select: tree order, full path as label. */
export function categorySelectOptions(
  cats: readonly OwnerCategory[],
  locale: string,
  primaryLocale: string,
): { value: string; label: string; depth: number }[] {
  return categoryTreeOrder(cats).map((c) => ({
    value: c.id,
    label: categoryPathLabel(cats, c.id, locale, primaryLocale),
    depth: c.depth,
  }));
}

// ─── Blog settings (4.1, 9.2) ───────────────────────────────────────────────

export const BLOG_SETTINGS_DEFAULTS: BlogSettings = {
  title: {},
  description: {},
  show_author: true,
  show_reading_time: true,
  show_share: true,
  posts_per_page: 12,
  sidebar_widgets: [...BLOG_WIDGETS],
  sidebar_recent_count: 5,
  sidebar_category_counts: true,
  sidebar_tag_limit: 45,
};

export const BLOG_SETTINGS_RANGES = {
  posts_per_page: [6, 48],
  sidebar_recent_count: [1, 10],
  sidebar_tag_limit: [5, 45],
} as const;

const clampInt = (v: unknown, [min, max]: readonly [number, number], fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fallback;
  return Math.min(max, Math.max(min, n));
};

function localeTexts(v: unknown, max: number): Record<string, string> {
  if (!isRecord(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, text] of Object.entries(v)) {
    if (!LOCALE_RE.test(k) || typeof text !== 'string') continue;
    const t = text.trim().slice(0, max);
    if (t) out[k] = t;
  }
  return out;
}

/** Ordered distinct widget list; unknown values dropped. */
export function normalizeWidgets(v: unknown): BlogWidget[] {
  if (!Array.isArray(v)) return [...BLOG_WIDGETS];
  const out: BlogWidget[] = [];
  for (const w of v) if ((BLOG_WIDGETS as readonly unknown[]).includes(w) && !out.includes(w as BlogWidget)) out.push(w as BlogWidget);
  return out;
}

/** Stored settings with every default filled in. */
export function normalizeBlogSettings(raw: unknown): BlogSettings {
  const r = isRecord(raw) ? raw : {};
  const d = BLOG_SETTINGS_DEFAULTS;
  const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    title: localeTexts(r.title, BLOG_LIMITS.blogTitle),
    description: localeTexts(r.description, BLOG_LIMITS.blogDescription),
    show_author: flag(r.show_author, d.show_author),
    show_reading_time: flag(r.show_reading_time, d.show_reading_time),
    show_share: flag(r.show_share, d.show_share),
    posts_per_page: clampInt(r.posts_per_page, BLOG_SETTINGS_RANGES.posts_per_page, d.posts_per_page),
    sidebar_widgets: 'sidebar_widgets' in r ? normalizeWidgets(r.sidebar_widgets) : [...d.sidebar_widgets],
    sidebar_recent_count: clampInt(r.sidebar_recent_count, BLOG_SETTINGS_RANGES.sidebar_recent_count, d.sidebar_recent_count),
    sidebar_category_counts: flag(r.sidebar_category_counts, d.sidebar_category_counts),
    sidebar_tag_limit: clampInt(r.sidebar_tag_limit, BLOG_SETTINGS_RANGES.sidebar_tag_limit, d.sidebar_tag_limit),
  };
}

/** Full settings object to PUT (the API refuses unknown keys and replaces the whole object). */
export function blogSettingsBody(persisted: BlogSettings, patch: Partial<BlogSettings>): BlogSettings {
  return normalizeBlogSettings({ ...persisted, ...patch });
}

/** Switches a widget on (appended) or off. */
export function toggleWidget(list: readonly BlogWidget[], widget: BlogWidget, on: boolean): BlogWidget[] {
  const without = list.filter((w) => w !== widget);
  return on ? [...without, widget] : without;
}

/** Moves an enabled widget one place up (-1) or down (+1). */
export function moveWidget(list: readonly BlogWidget[], widget: BlogWidget, delta: -1 | 1): BlogWidget[] {
  return moveItem(list, list.indexOf(widget), delta);
}

// ─── Store timezone (5.1: the schedule is entered in the store timezone) ────

export const DEFAULT_STORE_TIMEZONE = 'Europe/Stockholm';

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function zonedFields(ms: number, tz: string): { y: number; mo: number; d: number; h: number; mi: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour') % 24, mi: get('minute') };
}

/** Offset of `tz` from UTC at instant `ms`, in ms (minute precision). */
function zoneOffsetMs(ms: number, tz: string): number {
  const f = zonedFields(ms, tz);
  const asUtc = Date.UTC(f.y, f.mo - 1, f.d, f.h, f.mi);
  return asUtc - Math.floor(ms / 60000) * 60000;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO instant -> `YYYY-MM-DDTHH:mm` wall time in `tz` (datetime-local value); '' when invalid. */
export function utcToZonedInput(iso: string | null | undefined, tz: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const f = zonedFields(ms, tz);
  return `${f.y}-${pad(f.mo)}-${pad(f.d)}T${pad(f.h)}:${pad(f.mi)}`;
}

/**
 * `YYYY-MM-DDTHH:mm` wall time in `tz` -> ISO instant (UTC), or null when
 * the value is not a date-time. A time skipped by a DST change moves forward
 * by the gap; an ambiguous one takes the first occurrence.
 */
export function zonedInputToUtc(value: string, tz: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(wall);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  // Two passes settle the offset around a DST change.
  const first = wall - zoneOffsetMs(wall, tz);
  const earlier = wall - zoneOffsetMs(first - 3 * 3600_000, tz);
  const candidates = [earlier, first].filter((ms, i, list) => list.indexOf(ms) === i).sort((a, b) => a - b);
  const exact = candidates.find((ms) => utcToZonedInput(new Date(ms).toISOString(), tz) === value.trim());
  // In a gap neither matches: the later candidate is the wall time moved forward.
  return new Date(exact ?? candidates[candidates.length - 1] ?? first).toISOString();
}

/** True when the browser zone differs from the store zone (one-line note, 5.1). */
export function timeZoneDiffers(storeTz: string, browserTz: string | null | undefined): boolean {
  return !!browserTz && browserTz !== storeTz;
}

// ─── Category and tag dialogs ───────────────────────────────────────────────

export interface TermTranslationForm {
  name: string;
  slug: string;
  description: string;
  meta_title: string;
  meta_desc: string;
}

export const emptyTermTranslation = (): TermTranslationForm => ({ name: '', slug: '', description: '', meta_title: '', meta_desc: '' });

/** Per-locale dialog form of a category or tag (every store locale gets an entry). */
export function termFormFrom(
  translations: readonly { locale: string; name: string; slug: string; description: string | null; meta_title?: string | null; meta_desc?: string | null }[],
  locales: readonly string[],
): Record<string, TermTranslationForm> {
  const out: Record<string, TermTranslationForm> = {};
  for (const l of locales) out[l] = emptyTermTranslation();
  for (const t of translations) {
    out[t.locale] = {
      name: t.name,
      slug: t.slug,
      description: t.description ?? '',
      meta_title: t.meta_title ?? '',
      meta_desc: t.meta_desc ?? '',
    };
  }
  return out;
}

/** Locales of a term form that will be sent: a name is what makes a translation. */
const writtenTerms = (form: Record<string, TermTranslationForm>) =>
  Object.entries(form).filter(([, t]) => t.name.trim() !== '');

export function categoryWriteBody(
  form: Record<string, TermTranslationForm>,
  parentId: string | null,
  expectedUpdatedAt?: string | null,
): BlogCategoryWrite {
  const body: BlogCategoryWrite = {
    parent_id: parentId,
    translations: writtenTerms(form).map(([locale, t]) => ({
      locale,
      name: t.name.trim(),
      slug: textOrNull(t.slug),
      description: textOrNull(t.description),
      meta_title: textOrNull(t.meta_title),
      meta_desc: textOrNull(t.meta_desc),
    })),
  };
  if (expectedUpdatedAt) body.expected_updated_at = expectedUpdatedAt;
  return body;
}

export function tagWriteBody(form: Record<string, TermTranslationForm>, expectedUpdatedAt?: string | null): BlogTagWrite {
  const body: BlogTagWrite = {
    translations: writtenTerms(form).map(([locale, t]) => ({
      locale,
      name: t.name.trim(),
      slug: textOrNull(t.slug),
      description: textOrNull(t.description),
    })),
  };
  if (expectedUpdatedAt) body.expected_updated_at = expectedUpdatedAt;
  return body;
}

/** True when the dialog has at least one named translation (BLOG_TERM_TRANSLATION_REQUIRED otherwise). */
export function termFormHasName(form: Record<string, TermTranslationForm>): boolean {
  return writtenTerms(form).length > 0;
}

// ─── Author dialog, picker and links (M186 8.1 / 8.2) ───────────────────────

export interface AuthorTranslationForm {
  name: string;
  job_title: string;
  bio: string;
}

export interface BlogAuthorForm {
  name: string;
  slug: string;
  /** True once the owner typed the slug (or the author is stored): it stops following the name. */
  slugTouched: boolean;
  avatar_url: string | null;
  /** Raw input of the order field. */
  sort_order: string;
  links: Record<BlogAuthorLinkKey, string>;
  translations: Record<string, AuthorTranslationForm>;
}

export const emptyAuthorTranslation = (): AuthorTranslationForm => ({ name: '', job_title: '', bio: '' });

const emptyAuthorLinks = (): Record<BlogAuthorLinkKey, string> =>
  Object.fromEntries(BLOG_AUTHOR_LINK_KEYS.map((k) => [k, ''])) as Record<BlogAuthorLinkKey, string>;

/** Dialog form of a stored author (null = new author; `name` prefills a new one). */
export function authorFormFromOwner(author: OwnerAuthor | null, locales: readonly string[], name = ''): BlogAuthorForm {
  const translations: Record<string, AuthorTranslationForm> = {};
  for (const l of locales) translations[l] = emptyAuthorTranslation();
  const links = emptyAuthorLinks();
  if (!author) return { name, slug: '', slugTouched: false, avatar_url: null, sort_order: '0', links, translations };
  for (const t of author.translations) {
    translations[t.locale] = { name: t.name ?? '', job_title: t.job_title ?? '', bio: t.bio ?? '' };
  }
  for (const key of BLOG_AUTHOR_LINK_KEYS) links[key] = author.links[key] ?? '';
  return {
    name: author.name,
    slug: author.slug,
    slugTouched: author.slug !== '',
    avatar_url: author.avatar_url,
    sort_order: String(author.sort_order),
    links,
    translations,
  };
}

/**
 * A typed profile link made absolute: trimmed; empty -> null; a value
 * without a scheme that looks like a host path (`instagram.com/anna`)
 * gets `https://`. Anything else (e.g. `javascript:`) is sent as typed and
 * refused by the API with BLOG_AUTHOR_LINK_INVALID.
 */
export function normaliseAuthorLink(raw: string | null | undefined): string | null {
  const v = String(raw ?? '').trim();
  if (!v) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
    // `host:port/...` has no scheme: treat it like a host path.
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+:\d+/i.test(v)) return v;
  }
  const bare = v.replace(/^\/\//, '');
  if (/^(www\.)?[^\s/?#@]+\.[a-z]{2,}([/:?#].*)?$/i.test(bare)) return `https://${bare}`;
  return v;
}

const clampOrder = (raw: string): number => {
  const n = Number(raw.trim());
  if (!Number.isFinite(n)) return 0;
  return Math.min(BLOG_LIMITS.authorOrderMax, Math.max(0, Math.trunc(n)));
};

/**
 * Body of POST / PUT /authors (full replace: every field sent; empty links
 * left out). `locales` (the store content locales) drops a stored
 * translation of a locale the store no longer has: the API would refuse it.
 */
export function authorWriteBody(
  form: BlogAuthorForm,
  expectedUpdatedAt?: string | null,
  locales?: readonly string[],
): BlogAuthorWrite {
  const links: Partial<Record<BlogAuthorLinkKey, string>> = {};
  for (const key of BLOG_AUTHOR_LINK_KEYS) {
    const v = normaliseAuthorLink(form.links[key]);
    if (v) links[key] = v;
  }
  const translations: BlogAuthorWrite['translations'] = [];
  for (const [locale, t] of Object.entries(form.translations)) {
    const name = textOrNull(t.name);
    const job = textOrNull(t.job_title);
    const bio = textOrNull(t.bio.replace(/\r\n?/g, '\n'));
    if (!name && !job && !bio) continue;
    if (locales && !locales.includes(locale)) continue;
    translations.push({ locale, name, job_title: job, bio });
  }
  const body: BlogAuthorWrite = {
    name: form.name.trim(),
    slug: form.slugTouched ? textOrNull(form.slug) : null,
    avatar_url: form.avatar_url || null,
    sort_order: clampOrder(form.sort_order),
    links,
    translations,
  };
  if (expectedUpdatedAt) body.expected_updated_at = expectedUpdatedAt;
  return body;
}

/** Slug shown under the name: the typed one, else the one the name gives (primary locale rules). */
export function authorSlugPreview(name: string, locale = '', slugInput = ''): string {
  return blogSlugFrom(slugInput.trim() ? slugInput : name, locale);
}

/** Display name of an author in `locale` (translation override, else base name). */
export function authorDisplayName(author: Pick<OwnerAuthor, 'name' | 'translations'>, locale: string): string {
  const own = author.translations.find((t) => t.locale === locale)?.name?.trim();
  return own || author.name;
}

/** Job title in `locale`, else the primary locale's, else ''. */
export function authorJobTitle(author: Pick<OwnerAuthor, 'translations'>, locale: string, primaryLocale: string): string {
  const pick = (l: string) => author.translations.find((t) => t.locale === l)?.job_title?.trim();
  return pick(locale) || pick(primaryLocale) || '';
}

/**
 * The stored author whose base name equals a typed legacy name (trimmed,
 * case-insensitive in the store's primary locale), first by list order; the
 * "Create author" button of a legacy post reuses it instead of a duplicate.
 */
export function findAuthorByName<T extends Pick<OwnerAuthor, 'name'>>(
  authors: readonly T[],
  name: string,
  locale: string,
): T | null {
  const lower = (v: string) => {
    try {
      return v.trim().toLocaleLowerCase(locale || undefined);
    } catch {
      return v.trim().toLowerCase();
    }
  };
  const key = lower(name);
  if (!key) return null;
  return authors.find((a) => lower(a.name) === key) ?? null;
}

/** Author dialog fields an error can point at (DOM id `blog-author-<field>[-<locale>]`). */
export type BlogAuthorField =
  | 'name'
  | 'slug'
  | 'avatar'
  | 'order'
  | 'locale_name'
  | 'job_title'
  | 'bio'
  | `link-${BlogAuthorLinkKey}`;

export const blogAuthorFieldId = (field: BlogAuthorField, locale?: string | null): string =>
  `blog-author-${field}${locale ? `-${locale}` : ''}`;

const AUTHOR_TEXT_FIELDS: Record<string, BlogAuthorField> = {
  name: 'name',
  locale_name: 'locale_name',
  job_title: 'job_title',
  bio: 'bio',
  slug: 'slug',
  avatar_url: 'avatar',
};

/** Where a failed author save points: locale tab (translation fields) and field. */
export function blogAuthorErrorTarget(err: unknown): { locale: string | null; field: BlogAuthorField | null } {
  const code = errCode(err);
  const payload = isRecord(err) && isRecord((err as Rec).payload) ? ((err as Rec).payload as Rec) : null;
  const params = payload && isRecord(payload.params) ? payload.params : isRecord(err) && isRecord((err as Rec).params) ? ((err as Rec).params as Rec) : {};
  const locale = typeof params.locale === 'string' && params.locale ? params.locale : null;
  const field = str(params.field);
  switch (code) {
    case 'BLOG_AUTHOR_NAME_REQUIRED':
      return { locale: null, field: 'name' };
    case 'BLOG_AUTHOR_SLUG_TAKEN':
      return { locale: null, field: 'slug' };
    case 'BLOG_AUTHOR_AVATAR_INVALID':
      return { locale: null, field: 'avatar' };
    case 'BLOG_AUTHOR_LINK_INVALID': {
      const key = field.startsWith('links.') ? field.slice(6) : field;
      return { locale: null, field: (BLOG_AUTHOR_LINK_KEYS as readonly string[]).includes(key) ? (`link-${key}` as BlogAuthorField) : null };
    }
    case 'BLOG_TEXT_TOO_LONG': {
      const f = AUTHOR_TEXT_FIELDS[field] ?? null;
      return { locale: f === 'name' || f === 'slug' || f === 'avatar' ? null : locale, field: f };
    }
    case 'BLOG_LOCALE_INVALID':
    case 'BLOG_LOCALE_DUPLICATE':
      return { locale, field: null };
    default:
      return { locale: null, field: null };
  }
}

// ─── Related product search ─────────────────────────────────────────────────

interface ProductSearchRow {
  id?: unknown;
  status?: unknown;
  translations?: Array<{ locale?: string | null; title?: string | null }> | null;
  images?: Array<{ url?: string | null }> | null;
  mockup_images?: Array<{ url?: string | null }> | null;
  product?: { images?: Array<{ url?: string | null }> | null } | null;
}

const rowsOf = (raw: unknown): ProductSearchRow[] => {
  const list = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.data) ? raw.data : [];
  return list.filter(isRecord) as ProductSearchRow[];
};

function rowTitle(row: ProductSearchRow, locale: string, primaryLocale: string): string {
  const list = Array.isArray(row.translations) ? row.translations : [];
  const hit =
    list.find((t) => t?.locale === locale && t.title) ??
    list.find((t) => t?.locale === primaryLocale && t.title) ??
    list.find((t) => t?.title);
  return hit?.title ?? '';
}

/**
 * Picker rows of the related products (D9): the owner's products
 * (`GET /products/mine`) and, on a marketplace store, the custom products
 * (`GET /custom-products`). Option value = `<kind>:<id>`.
 */
export function relatedProductOptions(
  products: unknown,
  customProducts: unknown,
  locale: string,
  primaryLocale: string,
): BlogProductChip[] {
  const out: BlogProductChip[] = [];
  const seen = new Set<string>();
  const push = (kind: BlogProductKind, row: ProductSearchRow, image: string | null | undefined) => {
    const id = typeof row.id === 'string' ? row.id : '';
    if (!id || seen.has(`${kind}:${id}`)) return;
    seen.add(`${kind}:${id}`);
    out.push({ kind, id, title: rowTitle(row, locale, primaryLocale) || id, image_url: image || null, status: typeof row.status === 'string' ? row.status : '' });
  };
  for (const row of rowsOf(products)) push('product', row, row.images?.[0]?.url);
  for (const row of rowsOf(customProducts)) push('custom_product', row, row.mockup_images?.[0]?.url ?? row.product?.images?.[0]?.url);
  return out;
}

export const productChipValue = (chip: Pick<BlogProductChip, 'kind' | 'id'>): string => `${chip.kind}:${chip.id}`;
