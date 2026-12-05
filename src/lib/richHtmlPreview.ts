/**
 * Rich text shown read-only inside the dashboard (M176, review R7), e.g. a
 * provider's product description on the browse and review pages.
 *
 * Stored HTML keeps relative `/uploads/...` URLs, which the API host serves,
 * not the dashboard: they are made absolute here. An iframe never reaches
 * the page: the dashboard CSP (`frame-src 'self'`) blocks third-party
 * players anyway, and a preview must not load them. A YouTube / Vimeo embed
 * becomes an inert poster box (the editor's `rte-node-embed` look); any
 * other iframe is removed. Pure; the storefront has its own renderer.
 */
import { isRteEmbedPoster, parseEmbedUrl } from '@multi-stores/core/rich-content';

const MEDIA_TAG_RE = /<(img|video|source)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
const URL_ATTR_RE = /(\s(?:src|poster)\s*=\s*)(["'])(\/uploads\/[^"']*)\2/gi;
const IFRAME_RE = /<iframe\b(?:"[^"]*"|'[^']*'|[^>"'])*>(?:[\s\S]*?<\/iframe\s*>)?/gi;
const IFRAME_OPEN_RE = /^<iframe\b(?:"[^"]*"|'[^']*'|[^>"'])*>/i;

/** Raw (still entity-encoded) value of attribute `name` in an opening tag. */
function attrOf(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null;
}

/** An attribute value reused as element text: it may hold raw angle brackets and quotes. */
const asText = (value: string) => value.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function embedPreview(iframe: string, resolve: (path: string) => string): string {
  const open = IFRAME_OPEN_RE.exec(iframe)?.[0] ?? '';
  const embed = parseEmbedUrl(attrOf(open, 'src'));
  if (!embed) return '';
  const poster = attrOf(open, 'data-poster');
  const title = (attrOf(open, 'title') ?? '').trim();
  const image = isRteEmbedPoster(poster) ? `<img src="${asText(resolve(poster))}" alt="" loading="lazy">` : '';
  return (
    `<span class="rte-node-embed" data-kind="${embed.kind}">${image}`
    + '<span class="rte-node-media-play" aria-hidden="true"></span>'
    + `<span class="rte-node-media-label">${title ? asText(title) : embed.canonicalUrl}</span></span>`
  );
}

export function richHtmlForDashboard(html: string | null | undefined, resolve: (path: string) => string): string {
  if (!html) return '';
  return html
    .replace(IFRAME_RE, (iframe) => embedPreview(iframe, resolve))
    .replace(MEDIA_TAG_RE, (tag) =>
      // The poster of an embed preview is already absolute; only relative paths match.
      tag.replace(URL_ATTR_RE, (_all, lead: string, quote: string, path: string) => `${lead}${quote}${resolve(path)}${quote}`),
    );
}
