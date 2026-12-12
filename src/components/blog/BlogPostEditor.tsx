'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, ArrowLeft, ExternalLink, ImagePlus, Loader2, Plus, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LocaleTabs } from '@/components/common/LocaleTabs';
import { RichTextEditor } from '@/components/common/RichTextEditor';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { PreviewOnStoreButton } from '@/components/product/PreviewOnStoreButton';
import { pickMedia } from '@/components/media/MediaPicker';
import { resolveMediaUrl } from '@/lib/media';
import { createHtmlCanon, stableJson, useBeforeUnloadWarning, useDirtyTracker } from '@/lib/useDirtyTracker';
import {
  BLOG_HREF,
  BLOG_LIMITS,
  blogErrorTarget,
  blogPublishActions,
  blogPublishWarnings,
  blogSlugPreview,
  blogStatusView,
  categoryParentOptions,
  categorySelectOptions,
  emptyPostForm,
  emptyTranslationForm,
  formLocales,
  isBlogChanged,
  isTranslationWritten,
  mergeEditedDuringSave,
  postFormFromOwner,
  postWriteBody,
  timeZoneDiffers,
  utcToZonedInput,
  zonedInputToUtc,
  type BlogEditorField,
  type BlogPostForm,
  type BlogPublishAction,
  type BlogTranslationForm,
  type OwnerCategory,
  type OwnerPost,
  type RemovalRedirect,
} from '@/lib/blog';
import {
  createBlogCategory,
  createBlogPost,
  getBlogPost,
  listBlogCategories,
  publishBlogPost,
  unpublishBlogPost,
  updateBlogPost,
} from '@/lib/blog.api';
import { BlogRelatedProducts } from './BlogRelatedProducts';
import { BlogSeoCard } from './BlogSeoCard';
import { BlogStatusBadge } from './BlogStatusBadge';
import { BlogTagInput } from './BlogTagInput';
import { RemovalRedirectDialog } from './RemovalRedirectDialog';
import { useBlogError } from './useBlogError';
import { useBlogStore } from './useBlogStore';

const RTL = new Set(['ar']);
const browserZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};

/**
 * Editor of one blog post (5.1, Shopify layout): locale tabs with title,
 * slug, excerpt, body (rich text with product embeds and blog links) and the
 * SEO card; side column with the Publish card (schedule in the store
 * timezone), featured switch, cover, category, tags, author and related
 * products. `postId` null = a new post (created as a draft on first save).
 */
