'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil, Plus, Tags, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { ListEmptyState } from '@/components/common/ListEmptyState';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import {
  blogTagListQuery,
  isBlogChanged,
  tagWriteBody,
  termFormFrom,
  type BlogListMeta,
  type OwnerTag,
  type TermTranslationForm,
} from '@/lib/blog';
import { createBlogTag, deleteBlogTag, listBlogTags, updateBlogTag } from '@/lib/blog.api';
import { BlogTermDialog } from './BlogTermDialog';
import { useBlogError } from './useBlogError';
import { useBlogStore } from './useBlogStore';

/**
 * Tags screen of the blog (WordPress Tags, D18): name in the chosen
 * language, slug, languages, post count; search and a "has / missing
 * language" filter; a dialog with the locale tabs; delete (the tag is taken
 * off its posts and its old URLs redirect to the blog).
 */
export function BlogTags({ token, readOnly }: { token: string; readOnly: boolean }) {
  const t = useTranslations('blog.tags');
  const tc = useTranslations('common');
  const describeError = useBlogError();
  const { locales, primaryLocale } = useBlogStore();
  const [viewLocale, setViewLocale] = useState('');
  const [missing, setMissing] = useState(false);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<OwnerTag[]>([]);
  const [meta, setMeta] = useState<BlogListMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [editing, setEditing] = useState<OwnerTag | 'new' | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<OwnerTag | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const shownLocale = viewLocale || primaryLocale;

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
    // "Missing" is filtered here: the API only knows "has a translation".
    listBlogTags(token, blogTagListQuery({ q, locale: viewLocale && !missing ? viewLocale : undefined, page, limit: 50 }))
      .then((list) => {
        if (cancelled) return;
        setRows(missing && viewLocale ? list.items.filter((tag) => !tag.translations.some((x) => x.locale === viewLocale)) : list.items);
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
  }, [token, q, viewLocale, missing, page, reloadKey]);

  const save = async (form: Record<string, TermTranslationForm>) => {
    if (!editing) return;
    setSaveBusy(true);
    setSaveError(null);
    try {
      if (editing === 'new') {
        await createBlogTag(token, tagWriteBody(form));
        setNotice({ tone: 'success', text: t('created') });
      } else {
        await updateBlogTag(token, editing.id, tagWriteBody(form, editing.updated_at));
        setNotice({ tone: 'success', text: t('saved') });
      }
      setEditing(null);
      reload();
    } catch (err) {
      setSaveError(describeError(err));
      if (isBlogChanged(err)) reload();
    } finally {
      setSaveBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteBlogTag(token, deleting.id);
      setDeleting(null);
      setNotice({ tone: 'success', text: t('deleted') });
      reload();
    } catch (err) {
      setDeleteError(describeError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const nameIn = (tag: OwnerTag) => {
    const own = tag.translations.find((x) => x.locale === shownLocale);
    if (own) return { name: own.name, slug: own.slug, missing: false };
    const first = tag.translations[0];
    return { name: first?.name ?? '', slug: first?.slug ?? '', missing: true };
  };

  const columns = [
    {
      key: 'name',
      label: t('name'),
      render: (tag: OwnerTag) => {
        const n = nameIn(tag);
        return (
          <span className="flex flex-col">
            <span dir="auto" className={`text-sm font-medium ${n.missing ? 'text-muted-foreground' : ''}`}>{n.name || '—'}</span>
            {n.missing && <span className="text-[11px] text-amber-700">{t('noLocaleName', { locale: shownLocale.toUpperCase() })}</span>}
          </span>
        );
      },
    },
    { key: 'slug', label: t('slug'), render: (tag: OwnerTag) => <span dir="ltr" className="text-xs text-muted-foreground">{nameIn(tag).slug}</span> },
    {
      key: 'languages',
      label: t('languages'),
      render: (tag: OwnerTag) => (
        <div className="flex flex-wrap gap-1">
          {locales.map((l) => {
            const has = tag.translations.some((x) => x.locale === l);
            return (
              <span key={l} dir="ltr" className={`rounded px-1 text-[10px] font-semibold uppercase ${has ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-400'}`}>
                {l}
              </span>
            );
          })}
        </div>
      ),
    },
    { key: 'post_count', label: t('posts'), render: (tag: OwnerTag) => <span className="tabular-nums">{tag.post_count}</span> },
    {
      key: 'actions',
      label: tc('actions'),
      render: (tag: OwnerTag) => (
        <div className="flex items-center justify-end gap-1">
          {!readOnly && (
            <Button variant="ghost" size="icon" className="size-7" title={t('edit')} aria-label={`${t('edit')}: ${nameIn(tag).name}`} onClick={() => { setSaveError(null); setEditing(tag); }}>
              <Pencil className="size-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-red-600"
            title={t('delete')}
            aria-label={`${t('delete')}: ${nameIn(tag).name}`}
            onClick={() => {
              setDeleteError(null);
              setDeleting(tag);
            }}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const filtered = !!(q || viewLocale);
  const showEmpty = !loading && !loadError && rows.length === 0 && !filtered;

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
        {locales.length > 1 && (
          <div className="w-52">
            <SearchableSelect
              value={viewLocale ? `${missing ? 'missing' : 'has'}:${viewLocale}` : ''}
              onChange={(v) => {
                const [mode, code] = v.split(':');
                setViewLocale(code ?? '');
                setMissing(mode === 'missing');
                setPage(1);
              }}
              placeholder={t('filterLocale')}
              options={[
                { value: '', label: t('allLanguages') },
                ...locales.flatMap((l) => [
                  { value: `has:${l}`, label: t('hasLocale', { locale: l.toUpperCase() }) },
                  { value: `missing:${l}`, label: t('missingLocale', { locale: l.toUpperCase() }) },
                ]),
              ]}
            />
          </div>
        )}
        {!readOnly && (
          <Button size="sm" className="ms-auto" onClick={() => { setSaveError(null); setEditing('new'); }}>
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
        <ListEmptyState icon={<Tags />} title={t('empty')} hint={t('emptyHint')} />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(tag: OwnerTag) => tag.id}
          emptyMessage={loading ? tc('loading') : t('emptyFiltered')}
          pagination={meta ?? undefined}
          onPageChange={setPage}
        />
      )}

      <BlogTermDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? 'closed')}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? t('add') : t('edit')}
        kind="tag"
        locales={locales}
        primaryLocale={primaryLocale}
        initial={termFormFrom(editing && editing !== 'new' ? editing.translations : [], locales)}
        busy={saveBusy}
        error={saveError}
        onSave={(form) => void save(form)}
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
