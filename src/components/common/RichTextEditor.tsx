'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useEditor, EditorContent } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import { RTE_CONTENT_UPLOAD_FOLDER } from '@multi-stores/core/rich-content';
import type { RteMediaMode } from '@multi-stores/core/rich-content';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Bold,
  Italic,
  Strikethrough,
  List,
  ListOrdered,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  Undo,
  Redo,
  Link,
  Unlink,
  Minus,
  Code,
  Type,
  RemoveFormatting,
  FileCode,
  ImagePlus,
  MonitorPlay,
  Video,
  Loader2,
  ShoppingBag,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { API_ORIGIN } from '@/lib/api';
import { resolveMediaUrl } from '@/lib/media';
import {
  MEDIA_ERROR_GIF,
  MEDIA_ERROR_TOO_LARGE,
  MEDIA_ERROR_TYPE,
  MediaUploadError,
  pickMedia,
  uploadMedia,
} from '@/components/media/MediaPicker';
import { LinkDialog } from './LinkDialog';
import { ImageDialog } from './rte/ImageDialog';
import { applySourceHtml, buildRteExtensions, getRteHtml, syncRteContent, usesPreserveSchema } from './rte/schema';
import { applyRteImageValues, readRteImage, removeRteImage, selectedRteImagePos } from './rte/imageNode';
import type { RteImageInfo, RteImageValues } from './rte/imageNode';
import { beginRtePlaceholder, finishRtePlaceholder, finishRtePlaceholderNode, rteContentGeneration } from './rte/uploadPlaceholder';
import { EmbedDialog } from './rte/EmbedDialog';
import type { EmbedDialogTarget, EmbedDialogValues } from './rte/EmbedDialog';
import {
  createRteEmbedNode,
  createRteVideoNode,
  insertRteBlockNode,
  readRteEmbed,
  removeRteMediaNode,
  selectedRteEmbedPos,
  updateRteEmbed,
} from './rte/mediaNodes';
import { useRteVideo } from './rte/useRteVideo';
import { ProductEmbedDialog } from './rte/ProductEmbedDialog';
import { createProductEmbedNode, insertProductEmbed } from './rte/productEmbedNode';
import type { ProductEmbedInfo } from './rte/productEmbedNode';
import { productRefsBatcher } from '@/lib/productRefs';
import { productRefTitle } from '@/lib/productRefsBatch';
import { useCurrency } from '@/lib/useCurrency';
import { failureOf } from '@/lib/useVideoUpload';
import type { VideoFailure } from '@/lib/uploadError';
import type { RteNotice } from './rte/uploadPlaceholder';

interface RichTextEditorProps {
  content?: string;
  onChange?: (html: string) => void;
  placeholder?: string;
  /** Writing direction of the edited content (follows the content locale, not the UI). */
  dir?: 'ltr' | 'rtl';
  /**
   * M165, opt-in: the link button opens a dialog with a Product tab that
   * stores `product:<id>`. Only for HTML the storefront renders through its
   * link rewriter (builder rich text, legacy static pages).
   */
  productLinks?: { token: string; contentLocale: string };
  /**
   * M176. What can be ADDED to the content:
   * - 'none' (default): text only; pasted media is removed.
   * - 'images': uploaded images (toolbar, paste, drag and drop).
   * - 'full': images, plus the embed (iframe) and uploaded-video nodes.
   * Anything but 'none' turns the preservation schema on. Use 'full' only
   * for a field whose storefront render site has the consent facade: in
   * every other editor iframe / video tags are dropped, as before (R1).
   */
  media?: RteMediaMode;
  /**
   * M176. Keep stored markup the old schema dropped on the first edit
   * (images, figures, tables, h4-h6, alignment, colours, sub / sup, div
   * wrappers, classes). Only for HTML the API sanitises on save; leave it
   * off for mail templates, promotions, builder rich text and legal pages,
   * whose HTML is stored exactly as the editor emits it (R8).
   */
  preserve?: boolean;
  /**
   * M180. Hide the Heading 1 toolbar button: for content that sits under
   * another page title (a product's own page content). The schema is not
   * narrowed, so an existing or pasted H1 is not lost in the editor; the API
   * stores it as an H2 for that content.
   */
  hideH1?: boolean;
  /**
   * M184, blog editor only: a toolbar button inserts a product embed
   * (`<figure class="ms-product-embed">`, D8). Needs `productLinks` (token and
   * content locale) and the preservation schema.
   */
  productEmbeds?: boolean;
  /**
   * M184, blog editor only: the link dialog gets a "Blog post" tab that
   * inserts `/blog/<slug>` of the edited locale. Needs `productLinks`.
   */
  blogLinks?: boolean;
}

