/**
 * Extension sets of the rich text editor (M176). Pure TypeScript, no React,
 * so the schema can be exercised by `rteSchema.test.mjs` under jsdom.
 *
 * Two schemas:
 * - legacy: what the editor always had (StarterKit h1-h3 + link). Used where
 *   the HTML is NOT sanitised by the API (mail templates, promotions, builder
 *   rich text, legal pages): nothing new may be emitted there (review R8).
 * - preserve: keeps what the sanitiser allows and the editor used to drop on
 *   the first edit (images, figures, tables, h4-h6, alignment, colours,
 *   sub / sup, div wrappers, classes). `media` then decides what can be
 *   ADDED: 'none' nothing, 'images' images, 'full' images + embed + video.
 *   The embed and video nodes exist only for 'full' (review R1).
 */
import { Extension } from '@tiptap/core';
import type { Editor, Extensions } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TiptapLink from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import { BackgroundColor, Color } from '@tiptap/extension-text-style';
import type { RteMediaMode } from '@multi-stores/core/rich-content';
import { storeLinkIsAllowedUri } from '../../../lib/storeLinkTiptap.ts';
import { RteDiv, RteTable, RteTableCell, RteTableHeader, RteTableRow } from './blocks.ts';
import { RteClassAttr } from './classAttr.ts';
import { isImageFile } from './contentImage.ts';
import { RteFigure, RteImage } from './imageNode.ts';
import { RteHighlight, RteSubscript, RteSuperscript, RteTextStyle } from './marks.ts';
import { RteEmbed, RteVideo } from './mediaNodes.ts';
import { cleanPastedSlice } from './paste.ts';
import { ProductEmbed } from './productEmbedNode.ts';
import type { ProductEmbedOptions } from './productEmbedNode.ts';
import { serializeRteDoc } from './serialize.ts';
import { bumpRteContentGeneration, createRteUploadPlugin, uploadFilesIntoView } from './uploadPlaceholder.ts';
import type { RteNotice, RteUploadedImage } from './uploadPlaceholder.ts';

/**
 * Links as the storefront should get them: no forced colour class (the
 * store's theme styles links), external http(s) links open in a new tab with
 * a safe rel, store-internal links / mailto / tel stay in the same tab. Any
 * class / target / rel saved by the earlier editor is dropped on the next
 * save, so old content cleans itself up when it is edited.
 */
export const StoreLink = TiptapLink.extend({
  addAttributes() {
    return {
      href: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('href') },
      title: { default: null },
    };
  },
  renderHTML(props) {
    const href = String(props.HTMLAttributes.href ?? '');
    const external = /^https?:\/\//i.test(href);
    return this.parent!({
      ...props,
      HTMLAttributes: {
        ...props.HTMLAttributes,
        ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
      },
    });
  },
}).configure({
  openOnClick: false,
  HTMLAttributes: { target: null, rel: null, class: null },
  // Keeps `product:<id>` references on load and paste (M165).
  isAllowedUri: storeLinkIsAllowedUri,
});

export interface RteExtensionOptions {
  /** false = legacy schema (see the file comment). `media` other than 'none' implies true. */
  preserve: boolean;
  media?: RteMediaMode;
  placeholder: string;
  /** Display URL of a stored `/uploads/...` path. */
  resolveSrc?: (src: string) => string;
  /** Origins serving our own uploads; pasted absolute URLs of these become relative. */
  ownOrigins?: readonly string[];
  /** Double-click on an image. */
  onEditImage?: (pos: number) => void;
  /** Double-click on an embed (media="full"). */
  onEditEmbed?: (pos: number) => void;
  captionPlaceholder?: string;
  /** Uploads one image file; without it no image can be added. */
  uploadImage?: (file: File) => Promise<RteUploadedImage | null>;
  notify?: (notice: RteNotice) => void;
  /**
   * M184 blog editor only: registers the product embed node (D8). Requires
   * the preservation schema. Omitted = the schema is unchanged.
   */
  productEmbeds?: Partial<ProductEmbedOptions> | null;
}

/** True when the editor uses the preservation schema. */
export const usesPreserveSchema = (options: Pick<RteExtensionOptions, 'preserve' | 'media'>) =>
  options.preserve || (options.media ?? 'none') !== 'none';

function imageFiles(list: FileList | null | undefined): File[] {
  return list ? Array.from(list).filter((file) => isImageFile(file)) : [];
}

/** Visible text of clipboard HTML (comments and tags removed). */
const clipboardText = (html: string) =>
  html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();

const rtePasteKey = new PluginKey('rtePaste');

