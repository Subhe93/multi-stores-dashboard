'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { careOfValue, type ComparableAddress } from '@/lib/orderRecipient';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ArrowLeft, Clock, Package, Info, Tag, AlertCircle, MessageSquareText } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, API_ORIGIN } from '@/lib/api';
import { useCurrency } from '@/lib/useCurrency';
import { OrderTaxLines } from '@/components/common/OrderTaxLines';
import { OrderCompanyLines } from '@/components/common/OrderCompanyLines';
import { OrderCustomerCard } from '@/components/orders/OrderCustomerCard';
import { OrderTermsAcceptanceCard } from '@/components/orders/OrderTermsAcceptanceCard';
import type { OrderTermsAcceptanceFields } from '@/lib/termsAcceptance';
import { OrderShippingPanel } from '@/components/orders/OrderShippingPanel';
import { OrderInternalNote } from '@/components/orders/OrderInternalNote';
import { OrderStatusIcon } from '@/lib/orderStatusIcon';
import { useStoreType } from '@/lib/useStoreType';
import { PAYOUT_BADGE_CLASS, PAYOUT_BADGE_LABEL_KEY, payoutBadgeKind } from '@/lib/payoutStatus';
import { KustomPaymentPanel, type KustomOrderFields } from '@/components/common/KustomPaymentPanel';
import { deriveNetTotals, formatAmountIn, type TaxLine, type TaxPricingMode } from '@/lib/taxRate';
import { normalizeB2bSettings, type CustomerB2bDefaults, type OrderB2bSnapshot, type OrderTaxExemptionFields } from '@/lib/b2b';
import { OrderTaxExemptBadge, OrderTaxExemptionCard } from '@/components/common/OrderTaxExemptionCard';
import { CustomerTaxExemption } from '@/components/apps/CustomerTaxExemption';
import { isAppEnabled, useStoreApps } from '@/lib/useStoreApps';
import { OrderInvoiceCard } from '@/components/invoices/OrderInvoiceCard';
import { OrderReviewLinks } from '@/components/orders/OrderReviewLinks';
import { GroupedOrderFieldValues } from '@/components/apps/personalization/GroupedOrderFieldValues';
import dynamic from 'next/dynamic';
import { useApiError } from '@/lib/useApiError';
import type { OrderFieldValueRow } from '@/lib/customFields';
import { timelineEntryText } from '@/lib/orderTimeline';
import { countryName } from '@/lib/taxCountries';
import { TestOrderBadge, isTestOrder } from '@/components/orders/TestOrderBadge';
import { DeletedOrderBadge } from '@/components/orders/DeletedOrderBadge';
import { DeleteOrderButton, DeletedOrderBanner } from '@/components/orders/OrderTrashControls';
import {
  canMarkFulfilled,
  orderRequiresShipping,
  orderStatusLabel,
  showNoShippingBadge,
  withoutShippedOption,
  type ShippingFlagSource,
} from '@/lib/requiresShipping';

// E14: the production checklist and the designer card (renderer mirror,
// canvas preview) load on demand, only when their app is available.
const ProductionChecklist = dynamic(
  () => import('@/components/production/ProductionChecklist').then((m) => m.ProductionChecklist),
  { ssr: false },
);
const OrderDesignCard = dynamic(() => import('@/components/designer/OrderDesignCard').then((m) => m.OrderDesignCard), {
  ssr: false,
});

const API_BASE = API_ORIGIN;
function resolveUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http')) return url;
  return `${API_BASE}${url}`;
}

const statusColors: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  CONFIRMED: 'bg-blue-50 text-blue-700 border-blue-200',
  PROCESSING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  MANUFACTURING: 'bg-purple-50 text-purple-700 border-purple-200',
  QUALITY_CHECK: 'bg-orange-50 text-orange-700 border-orange-200',
  SHIPPED: 'bg-sky-50 text-sky-700 border-sky-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  RETURNED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-red-50 text-red-700 border-red-200',
  REFUNDED: 'bg-zinc-100 text-zinc-700 border-zinc-200',
};

// Status badge with its icon (header, status card, item lines).
function StatusBadge({ status, label, className }: { status: string; label: string; className?: string }) {
  return (
    <Badge
      variant="outline"
      className={`gap-1 font-semibold ${statusColors[status] ?? 'bg-zinc-100 text-zinc-600'} ${className ?? ''}`}
    >
      <OrderStatusIcon status={status} className="size-3.5" />
      {label}
    </Badge>
  );
}

// ── Order payload types (only the fields this page reads) ──────────────

interface LocalizedTitle { locale: string; title?: string | null }

interface ProductSummary {
  translations?: LocalizedTitle[] | null;
  images?: { url?: string | null }[] | null;
}

interface OrderItemBundleOffer {
  quantity: number;
  translations?: { locale: string; title?: string | null; label?: string | null }[] | null;
  bundle?: { translations?: { locale: string; name?: string | null }[] | null } | null;
}

interface OrderItem {
  id: string;
  quantity: number;
  unit_price?: number | string | null;
  original_unit_price?: number | string | null;
  total_price?: number | string | null;
  fulfillment_status?: string | null;
  // Snapshot at purchase time; false = the line needs no shipping.
  requires_shipping?: boolean | null;
  fulfiller_type?: string;
  fulfiller_id?: string;
  image_url?: string | null;
  design_notes?: string | null;
  custom_product?:
    | (ProductSummary & {
        mockup_images?: { url?: string | null }[] | null;
        product?: ProductSummary | null;
      })
    | null;
  product?: ProductSummary | null;
  variant?: { options?: Record<string, string> | null; product?: ProductSummary | null } | null;
  // Snapshot rows (M4.0): labels survive renames and deleted fields.
  custom_field_values?: OrderFieldValueRow[] | null;
  bundle_offer?: OrderItemBundleOffer | null;
}

