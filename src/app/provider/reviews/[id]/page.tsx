'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Check, X, Loader2, Package, FileImage } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, API_ORIGIN } from '@/lib/api';
import { richHtmlForDashboard } from '@/lib/richHtmlPreview';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useCurrency } from '@/lib/useCurrency';
import { useTranslations } from 'next-intl';
import { customProductStatusKey, providerErrorKey } from '@/lib/providerReviews';

const API_BASE = API_ORIGIN;
function resolveUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('http')) return url;
  return `${API_BASE}${url}`;
}

type BundleDiscountType = 'ITEM' | 'PERCENTAGE' | 'FIXED';

interface BundleOfferData {
  id: string;
  quantity: number;
  discount_type: BundleDiscountType;
  discount_value: number | string;
  external_ref?: string | null;
  translations: { locale: string; title: string; label?: string | null; sticker_text?: string | null }[];
}

interface AttachedBundle {
  bundle_id: string;
  bundle: {
    id: string;
    status: 'ACTIVE' | 'DISABLED';
    translations: { locale: string; name: string }[];
    offers: BundleOfferData[];
  };
}

interface CustomProductDetail {
  id: string;
  status: string;
  pricing_type: string;
  final_price: number;
  margin_amount: number | null;
  submitted_at: string | null;
  product: {
    id: string;
    base_price: number;
    translations: { locale: string; title: string }[];
    images: { url: string }[];
  };
  creator: { display_name: string };
  translations: { locale: string; title: string; description?: string }[];
  mockup_images: { url: string; sort_order: number }[];
  field_values: {
    custom_field_id: string;
    value?: string;
    file_url?: string;
    custom_field?: { name: string; type: string; translations?: { locale: string; label: string }[] };
  }[];
  selected_variants: {
    variant_id: string;
    custom_price: number | null;
    variant: { options: Record<string, string> };
  }[];
  bundles?: AttachedBundle[];
  // Content languages of the selling store (absent on older API builds).
  store_language?: { primary_locale: string; secondary_locales: string[] };
}

