'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ExternalLink, Newspaper, Pencil, Star, Trash2, X } from 'lucide-react';
import { DataTable } from '@/components/common/DataTable';
import { ListEmptyState } from '@/components/common/ListEmptyState';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Button } from '@/components/ui/button';
import { useDateFormatter } from '@/components/customers/shared';
import { resolveMediaUrl } from '@/lib/media';
import {
  BLOG_HREF,
  BLOG_NO_AUTHOR,
  BLOG_STATUS_TABS,
  authorDisplayName,
  blogAuthorListQuery,
  blogTabCount,
  blogPostListQuery,
  blogTagListQuery,
  categorySelectOptions,
  isBlogListFiltered,
  parseBlogListState,
  patchBlogListState,
  serializeBlogListState,
  termName,
  type BlogListMeta,
  type BlogListState,
  type BlogPostCounts,
  type OwnerAuthor,
  type OwnerCategory,
  type OwnerPostListItem,
  type OwnerTag,
  type RemovalRedirect,
} from '@/lib/blog';
import { deleteBlogPost, getBlogPost, listBlogAuthors, listBlogCategories, listBlogPosts, listBlogTags } from '@/lib/blog.api';
import { BlogStatusBadge } from './BlogStatusBadge';
import { RemovalRedirectDialog } from './RemovalRedirectDialog';
import { useBlogError } from './useBlogError';
import { useBlogStore } from './useBlogStore';

/**
 * Post list of the blog app (5.1): status tabs with counts, category / tag /
 * language filters and a title search (all in the URL), and per row edit,
 * view in store (public posts) and delete with the D17 redirect choice.
 * `readOnly` (app switched off): listing, opening and deleting still work.
 */
