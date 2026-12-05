/**
 * `class` passthrough for block nodes (M176, review R8). The sanitiser keeps
 * any class, so the editor must not drop one that is already stored.
 */
import { Extension } from '@tiptap/core';

/**
 * Classes the editor view itself puts on nodes (selection, placeholder,
 * table editing). ProseMirror re-parses its own DOM while typing, so these
 * must never be read back as content.
 */
const VIEW_CLASS_RE = /^(ProseMirror|is-editor-empty$|is-empty$|has-focus$|selectedCell$|column-resize|resize-cursor$|rte-node-|rte-ui-)/;

/** Stored class string without view-only tokens; null when nothing is left. */
export function cleanClassAttr(value: string | null | undefined): string | null {
  if (!value) return null;
  const tokens = value.split(/\s+/).filter((token) => token && !VIEW_CLASS_RE.test(token));
  return tokens.length ? tokens.join(' ') : null;
}

/** Node types that keep their `class`. Images, figures and media have their own handling. */
export const RTE_CLASS_NODE_TYPES = [
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
] as const;

export const RteClassAttr = Extension.create({
  name: 'rteClassAttr',
  addGlobalAttributes() {
    return [
      {
        types: [...RTE_CLASS_NODE_TYPES],
        attributes: {
          class: {
            default: null,
            parseHTML: (element: HTMLElement) => cleanClassAttr(element.getAttribute('class')),
            renderHTML: (attributes: Record<string, unknown>) =>
              attributes.class ? { class: String(attributes.class) } : {},
          },
        },
      },
    ];
  },
});