const NOTICE_LIMIT = 4;

/** Toolbar icon button. Module-scoped so its identity is stable across renders. */
const Btn = ({ onClick, active, disabled, title, children }: {
  onClick: () => void; active?: boolean; disabled?: boolean; title?: string; children: React.ReactNode;
}) => (
  <Button type="button" variant="ghost" size="icon" onClick={onClick} disabled={disabled} title={title}
    className={cn('h-7 w-7', active && 'bg-muted text-foreground')}>
    {children}
  </Button>
);

/** Vertical toolbar divider */
const Sep = () => <Separator orientation="vertical" className="h-5 mx-0.5" />;

/**
 * The schema is fixed when the editor is created, so a change of `media` /
 * `preserve` (e.g. once the signed-in role is known) remounts it.
 */
export function RichTextEditor(props: RichTextEditorProps) {
  const embeds = props.productEmbeds && props.productLinks ? 1 : 0;
  return <RichTextEditorInner key={`${props.media ?? 'none'}:${props.preserve ? 1 : 0}:${embeds}`} {...props} />;
}

function RichTextEditorInner({
  content = '',
  onChange,
  placeholder,
  dir = 'ltr',
  productLinks,
  media = 'none',
  preserve: preserveProp = false,
  hideH1 = false,
  productEmbeds = false,
  blogLinks = false,
}: RichTextEditorProps) {
  const t = useTranslations('components');
  const tErr = useTranslations('errors');
  // Root translator: the video strings are shared with the product gallery (`image.*`).
  const tAll = useTranslations();
  const resolvedPlaceholder = placeholder ?? t('richTextPlaceholder');
  const preserve = usesPreserveSchema({ preserve: preserveProp, media });
  const canAddImages = media !== 'none';
  // Embeds and uploaded video exist only in a media="full" editor (review R1).
  const canAddVideo = media === 'full';
  const video = useRteVideo(canAddVideo);
  const [embedEdit, setEmbedEdit] = useState<EmbedDialogTarget | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [linkDialog, setLinkDialog] = useState<{ href: string } | null>(null);
  const [sourceHtml, setSourceHtml] = useState('');
  // HTML shown when the source view was opened; leaving it unchanged is not an edit.
  const [sourceOpened, setSourceOpened] = useState('');
  const [notices, setNotices] = useState<{ id: number; text: string }[]>([]);
  const [imageEdit, setImageEdit] = useState<RteImageInfo | null>(null);
  const [picking, setPicking] = useState(false);
  const [embedPicker, setEmbedPicker] = useState(false);
  const { fmt: formatPrice } = useCurrency();
  const canEmbedProducts = productEmbeds && !!productLinks && preserve;
  const noticeId = useRef(0);
  const editorRef = useRef<Editor | null>(null);
  // HTML last handed to onChange: when it comes back as `content`, nothing needs syncing.
  const lastEmitted = useRef<string | null>(null);

  const describeMediaError = useCallback((error: MediaUploadError | null): string => {
    if (!error) return tErr('generic');
    if (error.code === 'UPLOAD_FILE_TOO_LARGE' && error.maxMb) return tErr('UPLOAD_FILE_TOO_LARGE_MAX', { max: error.maxMb });
    if (error.code && tErr.has(error.code)) return tErr(error.code);
    return tErr('generic');
  }, [tErr]);

  const notify = useCallback((notice: RteNotice) => {
    let text: string;
    switch (notice.code) {
      case 'remoteImages': text = t('rteNoticeRemoteImages', { count: notice.count }); break;
      case 'tooManyImages': text = t('rteNoticeTooManyImages', { max: notice.max }); break;
      case 'imageType': text = t('rteNoticeImageType', { name: notice.name }); break;
      case 'imageGif': text = t('rteNoticeImageGif', { name: notice.name }); break;
      case 'imageTooLarge': text = t('rteNoticeImageTooLarge', { name: notice.name, max: notice.maxMb }); break;
      case 'uploadDisplaced': text = t('rteNoticeUploadDisplaced', { name: notice.name }); break;
      case 'text': text = notice.text; break;
      default: text = `${t('rteNoticeUploadFailed', { name: notice.name })}${notice.message ? ` ${notice.message}` : ''}`;
    }
    noticeId.current += 1;
    const id = noticeId.current;
    setNotices((list) => [...list.filter((n) => n.text !== text), { id, text }].slice(-NOTICE_LIMIT));
  }, [t]);

  const notifyMediaError = useCallback((error: MediaUploadError) => {
    if (error.code === MEDIA_ERROR_TYPE) notify({ code: 'imageType', name: error.fileName });
    else if (error.code === MEDIA_ERROR_GIF) notify({ code: 'imageGif', name: error.fileName });
    else if (error.code === MEDIA_ERROR_TOO_LARGE) notify({ code: 'imageTooLarge', name: error.fileName, maxMb: error.maxMb ?? 0 });
    else notify({ code: 'uploadFailed', name: error.fileName, message: describeMediaError(error) });
  }, [notify, describeMediaError]);

  const openImageDialog = useCallback((pos: number) => {
    const current = editorRef.current;
    if (!current) return;
    setImageEdit(readRteImage(current.state, pos));
  }, []);

  const describeVideoFailure = useCallback((failure: VideoFailure): string =>
    tAll.has(failure.key) ? tAll(failure.key, failure.values) : (failure.message || tErr('generic')),
  [tAll, tErr]);

  const openEmbedDialog = useCallback((pos: number) => {
    const current = editorRef.current;
    if (!current) return;
    const info = readRteEmbed(current.state, pos);
    if (info) setEmbedEdit({ pos: info.pos, url: info.url, title: info.title, poster: info.poster });
  }, []);

  // The extensions are built once; they reach the current callbacks through this ref.
  // Product data of an embed's node view (title in the content locale, first image, base price).
  const describeProduct = useCallback(async (id: string): Promise<ProductEmbedInfo | null> => {
    if (!productLinks) return null;
    const result = await productRefsBatcher(productLinks.token).get(id);
    if (result.state === 'error') throw new Error('lookup failed');
    if (result.state === 'missing') return null;
    const row = result.product as typeof result.product & { base_price?: unknown };
    const price = row.base_price != null && row.base_price !== '' && Number.isFinite(Number(row.base_price)) ? formatPrice(Number(row.base_price)) : null;
    return {
      title: productRefTitle(row, productLinks.contentLocale),
      imageUrl: resolveMediaUrl(row.images?.[0]?.url) ?? null,
      price,
    };
  }, [productLinks, formatPrice]);

  const live = useRef({ notify, describeMediaError, openImageDialog, openEmbedDialog, describeProduct });
  useEffect(() => {
    live.current = { notify, describeMediaError, openImageDialog, openEmbedDialog, describeProduct };
  });

  const [extensions] = useState(() =>
    buildRteExtensions({
      preserve,
      media,
      placeholder: resolvedPlaceholder,
      resolveSrc: (src) => resolveMediaUrl(src) ?? src,
      ownOrigins: [API_ORIGIN],
      captionPlaceholder: t('rteCaptionPlaceholder'),
      // Image settings write rte-* classes that only a RichHtml render site
      // styles: no dialog in a text-only (media="none") editor.
      onEditImage: media !== 'none' ? (pos) => live.current.openImageDialog(pos) : undefined,
      onEditEmbed: (pos) => live.current.openEmbedDialog(pos),
      notify: (notice) => live.current.notify(notice),
      productEmbeds: canEmbedProducts
        ? {
          describe: (id) => live.current.describeProduct(id),
          labels: { remove: t('productEmbed.remove'), missing: t('productEmbed.missing'), badge: t('productEmbed.badge') },
        }
        : null,
      uploadImage: async (file) => {
        let failure: MediaUploadError | null = null;
        const [stored] = await uploadMedia([file], RTE_CONTENT_UPLOAD_FOLDER, {
          onError: (error) => { failure = error; },
        });
        if (stored) return stored;
        throw new Error(live.current.describeMediaError(failure));
      },
    }),
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content,
    onUpdate: ({ editor }) => {
      const html = getRteHtml(editor, preserve);
      lastEmitted.current = html;
      onChange?.(html);
    },
    editorProps: {
      attributes: {
        class: cn(
          'prose prose-sm max-w-none min-h-55 px-4 py-3 focus:outline-none [&_p.is-editor-empty:first-child::before]:text-muted-foreground [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)] [&_p.is-editor-empty:first-child::before]:float-start [&_p.is-editor-empty:first-child::before]:h-0 [&_p.is-editor-empty:first-child::before]:pointer-events-none',
          preserve && 'rte-content',
        ),
      },
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const applyHref = useCallback((href: string) => {
    if (!editor) return;
    if (href === '') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  }, [editor]);

  const setLink = useCallback(() => {
    if (!editor) return;
    if (productLinks) {
      setLinkDialog({ href: String(editor.getAttributes('link').href ?? '') });
      return;
    }
    const url = window.prompt(t('enterUrl'), editor.getAttributes('link').href);
    if (url === null) return;
    if (url === '') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }, [editor, t, productLinks, setLinkDialog]);

  const toggleSource = useCallback(() => {
    if (!editor) return;
    if (!showSource) {
      const html = getRteHtml(editor, preserve);
      setSourceOpened(html);
      setSourceHtml(html);
    } else {
      // Emits (and re-normalises the markup) only when the source was edited.
      applySourceHtml(editor, sourceOpened, sourceHtml);
    }
    setShowSource(!showSource);
  }, [editor, preserve, showSource, sourceHtml, sourceOpened]);

  // Toolbar image button: settings of the selected image, else pick and insert.
  const onImageButton = useCallback(async () => {
    if (!editor || picking) return;
    const selected = selectedRteImagePos(editor.state);
    if (selected !== null) {
      openImageDialog(selected);
      return;
    }
    const view = editor.view;
    const placeholderId = beginRtePlaceholder(view, editor.state.selection.to);
    if (!placeholderId) return;
    setPicking(true);
    try {
      const picked = await pickMedia({
        kind: 'image',
        multiple: true,
        folder: RTE_CONTENT_UPLOAD_FOLDER,
        context: { source: 'rich-text' },
        onError: notifyMediaError,
      });
      const inserted = finishRtePlaceholder(view, placeholderId, picked);
      if (!inserted && !view.isDestroyed) {
        for (const item of picked) notify({ code: 'uploadDisplaced', name: item.name });
      }
    } catch {
      finishRtePlaceholder(view, placeholderId, []);
    } finally {
      setPicking(false);
    }
  }, [editor, picking, openImageDialog, notifyMediaError, notify]);

  // Toolbar embed button: the selected embed's link, else a new one at the cursor.
  const onEmbedButton = useCallback(() => {
    if (!editor) return;
    const selected = selectedRteEmbedPos(editor.state);
    if (selected !== null) openEmbedDialog(selected);
    else setEmbedEdit({ pos: null, url: '', title: '', poster: null });
  }, [editor, openEmbedDialog]);

  const applyEmbed = useCallback((values: EmbedDialogValues) => {
    if (!editor || !embedEdit) return;
    const { state } = editor;
    if (embedEdit.pos !== null) {
      const tr = updateRteEmbed(state, embedEdit.pos, values);
      if (tr) editor.view.dispatch(tr);
    } else {
      // The stored src comes from the URL the API returned, hash included (review R4).
      const node = createRteEmbedNode(state.schema, values);
      const tr = state.tr;
      if (node && insertRteBlockNode(tr, state.selection.to, node)) editor.view.dispatch(tr.scrollIntoView());
      else notify({ code: 'text', text: tAll('image.videoLinkInvalid') });
    }
    setEmbedEdit(null);
  }, [editor, embedEdit, notify, tAll]);

  const removeEmbed = useCallback(() => {
    if (!editor || !embedEdit || embedEdit.pos === null) return;
    const tr = removeRteMediaNode(editor.state, embedEdit.pos);
    if (tr) editor.view.dispatch(tr);
    setEmbedEdit(null);
  }, [editor, embedEdit]);

  // Toolbar video button: pick an MP4, upload it, insert the <video> where the spinner is.
  const onVideoButton = useCallback(async () => {
    if (!editor || video.busy) return;
    const file = await video.pickVideo();
    if (!file) return;
    const view = editor.view;
    const placeholderId = beginRtePlaceholder(view, editor.state.selection.to);
    // The upload belongs to the content shown now (one editor serves every locale tab).
    const generation = rteContentGeneration(view);
    try {
      const stored = await video.uploadVideo(file);
      if (view.isDestroyed) return;
      const node = createRteVideoNode(view.state.schema, {
        src: stored.url,
        poster: stored.poster_url,
        width: stored.width,
        height: stored.height,
      });
      const inserted = finishRtePlaceholderNode(view, placeholderId, node, generation);
      if (!inserted) notify({ code: generation !== rteContentGeneration(view) ? 'uploadDisplaced' : 'uploadFailed', name: file.name });
      else if (stored.posterFailed) notify({ code: 'text', text: t('rteNoticeVideoNoPoster') });
    } catch (err) {
      finishRtePlaceholderNode(view, placeholderId, null);
      notify({ code: 'uploadFailed', name: file.name, message: describeVideoFailure(failureOf(err)) });
    }
  }, [editor, video, notify, describeVideoFailure, t]);

  const applyImage = useCallback((values: RteImageValues) => {
    if (!editor || !imageEdit) return;
    const tr = applyRteImageValues(editor.state, imageEdit.pos, values);
    if (tr) editor.view.dispatch(tr);
    setImageEdit(null);
  }, [editor, imageEdit]);

  const removeImage = useCallback(() => {
    if (!editor || !imageEdit) return;
    const tr = removeRteImage(editor.state, imageEdit.pos);
    if (tr) editor.view.dispatch(tr);
    setImageEdit(null);
  }, [editor, imageEdit]);

  // Product embed: always a top-level block after the cursor's block (9.4).
  const insertEmbed = useCallback((product: { id: string; label: string }) => {
    if (!editor) return;
    const { state } = editor;
    const node = createProductEmbedNode(state.schema, product);
    const tr = state.tr;
    if (node && insertProductEmbed(tr, state.selection.to, node)) editor.view.dispatch(tr.scrollIntoView());
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    syncRteContent(editor, content, preserve, lastEmitted);
  }, [content, editor, preserve]);

  if (!editor) return null;

  const imageSelected = canAddImages && !showSource && selectedRteImagePos(editor.state) !== null;
  const embedSelected = canAddVideo && !showSource && selectedRteEmbedPos(editor.state) !== null;
  const videoPhase = video.state;
  const videoStatus =
    videoPhase.phase === 'uploading' ? tAll('image.uploadingProgress', { percent: videoPhase.percent })
      : videoPhase.phase === 'poster' ? tAll('image.generatingPoster')
        : videoPhase.phase === 'checking' ? t('rteVideoChecking')
          : '';
  const videoHint = video.config
    ? t('rteVideoLimits', { mb: Math.round(video.config.max_bytes / (1024 * 1024)), seconds: video.config.max_duration_s })
    : '';
  const videoPercent = videoPhase.phase === 'uploading' ? videoPhase.percent : videoPhase.phase === 'poster' ? 100 : 0;

  return (
    <div className="rounded-md border border-input overflow-hidden">
      {productLinks && (
        <LinkDialog
          open={linkDialog !== null}
          onOpenChange={(open) => { if (!open) setLinkDialog(null); }}
          initialHref={linkDialog?.href ?? ''}
          onApply={applyHref}
          token={productLinks.token}
          contentLocale={productLinks.contentLocale}
          blogLinks={blogLinks}
        />
      )}
      {canEmbedProducts && productLinks && (
        <ProductEmbedDialog
          open={embedPicker}
          onClose={() => setEmbedPicker(false)}
          token={productLinks.token}
          contentLocale={productLinks.contentLocale}
          onInsert={insertEmbed}
        />
      )}
      {canAddImages && (
        <ImageDialog
          image={imageEdit}
          previewSrc={imageEdit ? resolveMediaUrl(imageEdit.src) ?? '' : ''}
          dir={dir}
          onApply={applyImage}
          onRemove={removeImage}
          onClose={() => setImageEdit(null)}
        />
      )}
      {canAddVideo && (
        <EmbedDialog
          target={embedEdit}
          dir={dir}
          resolveSrc={(src) => resolveMediaUrl(src) ?? src}
          resolveLink={video.addVideoLink}
          describeError={(err) => describeVideoFailure(failureOf(err))}
          onApply={applyEmbed}
          onRemove={removeEmbed}
          onClose={() => setEmbedEdit(null)}
        />
      )}
      <div className="flex items-center gap-0.5 p-1 border-b bg-zinc-50/50 flex-wrap">
        {/* Text formatting */}
        <Btn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title={t('rteBold')}>
          <Bold className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title={t('rteItalic')}>
          <Italic className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title={t('rteStrikethrough')}>
          <Strikethrough className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')} title={t('rteInlineCode')}>
          <Code className="w-3.5 h-3.5" />
        </Btn>

        <Sep />

        {/* Headings */}
        {!hideH1 && (
          <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })} title={t('rteHeading1')}>
            <Heading1 className="w-3.5 h-3.5" />
          </Btn>
        )}
        <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title={t('rteHeading2')}>
          <Heading2 className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} title={t('rteHeading3')}>
          <Heading3 className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().setParagraph().run()} active={editor.isActive('paragraph')} title={t('rteParagraph')}>
          <Type className="w-3.5 h-3.5" />
        </Btn>

        <Sep />

        {/* Lists & blocks */}
        <Btn onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title={t('rteBulletList')}>
          <List className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title={t('rteNumberedList')}>
          <ListOrdered className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title={t('rteBlockquote')}>
          <Quote className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleCodeBlock().run()} active={editor.isActive('codeBlock')} title={t('rteCodeBlock')}>
          <FileCode className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().setHorizontalRule().run()} title={t('rteHorizontalRule')}>
          <Minus className="w-3.5 h-3.5" />
        </Btn>

        <Sep />

        {/* Link */}
        <Btn onClick={setLink} active={editor.isActive('link')} title={t('rteInsertLink')}>
          <Link className="w-3.5 h-3.5" />
        </Btn>
        {editor.isActive('link') && (
          <Btn onClick={() => editor.chain().focus().unsetLink().run()} title={t('rteRemoveLink')}>
            <Unlink className="w-3.5 h-3.5" />
          </Btn>
        )}

        {/* Media (M176). Embed / video buttons of media="full" belong in this group. */}
        {canAddImages && (
          <>
            <Sep />
            <Btn
              onClick={() => { void onImageButton(); }}
              active={imageSelected}
              disabled={showSource || picking}
              title={imageSelected ? t('rteImageSettings') : t('rteInsertImage')}
            >
              {picking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
            </Btn>
            {canAddVideo && (
              <Btn
                onClick={onEmbedButton}
                active={embedSelected}
                disabled={showSource}
                title={embedSelected ? t('rteEmbedSettings') : tAll('image.addVideoLink')}
              >
                <MonitorPlay className="w-3.5 h-3.5" />
              </Btn>
            )}
            {canEmbedProducts && (
              <Btn onClick={() => setEmbedPicker(true)} disabled={showSource} title={t('productEmbed.button')}>
                <ShoppingBag className="w-3.5 h-3.5" />
              </Btn>
            )}
            {canAddVideo && video.canUpload && (
              <Btn
                onClick={() => { void onVideoButton(); }}
                disabled={showSource || video.busy}
                title={videoHint ? `${tAll('image.uploadVideo')} (${videoHint})` : tAll('image.uploadVideo')}
              >
                {video.busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
              </Btn>
            )}
          </>
        )}

        <Sep />

        {/* Actions */}
        <Btn onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()} title={t('rteClearFormatting')}>
          <RemoveFormatting className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} title={t('rteUndo')}>
          <Undo className="w-3.5 h-3.5" />
        </Btn>
        <Btn onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} title={t('rteRedo')}>
          <Redo className="w-3.5 h-3.5" />
        </Btn>

        <div className="flex-1" />

        <Button type="button" variant={showSource ? 'secondary' : 'ghost'} size="sm" onClick={toggleSource} className="h-6 text-[10px] px-2">
          {'</>'}
        </Button>
      </div>

      {videoStatus && (
        <div className="border-b bg-zinc-50 px-3 py-1.5" role="status" aria-live="polite">
          <p className="text-xs text-muted-foreground text-start">{videoStatus}</p>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-200">
            <div className="h-full bg-primary transition-[width]" style={{ width: `${videoPercent}%` }} />
          </div>
        </div>
      )}

      {showSource ? (
        <textarea value={sourceHtml} onChange={(e) => setSourceHtml(e.target.value)}
          dir="ltr"
          className="w-full min-h-55 px-4 py-3 text-xs font-mono bg-zinc-950 text-green-400 focus:outline-none" spellCheck={false} />
      ) : (
        <div dir={dir}>
          <EditorContent editor={editor} />
        </div>
      )}

      {notices.length > 0 && (
        <div className="border-t border-amber-200 bg-amber-50 px-3 py-1.5 space-y-1" role="status" aria-live="polite">
          {notices.map((notice) => (
            <div key={notice.id} className="flex items-start gap-2 text-xs text-amber-900">
              <span className="flex-1 text-start">{notice.text}</span>
              <button
                type="button"
                className="shrink-0 rounded p-0.5 hover:bg-amber-100"
                title={t('rteDismiss')}
                aria-label={t('rteDismiss')}
                onClick={() => setNotices((list) => list.filter((n) => n.id !== notice.id))}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-end px-3 py-1.5 border-t bg-zinc-50/50 text-[10px] text-muted-foreground">
        <span>{showSource ? t('rteHtmlSource') : t('rteRichText')}</span>
      </div>
    </div>
  );
}