export function BlogPostList({ token, readOnly }: { token: string; readOnly: boolean }) {
  const t = useTranslations('blog.list');
  const tc = useTranslations('common');
  const router = useRouter();
  const searchParams = useSearchParams();
  const fmtDate = useDateFormatter();
  const describeError = useBlogError();
  const store = useBlogStore();
  const { primaryLocale, locales, timeZone } = store;

  const state = useMemo(() => parseBlogListState(searchParams), [searchParams]);
  const query = blogPostListQuery(state);

  const [rows, setRows] = useState<OwnerPostListItem[]>([]);
  const [meta, setMeta] = useState<BlogListMeta | null>(null);
  const [counts, setCounts] = useState<BlogPostCounts>({ DRAFT: 0, SCHEDULED: 0, PUBLISHED: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [categories, setCategories] = useState<OwnerCategory[]>([]);
  const [tags, setTags] = useState<OwnerTag[]>([]);
  const [authors, setAuthors] = useState<OwnerAuthor[]>([]);
  const [tagQuery, setTagQuery] = useState('');
  const [search, setSearch] = useState(state.q);
  const [removing, setRemoving] = useState<OwnerPostListItem | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const update = useCallback(
    (patch: Partial<BlogListState>) => {
      const qs = serializeBlogListState(patchBlogListState(state, patch));
      router.replace(qs ? `${BLOG_HREF}?${qs}` : BLOG_HREF, { scroll: false });
    },
    [router, state],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    listBlogPosts(token, query)
      .then((list) => {
        if (cancelled) return;
        setRows(list.items);
        setMeta(list.meta);
        setCounts(list.counts);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(describeError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // describeError is rebuilt every render; the query string is the real input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, query, reloadKey]);

  useEffect(() => {
    listBlogCategories(token).then(setCategories).catch(() => setCategories([]));
  }, [token]);

  // M186: authors of the filter (a store has at most 200).
  useEffect(() => {
    listBlogAuthors(token, blogAuthorListQuery({ limit: 200 }))
      .then((list) => setAuthors(list.items))
      .catch(() => setAuthors([]));
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    const h = setTimeout(() => {
      listBlogTags(token, blogTagListQuery({ q: tagQuery, limit: 50 }))
        .then((list) => {
          if (!cancelled) setTags(list.items);
        })
        .catch(() => {
          if (!cancelled) setTags([]);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(h);
    };
  }, [token, tagQuery]);

  // Title search: debounced into the URL.
  useEffect(() => {
    const h = setTimeout(() => {
      const q = search.trim();
      if (q !== state.q) update({ q });
    }, 350);
    return () => clearTimeout(h);
  }, [search, state.q, update]);

  // A page past the end (after deleting the last row of a page) snaps back.
  useEffect(() => {
    if (!loading && meta && state.page > 1 && state.page > meta.totalPages) update({ page: meta.totalPages });
  }, [loading, meta, state.page, update]);

  const categoryOptions = useMemo(
    () => [
      { value: '', label: t('allCategories') },
      ...categorySelectOptions(categories, primaryLocale, primaryLocale).map((o) => ({ value: o.value, label: o.label })),
    ],
    [categories, primaryLocale, t],
  );

  const tagOptions = useMemo(() => {
    const options = [{ value: '', label: t('allTags') }, ...tags.map((tag) => ({ value: tag.id, label: termName(tag.translations, primaryLocale, primaryLocale) || tag.id }))];
    if (state.tag && !options.some((o) => o.value === state.tag)) options.push({ value: state.tag, label: t('selectedTag') });
    return options;
  }, [tags, primaryLocale, state.tag, t]);

  const authorOptions = useMemo(() => {
    const options = [
      { value: '', label: t('allAuthors') },
      { value: BLOG_NO_AUTHOR, label: t('noAuthor') },
      ...authors.map((a) => ({ value: a.id, label: authorDisplayName(a, primaryLocale) || a.slug })),
    ];
    if (state.author && !options.some((o) => o.value === state.author)) options.push({ value: state.author, label: t('filterAuthor') });
    return options;
  }, [authors, primaryLocale, state.author, t]);

  const localeOptions = useMemo(
    () => [
      { value: '', label: t('allLanguages') },
      ...locales.flatMap((l) => [
        { value: `has:${l}`, label: t('hasLocale', { locale: l.toUpperCase() }) },
        { value: `missing:${l}`, label: t('missingLocale', { locale: l.toUpperCase() }) },
      ]),
    ],
    [locales, t],
  );
  const localeValue = state.locale ? `${state.localeMode}:${state.locale}` : '';

  const confirmRemove = async (redirect: RemovalRedirect | undefined) => {
    if (!removing) return;
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      await deleteBlogPost(token, removing.id, removing.is_public ? (redirect ?? { kind: 'blog' }) : undefined);
      setRows((prev) => prev.filter((r) => r.id !== removing.id));
      setNotice({ tone: 'success', text: t('deleted') });
      setRemoving(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setRemoveError(describeError(err));
    } finally {
      setRemoveBusy(false);
    }
  };

  // "View in store" needs the post's slug in the primary locale: read the post.
  const viewInStore = async (row: OwnerPostListItem) => {
    const tab = window.open('about:blank', '_blank');
    try {
      const post = await getBlogPost(token, row.id);
      const tr = post.translations.find((x) => x.locale === primaryLocale && x.is_published) ?? post.translations.find((x) => x.is_published);
      const url = tr ? store.blogPostUrl(tr.slug, tr.locale) : null;
      if (tab && url) {
        tab.opener = null;
        tab.location.href = url;
      } else tab?.close();
    } catch (err) {
      tab?.close();
      setNotice({ tone: 'error', text: describeError(err) });
    }
  };

  const columns = [
    {
      key: 'title',
      label: t('columns.title'),
      render: (r: OwnerPostListItem) => {
        const cover = resolveMediaUrl(r.cover_url);
        return (
          <div className="flex min-w-0 max-w-md items-center gap-2">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element -- remote API-host thumbnail
              <img src={cover} alt="" className="h-8 w-12 shrink-0 rounded border object-cover" loading="lazy" />
            ) : (
              <span className="h-8 w-12 shrink-0 rounded border bg-zinc-100" aria-hidden />
            )}
            <span className="truncate text-sm font-medium" dir="auto">{r.title || t('untitled')}</span>
            {r.is_featured && (
              <Star aria-label={t('featured')} className="size-3.5 shrink-0 fill-amber-400 text-amber-500" />
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      label: t('columns.status'),
      render: (r: OwnerPostListItem) => (
        <BlogStatusBadge status={r.status} isPublic={r.is_public} publishedAt={r.published_at} timeZone={timeZone} />
      ),
    },
    {
      key: 'category',
      label: t('columns.category'),
      render: (r: OwnerPostListItem) => <span className="text-xs text-muted-foreground" dir="auto">{r.category?.name || '—'}</span>,
    },
    {
      key: 'author',
      label: t('columns.author'),
      // DataTable applies column classes to the header only, so the column
      // stays visible at every width (a hidden header would misalign cells).
      render: (r: OwnerPostListItem) => (
        <span className="text-xs text-muted-foreground" dir="auto">
          {r.author?.name || r.author_name || '—'}
        </span>
      ),
    },
    {
      key: 'languages',
      label: t('columns.languages'),
      render: (r: OwnerPostListItem) => (
        <div className="flex flex-wrap gap-1">
          {locales.map((l) => {
            const has = r.locales.includes(l);
            return (
              <span
                key={l}
                dir="ltr"
                title={has ? t('languageShown') : t('languageMissing')}
                className={`rounded px-1 text-[10px] font-semibold uppercase ${has ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-400 line-through'}`}
              >
                {l}
              </span>
            );
          })}
        </div>
      ),
    },
    {
      key: 'updated_at',
      label: t('columns.updated'),
      render: (r: OwnerPostListItem) => <span className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(r.updated_at)}</span>,
    },
    {
      key: 'actions',
      label: tc('actions'),
      render: (r: OwnerPostListItem) => (
        <div className="flex items-center justify-end gap-1">
          <Link
            href={`${BLOG_HREF}/${r.id}`}
            className="inline-flex size-7 items-center justify-center rounded-md hover:bg-zinc-100"
            title={t('edit')}
            aria-label={t('edit')}
            onClick={(e) => e.stopPropagation()}
          >
            <Pencil className="size-3.5" />
          </Link>
          {r.is_public && (
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              title={t('viewInStore')}
              aria-label={t('viewInStore')}
              onClick={(e) => {
                e.stopPropagation();
                void viewInStore(r);
              }}
            >
              <ExternalLink className="size-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-red-600"
            title={t('delete')}
            aria-label={t('delete')}
            onClick={(e) => {
              e.stopPropagation();
              setRemoveError(null);
              setRemoving(r);
            }}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const filtered = isBlogListFiltered(state);
  const allCount = blogTabCount(counts, 'all');
  const showEmptyState = !loading && !loadError && rows.length === 0 && !filtered && state.tab === 'all';

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label={t('filterStatus')} className="flex flex-wrap items-center gap-1 border-b">
        {BLOG_STATUS_TABS.map((tab) => {
          const active = state.tab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => update({ tab })}
              className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors ${
                active ? 'border-foreground font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {t(`tabs.${tab}`)}
              <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${active ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'}`}>
                {blogTabCount(counts, tab)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('search')}
          aria-label={t('search')}
          maxLength={100}
          className="h-8 w-56 rounded-md border bg-background ps-2 pe-2 text-sm"
        />
        <div className="w-56">
          <SearchableSelect value={state.category} onChange={(v) => update({ category: v })} placeholder={t('filterCategory')} options={categoryOptions} />
        </div>
        <div className="w-48">
          <SearchableSelect
            value={state.tag}
            onChange={(v) => update({ tag: v })}
            placeholder={t('filterTag')}
            options={tagOptions}
            onSearchChange={setTagQuery}
          />
        </div>
        {authors.length > 0 && (
          <div className="w-48">
            <SearchableSelect value={state.author} onChange={(v) => update({ author: v })} placeholder={t('filterAuthor')} options={authorOptions} />
          </div>
        )}
        {locales.length > 1 && (
          <div className="w-52">
            <SearchableSelect
              value={localeValue}
              onChange={(v) => {
                const [mode, code] = v.split(':');
                update(code ? { locale: code, localeMode: mode === 'missing' ? 'missing' : 'has' } : { locale: '', localeMode: 'has' });
              }}
              placeholder={t('filterLocale')}
              options={localeOptions}
            />
          </div>
        )}
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              setSearch('');
              update({ category: '', tag: '', author: '', locale: '', localeMode: 'has', q: '' });
            }}
          >
            <X className="me-1 size-3.5" />
            {t('clearFilters')}
          </Button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-xs ${
            notice.tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="shrink-0 opacity-70 hover:opacity-100" aria-label={tc('close')}>
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {loadError ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border py-16 text-center">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
            {tc('retry')}
          </Button>
        </div>
      ) : showEmptyState && allCount === 0 ? (
        <ListEmptyState
          icon={<Newspaper />}
          title={t('empty')}
          hint={t('emptyHint')}
          cta={readOnly ? undefined : { label: t('emptyCta'), href: `${BLOG_HREF}/new` }}
        />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(r: OwnerPostListItem) => r.id}
          rowHref={(r: OwnerPostListItem) => `${BLOG_HREF}/${r.id}`}
          emptyMessage={loading ? tc('loading') : t('emptyFiltered')}
          pagination={meta ?? undefined}
          onPageChange={(p) => update({ page: p })}
        />
      )}

      <RemovalRedirectDialog
        key={removing?.id ?? 'none'}
        open={removing !== null}
        onOpenChange={(o) => {
          if (!o) setRemoving(null);
        }}
        mode="delete"
        isPublic={!!removing?.is_public}
        title={removing?.title || t('untitled')}
        categories={categories}
        token={token}
        contentLocale={primaryLocale}
        primaryLocale={primaryLocale}
        busy={removeBusy}
        error={removeError}
        onConfirm={(redirect) => void confirmRemove(redirect)}
      />
    </div>
  );
}
