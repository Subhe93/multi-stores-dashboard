'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { DataTable } from '@/components/common/DataTable';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Button } from '@/components/ui/button';
import { useDateFormatter } from '@/components/customers/shared';
import { formatAffiliateMoney, pageMeta, payoutListQuery, type AffiliatePageState } from '@/lib/affiliates';
import { listPayouts } from '@/lib/affiliates.api';
import type { OwnerPayoutListResponse, OwnerPayoutRow } from '@/lib/affiliates.types';
import type { AffiliateChoice } from './AdjustDialog';
import { useAffiliateError } from './useAffiliateError';

interface PayoutsTabProps {
  token: string;
  state: AffiliatePageState;
  choices: AffiliateChoice[];
  reloadKey: number;
  updateParams: (patch: Record<string, string>) => void;
}

/** Payouts the owner recorded (paid outside the platform), newest first. */
export function PayoutsTab({ token, state, choices, reloadKey, updateParams }: PayoutsTabProps) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const locale = useLocale();
  const fmtDate = useDateFormatter();
  const describeError = useAffiliateError();
  const query = payoutListQuery(state);
  const [page, setPage] = useState<OwnerPayoutListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localReload, setLocalReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    listPayouts(token, query)
      .then((res) => {
        if (!cancelled) setPage(res);
      })
      .catch((err) => {
        if (!cancelled) setError(describeError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the query string is the real input
  }, [token, query, reloadKey, localReload]);

  const columns = [
    {
      key: 'paid_at',
      label: t('columns.paidAt'),
      // A day without a time: shown as the UTC day the owner entered.
      render: (r: OwnerPayoutRow) => <span className="whitespace-nowrap text-xs">{fmtDate(`${r.paid_at}T12:00:00Z`)}</span>,
    },
    {
      key: 'affiliate',
      label: t('columns.affiliate'),
      render: (r: OwnerPayoutRow) => (
        <span dir="auto" className="block max-w-40 truncate text-xs">
          {r.customer_name || '—'}
        </span>
      ),
    },
    {
      key: 'total',
      label: t('columns.total'),
      render: (r: OwnerPayoutRow) => (
        <span className="whitespace-nowrap text-sm font-medium tabular-nums">{formatAffiliateMoney(r.total, r.currency, locale)}</span>
      ),
    },
    {
      key: 'reference',
      label: t('payout.reference'),
      render: (r: OwnerPayoutRow) => (
        <span dir="auto" className="block max-w-40 truncate text-xs">
          {r.reference || '—'}
        </span>
      ),
    },
    {
      key: 'note',
      label: t('add.note'),
      render: (r: OwnerPayoutRow) => (
        <span dir="auto" className="block max-w-56 truncate text-xs text-muted-foreground" title={r.note ?? undefined}>
          {r.note || '—'}
        </span>
      ),
    },
    {
      key: 'lines',
      label: t('columns.lines'),
      render: (r: OwnerPayoutRow) => <span className="text-xs tabular-nums">{r.commission_count}</span>,
    },
    {
      key: 'created_at',
      label: t('columns.recordedAt'),
      render: (r: OwnerPayoutRow) => <span className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(r.created_at)}</span>,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="w-56">
        <SearchableSelect
          value={state.customer}
          onChange={(v) => updateParams({ customer: v })}
          placeholder={t('filters.affiliate')}
          options={[{ value: '', label: t('filters.allAffiliates') }, ...choices]}
        />
      </div>
      {error ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border py-16 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={() => setLocalReload((k) => k + 1)}>
            {tc('retry')}
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={page?.items ?? []}
          getRowId={(r: OwnerPayoutRow) => r.id}
          emptyMessage={loading ? tc('loading') : t('empty.payouts')}
          pagination={page ? pageMeta(page) : undefined}
          onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : '' })}
        />
      )}
    </div>
  );
}
