/**
 * Pure helpers of the media library dialog (M179). No DOM, no React: they are
 * unit-tested with node.
 *
 * Identity of a file is its normalised upload KEY (`/uploads/<folder>/<file>`),
 * never the URL string: stored values can be relative or absolute (legacy rows
 * and `useImageUpload` results carry the API host).
 */

/** Folders a creator may pick from (mirror of the API listing allowlist). */
export const PICKABLE_FOLDERS = [
  'products',
  'custom-products',
  'custom-fields',
  'content',
  'imports',
  'page-blocks',
  'store-hero',
  'creator-categories',
] as const;

/** Raster file extensions the library lists in phase A. */
export const PICKABLE_EXTENSIONS = ['webp', 'png', 'jpg', 'jpeg'] as const;

/** A gallery pick below this long edge (px) gets a warning. */
export const LOW_RES_LONG_EDGE = 600;

export type MediaTab = 'product' | 'all' | 'upload';
export type MediaSourceFilter = 'all' | 'products' | 'content' | 'imports' | 'store';
export type MediaSort = 'newest' | 'oldest';
/** Where in the product form a local item was found. */
export type LocalOrigin = 'gallery' | 'variant' | 'option' | 'description';

export interface LibraryItem {
  /** Normalised key, `/uploads/<folder>/<file>`; the identity of the item. */
  key: string;
  /** Relative URL as it is stored in content (same value as `key`). */
  url: string;
  width: number | null;
  height: number | null;
  /** Original file name; `''` when unknown (never a generated file name). */
  name: string;
  /** Listing row id (absent on items that come from the form state). */
  id?: string;
  folder?: string;
  /** Source group of the listing (`products`, `content`, `imports`, `store`). */
  source?: string;
  createdAt?: string;
  /** Up to two of the caller's products that use the file. */
  products?: { id: string; title: string }[];
  productCount?: number;
  /** Set on items collected from the open product form. */
  origins?: LocalOrigin[];
}

/**
 * Our own upload hosts: one origin or host (`https://api.example.com`,
 * `api.example.com`, `localhost:3001`) or a list of them. The API accepts
 * several hosts as its own (`upload_hosts` of `GET /media/config`); the
 * dashboard must agree with it on which absolute URL is which file.
 */
export type OwnOrigins = string | readonly string[];

/** Lowercase `host[:port]` of an origin or a bare host; null when unreadable. */
const hostOf = (origin: string): string | null => {
  const value = origin.trim();
  if (!value) return null;
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).host.toLowerCase() || null;
  } catch {
    return null;
  }
};

const ownHosts = (origins: OwnOrigins): string[] =>
  (typeof origins === 'string' ? [origins] : origins).flatMap((origin) => {
    const host = typeof origin === 'string' ? hostOf(origin) : null;
    return host ? [host] : [];
  });

/**
 * Relative or own-host absolute upload URL → `/uploads/<folder>/<file>`.
 * Anything else (another host, a `data:` URL, a path outside `/uploads`) →
 * null. The scheme of an absolute URL is not compared (legacy `http://` rows).
 * `apiOrigin` is one own origin or the list of them.
 */