function rtePasteExtension(options: RteExtensionOptions) {
  const media = options.media ?? 'none';
  const notify = (notice: RteNotice) => options.notify?.(notice);
  const deps = () => ({
    upload: media === 'none' ? null : (options.uploadImage ?? null),
    notify,
  });
  return Extension.create({
    name: 'rtePaste',
    addProseMirrorPlugins() {
      return [
        createRteUploadPlugin(deps),
        new Plugin({
          key: rtePasteKey,
          props: {
            // Runs for paste and for content dropped from another page.
            transformPasted: (slice) => {
              const result = cleanPastedSlice(slice, { media, ownOrigins: options.ownOrigins });
              if (result.remoteImages > 0) notify({ code: 'remoteImages', count: result.remoteImages });
              return result.slice;
            },
            handlePaste: (view, event) => {
              const upload = deps().upload;
              if (!upload) return false;
              const files = imageFiles(event.clipboardData?.files);
              if (!files.length) return false;
              // Word / Docs put a rendering of the text on the clipboard as a
              // file too: when the HTML has text, the HTML is the content.
              if (clipboardText(event.clipboardData?.getData('text/html') ?? '')) return false;
              event.preventDefault();
              if (!view.state.selection.empty) view.dispatch(view.state.tr.deleteSelection());
              void uploadFilesIntoView(view, files, view.state.selection.from, deps());
              return true;
            },
            handleDrop: (view, event, _slice, moved) => {
              if (moved) return false;
              const upload = deps().upload;
              if (!upload) return false;
              const files = imageFiles(event.dataTransfer?.files);
              if (!files.length) return false;
              event.preventDefault();
              const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
              void uploadFilesIntoView(view, files, at ?? view.state.selection.from, deps());
              return true;
            },
          },
        }),
      ];
    },
  });
}

export function buildRteExtensions(options: RteExtensionOptions): Extensions {
  const placeholder = Placeholder.configure({ placeholder: options.placeholder });
  if (!usesPreserveSchema(options)) {
    return [
      // StarterKit v3 bundles Link; it is replaced by StoreLink below.
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
      placeholder,
      StoreLink,
    ];
  }
  const media = options.media ?? 'none';
  const resolveSrc = options.resolveSrc ?? ((src: string) => src);
  const imageOptions = {
    resolveSrc,
    onEdit: options.onEditImage ?? null,
    captionPlaceholder: options.captionPlaceholder ?? '',
  };
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, link: false }),
    placeholder,
    StoreLink,
    TextAlign.configure({
      types: ['heading', 'paragraph'],
      alignments: ['left', 'center', 'right', 'justify', 'start', 'end'],
    }),
    RteTextStyle,
    Color,
    BackgroundColor,
    RteHighlight,
    RteSubscript,
    RteSuperscript,
    RteClassAttr,
    RteDiv,
    RteTable,
    RteTableRow,
    RteTableHeader,
    RteTableCell,
    RteImage.configure(imageOptions),
    RteFigure.configure(imageOptions),
    // Embed and video: 'full' only. Elsewhere the tags are dropped as before.
    ...(media === 'full' ? [RteEmbed.configure({ resolveSrc, onEdit: options.onEditEmbed ?? null }), RteVideo.configure({ resolveSrc })] : []),
    ...(options.productEmbeds ? [ProductEmbed.configure(options.productEmbeds)] : []),
    rtePasteExtension(options),
  ];
}

/** HTML the editor hands to the form. */
export function getRteHtml(editor: Editor, preserve: boolean): string {
  return preserve ? serializeRteDoc(editor.state.doc, editor.schema) : editor.getHTML();
}

/**
 * Bring the editor in line with the form's `content` (locale tab switched,
 * copy from primary, saved content loaded). One editor instance serves every
 * locale tab, so this must replace the document whenever it shows anything
 * else than `content`.
 *
 * `lastEmitted` holds the HTML last handed to onChange. It is only a
 * shortcut for the common case (the form echoes back what was just typed, no
 * second serialisation per keystroke), and it is cleared whenever the
 * document is replaced here: after that the editor no longer shows what it
 * last emitted. Returns true when the document was replaced.
 */
export function syncRteContent(
  editor: Editor,
  content: string,
  preserve: boolean,
  lastEmitted: { current: string | null },
): boolean {
  if (lastEmitted.current !== null && content === lastEmitted.current) return false;
  if (getRteHtml(editor, preserve) === content) return false;
  lastEmitted.current = null;
  // Uploads still running belong to the content being replaced.
  bumpRteContentGeneration(editor.view);
  // No update event: loading saved content must not count as an edit
  // (the editor's normalised HTML can differ from what was stored).
  editor.commands.setContent(content || '', { emitUpdate: false });
  return true;
}

/**
 * Leave the HTML source view. The document is replaced (and an update is
 * emitted) only when the text was really edited: opening and closing the
 * source view must never mark a form dirty or rewrite stored markup.
 * Returns true when the content was replaced.
 */
export function applySourceHtml(editor: Editor, openedHtml: string, editedHtml: string): boolean {
  if (editedHtml === openedHtml) return false;
  editor.commands.setContent(editedHtml);
  return true;
}
