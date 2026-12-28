'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, Ban, Check, Copy, Handshake, ListOrdered, Pencil, Plus, Scale, Wallet, X } from 'lucide-react';
import { DataTable } from '@/components/common/DataTable';
import { ListEmptyState } from '@/components/common/ListEmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AFFILIATES_HREF,
  AFFILIATE_TABS,
  affiliateRowName,
  affiliateShareLink,
  canMarkPaid,
  currentCode,
  formatAffiliateMoney,
  formatRate,
  isNegativeMoney,
  linkedPromotionMap,
  parseAffiliatePageState,
  patchAffiliateParams,
  type AffiliateTab,
} from '@/lib/affiliates';
import { getLinkedPromotions, listAffiliates } from '@/lib/affiliates.api';
import type { OwnerAffiliateCode, OwnerAffiliateListResponse, OwnerAffiliateRow } from '@/lib/affiliates.types';
import { useStorefrontUrl } from '@/lib/useStorefrontUrl';
import { AddAffiliateDialog } from './AddAffiliateDialog';
import { AdjustDialog, type AffiliateChoice } from './AdjustDialog';
import { CommissionsTab } from './CommissionsTab';
import { EditCodeDialog } from './EditCodeDialog';
import { PayoutDialog, type PayoutTarget } from './PayoutDialog';
import { PayoutsTab } from './PayoutsTab';
import { useAffiliateError } from './useAffiliateError';

interface Notice {
  tone: 'success' | 'error';
  text: string;
}

/**
 * The Affiliates page body: tabs Affiliates | Commissions | Payouts (tab and
 * filters in the URL). The affiliates tab lists each person with orders,
 * pending, available and paid totals, and the row actions: mark paid,
 * adjust, edit, end the code, copy the share link and open their lines.
 */
