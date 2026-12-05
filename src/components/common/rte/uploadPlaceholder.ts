/**
 * Image uploads inside the editor (M176).
 *
 * While a file uploads, a spinner is shown as a ProseMirror *decoration*. It
 * is not part of the document, so a save in the middle of an upload can never
 * store a `blob:` or `data:` URL. When the upload ends, the image node goes
 * where the decoration is now (it follows edits made meanwhile).
 *
 * `data:` images (pasted from Word / Google Docs, or typed in the source
 * view) are taken out of the document in the same dispatch that brought them
 * in, and uploaded like files.
 */
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { EditorView } from '@tiptap/pm/view';
import {
  RTE_IMAGE_MAX_BYTES,
  RTE_PASTE_MAX_DATA_IMAGES,
  checkContentImage,
  dataUrlToFile,
} from './contentImage.ts';
import type { Node as PMNode } from '@tiptap/pm/model';
import { RTE_IMAGE_NODE, createRteImageNode, insertInlineNode } from './imageNode.ts';
import { insertRteBlockNode } from './mediaNodes.ts';

/** What an upload returns to the editor (the `PickedMedia` of the media picker). */
export interface RteUploadedImage {
  /** Relative own-storage URL. */
  url: string;
  width?: number | null;
  height?: number | null;
  name?: string;
}

export type RteNotice =
  | { code: 'remoteImages'; count: number }
  | { code: 'tooManyImages'; max: number }
  | { code: 'imageType'; name: string }
  | { code: 'imageGif'; name: string }
  | { code: 'imageTooLarge'; name: string; maxMb: number }
  | { code: 'uploadFailed'; name: string; message?: string }
  /** The file was stored, but its place in the text is gone (content switched or removed). */
  | { code: 'uploadDisplaced'; name: string }
  /** A message the caller already localised (video upload and embed refusals). */
  | { code: 'text'; text: string };

export interface RteUploadDeps {
  /** Uploads one file. Resolves null (or throws) on failure; a thrown Error's message is shown. */
  upload: ((file: File) => Promise<RteUploadedImage | null>) | null;
  notify: (notice: RteNotice) => void;
}

interface PlaceholderMeta {
  add?: { id: string; pos: number }[];
  remove?: string[];
}

export const rteUploadKey = new PluginKey<DecorationSet>('rteUpload');

// Content generation of a view: bumped each time the whole document is
// replaced from outside (the form switched locale, copy from primary, a
// reload of saved content). An upload belongs to the content it started in;
// when the generation changed meanwhile, its result must not be inserted
// into whatever is shown now.
const generations = new WeakMap<EditorView, number>();

export function rteContentGeneration(view: EditorView): number {
  return generations.get(view) ?? 0;
}

/** Call right before the document is replaced programmatically. */
export function bumpRteContentGeneration(view: EditorView): void {
  generations.set(view, rteContentGeneration(view) + 1);
}

let counter = 0;
const nextId = () => `rte-up-${Date.now().toString(36)}-${(counter += 1)}`;

