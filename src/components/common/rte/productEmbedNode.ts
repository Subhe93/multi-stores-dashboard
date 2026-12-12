/**
 * Product embed node of the blog editor (M184, D8). Registered only when the
 * editor is built with `productEmbeds: true`; every other editor keeps its
 * schema unchanged.
 *
 * Stored markup, exactly (9.4, attribute order as written, no other
 * attributes; always a top-level block):
 *   <figure class="ms-product-embed"><a href="product:<uuid>">LABEL</a></figure>
 * LABEL = product title at insert time (text only). The API sanitiser keeps
 * it unchanged; the storefront replaces it with a product card with a live
 * price, and any other renderer shows a plain product link.
 *
 * Pure TypeScript (no React): the node view is plain DOM, product data comes
 * through the `describe` option, so `productEmbed.test.mjs` runs it in jsdom.
 */
import { Node } from '@tiptap/core';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { formatProductRef, parseStoreLinkRef } from '@multi-stores/core/link-ref';

export const RTE_PRODUCT_EMBED_NODE = 'productEmbed';
export const PRODUCT_EMBED_CLASS = 'ms-product-embed';
/** Longest label kept in the markup (product titles are shorter in practice). */
export const PRODUCT_EMBED_LABEL_MAX = 200;

/** What the node view shows for an embedded product. */
export interface ProductEmbedInfo {
  title: string;
  imageUrl: string | null;
  price: string | null;
}

export interface ProductEmbedOptions {
  /**
   * Product data for the node view: info, null = missing (deleted / not the
   * owner's), or a rejected promise = lookup failed (the label is shown).
   */
  describe: ((id: string) => Promise<ProductEmbedInfo | null>) | null;
  /** Texts of the node view (dashboard UI locale). */
  labels: { remove: string; missing: string; badge: string };
}

const defaultOptions = (): ProductEmbedOptions => ({
  describe: null,
  labels: { remove: 'Remove', missing: 'Product not found', badge: 'Product' },
});

const cleanLabel = (value: unknown): string =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PRODUCT_EMBED_LABEL_MAX);

/** The product link of an embed figure: its only element child must be `a[href=product:<uuid>]`. */
function embedLink(element: HTMLElement): HTMLAnchorElement | null {
  if (!element.classList.contains(PRODUCT_EMBED_CLASS)) return null;
  const children = Array.from(element.children);
  if (children.length !== 1 || children[0]!.tagName !== 'A') return null;
  const link = children[0] as HTMLAnchorElement;
  return parseStoreLinkRef(link.getAttribute('href')) ? link : null;
}

/** The exact stored markup of an embed (9.4); used by tests. */
export function productEmbedMarkup(id: string, label: string): string {
  const doc = document.implementation.createHTMLDocument('');
  const figure = doc.createElement('figure');
  figure.setAttribute('class', PRODUCT_EMBED_CLASS);
  const a = doc.createElement('a');
  a.setAttribute('href', formatProductRef(id));
  a.textContent = cleanLabel(label);
  figure.appendChild(a);
  return figure.outerHTML;
}

