'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Plus, Tag, Trash2, Pencil, AlertCircle } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { DataTable } from '@/components/common/DataTable';
import { useBulkAction } from '@/components/common/useBulkAction';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useCurrency } from '@/lib/useCurrency';
import { pickLocalized, useStorefrontUrl } from '@/lib/useStorefrontUrl';
import { LinkedAffiliateBadge, useLinkedAffiliates } from '@/components/affiliates/LinkedAffiliateBadge';

// ─── Types ───────────────────────────────────────────────────────────────────

type PromotionType =
  | 'PERCENTAGE'
  | 'FIXED_AMOUNT'
  | 'BUY_X_GET_Y'
  | 'BUNDLE'
  | 'QUANTITY_DISCOUNT'
  | 'FREE_SHIPPING'
  | 'COUPON'
  | 'FLASH_SALE';

type PromotionStatus = 'ACTIVE' | 'EXPIRED' | 'DISABLED';

interface Promotion {
  id: string;
  type: PromotionType;
  level: 'CREATOR_TO_CUSTOMER' | 'PROVIDER_TO_CREATOR';
  value: number;
  coupon_code?: string;
  usage_limit?: number;
  starts_at?: string;
  expires_at?: string;
  status: PromotionStatus;
  translations: { locale: string; title: string }[];
  _count: { usages: number };
  conditions?: { discount_kind?: 'percentage' | 'fixed' } | null;
}

interface Meta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

type Translator = ReturnType<typeof useTranslations>;

function typeLabels(t: Translator): Record<PromotionType, string> {
  return {
    PERCENTAGE: t('promotions.typePercentage'),
    FIXED_AMOUNT: t('promotions.typeFixedAmount'),
    BUY_X_GET_Y: t('promotions.typeBuyXGetY'),
    BUNDLE: t('promotions.typeBundle'),
    QUANTITY_DISCOUNT: t('promotions.typeQtyDiscount'),
    FREE_SHIPPING: t('promotions.typeFreeShipping'),
    COUPON: t('promotions.typeCoupon'),
    FLASH_SALE: t('promotions.typeFlashSale'),
  };
}

function typeBadgeClass(type: PromotionType): string {
  switch (type) {
    case 'PERCENTAGE':
    case 'COUPON':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'BUY_X_GET_Y':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'FREE_SHIPPING':
      return 'bg-cyan-50 text-cyan-700 border-cyan-200';
    case 'FLASH_SALE':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-zinc-100 text-zinc-700 border-zinc-200';
  }
}

function statusLabels(t: Translator): Record<PromotionStatus, string> {
  return {
    ACTIVE: t('promotions.statusActive'),
    EXPIRED: t('promotions.statusExpired'),
    DISABLED: t('promotions.statusDisabled'),
  };
}

function statusBadgeClass(status: PromotionStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'EXPIRED':
      return 'bg-zinc-100 text-zinc-600 border-zinc-200';
    case 'DISABLED':
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
}

function formatValue(promo: Promotion, fmt: (v: number | string | null | undefined) => string, t: Translator): string {
  switch (promo.type) {
    case 'PERCENTAGE':
      return `${promo.value}%`;
    case 'FIXED_AMOUNT':
      return fmt(promo.value);
    case 'COUPON':
      // Coupons without a kind predate the switch and were always percentages.
      return promo.conditions?.discount_kind === 'fixed' ? fmt(promo.value) : `${promo.value}%`;
    case 'FREE_SHIPPING':
      return t('promotions.valueFree');
    case 'BUY_X_GET_Y':
      return t('promotions.valueBuyGet');
    default:
      return String(promo.value);
  }
}

