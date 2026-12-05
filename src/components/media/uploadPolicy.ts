/**
 * Upload rules of the media picker, by target folder (M179).
 * Pure, no DOM: the server enforces its own limits; these only give a fast,
 * clear answer before any byte is sent.
 *
 * - `content` (rich text media): PNG / JPEG / WebP, 15 MB, and the file name
 *   follows the type. This is the M176 editor rule, unchanged.
 * - every other folder: the generic upload rule (PNG / JPEG / WebP / SVG,
 *   50 MB, the file keeps its own name).
 * - GIF is refused everywhere.
 */
import {
  RTE_IMAGE_MAX_BYTES,
  RTE_IMAGE_TYPES,
  checkContentImage,
  contentImageUploadName,
} from '../common/rte/contentImage.ts';

/** Same value as `RTE_CONTENT_UPLOAD_FOLDER` of the shared core package. */
export const CONTENT_UPLOAD_FOLDER = 'content';

/** Cap of `POST /uploads` (API `UPLOAD_MAX_BYTES`). */
export const GENERIC_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

export const GENERIC_UPLOAD_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'] as const;

export type UploadIssue = 'type' | 'gif' | 'size';

interface FileLike {
  name?: string;
  type?: string;
  size: number;
}

export interface UploadPolicy {
  /** `content` for the strict editor rule, `generic` for everything else. */
  kind: 'content' | 'generic';
  /** Accepted MIME types. */
  types: readonly string[];
  maxBytes: number;
  /** Value for `<input type="file" accept>`. */
  accept: string;
  /** Null when the file may be uploaded. */
  check: (file: FileLike) => UploadIssue | null;
  /** File name sent with the upload. */
  uploadName: (file: { name?: string; type?: string }) => string;
}

const GENERIC_EXT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  gif: 'image/gif',
};

/** MIME type of a file, from its `type` or (when the browser gives none) its extension. */
function genericType(file: { name?: string; type?: string }): string {
  const type = (file.type || '').toLowerCase();
  if (type) return type === 'image/jpg' ? 'image/jpeg' : type;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name || '')?.[1]?.toLowerCase() ?? '';
  return GENERIC_EXT_TYPES[ext] ?? '';
}

function checkGeneric(file: FileLike): UploadIssue | null {
  const type = genericType(file);
  if (type === 'image/gif') return 'gif';
  if (!(GENERIC_UPLOAD_IMAGE_TYPES as readonly string[]).includes(type)) return 'type';
  if (file.size > GENERIC_UPLOAD_MAX_BYTES) return 'size';
  return null;
}

const CONTENT_POLICY: UploadPolicy = {
  kind: 'content',
  types: RTE_IMAGE_TYPES,
  maxBytes: RTE_IMAGE_MAX_BYTES,
  accept: RTE_IMAGE_TYPES.join(','),
  check: checkContentImage,
  uploadName: contentImageUploadName,
};

const GENERIC_POLICY: UploadPolicy = {
  kind: 'generic',
  types: GENERIC_UPLOAD_IMAGE_TYPES,
  maxBytes: GENERIC_UPLOAD_MAX_BYTES,
  accept: GENERIC_UPLOAD_IMAGE_TYPES.join(','),
  check: checkGeneric,
  uploadName: (file) => file.name || 'image',
};

/** The upload rule of `folder`. */
export function uploadPolicyFor(folder: string | null | undefined): UploadPolicy {
  return folder === CONTENT_UPLOAD_FOLDER ? CONTENT_POLICY : GENERIC_POLICY;
}

/** Size cap of a policy in whole MB (for messages). */
export function policyMaxMb(policy: UploadPolicy): number {
  return Math.round(policy.maxBytes / (1024 * 1024));
}