function placeholderWidget(): HTMLElement {
  const el = document.createElement('span');
  el.className = 'rte-ui-uploading';
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/** Current position of placeholder `id`, or null when it is gone (its surroundings were deleted). */
export function findRtePlaceholder(state: EditorState, id: string): number | null {
  const set = rteUploadKey.getState(state);
  const found = set?.find(undefined, undefined, (spec) => spec.id === id) ?? [];
  return found.length ? found[0]!.from : null;
}

/** Number of uploads still running in this editor. */
export function pendingRteUploads(state: EditorState): number {
  return rteUploadKey.getState(state)?.find().length ?? 0;
}

const addPlaceholder = (tr: Transaction, id: string, pos: number) => {
  const meta: PlaceholderMeta = tr.getMeta(rteUploadKey) ?? {};
  tr.setMeta(rteUploadKey, { ...meta, add: [...(meta.add ?? []), { id, pos }] });
  return tr;
};

const removePlaceholder = (tr: Transaction, id: string) => {
  const meta: PlaceholderMeta = tr.getMeta(rteUploadKey) ?? {};
  tr.setMeta(rteUploadKey, { ...meta, remove: [...(meta.remove ?? []), id] });
  return tr;
};

async function runUpload(view: EditorView, id: string, file: File, deps: RteUploadDeps) {
  let result: RteUploadedImage | null = null;
  let message: string | undefined;
  try {
    result = deps.upload ? await deps.upload(file) : null;
  } catch (err) {
    message = err instanceof Error ? err.message : undefined;
  }
  if (view.isDestroyed) return;
  const pos = findRtePlaceholder(view.state, id);
  const tr = removePlaceholder(view.state.tr, id);
  if (!result) {
    // Removing the spinner is not an edit.
    view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventUpdate', true));
    deps.notify({ code: 'uploadFailed', name: file.name, message });
    return;
  }
  const node = createRteImageNode(view.state.schema, result);
  const inserted = pos !== null && !!node && insertInlineNode(tr, pos, node);
  if (!inserted) tr.setMeta('addToHistory', false).setMeta('preventUpdate', true);
  view.dispatch(tr);
  // Stored but not placed (the text was switched or its place deleted while
  // the file uploaded): say so instead of dropping it silently.
  if (!inserted) deps.notify({ code: 'uploadDisplaced', name: file.name });
}

/**
 * Check `files`, show a spinner for each accepted one at `pos` and upload
 * them one after another. Rejected files produce a notice and nothing else.
 */
export async function uploadFilesIntoView(view: EditorView, files: File[], pos: number, deps: RteUploadDeps): Promise<void> {
  const accepted: { id: string; file: File }[] = [];
  let tr = view.state.tr;
  for (const file of files) {
    const issue = checkContentImage(file);
    if (issue === 'gif') deps.notify({ code: 'imageGif', name: file.name });
    else if (issue === 'type') deps.notify({ code: 'imageType', name: file.name });
    else if (issue === 'size') {
      deps.notify({ code: 'imageTooLarge', name: file.name, maxMb: Math.round(RTE_IMAGE_MAX_BYTES / (1024 * 1024)) });
    } else {
      const id = nextId();
      accepted.push({ id, file });
      tr = addPlaceholder(tr, id, pos);
    }
  }
  if (!accepted.length || !deps.upload) return;
  view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventUpdate', true));
  // One at a time: the upload route is rate limited and the machine does the resizing.
  for (const item of accepted) {
    await runUpload(view, item.id, item.file, deps);
    if (view.isDestroyed) return;
  }
}

const isDataSrc = (src: unknown) => typeof src === 'string' && /^data:/i.test(src.trim());

export function createRteUploadPlugin(getDeps: () => RteUploadDeps): Plugin<DecorationSet> {
  // `data:` images taken out of the document, waiting for the view to start their upload.
  let queue: { id: string; file: File }[] = [];
  let overflow = 0;

  return new Plugin<DecorationSet>({
    key: rteUploadKey,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, set) {
        let next = set.map(tr.mapping, tr.doc);
        const meta = tr.getMeta(rteUploadKey) as PlaceholderMeta | undefined;
        if (meta?.add?.length) {
          next = next.add(
            tr.doc,
            meta.add.map(({ id, pos }) =>
              Decoration.widget(Math.max(0, Math.min(pos, tr.doc.content.size)), placeholderWidget, { id, side: -1 }),
            ),
          );
        }
        if (meta?.remove?.length) {
          const ids = meta.remove;
          next = next.remove(next.find(undefined, undefined, (spec) => ids.includes(spec.id)));
        }
        return next;
      },
    },
    props: {
      decorations: (state) => rteUploadKey.getState(state),
    },
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((t) => t.docChanged)) return null;
      const found: { pos: number; src: string }[] = [];
      state.doc.descendants((node, pos) => {
        if (node.type.name === RTE_IMAGE_NODE && isDataSrc(node.attrs.src)) found.push({ pos, src: String(node.attrs.src) });
        return true;
      });
      if (!found.length) return null;
      const tr = state.tr;
      const canUpload = !!getDeps().upload;
      // Last first, so earlier positions stay valid.
      const taken: { id: string; pos: number; file: File }[] = [];
      for (let i = found.length - 1; i >= 0; i -= 1) {
        const { pos, src } = found[i]!;
        tr.delete(pos, pos + 1);
        const file = canUpload && i < RTE_PASTE_MAX_DATA_IMAGES ? dataUrlToFile(src, i + 1) : null;
        if (file) taken.push({ id: nextId(), pos, file });
        else if (canUpload && i >= RTE_PASTE_MAX_DATA_IMAGES) overflow += 1;
      }
      for (const item of taken.reverse()) {
        addPlaceholder(tr, item.id, tr.mapping.map(item.pos, -1));
        queue.push({ id: item.id, file: item.file });
      }
      return tr;
    },
    view() {
      let running = false;
      const drain = async (view: EditorView) => {
        if (running) return;
        running = true;
        try {
          // Never dispatch from inside the view update that called this.
          await Promise.resolve();
          if (overflow > 0) {
            overflow = 0;
            getDeps().notify({ code: 'tooManyImages', max: RTE_PASTE_MAX_DATA_IMAGES });
          }
          while (queue.length && !view.isDestroyed) {
            const item = queue.shift()!;
            const deps = getDeps();
            const issue = checkContentImage(item.file);
            if (issue) {
              view.dispatch(
                removePlaceholder(view.state.tr, item.id).setMeta('addToHistory', false).setMeta('preventUpdate', true),
              );
              if (issue === 'gif') deps.notify({ code: 'imageGif', name: item.file.name });
              else if (issue === 'type') deps.notify({ code: 'imageType', name: item.file.name });
              else deps.notify({ code: 'imageTooLarge', name: item.file.name, maxMb: Math.round(RTE_IMAGE_MAX_BYTES / (1024 * 1024)) });
              continue;
            }
            await runUpload(view, item.id, item.file, deps);
          }
        } finally {
          running = false;
        }
      };
      return {
        update: (view) => {
          if (queue.length || overflow > 0) void drain(view);
        },
        destroy: () => {
          queue = [];
        },
      };
    },
  });
}

