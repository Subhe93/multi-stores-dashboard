'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ToggleSwitch } from '@/components/common/ToggleSwitch';
import { LocaleTabs } from '@/components/common/LocaleTabs';
import { api } from '@/lib/api';
import { useTransientFlag } from '@/lib/useTransientFlag';
import { sanitizeStoreApps, setCachedStoreApps } from '@/lib/useStoreApps';
import {
  BLOG_LIMITS,
  BLOG_SETTINGS_RANGES,
  BLOG_WIDGETS,
  blogSettingsBody,
  moveWidget,
  normalizeBlogSettings,
  toggleWidget,
  type BlogSettings,
  type BlogWidget,
} from '@/lib/blog';
import type { MyStoreAppView } from '@/lib/storeApps.registry';
import { useBlogError } from './useBlogError';

const WIDGET_KEYS: Record<BlogWidget, string> = {
  search: 'widgetSearch',
  recent: 'widgetRecent',
  categories: 'widgetCategories',
  tags: 'widgetTags',
};

/**
 * Settings of the `blog` app (4.1, 9.2): blog title and description per
 * locale, three display switches, posts per page and the sidebar widgets
 * (on / off and order, WordPress widgets). Saved through
 * PUT /stores/my/apps/blog `{ settings }` with every key (the API replaces
 * the whole object and revalidates the store).
 */
export function BlogSettingsCard({
  app,
  token,
  locales,
  primaryLocale,
}: {
  app: MyStoreAppView;
  token: string;
  locales: string[];
  primaryLocale: string;
}) {
  const t = useTranslations('blog.settings');
  const describeError = useBlogError();
  const persisted = normalizeBlogSettings(app.settings);
  const [draft, setDraft] = useState<BlogSettings>(persisted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, flashSaved] = useTransientFlag();
  const [locale, setLocale] = useState(primaryLocale);
  const dirty = JSON.stringify(blogSettingsBody(draft, {})) !== JSON.stringify(persisted);

  const patch = (p: Partial<BlogSettings>) => setDraft((d) => ({ ...d, ...p }));

  const save = async () => {
    if (busy) return;
    const next = blogSettingsBody(draft, {});
    setBusy(true);
    setError(null);
    try {
      const result = await api<MyStoreAppView[]>('/stores/my/apps/blog', {
        method: 'PUT',
        token,
        body: JSON.stringify({ settings: next }),
      });
      const refreshed = sanitizeStoreApps(result);
      if (refreshed) setCachedStoreApps(refreshed);
      setDraft(next);
      flashSaved();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const numberField = (key: 'posts_per_page' | 'sidebar_recent_count' | 'sidebar_tag_limit', label: string, disabled = false) => {
    const [min, max] = BLOG_SETTINGS_RANGES[key];
    return (
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>{label}</span>
        <Input
          type="number"
          min={min}
          max={max}
          step={1}
          className="h-8 w-20"
          disabled={disabled}
          value={draft[key]}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) patch({ [key]: Math.min(max, Math.max(min, Math.trunc(n))) } as Partial<BlogSettings>);
          }}
        />
      </label>
    );
  };

  const switchRow = (id: string, key: 'show_author' | 'show_reading_time' | 'show_share' | 'sidebar_category_counts', label: string, disabled = false) => (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <ToggleSwitch id={id} checked={draft[key]} disabled={disabled} onChange={(v) => patch({ [key]: v } as Partial<BlogSettings>)} label={label} />
    </div>
  );

  const widgets = draft.sidebar_widgets;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-3">
          <LocaleTabs value={locale} onChange={setLocale} locales={locales} primaryLocale={primaryLocale} hint={false} variant="pill" />
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('blogTitle')}</span>
            <Input
              dir="auto"
              maxLength={BLOG_LIMITS.blogTitle}
              value={draft.title[locale] ?? ''}
              placeholder={t('blogTitlePlaceholder')}
              onChange={(e) => patch({ title: { ...draft.title, [locale]: e.target.value } })}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('blogDescription')}</span>
            <Textarea
              dir="auto"
              rows={2}
              maxLength={BLOG_LIMITS.blogDescription}
              value={draft.description[locale] ?? ''}
              onChange={(e) => patch({ description: { ...draft.description, [locale]: e.target.value } })}
            />
          </label>
        </div>

        <div className="space-y-3 border-t pt-4">
          {switchRow('blog-show-author', 'show_author', t('showAuthor'))}
          {switchRow('blog-show-reading-time', 'show_reading_time', t('showReadingTime'))}
          {switchRow('blog-show-share', 'show_share', t('showShare'))}
          {numberField('posts_per_page', t('postsPerPage'))}
        </div>

        <div className="space-y-3 border-t pt-4">
          <div>
            <p className="text-sm font-medium">{t('sidebar')}</p>
            <p className="text-xs text-muted-foreground">{t('sidebarHint')}</p>
          </div>
          <ul className="space-y-1.5">
            {[...widgets, ...BLOG_WIDGETS.filter((w) => !widgets.includes(w))].map((w) => {
              const on = widgets.includes(w);
              const index = widgets.indexOf(w);
              const label = t(WIDGET_KEYS[w]);
              return (
                <li key={w} className="flex items-center gap-2 rounded-md border px-2 py-1.5">
                  <ToggleSwitch
                    id={`blog-widget-${w}`}
                    checked={on}
                    onChange={(v) => patch({ sidebar_widgets: toggleWidget(widgets, w, v) })}
                    label={label}
                  />
                  <label htmlFor={`blog-widget-${w}`} className={`flex-1 text-sm ${on ? '' : 'text-muted-foreground'}`}>
                    {label}
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={!on || index === 0}
                    title={t('moveUp')}
                    aria-label={`${t('moveUp')}: ${label}`}
                    onClick={() => patch({ sidebar_widgets: moveWidget(widgets, w, -1) })}
                  >
                    <ArrowUp className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    disabled={!on || index === widgets.length - 1}
                    title={t('moveDown')}
                    aria-label={`${t('moveDown')}: ${label}`}
                    onClick={() => patch({ sidebar_widgets: moveWidget(widgets, w, 1) })}
                  >
                    <ArrowDown className="size-3.5" />
                  </Button>
                </li>
              );
            })}
          </ul>
          {numberField('sidebar_recent_count', t('recentCount'), !widgets.includes('recent'))}
          {switchRow('blog-category-counts', 'sidebar_category_counts', t('categoryCounts'), !widgets.includes('categories'))}
          {numberField('sidebar_tag_limit', t('tagLimit'), !widgets.includes('tags'))}
        </div>

        <div className="flex items-center justify-end gap-3 border-t pt-4">
          <div aria-live="polite" className="me-auto text-xs">
            {error && <span className="text-red-600">{error}</span>}
            {saved && !error && <span className="font-medium text-emerald-600">{t('saved')}</span>}
          </div>
          <Button size="sm" disabled={!dirty || busy} onClick={() => void save()}>
            {busy ? t('saving') : t('save')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
