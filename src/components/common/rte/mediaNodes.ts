/**
 * Embed (iframe) and uploaded-video nodes (M176). They are registered ONLY
 * for `media="full"` editors (review R1): every other editor keeps dropping
 * these tags, because its storefront render site has no consent facade.
 *
 * This file is the schema half: parse, serialise and a static preview. The
 * insert UI (link dialog, video upload) builds on `createRteEmbedNode` /
 * `createRteVideoNode`.
 *
 * Stored markup:
 *   <iframe src="https://www.youtube-nocookie.com/embed/<id>" | "https://player.vimeo.com/video/<id>?h=<hash>&dnt=1"
 *           width="560" height="315" title loading="lazy" allowfullscreen
 *           data-poster="/uploads/video-posters/<uuid>.webp">
 *   <video class="rte-video" src="/uploads/..." controls preload="metadata" playsinline
 *          poster="/uploads/..." width height></video>      (never autoplay / loop / muted)
 */
import { Node } from '@tiptap/core';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import {
  RTE_EMBED_HEIGHT,
  RTE_EMBED_WIDTH,
  RTE_VIDEO_CLASS,
  isRteEmbedPoster,
  isRteUploadPath,
  normalizeEmbedUrl,
  parseEmbedUrl,
} from '@multi-stores/core/rich-content';
import { cleanClassAttr } from './classAttr.ts';
import { withBaseClass } from './imageNode.ts';

export const RTE_EMBED_NODE = 'rteEmbed';
export const RTE_VIDEO_NODE = 'rteVideo';

export interface RteMediaNodeOptions {
  /** Display URL for a stored `/uploads/...` path. */
  resolveSrc: (src: string) => string;
  /** Double-click on the node (the embed opens its link dialog). */
  onEdit?: ((pos: number) => void) | null;
}

const defaultOptions = (): RteMediaNodeOptions => ({ resolveSrc: (src) => src, onEdit: null });

/** Play badge over the poster: the box is a picture of a player, never a player. */
function playBadge(): HTMLElement {
  const badge = document.createElement('span');
  badge.className = 'rte-node-media-play';
  badge.setAttribute('aria-hidden', 'true');
  return badge;
}

function bindEdit(dom: HTMLElement, getPos: (() => number | undefined) | boolean, onEdit: RteMediaNodeOptions['onEdit']) {
  if (!onEdit || typeof getPos !== 'function') return;
  dom.addEventListener('dblclick', (event) => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    event.preventDefault();
    onEdit(pos);
  });
}

type Read = (element: HTMLElement) => unknown;
const attr = (read: Read) => ({ default: null, rendered: false, parseHTML: read });

