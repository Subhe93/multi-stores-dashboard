'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Ban, LockOpen, Loader2, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount, formatDateTime, pageCount } from '@/lib/supplierSync';
import {
  LEDGER_MODEL_STATES,
  MODELS_PAGE_SIZE,
  MODELS_QUERY_MAX,
  actionBadgeClass,
  includeIsReimport,
  modelStateBadgeClass,
  type FieldGroup,
  type SupplierModelView,
  type SupplierModelsAnswer,
} from '@/lib/supplierSyncApply';
import { excludeSupplierModel, includeSupplierModel, listSupplierModels, unlockSupplierModel } from '@/lib/supplierSyncApply.api';
import { useSupplierError } from './useSupplierError';

const ALL = 'all';

interface ModelsTableProps {
  token: string;
  /** A run is queued or running: the routes refuse changes, so the actions are off. */
  runActive: boolean;
  /** Changes whenever a run finished: the list is read again. */
  version: string;
}

/**
 * The models the import knows: one row per supplier model with what the import
 * did to it. The owner can leave a model out, bring it back, and give a
 * product field back to the import (remove a lock, see the models guide).
 */
export function ModelsTable({ token, runActive, version }: ModelsTableProps) {
  const t = useTranslations('supplierSync.models');
  const ts = useTranslations('supplierSync.models.state');
  const ta = useTranslations('supplierSync.apply.action');
  const tf = useTranslations('supplierSync.apply.field');
  const tp = useTranslations('supplierSync.apply.productStatus');
  const tc = useTranslations('common');
  const tb = useTranslations('supplierSync.catalogs');
  const locale = useLocale();
  const { describe } = useSupplierError();
  const [filter, setFilter] = useState<string>(ALL);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [state, setState] = useState<{ data: SupplierModelsAnswer | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    listSupplierModels(token, { state: filter === ALL ? undefined : filter, q: query, page })
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState((prev) => ({ data: prev.data, error: describe(err), loading: false }));
      });
    return () => {
      cancelled = true;
    };
    // `describe` only reads stable translators.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, filter, query, page, version, attempt]);

  const data = state.data;
  const pages = data ? pageCount(data.total, data.limit || MODELS_PAGE_SIZE) : 1;
  const total = data ? Object.values(data.by_state).reduce((sum, v) => sum + v, 0) : 0;

  const search = (e: FormEvent) => {
    e.preventDefault();
    setQuery(queryInput.trim());
    setPage(1);
  };

  const replaceRow = (next: SupplierModelView) => {
    setState((prev) =>
      prev.data ? { ...prev, data: { ...prev.data, items: prev.data.items.map((m) => (m.code === next.code ? next : m)) } } : prev,
    );
  };

  const run = async (code: string, action: () => Promise<SupplierModelView>, refresh: boolean) => {
    if (pending) return;
    setPending(code);
    setActionError(null);
    try {
      replaceRow(await action());
      // The state counts and a state filter change with the row.
      if (refresh) setAttempt((n) => n + 1);
    } catch (err) {
      setActionError(describe(err));
    } finally {
      setPending(null);
    }
  };

  const filters = [ALL, ...LEDGER_MODEL_STATES];
  const count = (value: string) => (value === ALL ? total : (data?.by_state[value] ?? 0));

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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label={t('filter')} className="flex flex-wrap gap-2">
            {filters.map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={filter === value ? 'default' : 'outline'}
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value);
                  setPage(1);
                }}
              >
                {value === ALL ? t('all') : ts(value)}
                <span className="ms-1 tabular-nums opacity-70">{formatCount(count(value), locale)}</span>
              </Button>
            ))}
          </div>
          <form onSubmit={search} className="flex items-center gap-2">
            <Input
              dir="ltr"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value.slice(0, MODELS_QUERY_MAX))}
              placeholder={t('searchPlaceholder')}
              aria-label={t('search')}
              className="h-9 w-48"
            />
            <Button type="submit" size="sm" variant="outline">
              <Search />
              {t('search')}
            </Button>
          </form>
        </div>

        {(state.error || actionError) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <span>{actionError ?? state.error}</span>
            {state.error && !actionError && (
              <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
                <RefreshCw />
                {tc('retry')}
              </Button>
            )}
          </div>
        )}

        {state.loading && !data ? (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : !data || data.items.length === 0 ? (
          !state.error && <p className="py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('col.model')}</TableHead>
                  <TableHead>{t('col.state')}</TableHead>
                  <TableHead className="text-end">{t('col.variants')}</TableHead>
                  <TableHead>{t('col.product')}</TableHead>
                  <TableHead>{t('col.lastAction')}</TableHead>
                  <TableHead>{t('col.locks')}</TableHead>
                  <TableHead className="text-end" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((m) => {
                  const busy = pending === m.code;
                  const off = runActive || pending !== null;
                  return (
                    <TableRow key={m.code}>
                      <TableCell className="max-w-xs whitespace-normal">
                        <p className="font-medium">{m.name ?? '–'}</p>
                        <p className="text-[11px] text-muted-foreground">
                          <bdi dir="ltr" className="font-mono">{m.code}</bdi>
                          {m.brand && <span> · {tb.has(m.brand) ? tb(m.brand) : m.brand}</span>}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[11px] ${modelStateBadgeClass(m.state)}`}>
                          {ts(m.state)}
                        </Badge>
                        {m.state === 'EXCLUDED' && m.excluded_reason && (
                          <p className="mt-1 whitespace-normal text-[11px] text-muted-foreground">{t(`reason.${m.excluded_reason}`)}</p>
                        )}
                        {m.state === 'MISSING' && m.missing_count > 0 && (
                          <p className="mt-1 text-[11px] text-muted-foreground">{t('missingCount', { count: m.missing_count })}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">{formatCount(m.variant_count, locale)}</TableCell>
                      <TableCell>
                        {m.product_id ? (
                          <div className="space-y-0.5 text-xs">
                            <Link href={`/creator/products/own/${encodeURIComponent(m.product_id)}`} className="font-medium text-primary underline underline-offset-2">
                              {t('openProduct')}
                            </Link>
                            {m.product_status && <p className="text-muted-foreground">{tp.has(m.product_status) ? tp(m.product_status) : '–'}</p>}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">{t('noProduct')}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {m.last_apply_action ? (
                          <div className="space-y-1">
                            <Badge variant="outline" className={`text-[11px] ${actionBadgeClass(m.last_apply_action)}`}>
                              {ta(m.last_apply_action)}
                            </Badge>
                            {m.applied_at && <p className="text-[11px] text-muted-foreground">{formatDateTime(m.applied_at, locale) ?? ''}</p>}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">–</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {m.locks.length === 0 ? (
                          <span className="text-xs text-muted-foreground">–</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {m.locks.map((lock) => (
                              <Button
                                key={lock.field}
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={off}
                                title={t('unlockHint')}
                                aria-label={t('unlock', { field: tf(lock.field) })}
                                onClick={() => void run(m.code, () => unlockSupplierModel(token, m.code, lock.field as FieldGroup), false)}
                              >
                                <LockOpen />
                                {tf(lock.field)}
                              </Button>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-end">
                        {m.state === 'EXCLUDED' ? (
                          <Button size="sm" variant="outline" disabled={off} onClick={() => void run(m.code, () => includeSupplierModel(token, m.code), true)}>
                            {busy ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                            {includeIsReimport(m) ? t('importAgain') : t('include')}
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" disabled={off} onClick={() => void run(m.code, () => excludeSupplierModel(token, m.code), true)}>
                            {busy ? <Loader2 className="animate-spin" /> : <Ban />}
                            {t('exclude')}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {data && pages > 1 && (
          <div className="flex items-center justify-end gap-2 text-xs">
            <span className="text-muted-foreground">{t('pageOf', { page, pages })}</span>
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              {tc('previous')}
            </Button>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              {tc('next')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
