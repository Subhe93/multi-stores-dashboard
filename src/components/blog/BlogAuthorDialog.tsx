'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ImagePlus, Loader2, UserRound } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LocaleTabs } from '@/components/common/LocaleTabs';
import { pickMedia } from '@/components/media/MediaPicker';
import { resolveMediaUrl } from '@/lib/media';
import {
  BLOG_AUTHOR_LINK_KEYS,
  BLOG_LIMITS,
  authorFormFromOwner,
  authorSlugPreview,
  authorWriteBody,
  blogAuthorErrorTarget,
  blogAuthorFieldId,
  emptyAuthorTranslation,
  isBlogChanged,
  normaliseAuthorLink,
  type AuthorTranslationForm,
  type BlogAuthorForm,
  type BlogAuthorLinkKey,
  type OwnerAuthor,
} from '@/lib/blog';
import { createBlogAuthor, getBlogAuthor, updateBlogAuthor } from '@/lib/blog.api';
import { BlogAuthorLinkIcon } from './BlogAuthorLinkIcon';
import { useBlogError } from './useBlogError';

const RTL = new Set(['ar', 'fa', 'he', 'ur', 'ku']);

export interface BlogAuthorDialogProps {
  open: boolean;
  token: string;
  /** Stored author to edit; null = a new author. */
  author: OwnerAuthor | null;
  /** Name prefilled in a new author (legacy typed name of a post). */
  initialName?: string;
  locales: string[];
  primaryLocale: string;
  onClose: () => void;
  onSaved: (author: OwnerAuthor, created: boolean) => void;
}

/**
 * Create / edit dialog of a blog author (M186 8.1): photo, name, slug,
 * order and the profile links on two columns, then the per-locale texts
 * (name override, job title, bio) in locale tabs. Saves itself (POST / PUT
 * /authors) so the Authors screen and the post editor's picker share it.
 */
