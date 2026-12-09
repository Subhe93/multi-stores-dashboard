'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Download, MessageSquareQuote, Loader2 } from 'lucide-react';
import { DataTable } from '@/components/common/DataTable';
import { ListEmptyState } from '@/components/common/ListEmptyState';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  QUOTE_REQUESTS_HREF,
  QUOTE_SEARCH_MAX,
  QUOTE_STATUSES,
  formatQuoteCount,
  formatQuoteDateTime,
  formatQuoteMoney,
  quoteCountsTotal,
  quotePageCount,
  type QuoteListItem,
  type QuoteListPage,
  type QuoteStatus,
} from '@/lib/quoteRequests';
import { downloadQuoteRequestsCsv, listQuoteRequests } from '@/lib/quoteRequests.api';
import { QuoteMailBadge, QuoteStatusBadge } from './QuoteBadges';
import { useQuoteError } from './useQuoteError';

const detailHref = (row: QuoteListItem) => `${QUOTE_REQUESTS_HREF}/${encodeURIComponent(row.id)}`;

/**
 * Requests of the store, newest first: state filter with counts, search over
 * number, company, email and name, paging and the CSV export. A row opens the
 * request.
 */
export function QuoteRequestsList({ token }: { token: string }) {
  const t = useTranslations('quoteRequests.list');
  const ts = useTranslations('quoteRequests.status');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe } = useQuoteError();

  const [status, setStatus] = useState<QuoteStatus | ''>('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ data: QuoteListPage | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // The search is sent 300 ms after the last key; a new search starts at page 1.
  useEffect(() => {
    const h = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(h);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    listQuoteRequests(token, { status, q, page })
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
  }, [token, status, q, page, attempt]);

  const data = state.data;

  // A page past the end (rows were deleted meanwhile) snaps back.
  const pages = data ? quotePageCount(data.total, data.limit) : 1;
  useEffect(() => {
    if (data && page > pages) setPage(pages);
  }, [data, page, pages]);

  const statusOptions = useMemo(() => {
    const counts = data?.counts;
    const withCount = (label: string, count: number | undefined) =>
      count === undefined ? label : t('optionCount', { label, count: formatQuoteCount(count, locale) });
    return [
      { value: '', label: withCount(t('allStatuses'), counts ? quoteCountsTotal(counts) : undefined) },
      ...QUOTE_STATUSES.map((s) => ({ value: s, label: withCount(ts(s), counts?.[s]) })),
    ];
  }, [data?.counts, locale, t, ts]);

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      await downloadQuoteRequestsCsv(token, status);
    } catch (err) {
      setExportError(describe(err));
    } finally {
      setExporting(false);
    }
  };

  const columns = [
    {
      key: 'number',
      label: t('columns.number'),
      render: (r: QuoteListItem) => (
        <Link href={detailHref(r)} dir="ltr" className="whitespace-nowrap font-medium text-primary underline-offset-2 hover:underline">
          {r.number}
        </Link>
      ),
    },
    {
      key: 'created_at',
      label: t('columns.date'),
      render: (r: QuoteListItem) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">{formatQuoteDateTime(r.created_at, locale) ?? '–'}</span>
      ),
    },
    {
      key: 'company',
      label: t('columns.company'),
      render: (r: QuoteListItem) => (
        <span dir="auto" className="block max-w-48 truncate text-sm font-medium">
          {r.company || '–'}
        </span>
      ),
    },
    {
      key: 'contact',
      label: t('columns.contact'),
      render: (r: QuoteListItem) => (
        <div className="min-w-0 max-w-56">
          <span dir="auto" className="block truncate text-xs">{r.name || '–'}</span>
          <span dir="ltr" className="block truncate text-start text-[11px] text-muted-foreground">{r.email}</span>
        </div>
      ),
    },
    {
      key: 'total_pieces',
      label: t('columns.pieces'),
      className: 'text-end',
      render: (r: QuoteListItem) => <span className="block text-end tabular-nums">{formatQuoteCount(r.total_pieces, locale)}</span>,
    },
    {
      key: 'estimated_total',
      label: t('columns.total'),
      className: 'text-end',
      render: (r: QuoteListItem) => (
        <span className="block whitespace-nowrap text-end tabular-nums">{formatQuoteMoney(r.estimated_total, r.currency, locale)}</span>
      ),
    },
    {
      key: 'status',
      label: t('columns.status'),
      render: (r: QuoteListItem) => <QuoteStatusBadge status={r.status} />,
    },
    {
      key: 'mail',
      label: t('columns.mail'),
      render: (r: QuoteListItem) => (
        <div className="flex flex-wrap gap-1">
          <QuoteMailBadge state={r.mail_owner} prefix={t('mailOwner')} />
          <QuoteMailBadge state={r.mail_customer} prefix={t('mailCustomer')} />
        </div>
      ),
    },
  ];

  const filtered = status !== '' || q !== '';
  const showEmptyState = !!data && !state.error && data.items.length === 0 && !filtered;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-56">
          <SearchableSelect
            id="quote-status-filter"
            value={status}
            onChange={(v) => {
              setStatus(v as QuoteStatus | '');
              setPage(1);
            }}
            placeholder={t('statusFilter')}
            options={statusOptions}
          />
        </div>
        <Input
          type="search"
          value={search}
          maxLength={QUOTE_SEARCH_MAX}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('search')}
          aria-label={t('search')}
          className="h-8 max-w-xs text-sm"
        />
        <Button size="sm" variant="outline" className="ms-auto" onClick={() => void exportCsv()} disabled={exporting}>
          {exporting ? <Loader2 className="animate-spin" /> : <Download />}
          {t('exportCsv')}
        </Button>
      </div>

      {exportError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {exportError}
        </p>
      )}

      {state.error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          <span>{state.error}</span>
          <Button size="sm" variant="outline" className="bg-white" onClick={() => setAttempt((n) => n + 1)}>
            {tc('retry')}
          </Button>
        </div>
      )}

      {!data ? (
        state.loading && (
          <div className="flex justify-center py-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )
      ) : showEmptyState ? (
        <ListEmptyState icon={<MessageSquareQuote />} title={t('empty.title')} hint={t('empty.hint')} />
      ) : (
        <DataTable
          columns={columns}
          data={data.items}
          getRowId={(r: QuoteListItem) => r.id}
          rowHref={detailHref}
          emptyMessage={t('emptyFiltered')}
          pagination={{ total: data.total, page: data.page, limit: data.limit, totalPages: pages }}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
