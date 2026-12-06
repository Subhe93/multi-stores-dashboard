'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { FlaskConical, MoreHorizontal, Plus } from 'lucide-react';
import { AppPageHeader } from '@/components/apps/AppPageHeader';
import { ExperimentStatusBadge } from '@/components/ab-testing/ExperimentStatusBadge';
import { useAbError } from '@/components/ab-testing/useAbError';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuth } from '@/lib/auth';
import { AB_STATUSES, abCan, type AbExperimentSummary } from '@/lib/abTesting';
import {
  adminDeleteExperiment,
  adminDuplicateExperiment,
  adminListExperiments,
  adminSearchStores,
  type AbStoreOption,
} from '@/lib/abTesting.api';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const ALL = 'ALL';

/**
 * Platform admin: every A/B experiment, filtered by store and status.
 * Authoring lives here only; store owners get a read-only page.
 */
export default function AdminAbTestingPage() {
  const t = useTranslations('admin.abTesting');
  const ts = useTranslations('abTesting.status');
  const locale = useLocale();
  const router = useRouter();
  const abError = useAbError();
  const { token } = useAuth();

  const [rows, setRows] = useState<AbExperimentSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<string>(ALL);
  const [storeId, setStoreId] = useState<string>(ALL);
  const [stores, setStores] = useState<AbStoreOption[]>([]);
  // The picked store stays in the options while a search no longer lists it.
  const [pickedStore, setPickedStore] = useState<AbStoreOption | null>(null);
  const [storeQuery, setStoreQuery] = useState('');
  const [storesLoading, setStoresLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [toDelete, setToDelete] = useState<AbExperimentSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Guards against an older response overwriting a newer one.
  const requestId = useRef(0);

  // Debounce the search box; a new query starts again from page 1.
  useEffect(() => {
    const handle = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [search]);

  useEffect(() => {
    if (!token) return;
    const current = ++requestId.current;
    setLoading(true);
    adminListExperiments(token, {
      store_id: storeId === ALL ? undefined : storeId,
      status: status === ALL ? undefined : status,
      search: query,
      page,
      limit: PAGE_SIZE,
    })
      .then((res) => {
        if (current !== requestId.current) return;
        setRows(res.items);
        setTotal(res.total);
        setLoadFailed(false);
      })
      .catch(() => {
        if (current !== requestId.current) return;
        setRows([]);
        setTotal(0);
        setLoadFailed(true);
      })
      .finally(() => {
        if (current === requestId.current) setLoading(false);
      });
  }, [token, page, query, status, storeId, reloadKey]);

  // Store filter (remote search): only stores that have the app available.
  useEffect(() => {
    if (!token) return;
    const ac = new AbortController();
    setStoresLoading(true);
    const handle = setTimeout(() => {
      adminSearchStores(token, storeQuery, ac.signal)
        .then((list) => {
          if (!ac.signal.aborted) setStores(list.filter((s) => s.available));
        })
        .catch(() => {
          if (!ac.signal.aborted) setStores([]);
        })
        .finally(() => {
          if (!ac.signal.aborted) setStoresLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(handle);
      ac.abort();
    };
  }, [token, storeQuery]);

  const duplicate = async (row: AbExperimentSummary) => {
    if (!token) return;
    setErrorMsg(null);
    try {
      const copy = await adminDuplicateExperiment(token, row.id);
      router.push(`/admin/ab-testing/${copy.id}`);
    } catch (err) {
      setErrorMsg(abError(err));
    }
  };

  const confirmDelete = async () => {
    if (!token || !toDelete || deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await adminDeleteExperiment(token, toDelete.id);
      setToDelete(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setErrorMsg(abError(err));
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const nf = new Intl.NumberFormat(locale);
  const date = (value: string | null) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const newHref = storeId === ALL ? '/admin/ab-testing/new' : `/admin/ab-testing/new?store=${encodeURIComponent(storeId)}`;

  return (
    <div className="space-y-5">
      <AppPageHeader
        icon={FlaskConical}
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <Link href={newHref} className={buttonVariants({ size: 'sm' })}>
            <Plus />
            {t('new')}
          </Link>
        }
      />

      {errorMsg && <p className="text-sm text-red-600">{errorMsg}</p>}
      {loadFailed && <p className="text-sm text-red-600">{t('loadFailed')}</p>}

      <DataTable
        columns={[
          {
            key: 'name',
            label: t('columns.name'),
            render: (row: AbExperimentSummary) => (
              <Link href={`/admin/ab-testing/${row.id}`} className="block min-w-0 text-sm font-medium hover:underline">
                {row.name}
              </Link>
            ),
          },
          {
            key: 'store',
            label: t('columns.store'),
            render: (row: AbExperimentSummary) => (
              <div className="min-w-0">
                <p className="text-sm">{row.store_name}</p>
                <p className="text-[11px] text-muted-foreground" dir="ltr">{row.store_slug}</p>
              </div>
            ),
          },
          {
            key: 'products',
            label: t('columns.products'),
            render: (row: AbExperimentSummary) => <span className="text-sm tabular-nums">{nf.format(row.products_count)}</span>,
          },
          {
            key: 'status',
            label: t('columns.status'),
            render: (row: AbExperimentSummary) => <ExperimentStatusBadge status={row.status} />,
          },
          {
            key: 'split',
            label: t('columns.split'),
            render: (row: AbExperimentSummary) => (
              <span className="text-sm tabular-nums" dir="ltr">{100 - row.split_b} / {row.split_b}</span>
            ),
          },
          {
            key: 'started',
            label: t('columns.started'),
            render: (row: AbExperimentSummary) => <span className="whitespace-nowrap text-sm">{date(row.started_at)}</span>,
          },
          {
            key: 'days',
            label: t('columns.days'),
            render: (row: AbExperimentSummary) => <span className="text-sm tabular-nums">{nf.format(row.days_running)}</span>,
          },
          {
            key: 'visitors',
            label: t('columns.visitors'),
            render: (row: AbExperimentSummary) => (
              <span className="text-sm tabular-nums" dir="ltr">{nf.format(row.visitors.A)} / {nf.format(row.visitors.B)}</span>
            ),
          },
          {
            key: 'actions',
            label: '',
            render: (row: AbExperimentSummary) => (
              <div data-row-click-ignore>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className="inline-flex size-7 items-center justify-center rounded-md hover:bg-muted"
                    aria-label={t('rowActions', { name: row.name })}
                  >
                    <MoreHorizontal className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-auto min-w-40">
                    <DropdownMenuItem onClick={() => router.push(`/admin/ab-testing/${row.id}`)}>{t('open')}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push(`/admin/ab-testing/${row.id}?tab=results`)}>{t('results')}</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void duplicate(row)}>{t('duplicate')}</DropdownMenuItem>
                    {abCan(row.status, 'admin', 'delete') && (
                      <DropdownMenuItem variant="destructive" onClick={() => setToDelete(row)}>
                        {t('delete')}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ),
          },
        ]}
        data={rows}
        getRowId={(row: AbExperimentSummary) => row.id}
        rowHref={(row: AbExperimentSummary) => `/admin/ab-testing/${row.id}`}
        searchPlaceholder={t('searchPlaceholder')}
        onSearch={setSearch}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-56">
              <SearchableSelect
                value={storeId}
                onChange={(v) => {
                  setStoreId(v);
                  setPickedStore(stores.find((s) => s.store_id === v) ?? (v === pickedStore?.store_id ? pickedStore : null));
                  setPage(1);
                }}
                onSearchChange={setStoreQuery}
                loading={storesLoading}
                options={[
                  { value: ALL, label: t('allStores') },
                  ...[...(pickedStore && !stores.some((s) => s.store_id === pickedStore.store_id) ? [pickedStore] : []), ...stores].map((s) => ({
                    value: s.store_id,
                    label: s.store_name || s.store_slug,
                    description: s.store_slug,
                  })),
                ]}
                searchPlaceholder={t('storeSearch')}
              />
            </div>
            <div className="w-44">
              <SearchableSelect
                value={status}
                onChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
                options={[{ value: ALL, label: t('allStatuses') }, ...AB_STATUSES.map((s) => ({ value: s, label: ts(s) }))]}
              />
            </div>
          </div>
        }
        pagination={{ total, page, limit: PAGE_SIZE, totalPages }}
        onPageChange={setPage}
        emptyMessage={loading ? t('loading') : t('empty')}
      />

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={t('form.confirmDelete.title')}
        description={t('form.confirmDelete.text')}
        destructive
        busy={deleting}
        busyLabel={t('form.working')}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
