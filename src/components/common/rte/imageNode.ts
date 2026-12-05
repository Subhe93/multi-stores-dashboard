/**
 * Image and captioned-image nodes of the rich text editor (M176).
 *
 * Stored markup (names from `@multi-stores/core/rich-content`):
 *   <img class="rte-img [rte-align-*] [rte-size-*]" src="/uploads/content/x.webp"
 *        alt width height loading="lazy" decoding="async">
 *   <figure class="rte-figure [align] [size]"><img class="rte-img" ...><figcaption>text</figcaption></figure>
 *   <a href><img ...></a>            (the link mark on the image)
 *
 * `image` is an inline atom, so an image inside a line of text, inside a
 * link or inside a table cell stays where it was. `figure` is a block whose
 * content is the caption.
 *
 * An image that has no `rte-size-*` class has `size: null` and keeps its
 * natural / attribute size (review R5). Classes the editor does not know are
 * kept as they are.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Fragment } from '@tiptap/pm/model';
import type { Mark, Node as PMNode, Schema } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import {
  RTE_ALIGN_CLASS_PREFIX,
  RTE_FIGURE_CLASS,
  RTE_IMG_CLASS,
  RTE_SIZE_CLASS_PREFIX,
  readRteAlign,
  readRteSize,
  writeRteClasses,
} from '@multi-stores/core/rich-content';
import type { RteAlign, RteSize } from '@multi-stores/core/rich-content';
import { cleanClassAttr } from './classAttr.ts';

export const RTE_IMAGE_NODE = 'image';
export const RTE_FIGURE_NODE = 'figure';

export interface RteImageOptions {
  /** Display URL for a stored `src` (the dashboard's media resolver). The stored value is never changed. */
  resolveSrc: (src: string) => string;
  /** Double-click on an image: open its settings. */
  onEdit: ((pos: number) => void) | null;
  /** Placeholder text of an empty caption. */
  captionPlaceholder: string;
}

const defaultOptions = (): RteImageOptions => ({
  resolveSrc: (src) => src,
  onEdit: null,
  captionPlaceholder: '',
});

/** Class string without the align / size tokens (those live in their own attributes). */
function restClasses(className: string | null | undefined): string | null {
  const cleaned = cleanClassAttr(className);
  if (!cleaned) return null;
  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => !t.startsWith(RTE_ALIGN_CLASS_PREFIX) && !t.startsWith(RTE_SIZE_CLASS_PREFIX));
  return tokens.length ? tokens.join(' ') : null;
}

/** `base` first, then every other stored class (no duplicates). */
export function withBaseClass(className: string | null | undefined, base: string): string {
  const tokens = (className || '').split(/\s+/).filter(Boolean);
  return [base, ...tokens.filter((t) => t !== base)].join(' ');
}

function pixelAttr(element: Element, name: 'width' | 'height'): number | null {
  const raw = (element.getAttribute(name) || '').trim();
  if (!/^\d{1,5}$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return n > 0 ? n : null;
}

/** A `src` the image node accepts. `blob:` never enters a document. */
function usableSrc(element: Element | null): string | null {
  const src = (element?.getAttribute('src') || '').trim();
  if (!src || /^blob:/i.test(src)) return null;
  return src;
}

/**
 * True for a figure this node can hold without losing anything: exactly one
 * image (optionally inside one link) and at most one caption, nothing else.
 * A gallery (nested figures), a second image or loose text is NOT this node:
 * the figure tag is then dropped by the parser and each image / text block
 * inside stays as its own node.
 */
export function isSimpleImageFigure(element: Element): boolean {
  if (element.querySelector('figure')) return false;
  const images = element.querySelectorAll('img');
  if (images.length !== 1 || !usableSrc(images[0]!)) return false;
  let imageHolders = 0;
  let captions = 0;
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === 3) {
      if ((child.textContent || '').trim()) return false;
      continue;
    }
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'img') imageHolders += 1;
    else if (tag === 'a' && el.children.length === 1 && el.firstElementChild!.tagName.toLowerCase() === 'img' && !(el.textContent || '').trim()) {
      imageHolders += 1;
    } else if (tag === 'figcaption' && !el.querySelector('img')) captions += 1;
    else return false;
  }
  return imageHolders === 1 && captions <= 1;
}