interface OrderTimelineEntry {
  id?: string;
  status: string;
  created_at?: string | null;
  note?: string | null;
  notes?: string | null;
}

interface OrderCommission {
  creator_amount?: number | string | null;
  /** Marketplace VAT kept by the platform as seller (null on older orders). */
  vat_amount?: number | string | null;
}

interface OrderAddress {
  street?: string | null;
  line1?: string | null;
  line2?: string | null;
  apartment?: string | null;
  city?: string | null;
  zip?: string | null;
  postal_code?: string | null;
  country?: string | null;
  country_code?: string | null;
  full_name?: string | null;
  phone?: string | null;
  care_of?: string | null;
}

// OrderB2bSnapshot: the five company columns written by the b2b app;
// OrderTaxExemptionFields: reverse charge / exemption snapshot (M2.5).
interface Order extends KustomOrderFields, OrderB2bSnapshot, OrderTaxExemptionFields, OrderTermsAcceptanceFields {
  // M175: who bought this order (Kustom billing name); null without one.
  buyer_name?: string | null;
  // Customer's note from checkout.
  notes?: string | null;
  // Internal staff note (M187): never shown to the customer.
  internal_note?: string | null;
  internal_note_updated_at?: string | null;
  internal_note_updated_by?: string | null;
  id: string;
  customer_id?: string | null;
  order_number: string;
  status: string;
  // Paid with a Stripe test key / pre-live owner checkout (absent = false).
  is_test?: boolean | null;
  // Order trash (M69): set while the order is soft-deleted.
  deleted_at?: string | null;
  // Money movement read by the deletable pre-check (API is the authority).
  paid_at?: string | null;
  stripe_charge_id?: string | null;
  created_at?: string | null;
  subtotal?: number | string | null;
  total: number | string;
  shipping_cost?: number | string | null;
  shipping_method_name?: string | null;
  shipping_method_type?: string | null;
  // False when no line required shipping at purchase time (service / digital).
  requires_shipping?: boolean | null;
  discount_amount?: number | string | null;
  currency?: string | null;
  // Markets app: set when the order was placed through a market (M1).
  market?: { key: string; name: string; currency: string } | null;
  hostname?: string | null;
  locale?: string | null;
  fx_rate_snapshot?: number | string | null;
  tax_lines?: TaxLine[] | null;
  tax_rate_bp?: number | null;
  tax_amount?: number | string | null;
  shipping_tax_amount?: number | string | null;
  tax_pricing_mode?: TaxPricingMode | null;
  items?: OrderItem[] | null;
  timeline?: OrderTimelineEntry[] | null;
  // Legacy orders carry a single commission object; newer ones an array.
  commission?: OrderCommission | OrderCommission[] | null;
  // Customer account; the b2b defaults are prefill, the order snapshot wins.
  customer?: ({
    id?: string;
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
    phone?: string | null;
    // Account email / status from the user row.
    user?: { email?: string | null; status?: string | null } | null;
  } & CustomerB2bDefaults) | null;
  address?: OrderAddress | null;
  payouts?: { status?: string | null }[] | null;
}

type Translator = ReturnType<typeof useTranslations>;

function statusLabels(t: Translator): Record<string, string> {
  return {
    PENDING: t('orderStatus.PENDING'),
    CONFIRMED: t('orderStatus.CONFIRMED'),
    PROCESSING: t('orderStatus.PROCESSING'),
    MANUFACTURING: t('orderStatus.MANUFACTURING'),
    QUALITY_CHECK: t('orderStatus.QUALITY_CHECK'),
    SHIPPED: t('orderStatus.SHIPPED'),
    DELIVERED: t('orderStatus.DELIVERED'),
    RETURNED: t('orderStatus.RETURNED'),
    CANCELLED: t('orderStatus.CANCELLED'),
    REFUNDED: t('orderStatus.REFUNDED'),
    // Invoices app timeline rows.
    INVOICE_ISSUED: t('orderStatus.INVOICE_ISSUED'),
    CREDIT_NOTE_ISSUED: t('orderStatus.CREDIT_NOTE_ISSUED'),
    // Production app timeline row (internal, checklist reached 100 %).
    PRODUCTION_COMPLETED: t('orderStatus.PRODUCTION_COMPLETED'),
  };
}

// Order lifecycle flow; QUALITY_CHECK is an optional middle step.
const STATUS_FLOW = ['PENDING', 'CONFIRMED', 'PROCESSING', 'MANUFACTURING', 'QUALITY_CHECK', 'SHIPPED', 'DELIVERED'];

// FulfillmentStatus is a smaller enum (no CONFIRMED). Map onto STATUS_FLOW for comparison.
const FULFILLMENT_TO_FLOW: Record<string, string> = {
  PENDING:       'PENDING',
  PROCESSING:    'PROCESSING',
  MANUFACTURING: 'MANUFACTURING',
  QUALITY_CHECK: 'QUALITY_CHECK',
  SHIPPED:       'SHIPPED',
  DELIVERED:     'DELIVERED',
};

