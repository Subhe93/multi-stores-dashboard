'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { MoreHorizontal } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { abCan, abListStatuses, type AbExperimentSummary, type AbExperimentsPage, type AbRole } from '@/lib/abTesting';
import type { AbAuthoringClient } from '@/lib/abTesting.api';
import { ExperimentStatusBadge } from './ExperimentStatusBadge';
import { useAbError } from './useAbError';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const ALL = 'ALL';

interface ExperimentListProps {
  /** Where the rows lead: `/admin/ab-testing` or `/creator/ab-testing`. */
  basePath: string;
  /**
   * Reads one page. Keep it stable (`useCallback`): a new function means
   * another filter outside the table, and the list starts again from page 1.
   */
  list: (params: { status?: string; search?: string; page: number; limit: number }) => Promise<AbExperimentsPage>;
  /**
   * Authoring API (admin, or owner of an independent store): the rows get
   * Duplicate and Delete draft. Null: read-only rows (marketplace owner).
   */
  client: AbAuthoringClient | null;
  /** Store column: the admin sees every store, an owner only the own one. */
  showStore?: boolean;
  /** Extra filters before the status filter (the admin's store filter). */
  filters?: ReactNode;
}

/**
 * Table of A/B experiments with search, status filter and paging. One table
 * for the platform admin and for store owners; what a row offers follows the
 * role (`abCan`).
 */
export function ExperimentList({ basePath, list, client, showStore, filters }: ExperimentListProps) {
  const t = useTranslations('admin.abTesting');
  const ts = useTranslations('abTesting.status');
  const locale = useLocale();
  const router = useRouter();
  const abError = useAbError();
  const role: AbRole = client?.role ?? 'owner';

  const [rows, setRows] = useState<AbExperimentSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<string>(ALL);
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

  // A filter outside the table changed.
  useEffect(() => {
    setPage(1);
  }, [list]);

  useEffect(() => {
    const current = ++requestId.current;
    setLoading(true);
    list({ status: status === ALL ? undefined : status, search: query, page, limit: PAGE_SIZE })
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
  }, [list, page, query, status, reloadKey]);

  const duplicate = async (row: AbExperimentSummary) => {
    if (!client) return;
    setErrorMsg(null);
    try {
      const copy = await client.duplicate(row.id);
      router.push(`${basePath}/${copy.id}`);
    } catch (err) {
      setErrorMsg(abError(err));
    }
  };

  const confirmDelete = async () => {
    if (!client || !toDelete || deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await client.remove(toDelete.id);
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
  const hrefOf = (row: AbExperimentSummary) => `${basePath}/${row.id}`;

  return (
    <>
      {errorMsg && <p className="text-sm text-red-600">{errorMsg}</p>}
      {loadFailed && <p className="text-sm text-red-600">{t('loadFailed')}</p>}

      <DataTable
        columns={[
          {
            key: 'name',
            label: t('columns.name'),
            render: (row: AbExperimentSummary) => (
              <Link href={hrefOf(row)} className="block min-w-0 text-sm font-medium hover:underline">
                {row.name}
              </Link>
            ),
          },
          ...(showStore
            ? [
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
              ]
            : []),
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
          // The row menu holds the author's actions; read-only rows are opened by a click.
          ...(client
            ? [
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
                          <DropdownMenuItem onClick={() => router.push(hrefOf(row))}>{t('open')}</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => router.push(`${hrefOf(row)}?tab=results`)}>{t('results')}</DropdownMenuItem>
                          {abCan(row.status, role, 'duplicate') && (
                            <DropdownMenuItem onClick={() => void duplicate(row)}>{t('duplicate')}</DropdownMenuItem>
                          )}
                          {abCan(row.status, role, 'delete') && (
                            <DropdownMenuItem variant="destructive" onClick={() => setToDelete(row)}>
                              {t('delete')}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
        data={rows}
        getRowId={(row: AbExperimentSummary) => row.id}
        rowHref={hrefOf}
        searchPlaceholder={t('searchPlaceholder')}
        onSearch={setSearch}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {filters}
            <div className="w-44">
              <SearchableSelect
                value={status}
                onChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
                options={[{ value: ALL, label: t('allStatuses') }, ...abListStatuses(role).map((s) => ({ value: s, label: ts(s) }))]}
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
    </>
  );
}
