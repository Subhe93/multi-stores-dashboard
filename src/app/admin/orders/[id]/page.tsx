'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { careOfValue, isRecipientDifferent } from '@/lib/orderRecipient';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ArrowLeft, Package, ExternalLink } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { PAYOUT_BADGE_CLASS, PAYOUT_BADGE_LABEL_KEY, payoutBadgeKind } from '@/lib/payoutStatus';
import { api, API_ORIGIN } from '@/lib/api';
import { useCurrency } from '@/lib/useCurrency';
import { OrderTaxLines } from '@/components/common/OrderTaxLines';
import { OrderCompanyLines } from '@/components/common/OrderCompanyLines';
import { OrderCustomerCard } from '@/components/orders/OrderCustomerCard';
import { OrderTermsAcceptanceCard } from '@/components/orders/OrderTermsAcceptanceCard';
import type { OrderTermsAcceptanceFields } from '@/lib/termsAcceptance';
import { KustomPaymentPanel, type KustomOrderFields } from '@/components/common/KustomPaymentPanel';
import { deriveNetTotals, formatAmountIn, type TaxLine, type TaxPricingMode } from '@/lib/taxRate';
import type { CustomerB2bDefaults, OrderB2bSnapshot, OrderTaxExemptionFields } from '@/lib/b2b';
import { OrderTaxExemptBadge, OrderTaxExemptionCard } from '@/components/common/OrderTaxExemptionCard';
import { OrderInvoiceCard } from '@/components/invoices/OrderInvoiceCard';
import { GroupedOrderFieldValues } from '@/components/apps/personalization/GroupedOrderFieldValues';
import type { OrderFieldValueRow } from '@/lib/customFields';
import { timelineEntryText } from '@/lib/orderTimeline';
import { OrderStatusIcon } from '@/lib/orderStatusIcon';
import { countryName } from '@/lib/taxCountries';
import { TestOrderBadge } from '@/components/orders/TestOrderBadge';
import { DeletedOrderBadge } from '@/components/orders/DeletedOrderBadge';
import { OrderInternalNote } from '@/components/orders/OrderInternalNote';
import { DeleteOrderButton, DeletedOrderBanner, TestFlagButton } from '@/components/orders/OrderTrashControls';
import Link from 'next/link';
import {
  fulfilNotificationBody,
  orderRequiresShipping,
  orderStatusLabel,
  showNoShippingBadge,
  withoutShippedOption,
  type ShippingFlagSource,
} from '@/lib/requiresShipping';

// Shapes below cover only the fields this page reads from GET /orders/:id.
interface LocalizedTitle { locale: string; title: string }
interface ImageRef { url: string }

interface OrderItem {
  id: string;
  quantity: number;
  unit_price: number | string;
  total_price: number | string;
  fulfiller_type?: string | null;
  fulfillment_status?: string | null;
  // Snapshot at purchase time; false = the line needs no shipping.
  requires_shipping?: boolean | null;
  image_url?: string | null;
  design_notes?: string | null;
  variant?: { options?: Record<string, string> | null } | null;
  product?: { translations?: LocalizedTitle[]; images?: ImageRef[] } | null;
  custom_product?: {
    translations?: LocalizedTitle[];
    mockup_images?: ImageRef[];
    product?: { images?: ImageRef[] } | null;
  } | null;
  // Snapshot rows (M4.0): labels survive renames and deleted fields.
  custom_field_values?: OrderFieldValueRow[];
}

interface Payout {
  id: string;
  recipient_type: string;
  amount: number | string;
  status: string;
  error?: string | null;
}

interface TimelineEntry {
  id: string;
  status: string;
  created_at: string;
  note?: string | null;
}