export default function ReviewDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  const router = useRouter();
  const { fmt } = useCurrency();
  const t = useTranslations('provider');
  const tc = useTranslations('common');
  const tErrors = useTranslations('errors');
  const tStatus = useTranslations('creator.editCustomProduct');
  // Friendly text of a failed request: a translated API code, else the
  // page's own fallback. Raw API text is never shown.
  const describeError = (err: unknown, fallback: string): string => {
    const key = providerErrorKey(err, (code) => tErrors.has(code));
    return key ? tErrors(key) : fallback;
  };
  const statusLabel = (status: string): string => {
    const key = customProductStatusKey(status);
    return key ? tStatus(key) : status;
  };

  const [item, setItem] = useState<CustomProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!token || !id) return;
    setLoading(true);
    api<CustomProductDetail>(`/custom-products/${id}`, { token })
      .then(setItem)
      .catch((err) => setError(describeError(err, t('failedToLoad'))))
      .finally(() => setLoading(false));
  }, [token, id]);

  const handleApprove = async () => {
    if (!token || !id) return;
    setActionLoading(true);
    setError('');
    try {
      await api(`/custom-products/${id}/approve`, { method: 'POST', token });
      setSuccess(t('approvedSuccessfully'));
      setTimeout(() => router.push('/provider/reviews'), 1000);
    } catch (err) {
      setError(describeError(err, t('failedToApprove')));
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!token || !id || !rejectReason.trim()) return;
    setActionLoading(true);
    setError('');
    try {
      await api(`/custom-products/${id}/reject`, {
        method: 'POST',
        token,
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      setShowRejectDialog(false);
      setSuccess(t('rejectedWithFeedback'));
      setTimeout(() => router.push('/provider/reviews'), 1000);
    } catch (err) {
      setError(describeError(err, t('failedToReject')));
    } finally {
      setActionLoading(false);
    }
  };

  // Texts are shown in the selling store's primary content language.
  const primaryLocale = item?.store_language?.primary_locale || 'en';
  // Primary locale first, then English, then whatever exists.
  const pick = <T extends { locale: string }>(rows: T[] | undefined): T | undefined =>
    rows?.find((tr) => tr.locale === primaryLocale) || rows?.find((tr) => tr.locale === 'en') || rows?.[0];

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  if (!item) return <p className="text-center py-12 text-muted-foreground text-sm">{error || t('customProductNotFound')}</p>;

  const formatDiscount = (offer: BundleOfferData): string => {
    const v = Number(offer.discount_value);
    switch (offer.discount_type) {
      case 'PERCENTAGE':
        return t('discountPercentOff', { value: v });
      case 'FIXED':
        return t('discountAmountOff', { amount: fmt(v) });
      case 'ITEM':
        return t('discountItemsFree', { value: v });
    }
  };

  const computedTotals = (offer: BundleOfferData) => {
    const unit = Number(item.final_price) || Number(item.product.base_price) || 0;
    const v = Number(offer.discount_value);
    let original = unit * offer.quantity;
    let final = original;
    if (offer.discount_type === 'PERCENTAGE') {
      final = original * (1 - v / 100);
    } else if (offer.discount_type === 'FIXED') {
      final = Math.max(0, original - v);
    } else if (offer.discount_type === 'ITEM') {
      // Customer pays for `quantity` units, gets `v` extra free.
      original = unit * (offer.quantity + v);
      final = unit * offer.quantity;
    }
    return { original, final };
  };

  const title = pick(item.translations)?.title || t('untitled');
  const description = pick(item.translations)?.description;
  const baseTitle = pick(item.product.translations)?.title;

  const isPending = item.status === 'PENDING_REVIEW';

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon-sm" onClick={() => router.push('/provider/reviews')}>
          <ArrowLeft className="size-4 rtl:-scale-x-100" />
        </Button>
        <div className="flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {t('byCreatorAndBase', { name: item.creator.display_name, base: baseTitle || '—' })}
          </p>
        </div>
        <Badge variant="outline" className="text-xs">{statusLabel(item.status)}</Badge>
      </div>

      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {success}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: Mockup images + details */}
        <div className="lg:col-span-2 space-y-4">
          {/* Mockup images */}
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('mockupImages')}</CardTitle>
            </CardHeader>
            <CardContent>
              {item.mockup_images.length === 0 ? (
                <div className="flex items-center justify-center py-8 text-zinc-400">
                  <Package className="w-10 h-10" />
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {item.mockup_images.map((img, i) => (
                    <a
                      key={i}
                      href={resolveUrl(img.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="block aspect-square rounded-lg overflow-hidden border bg-zinc-50 hover:opacity-90 transition"
                    >
                      <img src={resolveUrl(img.url)} alt={t('mockupAlt', { index: i + 1 })} className="w-full h-full object-cover" />
                    </a>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Description (rich text from Tiptap editor) */}
          {description && (
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">{tc('description')}</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="prose prose-sm max-w-none text-muted-foreground rte-content"
                  dangerouslySetInnerHTML={{ __html: richHtmlForDashboard(description, (path) => `${API_ORIGIN}${path}`) }}
                />
              </CardContent>
            </Card>
          )}

          {/* Custom field values from creator */}
          {item.field_values.length > 0 && (
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">{t('creatorFilledFields')}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {item.field_values.map((fv) => {
                    const label = fv.custom_field?.translations?.find((tr) => tr.locale === 'en')?.label
                      || fv.custom_field?.translations?.[0]?.label
                      || fv.custom_field?.name
                      || fv.custom_field_id;
                    const isImage = fv.custom_field?.type === 'IMAGE' || fv.custom_field?.type === 'MULTI_IMAGE';
                    return (
                      <div key={fv.custom_field_id} className="space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">{label}</p>
                        {fv.file_url ? (
                          isImage ? (
                            <a href={fv.file_url} target="_blank" rel="noreferrer" className="block">
                              <img
                                src={fv.file_url}
                                alt={label}
                                className="max-w-xs rounded-md border"
                              />
                            </a>
                          ) : (
                            <a
                              href={fv.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 px-3 py-2 rounded-md border bg-zinc-50 text-xs hover:bg-zinc-100 transition"
                            >
                              <FileImage className="w-3.5 h-3.5" />
                              {fv.file_url.split('/').pop() || t('file')}
                            </a>
                          )
                        ) : (
                          <p className="text-sm">{fv.value || '—'}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: Pricing + actions */}
        <div className="space-y-4">
          {/* Pricing */}
          <Card className="shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{t('pricing')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('strategy')}</span>
                <span className="font-medium">{item.pricing_type}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('yourBasePrice')}</span>
                <span>{fmt(item.product.base_price)}</span>
              </div>
              {item.pricing_type === 'SINGLE' && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('finalPrice')}</span>
                  <span className="font-semibold">{fmt(item.final_price)}</span>
                </div>
              )}
              {item.pricing_type === 'MARGIN' && item.margin_amount != null && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t('margin')}</span>
                  <span className="font-semibold">+{fmt(item.margin_amount)}</span>
                </div>
              )}
              {item.pricing_type === 'PER_VARIANT' && (
                <div className="space-y-1 pt-1 border-t mt-2">
                  {item.selected_variants.map((sv) => (
                    <div key={sv.variant_id} className="flex justify-between text-xs">
                      <span className="text-muted-foreground">
                        {Object.entries(sv.variant.options || {}).map(([k, v]) => `${k}: ${v}`).join(' / ')}
                      </span>
                      <span>{sv.custom_price != null ? fmt(sv.custom_price) : '—'}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Attached Bundles */}
          {item.bundles && item.bundles.length > 0 && (
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  {t('bundles')}{' '}
                  <span className="font-normal text-muted-foreground">
                    ({item.bundles.length})
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {item.bundles.map((b) => {
                  const name =
                    b.bundle.translations.find((tr) => tr.locale === primaryLocale)?.name ||
                    b.bundle.translations[0]?.name ||
                    t('untitledBundle');
                  return (
                    <div key={b.bundle_id} className="rounded-lg border p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-sm font-medium">{name}</span>
                        {b.bundle.status === 'DISABLED' && (
                          <Badge
                            variant="outline"
                            className="border-amber-200 bg-amber-50 text-[10px] text-amber-700"
                          >
                            {t('disabled')}
                          </Badge>
                        )}
                      </div>
                      <ul className="space-y-1.5">
                        {b.bundle.offers.map((offer) => {
                          const offerTr =
                            offer.translations.find((tr) => tr.locale === primaryLocale) ||
                            offer.translations[0];
                          const totals = computedTotals(offer);
                          return (
                            <li
                              key={offer.id}
                              className="flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">
                                  {offerTr?.title || t('offerQty', { quantity: offer.quantity })}
                                </p>
                                <p className="text-muted-foreground">
                                  {t('qtyAndDiscount', { quantity: offer.quantity, discount: formatDiscount(offer) })}
                                </p>
                              </div>
                              <div className="shrink-0 text-end">
                                <span className="font-semibold tabular-nums">
                                  {fmt(totals.final.toFixed(2))}
                                </span>
                                {totals.original > totals.final && (
                                  <span className="ms-2 text-muted-foreground line-through tabular-nums">
                                    {fmt(totals.original.toFixed(2))}
                                  </span>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
                <p className="text-[10px] text-muted-foreground">
                  {t('totalsComputedNote')}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          {isPending && (
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">{t('decision')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={handleApprove}
                  disabled={actionLoading}
                >
                  <Check className="w-4 h-4 me-1.5" />
                  {t('approveAndPublish')}
                </Button>
                <Button
                  variant="outline"
                  className="w-full text-red-600 border-red-200 hover:bg-red-50"
                  onClick={() => setShowRejectDialog(true)}
                  disabled={actionLoading}
                >
                  <X className="w-4 h-4 me-1.5" />
                  {t('rejectWithReason')}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Reject dialog */}
      <Dialog open={showRejectDialog} onOpenChange={(v) => { if (!v) setShowRejectDialog(false); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('rejectCustomProduct')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">{t('reasonForRejection')}</Label>
            <Textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t('rejectionReasonPlaceholder')}
              rows={4}
              className="text-sm"
            />
            <p className="text-[10px] text-muted-foreground">
              {t('rejectionNote')}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRejectDialog(false)} disabled={actionLoading}>
              {tc('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={actionLoading || !rejectReason.trim()}
            >
              {actionLoading ? t('rejecting') : t('sendRejection')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}