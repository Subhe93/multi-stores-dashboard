/**
 * Marks of the preservation schema (M176): they keep formatting that the
 * server sanitiser allows and the editor used to drop on the first keystroke.
 * No toolbar buttons; this is about not losing stored content.
 */
import { Mark, mergeAttributes } from '@tiptap/core';
import { Highlight } from '@tiptap/extension-highlight';
import { TextStyle } from '@tiptap/extension-text-style';
import { cleanClassAttr } from './classAttr.ts';

/** `<sub>` */
export const RteSubscript = Mark.create({
  name: 'subscript',
  excludes: 'superscript',
  parseHTML() {
    return [{ tag: 'sub' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['sub', mergeAttributes(HTMLAttributes), 0];
  },
});

/** `<sup>` */
export const RteSuperscript = Mark.create({
  name: 'superscript',
  excludes: 'subscript',
  parseHTML() {
    return [{ tag: 'sup' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['sup', mergeAttributes(HTMLAttributes), 0];
  },
});

/**
 * `<mark>` with an optional background colour. The stock extension also emits
 * `data-color` and `color: inherit`; the sanitiser strips `data-*`, so only
 * the style is written and the round trip stays stable.
 */
export const RteHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-color') || element.style.backgroundColor || null,
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.color ? { style: `background-color: ${String(attributes.color)}` } : {},
      },
    };
  },
  // The `==text==` typing and paste shortcuts are not wanted in store copy.
  addInputRules() {
    return [];
  },
  addPasteRules() {
    return [];
  },
}).configure({ multicolor: true });

/**
 * `<span>` carrier for colour styles (Color / BackgroundColor extensions) and
 * for a `class`. A span with neither is not kept.
 */
export const RteTextStyle = TextStyle.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: {
        default: null,
        parseHTML: (element: HTMLElement) => cleanClassAttr(element.getAttribute('class')),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.class ? { class: String(attributes.class) } : {},
      },
    };
  },
  // Replaces the stock rule, which turns every styled span (also one whose
  // styles the editor does not keep) into an empty `<span>` in the output.
  parseHTML() {
    return [
      {
        tag: 'span',
        consuming: false,
        getAttrs: (element: HTMLElement) =>
          element.style.color || element.style.backgroundColor || cleanClassAttr(element.getAttribute('class'))
            ? {}
            : false,
      },
    ];
  },
});