/**
 * Spinner at `pos` for work done outside this module (the media picker).
 * Returns the id to pass to `finishRtePlaceholder`, or null when the editor
 * has no upload plugin.
 */
export function beginRtePlaceholder(view: EditorView, pos: number): string | null {
  if (!rteUploadKey.getState(view.state)) return null;
  const id = nextId();
  view.dispatch(addPlaceholder(view.state.tr, id, pos).setMeta('addToHistory', false).setMeta('preventUpdate', true));
  return id;
}

/** Replace placeholder `id` with `images` (in order). An empty list just removes the spinner. */
export function finishRtePlaceholder(view: EditorView, id: string, images: RteUploadedImage[]): boolean {
  if (view.isDestroyed) return false;
  const pos = findRtePlaceholder(view.state, id);
  const tr = removePlaceholder(view.state.tr, id);
  let inserted = false;
  if (pos !== null) {
    let at = pos;
    for (const image of images) {
      const node = createRteImageNode(view.state.schema, image);
      if (!node) continue;
      const before = tr.steps.length;
      if (insertInlineNode(tr, at, node)) {
        inserted = true;
        // Continue right after what was just inserted.
        at = tr.mapping.slice(before).map(at, 1);
      }
    }
  }
  if (!inserted) tr.setMeta('addToHistory', false).setMeta('preventUpdate', true);
  view.dispatch(tr);
  return inserted;
}

/**
 * End placeholder `id` with one block node (an uploaded video); null just
 * removes the spinner. When the placeholder is gone (its surroundings were
 * deleted meanwhile, or the editor has no upload plugin) the node goes to
 * the cursor, so a finished upload is never dropped silently.
 *
 * `startedGeneration` is `rteContentGeneration(view)` from when the upload
 * began: when the content was replaced since then (another locale is shown
 * now), nothing is inserted and false is returned; the caller tells the user.
 */
export function finishRtePlaceholderNode(
  view: EditorView,
  id: string | null,
  node: PMNode | null,
  startedGeneration?: number,
): boolean {
  if (view.isDestroyed) return false;
  const displaced = startedGeneration !== undefined && startedGeneration !== rteContentGeneration(view);
  const marked = id ? findRtePlaceholder(view.state, id) : null;
  const tr = id ? removePlaceholder(view.state.tr, id) : view.state.tr;
  const inserted = node && !displaced ? insertRteBlockNode(tr, marked ?? view.state.selection.to, node) : false;
  if (!inserted) {
    if (!id) return false;
    tr.setMeta('addToHistory', false).setMeta('preventUpdate', true);
  }
  view.dispatch(tr);
  return inserted;
}