export function BlogPostEditor({ token, postId, readOnly }: { token: string; postId: string | null; readOnly: boolean }) {
  const t = useTranslations('blog.editor');
  const tc = useTranslations('common');
  const uiLocale = useLocale();
  const router = useRouter();
  const describeError = useBlogError();
  const store = useBlogStore();
  const { locales, primaryLocale, timeZone, host, ready: storeReady } = store;

  const [post, setPost] = useState<OwnerPost | null>(null);
  const [form, setForm] = useState<BlogPostForm | null>(null);
  const [scheduleInput, setScheduleInput] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeLocale, setActiveLocale] = useState(primaryLocale);
  const [categories, setCategories] = useState<OwnerCategory[]>([]);
  const [busy, setBusy] = useState<BlogPublishAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [unpublishError, setUnpublishError] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState<{ name: string; parent: string } | null>(null);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const canon = useRef(createHtmlCanon());
  // Latest form and schedule (read after an await), and what a save that the
  // owner kept typing through must keep when the form is rebuilt from it.
  const formRef = useRef<BlogPostForm | null>(null);
  const scheduleRef = useRef('');
  const keepEditsRef = useRef<{ form: BlogPostForm; schedule: string } | null>(null);

  // ── Load ──────────────────────────────────────────────────────────────────
  const loadPost = useCallback(() => {
    if (!postId) return;
    setLoadError(null);
    getBlogPost(token, postId)
      .then((p) => {
        setPost(p);
        setChanged(false);
      })
      .catch((err) => setLoadError(describeError(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, postId]);

  useEffect(() => {
    loadPost();
  }, [loadPost]);

  useEffect(() => {
    listBlogCategories(token).then(setCategories).catch(() => setCategories([]));
  }, [token]);

  useEffect(() => {
    formRef.current = form;
    scheduleRef.current = scheduleInput;
  });

  // The form is (re)built once the store locales and the post are known.
  useEffect(() => {
    if (!storeReady) return;
    if (postId && !post) return;
    const fresh = post ? postFormFromOwner(post, locales, primaryLocale) : emptyPostForm(locales, primaryLocale);
    const freshSchedule = post?.published_at ? utcToZonedInput(post.published_at, timeZone) : '';
    // A save the owner kept typing through: their newer edits stay.
    const keep = keepEditsRef.current;
    keepEditsRef.current = null;
    const current = formRef.current;
    setForm(keep && current ? mergeEditedDuringSave(fresh, keep.form, current) : fresh);
    setScheduleInput(keep && scheduleRef.current !== keep.schedule ? scheduleRef.current : freshSchedule);
    setActiveLocale((l) => (locales.includes(l) ? l : primaryLocale));
    // locales is rebuilt each render; its content is keyed by the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeReady, post, postId, primaryLocale, timeZone, locales.join(',')]);

  const allLocales = form ? formLocales(form, locales) : locales;
  const tr: BlogTranslationForm = form?.translations[activeLocale] ?? emptyTranslationForm(activeLocale, primaryLocale);
  const dir: 'ltr' | 'rtl' = RTL.has(activeLocale) ? 'rtl' : 'ltr';
  const status = post?.status ?? null;
  const isPublic = !!post?.is_public;
  const storedSchedule = post?.published_at ? utcToZonedInput(post.published_at, timeZone) : '';

  // ── Dirty tracking ────────────────────────────────────────────────────────
  const snapshot = useMemo(() => {
    if (!form) return null;
    const body = postWriteBody(
      {
        ...form,
        translations: Object.fromEntries(
          Object.entries(form.translations).map(([l, x]) => [l, { ...x, body: canon.current.canon(x.body) }]),
        ),
      },
      locales,
    );
    return stableJson({ body, scheduleInput });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, scheduleInput, locales.join(',')]);
  const { dirty, saveToken, markSaved } = useDirtyTracker(snapshot);
  useBeforeUnloadWarning(dirty && !readOnly);

  const patchForm = (patch: Partial<BlogPostForm>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const patchTr = (patch: Partial<BlogTranslationForm>, locale = activeLocale) =>
    setForm((f) => {
      if (!f) return f;
      const current = f.translations[locale] ?? emptyTranslationForm(locale, primaryLocale);
      return { ...f, translations: { ...f.translations, [locale]: { ...current, ...patch } } };
    });

  // ── Errors that point at a field ──────────────────────────────────────────
  const focusField = (field: BlogEditorField | null) => {
    if (!field) return;
    setTimeout(() => {
      const el = document.getElementById(`blog-field-${field}`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const focusable = el.matches('input,textarea,select,button,[contenteditable="true"]')
        ? el
        : el.querySelector<HTMLElement>('input,textarea,select,button,[contenteditable="true"]');
      focusable?.focus({ preventScroll: true });
    }, 60);
  };

  const fail = (err: unknown) => {
    if (isBlogChanged(err)) {
      setChanged(true);
      setError(null);
      return;
    }
    setError(describeError(err));
    const target = blogErrorTarget(err, primaryLocale);
    if (target.locale && allLocales.includes(target.locale)) setActiveLocale(target.locale);
    focusField(target.field);
  };

  // ── Save and status actions ───────────────────────────────────────────────
  const scheduleIso = scheduleInput ? zonedInputToUtc(scheduleInput, timeZone) : null;
  const scheduleInFuture = !!scheduleIso && Date.parse(scheduleIso) > Date.now() + 60_000;

  /** Saves the form (create or replace); returns the stored post. */
  const persist = async (): Promise<OwnerPost> => {
    if (!form) throw new Error('form not ready');
    const body = postWriteBody(form, locales, post?.updated_at);
    if (!post) {
      const created = await createBlogPost(token, body);
      return created;
    }
    return updateBlogPost(token, post.id, body);
  };

  const run = async (action: BlogPublishAction, redirect?: RemovalRedirect) => {
    if (!form || busy) return;
    if (action === 'schedule' && !scheduleInFuture) {
      setError(t('scheduleNeedsFuture'));
      focusField('schedule');
      return;
    }
    setBusy(action);
    setError(null);
    setNotice(null);
    const token0 = saveToken();
    const savedSnapshot = snapshot;
    const sentForm = form;
    const sentSchedule = scheduleInput;
    try {
      let next = await persist();
      const wasNew = !post;
      switch (action) {
        case 'publish':
          next = await publishBlogPost(token, next.id, scheduleIso && !scheduleInFuture ? scheduleIso : null);
          break;
        case 'schedule':
          next = await publishBlogPost(token, next.id, scheduleIso);
          break;
        case 'publishNow':
          next = await publishBlogPost(token, next.id, new Date().toISOString());
          break;
        case 'unschedule':
          next = await unpublishBlogPost(token, next.id);
          break;
        case 'unpublish':
          next = await unpublishBlogPost(token, next.id, redirect);
          break;
        case 'update':
          // A changed date on a published / scheduled post goes through publish (3.3).
          if (scheduleInput !== storedSchedule && scheduleIso) next = await publishBlogPost(token, next.id, scheduleIso);
          break;
        default:
          break;
      }
      markSaved(savedSnapshot, token0);
      // Typed while the request was in flight: keep it over the stored post.
      if (saveToken() !== token0) keepEditsRef.current = { form: sentForm, schedule: sentSchedule };
      setPost(next);
      setNotice(t(`done.${action}`));
      setUnpublishOpen(false);
      if (wasNew) router.replace(`${BLOG_HREF}/${next.id}`);
    } catch (err) {
      if (action === 'unpublish') setUnpublishError(describeError(err));
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  // ── Cover ─────────────────────────────────────────────────────────────────
  const pickCover = async () => {
    if (coverBusy) return;
    setCoverBusy(true);
    try {
      const [picked] = await pickMedia({ kind: 'image', folder: 'content', context: { source: 'blog-cover' } });
      if (picked) patchForm({ cover_url: picked.url });
    } finally {
      setCoverBusy(false);
    }
  };

  // ── Inline new category ───────────────────────────────────────────────────
  const createCategory = async () => {
    if (!newCategory || !newCategory.name.trim() || categoryBusy) return;
    setCategoryBusy(true);
    setError(null);
    try {
      const created = await createBlogCategory(token, {
        parent_id: newCategory.parent || null,
        translations: [{ locale: activeLocale, name: newCategory.name.trim(), slug: null, description: null, meta_title: null, meta_desc: null }],
      });
      const list = await listBlogCategories(token).catch(() => [...categories, created]);
      setCategories(list);
      patchForm({ category_id: created.id });
      setNewCategory(null);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setCategoryBusy(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border py-16 text-center">
        <p className="text-sm text-destructive">{loadError}</p>
        <Link href={BLOG_HREF} className="text-sm underline">{t('backToList')}</Link>
      </div>
    );
  }
  if (!form) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const slugPreview = blogSlugPreview(tr.slugTouched ? tr.slug : '', tr.title, activeLocale);
  const filled = Object.fromEntries(allLocales.map((l) => [l, isTranslationWritten(form.translations[l])]));
  const actions = blogPublishActions(status, isPublic);
  const warnings = blogPublishWarnings(form, locales);
  const primaryLocked = activeLocale === primaryLocale && status !== null && status !== 'DRAFT';
  const publicTranslation =
    post?.translations.find((x) => x.locale === activeLocale && x.is_published) ??
    post?.translations.find((x) => x.locale === primaryLocale && x.is_published);
  const viewUrl = isPublic && publicTranslation ? store.blogPostUrl(publicTranslation.slug, publicTranslation.locale) : null;
  const previewUrl = post && publicTranslation ? store.blogPostUrl(publicTranslation.slug, publicTranslation.locale) : null;
  const categoryOptions = [
    { value: '', label: t('noCategory') },
    ...categorySelectOptions(categories, activeLocale, primaryLocale).map((o) => ({ value: o.value, label: o.label })),
  ];
  const zoneNote = timeZoneDiffers(timeZone, browserZone());
  const title = post ? form.translations[primaryLocale]?.title || t('untitled') : t('newPost');
  const coverSrc = resolveMediaUrl(form.cover_url);

  const actionButton = (action: BlogPublishAction) => {
    const primary = action === 'publish' || action === 'update' || action === 'publishNow';
    const label = t(`actions.${action}`);
    const disabled = readOnly || busy !== null || (action === 'schedule' && !scheduleInFuture);
    return (
      <Button
        key={action}
        type="button"
        size="sm"
        variant={primary ? 'default' : action === 'unpublish' ? 'outline' : 'outline'}
        className={action === 'unpublish' ? 'text-red-600' : ''}
        disabled={disabled}
        onClick={() => {
          if (action === 'unpublish' && isPublic) {
            setUnpublishError(null);
            setUnpublishOpen(true);
          } else void run(action);
        }}
      >
        {busy === action && <Loader2 className="me-1 size-3.5 animate-spin" />}
        {label}
      </Button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link href={BLOG_HREF} className="inline-flex size-8 items-center justify-center rounded-md border hover:bg-zinc-50" aria-label={t('backToList')}>
            <ArrowLeft className="size-4 rtl:rotate-180" />
          </Link>
          <h1 className="truncate text-xl font-semibold tracking-tight" dir="auto">{title}</h1>
          {post && <BlogStatusBadge status={post.status} isPublic={post.is_public} publishedAt={post.published_at} timeZone={timeZone} />}
          {dirty && <span className="text-xs text-amber-700">{t('unsaved')}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {post && <PreviewOnStoreButton href={previewUrl} disabledHint={t('previewNeedsSlug')} />}
          {viewUrl && (
            <a href={viewUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-zinc-50">
              <ExternalLink className="size-3.5" />
              {t('viewInStore')}
            </a>
          )}
        </div>
      </div>

      {readOnly && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{t('readOnly')}</div>
      )}
      {changed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <span>{t('changedElsewhere')}</span>
          <Button size="sm" variant="outline" className="h-7" onClick={loadPost}>
            {t('reload')}
          </Button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label={tc('close')} className="opacity-70 hover:opacity-100">
            <X className="size-3.5" />
          </button>
        </div>
      )}
      {notice && !error && (
        <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main column */}
        <div className="min-w-0 space-y-4">
          <Card className="shadow-none">
            <CardContent className="space-y-4 pt-4">
              <LocaleTabs value={activeLocale} onChange={setActiveLocale} locales={allLocales} primaryLocale={primaryLocale} filled={filled} showSingle />
              <div className="flex items-start justify-between gap-4 rounded-md border bg-zinc-50/60 px-3 py-2">
                <div className="min-w-0">
                  <label htmlFor="blog-show-language" className="block text-sm font-medium">{t('showLanguage')}</label>
                  <p className="text-xs text-muted-foreground">{primaryLocked ? t('showLanguageLocked') : t('showLanguageHint')}</p>
                </div>
                <ToggleSwitch
                  id="blog-show-language"
                  checked={tr.is_published}
                  disabled={readOnly || primaryLocked}
                  onChange={(v) => patchTr({ is_published: v })}
                  label={t('showLanguage')}
                />
              </div>
              <div className="space-y-3" lang={activeLocale}>
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-sm font-medium">
                    {t('title')}
                    <span className="text-[11px] tabular-nums text-muted-foreground">{tr.title.length} / {BLOG_LIMITS.title}</span>
                  </span>
                  <Input
                    id="blog-field-title"
                    dir={dir}
                    value={tr.title}
                    maxLength={BLOG_LIMITS.title}
                    disabled={readOnly}
                    onChange={(e) => patchTr({ title: e.target.value })}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">{t('slug')}</span>
                  <Input
                    id="blog-field-slug"
                    dir="ltr"
                    value={tr.slugTouched ? tr.slug : ''}
                    placeholder={slugPreview}
                    maxLength={200}
                    disabled={readOnly}
                    onChange={(e) => patchTr({ slug: e.target.value, slugTouched: e.target.value !== '' })}
                  />
                  <span className="block text-[11px] text-muted-foreground" dir="ltr">
                    {(activeLocale === primaryLocale ? '' : `/${activeLocale}`) + `/blog/${slugPreview || '…'}`}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">{t('slugHint')}</span>
                </label>
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-sm font-medium">
                    {t('excerpt')}
                    <span className="text-[11px] tabular-nums text-muted-foreground">{tr.excerpt.length} / {BLOG_LIMITS.excerpt}</span>
                  </span>
                  <Textarea
                    id="blog-field-excerpt"
                    dir={dir}
                    rows={3}
                    value={tr.excerpt}
                    maxLength={BLOG_LIMITS.excerpt}
                    placeholder={tr.auto_excerpt || t('excerptPlaceholder')}
                    disabled={readOnly}
                    onChange={(e) => patchTr({ excerpt: e.target.value })}
                  />
                  <span className="block text-[11px] text-muted-foreground">{t('excerptHint')}</span>
                </label>
                <div className="space-y-1" id="blog-field-body">
                  <span className="flex items-center justify-between text-sm font-medium">
                    {t('body')}
                    {post && <span className="text-[11px] text-muted-foreground">{t('readingTime', { minutes: tr.reading_minutes })}</span>}
                  </span>
                  <RichTextEditor
                    content={tr.body}
                    onChange={(html) => {
                      canon.current.learn(tr.body, html);
                      patchTr({ body: html });
                    }}
                    dir={dir}
                    media="full"
                    preserve
                    hideH1
                    productLinks={{ token, contentLocale: activeLocale }}
                    productEmbeds
                    blogLinks
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <BlogSeoCard translation={tr} slug={slugPreview} host={host} dir={dir} onChange={(p) => patchTr(p)} />
        </div>

        {/* Side column */}
        <div className="space-y-4">
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('publish')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">{t('statusLabel')}</span>
                {post ? (
                  <BlogStatusBadge status={post.status} isPublic={post.is_public} publishedAt={post.published_at} timeZone={timeZone} />
                ) : (
                  <BlogStatusBadge status="DRAFT" isPublic={false} publishedAt={null} />
                )}
              </div>
              <label className="block space-y-1" id="blog-field-schedule">
                <span className="text-sm font-medium">{blogStatusView({ status: status ?? 'DRAFT', is_public: isPublic }) === 'DRAFT' ? t('scheduleAt') : t('publishDate')}</span>
                <Input
                  type="datetime-local"
                  value={scheduleInput}
                  disabled={readOnly}
                  onChange={(e) => setScheduleInput(e.target.value)}
                />
                <span className="block text-[11px] text-muted-foreground">
                  {t('timezoneNote', { zone: timeZone })}
                  {zoneNote ? ` ${t('timezoneDiffers')}` : ''}
                </span>
              </label>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="blog-featured" className="text-sm">
                  {t('featured')}
                  <span className="block text-[11px] text-muted-foreground">{t('featuredHint', { max: BLOG_LIMITS.featured })}</span>
                </label>
                <ToggleSwitch id="blog-featured" checked={form.is_featured} disabled={readOnly} onChange={(v) => patchForm({ is_featured: v })} label={t('featured')} />
              </div>
              {warnings.length > 0 && (
                <ul className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {warnings.map((w) => (
                    <li key={w.kind === 'noCover' ? 'cover' : `alt-${w.locale}`} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
                      {w.kind === 'noCover' ? t('warnNoCover') : t('warnImagesNoAlt', { count: w.count, locale: w.locale.toUpperCase() })}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2 border-t pt-3">{actions.map(actionButton)}</div>
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('coverImage')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2" id="blog-field-cover">
              {coverSrc ? (
                <div className="relative overflow-hidden rounded-md border">
                  {/* eslint-disable-next-line @next/next/no-img-element -- remote API-host image */}
                  <img src={coverSrc} alt="" className="aspect-video w-full object-cover" />
                  {!readOnly && (
                    <div className="absolute inset-x-2 bottom-2 flex justify-end gap-1">
                      <Button type="button" size="sm" variant="secondary" className="h-7" onClick={() => void pickCover()}>
                        {t('changeCover')}
                      </Button>
                      <Button type="button" size="sm" variant="secondary" className="h-7 text-red-600" onClick={() => patchForm({ cover_url: null })}>
                        {t('removeCover')}
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={readOnly || coverBusy}
                  onClick={() => void pickCover()}
                  className="flex aspect-video w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground hover:bg-zinc-50"
                >
                  {coverBusy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                  {t('addCover')}
                </button>
              )}
              <p className="text-[11px] text-muted-foreground">{t('coverHint')}</p>
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('organisation')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5" id="blog-field-category">
                <span className="text-sm font-medium">{t('category')}</span>
                <SearchableSelect
                  value={form.category_id ?? ''}
                  onChange={(v) => patchForm({ category_id: v || null })}
                  options={categoryOptions}
                  placeholder={t('noCategory')}
                />
                {!readOnly &&
                  (newCategory ? (
                    <div className="space-y-1.5 rounded-md border p-2">
                      <Input
                        autoFocus
                        dir={dir}
                        maxLength={BLOG_LIMITS.categoryName}
                        placeholder={t('newCategoryName', { locale: activeLocale.toUpperCase() })}
                        value={newCategory.name}
                        onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })}
                      />
                      <select
                        className="h-8 w-full rounded-md border bg-background ps-2 pe-7 text-xs"
                        value={newCategory.parent}
                        onChange={(e) => setNewCategory({ ...newCategory, parent: e.target.value })}
                        aria-label={t('newCategoryParent')}
                      >
                        <option value="">{t('newCategoryNoParent')}</option>
                        {categoryParentOptions(categories, null, activeLocale, primaryLocale).map((o) => (
                          <option key={o.id} value={o.id} disabled={o.blocked !== null}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex justify-end gap-1">
                        <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setNewCategory(null)}>
                          {tc('cancel')}
                        </Button>
                        <Button type="button" size="sm" className="h-7" disabled={categoryBusy || !newCategory.name.trim()} onClick={() => void createCategory()}>
                          {t('newCategoryAdd')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline" onClick={() => setNewCategory({ name: '', parent: '' })}>
                      <Plus className="size-3" />
                      {t('newCategory')}
                    </button>
                  ))}
              </div>

              <div className="space-y-1.5">
                <span className="text-sm font-medium">{t('tagsIn', { locale: activeLocale.toUpperCase() })}</span>
                <BlogTagInput
                  token={token}
                  locale={activeLocale}
                  primaryLocale={primaryLocale}
                  value={form.tags}
                  disabled={readOnly}
                  onChange={(tags) => patchForm({ tags })}
                />
              </div>

              <label className="block space-y-1">
                <span className="text-sm font-medium">{t('author')}</span>
                <Input
                  id="blog-field-author"
                  dir="auto"
                  maxLength={BLOG_LIMITS.author}
                  value={form.author_name}
                  placeholder={t('authorPlaceholder')}
                  disabled={readOnly}
                  onChange={(e) => patchForm({ author_name: e.target.value })}
                />
                <span className="block text-[11px] text-muted-foreground">{t('authorHint')}</span>
              </label>
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('relatedProducts')}</CardTitle>
            </CardHeader>
            <CardContent>
              <BlogRelatedProducts
                token={token}
                locale={activeLocale}
                primaryLocale={primaryLocale}
                value={form.products}
                onChange={(products) => patchForm({ products })}
              />
            </CardContent>
          </Card>
        </div>
      </div>

      {post && (
        <RemovalRedirectDialog
          key={unpublishOpen ? 'open' : 'closed'}
          open={unpublishOpen}
          onOpenChange={setUnpublishOpen}
          mode="unpublish"
          isPublic={isPublic}
          title={form.translations[primaryLocale]?.title || t('untitled')}
          categories={categories}
          token={token}
          contentLocale={uiLocale && locales.includes(uiLocale) ? uiLocale : primaryLocale}
          primaryLocale={primaryLocale}
          busy={busy === 'unpublish'}
          error={unpublishError}
          onConfirm={(redirect) => void run('unpublish', redirect ?? { kind: 'blog' })}
        />
      )}
    </div>
  );
}