export function BlogAuthorDialog(props: BlogAuthorDialogProps) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestClose = () => {
    if (busy) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    props.onClose();
  };
  return (
    <Dialog
      open={props.open}
      onOpenChange={(o) => {
        if (!o) requestClose();
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        {props.open && (
          <AuthorDialogBody
            {...props}
            busy={busy}
            setBusy={setBusy}
            onDirty={setDirty}
            confirmDiscard={confirmDiscard}
            setConfirmDiscard={setConfirmDiscard}
            requestClose={requestClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Counter({ length, max }: { length: number; max: number }) {
  return (
    <span className={`text-[11px] tabular-nums ${length > max ? 'text-red-600' : 'text-muted-foreground'}`} dir="ltr">
      {length}/{max}
    </span>
  );
}

function AuthorDialogBody({
  token,
  author,
  initialName,
  locales,
  primaryLocale,
  onClose,
  onSaved,
  busy,
  setBusy,
  onDirty,
  confirmDiscard,
  setConfirmDiscard,
  requestClose,
}: BlogAuthorDialogProps & {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onDirty: (dirty: boolean) => void;
  confirmDiscard: boolean;
  setConfirmDiscard: (v: boolean) => void;
  requestClose: () => void;
}) {
  const t = useTranslations('blog.authors');
  const describeError = useBlogError();
  const [stored, setStored] = useState<OwnerAuthor | null>(author);
  const [base, setBase] = useState<BlogAuthorForm>(() => authorFormFromOwner(author, locales, initialName ?? ''));
  const [form, setForm] = useState<BlogAuthorForm>(base);
  const [locale, setLocale] = useState(primaryLocale);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [reloading, setReloading] = useState(false);

  const snapshot = useMemo(() => JSON.stringify(base), [base]);
  const isDirty = JSON.stringify(form) !== snapshot;
  // Parent guard state (closing with unsaved edits asks first).
  useEffect(() => {
    onDirty(isDirty);
  }, [isDirty, onDirty]);

  const patch = (p: Partial<BlogAuthorForm>) => {
    setError(null);
    setForm((f) => ({ ...f, ...p }));
  };
  const current: AuthorTranslationForm = form.translations[locale] ?? emptyAuthorTranslation();
  const patchLocale = (p: Partial<AuthorTranslationForm>) => {
    setError(null);
    setForm((f) => ({ ...f, translations: { ...f.translations, [locale]: { ...(f.translations[locale] ?? emptyAuthorTranslation()), ...p } } }));
  };
  const setLink = (key: BlogAuthorLinkKey, value: string) => {
    setError(null);
    setForm((f) => ({ ...f, links: { ...f.links, [key]: value } }));
  };

  const slugPreview = authorSlugPreview(form.name, primaryLocale, form.slugTouched ? form.slug : '');
  const filled = Object.fromEntries(
    locales.map((l) => {
      const tr = form.translations[l];
      return [l, !!tr && !!(tr.name.trim() || tr.job_title.trim() || tr.bio.trim())];
    }),
  );
  const dir = RTL.has(locale) ? 'rtl' : 'ltr';

  const focus = (id: string) => {
    setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      (el.matches('input,textarea,button') ? el : el.querySelector<HTMLElement>('input,textarea,button'))?.focus({ preventScroll: true });
    }, 60);
  };

  const chooseAvatar = async () => {
    if (avatarBusy) return;
    setAvatarBusy(true);
    try {
      const [picked] = await pickMedia({ kind: 'image', folder: 'content', context: { source: 'blog-author' } });
      if (picked) patch({ avatar_url: picked.url });
    } finally {
      setAvatarBusy(false);
    }
  };

  const reload = async () => {
    if (!stored) return;
    setReloading(true);
    try {
      const fresh = await getBlogAuthor(token, stored.id);
      const next = authorFormFromOwner(fresh, locales);
      setStored(fresh);
      setBase(next);
      setForm(next);
      setChanged(false);
      setError(null);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setReloading(false);
    }
  };

  const save = async () => {
    if (busy) return;
    if (!form.name.trim()) {
      setError(t('nameRequired'));
      focus(blogAuthorFieldId('name'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = stored
        ? await updateBlogAuthor(token, stored.id, authorWriteBody(form, stored.updated_at, locales))
        : await createBlogAuthor(token, authorWriteBody(form, null, locales));
      onDirty(false);
      onSaved(saved, !stored);
    } catch (err) {
      if (isBlogChanged(err)) setChanged(true);
      setError(describeError(err));
      const target = blogAuthorErrorTarget(err);
      if (target.locale && locales.includes(target.locale)) setLocale(target.locale);
      if (target.field) focus(blogAuthorFieldId(target.field, target.locale && locales.includes(target.locale) ? target.locale : null));
    } finally {
      setBusy(false);
    }
  };

  const avatarSrc = form.avatar_url ? resolveMediaUrl(form.avatar_url) : undefined;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{stored ? t('edit') : t('add')}</DialogTitle>
      </DialogHeader>

      <div className="space-y-5 py-1">
        <div className="grid gap-6 md:grid-cols-2">
          {/* Start column: photo, name, slug, order. */}
          <div className="space-y-4">
            <div className="flex items-center gap-4" id={blogAuthorFieldId('avatar')}>
              <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-muted">
                {avatarSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarSrc} alt="" className="size-full object-cover" />
                ) : (
                  <UserRound className="size-10 text-muted-foreground" aria-hidden />
                )}
              </div>
              <div className="space-y-1.5">
                <span className="block text-sm font-medium">{t('avatar')}</span>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={avatarBusy} onClick={() => void chooseAvatar()}>
                    {avatarBusy ? <Loader2 className="me-1 size-3.5 animate-spin" /> : <ImagePlus className="me-1 size-3.5" />}
                    {t('avatarPick')}
                  </Button>
                  {form.avatar_url && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => patch({ avatar_url: null })}>
                      {t('avatarRemove')}
                    </Button>
                  )}
                </div>
                <span className="block text-[11px] text-muted-foreground">{t('avatarHint')}</span>
              </div>
            </div>

            <label className="block space-y-1">
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">
                  {t('name')} <span className="text-red-600">*</span>
                </span>
                <Counter length={form.name.length} max={BLOG_LIMITS.author} />
              </span>
              <Input
                id={blogAuthorFieldId('name')}
                dir="auto"
                value={form.name}
                maxLength={BLOG_LIMITS.author}
                required
                aria-required
                onChange={(e) => patch({ name: e.target.value })}
              />
              <span className="block text-[11px] text-muted-foreground">{t('nameHint')}</span>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium">{t('slug')}</span>
              <Input
                id={blogAuthorFieldId('slug')}
                dir="ltr"
                value={form.slugTouched ? form.slug : ''}
                maxLength={200}
                placeholder={slugPreview}
                onChange={(e) => patch({ slug: e.target.value, slugTouched: true })}
              />
              <span className="block break-all text-[11px] text-muted-foreground">{t('slugHint', { slug: slugPreview || '…' })}</span>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium">{t('order')}</span>
              <Input
                id={blogAuthorFieldId('order')}
                type="number"
                inputMode="numeric"
                dir="ltr"
                min={0}
                max={BLOG_LIMITS.authorOrderMax}
                step={1}
                className="w-28"
                value={form.sort_order}
                onChange={(e) => patch({ sort_order: e.target.value })}
              />
              <span className="block text-[11px] text-muted-foreground">{t('orderHint')}</span>
            </label>
          </div>

          {/* End column: profile links. */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t('links')}</legend>
            <p className="text-[11px] text-muted-foreground">{t('linksHint')}</p>
            {BLOG_AUTHOR_LINK_KEYS.map((key) => (
              <label key={key} className="flex items-center gap-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md border text-muted-foreground" title={t(`link.${key}`)}>
                  <BlogAuthorLinkIcon kind={key} />
                </span>
                <span className="sr-only">{t(`link.${key}`)}</span>
                <Input
                  id={blogAuthorFieldId(`link-${key}`)}
                  type="url"
                  inputMode="url"
                  dir="ltr"
                  className="h-8 text-sm"
                  placeholder="https://"
                  maxLength={BLOG_LIMITS.authorLink}
                  value={form.links[key]}
                  aria-label={t(`link.${key}`)}
                  onChange={(e) => setLink(key, e.target.value)}
                  onBlur={(e) => setLink(key, normaliseAuthorLink(e.target.value) ?? '')}
                />
              </label>
            ))}
          </fieldset>
        </div>

        {/* Full width: texts per content locale. */}
        <div className="space-y-3 rounded-lg border p-4">
          <span className="block text-sm font-medium">{t('localeTexts')}</span>
          <LocaleTabs value={locale} onChange={setLocale} locales={locales} primaryLocale={primaryLocale} filled={filled} hint={false} showSingle />
          <div className="space-y-3" dir={dir} lang={locale}>
            <label className="block space-y-1">
              <span className="text-sm font-medium">{t('localeName', { locale: locale.toUpperCase() })}</span>
              <Input
                id={blogAuthorFieldId('locale_name', locale)}
                dir="auto"
                value={current.name}
                maxLength={BLOG_LIMITS.author}
                placeholder={form.name}
                onChange={(e) => patchLocale({ name: e.target.value })}
              />
              <span className="block text-[11px] text-muted-foreground">{t('localeNameHint')}</span>
            </label>
            <label className="block space-y-1">
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{t('jobTitle')}</span>
                <Counter length={current.job_title.length} max={BLOG_LIMITS.authorJobTitle} />
              </span>
              <Input
                id={blogAuthorFieldId('job_title', locale)}
                dir="auto"
                value={current.job_title}
                maxLength={BLOG_LIMITS.authorJobTitle}
                placeholder={t('jobTitlePlaceholder')}
                onChange={(e) => patchLocale({ job_title: e.target.value })}
              />
            </label>
            <label className="block space-y-1">
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{t('bio')}</span>
                <Counter length={current.bio.length} max={BLOG_LIMITS.authorBio} />
              </span>
              <Textarea
                id={blogAuthorFieldId('bio', locale)}
                dir="auto"
                rows={4}
                value={current.bio}
                maxLength={BLOG_LIMITS.authorBio}
                onChange={(e) => patchLocale({ bio: e.target.value })}
              />
              <span className="block text-[11px] text-muted-foreground">{t('bioHint')}</span>
            </label>
          </div>
        </div>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <span>{error}</span>
            {changed && stored && (
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={reloading} onClick={() => void reload()}>
                {t('reload')}
              </Button>
            )}
          </div>
        )}

        {confirmDiscard && (
          <div role="alertdialog" aria-label={t('discardTitle')} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
            <span className="text-xs font-medium text-amber-900">{t('discardTitle')}</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setConfirmDiscard(false)}>
                {t('keepEditing')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setConfirmDiscard(false);
                  onDirty(false);
                  onClose();
                }}
              >
                {t('discard')}
              </Button>
            </div>
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" size="sm" disabled={busy} onClick={requestClose}>
          {t('cancel')}
        </Button>
        <Button size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? t('saving') : t('save')}
        </Button>
      </DialogFooter>
    </>
  );
}