export function AffiliatesManager({ token }: { token: string }) {
  const t = useTranslations('creator.affiliates');
  const tc = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const describeError = useAffiliateError();
  const { baseUrl } = useStorefrontUrl();
  const state = useMemo(() => parseAffiliatePageState(searchParams), [searchParams]);

  const [list, setList] = useState<OwnerAffiliateListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [linkedIds, setLinkedIds] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<{ code: OwnerAffiliateCode; mode: 'edit' | 'end' } | null>(null);
  const [payout, setPayout] = useState<PayoutTarget | null>(null);
  const [adjustFor, setAdjustFor] = useState<string | null>(null);

  const updateParams = useCallback(
    (patch: Record<string, string>) => {
      const qs = patchAffiliateParams(searchParams.toString(), patch);
      router.replace(qs ? `${AFFILIATES_HREF}?${qs}` : AFFILIATES_HREF, { scroll: false });
    },
    [router, searchParams],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    listAffiliates(token)
      .then((res) => {
        if (!cancelled) setList(res);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(describeError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    getLinkedPromotions(token)
      .then((res) => {
        if (!cancelled) setLinkedIds(new Set(linkedPromotionMap(res).keys()));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // describeError is rebuilt every render; the token and reload key are the inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);
  const done = (text: string) => {
    setNotice({ tone: 'success', text });
    reload();
  };

  const currency = list?.currency ?? '';
  const money = (amount: string | null | undefined) => formatAffiliateMoney(amount, currency, locale);
  const choices: AffiliateChoice[] = useMemo(
    () =>
      (list?.items ?? [])
        .filter((row) => row.customer)
        .map((row) => ({ value: row.customer!.id, label: affiliateRowName(row) })),
    [list],
  );

  const copyLink = async (row: OwnerAffiliateRow, code: OwnerAffiliateCode) => {
    const link = affiliateShareLink(baseUrl, code.code, list?.coupon_param);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedKey(row.key);
      setTimeout(() => setCopiedKey((k) => (k === row.key ? null : k)), 2000);
    } catch {
      setNotice({ tone: 'error', text: link });
    }
  };

  const columns = [
    {
      key: 'affiliate',
      label: t('columns.affiliate'),
      render: (row: OwnerAffiliateRow) => (
        <div className="min-w-0 max-w-56">
          <span dir="auto" className="block truncate text-sm font-medium">
            {affiliateRowName(row) || t('deletedCustomer')}
          </span>
          {row.customer?.email && (
            <span dir="ltr" className="block truncate text-xs text-muted-foreground">
              {row.customer.email}
            </span>
          )}
          {!row.customer && <span className="block text-xs text-muted-foreground">{t('deletedCustomer')}</span>}
        </div>
      ),
    },
    {
      key: 'code',
      label: t('columns.code'),
      render: (row: OwnerAffiliateRow) => {
        const code = currentCode(row);
        if (!code) return <span className="text-muted-foreground">—</span>;
        return (
          <div className="flex flex-col items-start gap-1">
            <span dir="ltr" className="font-mono text-xs tracking-widest">
              {code.code}
            </span>
            <div className="flex flex-wrap gap-1">
              {code.status === 'ENDED' && (
                <Badge variant="outline" className="border-zinc-200 bg-zinc-100 text-[10px] text-zinc-600">
                  {t('codeEnded')}
                </Badge>
              )}
              {code.status === 'ACTIVE' && code.promotion_status && code.promotion_status !== 'ACTIVE' && (
                <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10px] text-amber-700">
                  {t('couponInactive')}
                </Badge>
              )}
              {code.status === 'ACTIVE' && !code.promotion_id && (
                <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10px] text-amber-700">
                  {t('couponDeleted')}
                </Badge>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'rate',
      label: t('columns.rate'),
      render: (row: OwnerAffiliateRow) => {
        const code = currentCode(row);
        return <span className="text-sm tabular-nums">{code ? formatRate(code.rate_bp, locale) : '—'}</span>;
      },
    },
    {
      key: 'orders',
      label: t('columns.orders'),
      render: (row: OwnerAffiliateRow) => <span className="text-sm tabular-nums">{row.orders_count}</span>,
    },
    {
      key: 'pending',
      label: t('columns.pending'),
      render: (row: OwnerAffiliateRow) => <span className="whitespace-nowrap text-sm tabular-nums">{money(row.totals.pending)}</span>,
    },
    {
      key: 'available',
      label: t('columns.available'),
      render: (row: OwnerAffiliateRow) => (
        <span
          className={`whitespace-nowrap text-sm font-medium tabular-nums ${isNegativeMoney(row.totals.available) ? 'text-red-600' : ''}`}
        >
          {money(row.totals.available)}
        </span>
      ),
    },
    {
      key: 'paid',
      label: t('columns.paid'),
      render: (row: OwnerAffiliateRow) => <span className="whitespace-nowrap text-sm tabular-nums">{money(row.totals.paid)}</span>,
    },
    {
      key: 'flags',
      label: t('columns.attention'),
      render: (row: OwnerAffiliateRow) => (
        <div className="flex max-w-48 flex-col gap-0.5 text-[11px] text-amber-700">
          {row.stale_pending_count > 0 && (
            <span className="inline-flex items-center gap-1">
              <AlertTriangle className="size-3 shrink-0" />
              {t('stalePending', { count: row.stale_pending_count })}
            </span>
          )}
          {row.missing_fx_count > 0 && (
            <span className="inline-flex items-center gap-1">
              <AlertTriangle className="size-3 shrink-0" />
              {t('missingFx', { count: row.missing_fx_count })}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: tc('actions'),
      render: (row: OwnerAffiliateRow) => {
        const code = currentCode(row);
        const name = affiliateRowName(row);
        const iconButton = 'size-7';
        return (
          <div className="flex items-center justify-end gap-1">
            {row.customer && canMarkPaid(row.totals) && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() =>
                  setPayout({ customerId: row.customer!.id, name, available: row.totals.available, currency })
                }
              >
                <Wallet className="size-3.5" />
                {t('actions.markPaid')}
              </Button>
            )}
            {row.customer && (
              <Button
                variant="ghost"
                size="icon"
                className={iconButton}
                title={t('actions.adjust')}
                aria-label={t('actions.adjust')}
                onClick={() => setAdjustFor(row.customer!.id)}
              >
                <Scale className="size-3.5" />
              </Button>
            )}
            {row.customer && (
              <Button
                variant="ghost"
                size="icon"
                className={iconButton}
                title={t('actions.viewLines')}
                aria-label={t('actions.viewLines')}
                onClick={() => updateParams({ tab: 'commissions', customer: row.customer!.id, status: '', from: '', to: '' })}
              >
                <ListOrdered className="size-3.5" />
              </Button>
            )}
            {code?.status === 'ACTIVE' && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  title={t('actions.copyLink')}
                  aria-label={t('actions.copyLink')}
                  disabled={!baseUrl}
                  onClick={() => void copyLink(row, code)}
                >
                  {copiedKey === row.key ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  title={t('actions.edit')}
                  aria-label={t('actions.edit')}
                  onClick={() => setEditing({ code, mode: 'edit' })}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className={`${iconButton} text-red-600`}
                  title={t('actions.end')}
                  aria-label={t('actions.end')}
                  onClick={() => setEditing({ code, mode: 'end' })}
                >
                  <Ban className="size-3.5" />
                </Button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  const tabBar = (
    <div role="tablist" aria-label={t('title')} className="flex flex-wrap items-center gap-1 border-b">
      {AFFILIATE_TABS.map((tab: AffiliateTab) => {
        const active = state.tab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => updateParams({ tab: tab === 'affiliates' ? '' : tab, customer: '', status: '', from: '', to: '' })}
            className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${
              active ? 'border-foreground font-semibold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t(`tabs.${tab}`)}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {tabBar}
        <div className="flex flex-wrap items-center gap-2">
          {list && choices.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setAdjustFor('')}>
              <Scale className="size-3.5" />
              {t('actions.adjust')}
            </Button>
          )}
          <Button size="sm" disabled={!list?.app_enabled} title={list && !list.app_enabled ? t('addNeedsApp') : undefined} onClick={() => setAddOpen(true)}>
            <Plus className="size-3.5" />
            {t('actions.add')}
          </Button>
        </div>
      </div>

      {list && !list.coupon_autoapply && list.items.length > 0 && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{t('add.autoapplyOff')}</p>
      )}

      {notice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-xs ${
            notice.tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span className="break-all">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="shrink-0 opacity-70 hover:opacity-100" aria-label={tc('close')}>
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {loadError ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border py-16 text-center">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            {tc('retry')}
          </Button>
        </div>
      ) : state.tab === 'commissions' ? (
        <CommissionsTab token={token} state={state} choices={choices} reloadKey={reloadKey} updateParams={updateParams} onChanged={done} />
      ) : state.tab === 'payouts' ? (
        <PayoutsTab token={token} state={state} choices={choices} reloadKey={reloadKey} updateParams={updateParams} />
      ) : !loading && list && list.items.length === 0 ? (
        <ListEmptyState icon={<Handshake />} title={t('empty.title')} hint={t('empty.hint')} />
      ) : (
        <DataTable
          columns={columns}
          data={list?.items ?? []}
          getRowId={(row: OwnerAffiliateRow) => row.key}
          emptyMessage={loading ? tc('loading') : t('empty.title')}
        />
      )}

      {list && (
        <AddAffiliateDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          token={token}
          list={list}
          linkedPromotionIds={linkedIds}
          onCreated={() => {
            setNotice({ tone: 'success', text: t('toasts.created') });
            reload();
          }}
        />
      )}
      <EditCodeDialog
        code={editing?.code ?? null}
        mode={editing?.mode ?? 'edit'}
        token={token}
        onClose={() => setEditing(null)}
        onSaved={(text) => {
          setEditing(null);
          done(text);
        }}
      />
      <PayoutDialog
        target={payout}
        token={token}
        onClose={() => setPayout(null)}
        onPaid={(text) => {
          setPayout(null);
          done(text);
        }}
        onStale={reload}
      />
      <AdjustDialog
        open={adjustFor !== null}
        customerId={adjustFor ?? ''}
        choices={choices}
        currency={currency}
        token={token}
        onClose={() => setAdjustFor(null)}
        onSaved={(text) => {
          setAdjustFor(null);
          done(text);
        }}
      />
    </div>
  );
}