/**
 * Class list after the settings dialog. The base class makes the element a
 * block on the storefront, so it is added only with an align / size preset;
 * an alt-only or link-only change leaves an imported image's classes (and
 * its place inside a line of text) as they were.
 */
function classAfterEdit(className: string | null | undefined, base: string, values: { align: unknown; size: unknown }): string | null {
  if (values.align || values.size) return withBaseClass(className, base);
  return className || null;
}

function imgDomAttrs(attrs: Record<string, unknown>, className: string | null) {
  const out: Record<string, string> = {};
  if (className) out.class = className;
  out.src = String(attrs.src ?? '');
  out.alt = attrs.alt == null ? '' : String(attrs.alt);
  if (attrs.title) out.title = String(attrs.title);
  if (attrs.width) out.width = String(attrs.width);
  if (attrs.height) out.height = String(attrs.height);
  out.loading = 'lazy';
  out.decoding = 'async';
  return out;
}

const mediaClass = (className: unknown, align: unknown, size: unknown): string | null =>
  writeRteClasses(typeof className === 'string' ? className : '', {
    align: (align as RteAlign | null) ?? null,
    size: (size as RteSize | null) ?? null,
  }) || null;

const externalLink = (href: string) =>
  /^https?:\/\//i.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {};

type Read = (element: HTMLElement) => unknown;
/** Attribute read by `read` and written only by the node's own renderHTML. */
const attr = (read: Read) => ({ default: null, rendered: false, parseHTML: read });

/** Attributes of an image, read from the `<img>` that `imgOf` finds and the classes of `classOf`. */
const sharedAttributes = (imgOf: (el: HTMLElement) => Element | null, classesOf: (el: HTMLElement) => (string | null)[]) => ({
  src: attr((el) => usableSrc(imgOf(el))),
  alt: attr((el) => imgOf(el)?.getAttribute('alt') ?? null),
  title: attr((el) => imgOf(el)?.getAttribute('title') ?? null),
  width: attr((el) => {
    const img = imgOf(el);
    return img ? pixelAttr(img, 'width') : null;
  }),
  height: attr((el) => {
    const img = imgOf(el);
    return img ? pixelAttr(img, 'height') : null;
  }),
  align: attr((el) => classesOf(el).map(readRteAlign).find((v) => v !== null) ?? null),
  size: attr((el) => classesOf(el).map(readRteSize).find((v) => v !== null) ?? null),
  class: attr((el) => restClasses(el.getAttribute('class'))),
});

function bindEdit(dom: HTMLElement, getPos: (() => number | undefined) | boolean, onEdit: RteImageOptions['onEdit']) {
  if (!onEdit || typeof getPos !== 'function') return;
  dom.addEventListener('dblclick', (event) => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    event.preventDefault();
    onEdit(pos);
  });
}

function applyImgView(img: HTMLImageElement, attrs: Record<string, unknown>, className: string | null, resolveSrc: (src: string) => string) {
  img.className = className ?? '';
  const display = resolveSrc(String(attrs.src ?? ''));
  if (img.getAttribute('src') !== display) {
    img.classList.remove('rte-ui-broken');
    img.setAttribute('src', display);
  }
  img.setAttribute('alt', attrs.alt == null ? '' : String(attrs.alt));
  if (attrs.width) img.setAttribute('width', String(attrs.width));
  else img.removeAttribute('width');
  if (attrs.height) img.setAttribute('height', String(attrs.height));
  else img.removeAttribute('height');
}

