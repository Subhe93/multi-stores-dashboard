/**
 * Browser-side rules for an image that goes into rich text (M176).
 * Pure, no DOM: the server enforces its own limits; these only give a fast,
 * clear answer before any byte is sent.
 */

/** Raster types the editor accepts. No SVG (served as a download), no GIF. */
export const RTE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

/** Editor cap per image (the generic upload route allows more). */
export const RTE_IMAGE_MAX_BYTES = 15 * 1024 * 1024;

/** `data:` images uploaded from one paste (Word, Google Docs). */
export const RTE_PASTE_MAX_DATA_IMAGES = 10;

export type ContentImageIssue = 'type' | 'gif' | 'size';

const EXT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

/** MIME type of a file, from its `type` or (when the browser gives none) its extension. */
export function contentImageType(file: { name?: string; type?: string }): string {
  const type = (file.type || '').toLowerCase();
  if (type) return type === 'image/jpg' ? 'image/jpeg' : type;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name || '')?.[1]?.toLowerCase() ?? '';
  return EXT_TYPES[ext] ?? '';
}

/** Null when the file may be uploaded as a content image. */
export function checkContentImage(file: { name?: string; type?: string; size: number }): ContentImageIssue | null {
  const type = contentImageType(file);
  if (type === 'image/gif') return 'gif';
  if (!(RTE_IMAGE_TYPES as readonly string[]).includes(type)) return 'type';
  if (file.size > RTE_IMAGE_MAX_BYTES) return 'size';
  return null;
}

const TYPE_EXTS: Record<string, readonly string[]> = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/webp': ['webp'],
};

/**
 * File name to send with an accepted image. The server decides the type by
 * the extension, the browser by the MIME type: a JPEG named `photo.jfif` (or
 * a pasted file with no extension) is sent as `photo.jpg`, so a valid image
 * is not refused for its name. Other names are returned unchanged.
 */
export function contentImageUploadName(file: { name?: string; type?: string }): string {
  const name = file.name || 'image';
  const exts = TYPE_EXTS[contentImageType(file)];
  if (!exts) return name;
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  if (exts.includes(ext)) return name;
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name;
  return `${stem || 'image'}.${exts[0]}`;
}

/** True for a file the editor should treat as an image at all (drop / paste filter). */
export function isImageFile(file: { name?: string; type?: string }): boolean {
  return contentImageType(file).startsWith('image/');
}

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i;

/** Decoded bytes and MIME type of a base64 image `data:` URL, or null. */
export function decodeImageDataUrl(dataUrl: string): { type: string; bytes: Uint8Array } | null {
  const m = DATA_URL_RE.exec(dataUrl.trim());
  if (!m) return null;
  try {
    const binary = atob(m[2]!.replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return { type: m[1]!.toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1]!.toLowerCase(), bytes };
  } catch {
    return null;
  }
}

/** A pasted `data:` image as a File (named `pasted-<n>.<ext>`), or null when it cannot be decoded. */
export function dataUrlToFile(dataUrl: string, index = 1): File | null {
  const decoded = decodeImageDataUrl(dataUrl);
  if (!decoded || typeof File === 'undefined') return null;
  const ext = decoded.type === 'image/jpeg' ? 'jpg' : decoded.type.slice('image/'.length).replace(/[^a-z0-9]/g, '');
  // Copy into a fresh ArrayBuffer: File wants a plain buffer-backed part.
  const buffer = new ArrayBuffer(decoded.bytes.length);
  new Uint8Array(buffer).set(decoded.bytes);
  return new File([buffer], `pasted-${index}.${ext || 'img'}`, { type: decoded.type });
}
