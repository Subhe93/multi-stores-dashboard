'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, FolderTree, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ListEmptyState } from '@/components/common/ListEmptyState';
import {
  categoryParentOptions,
  categoryTreeOrder,
  categoryWriteBody,
  isBlogChanged,
  moveCategoryAmongSiblings,
  termFormFrom,
  termName,
  type OwnerCategory,
  type ParentBlockReason,
  type TermTranslationForm,
} from '@/lib/blog';
import {
  createBlogCategory,
  deleteBlogCategory,
  listBlogCategories,
  reorderBlogCategories,
  updateBlogCategory,
} from '@/lib/blog.api';
import { BlogTermDialog } from './BlogTermDialog';
import { useBlogError } from './useBlogError';
import { useBlogStore } from './useBlogStore';

/**
 * Categories screen of the blog (WordPress Categories, D19): the tree
 * indented by depth, order among siblings with up / down buttons, a dialog
 * per category with its Parent and the locale tabs, and delete (children move
 * up one level, posts stay without category, old URLs redirect).
 */
export function BlogCategories({ token, readOnly }: { token: string; readOnly: boolean }) {
  const t = useTranslations('blog.categories');
  const tc = useTranslations('common');
  const describeError = useBlogError();
  const { locales, primaryLocale } = useBlogStore();
  const [cats, setCats] = useState<OwnerCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [editing, setEditing] = useState<OwnerCategory | 'new' | null>(null);
  const [parentId, setParentId] = useState<string>('');
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<OwnerCategory | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    listBlogCategories(token)
      .then((list) => setCats(categoryTreeOrder(list)))
      .catch((err) => setLoadError(describeError(err)))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const tree = useMemo(() => categoryTreeOrder(cats), [cats]);
  const editingId = editing && editing !== 'new' ? editing.id : null;
  const parentOptions = useMemo(
    () => categoryParentOptions(cats, editingId, primaryLocale, primaryLocale),
    [cats, editingId, primaryLocale],
  );

  const openNew = () => {
    setSaveError(null);
    setParentId('');
    setEditing('new');
  };
  const openEdit = (c: OwnerCategory) => {
    setSaveError(null);
    setParentId(c.parent_id ?? '');
    setEditing(c);
  };

  const save = async (form: Record<string, TermTranslationForm>) => {
    if (!editing) return;
    setSaveBusy(true);
    setSaveError(null);
    try {
      if (editing === 'new') {
        await createBlogCategory(token, categoryWriteBody(form, parentId || null));
        setNotice({ tone: 'success', text: t('created') });
      } else {
        await updateBlogCategory(token, editing.id, categoryWriteBody(form, parentId || null, editing.updated_at));
        setNotice({ tone: 'success', text: t('saved') });
      }
      setEditing(null);
      load();
    } catch (err) {
      setSaveError(describeError(err));
      if (isBlogChanged(err)) load();
    } finally {
      setSaveBusy(false);
    }
  };

  const move = async (c: OwnerCategory, delta: -1 | 1) => {
    const body = moveCategoryAmongSiblings(cats, c.id, delta);
    if (!body || moving) return;
    setMoving(true);
    try {
      const list = await reorderBlogCategories(token, body);
      if (list.length) setCats(categoryTreeOrder(list));
      else load();
    } catch (err) {
      setNotice({ tone: 'error', text: describeError(err) });
      load();
    } finally {
      setMoving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteBlogCategory(token, deleting.id);
      setDeleting(null);
      setNotice({ tone: 'success', text: t('deleted') });
      load();
    } catch (err) {
      setDeleteError(describeError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const reasonText = (reason: ParentBlockReason) =>
    reason === 'tooDeep' ? t('parentTooDeep') : reason === 'descendant' ? t('parentIsDescendant') : t('parentIsSelf');

  const siblingsIndex = (c: OwnerCategory) => {
    const siblings = tree.filter((x) => (x.parent_id ?? null) === (c.parent_id ?? null));
    return { index: siblings.findIndex((x) => x.id === c.id), count: siblings.length };
  };

  const parentSelect = (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{t('parent')}</span>
      <select
        className="h-9 w-full rounded-md border bg-background ps-2 pe-7 text-sm"
        value={parentId}
        onChange={(e) => setParentId(e.target.value)}
      >
        <option value="">{t('noParent')}</option>
        {parentOptions.map((o) => (
          <option key={o.id} value={o.id} disabled={o.blocked !== null}>
            {`${'— '.repeat(Math.max(0, o.depth - 1))}${o.label}${o.blocked ? ` (${reasonText(o.blocked)})` : ''}`}
          </option>
        ))}
      </select>
      <span className="block text-[11px] text-muted-foreground">{t('parentHint')}</span>
    </label>
  );

  return (
    <div className="space-y-4">
      {!readOnly && (
        <div className="flex justify-end">
          <Button size="sm" onClick={openNew}>
            <Plus className="me-1 size-4" />
            {t('add')}
          </Button>
        </div>
      )}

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

      {loading && !cats.length ? (
        <div className="flex justify-center py-12">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : loadError ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border py-12 text-center">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" onClick={load}>
            {tc('retry')}
          </Button>
        </div>
      ) : tree.length === 0 ? (
        <ListEmptyState icon={<FolderTree />} title={t('empty')} hint={t('emptyHint')} />
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('name')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('slug')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('languages')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('posts')}</th>
                <th className="px-3 py-2 text-end font-medium">{tc('actions')}</th>
              </tr>
            </thead>
            <tbody>
              {tree.map((c) => {
                const name = termName(c.translations, primaryLocale, primaryLocale);
                const slug = c.translations.find((x) => x.locale === primaryLocale)?.slug ?? c.translations[0]?.slug ?? '';
                const { index, count } = siblingsIndex(c);
                return (
                  <tr key={c.id} className="border-t">
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-1" style={{ paddingInlineStart: `${(c.depth - 1) * 20}px` }}>
                        {c.depth > 1 && <span className="text-muted-foreground" aria-hidden>└</span>}
                        <span className="font-medium" dir="auto">{name || '—'}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground" dir="ltr">{slug}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {locales.map((l) => {
                          const has = c.translations.some((x) => x.locale === l);
                          return (
                            <span key={l} dir="ltr" className={`rounded px-1 text-[10px] font-semibold uppercase ${has ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-400'}`}>
                              {l}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-end tabular-nums">{c.post_count}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        {!readOnly && (
                          <>
                            <Button variant="ghost" size="icon" className="size-7" disabled={moving || index <= 0} title={t('moveUp')} aria-label={`${t('moveUp')}: ${name}`} onClick={() => void move(c, -1)}>
                              <ArrowUp className="size-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="size-7" disabled={moving || index >= count - 1} title={t('moveDown')} aria-label={`${t('moveDown')}: ${name}`} onClick={() => void move(c, 1)}>
                              <ArrowDown className="size-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="size-7" title={t('edit')} aria-label={`${t('edit')}: ${name}`} onClick={() => openEdit(c)}>
                              <Pencil className="size-3.5" />
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 text-red-600"
                          title={t('delete')}
                          aria-label={`${t('delete')}: ${name}`}
                          onClick={() => {
                            setDeleteError(null);
                            setDeleting(c);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <BlogTermDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? 'closed')}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? t('add') : t('edit')}
        kind="category"
        locales={locales}
        primaryLocale={primaryLocale}
        initial={termFormFrom(editing && editing !== 'new' ? editing.translations : [], locales)}
        busy={saveBusy}
        error={saveError}
        extra={parentSelect}
        onSave={(form) => void save(form)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => {
          if (!o) setDeleting(null);
        }}
        title={t('deleteTitle')}
        description={t('deleteConfirm', { name: deleting ? termName(deleting.translations, primaryLocale, primaryLocale) : '' })}
        destructive
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
