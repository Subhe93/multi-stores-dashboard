'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ExternalLink, Pencil, Plus, Trash2, UserRound, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { ListEmptyState } from '@/components/common/ListEmptyState';
import { resolveMediaUrl } from '@/lib/media';
import {
  authorDisplayName,
  authorJobTitle,
  blogAuthorListQuery,
  blogAuthorPath,
  type BlogListMeta,
  type OwnerAuthor,
} from '@/lib/blog';
import { deleteBlogAuthor, listBlogAuthors } from '@/lib/blog.api';
import { BlogAuthorDialog } from './BlogAuthorDialog';
import { useBlogError } from './useBlogError';
import { useBlogStore } from './useBlogStore';

/**
 * Authors screen of the blog (M186 8.1, WordPress Users for the blog):
 * photo, name with the job title, slug, languages with texts, post count
 * and order; search; create / edit in a dialog; "View page" while the
 * author has a public page; delete (posts fall back to the store, the old
 * author URLs redirect to the blog).
 */
export function BlogAuthors({ token, readOnly }: { token: string; readOnly: boolean }) {
  const t = useTranslations('blog.authors');
  const tc = useTranslations('common');
  const describeError = useBlogError();
  const store = useBlogStore();
  const { locales, primaryLocale } = store;
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<OwnerAuthor[]>([]);
  const [meta, setMeta] = useState<BlogListMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [editing, setEditing] = useState<OwnerAuthor | 'new' | null>(null);
  const [deleting, setDeleting] = useState<OwnerAuthor | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const h = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(h);
  }, [search]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    listBlogAuthors(token, blogAuthorListQuery({ q, page, limit: 50 }))
      .then((list) => {
        if (cancelled) return;
        setRows(list.items);
        setMeta(list.meta);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, q, page, reloadKey]);

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteBlogAuthor(token, deleting.id);
      setDeleting(null);
      setNotice({ tone: 'success', text: t('deleted') });
      reload();
    } catch (err) {
      setDeleteError(describeError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const nameOf = (a: OwnerAuthor) => authorDisplayName(a, primaryLocale);

  const columns = [
    {
      key: 'avatar',
      label: t('avatar'),
      render: (a: OwnerAuthor) => {
        const src = resolveMediaUrl(a.avatar_url);
        return src ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote API-host thumbnail
          <img src={src} alt="" className="size-10 rounded-full border object-cover" loading="lazy" />
        ) : (
          <span className="flex size-10 items-center justify-center rounded-full border bg-muted text-muted-foreground" aria-hidden>
            <UserRound className="size-5" />
          </span>
        );
      },
    },
    {
      key: 'name',
      label: t('name'),
      render: (a: OwnerAuthor) => {
        const job = authorJobTitle(a, primaryLocale, primaryLocale);
        return (
          <span className="flex min-w-0 flex-col">
            <span dir="auto" className="truncate text-sm font-medium">{nameOf(a) || '—'}</span>
            {job && <span dir="auto" className="truncate text-xs text-muted-foreground">{job}</span>}
          </span>
        );
      },
    },
    {
      key: 'slug',
      label: t('slug'),
      render: (a: OwnerAuthor) => <span dir="ltr" className="break-all text-xs text-muted-foreground">{blogAuthorPath(a.slug)}</span>,
    },
    {
      key: 'languages',
      label: t('languages'),
      render: (a: OwnerAuthor) => (
        <div className="flex flex-wrap gap-1">
          {locales.map((l) => {
            const has = a.translations.some((x) => x.locale === l);
            return (
              <span key={l} dir="ltr" className={`rounded px-1 text-[10px] font-semibold uppercase ${has ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-400'}`}>
                {l}
              </span>
            );
          })}
        </div>
      ),
    },
    { key: 'post_count', label: t('posts'), render: (a: OwnerAuthor) => <span className="tabular-nums">{a.post_count}</span> },
    { key: 'sort_order', label: t('order'), render: (a: OwnerAuthor) => <span className="tabular-nums text-muted-foreground">{a.sort_order}</span> },
    {
      key: 'actions',
      label: tc('actions'),
      render: (a: OwnerAuthor) => {
        const pageLocale = a.public_locales[0];
        const url = pageLocale ? store.blogAuthorUrl(a.slug, pageLocale) : null;
        return (
          <div className="flex items-center justify-end gap-1">
            {!readOnly && (
              <Button variant="ghost" size="icon" className="size-7" title={t('edit')} aria-label={`${t('edit')}: ${nameOf(a)}`} onClick={() => setEditing(a)}>
                <Pencil className="size-3.5" />
              </Button>
            )}
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex size-7 items-center justify-center rounded-md hover:bg-zinc-100"
                title={t('viewPage')}
                aria-label={`${t('viewPage')}: ${nameOf(a)}`}
              >
                <ExternalLink className="size-3.5" />
              </a>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-red-600"
              title={t('delete')}
              aria-label={`${t('delete')}: ${nameOf(a)}`}
              onClick={() => {
                setDeleteError(null);
                setDeleting(a);
              }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        );
      },
    },
  ];

  const showEmpty = !loading && !loadError && rows.length === 0 && !q;

  return (
    <div className="space-y-4">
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
        {!readOnly && (
          <Button size="sm" className="ms-auto" onClick={() => setEditing('new')}>
            <Plus className="me-1 size-4" />
            {t('add')}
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
        <div className="flex flex-col items-center gap-3 rounded-lg border py-12 text-center">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            {tc('retry')}
          </Button>
        </div>
      ) : showEmpty ? (
        <ListEmptyState icon={<Users />} title={t('empty')} hint={t('emptyHint')}>
          {!readOnly && (
            <Button size="sm" className="mt-1" onClick={() => setEditing('new')}>
              <Plus className="me-1 size-4" />
              {t('add')}
            </Button>
          )}
        </ListEmptyState>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(a: OwnerAuthor) => a.id}
          emptyMessage={loading ? tc('loading') : t('emptyFiltered')}
          pagination={meta ?? undefined}
          onPageChange={setPage}
        />
      )}

      <BlogAuthorDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? 'closed')}
        open={editing !== null}
        token={token}
        author={editing && editing !== 'new' ? editing : null}
        locales={locales}
        primaryLocale={primaryLocale}
        onClose={() => setEditing(null)}
        onSaved={(_author, created) => {
          setEditing(null);
          setNotice({ tone: 'success', text: created ? t('created') : t('saved') });
          reload();
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => {
          if (!o) setDeleting(null);
        }}
        title={t('deleteTitle')}
        description={t('deleteConfirm', { count: deleting?.post_count ?? 0 })}
        destructive
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