export const ProductEmbed = Node.create<ProductEmbedOptions>({
  name: RTE_PRODUCT_EMBED_NODE,
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions: defaultOptions,
  addAttributes() {
    return {
      id: {
        default: null,
        rendered: false,
        parseHTML: (el: HTMLElement) => parseStoreLinkRef(embedLink(el)?.getAttribute('href'))?.id ?? null,
      },
      label: {
        default: '',
        rendered: false,
        parseHTML: (el: HTMLElement) => cleanLabel(embedLink(el)?.textContent),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: `figure.${PRODUCT_EMBED_CLASS}`,
        // Above the generic image figure rule (default 50).
        priority: 100,
        // A figure of that class without exactly one product link is not an embed.
        getAttrs: (element: HTMLElement) => (embedLink(element) ? {} : false),
      },
    ];
  },

  renderHTML({ node }) {
    return [
      'figure',
      { class: PRODUCT_EMBED_CLASS },
      ['a', { href: formatProductRef(String(node.attrs.id ?? '')) }, cleanLabel(node.attrs.label)],
    ];
  },

  addNodeView() {
    return ({ node, getPos, editor }) => {
      const box = document.createElement('div');
      box.className = 'rte-node-product-embed';
      box.contentEditable = 'false';
      box.setAttribute('data-product-id', String(node.attrs.id ?? ''));
      box.style.cssText =
        'display:flex;align-items:center;gap:12px;border:1px solid #e4e4e7;border-radius:8px;padding:8px 12px;margin:12px 0;background:#fafafa;';

      const thumb = document.createElement('div');
      thumb.style.cssText = 'width:48px;height:48px;flex:none;border-radius:6px;background:#e4e4e7;overflow:hidden;';
      const text = document.createElement('div');
      text.style.cssText = 'flex:1;min-width:0;';
      const badge = document.createElement('span');
      badge.style.cssText = 'display:block;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:#71717a;';
      badge.textContent = this.options.labels.badge;
      const title = document.createElement('span');
      title.style.cssText = 'display:block;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      const meta = document.createElement('span');
      meta.style.cssText = 'display:block;font-size:12px;color:#52525b;';
      text.append(badge, title, meta);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = this.options.labels.remove;
      remove.setAttribute('aria-label', this.options.labels.remove);
      remove.style.cssText = 'flex:none;width:24px;height:24px;border-radius:4px;border:1px solid #e4e4e7;background:#fff;cursor:pointer;';
      remove.addEventListener('mousedown', (event) => event.preventDefault());
      remove.addEventListener('click', (event) => {
        event.preventDefault();
        if (typeof getPos !== 'function') return;
        const pos = getPos();
        if (typeof pos !== 'number') return;
        const tr = removeProductEmbed(editor.state, pos);
        if (tr) editor.view.dispatch(tr);
      });

      box.append(thumb, text, remove);

      let current = node;
      let request = 0;
      const paint = (n: PMNode) => {
        current = n;
        title.textContent = cleanLabel(n.attrs.label);
        meta.textContent = '';
        thumb.textContent = '';
        const describe = this.options.describe;
        const id = String(n.attrs.id ?? '');
        if (!describe || !id) return;
        const mine = ++request;
        describe(id).then(
          (info) => {
            if (mine !== request) return;
            if (!info) {
              meta.textContent = this.options.labels.missing;
              meta.style.color = '#b91c1c';
              return;
            }
            meta.style.color = '#52525b';
            if (info.title) title.textContent = info.title;
            meta.textContent = info.price ?? '';
            if (info.imageUrl) {
              const img = document.createElement('img');
              img.setAttribute('src', info.imageUrl);
              img.setAttribute('alt', '');
              img.draggable = false;
              img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
              thumb.appendChild(img);
            }
          },
          () => {
            // Lookup failed: keep the stored label, show nothing alarming.
          },
        );
      };
      paint(node);
      return {
        dom: box,
        update: (next) => {
          if (next.type.name !== RTE_PRODUCT_EMBED_NODE) return false;
          if (next.attrs.id !== current.attrs.id || next.attrs.label !== current.attrs.label) paint(next);
          return true;
        },
        ignoreMutation: () => true,
        stopEvent: (event) => event.target === remove,
      };
    };
  },
});

/** A new embed node, or null for an id that is not a uuid. */
export function createProductEmbedNode(schema: Schema, input: { id: string; label: string }): PMNode | null {
  const type = schema.nodes[RTE_PRODUCT_EMBED_NODE];
  const ref = parseStoreLinkRef(formatProductRef(input.id));
  if (!type || !ref) return null;
  return type.create({ id: ref.id, label: cleanLabel(input.label) });
}

/**
 * Inserts the embed as a top-level block after the block that holds `pos`
 * (never inside a list, table or quote: 9.4). Returns false when it cannot.
 */
export function insertProductEmbed(tr: Transaction, pos: number, node: PMNode): boolean {
  const doc = tr.doc;
  const at = Math.max(0, Math.min(pos, doc.content.size));
  const $pos = doc.resolve(at);
  // Position after the top-level block that contains the cursor.
  const insertAt = $pos.depth >= 1 ? $pos.after(1) : at;
  try {
    tr.insert(insertAt, node);
  } catch {
    return false;
  }
  tr.setSelection(NodeSelection.create(tr.doc, insertAt));
  return true;
}

/** Transaction removing the embed at `pos`, or null when there is none. */
export function removeProductEmbed(state: EditorState, pos: number): Transaction | null {
  const node = state.doc.nodeAt(pos);
  if (!node || node.type.name !== RTE_PRODUCT_EMBED_NODE) return null;
  return state.tr.delete(pos, pos + node.nodeSize);
}

/** Distinct product ids embedded in a document (the API allows 20, 4.4). */
export function productEmbedIds(doc: PMNode): string[] {
  const out: string[] = [];
  doc.descendants((node) => {
    if (node.type.name === RTE_PRODUCT_EMBED_NODE && node.attrs.id && !out.includes(node.attrs.id)) out.push(node.attrs.id);
    return node.type.name !== RTE_PRODUCT_EMBED_NODE;
  });
  return out;
}