export const RteImage = Node.create<RteImageOptions>({
  name: RTE_IMAGE_NODE,
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  selectable: true,

  addOptions: defaultOptions,
  addAttributes() {
    return sharedAttributes(
      (el) => el,
      (el) => [el.getAttribute('class')],
    );
  },

  parseHTML() {
    return [{ tag: 'img[src]', getAttrs: (element: HTMLElement) => (usableSrc(element) ? {} : false) }];
  },

  renderHTML({ node }) {
    return ['img', imgDomAttrs(node.attrs, mediaClass(node.attrs.class, node.attrs.align, node.attrs.size))];
  },

  addNodeView() {
    return ({ node, getPos }) => {
      const img = document.createElement('img');
      img.draggable = true;
      img.addEventListener('error', () => img.classList.add('rte-ui-broken'));
      const paint = (n: PMNode) =>
        applyImgView(img, n.attrs, mediaClass(n.attrs.class, n.attrs.align, n.attrs.size), this.options.resolveSrc);
      paint(node);
      bindEdit(img, getPos, this.options.onEdit);
      return {
        dom: img,
        update: (next) => {
          if (next.type.name !== RTE_IMAGE_NODE) return false;
          paint(next);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },
});

export const RteFigure = Node.create<RteImageOptions>({
  name: RTE_FIGURE_NODE,
  group: 'block',
  content: 'inline*',
  draggable: true,
  defining: true,
  isolating: true,

  addOptions: defaultOptions,
  addAttributes() {
    const imgOf = (el: HTMLElement) => el.querySelector('img');
    return {
      // Align and size sit on the figure; an image that carried them itself still counts.
      ...sharedAttributes(imgOf, (el) => [el.getAttribute('class'), imgOf(el)?.getAttribute('class') ?? null]),
      /** Classes of the inner `<img>` (the figure's own are in `class`). */
      imgClass: attr((el) => restClasses(imgOf(el)?.getAttribute('class'))),
      href: attr((el) => {
        const link = imgOf(el)?.closest('a');
        return link && el.contains(link) ? link.getAttribute('href') || null : null;
      }),
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure',
        // A figure that wraps something else (a table, a video, a gallery,
        // two images, loose text) is not this node.
        getAttrs: (element: HTMLElement) => (isSimpleImageFigure(element) ? {} : false),
        // Only the caption is content; a figure without one gets an empty caption.
        contentElement: (element) => {
          const el = element as HTMLElement;
          return el.querySelector('figcaption') ?? el.ownerDocument.createElement('figcaption');
        },
      },
    ];
  },

  renderHTML({ node }) {
    const a = node.attrs;
    const img: [string, Record<string, string>] = [
      'img',
      imgDomAttrs(a, typeof a.imgClass === 'string' && a.imgClass ? a.imgClass : null),
    ];
    const figureClass = mediaClass(a.class, a.align, a.size);
    const href = typeof a.href === 'string' ? a.href : '';
    return [
      'figure',
      mergeAttributes(figureClass ? { class: figureClass } : {}),
      href ? ['a', { href, ...externalLink(href) }, img] : img,
      ['figcaption', 0],
    ];
  },

  addNodeView() {
    return ({ node, getPos }) => {
      const figure = document.createElement('figure');
      const img = document.createElement('img');
      img.contentEditable = 'false';
      img.draggable = false;
      img.addEventListener('error', () => img.classList.add('rte-ui-broken'));
      const caption = document.createElement('figcaption');
      if (this.options.captionPlaceholder) caption.setAttribute('data-placeholder', this.options.captionPlaceholder);
      figure.append(img, caption);
      const paint = (n: PMNode) => {
        figure.className = mediaClass(n.attrs.class, n.attrs.align, n.attrs.size) ?? '';
        applyImgView(img, n.attrs, typeof n.attrs.imgClass === 'string' ? n.attrs.imgClass : null, this.options.resolveSrc);
        caption.classList.toggle('rte-ui-empty', n.content.size === 0);
      };
      paint(node);
      bindEdit(img, getPos, this.options.onEdit);
      return {
        dom: figure,
        contentDOM: caption,
        update: (next) => {
          if (next.type.name !== RTE_FIGURE_NODE) return false;
          paint(next);
          return true;
        },
        // Only changes inside the caption are document edits.
        ignoreMutation: (mutation) =>
          !caption.contains(mutation.target) || (mutation.type === 'attributes' && mutation.target === caption),
      };
    };
  },
});

// ── Reading and changing an image from the settings dialog ──────────────────

export interface RteImageValues {
  alt: string;
  align: RteAlign | null;
  /** null = no preset: natural / attribute size. */
  size: RteSize | null;
  /** True = `<figure>` with a caption, false = plain image. */
  caption: boolean;
  /** '' = no link. */
  href: string;
}

export interface RteImageInfo extends RteImageValues {
  pos: number;
  src: string;
}

const linkMarkOf = (node: PMNode): Mark | undefined => node.marks.find((m) => m.type.name === 'link');

/** Values of the image or figure at `pos`, or null when there is none. */
export function readRteImage(state: EditorState, pos: number): RteImageInfo | null {
  if (pos < 0 || pos > state.doc.content.size) return null;
  const node = state.doc.nodeAt(pos);
  if (!node) return null;
  const a = node.attrs;
  const base = {
    pos,
    src: String(a.src ?? ''),
    alt: a.alt == null ? '' : String(a.alt),
    align: (a.align as RteAlign | null) ?? null,
    size: (a.size as RteSize | null) ?? null,
  };
  if (node.type.name === RTE_IMAGE_NODE) {
    return { ...base, caption: false, href: String(linkMarkOf(node)?.attrs.href ?? '') };
  }
  if (node.type.name === RTE_FIGURE_NODE) {
    return { ...base, caption: true, href: String(a.href ?? '') };
  }
  return null;
}

/** Position of the image / figure the selection is on (or inside, for a caption), else null. */
export function selectedRteImagePos(state: EditorState): number | null {
  const { selection } = state;
  const node = state.doc.nodeAt(selection.from);
  if (node && selection.to === selection.from + node.nodeSize) {
    if (node.type.name === RTE_IMAGE_NODE || node.type.name === RTE_FIGURE_NODE) return selection.from;
  }
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === RTE_FIGURE_NODE) return $from.before(depth);
  }
  return null;
}