// OrderB2bSnapshot: the five company columns written by the b2b app;
// OrderTaxExemptionFields: reverse charge / exemption snapshot (M2.5).
interface AdminOrder extends KustomOrderFields, OrderB2bSnapshot, OrderTaxExemptionFields, OrderTermsAcceptanceFields {
  // M175: who bought this order (Kustom billing name); null without one.
  buyer_name?: string | null;
  // Internal staff note (M187): never shown to the customer.
  internal_note?: string | null;
  internal_note_updated_at?: string | null;
  internal_note_updated_by?: string | null;
  id: string;
  order_number: string;
  status: string;
  // Stripe test key / pre-live owner checkout (absent = false).
  is_test?: boolean | null;
  // Order trash (M69): set while the order is soft-deleted.
  deleted_at?: string | null;
  // Money movement read by the deletable pre-check (API is the authority).
  stripe_charge_id?: string | null;
  created_at: string;
  currency?: string | null;
  // Customer's storefront locale; second choice for personalization labels.
  locale?: string | null;
  subtotal: number | string;
  shipping_cost: number | string;
  discount_amount?: number | string | null;
  total: number | string;
  shipping_method_name?: string | null;
  shipping_method_type?: string | null;
  // False when no line required shipping at purchase time (service / digital).
  requires_shipping?: boolean | null;
  // Tax fields consumed by OrderTaxLines.
  tax_lines?: TaxLine[] | null;
  tax_rate_bp?: number | null;
  tax_amount?: number | string | null;
  shipping_tax_amount?: number | string | null;
  tax_pricing_mode?: TaxPricingMode | null;
  // Payment details.
  card_brand?: string | null;
  card_last4?: string | null;
  paid_at?: string | null;
  payment_failure_message?: string | null;
  receipt_url?: string | null;
  customer_id?: string | null;
  market?: { name: string } | null;
  customer?: ({
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    // Account email / status from the user row.
    user?: { email?: string | null; status?: string | null } | null;
  } & CustomerB2bDefaults) | null;
  address?: {
    phone?: string | null;
    full_name?: string | null;
    care_of?: string | null;
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    postal_code?: string | null;
    country_code?: string | null;
    country?: string | null;
  } | null;
  commission?: {
    provider_amount: number | string;
    platform_amount: number | string;
    creator_amount: number | string;
    /** Marketplace VAT kept by the platform as seller (null on older orders). */
    vat_amount?: number | string | null;
  } | null;
  items?: OrderItem[];
  payouts?: Payout[];
  timeline?: TimelineEntry[];
}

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

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  MANUFACTURING: 'Manufacturing',
  QUALITY_CHECK: 'Quality Check',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
  // Invoices app timeline rows (labels come from admin.orderStatus_*).
  INVOICE_ISSUED: 'Invoice issued',
  CREDIT_NOTE_ISSUED: 'Credit note issued',
};

const statusFlow = ['PENDING', 'CONFIRMED', 'PROCESSING', 'MANUFACTURING', 'QUALITY_CHECK', 'SHIPPED', 'DELIVERED'];

// FulfillmentStatus is a smaller enum; map onto statusFlow so we can compare progress.
const FULFILLMENT_TO_FLOW: Record<string, string> = {
  PENDING:       'PENDING',
  PROCESSING:    'PROCESSING',
  MANUFACTURING: 'MANUFACTURING',
  QUALITY_CHECK: 'QUALITY_CHECK',
  SHIPPED:       'SHIPPED',
  DELIVERED:     'DELIVERED',
};

// If the order has advanced past the item's recorded fulfillment_status (legacy orders
// from before the API cascade fix), display the order status instead.
function effectiveItemStatus(orderStatus: string, itemStatus?: string | null): string {
  if (['CANCELLED', 'REFUNDED', 'RETURNED'].includes(orderStatus)) return orderStatus;
  if (!itemStatus) return orderStatus;
  const orderIdx = statusFlow.indexOf(orderStatus);
  const mapped = FULFILLMENT_TO_FLOW[itemStatus] ?? itemStatus;
  const itemIdx = statusFlow.indexOf(mapped);
  if (orderIdx === -1 || itemIdx === -1) return itemStatus;
  return orderIdx > itemIdx ? orderStatus : itemStatus;
}

