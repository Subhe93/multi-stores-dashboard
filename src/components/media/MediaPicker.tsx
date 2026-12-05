'use client';

/**
 * Media picker seam (M176, phase 1 of 3).
 *
 * Callers (today: the rich text editor) use ONLY `pickMedia` and
 * `uploadMedia`, and only the `PickedMedia` shape. Phase 1 fills them with
 * the browser file picker and the generic upload route. Phase 2 replaces the
 * inside of `pickMedia` with the media-library dialog; callers do not change.
 *
 * `PickedMedia` deliberately has no UploadedFile id: the phase 2 listing is a
 * union of several sources (uploads, imported media, product images), so the
 * relative URL is the only identity (review R14).
 */
import { ACCESS_TOKEN_KEY, API_ORIGIN, API_URL, authFetch } from '@/lib/api';
import { resolveMediaUrl } from '@/lib/media';
import { mapUploadFailure, UPLOAD_FILE_TOO_LARGE } from '@/lib/uploadError';
import { RTE_CONTENT_UPLOAD_FOLDER } from '@multi-stores/core/rich-content';
import { checkContentImage, contentImageUploadName, RTE_IMAGE_MAX_BYTES, RTE_IMAGE_TYPES } from '@/components/common/rte/contentImage';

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

/** Where the pick comes from; phase 2 uses it to filter and scope the library. */
export interface MediaPickContext {
  /** e.g. 'product-description'. */
  source?: string;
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
}

const MAX_MB = Math.round(RTE_IMAGE_MAX_BYTES / (1024 * 1024));

function precheck(file: File): MediaUploadError | null {
  const issue = checkContentImage(file);
  if (issue === 'gif') return new MediaUploadError(file.name, { code: MEDIA_ERROR_GIF });
  if (issue === 'type') return new MediaUploadError(file.name, { code: MEDIA_ERROR_TYPE });
  if (issue === 'size') return new MediaUploadError(file.name, { code: MEDIA_ERROR_TOO_LARGE, maxMb: MAX_MB });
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
  const body = new FormData();
  // The extension follows the type (the server decides by extension).
  body.append('file', file, contentImageUploadName(file));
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
    const failure = mapUploadFailure(res.status, json, RTE_IMAGE_MAX_BYTES);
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
 * Upload `files` to `folder` (default `content`). Files that are not PNG /
 * JPEG / WebP or are above the editor cap are refused before any request.
 * Resolves with the stored files in input order; failures go to `onError`.
 */
export async function uploadMedia(
  files: File[],
  folder: string = RTE_CONTENT_UPLOAD_FOLDER,
  options: MediaActionOptions = {},
): Promise<PickedMedia[]> {
  const out: PickedMedia[] = [];
  for (const file of files) {
    const refused = precheck(file);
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

function chooseFiles(multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = RTE_IMAGE_TYPES.join(',');
    input.multiple = multiple;
    input.onchange = () => resolve(input.files ? Array.from(input.files) : []);
    // Resolve when the dialog is dismissed, so callers awaiting this never hang.
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/**
 * Let the user choose media. Phase 1: the browser file picker, then an
 * upload. Resolves with an empty list when the user cancels.
 */
export async function pickMedia(options: PickMediaOptions = {}): Promise<PickedMedia[]> {
  const { multiple = false, folder = RTE_CONTENT_UPLOAD_FOLDER } = options;
  const files = await chooseFiles(multiple);
  if (!files.length) return [];
  return uploadMedia(files, folder, { onError: options.onError });
}