// If the order has progressed past the item's recorded fulfillment_status (legacy orders
// from before the API cascade fix), display the order status so the badge isn't stale.
function effectiveItemStatus(orderStatus: string, itemStatus?: string | null): string {
  if (['CANCELLED', 'REFUNDED', 'RETURNED'].includes(orderStatus)) return orderStatus;
  if (!itemStatus) return orderStatus;
  const orderIdx = STATUS_FLOW.indexOf(orderStatus);
  const mapped = FULFILLMENT_TO_FLOW[itemStatus] ?? itemStatus;
  const itemIdx = STATUS_FLOW.indexOf(mapped);
  if (orderIdx === -1 || itemIdx === -1) return itemStatus;
  return orderIdx > itemIdx ? orderStatus : itemStatus;
}

// QUALITY_CHECK is offered only when the production app is enabled with its
// quality-check step on (M4.3 §4.7); other stores keep today's dropdown.
function statusOptions(t: Translator, withQualityCheck: boolean) {
  return [
    { value: 'CONFIRMED', label: t('orderStatus.CONFIRMED') },
    { value: 'PROCESSING', label: t('orderStatus.PROCESSING') },
    { value: 'MANUFACTURING', label: t('orderStatus.MANUFACTURING') },
    ...(withQualityCheck
      ? [{ value: 'QUALITY_CHECK', label: t('orderStatus.QUALITY_CHECK') }]
      : []),
    { value: 'SHIPPED', label: t('orderStatus.SHIPPED') },
    { value: 'DELIVERED', label: t('orderStatus.DELIVERED') },
  ];
}