function formatDate(dateStr: string | undefined, t: Translator): string {
  if (!dateStr) return t('promotions.never');
  return new Date(dateStr).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CreatorPromotionsPage() {
  const { fmt } = useCurrency();
  const { token } = useAuth();
  const router = useRouter();
  const tt = useTranslations('creator');
  const { primaryLocale } = useStorefrontUrl();
  const tc = useTranslations('common');
  const tb = useTranslations('bulk');
  const bulk = useBulkAction();
  const TYPE_LABELS = typeLabels(tt);
  const STATUS_LABELS = statusLabels(tt);
  // Coupons linked to an affiliate (affiliates app): read-only badge.
  const linkedAffiliates = useLinkedAffiliates(token);

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Promotion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const fetchPromotions = async (page = 1) => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api<{ data: Promotion[]; meta: Meta }>(
        `/promotions?page=${page}&limit=20`,
        { token },
      );
      setPromotions(res?.data ?? []);
      setMeta(res?.meta ?? null);
    } catch (err) {
      console.error('Failed to load promotions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPromotions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleDelete = async () => {
    if (!deleteTarget || !token) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api(`/promotions/${deleteTarget.id}`, { method: 'DELETE', token });
      setPromotions((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      console.error('Failed to delete promotion:', err);
      setDeleteError((err instanceof Error && err.message) || tt('promotions.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  // Bulk status change via the same PUT the status badge uses; expired
  // promotions cannot be toggled, so they are skipped.
  const bulkSetStatus = (rows: Promotion[], next: 'ACTIVE' | 'DISABLED', clear: () => void) => {
    const targets = rows.filter((p) => p.status !== 'EXPIRED' && p.status !== next);
    const opts = {
      rows: targets,
      fn: (p: Promotion) =>
        api(`/promotions/${p.id}`, { method: 'PUT', token: token ?? undefined, body: JSON.stringify({ status: next }) }),
      done: (count: number) => tb('updatedCount', { count }),
      clear,
      after: () => fetchPromotions(meta?.page || 1),
    };
    if (next === 'DISABLED') {
      bulk.ask({
        ...opts,
        title: tb('disableTitle', { count: targets.length }),
        confirmLabel: tb('disable'),
        destructive: true,
      });
    } else {
      void bulk.run(opts);
    }
  };

  const columns = [
    {
      key: 'name',
      label: tc('name'),
      render: (item: Promotion) => {
        const title =
          pickLocalized(item.translations, primaryLocale)?.title;
        return (
          <Link href={`/creator/promotions/${item.id}`} className="text-sm font-medium hover:underline">
            {title || TYPE_LABELS[item.type]}
          </Link>
        );
      },
    },
    {
      key: 'type',
      label: tt('promotions.colType'),
      render: (item: Promotion) => (
        <span
          className={`inline-flex h-5 items-center rounded-full border px-2 text-[10px] font-medium ${typeBadgeClass(item.type)}`}
        >
          {TYPE_LABELS[item.type]}
        </span>
      ),
    },
    {
      key: 'value',
      label: tt('promotions.colValue'),
      render: (item: Promotion) => (
        <span className="text-sm tabular-nums">{formatValue(item, fmt, tt)}</span>
      ),
    },
    {
      key: 'coupon_code',
      label: tt('promotions.colCouponCode'),
      render: (item: Promotion) =>
        item.coupon_code ? (
          <div className="flex flex-col items-start gap-1">
            <span className="font-mono text-xs tracking-widest">{item.coupon_code}</span>
            <LinkedAffiliateBadge info={linkedAffiliates.get(item.id)} />
          </div>
        ) : item.type === 'FREE_SHIPPING' ? (
          // A free-shipping promotion without a code is never applied nor shown (M182).
          <span
            title={tt('promotions.noCodeHint')}
            className="inline-flex h-5 items-center rounded-full border border-amber-200 bg-amber-50 px-2 text-[10px] font-medium text-amber-700"
          >
            {tt('promotions.noCode')}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: 'expires_at',
      label: tt('promotions.colExpires'),
      render: (item: Promotion) => (
        <span className="text-sm text-muted-foreground">{formatDate(item.expires_at, tt)}</span>
      ),
    },
    {
      key: 'status',
      label: tc('status'),
      render: (item: Promotion) => {
        const canToggle = item.status === 'ACTIVE' || item.status === 'DISABLED';
        return (
          <button
            type="button"
            disabled={!canToggle}
            onClick={async () => {
              if (!canToggle || !token) return;
              const newStatus = item.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
              setActionError('');
              try {
                await api(`/promotions/${item.id}`, {
                  method: 'PUT',
                  token,
                  body: JSON.stringify({ status: newStatus }),
                });
                fetchPromotions(meta?.page || 1);
              } catch (err) {
                console.error('Failed to toggle status:', err);
                setActionError((err instanceof Error && err.message) || tt('promotions.toggleFailed'));
              }
            }}
            className={`inline-flex h-5 items-center rounded-full border px-2 text-[10px] font-medium transition ${statusBadgeClass(item.status)} ${canToggle ? 'cursor-pointer hover:opacity-70' : 'cursor-default'}`}
            title={canToggle ? (item.status === 'ACTIVE' ? tt('promotions.clickToDisable') : tt('promotions.clickToActivate')) : undefined}
          >
            {STATUS_LABELS[item.status] || item.status}
          </button>
        );
      },
    },
    {
      key: 'actions',
      label: '',
      render: (item: Promotion) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            onClick={() => router.push(`/creator/promotions/${item.id}`)}
            title={tc('edit')}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => setDeleteTarget(item)}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{tt('promotions.title')}</h1>
          <p className="text-sm text-muted-foreground">{tt('promotions.subtitle')}</p>
        </div>
        <Button size="sm" onClick={() => router.push('/creator/promotions/new')}>
          <Plus className="size-4" />
          {tt('promotions.createPromotion')}
        </Button>
      </div>

      {bulk.notice}
      {bulk.dialog}

      {/* Inline error banner for row-level actions (status toggle) */}
      {actionError && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      )}

      {/* Table */}
      <DataTable
        columns={columns}
        data={promotions}
        selectable
        rowHref={(item: Promotion) => `/creator/promotions/${item.id}`}
        bulkActions={(rows, clear) => (
          <>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={bulk.busy || !rows.some((p) => p.status === 'DISABLED')}
              onClick={() => bulkSetStatus(rows, 'ACTIVE', clear)}
            >
              {tb('activate')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={bulk.busy || !rows.some((p) => p.status === 'ACTIVE')}
              onClick={() => bulkSetStatus(rows, 'DISABLED', clear)}
            >
              {tb('disable')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs text-destructive hover:text-destructive"
              disabled={bulk.busy}
              onClick={() => bulk.ask({
                rows,
                fn: (p) => api(`/promotions/${p.id}`, { method: 'DELETE', token: token ?? undefined }),
                done: (count) => tb('deletedCount', { count }),
                clear,
                after: () => fetchPromotions(meta?.page || 1),
                title: tb('deleteTitle', { count: rows.length }),
                description: tb('deleteDescription'),
                destructive: true,
              })}
            >
              <Trash2 className="size-3.5" />
              {tb('deleteCount', { count: rows.length })}
            </Button>
          </>
        )}
        emptyMessage=""
        pagination={meta ?? undefined}
        onPageChange={fetchPromotions}
      />

      {/* Empty state — rendered inside the card when no data and not loading */}
      {!loading && promotions.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400">
            <Tag className="size-6" />
          </div>
          <p className="text-sm font-medium">{tt('promotions.emptyTitle')}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {tt('promotions.emptyDesc')}
          </p>
          <Button
            size="sm"
            className="mt-4"
            onClick={() => router.push('/creator/promotions/new')}
          >
            <Plus className="size-4" />
            {tt('promotions.createPromotion')}
          </Button>
        </div>
      )}

      {/* Delete confirm dialog */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tt('promotions.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {tt('promotions.deleteConfirmPrefix')}{' '}
              <span className="font-medium text-foreground">
                {deleteTarget
                  ? (pickLocalized(deleteTarget.translations, primaryLocale)?.title ||
                      TYPE_LABELS[deleteTarget.type])
                  : ''}
              </span>
              {tt('promotions.deleteConfirmSuffix')}
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {deleteError}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              {tc('cancel')}
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? tt('promotions.deleting') : tc('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
