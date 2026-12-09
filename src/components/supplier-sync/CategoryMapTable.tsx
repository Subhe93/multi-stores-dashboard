'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { splitCollectionFilterOptions, type CollectionFilterNode } from '@/lib/tags';
import { formatCount, pageCount } from '@/lib/supplierSync';
import {
  CATEGORY_MODES,
  categoryIndent,
  categoryMappingReady,
  type CategoryMode,
  type SupplierCategoryView,
} from '@/lib/supplierSyncApply';
import { listStoreCollections, listSupplierCategories, saveSupplierCategory } from '@/lib/supplierSyncApply.api';
import { useSupplierError } from './useSupplierError';

const PAGE_SIZE = 50;

interface Option {
  value: string;
  label: string;
}

interface CategoryRowProps {
  token: string;
  category: SupplierCategoryView;
  collections: Option[];
  disabled: boolean;
  onSaved: (next: SupplierCategoryView) => void;
}

/** One supplier category: how the import treats it, and the collection it uses. */
function CategoryRow({ token, category, collections, disabled, onSaved }: CategoryRowProps) {
  const t = useTranslations('supplierSync.categories');
  const tm = useTranslations('supplierSync.categories.mode');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const storedCollection = category.mode === 'MAPPED' ? (category.collection?.id ?? null) : null;
  const [mode, setMode] = useState<CategoryMode>(category.mode);
  const [collectionId, setCollectionId] = useState<string | null>(storedCollection);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = mode !== category.mode || (mode === 'MAPPED' && collectionId !== storedCollection);
  const ready = categoryMappingReady(mode, collectionId);

  // A stored collection that is not in the list (deleted or renamed away) stays visible.
  const options = useMemo(() => {
    const id = category.collection?.id;
    if (!id || collections.some((c) => c.value === id)) return collections;
    return [{ value: id, label: category.collection?.name ?? id }, ...collections];
  }, [collections, category.collection]);

  const save = async () => {
    if (saving || !dirty || !ready) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(await saveSupplierCategory(token, category.id, mode, collectionId));
    } catch (err) {
      setError(describe(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <TableRow className={category.state === 'MISSING' ? 'opacity-70' : undefined}>
      <TableCell className="max-w-xs whitespace-normal">
        <div style={{ paddingInlineStart: `${categoryIndent(category.depth) * 16}px` }}>
          <p className="font-medium">{category.name ?? '–'}</p>
          <p className="text-[11px] text-muted-foreground">
            <bdi dir="ltr" className="font-mono">{category.id}</bdi>
            {category.state === 'MISSING' && <span> · {t('missing')}</span>}
          </p>
        </div>
      </TableCell>
      <TableCell className="text-end tabular-nums">{formatCount(category.model_count, locale)}</TableCell>
      <TableCell>
        <div role="radiogroup" aria-label={t('mode.label')} className="flex flex-wrap gap-1.5">
          {CATEGORY_MODES.map((value) => (
            <Button
              key={value}
              type="button"
              size="xs"
              role="radio"
              aria-checked={mode === value}
              variant={mode === value ? 'default' : 'outline'}
              disabled={disabled || saving}
              onClick={() => {
                setError(null);
                setMode(value);
              }}
            >
              {tm(value)}
            </Button>
          ))}
        </div>
      </TableCell>
      <TableCell className="min-w-56 whitespace-normal">
        {mode === 'MAPPED' ? (
          <SearchableSelect
            options={options}
            value={collectionId ?? ''}
            onChange={(value) => {
              setError(null);
              setCollectionId(value || null);
            }}
            placeholder={t('collectionPlaceholder')}
            searchPlaceholder={t('collectionSearch')}
          />
        ) : mode === 'IGNORED' ? (
          <span className="text-xs text-muted-foreground">{t('noCollection')}</span>
        ) : category.collection ? (
          <div className="space-y-0.5 text-xs">
            <p className="font-medium">{category.collection.name ?? category.collection.slug}</p>
            {category.collection.managed && (
              <Badge variant="outline" className="text-[11px]">
                {t('managed')}
              </Badge>
            )}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">{t('collectionPending')}</span>
        )}
        {error && <p role="alert" className="mt-1 text-[11px] text-red-600">{error}</p>}
      </TableCell>
      <TableCell className="text-end">
        {dirty && (
          <Button size="sm" onClick={() => void save()} disabled={disabled || saving || !ready}>
            {saving && <Loader2 className="animate-spin" />}
            {t('save')}
          </Button>
        )}
        {dirty && !ready && <p className="mt-1 text-[11px] text-amber-700">{t('collectionRequired')}</p>}
      </TableCell>
    </TableRow>
  );
}

interface CategoryMapTableProps {
  token: string;
  /** A run is queued or running: the route refuses changes, so editing is off. */
  runActive: boolean;
  /** Changes whenever a run finished: the list is read again. */
  version: string;
}

/**
 * The mapping of supplier categories: each one is created as a collection by
 * the import (automatic), pointed at a collection that already exists
 * (mapped) or left out (ignored). The import never edits a mapped collection.
 */
export function CategoryMapTable({ token, runActive, version }: CategoryMapTableProps) {
  const t = useTranslations('supplierSync.categories');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<SupplierCategoryView[] | null>(null);
  const [collections, setCollections] = useState<Option[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    listSupplierCategories(token)
      .then((answer) => {
        if (cancelled) return;
        setItems(answer.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(describe(err));
      });
    return () => {
      cancelled = true;
    };
    // `describe` only reads stable translators.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, version, attempt]);

  // The store's own collections for "mapped"; a failed read leaves the list empty.
  useEffect(() => {
    let cancelled = false;
    listStoreCollections(token)
      .then((nodes) => {
        if (cancelled) return;
        const tree = Array.isArray(nodes) ? (nodes as CollectionFilterNode[]) : [];
        setCollections(splitCollectionFilterOptions(tree).collections);
      })
      .catch(() => {
        if (!cancelled) setCollections([]);
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!items) return [];
    return needle ? items.filter((c) => `${c.name ?? ''} ${c.id}`.toLowerCase().includes(needle)) : items;
  }, [items, filter]);
  const pages = pageCount(visible.length, PAGE_SIZE);
  const shown = visible.slice((Math.min(page, pages) - 1) * PAGE_SIZE, Math.min(page, pages) * PAGE_SIZE);

  const replace = (next: SupplierCategoryView) => setItems((prev) => (prev ? prev.map((c) => (c.id === next.id ? next : c)) : prev));

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{t('intro')}</p>

        {runActive && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('runActive')}</span>
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <span>{error}</span>
            <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw />
              {tc('retry')}
            </Button>
          </div>
        )}

        {!items ? (
          !error && (
            <div className="flex justify-center py-8">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          )
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Input
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value.slice(0, 64));
                  setPage(1);
                }}
                placeholder={t('filterPlaceholder')}
                aria-label={t('filter')}
                className="h-9 w-60"
              />
              <span className="text-xs text-muted-foreground">{t('total', { count: formatCount(visible.length, locale) })}</span>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('col.category')}</TableHead>
                    <TableHead className="text-end">{t('col.models')}</TableHead>
                    <TableHead>{t('col.mode')}</TableHead>
                    <TableHead>{t('col.collection')}</TableHead>
                    <TableHead className="text-end" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((c) => (
                    // The row remounts when the stored values change, so its draft restarts from them.
                    <CategoryRow
                      key={`${c.id}:${c.mode}:${c.collection?.id ?? ''}`}
                      token={token}
                      category={c}
                      collections={collections}
                      disabled={runActive}
                      onSaved={replace}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-end gap-2 text-xs">
                <span className="text-muted-foreground">{t('pageOf', { page: Math.min(page, pages), pages })}</span>
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  {tc('previous')}
                </Button>
                <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                  {tc('next')}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
