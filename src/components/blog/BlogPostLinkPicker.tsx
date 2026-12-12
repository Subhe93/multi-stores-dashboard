'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { getBlogPost, listBlogPosts } from '@/lib/blog.api';
import { blogPostPath, type OwnerPostListItem } from '@/lib/blog';

/**
 * "Blog post" tab of the editor link dialog (M184, D13): the store's posts
 * that have a translation in the edited locale, searched by title. Picking
 * one reads the post and writes the store-relative `/blog/<slug>` of that
 * locale; the storefront adds the locale / market prefix when it renders.
 */
export function BlogPostLinkPicker({
  token,
  contentLocale,
  value,
  onChange,
}: {
  token: string;
  contentLocale: string;
  value: string;
  onChange: (path: string) => void;
}) {
  const t = useTranslations('components.linkDialog');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const key = `${debounced}|${contentLocale}`;
  const [loaded, setLoaded] = useState<{ key: string; rows: OwnerPostListItem[]; failed: boolean }>({ key: '', rows: [], failed: false });
  const [picked, setPicked] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    const h = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(h);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ locale: contentLocale, limit: '20', page: '1' });
    if (debounced) params.set('q', debounced);
    listBlogPosts(token, `?${params.toString()}`)
      .then((list) => {
        if (!cancelled) setLoaded({ key, rows: list.items, failed: false });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, rows: [], failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [token, contentLocale, debounced, key]);

  const options = useMemo(
    () => loaded.rows.map((row) => ({ value: row.id, label: row.title || row.id })),
    [loaded.rows],
  );

  const pick = async (id: string) => {
    const row = loaded.rows.find((r) => r.id === id);
    setError(null);
    setResolving(true);
    try {
      const post = await getBlogPost(token, id);
      const slug = post.translations.find((tr) => tr.locale === contentLocale)?.slug;
      if (!slug) {
        setError(t('blogNoTranslation'));
        onChange('');
        return;
      }
      setPicked({ id, title: post.translations.find((tr) => tr.locale === contentLocale)?.title || row?.title || id });
      onChange(blogPostPath(slug));
    } catch {
      setError(t('blogLoadFailed'));
      onChange('');
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <SearchableSelect
        options={options}
        value=""
        onChange={(id) => void pick(id)}
        placeholder={t('blogSearch')}
        searchPlaceholder={t('blogSearch')}
        onSearchChange={setQuery}
        loading={loaded.key !== key || resolving}
        emptyText={loaded.failed ? t('blogLoadFailed') : t('blogEmpty')}
      />
      {picked && value && (
        <p className="text-xs">
          <span className="font-medium" dir="auto">{picked.title}</span>{' '}
          <code dir="ltr" className="rounded bg-zinc-100 px-1 text-[11px]">{value}</code>
        </p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-[11px] text-muted-foreground">{t('blogHint')}</p>
    </div>
  );
}
