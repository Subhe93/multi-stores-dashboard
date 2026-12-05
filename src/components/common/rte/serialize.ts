/**
 * HTML output of the preservation schema (M176).
 *
 * ProseMirror's own serialisation changes stored tables (every cell wrapped
 * in a paragraph, `thead` merged into `tbody`) and adds a trailing empty
 * paragraph after a final block. This pass undoes those three things so a
 * description that is opened and edited keeps its markup (review R8).
 */
import { DOMSerializer } from '@tiptap/pm/model';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { RTE_ROW_SECTION_ATTR } from './blocks.ts';

const hasNoAttributes = (el: Element) => el.attributes.length === 0;

function restoreTableSections(table: Element, doc: Document) {
  const tbody = Array.from(table.children).find((c) => c.tagName === 'TBODY');
  if (!tbody) return;
  const rows = Array.from(tbody.children).filter((c) => c.tagName === 'TR');
  let thead: Element | null = null;
  let tfoot: Element | null = null;
  for (const row of rows) {
    const section = row.getAttribute(RTE_ROW_SECTION_ATTR);
    row.removeAttribute(RTE_ROW_SECTION_ATTR);
    if (section === 'head') {
      thead ??= doc.createElement('thead');
      thead.appendChild(row);
    } else if (section === 'foot') {
      tfoot ??= doc.createElement('tfoot');
      tfoot.appendChild(row);
    }
  }
  if (thead) table.insertBefore(thead, tbody);
  if (tfoot) table.appendChild(tfoot);
  if (!tbody.children.length) tbody.remove();
}

/** `<td><p>x</p></td>` -> `<td>x</td>` when the paragraph is the only child and carries nothing. */
function unwrapCellParagraph(cell: Element) {
  if (cell.childNodes.length !== 1) return;
  const only = cell.firstElementChild;
  if (!only || only.tagName !== 'P' || !hasNoAttributes(only)) return;
  while (only.firstChild) cell.insertBefore(only.firstChild, only);
  only.remove();
}

/** Applied to the detached output tree; exported for tests. */
export function postProcessRteDom(root: Element, doc: Document) {
  // Never let an in-flight or unusable image source reach stored HTML.
  root.querySelectorAll('img').forEach((img) => {
    const src = (img.getAttribute('src') || '').trim().toLowerCase();
    if (!src || src.startsWith('data:') || src.startsWith('blob:')) img.remove();
  });
  root.querySelectorAll('table').forEach((table) => restoreTableSections(table, doc));
  root.querySelectorAll('td, th').forEach(unwrapCellParagraph);
  // Any section marker left on a row outside a table body.
  root.querySelectorAll(`[${RTE_ROW_SECTION_ATTR}]`).forEach((el) => el.removeAttribute(RTE_ROW_SECTION_ATTR));
  // The trailing paragraph ProseMirror keeps after a final table / figure / div.
  const last = root.lastElementChild;
  const prev = last?.previousElementSibling;
  if (last && prev && last.tagName === 'P' && prev.tagName !== 'P' && hasNoAttributes(last) && !last.childNodes.length) {
    last.remove();
  }
}

/**
 * Serialise a document of the preservation schema. Uses a detached HTML
 * document, so building `<img>` elements here never starts a network request.
 */
export function serializeRteDoc(doc: PMNode, schema: Schema): string {
  const inert = document.implementation.createHTMLDocument('');
  const fragment = DOMSerializer.fromSchema(schema).serializeFragment(doc.content, { document: inert });
  const root = inert.createElement('div');
  root.appendChild(fragment);
  postProcessRteDom(root, inert);
  return root.innerHTML;
}
