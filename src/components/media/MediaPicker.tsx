'use client';

/**
 * Media picker seam (M176 phase 1, M179 phase 2).
 *
 * Callers use ONLY `pickMedia` and `uploadMedia`, and only the
 * `PickedMedia` shape. `pickMedia` opens the media library dialog when a
 * layout has mounted its host AND the API says the library is enabled for
 * this account (`GET /media/config`); otherwise it is the browser file
 * picker followed by an upload, exactly as in phase 1.
 *
 * `PickedMedia` deliberately has no UploadedFile id: a pick can come from
 * the listing, from the open product form or from a fresh upload, so the
 * relative URL is the only identity (review R14).
 */
import { ACCESS_TOKEN_KEY, API_ORIGIN, API_URL, authFetch } from '@/lib/api';
import { resolveMediaUrl } from '@/lib/media';
import { mapUploadFailure, UPLOAD_FILE_TOO_LARGE } from '@/lib/uploadError';
import { RTE_CONTENT_UPLOAD_FOLDER } from '@multi-stores/core/rich-content';
import { getMediaLibraryEnabled, peekMediaLibraryEnabled } from '@/lib/mediaLibraryConfig';
import { resolvePickMax, shouldOpenLibrary, type MediaTab } from '@/lib/mediaLibrary';
import { hasMediaLibraryHost, openMediaLibrary } from './mediaLibraryStore';
import { policyMaxMb, uploadPolicyFor } from './uploadPolicy';

export type MediaKind = 'image';

export interface PickedMedia {
  /** Relative own-storage URL (`/uploads/<folder>/<file>`), as it is stored in content. */
  url: string;
  /** Intrinsic pixels of the stored file; null when unknown. */
  width: number | null;
  height: number | null;
  /** Original file name (for alt-text suggestions and the phase 2 library). */
  name: string;
}

/** Where the pick comes from; the library uses it to scope and label the dialog. */
export interface MediaPickContext {
  /** e.g. 'rich-text', 'product-gallery', 'product-variant'. */
  source?: string;
  /**
   * Product the pick belongs to. A caller without a mounted product form
   * (the page builder) passes it explicitly; inside the product form the
   * registered scope (`useMediaScope`) already carries it.
   */
  productId?: string;
  [key: string]: string | undefined;
}

export const MEDIA_ERROR_TYPE = 'MEDIA_TYPE';
export const MEDIA_ERROR_GIF = 'MEDIA_GIF';
export const MEDIA_ERROR_TOO_LARGE = 'MEDIA_TOO_LARGE';

/** One file that could not be used. `code` is a `MEDIA_*` precheck code or an API error code. */
export class MediaUploadError extends Error {
  code?: string;
  /** Size cap in whole MB, for the "too large" codes. */
  maxMb?: number;
  status?: number;
  fileName: string;
  constructor(fileName: string, init: { code?: string; message?: string; maxMb?: number; status?: number }) {
    super(init.message || init.code || 'Upload failed');
    this.name = 'MediaUploadError';
    this.fileName = fileName;
    this.code = init.code;
    this.maxMb = init.maxMb;
    this.status = init.status;
  }
}

export interface MediaActionOptions {
  /** Called once per file that was refused or failed; the other files continue. */
  onError?: (error: MediaUploadError) => void;
}

export interface PickMediaOptions extends MediaActionOptions {
  kind?: MediaKind;
  multiple?: boolean;
  /** Upload folder; default `content` (rich text media). */
  folder?: string;
  context?: MediaPickContext;
  /** Library dialog only: the tab it opens on (default "Upload new"). */
  defaultTab?: MediaTab;
  /**
   * Library dialog only: most items of one pick when `multiple` is set.
   * Default: 10 for the `content` folder (the editor), no cap elsewhere.
   */
  max?: number;
  /**
   * The caller offers the library as its own action next to a direct upload
   * button ("Choose from library"). When the dialog cannot open, the pick
   * resolves `[]` instead of falling back to the file picker.
   */
  forceLibrary?: boolean;
}

/** Refusal of a file by the rule of `folder`, before any request. */
function precheck(file: File, folder: string): MediaUploadError | null {
  const policy = uploadPolicyFor(folder);
  const issue = policy.check(file);
  if (issue === 'gif') return new MediaUploadError(file.name, { code: MEDIA_ERROR_GIF });
  if (issue === 'type') return new MediaUploadError(file.name, { code: MEDIA_ERROR_TYPE });
  if (issue === 'size') return new MediaUploadError(file.name, { code: MEDIA_ERROR_TOO_LARGE, maxMb: policyMaxMb(policy) });
  return null;
}

/** Stored (relative) form of an upload URL: the API host is dropped, anything else is kept. */
function toStoredUrl(url: string): string {
  return url.startsWith(`${API_ORIGIN}/`) ? url.slice(API_ORIGIN.length) : url;
}

const positive = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null;