// Map a backend payment_status string to a localized label + badge style.
function paymentStatusInfo(
  status: string | null | undefined,
  tp: (k: string) => string,
): { label: string; cls: string } {
  switch (status) {
    case 'paid':
      return { label: tp('statusPaid'), cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'failed':
      return { label: tp('statusFailed'), cls: 'bg-red-50 text-red-700 border-red-200' };
    case 'awaiting_payment':
      return { label: tp('statusAwaiting'), cls: 'bg-amber-50 text-amber-700 border-amber-200' };
    default:
      return { label: tp('statusPending'), cls: 'bg-zinc-100 text-zinc-600 border-zinc-200' };
  }
}

export default function OrderDetailPage() {
  const t = useTranslations('admin');
  const tp = useTranslations('payments');
  const tTimeline = useTranslations('orderTimeline');
  // Company wording is shared with the creator order page (b2b app).
  const tb = useTranslations('creator.orderDetail');
  const uiLocale = useLocale();
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const { fmt, currency } = useCurrency();

  const baseStatusLabel = (status: string) =>
    STATUS_LABELS[status] ? t(`orderStatus_${status}` as Parameters<typeof t>[0]) : status;
  const [order, setOrder] = useState<AdminOrder | null>(null);
  // DELIVERED reads "Fulfilled" on an order (or line) that needs no shipping.
  const statusLabel = (status: string, source: ShippingFlagSource | null = order) =>
    orderStatusLabel(status, source, baseStatusLabel, tb('statusFulfilled'));
  const [loading, setLoading] = useState(true);

  const fetchOrder = () => {
    if (!token || !id) return;
    api<AdminOrder>(`/orders/${id}`, { token })
      .then(setOrder)
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchOrder(); }, [token, id]);

  const [verifying, setVerifying] = useState(false);
  const handleVerifyPayment = async () => {
    if (!token || verifying) return;
    setVerifying(true);
    try {
      await api(`/payments/admin/orders/${id}/reconcile`, { method: 'POST', token });
      fetchOrder();
    } catch (err) {
      console.error(err);
    } finally {
      setVerifying(false);
    }
  };

  // "Fulfilled" on an order that needs no shipping: customer email on or off
  // (Shopify "Send a notification to the customer").
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const handleStatusUpdate = async (status: string) => {
    if (!token) return;
    await api(`/orders/${id}/status`, {
      method: 'PUT', token,
      body: JSON.stringify({
        status,
        note: `Status changed to ${status} by admin`,
        ...(status === 'DELIVERED' && !orderRequiresShipping(order) ? fulfilNotificationBody(notifyCustomer) : {}),
      }),
    });
    setNotifyCustomer(true);
    fetchOrder();
  };

  if (loading) return <div className="flex justify-center py-12"><div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" /></div>;
  if (!order) return <p className="text-center py-12 text-muted-foreground">{t('orderNotFound')}</p>;

  const currentIdx = statusFlow.indexOf(order.status);
  // Soft-deleted order: banner with Restore; status actions hidden.
  const isDeleted = !!order.deleted_at;
  // Service / digital order: no SHIPPED step, no shipping row, billing address.
  const needsShipping = orderRequiresShipping(order);
  const nextStatuses = withoutShippedOption(
    statusFlow.slice(currentIdx + 1).map((s) => ({ value: s, label: statusLabel(s) })),
    order,
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/admin/orders" className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-muted transition">
            <ArrowLeft className="w-4 h-4 rtl:-scale-x-100" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold tracking-tight font-mono">{order.order_number}</h1>
            <p className="text-sm text-muted-foreground">{new Date(order.created_at).toLocaleString()}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <TestOrderBadge isTest={order.is_test} className="text-xs" />
          {/* Admin only (M69): flag manual test purchases / undo it. */}
          <TestFlagButton order={order} token={token} onChanged={fetchOrder} />
          <DeletedOrderBadge deletedAt={order.deleted_at} className="text-xs" />
          <OrderTaxExemptBadge reason={order.tax_exempt_reason} className="text-xs" />
          <Badge variant="outline" className={`text-xs font-semibold ${statusColors[order.status] || ''}`}>{statusLabel(order.status)}</Badge>
          {/* Order trash (M69): soft delete; disabled with a hint on paid orders. */}
          {!isDeleted && (
            <DeleteOrderButton order={order} token={token} onDeleted={fetchOrder} className="ms-1" />
          )}
        </div>
      </div>

      <DeletedOrderBanner order={order} token={token} onRestored={fetchOrder} />

      {/* Internal staff note (M187), pinned at the top for whoever ships. */}
      <OrderInternalNote order={order} token={token} readOnly={isDeleted} onReload={fetchOrder} />

      {/* Status actions (hidden on a soft-deleted order: API answers 409 ORDER_DELETED) */}
      {!isDeleted && !['DELIVERED', 'CANCELLED', 'REFUNDED'].includes(order.status) && (
        <Card className="shadow-none">
          <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('updateStatus')}</CardTitle></CardHeader>
          <CardContent className="flex gap-2 flex-wrap">
            {nextStatuses.map(({ value: s, label }) => (
              <Button key={s} variant="outline" size="sm" className="text-xs" onClick={() => handleStatusUpdate(s)}>{label}</Button>
            ))}
            <Separator orientation="vertical" className="h-7" />
            <Button variant="outline" size="sm" className="text-xs text-red-600" onClick={() => handleStatusUpdate('CANCELLED')}>{t('cancel')}</Button>
            {/* Order without shipping: the "Fulfilled" button sends the customer email unless unticked. */}
            {!needsShipping && nextStatuses.some((s) => s.value === 'DELIVERED') && (
              <label className="flex w-full items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded accent-primary"
                  checked={notifyCustomer}
                  onChange={(e) => setNotifyCustomer(e.target.checked)}
                />
                <span className="text-xs font-medium">{tb('notifyCustomer')}</span>
              </label>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-3 gap-4">
        {/* Order Summary */}
        <Card className="shadow-none col-span-2">
          <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('items')}</CardTitle></CardHeader>
          <CardContent>
            <div className="divide-y">
              {order.items?.map((item) => {
                const title =
                  item.custom_product?.translations?.find((tr) => tr.locale === 'en')?.title ??
                  item.custom_product?.translations?.[0]?.title ??
                  item.product?.translations?.find((tr) => tr.locale === 'en')?.title ??
                  item.product?.translations?.[0]?.title ?? '—';
                const imgUrl =
                  item.image_url ??
                  item.custom_product?.mockup_images?.[0]?.url ??
                  item.custom_product?.product?.images?.[0]?.url ??
                  item.product?.images?.[0]?.url;
                const variantOpts = item.variant?.options as Record<string, string> | undefined;
                const variantLabel = variantOpts
                  ? Object.entries(variantOpts).map(([k, v]) => `${k}: ${v}`).join(' · ')
                  : null;

                return (
                  <div key={item.id} className="py-3 space-y-2">
                    <div className="flex items-start gap-3">
                      {imgUrl ? (
                        <img src={resolveUrl(imgUrl)} alt={title} className="w-14 h-14 rounded-lg object-cover border shrink-0" />
                      ) : (
                        <div className="w-14 h-14 rounded-lg bg-muted flex items-center justify-center shrink-0">
                          <Package className="w-5 h-5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium leading-snug">{title}</p>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {(() => {
                              const itemStatus = effectiveItemStatus(order.status, item.fulfillment_status);
                              return (
                                <Badge variant="outline" className={`text-[11px] font-semibold ${statusColors[itemStatus] || 'bg-zinc-100 text-zinc-600'}`}>
                                  {statusLabel(itemStatus, item)}
                                </Badge>
                              );
                            })()}
                            {/* Mixed order: this line is a service / digital product. */}
                            {showNoShippingBadge(order, item) && (
                              <Badge variant="secondary" className="text-[11px]">{tb('noShippingBadge')}</Badge>
                            )}
                            <Badge variant="outline" className="text-[11px]">{item.fulfiller_type}</Badge>
                          </div>
                        </div>
                        {variantLabel && <p className="text-xs text-muted-foreground mt-0.5">{variantLabel}</p>}
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                          <span>{t('qtyLabel', { qty: item.quantity })}</span>
                          <span>·</span>
                          <span>{t('eachPrice', { price: fmt(Number(item.unit_price)) })}</span>
                          <span className="ms-auto font-semibold text-foreground text-sm">
                            {fmt(Number(item.total_price))}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Custom field values (order snapshot; files with original download) */}
                    <GroupedOrderFieldValues
                      values={item.custom_field_values}
                      locale={uiLocale}
                      primaryLocale={order.locale || 'en'}
                      token={token}
                    />

                    {item.design_notes && (
                      <p className="ms-17 text-xs text-muted-foreground italic">{t('noteLabel', { note: item.design_notes })}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <Separator className="my-3" />
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-xs"><span className="text-muted-foreground">{t('subtotal')}</span><span>{fmt(Number(order.subtotal))}</span></div>
              {/* Shipping line names the chosen method; pickup orders get a small badge.
                  An order that needs no shipping has no shipping row at all. */}
              {needsShipping && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground inline-flex items-center gap-1.5">
                    {t('shipping')}
                    {order.shipping_method_name && <span>({order.shipping_method_name})</span>}
                    {order.shipping_method_type === 'PICKUP' && (
                      <Badge variant="secondary" className="h-4 px-1.5 text-[11px]">{tp('pickup')}</Badge>
                    )}
                  </span>
                  <span>{fmt(Number(order.shipping_cost))}</span>
                </div>
              )}
              {Number(order.discount_amount) > 0 && <div className="flex justify-between text-xs text-emerald-600"><span>{t('discount')}</span><span>-{fmt(Number(order.discount_amount))}</span></div>}
              {/* Company orders (b2b app): net total before the VAT rows, gross labelled "incl. VAT". */}
              {order.customer_type === 'COMPANY' && (
                <div className="flex justify-between text-xs font-medium"><span>{tb('netTotal')}</span><span>{formatAmountIn(deriveNetTotals(order).net_total, order.currency || currency)}</span></div>
              )}
              {/* Itemised tax lines (one row per rate) in the order's own currency;
                  inclusive orders show what the total already contains. */}
              <OrderTaxLines order={order} currency={order.currency || currency} rowClassName="text-xs" />
              <Separator />
              <div className="flex justify-between font-semibold"><span>{order.customer_type === 'COMPANY' && !order.tax_exempt_reason ? tb('totalInclVat') : t('total')}</span><span>{formatAmountIn(order.total, order.currency || currency)}</span></div>
            </div>
          </CardContent>
        </Card>

        {/* Side info */}
        <div className="space-y-4">
          {/* Customer: contact, stats (admin customer detail), billing, language / market. */}
          <OrderCustomerCard scope="admin" token={token} order={order} onOrderChanged={fetchOrder}>
            {/* Company snapshot (b2b app); renders nothing for person orders. */}
            <OrderCompanyLines order={order} customer={order.customer} />
          </OrderCustomerCard>

          {/* Read-only reverse-charge / exemption evidence (b2b app M2.5). */}
          <OrderTaxExemptionCard order={order} />

          {/* Terms acceptance evidence (M190); nothing when the order has none. */}
          <OrderTermsAcceptanceCard order={order} />

          {/* Invoices app (read-only): renders only when the order has documents. */}
          {token && <OrderInvoiceCard orderId={id} token={token} readOnly />}

          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{needsShipping ? t('shippingAddress') : tb('billingAddress')}</CardTitle></CardHeader>
            <CardContent className="text-xs space-y-0.5">
              <p className="font-medium">{order.address?.full_name}</p>
              {careOfValue(order.address?.care_of) && (
                <p>{tb('careOf', { name: careOfValue(order.address?.care_of) })}</p>
              )}
              <p>{order.address?.line1}</p>
              {order.address?.line2 && <p>{order.address.line2}</p>}
              <p>{[order.address?.city, order.address?.postal_code].filter(Boolean).join(', ')}</p>
              {/* Country name in the dashboard UI locale, not the bare code. */}
              {(order.address?.country_code ?? order.address?.country) && (
                <p>{countryName((order.address?.country_code ?? order.address?.country) as string, uiLocale)}</p>
              )}
              {order.address?.phone && (
                <p><a href={`tel:${order.address.phone}`} dir="ltr" className="inline-block hover:underline">{order.address.phone}</a></p>
              )}
              {isRecipientDifferent({
                needsShipping,
                recipientName: order.address?.full_name,
                buyerName: order.buyer_name,
                buyerFirstName: order.customer?.first_name,
                buyerLastName: order.customer?.last_name,
                buyerEmail: order.customer?.user?.email,
                companyName: order.company_name,
              }) && (
                <Badge variant="outline" className="mt-1.5 text-[11px] bg-amber-50 text-amber-700 border-amber-200">
                  {tb('recipientOtherPerson')}
                </Badge>
              )}
            </CardContent>
          </Card>

          {order.commission && (
            <Card className="shadow-none">
              <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('commissionSplit')}</CardTitle></CardHeader>
              <CardContent className="text-xs space-y-1">
                <div className="flex justify-between"><span className="text-muted-foreground">{t('provider')}</span><span>{fmt(Number(order.commission.provider_amount))}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{t('platform')}</span><span className="font-medium">{fmt(Number(order.commission.platform_amount))}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{t('creator')}</span><span>{fmt(Number(order.commission.creator_amount))}</span></div>
                {Number(order.commission.vat_amount ?? 0) > 0 && (
                  <div className="flex justify-between"><span className="text-muted-foreground">{tp('vatToSeller')}</span><span>{fmt(Number(order.commission.vat_amount))}</span></div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Payment details */}
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold">{tp('payment')}</CardTitle>
                {(() => {
                  const info = paymentStatusInfo(order.payment_status, tp);
                  return <Badge variant="outline" className={`text-[11px] font-semibold ${info.cls}`}>{info.label}</Badge>;
                })()}
              </div>
            </CardHeader>
            <CardContent className="text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{tp('payment')}</span>
                {order.payment_method === 'KUSTOM' ? (
                  <span>{tp('kustomProvider')}</span>
                ) : (
                  <span className="uppercase">{order.payment_method}</span>
                )}
              </div>
              {order.card_brand && (
                <div className="flex justify-between"><span className="text-muted-foreground">{tp('card')}</span><span className="capitalize">{order.card_brand} •••• {order.card_last4}</span></div>
              )}
              {order.paid_at && (
                <div className="flex justify-between"><span className="text-muted-foreground">{tp('paidAt')}</span><span>{new Date(order.paid_at).toLocaleString()}</span></div>
              )}
              {order.payment_failure_message && (
                <div className="text-red-600">{tp('failureReason')}: {order.payment_failure_message}</div>
              )}
              {order.receipt_url && (
                <a href={order.receipt_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline pt-1">
                  {tp('viewReceipt')} <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {/* Kustom orders: order id, capture state, manual capture / refund. */}
              {order.payment_method === 'KUSTOM' && token && (
                <div className="border-t pt-2 mt-2">
                  <KustomPaymentPanel orderId={id} order={order} token={token} onRefresh={fetchOrder} currency={order.currency} />
                </div>
              )}
              {order.payment_method === 'STRIPE' &&
                (order.payment_status !== 'paid' ||
                  order.payouts?.some((p) => p.status !== 'paid')) && (
                  <Button variant="outline" size="sm" className="w-full mt-2 text-xs" onClick={handleVerifyPayment} disabled={verifying}>
                    {verifying ? '…' : tp('verifyPayment')}
                  </Button>
                )}
            </CardContent>
          </Card>

          {/* Payouts ledger */}
          {(order.payouts?.length ?? 0) > 0 && (
            <Card className="shadow-none">
              <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{tp('payouts')}</CardTitle></CardHeader>
              <CardContent className="text-xs space-y-2">
                {order.payouts?.map((p) => (
                  <div key={p.id} className="space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{p.recipient_type === 'PROVIDER' ? tp('provider') : tp('creator')}</span>
                      <span className="flex items-center gap-2">
                        <span className="font-medium">{fmt(Number(p.amount))}</span>
                        <Badge variant="outline" className={`text-[11px] ${PAYOUT_BADGE_CLASS[payoutBadgeKind(p.status)]}`}>
                          {tp(PAYOUT_BADGE_LABEL_KEY[payoutBadgeKind(p.status)])}
                        </Badge>
                      </span>
                    </div>
                    {p.status !== 'paid' && p.error && (
                      <p className="text-[11px] text-red-600 leading-snug">{p.error}</p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Timeline */}
      <Card className="shadow-none">
        <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('timeline')}</CardTitle></CardHeader>
        <CardContent>
          {(order.timeline?.length ?? 0) > 0 ? (
            <div className="space-y-3">
              {order.timeline?.map((entry) => {
                const text = timelineEntryText(tTimeline, entry.status, entry.note, statusLabel);
                return (
                  <div key={entry.id} className="flex items-start gap-3">
                    <OrderStatusIcon status={entry.status} className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-medium">{text.label}</p>
                      <p className="text-[11px] text-muted-foreground">{new Date(entry.created_at).toLocaleString()}{text.note && ` — ${text.note}`}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-4 text-center">{t('noTimelineEntries')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
