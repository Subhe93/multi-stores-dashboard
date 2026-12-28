'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Ban, Coins, Lock, X } from 'lucide-react';
import { DataTable } from '@/components/common/DataTable';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDateFormatter } from '@/components/customers/shared';
import {
  AFFILIATE_COMMISSION_STATUSES,
  commissionListQuery,
  formatAffiliateMoney,
  formatRate,
  isCommissionListFiltered,
  isNegativeMoney,
  isPositiveMoney,
  pageMeta,
  type AffiliatePageState,
} from '@/lib/affiliates';
import { listCommissions } from '@/lib/affiliates.api';
import type { OwnerCommissionListResponse, OwnerCommissionRow } from '@/lib/affiliates.types';
import type { AffiliateChoice } from './AdjustDialog';
import { CommissionActionDialog, type CommissionAction } from './CommissionActionDialog';
import { CommissionStatusBadge } from './CommissionStatusBadge';
import { useAffiliateError } from './useAffiliateError';

interface CommissionsTabProps {
  token: string;
  state: AffiliatePageState;
  choices: AffiliateChoice[];
  reloadKey: number;
  updateParams: (patch: Record<string, string>) => void;
  onChanged: (text: string) => void;
}

/**
 * Commission lines of the store, filtered by affiliate, status and order
 * date (all in the URL). The owner sees the order number; a line can be
 * voided by hand, and a line without an exchange rate gets its store amount.
 */
export function CommissionsTab({ token, state, choices, reloadKey, updateParams, onChanged }: CommissionsTabProps) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const locale = useLocale();
  const fmtDate = useDateFormatter();
  const describeError = useAffiliateError();
  const query = commissionListQuery(state);
  const [page, setPage] = useState<OwnerCommissionListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localReload, setLocalReload] = useState(0);
  const [acting, setActing] = useState<{ row: OwnerCommissionRow; action: CommissionAction } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    listCommissions(token, query)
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
      key: 'date',
      label: t('columns.date'),
      render: (r: OwnerCommissionRow) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">{fmtDate(r.order_created_at ?? r.created_at)}</span>
      ),
    },
    {
      key: 'affiliate',
      label: t('columns.affiliate'),
      render: (r: OwnerCommissionRow) => (
        <span dir="auto" className="block max-w-40 truncate text-xs">
          {r.customer_name || '—'}
        </span>
      ),
    },
    {
      key: 'order',
      label: t('columns.order'),
      render: (r: OwnerCommissionRow) =>
        r.source === 'MANUAL' ? (
          <span className="block max-w-48 text-xs text-muted-foreground" title={r.reason ?? undefined}>
            <span className="font-medium text-foreground">{t('manualLine')}</span>
            {r.reason && <span dir="auto" className="block truncate">{r.reason}</span>}
          </span>
        ) : r.order_id ? (
          <Link href={`/creator/orders/${r.order_id}`} className="text-xs font-medium hover:underline" dir="ltr">
            {r.order_number ? `#${r.order_number}` : t('columns.order')}
          </Link>
        ) : (
          <span className="text-xs text-muted-foreground">{t('orderGone')}</span>
        ),
    },
    {
      key: 'code',
      label: t('columns.code'),
      render: (r: OwnerCommissionRow) => (
        <span dir="ltr" className="font-mono text-xs tracking-widest">
          {r.code_snapshot || '—'}
        </span>
      ),
    },
    {
      key: 'base',
      label: t('columns.base'),
      render: (r: OwnerCommissionRow) =>
        r.source === 'MANUAL' ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className="whitespace-nowrap text-xs tabular-nums">
            {formatAffiliateMoney(r.base_amount, r.order_currency, locale)} · {formatRate(r.rate_bp, locale)}
          </span>
        ),
    },
    {
      key: 'amount',
      label: t('columns.amount'),
      render: (r: OwnerCommissionRow) => (
        <div className="whitespace-nowrap text-xs tabular-nums">
          {r.net_store !== null ? (
            <span className={`font-medium ${isNegativeMoney(r.net_store) ? 'text-red-600' : ''}`}>
              {formatAffiliateMoney(r.net_store, r.store_currency, locale)}
            </span>
          ) : (
            <span className="font-medium text-amber-700">{t('missingRate')}</span>
          )}
          {r.order_currency !== r.store_currency && (
            <span className="block text-[11px] text-muted-foreground">{formatAffiliateMoney(r.amount, r.order_currency, locale)}</span>
          )}
          {isPositiveMoney(r.reversed_store) && (
            <span className="block text-[11px] text-muted-foreground">
              {t('reversed', { amount: formatAffiliateMoney(r.reversed_store, r.store_currency, locale) })}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: t('columns.status'),
      render: (r: OwnerCommissionRow) => (
        <div className="flex items-center gap-1">
          <CommissionStatusBadge status={r.status} voidReason={r.void_reason} />
          {r.manual_lock && r.source !== 'MANUAL' && (
            <Lock aria-label={t('manualLock')} className="size-3 text-muted-foreground" />
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: tc('actions'),
      render: (r: OwnerCommissionRow) => (
        <div className="flex items-center justify-end gap-1">
          {r.amount_store === null && r.status !== 'VOID' && (
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setActing({ row: r, action: 'storeAmount' })}>
              <Coins className="size-3.5" />
              {t('actions.setStoreAmount')}
            </Button>
          )}
          {r.status !== 'PAID' && r.status !== 'VOID' && (
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-red-600"
              title={t('actions.void')}
              aria-label={t('actions.void')}
              onClick={() => setActing({ row: r, action: 'void' })}
            >
              <Ban className="size-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  const filtered = isCommissionListFiltered(state);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-56">
          <SearchableSelect
            value={state.customer}
            onChange={(v) => updateParams({ customer: v })}
            placeholder={t('filters.affiliate')}
            options={[{ value: '', label: t('filters.allAffiliates') }, ...choices]}
          />
        </div>
        <div className="w-44">
          <SearchableSelect
            value={state.status}
            onChange={(v) => updateParams({ status: v })}
            placeholder={t('filters.status')}
            options={[
              { value: '', label: t('filters.allStatuses') },
              ...AFFILIATE_COMMISSION_STATUSES.map((s) => ({ value: s, label: t(`commissionStatus.${s}`) })),
            ]}
          />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {t('filters.from')}
          <Input type="date" className="h-8 w-36 text-xs" value={state.from} max={state.to || undefined} onChange={(e) => updateParams({ from: e.target.value })} />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {t('filters.to')}
          <Input type="date" className="h-8 w-36 text-xs" value={state.to} min={state.from || undefined} onChange={(e) => updateParams({ to: e.target.value })} />
        </label>
        {filtered && (
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => updateParams({ customer: '', status: '', from: '', to: '' })}>
            <X className="me-1 size-3.5" />
            {t('filters.clear')}
          </Button>
        )}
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
          getRowId={(r: OwnerCommissionRow) => r.id}
          emptyMessage={loading ? tc('loading') : t('empty.commissions')}
          pagination={page ? pageMeta(page) : undefined}
          onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : '' })}
        />
      )}

      <CommissionActionDialog
        row={acting?.row ?? null}
        action={acting?.action ?? 'void'}
        token={token}
        onClose={() => setActing(null)}
        onSaved={(text) => {
          setActing(null);
          onChanged(text);
        }}
      />
    </div>
  );
}