/** Pixel size of an image by loading it; used when the upload response carries none. */
function probeSize(url: string): Promise<{ width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    const src = resolveMediaUrl(url);
    if (!src || typeof Image === 'undefined') {
      resolve({ width: null, height: null });
      return;
    }
    const img = new Image();
    img.onload = () => resolve({ width: positive(img.naturalWidth), height: positive(img.naturalHeight) });
    img.onerror = () => resolve({ width: null, height: null });
    img.src = src;
  });
}

async function uploadOne(file: File, folder: string): Promise<PickedMedia> {
  const token = typeof window === 'undefined' ? null : window.localStorage.getItem(ACCESS_TOKEN_KEY);
  if (!token) throw new MediaUploadError(file.name, { status: 401 });
  const policy = uploadPolicyFor(folder);
  const body = new FormData();
  // `content`: the extension follows the type (the server decides by
  // extension). Other folders send the file under its own name.
  body.append('file', file, policy.uploadName(file));
  let res: Response;
  try {
    res = await authFetch(`${API_URL}/uploads?folder=${encodeURIComponent(folder)}`, token, { method: 'POST', body });
  } catch {
    throw new MediaUploadError(file.name, {});
  }
  // A 413 from nginx (above client_max_body_size) is an HTML page, not JSON.
  let json: Record<string, unknown> | null = null;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = null;
  }
  const data = json?.data as { url?: unknown; width?: unknown; height?: unknown } | undefined;
  if (!res.ok || typeof data?.url !== 'string' || !data.url) {
    const failure = mapUploadFailure(res.status, json, policy.maxBytes);
    throw new MediaUploadError(file.name, {
      code: failure.code,
      message: failure.message,
      maxMb: failure.code === UPLOAD_FILE_TOO_LARGE ? failure.maxMb : undefined,
      status: res.status,
    });
  }
  const url = toStoredUrl(data.url);
  let width = positive(data.width);
  let height = positive(data.height);
  if (width === null || height === null) ({ width, height } = await probeSize(url));
  return { url, width, height, name: file.name };
}

/**
 * Upload `files` to `folder` (default `content`). Files the folder's rule
 * (`uploadPolicy.ts`) does not take are refused before any request: for
 * `content` that is anything but PNG / JPEG / WebP up to the editor cap.
 * Resolves with the stored files in input order; failures go to `onError`.
 */
export async function uploadMedia(
  files: File[],
  folder: string = RTE_CONTENT_UPLOAD_FOLDER,
  options: MediaActionOptions = {},
): Promise<PickedMedia[]> {
  const out: PickedMedia[] = [];
  for (const file of files) {
    const refused = precheck(file, folder);
    if (refused) {
      options.onError?.(refused);
      continue;
    }
    try {
      out.push(await uploadOne(file, folder));
    } catch (err) {
      options.onError?.(err instanceof MediaUploadError ? err : new MediaUploadError(file.name, {}));
    }
  }
  return out;
}

function chooseFiles(multiple: boolean, accept: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve(input.files ? Array.from(input.files) : []);
    // Resolve when the dialog is dismissed, so callers awaiting this never hang.
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/**
 * True when this pick should open the library dialog. Synchronous on
 * purpose: the answer is read from the cache (the host asks for it when the
 * layout mounts) and never waited for, so with the library off or not known
 * yet the file picker opens in the same task as the click, as it did before
 * the library existed. An unknown answer is asked for in the background and
 * serves the next pick.
 */
function libraryAvailable(): boolean {
  if (!hasMediaLibraryHost()) return false;
  const known = peekMediaLibraryEnabled();
  if (known === null) void getMediaLibraryEnabled();
  return shouldOpenLibrary(true, known);
}

/** Fill in the pixel size of picked items that carry none (legacy and form-state items). */
async function withSizes(items: PickedMedia[]): Promise<PickedMedia[]> {
  return Promise.all(
    items.map(async (item) => {
      if (item.width !== null && item.height !== null) return item;
      const { width, height } = await probeSize(item.url);
      return { ...item, width, height };
    }),
  );
}

/**
 * Let the user choose media.
 *
 * With the library enabled and a host mounted: the media library dialog.
 * Otherwise (library off, answer not known yet, config request failed, no
 * host on this route): the browser file picker, then an upload, as in phase 1.
 *
 * The promise always settles. It resolves `[]` when the user cancels
 * (Escape, close button, backdrop, a dismissed file picker), on a route
 * change, when the host unmounts, and at once for a second call while a
 * dialog is open. Items are in click order and carry their pixel size when
 * it can be found.
 */
export async function pickMedia(options: PickMediaOptions = {}): Promise<PickedMedia[]> {
  const { multiple = false, folder = RTE_CONTENT_UPLOAD_FOLDER } = options;
  if (libraryAvailable()) {
    const picked = await openMediaLibrary({
      multiple,
      max: resolvePickMax(options.max, folder),
      folder,
      defaultTab: options.defaultTab,
      context: options.context,
    });
    return withSizes(picked);
  }
  if (options.forceLibrary) return [];
  const files = await chooseFiles(multiple, uploadPolicyFor(folder).accept);
  if (!files.length) return [];
  return uploadMedia(files, folder, { onError: options.onError });
}