function imageMarks(schema: Schema, node: PMNode | null, href: string): Mark[] {
  const kept = (node?.marks ?? []).filter((m) => m.type.name !== 'link');
  const linkType = schema.marks.link;
  if (!href || !linkType) return [...kept];
  return linkType.create({ href }).addToSet(kept) as Mark[];
}

/**
 * Transaction that applies the dialog values to the image / figure at `pos`
 * (including the image <-> figure switch of the caption toggle), or null when
 * there is no image there or the change does not fit the document.
 */
export function applyRteImageValues(state: EditorState, pos: number, values: RteImageValues): Transaction | null {
  const node = pos >= 0 && pos <= state.doc.content.size ? state.doc.nodeAt(pos) : null;
  if (!node) return null;
  const { schema } = state;
  const imageType = schema.nodes[RTE_IMAGE_NODE];
  const figureType = schema.nodes[RTE_FIGURE_NODE];
  const paragraphType = schema.nodes.paragraph;
  if (!imageType || !figureType || !paragraphType) return null;
  const href = values.href.trim();
  const common = { alt: values.alt, align: values.align, size: values.size };
  const tr = state.tr;
  try {
    if (node.type === imageType) {
      if (!values.caption) {
        const kept = classAfterEdit(node.attrs.class as string | null, RTE_IMG_CLASS, values);
        tr.setNodeMarkup(pos, null, { ...node.attrs, ...common, class: kept }, imageMarks(schema, node, href));
        return tr;
      }
      // Image -> captioned figure is a layout change the user asked for.
      const imgClass = withBaseClass(node.attrs.class as string | null, RTE_IMG_CLASS);
      const figure = figureType.create(
        {
          src: node.attrs.src,
          title: node.attrs.title,
          width: node.attrs.width,
          height: node.attrs.height,
          ...common,
          class: RTE_FIGURE_CLASS,
          imgClass,
          href: href || null,
        },
        Fragment.empty,
      );
      const $pos = state.doc.resolve(pos);
      const parent = $pos.parent;
      const holder = $pos.depth > 0 ? $pos.node($pos.depth - 1) : null;
      const index = $pos.depth > 0 ? $pos.index($pos.depth - 1) : 0;
      // A paragraph holding only this image becomes the figure; otherwise the
      // figure goes right after the block the image was in.
      if (holder && parent.type === paragraphType && parent.childCount === 1 && holder.canReplaceWith(index, index + 1, figureType)) {
        tr.replaceWith($pos.before(), $pos.after(), figure);
        return tr;
      }
      let after: number | null = null;
      for (let depth = $pos.depth; depth >= 1; depth -= 1) {
        const container = $pos.node(depth - 1);
        const at = $pos.indexAfter(depth - 1);
        if (container.canReplaceWith(at, at, figureType)) {
          after = $pos.after(depth);
          break;
        }
      }
      if (after === null) return null;
      tr.delete(pos, pos + node.nodeSize);
      tr.insert(tr.mapping.map(after), figure);
      return tr;
    }
    if (node.type === figureType) {
      if (values.caption) {
        tr.setNodeMarkup(pos, null, {
          ...node.attrs,
          ...common,
          class: classAfterEdit(node.attrs.class as string | null, RTE_FIGURE_CLASS, values),
          imgClass: classAfterEdit(node.attrs.imgClass as string | null, RTE_IMG_CLASS, values),
          href: href || null,
        });
        return tr;
      }
      const image = imageType.create(
        {
          src: node.attrs.src,
          title: node.attrs.title,
          width: node.attrs.width,
          height: node.attrs.height,
          ...common,
          class: withBaseClass(node.attrs.imgClass as string | null, RTE_IMG_CLASS),
        },
        null,
        imageMarks(schema, null, href),
      );
      tr.replaceWith(pos, pos + node.nodeSize, paragraphType.create(null, image));
      return tr;
    }
  } catch {
    return null;
  }
  return null;
}

