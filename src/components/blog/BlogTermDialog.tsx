'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LocaleTabs } from '@/components/common/LocaleTabs';
import { BLOG_LIMITS, blogSlugPreview, termFormHasName, type TermTranslationForm } from '@/lib/blog';

const RTL = new Set(['ar']);

/**
 * Locale-tabbed dialog of a category or tag (WordPress term screens): name,
 * slug, description and, for categories, meta title / description. A
 * locale without a name is not sent (a term needs at least one name).
 * `extra` renders above the tabs (the category Parent select).
 */
export function BlogTermDialog({
  open,
  onClose,
  title,
  kind,
  locales,
  primaryLocale,
  initial,
  busy,
  error,
  extra,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  kind: 'category' | 'tag';
  locales: string[];
  primaryLocale: string;
  initial: Record<string, TermTranslationForm>;
  busy: boolean;
  error: string | null;
  extra?: ReactNode;
  onSave: (form: Record<string, TermTranslationForm>) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-2xl">
        {open && (
          <TermDialogBody
            title={title}
            kind={kind}
            locales={locales}
            primaryLocale={primaryLocale}
            initial={initial}
            busy={busy}
            error={error}
            extra={extra}
            onSave={onSave}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TermDialogBody({
  title,
  kind,
  locales,
  primaryLocale,
  initial,
  busy,
  error,
  extra,
  onSave,
  onClose,
}: {
  title: string;
  kind: 'category' | 'tag';
  locales: string[];
  primaryLocale: string;
  initial: Record<string, TermTranslationForm>;
  busy: boolean;
  error: string | null;
  extra?: ReactNode;
  onSave: (form: Record<string, TermTranslationForm>) => void;
  onClose: () => void;
}) {
  const t = useTranslations('blog.terms');
  const [form, setForm] = useState(initial);
  const [locale, setLocale] = useState(primaryLocale);
  const [missingName, setMissingName] = useState(false);
  const current = form[locale] ?? { name: '', slug: '', description: '', meta_title: '', meta_desc: '' };
  const dir = RTL.has(locale) ? 'rtl' : 'ltr';
  const nameMax = kind === 'tag' ? BLOG_LIMITS.tagName : BLOG_LIMITS.categoryName;

  const set = (patch: Partial<TermTranslationForm>) => {
    setMissingName(false);
    setForm((f) => ({ ...f, [locale]: { ...current, ...patch } }));
  };

  const filled = Object.fromEntries(locales.map((l) => [l, !!form[l]?.name.trim()]));
  const preview = blogSlugPreview(current.slug, current.name, locale);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="space-y-4 py-1">
        {extra}
        <LocaleTabs value={locale} onChange={setLocale} locales={locales} primaryLocale={primaryLocale} filled={filled} hint={false} />
        <div className="space-y-3" dir={dir} lang={locale}>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('name')}</span>
            <Input id={`blog-term-name-${locale}`} value={current.name} maxLength={nameMax} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('slug')}</span>
            <Input dir="ltr" value={current.slug} maxLength={200} placeholder={preview} onChange={(e) => set({ slug: e.target.value })} />
            <span className="block text-[11px] text-muted-foreground" dir="ltr">
              /blog/{kind}/{preview || '…'}
            </span>
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('description')}</span>
            <Textarea rows={3} value={current.description} maxLength={BLOG_LIMITS.termDescription} onChange={(e) => set({ description: e.target.value })} />
          </label>
          {kind === 'category' && (
            <>
              <label className="block space-y-1">
                <span className="text-sm font-medium">{t('metaTitle')}</span>
                <Input value={current.meta_title} maxLength={BLOG_LIMITS.metaTitle} onChange={(e) => set({ meta_title: e.target.value })} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">{t('metaDescription')}</span>
                <Textarea rows={2} value={current.meta_desc} maxLength={BLOG_LIMITS.metaDesc} onChange={(e) => set({ meta_desc: e.target.value })} />
              </label>
            </>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">{t('languagesHint')}</p>
        {(missingName || error) && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{missingName ? t('nameRequired') : error}</div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" size="sm" disabled={busy} onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={() => {
            if (!termFormHasName(form)) {
              setMissingName(true);
              return;
            }
            onSave(form);
          }}
        >
          {busy ? t('saving') : t('save')}
        </Button>
      </DialogFooter>
    </>
  );
}
