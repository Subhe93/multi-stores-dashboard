/**
 * Preserve-only block nodes (M176, review R8): `div` wrappers and tables.
 * They exist so stored content survives an edit. There is no toolbar for
 * them; table cells stay editable.
 */
import { mergeAttributes, Node } from '@tiptap/core';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { cleanClassAttr } from './classAttr.ts';

/** Attribute the serialiser uses to rebuild `<thead>` / `<tfoot>`; never stored. */
export const RTE_ROW_SECTION_ATTR = 'data-rte-section';

/**
 * A `div` wrapper with its class. Pasted content never creates one (the
 * paste cleaner unwraps it), so only loaded or hand-written HTML has it.
 *
 * It also carries the "drop this tag" rules of the schema: media tags no
 * node claims (an `iframe` or `video` in a text-only editor, a video with no
 * usable source) are skipped with their fallback text.
 */
export const RteDiv = Node.create({
  name: 'rteDiv',
  group: 'block',
  content: 'block+',
  defining: true,
  // Below every specific node, so a div another node claims is not taken here.
  priority: 40,
  addAttributes() {
    return {
      class: {
        default: null,
        parseHTML: (element: HTMLElement) => cleanClassAttr(element.getAttribute('class')),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.class ? { class: String(attributes.class) } : {},
      },
    };
  },
  parseHTML() {
    return [
      { tag: 'div' },
      { tag: 'iframe', ignore: true, priority: 1 },
      { tag: 'video', ignore: true, priority: 1 },
      { tag: 'audio', ignore: true, priority: 1 },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes), 0];
  },
});

/**
 * Table without the `colgroup` and `min-width` style of the stock node: the
 * sanitiser strips both, so emitting them would change every stored table.
 */
export const RteTable = Table.extend({
  renderHTML({ HTMLAttributes }) {
    return ['table', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), ['tbody', 0]];
  },
}).configure({ resizable: false });

const rowSection = (element: HTMLElement): 'head' | 'foot' | null => {
  const parent = element.parentElement?.tagName;
  if (parent === 'THEAD') return 'head';
  if (parent === 'TFOOT') return 'foot';
  return null;
};

/** Row that remembers whether it sat in `thead` / `tfoot` (ProseMirror tables have rows only). */
export const RteTableRow = TableRow.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      section: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute(RTE_ROW_SECTION_ATTR) || rowSection(element),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.section ? { [RTE_ROW_SECTION_ATTR]: String(attributes.section) } : {},
      },
    };
  },
});

const spanAttr = (name: 'colspan' | 'rowspan') => ({
  default: 1,
  parseHTML: (element: HTMLElement) => {
    const n = Number.parseInt(element.getAttribute(name) || '1', 10);
    return Number.isFinite(n) && n > 1 ? n : 1;
  },
  // The stock node writes colspan="1" rowspan="1" on every cell.
  renderHTML: (attributes: Record<string, unknown>) =>
    Number(attributes[name]) > 1 ? { [name]: Number(attributes[name]) } : {},
});

/** Column widths are never read or written: there are no resize handles. */
const colwidthAttr = { default: null, parseHTML: () => null, rendered: false };

export const RteTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), colspan: spanAttr('colspan'), rowspan: spanAttr('rowspan'), colwidth: colwidthAttr };
  },
});

export const RteTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), colspan: spanAttr('colspan'), rowspan: spanAttr('rowspan'), colwidth: colwidthAttr };
  },
});