/** Transaction that removes the image / figure at `pos`, or null. */
export function removeRteImage(state: EditorState, pos: number): Transaction | null {
  const node = pos >= 0 && pos <= state.doc.content.size ? state.doc.nodeAt(pos) : null;
  if (!node || (node.type.name !== RTE_IMAGE_NODE && node.type.name !== RTE_FIGURE_NODE)) return null;
  return state.tr.delete(pos, pos + node.nodeSize);
}

export interface RteNewImage {
  /** Relative own-storage URL (`/uploads/content/<file>.webp`). */
  url: string;
  width?: number | null;
  height?: number | null;
  alt?: string;
}

/** Image node for a freshly uploaded file: `rte-img`, no align, no size preset. */
export function createRteImageNode(schema: Schema, media: RteNewImage): PMNode | null {
  const imageType = schema.nodes[RTE_IMAGE_NODE];
  if (!imageType || !media.url) return null;
  const px = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : null);
  return imageType.create({
    src: media.url,
    alt: media.alt ?? '',
    width: px(media.width),
    height: px(media.height),
    class: RTE_IMG_CLASS,
  });
}

/**
 * Insert `node` (an inline image) at `pos`, wrapping it in a paragraph when
 * that position only takes blocks. Returns false when it does not fit.
 */
export function insertInlineNode(tr: Transaction, pos: number, node: PMNode): boolean {
  const at = Math.max(0, Math.min(pos, tr.doc.content.size));
  const $pos = tr.doc.resolve(at);
  const paragraphType = tr.doc.type.schema.nodes.paragraph;
  try {
    if ($pos.parent.inlineContent) tr.insert(at, node);
    else if (paragraphType) tr.insert(at, paragraphType.create(null, node));
    else return false;
    return true;
  } catch {
    return false;
  }
}