const pixels = (element: Element, name: 'width' | 'height'): number | null => {
  const raw = (element.getAttribute(name) || '').trim();
  if (!/^\d{1,5}$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return n > 0 ? n : null;
};

/** Source of a `<video>`: its own `src`, else the first `<source src>`. */
function videoSrc(element: Element): string | null {
  const own = (element.getAttribute('src') || '').trim();
  const src = own || (element.querySelector('source[src]')?.getAttribute('src') || '').trim();
  if (!src || /^(blob|data|javascript):/i.test(src)) return null;
  return src;
}

export const RteEmbed = Node.create<RteMediaNodeOptions>({
  name: RTE_EMBED_NODE,
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions: defaultOptions,
  addAttributes() {
    return {
      // Only the canonical embed URL of a known provider is ever kept.
      src: attr((el) => normalizeEmbedUrl(el.getAttribute('src'))),
      title: attr((el) => el.getAttribute('title')),
      poster: attr((el) => {
        const poster = el.getAttribute('data-poster');
        return isRteEmbedPoster(poster) ? poster : null;
      }),
    };
  },

  parseHTML() {
    return [
      {
        tag: 'iframe[src]',
        // An iframe of any other host is dropped (lower-priority ignore rule).
        getAttrs: (element: HTMLElement) => (normalizeEmbedUrl(element.getAttribute('src')) ? {} : false),
      },
    ];
  },

  renderHTML({ node }) {
    const out: Record<string, string> = {
      src: String(node.attrs.src ?? ''),
      width: String(RTE_EMBED_WIDTH),
      height: String(RTE_EMBED_HEIGHT),
    };
    if (node.attrs.title) out.title = String(node.attrs.title);
    out.loading = 'lazy';
    out.allowfullscreen = '';
    if (isRteEmbedPoster(node.attrs.poster)) out['data-poster'] = node.attrs.poster;
    return ['iframe', out];
  },

  // A static box: the dashboard never loads the third-party player.
  addNodeView() {
    return ({ node, getPos }) => {
      const box = document.createElement('div');
      box.className = 'rte-node-embed';
      box.contentEditable = 'false';
      bindEdit(box, getPos, this.options.onEdit);
      const paint = (n: PMNode) => {
        const embed = parseEmbedUrl(n.attrs.src);
        box.textContent = '';
        box.setAttribute('data-kind', embed?.kind ?? '');
        if (isRteEmbedPoster(n.attrs.poster)) {
          const img = document.createElement('img');
          img.setAttribute('src', this.options.resolveSrc(n.attrs.poster));
          img.setAttribute('alt', '');
          img.draggable = false;
          box.appendChild(img);
        }
        box.appendChild(playBadge());
        const label = document.createElement('span');
        label.className = 'rte-node-media-label';
        label.textContent = n.attrs.title ? String(n.attrs.title) : embed?.canonicalUrl ?? String(n.attrs.src ?? '');
        box.appendChild(label);
      };
      paint(node);
      return {
        dom: box,
        update: (next) => {
          if (next.type.name !== RTE_EMBED_NODE) return false;
          paint(next);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },
});

export const RteVideo = Node.create<RteMediaNodeOptions>({
  name: RTE_VIDEO_NODE,
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions: defaultOptions,
  addAttributes() {
    return {
      src: attr((el) => videoSrc(el)),
      poster: attr((el) => {
        const poster = (el.getAttribute('poster') || '').trim();
        return poster && !/^(blob|data|javascript):/i.test(poster) ? poster : null;
      }),
      width: attr((el) => pixels(el, 'width')),
      height: attr((el) => pixels(el, 'height')),
      class: attr((el) => cleanClassAttr(el.getAttribute('class'))),
    };
  },

  parseHTML() {
    return [{ tag: 'video', getAttrs: (element: HTMLElement) => (videoSrc(element) ? {} : false) }];
  },

  renderHTML({ node }) {
    const a = node.attrs;
    const out: Record<string, string> = {
      class: withBaseClass(typeof a.class === 'string' ? a.class : null, RTE_VIDEO_CLASS),
      src: String(a.src ?? ''),
      controls: '',
      preload: 'metadata',
      playsinline: '',
    };
    if (a.poster) out.poster = String(a.poster);
    if (a.width) out.width = String(a.width);
    if (a.height) out.height = String(a.height);
    return ['video', out];
  },

  // Poster (or a neutral box) only; nothing is downloaded or played in the editor.
  addNodeView() {
    return ({ node }) => {
      const box = document.createElement('div');
      box.className = 'rte-node-video';
      box.contentEditable = 'false';
      const paint = (n: PMNode) => {
        box.textContent = '';
        if (n.attrs.poster) {
          const img = document.createElement('img');
          img.setAttribute('src', this.options.resolveSrc(String(n.attrs.poster)));
          img.setAttribute('alt', '');
          img.draggable = false;
          box.appendChild(img);
        }
        box.appendChild(playBadge());
        const label = document.createElement('span');
        label.className = 'rte-node-media-label';
        label.textContent = String(n.attrs.src ?? '').split('/').pop() ?? '';
        box.appendChild(label);
      };
      paint(node);
      return {
        dom: box,
        update: (next) => {
          if (next.type.name !== RTE_VIDEO_NODE) return false;
          paint(next);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },
});

/** Embed node for a YouTube / Vimeo URL in any accepted shape (review R4: pass the returned `url`, not an id). */
export function createRteEmbedNode(
  schema: Schema,
  input: { url: string; title?: string | null; poster?: string | null },
): PMNode | null {
  const type = schema.nodes[RTE_EMBED_NODE];
  const src = normalizeEmbedUrl(input.url);
  if (!type || !src) return null;
  return type.create({
    src,
    title: input.title || null,
    poster: isRteEmbedPoster(input.poster) ? input.poster : null,
  });
}

/** Uploaded-video node; `src` and `poster` must be own-storage paths. */
export function createRteVideoNode(
  schema: Schema,
  input: { src: string; poster?: string | null; width?: number | null; height?: number | null },
): PMNode | null {
  const type = schema.nodes[RTE_VIDEO_NODE];
  if (!type || !isRteUploadPath(input.src)) return null;
  const px = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : null);
  return type.create({
    src: input.src,
    poster: isRteUploadPath(input.poster) ? input.poster : null,
    width: px(input.width),
    height: px(input.height),
    class: RTE_VIDEO_CLASS,
  });
}

/**
 * Insert a block node (embed, video) at `pos`. Inside a line of text the
 * line is split; at the start or end of a block the node goes before or
 * after it. Returns false when the schema has no place for it.
 */
export function insertRteBlockNode(tr: Transaction, pos: number, node: PMNode): boolean {
  const at = Math.max(0, Math.min(pos, tr.doc.content.size));
  const before = tr.steps.length;
  try {
    tr.replaceRangeWith(at, at, node);
  } catch {
    return false;
  }
  return tr.steps.length > before;
}

/** What the link dialog shows for a stored embed. */
export interface RteEmbedInfo {
  pos: number;
  /** Canonical embed URL, as stored in `src`. */
  src: string;
  /** Watch-page URL, for display in the link field. */
  url: string;
  title: string;
  poster: string | null;
}

export function readRteEmbed(state: EditorState, pos: number): RteEmbedInfo | null {
  if (pos < 0 || pos > state.doc.content.size) return null;
  const node = state.doc.nodeAt(pos);
  if (!node || node.type.name !== RTE_EMBED_NODE) return null;
  const embed = parseEmbedUrl(node.attrs.src);
  if (!embed) return null;
  return {
    pos,
    src: embed.embedUrl,
    url: embed.canonicalUrl,
    title: typeof node.attrs.title === 'string' ? node.attrs.title : '',
    poster: isRteEmbedPoster(node.attrs.poster) ? node.attrs.poster : null,
  };
}

/** Position of the selected embed, or null. */
export function selectedRteEmbedPos(state: EditorState): number | null {
  const { selection } = state;
  return selection instanceof NodeSelection && selection.node.type.name === RTE_EMBED_NODE ? selection.from : null;
}

/** Replace link, title and poster of the embed at `pos`. Null when `pos` holds no embed or the URL is not a video. */
export function updateRteEmbed(
  state: EditorState,
  pos: number,
  input: { url: string; title?: string | null; poster?: string | null },
): Transaction | null {
  if (!readRteEmbed(state, pos)) return null;
  const next = createRteEmbedNode(state.schema, input);
  if (!next) return null;
  return state.tr.setNodeMarkup(pos, undefined, next.attrs);
}

/** Delete the embed or uploaded video at `pos`. */
export function removeRteMediaNode(state: EditorState, pos: number): Transaction | null {
  if (pos < 0 || pos > state.doc.content.size) return null;
  const node = state.doc.nodeAt(pos);
  if (!node || (node.type.name !== RTE_EMBED_NODE && node.type.name !== RTE_VIDEO_NODE)) return null;
  return state.tr.delete(pos, pos + node.nodeSize);
}