export default function CreatorOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const router = useRouter();
  const { fmt, currency } = useCurrency();
  const { storeType } = useStoreType();
  // Invoices app: writes need it enabled; documents stay readable after it is
  // switched off (L1), so the card is always mounted and hides itself when
  // there are no documents and nothing may be written.
  const { apps } = useStoreApps();
  const invoicesEnabled = isAppEnabled(apps, 'invoices');
  // Reviews app (M171): buyer review links, only while the app is enabled.
  const reviewsEnabled = isAppEnabled(apps, 'reviews');
  // Customer exemptions only take effect while reverse charge is on (M2.5).
  const reverseChargeOn =
    isAppEnabled(apps, 'b2b') &&
    normalizeB2bSettings(apps?.find((a) => a.key === 'b2b')?.settings).reverse_charge_enabled;
  const t = useTranslations('creator');
  const tp = useTranslations('payments');
  const tTimeline = useTranslations('orderTimeline');
  const tTest = useTranslations('testOrder');
  const uiLocale = useLocale();
  const STATUS_LABELS = statusLabels(t);
  // Designer app (M4.2): the design card stays readable while the app is
  // off (downloads only); it hides itself when the order has no designs.
  const designerEnabled = isAppEnabled(apps, 'designer');
  const designerAvailable = !!apps?.find((a) => a.key === 'designer')?.available;
  // Production app (M4.3): checklist card; `use_quality_check` defaults to true.
  const productionEnabled = isAppEnabled(apps, 'production');
  const qualityCheckEnabled =
    productionEnabled &&
    (apps?.find((a) => a.key === 'production')?.settings as
      | { use_quality_check?: unknown }
      | null
      | undefined)?.use_quality_check !== false;
  const [order, setOrder] = useState<Order | null>(null);
  // Kustom billing address once the customer card loaded it (on demand);
  // the shipping panel shows a red alert when it is another destination.
  const [kustomBilling, setKustomBilling] = useState<ComparableAddress | null>(null);
  // An order that needs no shipping has no SHIPPED option and its DELIVERED
  // option reads "Fulfilled"; other orders keep today's dropdown.
  const STATUS_OPTIONS = withoutShippedOption(
    statusOptions(t, qualityCheckEnabled),
    order,
    t('orderDetail.statusFulfilled'),
  );
  // Badge / timeline wording: DELIVERED reads "Fulfilled" on an order (or
  // line) that needs no shipping.
  const statusText = (status: string, source: ShippingFlagSource | null = order) =>
    orderStatusLabel(status, source, (s) => STATUS_LABELS[s] || s, t('orderDetail.statusFulfilled'));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [nextStatus, setNextStatus] = useState('');
  const [statusNotes, setStatusNotes] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  // "Mark as fulfilled" (orders that need no shipping): customer email opt-out.
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [primaryLocale, setPrimaryLocale] = useState('en');
  const describeError = useApiError();

  useEffect(() => {
    if (!token) return;
    api<{ primary_locale: string }>('/translations/overview', { token })
      .then((res) => setPrimaryLocale(res?.primary_locale || 'en'))
      .catch(() => {});
  }, [token]);

  const fetchOrder = () => {
    if (!token || !id) return;
    setLoadError(false);
    api<Order>(`/orders/${id}`, { token })
      .then((data) => {
        setOrder(data);
        setNextStatus('');
      })
      .catch((err) => {
        console.error(err);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrder();
  }, [token, id]);

  const handleStatusUpdate = async () => {
    if (!token || !nextStatus) return;
    setUpdatingStatus(true);
    setStatusError('');
    try {
      await api(`/orders/${id}/status`, {
        method: 'PUT',
        token,
        body: JSON.stringify({
          status: nextStatus,
          ...(statusNotes.trim() ? { note: statusNotes } : {}),
        }),
      });
      setStatusNotes('');
      fetchOrder();
    } catch (err) {
      // Localized by error code when the API sends one; else its message.
      setStatusError(describeError(err) || t('orderDetail.updateFailed'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Orders that need no shipping: completes the order (stored as DELIVERED,
  // shown as "Fulfilled"), with the customer email on or off.
  const handleMarkFulfilled = async () => {
    if (!token) return;
    setUpdatingStatus(true);
    setStatusError('');
    try {
      await api(`/orders/${id}/status`, {
        method: 'PUT',
        token,
        body: JSON.stringify({
          status: 'DELIVERED',
          notify_customer: notifyCustomer,
          ...(statusNotes.trim() ? { note: statusNotes } : {}),
        }),
      });
      setStatusNotes('');
      setNotifyCustomer(true);
      fetchOrder();
    } catch (err) {
      setStatusError(describeError(err) || t('orderDetail.updateFailed'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!order) {
    // Distinguish a failed request (retryable) from a genuinely missing order.
    if (loadError) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <p className="text-sm text-destructive">{t('orderDetail.loadFailed')}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setLoading(true);
              fetchOrder();
            }}
          >
            {t('orderDetail.retry')}
          </Button>
        </div>
      );
    }
    return (
      <p className="text-center py-12 text-muted-foreground text-sm">{t('orderDetail.notFound')}</p>
    );
  }

  // Earnings: sum creator_amount from commission entries
  // Markets app: every amount of the order is in the order's own currency
  // (e.g. EUR on a SEK store); `fmt` formats in the store currency.
  const fmtOrder = (amount: number | string | null | undefined) =>
    order.currency && order.currency !== currency
      ? formatAmountIn(amount, order.currency)
      : fmt(amount);
  const totalEarnings = Array.isArray(order.commission)
    ? order.commission.reduce(
        (acc: number, c) => acc + Number(c.creator_amount ?? 0),
        0,
      )
    : Number(order.commission?.creator_amount ?? 0);
  // Marketplace orders: the VAT the platform (the seller) keeps and remits.
  const vatToSeller = Array.isArray(order.commission)
    ? order.commission.reduce(
        (acc: number, c) => acc + Number(c.vat_amount ?? 0),
        0,
      )
    : Number(order.commission?.vat_amount ?? 0);

  // A creator can advance the order when they fulfill ANY of its items — the
  // status update applies only to their own items, and the overall order status
  // is re-derived (slowest item wins). Provider items are advanced by the provider.
  const creatorId = user?.creator?.id as string | undefined;
  const items = (order.items ?? []) as Array<{
    fulfiller_type?: string;
    fulfiller_id?: string;
    fulfillment_status?: string | null;
  }>;
  const canUpdateStatus =
    !!creatorId &&
    items.some((it) => it.fulfiller_type === 'CREATOR' && it.fulfiller_id === creatorId);
  const hasProviderItems = items.some((it) => it.fulfiller_type === 'PROVIDER');
  // Soft-deleted order: banner with Restore; status / fulfillment controls hidden.
  const isDeleted = !!order.deleted_at;
  // Service / digital order: billing address title, "Mark as fulfilled" action.
  const needsShipping = orderRequiresShipping(order);
  // Not offered once every line of mine is fulfilled (the header may still
  // wait for a provider's lines).
  const showMarkFulfilled = canMarkFulfilled(
    order,
    items.filter((it) => it.fulfiller_type === 'CREATOR' && it.fulfiller_id === creatorId),
  );

  // Latest note typed with a status update (timeline is oldest first), shown
  // in the status card so it is not lost in the timeline.
  const latestNoteEntry = [...(order.timeline ?? [])]
    .reverse()
    .find((e) => statusColors[e.status] && (e.note ?? e.notes)?.trim());
  const latestNoteText = latestNoteEntry
    ? timelineEntryText(tTimeline, latestNoteEntry.status, latestNoteEntry.note ?? latestNoteEntry.notes, (s) =>
        STATUS_LABELS[s] ? statusText(s) : undefined,
      ).note
    : null;
  const latestStatusNote = latestNoteText ? (
    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
      <p className="text-xs font-semibold text-amber-800">
        {t('orderDetail.shippingPanel.latestStatusNote', { status: statusText(latestNoteEntry!.status) })}
      </p>
      <p className="whitespace-pre-wrap break-words text-sm" dir="auto">{latestNoteText}</p>
    </div>
  ) : null;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-muted transition"
          >
            <ArrowLeft className="w-4 h-4 rtl:-scale-x-100" />
          </button>
          <div>
            <h1 className="text-xl font-semibold tracking-tight font-mono">
              {order.order_number}
            </h1>
            <p className="text-sm text-muted-foreground">
              {order.created_at ? new Date(order.created_at).toLocaleString() : '—'}
            </p>
            {/* Market context (Markets app): market, hostname, locale, FX rate used. */}
            {order.market && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <Badge variant="outline" className="text-xs bg-sky-50 text-sky-700 border-sky-200">
                  {t('orders.market')}: {order.market.name} · {order.market.currency}
                </Badge>
                {order.hostname && <span dir="ltr">{t('orders.marketHostname')}: {order.hostname}</span>}
                {order.locale && <span>{t('orders.marketLocale')}: {order.locale}</span>}
                {order.fx_rate_snapshot != null && (
                  <span dir="ltr">{t('orders.marketFxRate')}: {Number(order.fx_rate_snapshot)}</span>
                )}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <TestOrderBadge isTest={order.is_test} className="text-xs" />
          <DeletedOrderBadge deletedAt={order.deleted_at} className="text-xs" />
          {/* Reverse charge / tax exempt (b2b app M2.5), from the order snapshot. */}
          <OrderTaxExemptBadge reason={order.tax_exempt_reason} className="text-xs" />
          <StatusBadge status={order.status} label={statusText(order.status)} className="text-sm" />
          {/* Order trash (M69): soft delete; disabled with a hint on paid orders. */}
          {!isDeleted && (
            <DeleteOrderButton order={order} token={token} onDeleted={fetchOrder} className="ms-1" />
          )}
        </div>
      </div>

      <DeletedOrderBanner order={order} token={token} onRestored={fetchOrder} />

      {/* Internal staff note (M187), pinned above everything so the packer reads it first. */}
      <OrderInternalNote order={order} token={token} readOnly={isDeleted} onReload={fetchOrder} />

      {/* Ship to (shipping orders): PostNord-ordered rows with copy buttons,
          recipient alert, hitta.se lookup and the customer's checkout note. */}
      {needsShipping && <OrderShippingPanel order={order} billingAddress={kustomBilling} />}
      {/* Orders without shipping: the checkout note still shows on top. */}
      {!needsShipping && order.notes?.trim() && (
        <div className="flex items-start gap-2 rounded-lg border-2 border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
          <MessageSquareText aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-800" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-900">{t('orderDetail.shippingPanel.customerNote')}</p>
            <p className="whitespace-pre-wrap break-words text-base" dir="auto">{order.notes.trim()}</p>
          </div>
        </div>
      )}

      {/* 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column (main) */}
        <div className="lg:col-span-2 space-y-4">
          {/* Production checklist (production app, creator-fulfilled lines only).
              `orderStatus` lets the card refresh itself when the status card
              moves the order (E3), without remounting it. */}
          {productionEnabled && canUpdateStatus && !isDeleted && token && (
            <ProductionChecklist orderId={id} token={token} orderStatus={order.status} onOrderStatusChanged={() => fetchOrder()} />
          )}

          {/* Order items */}
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">{t('orderDetail.orderItems')}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="divide-y">
                {order.items && order.items.length > 0 ? (
                  order.items.map((item) => {
                    // Title chain: custom product's own title → custom product's
                    // base product title → direct product → variant's product
                    // (when the order item references only a variant) → fallback.
                    // Prefer the store's primary locale over English.
                    const title =
                      item.custom_product?.translations?.find((t) => t.locale === primaryLocale)?.title ??
                      item.custom_product?.translations?.[0]?.title ??
                      item.custom_product?.product?.translations?.find((t) => t.locale === primaryLocale)?.title ??
                      item.custom_product?.product?.translations?.[0]?.title ??
                      item.product?.translations?.find((t) => t.locale === primaryLocale)?.title ??
                      item.product?.translations?.[0]?.title ??
                      item.variant?.product?.translations?.find((t) => t.locale === primaryLocale)?.title ??
                      item.variant?.product?.translations?.[0]?.title ??
                      '—';

                    // Image: custom product mockup → base product → variant's product.
                    const imgUrl =
                      item.image_url ??
                      item.custom_product?.mockup_images?.[0]?.url ??
                      item.custom_product?.product?.images?.[0]?.url ??
                      item.product?.images?.[0]?.url ??
                      item.variant?.product?.images?.[0]?.url;

                    // Variant options
                    const variantOpts = item.variant?.options as Record<string, string> | undefined;
                    const variantLabel = variantOpts
                      ? Object.entries(variantOpts).map(([k, v]) => `${k}: ${v}`).join(' · ')
                      : null;

                    const bundleOffer = item.bundle_offer ?? null;
                    const bundleTr =
                      bundleOffer?.translations?.find((tr) => tr.locale === primaryLocale) ??
                      bundleOffer?.translations?.[0];
                    const bundleNameTr =
                      bundleOffer?.bundle?.translations?.find((tr) => tr.locale === primaryLocale) ??
                      bundleOffer?.bundle?.translations?.[0];
                    const unitPrice = Number(item.unit_price ?? 0);
                    const originalUnitPrice =
                      item.original_unit_price != null ? Number(item.original_unit_price) : null;
                    const lineTotal = Number(item.total_price ?? unitPrice * item.quantity);
                    const originalLineTotal =
                      originalUnitPrice !== null ? originalUnitPrice * item.quantity : null;

                    return (
                      <div key={item.id} className="py-4 first:pt-0 space-y-3">
                        <div className="flex items-start gap-3">
                          {/* Image */}
                          {imgUrl ? (
                            <img src={resolveUrl(imgUrl)} alt={title} className="size-24 rounded-lg object-cover border shrink-0" />
                          ) : (
                            <div className="size-24 rounded-lg bg-muted flex items-center justify-center shrink-0">
                              <Package className="size-8 text-muted-foreground" />
                            </div>
                          )}

                          {/* Details */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-base font-semibold leading-snug">{title}</p>
                              {(() => {
                                const itemStatus = effectiveItemStatus(order.status, item.fulfillment_status);
                                return (
                                  <StatusBadge
                                    status={itemStatus}
                                    label={statusText(itemStatus, item)}
                                    className="text-xs shrink-0"
                                  />
                                );
                              })()}
                            </div>

                            {/* Mixed order: this line is a service / digital product. */}
                            {showNoShippingBadge(order, item) && (
                              <Badge variant="secondary" className="mt-1 text-xs">
                                {t('orderDetail.noShippingBadge')}
                              </Badge>
                            )}

                            {/* Variant */}
                            {variantLabel && (
                              <p className="text-sm text-muted-foreground mt-0.5">{variantLabel}</p>
                            )}

                            {/* Bundle badge */}
                            {bundleOffer && (
                              <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-xs font-semibold text-blue-700">
                                <Tag className="w-3 h-3" />
                                <span>
                                  {bundleNameTr?.name ? `${bundleNameTr.name} · ` : ''}
                                  {bundleTr?.title || t('orderDetail.buyQuantity', { count: bundleOffer.quantity })}
                                  {bundleTr?.label ? ` · ${bundleTr.label}` : ''}
                                </span>
                              </div>
                            )}

                            {/* Qty & Price */}
                            <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                              <span>{t('orderDetail.qty', { count: item.quantity })}</span>
                              <span>·</span>
                              <span className="flex items-center gap-1">
                                {t('orderDetail.each', { price: fmtOrder(unitPrice) })}
                                {originalUnitPrice !== null && originalUnitPrice > unitPrice && (
                                  <span className="line-through text-muted-foreground/70 tabular-nums">
                                    {fmtOrder(originalUnitPrice)}
                                  </span>
                                )}
                              </span>
                              <span className="ms-auto flex flex-col items-end">
                                <span className="font-semibold text-foreground text-base">
                                  {fmtOrder(lineTotal)}
                                </span>
                                {originalLineTotal !== null && originalLineTotal > lineTotal && (
                                  <span className="text-xs line-through text-muted-foreground/70 tabular-nums">
                                    {fmtOrder(originalLineTotal)}
                                  </span>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Custom field values (order snapshot; files with original download) */}
                        <GroupedOrderFieldValues
                          values={item.custom_field_values}
                          locale={uiLocale}
                          primaryLocale={primaryLocale}
                          token={token}
                          indentClassName="ms-27"
                        />

                        {/* Design notes */}
                        {item.design_notes && (
                          <p className="ms-27 text-sm text-muted-foreground italic">{t('orderDetail.note')}: {item.design_notes}</p>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <p className="text-center text-sm text-muted-foreground py-8">{t('orderDetail.noItems')}</p>
                )}
              </div>
              <Separator className="my-3" />
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>{t('orderDetail.subtotal')}</span>
                  <span>{fmtOrder(Number(order.subtotal ?? order.total))}</span>
                </div>
                {/* Shown when there is a cost or a chosen method (free pickup still names the method). */}
                {(Number(order.shipping_cost ?? 0) > 0 || order.shipping_method_name) && (
                  <div className="flex justify-between text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      {t('orderDetail.shipping')}
                      {order.shipping_method_name && <span>({order.shipping_method_name})</span>}
                      {order.shipping_method_type === 'PICKUP' && (
                        <Badge variant="secondary" className="h-5 px-1.5 text-xs">{tp('pickup')}</Badge>
                      )}
                    </span>
                    <span>{fmtOrder(Number(order.shipping_cost ?? 0))}</span>
                  </div>
                )}
                {Number(order.discount_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>{t('orderDetail.discount')}</span>
                    <span>-{fmtOrder(Number(order.discount_amount))}</span>
                  </div>
                )}
                {/* Company orders (b2b app) read net-first: net total, then the
                    VAT rows, then the gross labelled "incl. VAT". */}
                {order.customer_type === 'COMPANY' && (
                  <div className="flex justify-between font-medium">
                    <span>{t('orderDetail.netTotal')}</span>
                    <span>{formatAmountIn(deriveNetTotals(order).net_total, order.currency || currency)}</span>
                  </div>
                )}
                {/* Itemised tax lines (one row per rate) in the order's own currency;
                    inclusive orders show what the total already contains. */}
                <OrderTaxLines order={order} currency={order.currency || currency} />
                <Separator />
                <div className="flex justify-between font-semibold text-base pt-1">
                  <span>{order.customer_type === 'COMPANY' && !order.tax_exempt_reason ? t('orderDetail.totalInclVat') : t('orderDetail.total')}</span>
                  {/* Order currency (market orders can differ from the store currency). */}
                  <span>{formatAmountIn(order.total, order.currency || currency)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Designer app (M4.2): proofs, texts, photos and print files of the
              designed lines; renders nothing when the order has no designs. */}
          {token && designerAvailable && (
            <OrderDesignCard
              orderId={id}
              token={token}
              appEnabled={designerEnabled}
              itemTitles={Object.fromEntries(
                (order.items ?? []).map((item) => [
                  item.id,
                  item.product?.translations?.find((tr) => tr.locale === primaryLocale)?.title ??
                    item.product?.translations?.[0]?.title ??
                    item.variant?.product?.translations?.find((tr) => tr.locale === primaryLocale)?.title ??
                    item.variant?.product?.translations?.[0]?.title ??
                    '',
                ]),
              )}
            />
          )}

          {/* Timeline */}
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">{t('orderDetail.timeline')}</CardTitle>
            </CardHeader>
            <CardContent>
              {order.timeline && order.timeline.length > 0 ? (
                <div className="space-y-3">
                  {order.timeline.map((entry, idx) => {
                    const text = timelineEntryText(
                      tTimeline,
                      entry.status,
                      entry.note ?? entry.notes,
                      // Unknown statuses stay undefined (humanized by the helper).
                      (s) => (STATUS_LABELS[s] ? statusText(s) : undefined),
                    );
                    return (
                      <div key={entry.id ?? idx} className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full border ${
                            statusColors[entry.status] ?? 'bg-muted text-muted-foreground border-border'
                          }`}
                        >
                          <OrderStatusIcon status={entry.status} className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold">{text.label}</p>
                          <p className="text-xs text-muted-foreground">
                            {entry.created_at
                              ? new Date(entry.created_at).toLocaleString()
                              : '—'}
                          </p>
                          {/* The note typed with the status update, in its own block. */}
                          {text.note && (
                            <p
                              className="mt-1.5 whitespace-pre-wrap break-words rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
                              dir="auto"
                            >
                              {text.note}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                // Fallback: show created_at as the first event
                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">{t('orderDetail.orderCreated')}</p>
                    <p className="text-xs text-muted-foreground">
                      {order.created_at ? new Date(order.created_at).toLocaleString() : '—'}
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right column (sidebar) */}
        <div className="space-y-4">
          {/* Status — editable only when the order is entirely creator-fulfilled
              and the order is not soft-deleted (API answers 409 ORDER_DELETED). */}
          {isDeleted ? null : canUpdateStatus ? (
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">{t('orderDetail.updateStatus')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <StatusBadge status={order.status} label={statusText(order.status)} className="text-sm" />
                {latestStatusNote}
                {statusError && (
                  <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    {statusError}
                  </div>
                )}
                {/* Order without shipping: one primary action completes it,
                    with the customer email on by default (Shopify "Mark as fulfilled"). */}
                {showMarkFulfilled && (
                  <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {t('orderDetail.markFulfilledHint')}
                    </p>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        className="rounded accent-primary"
                        checked={notifyCustomer}
                        onChange={(e) => setNotifyCustomer(e.target.checked)}
                      />
                      <span className="text-sm font-medium">{t('orderDetail.notifyCustomer')}</span>
                    </label>
                    <Button size="sm" className="w-full" onClick={handleMarkFulfilled} disabled={updatingStatus}>
                      {updatingStatus ? t('orderDetail.updating') : t('orderDetail.markFulfilled')}
                    </Button>
                  </div>
                )}
                <SearchableSelect
                  options={STATUS_OPTIONS}
                  value={nextStatus}
                  onChange={setNextStatus}
                  placeholder={t('orderDetail.selectNewStatus')}
                  searchPlaceholder={t('orderDetail.searchStatuses')}
                />
                <input
                  type="text"
                  placeholder={t('orderDetail.notesOptional')}
                  value={statusNotes}
                  onChange={(e) => setStatusNotes(e.target.value)}
                  className="w-full h-9 px-3 text-sm rounded-md border border-input bg-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <Button
                  size="sm"
                  variant={showMarkFulfilled ? 'outline' : 'default'}
                  className="w-full"
                  onClick={handleStatusUpdate}
                  disabled={!nextStatus || updatingStatus}
                >
                  {updatingStatus ? t('orderDetail.updating') : t('orderDetail.updateStatus')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card className="shadow-none border-blue-100 bg-blue-50/40">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-600" />
                  {t('orderDetail.orderStatus')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <StatusBadge status={order.status} label={statusText(order.status)} className="text-sm" />
                {latestStatusNote}
                <p className="text-sm text-blue-700 leading-relaxed">
                  {hasProviderItems
                    ? t(needsShipping ? 'orderDetail.providerFulfilledNotice' : 'orderDetail.providerFulfilledNoticeNoShipping')
                    : t('orderDetail.notFulfilledNotice')}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Customer: contact, store stats, billing address, language / market. */}
          <OrderCustomerCard
            scope="creator"
            token={token}
            order={order}
            onOrderChanged={fetchOrder}
            onBillingLoaded={setKustomBilling}
            large
          >
            {/* Company snapshot (b2b app); renders nothing for person orders. */}
            <OrderCompanyLines order={order} customer={order.customer} />
            {/* Customer tax exemption (b2b app, D4/L7): active one or the action. */}
            {reverseChargeOn && token && (
              <CustomerTaxExemption
                token={token}
                orderId={id}
                customerId={order.customer_id ?? order.customer?.id ?? null}
                vatNumber={order.vat_validation?.vat_number ?? order.vat_number ?? null}
              />
            )}
          </OrderCustomerCard>

          {/* Why this order carries no VAT (VIES evidence / manual exemption). */}
          <OrderTaxExemptionCard order={order} large />

          {/* Terms acceptance evidence (M190); nothing when the order has none. */}
          <OrderTermsAcceptanceCard order={order} large />

          {/* Reviews app: copyable buyer review links (one per product). */}
          {token && reviewsEnabled && <OrderReviewLinks key={id} orderId={id} token={token} />}

          {/* Billing address of an order without shipping; shipping orders
              show the address in the panel at the top of the page. */}
          {!needsShipping && (
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">{t('orderDetail.billingAddress')}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm space-y-0.5">
              {order.address ? (
                <>
                  {order.address.full_name && <p className="font-medium">{order.address.full_name}</p>}
                  {careOfValue(order.address.care_of) && (
                    <p>{t('orderDetail.careOf', { name: careOfValue(order.address.care_of) })}</p>
                  )}
                  <p>{order.address.street ?? order.address.line1 ?? '—'}</p>
                  {(order.address.line2 || order.address.apartment) && (
                    <p>{order.address.line2 ?? order.address.apartment}</p>
                  )}
                  <p>
                    {order.address.city}
                    {order.address.zip || order.address.postal_code
                      ? `, ${order.address.zip ?? order.address.postal_code}`
                      : ''}
                  </p>
                  {/* Country name in the dashboard UI locale, not the bare code. */}
                  <p>
                    {(() => {
                      const code = order.address.country_code ?? order.address.country;
                      return code ? countryName(code, uiLocale) : '—';
                    })()}
                  </p>
                  {order.address.phone && (
                    <p>
                      <a href={`tel:${order.address.phone}`} dir="ltr" className="inline-block hover:underline">{order.address.phone}</a>
                    </p>
                  )}
                </>
              ) : (
                <p className="text-muted-foreground">{t('orderDetail.noAddress')}</p>
              )}
            </CardContent>
          </Card>
          )}

          {/* Commission / Earnings */}
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">{t('orderDetail.yourEarnings')}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              {isTestOrder(order) ? (
                // Test orders move no real money: the amount is shown muted
                // and labelled, never as income.
                <div className="space-y-2">
                  <TestOrderBadge isTest />
                  <div>
                    <p className="text-muted-foreground">{tTest('earningsAmountLabel')}</p>
                    <p className="text-lg font-semibold text-muted-foreground line-through decoration-1">
                      {fmtOrder(totalEarnings)}
                    </p>
                  </div>
                  <p className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 leading-relaxed text-amber-800">
                    <Info className="mt-0.5 size-3.5 shrink-0" />
                    {tTest('earningsNote')}
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-2xl font-semibold text-emerald-700">
                    {fmtOrder(totalEarnings)}
                  </p>
                  <p className="text-muted-foreground mt-1">
                    {/* Independent stores keep the whole amount; the note names
                        where the money went for the order's payment method. */}
                    {storeType === 'INDEPENDENT'
                      ? order.payment_method === 'KUSTOM'
                        ? t('orderDetail.independentEarningsNoteKustom')
                        : order.payment_method === 'STRIPE'
                          ? t('orderDetail.independentEarningsNote')
                          : t('orderDetail.independentEarningsNoteCollected')
                      : t('orderDetail.creatorCommission')}
                  </p>
                </>
              )}
              <div className="mt-3 space-y-1.5 border-t pt-2">
                {storeType !== 'INDEPENDENT' && vatToSeller > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{tp('vatToSeller')}</span>
                    <span>{fmtOrder(vatToSeller)}</span>
                  </div>
                )}
                {/* Payment status — surfaces refunds and failed payments */}
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{tp('payment')}</span>
                  <Badge
                    variant="outline"
                    className={`text-xs ${
                      order.payment_status === 'paid'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : order.payment_status === 'refunded'
                          ? 'bg-zinc-100 text-zinc-700 border-zinc-200'
                          : order.payment_status === 'failed'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {order.payment_status === 'paid'
                      ? tp('statusPaid')
                      : order.payment_status === 'refunded'
                        ? tp('statusRefunded')
                        : order.payment_status === 'failed'
                          ? tp('statusFailed')
                          : tp('statusAwaiting')}
                  </Badge>
                </div>
                {/* Payout row — marketplace only. Independent stores are paid
                    directly via Stripe, so payout records are never created. */}
                {storeType !== 'INDEPENDENT' &&
                  (() => {
                    const myPayout = Array.isArray(order.payouts) ? order.payouts[0] : null;
                    return (
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">{tp('yourPayout')}</span>
                        {myPayout ? (
                          <Badge variant="outline" className={`text-xs ${PAYOUT_BADGE_CLASS[payoutBadgeKind(myPayout.status)]}`}>
                            {tp(PAYOUT_BADGE_LABEL_KEY[payoutBadgeKind(myPayout.status)])}
                          </Badge>
                        ) : order.payment_method === 'COD' ? (
                          // Cash on delivery: the cash never passes through the
                          // platform, so no payout will ever follow.
                          <Badge variant="outline" className="text-xs bg-sky-50 text-sky-700 border-sky-200">
                            {tp('statusOutsidePlatform')}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-xs bg-zinc-100 text-zinc-600 border-zinc-200">
                            {order.payment_status === 'paid'
                              ? tp('statusPending')
                              : order.payment_status === 'refunded'
                                ? tp('statusRefunded')
                                : tp('statusAwaiting')}
                          </Badge>
                        )}
                      </div>
                    );
                  })()}
                {/* Kustom orders: order id, capture state, manual capture / refund. */}
                {order.payment_method === 'KUSTOM' && token && (
                  <div className="border-t pt-2 mt-2">
                    <KustomPaymentPanel
                      orderId={id}
                      order={order}
                      token={token}
                      onRefresh={fetchOrder}
                      showProvider
                      currency={order.currency}
                    />
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Invoices app: documents of this order, manual issue and credit notes.
              Last in the sidebar: shipping comes first for the packer. */}
          {token && (
            <OrderInvoiceCard orderId={id} token={token} appEnabled={invoicesEnabled} />
          )}
        </div>
      </div>
    </div>
  );
}
