/**
 * Cleaning of pasted / dropped content (M176). Pure: slice in, slice out.
 *
 * - `media="none"`: every image, figure, embed and video is removed, so a
 *   text-only editor behaves as it did before the preservation schema.
 * - Images: only own-storage paths stay. A remote image is removed and
 *   counted (the editor shows a notice); it is never fetched. `data:` images
 *   stay in the slice for the upload plugin, which replaces them.
 * - `div` wrappers and foreign `class` values of the source page are dropped.
 */
import { Fragment, Slice } from '@tiptap/pm/model';
import type { Node as PMNode } from '@tiptap/pm/model';
import { isRteUploadPath } from '@multi-stores/core/rich-content';
import type { RteMediaMode } from '@multi-stores/core/rich-content';
import { RTE_FIGURE_NODE, RTE_IMAGE_NODE } from './imageNode.ts';
import { RTE_EMBED_NODE, RTE_VIDEO_NODE } from './mediaNodes.ts';

export interface PasteCleanOptions {
  media: RteMediaMode;
  /** Origins that serve our own `/uploads` (the API host); such absolute URLs become relative. */
  ownOrigins?: readonly string[];
}

export interface PasteCleanResult {
  slice: Slice;
  /** Images removed because they point at another site. */
  remoteImages: number;
}

const DIV_NODE = 'rteDiv';

/** Own-storage path of `src` (relative), or null for anything else. */
export function ownUploadPath(src: unknown, ownOrigins: readonly string[] = []): string | null {
  if (typeof src !== 'string') return null;
  let value = src.trim();
  for (const origin of ownOrigins) {
    const base = origin.replace(/\/+$/, '');
    if (base && value.toLowerCase().startsWith(`${base.toLowerCase()}/`)) {
      value = value.slice(base.length);
      break;
    }
  }
  return isRteUploadPath(value) ? value : null;
}

const isDataImage = (src: unknown) => typeof src === 'string' && /^data:image\//i.test(src.trim());

/** Keep only the editor's own classes on pasted media. */
const rteClasses = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const tokens = value.split(/\s+/).filter((t) => t.startsWith('rte-'));
  return tokens.length ? tokens.join(' ') : null;
};

export function cleanPastedSlice(slice: Slice, options: PasteCleanOptions): PasteCleanResult {
  const { media, ownOrigins = [] } = options;
  let remoteImages = 0;
  let changed = false;

  const mapNode = (node: PMNode): PMNode[] => {
    const name = node.type.name;

    if (name === RTE_IMAGE_NODE || name === RTE_FIGURE_NODE) {
      if (media === 'none') {
        changed = true;
        return [];
      }
      const src = node.attrs.src;
      if (isDataImage(src)) {
        // A captioned data image is reduced to the image; the upload plugin takes it from here.
        if (name === RTE_FIGURE_NODE) {
          changed = true;
          const imageType = node.type.schema.nodes[RTE_IMAGE_NODE];
          return imageType ? [imageType.create({ src, alt: node.attrs.alt })] : [];
        }
        return [node];
      }
      const own = ownUploadPath(src, ownOrigins);
      if (!own) {
        changed = true;
        remoteImages += 1;
        return [];
      }
      const attrs: Record<string, unknown> = { ...node.attrs, src: own, class: rteClasses(node.attrs.class) };
      if (name === RTE_FIGURE_NODE) attrs.imgClass = rteClasses(node.attrs.imgClass);
      const same = Object.keys(attrs).every((key) => attrs[key] === node.attrs[key]);
      if (same && name === RTE_IMAGE_NODE) return [node];
      changed = changed || !same;
      const content = name === RTE_FIGURE_NODE ? mapFragment(node.content) : node.content;
      return [node.type.create(attrs, content, node.marks)];
    }

    if (name === RTE_EMBED_NODE) {
      if (media === 'full') return [node];
      changed = true;
      return [];
    }

    if (name === RTE_VIDEO_NODE) {
      const src = ownUploadPath(node.attrs.src, ownOrigins);
      if (media !== 'full' || !src) {
        changed = true;
        return [];
      }
      const poster = ownUploadPath(node.attrs.poster, ownOrigins);
      if (src === node.attrs.src && poster === (node.attrs.poster ?? null)) return [node];
      changed = true;
      return [node.type.create({ ...node.attrs, src, poster })];
    }

    if (node.isText || node.isLeaf) {
      // A span class of the source page goes; its colours stay.
      const styled = node.marks.find((m) => m.type.name === 'textStyle' && m.attrs.class != null);
      if (!styled) return [node];
      changed = true;
      const attrs = { ...styled.attrs, class: null };
      // The colour attributes parse to an empty string when a span has none.
      const empty = Object.values(attrs).every((value) => !value);
      const marks = empty ? styled.removeFromSet(node.marks) : styled.type.create(attrs).addToSet(styled.removeFromSet(node.marks));
      return [node.mark(marks)];
    }

    const content = mapFragment(node.content);

    // A wrapper of the source page: keep what is inside it.
    if (name === DIV_NODE) {
      changed = true;
      const out: PMNode[] = [];
      content.forEach((child) => out.push(child));
      return out;
    }

    const attrs =
      node.attrs.class != null ? { ...node.attrs, class: null } : node.attrs;
    if (attrs !== node.attrs) changed = true;
    if (content === node.content && attrs === node.attrs) return [node];

    // A text block that only held removed media goes with it.
    if (node.isTextblock && node.content.size > 0 && content.size === 0) return [];

    if (node.type.validContent(content)) return [node.type.create(attrs, content, node.marks)];
    const filled = node.type.createAndFill(attrs, content, node.marks);
    return filled ? [filled] : [];
  };

  function mapFragment(fragment: Fragment): Fragment {
    const out: PMNode[] = [];
    let same = true;
    fragment.forEach((child) => {
      const mapped = mapNode(child);
      if (mapped.length !== 1 || mapped[0] !== child) same = false;
      out.push(...mapped);
    });
    return same ? fragment : Fragment.fromArray(out);
  }

  const content = mapFragment(slice.content);
  if (!changed && content === slice.content) return { slice, remoteImages };

  // Removing wrappers can make the old open depths too deep for the new content.
  const widest = Slice.maxOpen(content);
  const cleaned = new Slice(
    content,
    Math.min(slice.openStart, widest.openStart),
    Math.min(slice.openEnd, widest.openEnd),
  );
  return { slice: cleaned, remoteImages };
}