export function uploadKeyOf(url: string | null | undefined, apiOrigin: OwnOrigins): string | null {
  if (typeof url !== 'string') return null;
  let path = url.trim();
  if (!path) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) {
    if (!/^https?:\/\//i.test(path)) return null;
    let parsed: URL;
    try {
      parsed = new URL(path);
    } catch {
      return null;
    }
    if (!ownHosts(apiOrigin).includes(parsed.host.toLowerCase())) return null;
    path = parsed.pathname;
  } else {
    // Protocol-relative URLs name a host we cannot trust to be ours.
    if (path.startsWith('//')) return null;
    path = path.split(/[?#]/)[0]!;
    if (path.startsWith('uploads/')) path = `/${path}`;
  }
  if (!path.startsWith('/uploads/')) return null;
  const segments = path.slice('/uploads/'.length).split('/');
  // At least a folder and a file; no empty or dot segments.
  if (segments.length < 2) return null;
  if (segments.some((s) => !s || s === '.' || s === '..')) return null;
  return path;
}

/** Folder of a key (`''` for a key that is not `/uploads/<folder>/<file>`). */
export function folderOfKey(key: string): string {
  const segments = key.startsWith('/uploads/') ? key.slice('/uploads/'.length).split('/') : [];
  return segments.length >= 2 ? segments.slice(0, -1).join('/') : '';
}

const extensionOf = (key: string): string => /\.([a-z0-9]+)$/i.exec(key)?.[1]?.toLowerCase() ?? '';

/**
 * True for a key the library may offer: a folder of the creator allowlist and
 * a raster extension. Video posters, `.mp4` files, kit assets
 * (`template-imports/...`) and anything that is not a key are refused.
 */
export function isPickableKey(key: string | null | undefined): key is string {
  if (typeof key !== 'string' || !key.startsWith('/uploads/')) return false;
  if (!(PICKABLE_FOLDERS as readonly string[]).includes(folderOfKey(key))) return false;
  return (PICKABLE_EXTENSIONS as readonly string[]).includes(extensionOf(key));
}

const EXT_CONTENT_TYPES: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
};

/** Content type of an upload URL by its extension (`''` when unknown). */
export function contentTypeOfUrl(url: string): string {
  return EXT_CONTENT_TYPES[extensionOf(url.split(/[?#]/)[0] ?? '')] ?? '';
}

// ── Items of the open product form ("This product" tab) ─────────────────────

export interface LocalSnapshot {
  /** Product gallery rows. */
  images?: readonly { url?: string | null }[];
  /** Variant rows. */
  variants?: readonly { image_url?: string | null }[];
  /** Option config of the form; every string leaf is read (`imageMap` and others). */
  options?: unknown;
  /** Description HTML of every locale. */
  descriptions?: readonly (string | null | undefined)[];
}

const IMG_SRC_RE = /<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

const decodeAttr = (value: string): string =>
  value.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0*39;/g, "'");

/** `src` values of the `<img>` tags of an HTML string. */
export function imageSourcesOfHtml(html: string | null | undefined): string[] {
  if (!html) return [];
  const out: string[] = [];
  for (const m of html.matchAll(IMG_SRC_RE)) {
    const src = decodeAttr(m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (src) out.push(src);
  }
  return out;
}

function stringLeaves(value: unknown, out: string[], depth = 0): void {
  if (depth > 8) return;
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringLeaves(v, out, depth + 1);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) stringLeaves(v, out, depth + 1);
}

/**
 * Images the open product form holds (saved or not): gallery, variant
 * images, option value images and the images of every description. Only
 * pickable keys are kept; one item per key, in the order above.
 */
export function collectLocalItems(snapshot: LocalSnapshot, apiOrigin: OwnOrigins): LibraryItem[] {
  const byKey = new Map<string, LibraryItem>();
  const add = (value: string | null | undefined, origin: LocalOrigin) => {
    const key = uploadKeyOf(value, apiOrigin);
    if (!isPickableKey(key)) return;
    const found = byKey.get(key);
    if (found) {
      if (!found.origins!.includes(origin)) found.origins!.push(origin);
      return;
    }
    byKey.set(key, { key, url: key, width: null, height: null, name: '', folder: folderOfKey(key), origins: [origin] });
  };
  for (const img of snapshot.images ?? []) add(img?.url, 'gallery');
  for (const v of snapshot.variants ?? []) add(v?.image_url, 'variant');
  const leaves: string[] = [];
  stringLeaves(snapshot.options, leaves);
  for (const leaf of leaves) add(leaf, 'option');
  for (const html of snapshot.descriptions ?? []) for (const src of imageSourcesOfHtml(html)) add(src, 'description');
  return [...byKey.values()];
}

/**
 * Lists joined into one, one item per key. The first occurrence keeps its
 * place; missing facts (size, name, products) are filled from later ones.
 */
export function mergeItems(...lists: readonly (readonly LibraryItem[])[]): LibraryItem[] {
  const byKey = new Map<string, LibraryItem>();
  for (const list of lists) {
    for (const item of list) {
      const found = byKey.get(item.key);
      if (!found) {
        byKey.set(item.key, { ...item });
        continue;
      }
      if (found.width === null || found.height === null) {
        found.width = item.width;
        found.height = item.height;
      }
      if (!found.name && item.name) found.name = item.name;
      found.id ??= item.id;
      found.folder ??= item.folder;
      found.source ??= item.source;
      found.createdAt ??= item.createdAt;
      if (!found.products?.length && item.products?.length) found.products = item.products;
      found.productCount ??= item.productCount;
      if (item.origins?.length) found.origins = [...new Set([...(found.origins ?? []), ...item.origins])];
    }
  }
  return [...byKey.values()];
}

// ── Selection ───────────────────────────────────────────────────────────────

export interface SelectionOptions {
  multiple: boolean;
  /** Most items one pick may return (multiple only). */
  max?: number;
}

export type SelectionAction =
  | { type: 'toggle'; key: string }
  | { type: 'add'; keys: readonly string[] }
  | { type: 'clear' };

/** True when a multi selection cannot take another item. */
export function selectionFull(selected: readonly string[], options: SelectionOptions): boolean {
  if (!options.multiple) return false;
  return typeof options.max === 'number' && options.max > 0 && selected.length >= options.max;
}

/**
 * Selected keys in click order. Single: a click replaces the selection.
 * Multiple: a click toggles; past `max` nothing is added.
 */
export function selectionReducer(
  selected: readonly string[],
  action: SelectionAction,
  options: SelectionOptions,
): string[] {
  if (action.type === 'clear') return [];
  if (action.type === 'toggle') {
    if (!options.multiple) return [action.key];
    if (selected.includes(action.key)) return selected.filter((k) => k !== action.key);
    if (selectionFull(selected, options)) return [...selected];
    return [...selected, action.key];
  }
  if (!options.multiple) {
    const last = action.keys[action.keys.length - 1];
    return last ? [last] : [...selected];
  }
  const next = [...selected];
  for (const key of action.keys) {
    if (next.includes(key)) continue;
    if (selectionFull(next, options)) break;
    next.push(key);
  }
  return next;
}

/** Most items of one editor pick (plan 3.3; the gallery passes its own 20). */
export const EDITOR_PICK_MAX = 10;

/**
 * The cap of one pick: the caller's `max`, else the default of the folder
 * (`content` = the rich text editor), else none.
 */
export function resolvePickMax(max: number | undefined, folder: string): number | undefined {
  if (typeof max === 'number' && max > 0) return Math.floor(max);
  return folder === 'content' ? EDITOR_PICK_MAX : undefined;
}

/**
 * True when a pick opens the library dialog. An answer that is not known yet
 * (`null`: the config request is still running) counts as off for this pick:
 * the caller goes on to the file picker at once, inside the click, exactly as
 * before the library existed. The next pick uses the cached answer.
 */
export function shouldOpenLibrary(hasHost: boolean, known: boolean | null): boolean {
  return hasHost && known === true;
}

export type UploadOutcome =
  | { kind: 'finish'; keys: string[] }
  | { kind: 'select'; selected: string[] };

/**
 * What the dialog does when an upload ends. `selected` must be the selection
 * AT THAT MOMENT (tiles stay clickable while files upload), not the one the
 * upload started with. Everything stored and nothing else chosen: the upload
 * is the pick. Otherwise the stored files join the selection.
 */
export function uploadOutcome(
  selected: readonly string[],
  uploadedKeys: readonly string[],
  failures: number,
  options: SelectionOptions,
): UploadOutcome {
  if (failures === 0 && uploadedKeys.length > 0 && (!options.multiple || selected.length === 0)) {
    return { kind: 'finish', keys: [...uploadedKeys] };
  }
  return { kind: 'select', selected: selectionReducer(selected, { type: 'add', keys: uploadedKeys }, options) };
}

// ── Listing request and response ────────────────────────────────────────────

export interface ListQuery {
  q?: string;
  source?: MediaSourceFilter;
  sort?: MediaSort;
  cursor?: string | null;
  limit?: number;
}

export const LIST_PAGE_SIZE = 40;
const Q_MIN = 2;
const Q_MAX = 80;

/** Search text as the API accepts it (2-80 chars), or `''` when too short. */
export function normalizeSearch(q: string | null | undefined): string {
  const text = (q ?? '').trim().slice(0, Q_MAX).trim();
  return text.length >= Q_MIN ? text : '';
}

/** Query string of `GET /media` (without the leading `?`). Defaults are left out. */
export function buildListQuery(query: ListQuery = {}): string {
  const params = new URLSearchParams();
  const q = normalizeSearch(query.q);
  if (q) params.set('q', q);
  if (query.source && query.source !== 'all') params.set('source', query.source);
  if (query.sort === 'oldest') params.set('sort', 'oldest');
  if (query.cursor) params.set('cursor', query.cursor);
  const limit = Math.max(1, Math.min(100, Math.round(query.limit ?? LIST_PAGE_SIZE)));
  params.set('limit', String(limit));
  return params.toString();
}

const positiveInt = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null;

/**
 * One `MediaItem` of the API as a library item; null when the row is not
 * something the dialog may offer (not a key of our host, not pickable).
 */
export function mapApiItem(raw: unknown, apiOrigin: OwnOrigins): LibraryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const key = uploadKeyOf(typeof row.url === 'string' ? row.url : null, apiOrigin);
  if (!isPickableKey(key)) return null;
  const products = Array.isArray(row.products)
    ? row.products.flatMap((p) => {
        const product = p as Record<string, unknown> | null;
        return product && typeof product.id === 'string'
          ? [{ id: product.id, title: typeof product.title === 'string' ? product.title : '' }]
          : [];
      })
    : [];
  return {
    key,
    url: key,
    width: positiveInt(row.width),
    height: positiveInt(row.height),
    name: typeof row.name === 'string' ? row.name : '',
    id: typeof row.id === 'string' ? row.id : undefined,
    folder: typeof row.folder === 'string' ? row.folder : folderOfKey(key),
    source: typeof row.source === 'string' ? row.source : undefined,
    createdAt: typeof row.created_at === 'string' ? row.created_at : undefined,
    products,
    productCount: typeof row.product_count === 'number' ? row.product_count : products.length,
  };
}

export interface ListPage {
  items: LibraryItem[];
  nextCursor: string | null;
}

/** Body of `GET /media` (`{ data: { items, next_cursor } }`) as a page. */
export function parseListResponse(json: unknown, apiOrigin: OwnOrigins): ListPage {
  const body = (json && typeof json === 'object' ? (json as Record<string, unknown>) : {}) as Record<string, unknown>;
  const data = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
  const rows = Array.isArray(data.items) ? data.items : [];
  const items: LibraryItem[] = [];
  for (const row of rows) {
    const item = mapApiItem(row, apiOrigin);
    if (item) items.push(item);
  }
  return {
    items,
    nextCursor: typeof data.next_cursor === 'string' && data.next_cursor ? data.next_cursor : null,
  };
}

/**
 * Answer of `GET /media/config` as a switch. Anything that is not a 2xx with
 * `{ data: { enabled: true } }` (an older API's 404, a 403, a broken body)
 * means off.
 */
export function configEnabledFrom(status: number, json: unknown): boolean {
  if (status < 200 || status >= 300) return false;
  if (!json || typeof json !== 'object') return false;
  const body = json as Record<string, unknown>;
  const data = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
  return data.enabled === true;
}

/**
 * `upload_hosts` of a `GET /media/config` answer: the hosts the API treats as
 * its own for `/uploads/...` URLs. `[]` for an older API or a broken body.
 */
export function configHostsFrom(status: number, json: unknown): string[] {
  if (status < 200 || status >= 300) return [];
  if (!json || typeof json !== 'object') return [];
  const body = json as Record<string, unknown>;
  const data = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
  if (!Array.isArray(data.upload_hosts)) return [];
  return [...new Set(data.upload_hosts.flatMap((h) => (typeof h === 'string' && hostOf(h) ? [hostOf(h)!] : [])))];
}

/**
 * True when a `GET /media` answer says the library is off for this account
 * (the switch was turned off after the config was read). The dialog then
 * closes instead of offering a retry that can only fail again.
 */
export function isLibraryOffResponse(status: number, json: unknown): boolean {
  if (status !== 403) return false;
  const body = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const error = (body.error && typeof body.error === 'object' ? body.error : {}) as Record<string, unknown>;
  const code = body.code ?? error.code;
  // A 403 without a readable code is still a refusal of the listing.
  return code === undefined || code === 'MEDIA_LIBRARY_OFF';
}

// ── Results for the callers ─────────────────────────────────────────────────

export interface PickedLike {
  url: string;
  width: number | null;
  height: number | null;
  name: string;
}

/** The `PickedMedia` of a library item. */
export function toPicked(item: LibraryItem): PickedLike {
  return { url: item.url, width: item.width, height: item.height, name: item.name };
}

export interface UploadedImageLike {
  id: string;
  url: string;
  file_type: string;
  file_size: number;
}

let imageCounter = 0;

/**
 * A pick in the shape `useImageUpload` returns (the product form sites): a
 * client id and an ABSOLUTE url, as a fresh upload has today.
 */
export function toUploadedImage(
  picked: { url: string },
  apiOrigin: string,
  /** Every own host (default: only `apiOrigin`); the result always uses `apiOrigin`. */
  ownOrigins: OwnOrigins = apiOrigin,
): UploadedImageLike {
  const origin = apiOrigin.replace(/\/+$/, '');
  const key = uploadKeyOf(picked.url, ownOrigins);
  const url = key ? `${origin}${key}` : picked.url;
  imageCounter += 1;
  return {
    id: `img-${Date.now()}-${imageCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    url,
    file_type: contentTypeOfUrl(url),
    file_size: 0,
  };
}

const GENERATED_NAME_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$|^[0-9a-f]{16,}$|^\d{10,}$/i;

/**
 * Alt text suggested from a file name: the name without its extension, with
 * separators as spaces. An empty name (legacy and imported files) or a
 * generated one (UUID, hash, timestamp) gives no suggestion.
 */
export function altSuggestion(name: string | null | undefined): string {
  const base = (name ?? '').trim().replace(/\.[a-z0-9]{2,5}$/i, '');
  if (!base || GENERATED_NAME_RE.test(base)) return '';
  return base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** True when both sides are known and the long edge is below `min` px. */
export function isLowRes(item: { width: number | null; height: number | null }, min = LOW_RES_LONG_EDGE): boolean {
  if (item.width === null || item.height === null) return false;
  return Math.max(item.width, item.height) < min;
}

// ── Dialog behaviour ────────────────────────────────────────────────────────

export interface TabFacts {
  /** A product form registered a scope ("This product" exists). */
  hasScope: boolean;
  /** Items of the form state. */
  localCount: number;
  /** Items of the listing; null while it is not loaded yet. */
  allCount: number | null;
}

/**
 * The tab a dialog opens on: the caller's default, or, when that one would
 * be empty, the next non-empty tab (product → all → upload). An unloaded
 * listing counts as non-empty. "Upload new" is never empty.
 */
export function resolveInitialTab(defaultTab: MediaTab | undefined, facts: TabFacts): MediaTab {
  const order: MediaTab[] = ['product', 'all', 'upload'];
  const usable = (tab: MediaTab): boolean => {
    if (tab === 'product') return facts.hasScope && facts.localCount > 0;
    if (tab === 'all') return facts.allCount === null || facts.allCount > 0;
    return true;
  };
  const wanted = defaultTab ?? 'upload';
  for (const tab of order.slice(order.indexOf(wanted))) if (usable(tab)) return tab;
  return 'upload';
}

/**
 * Index the grid focus moves to for a key press, or null when the key is not
 * a navigation key. Left / right follow the reading direction.
 */
export function gridNavIndex(key: string, index: number, count: number, columns: number, rtl: boolean): number | null {
  if (count <= 0) return null;
  const cols = Math.max(1, columns);
  const clamp = (n: number) => Math.max(0, Math.min(count - 1, n));
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === forward) return clamp(index + 1);
  if (key === backward) return clamp(index - 1);
  if (key === 'ArrowDown') return index + cols < count ? index + cols : index;
  if (key === 'ArrowUp') return index - cols >= 0 ? index - cols : index;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** Source group of a folder, as the listing's `source` filter names it. */
export function sourceGroupOfFolder(folder: string | null | undefined): Exclude<MediaSourceFilter, 'all'> | null {
  switch (folder) {
    case 'products':
    case 'custom-products':
    case 'custom-fields':
      return 'products';
    case 'content':
      return 'content';
    case 'imports':
      return 'imports';
    case 'page-blocks':
    case 'store-hero':
    case 'creator-categories':
      return 'store';
    default:
      return null;
  }
}

// ── Rollout switch (`GET /media/config`) ────────────────────────────────────

export interface MediaConfigAnswer {
  status: number;
  json: unknown;
}

export interface MediaConfigStore {
  /** True when the library is enabled for the account of `token`. Never rejects. */
  get(token: string | null): Promise<boolean>;
  /** The cached answer for the account, or null when it is not known yet. */
  peek(token: string | null): boolean | null;
  /** `upload_hosts` of the cached answer (`[]` when unknown). */
  hosts(token: string | null): string[];
  /** The listing said the library is off: the answer becomes a known "off". */
  markOff(token: string | null): void;
  /** Forget the answer; the next `get` asks again. */
  reset(): void;
  /** Called whenever the answer may have changed; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/** A failed request (network, 5xx) is asked again after this long; a real answer is kept. */
export const CONFIG_RETRY_AFTER_MS = 60_000;

/** Subject of a JWT, so a refreshed token of the same account reuses the answer. */
function accountOfToken(token: string): string {
  try {
    const part = token.split('.')[1] ?? '';
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: unknown };
    if (typeof json.sub === 'string' && json.sub) return json.sub;
  } catch {
    // Not a JWT we can read: fall back to the token itself.
  }
  return token;
}

/**
 * One cached config answer per signed-in account, with subscribers, so a
 * component that shows a library control hides it the moment the answer
 * turns to "off". `load` performs the request (it may throw).
 */
export function createMediaConfigStore(
  load: (token: string) => Promise<MediaConfigAnswer>,
  now: () => number = Date.now,
): MediaConfigStore {
  interface Entry {
    account: string;
    promise: Promise<boolean>;
    /** Known answer; undefined while the request runs. */
    value?: boolean;
    hosts: string[];
    /** Set when the answer is a failure that may be asked again. */
    retryAt?: number;
  }
  let entry: Entry | null = null;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // A failing subscriber must not stop the others.
      }
    }
  };
  const current = (token: string | null): Entry | null =>
    token && entry && entry.account === accountOfToken(token) ? entry : null;

  return {
    get(token) {
      if (!token) return Promise.resolve(false);
      const account = accountOfToken(token);
      const stale = entry && entry.value === false && entry.retryAt !== undefined && now() >= entry.retryAt;
      if (entry && entry.account === account && !stale) return entry.promise;
      const next: Entry = { account, promise: Promise.resolve(false), hosts: [] };
      next.promise = (async () => {
        let value = false;
        try {
          const answer = await load(token);
          // 5xx may be temporary; 404 / 403 / 2xx are the API's answer.
          if (answer.status >= 500) next.retryAt = now() + CONFIG_RETRY_AFTER_MS;
          value = configEnabledFrom(answer.status, answer.json);
          next.hosts = configHostsFrom(answer.status, answer.json);
        } catch {
          next.retryAt = now() + CONFIG_RETRY_AFTER_MS;
        }
        // `markOff` may have answered while the request ran: "off" wins.
        if (next.value === undefined) next.value = value;
        if (entry === next) notify();
        return next.value;
      })();
      entry = next;
      return next.promise;
    },
    peek(token) {
      return current(token)?.value ?? null;
    },
    hosts(token) {
      return [...(current(token)?.hosts ?? [])];
    },
    markOff(token) {
      if (!token) return;
      const found = current(token);
      if (found) {
        if (found.value === false && found.retryAt === undefined) return;
        found.value = false;
        found.retryAt = undefined;
        found.promise = Promise.resolve(false);
      } else {
        entry = { account: accountOfToken(token), promise: Promise.resolve(false), value: false, hosts: [] };
      }
      notify();
    },
    reset() {
      entry = null;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
