'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Percent,
  DollarSign,
  Gift,
  Package,
  TrendingDown,
  Truck,
  Tag,
  Zap,
  ArrowLeft,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { RichTextEditor } from '@/components/common/RichTextEditor';
import { useCurrency } from '@/lib/useCurrency';
import { useStoreType } from '@/lib/useStoreType';
import { DiscountKindToggle, type DiscountKind } from '@/components/creator/DiscountKindToggle';
import { CONTENT_LOCALE_LABELS } from '@/lib/contentLocales';
import { normalizeCouponCode, promotionTakesCode, promotionTypeAllowed } from '@/lib/campaignLink';

const LOCALE_LABELS: Record<string, string> = CONTENT_LOCALE_LABELS;
const RTL_LOCALES = ['ar'];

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

// Minimal shape of the store response used by this page.
interface StoreLocaleInfo {
  language_config?: { primary_locale?: string };
}

// Minimal product shape (custom product or own product) used for targeting.
interface TargetProduct {
  id: string;
  translations?: { locale: string; title?: string }[];
  product?: { translations?: { locale: string; title?: string }[] };
}

// ─── Type options ─────────────────────────────────────────────────────────────

type Translator = ReturnType<typeof useTranslations>;

function typeOptions(t: Translator): {
  type: PromotionType;
  icon: React.ElementType;
  label: string;
  desc: string;
}[] {
  return [
    { type: 'PERCENTAGE', icon: Percent, label: t('promotionForm.typePercentageLabel'), desc: t('promotionForm.typePercentageDesc') },
    { type: 'FIXED_AMOUNT', icon: DollarSign, label: t('promotionForm.typeFixedLabel'), desc: t('promotionForm.typeFixedDesc') },
    { type: 'BUY_X_GET_Y', icon: Gift, label: t('promotionForm.typeBuyXGetYLabel'), desc: t('promotionForm.typeBuyXGetYDesc') },
    { type: 'BUNDLE', icon: Package, label: t('promotionForm.typeBundleLabel'), desc: t('promotionForm.typeBundleDesc') },
    { type: 'QUANTITY_DISCOUNT', icon: TrendingDown, label: t('promotionForm.typeQtyLabel'), desc: t('promotionForm.typeQtyDesc') },
    { type: 'FREE_SHIPPING', icon: Truck, label: t('promotionForm.typeFreeShippingLabel'), desc: t('promotionForm.typeFreeShippingDesc') },
    { type: 'COUPON', icon: Tag, label: t('promotionForm.typeCouponLabel'), desc: t('promotionForm.typeCouponDesc') },
    { type: 'FLASH_SALE', icon: Zap, label: t('promotionForm.typeFlashLabel'), desc: t('promotionForm.typeFlashDesc') },
  ];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function valueLabel(type: PromotionType, cur: string, t: Translator, kind: DiscountKind): string {
  if (type === 'PERCENTAGE' || (type === 'COUPON' && kind === 'percentage')) return t('promotionForm.discountPercent');
  if (type === 'FIXED_AMOUNT' || (type === 'COUPON' && kind === 'fixed')) return t('promotionForm.discountCurrency', { currency: cur });
  return t('promotionForm.discountValue');
}

/** The value is read as a percentage (capped at 100 in the form and the API). */
function isPercent(type: PromotionType | null, kind: DiscountKind): boolean {
  return type === 'PERCENTAGE' || (type === 'COUPON' && kind === 'percentage');
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function NewPromotionPage() {
  const { token } = useAuth();
  const router = useRouter();
  const { currency } = useCurrency();
  const { storeType } = useStoreType();
  const tt = useTranslations('creator');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  // A free-shipping code is offered on independent stores only (the API
  // refuses it elsewhere: marketplace shipping is the platform's revenue).
  const TYPE_OPTIONS = typeOptions(tt).filter((o) => promotionTypeAllowed(o.type, storeType));

  const [type, setType] = useState<PromotionType | null>(null);
  const [value, setValue] = useState('');
  const [discountKind, setDiscountKind] = useState<DiscountKind>('percentage');
  const [couponCode, setCouponCode] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [startsAt, setStartsAt] = useState(todayISO());
  const [expiresAt, setExpiresAt] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descEn, setDescEn] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [products, setProducts] = useState<{ id: string; title: string }[]>([]);
  const [primaryLocale, setPrimaryLocale] = useState('en');

  const showValueField = type !== null && type !== 'FREE_SHIPPING' && type !== 'BUY_X_GET_Y';
  // COUPON and FREE_SHIPPING are both applied through a code (M182).
  const showCouponField = promotionTakesCode(type);

  // The single title field targets the store's primary locale, not hardcoded English.
  useEffect(() => {
    if (!token) return;
    api<StoreLocaleInfo>('/stores/my/store', { token })
      .then((s) => setPrimaryLocale(s?.language_config?.primary_locale || 'en'))
      .catch(() => {});
  }, [token]);

  // Fetch creator's products for targeting. Independent stores have no
  // custom products — their catalog lives in /products/mine instead.
  useEffect(() => {
    if (!token || !storeType) return;
    const endpoint =
      storeType === 'INDEPENDENT' ? '/products/mine?limit=100' : '/custom-products?limit=100';
    api<{ data: TargetProduct[] }>(endpoint, { token })
      .then((res) => {
        const list = (res?.data || []).map((p) => ({
          id: p.id,
          title: p.translations?.find((t) => t.locale === primaryLocale)?.title
            || p.translations?.[0]?.title || p.product?.translations?.[0]?.title || tt('promotionForm.untitled'),
        }));
        setProducts(list);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, storeType, primaryLocale]);

  const validate = (): string => {
    if (!type) return tt('promotionForm.selectTypeError');
    if (!titleEn.trim()) return tt('promotionForm.titleRequired');
    if (type === 'COUPON' && !couponCode.trim()) return tt('promotionForm.couponRequired');
    // A free-shipping promotion without a code is never applied nor shown.
    if (type === 'FREE_SHIPPING' && !couponCode.trim()) return tt('promotionForm.freeShippingCodeRequired');
    if (isPercent(type, discountKind) && (parseFloat(value) || 0) > 100) return tt('promotionForm.percentMax');
    return '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!token) return;

    setSaving(true);
    setError('');

    const payload: Record<string, unknown> = {
      type,
      level: 'CREATOR_TO_CUSTOMER',
      value: parseFloat(value) || 0,
      starts_at: startsAt,
      translations: [
        {
          locale: primaryLocale,
          title: titleEn.trim(),
          ...(descEn.trim() ? { description: descEn.trim() } : {}),
        },
      ],
    };

    const code = promotionTakesCode(type) ? normalizeCouponCode(couponCode) : '';
    if (code) {
      payload.coupon_code = code;
    }
    if (usageLimit) {
      payload.usage_limit = parseInt(usageLimit, 10);
    }
    if (expiresAt) {
      payload.expires_at = expiresAt;
    }
    const conditions: Record<string, unknown> = {};
    if (selectedProductIds.length > 0) conditions.product_ids = selectedProductIds;
    if (type === 'COUPON') conditions.discount_kind = discountKind;
    if (Object.keys(conditions).length > 0) payload.conditions = conditions;

    try {
      const created = await api<{ id?: string } | null>('/promotions', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      });
      // A promotion with a code opens its page next: the campaign link to
      // hand out is shown there.
      router.push(code && created?.id ? `/creator/promotions/${created.id}` : '/creator/promotions');
    } catch (err) {
      // A known API code (e.g. the code is already taken) reads in the UI language.
      const errCode = err instanceof ApiError ? err.code : undefined;
      setError(
        errCode && te.has(errCode)
          ? te(errCode)
          : (err instanceof Error && err.message) || tt('promotionForm.failedCreate'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon-sm" onClick={() => router.push('/creator/promotions')}>
          <ArrowLeft className="size-4 rtl:-scale-x-100" />
        </Button>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{tt('promotionForm.createTitle')}</h1>
          <p className="text-sm text-muted-foreground">{tt('promotionForm.createSubtitle')}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
        {/* Error banner */}
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        )}

        {/* Promotion Type card */}
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">{tt('promotionForm.promotionType')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {TYPE_OPTIONS.map(({ type: t, icon: Icon, label, desc }) => {
                const selected = type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-start transition-all ${
                      selected
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-border bg-background hover:border-zinc-400'
                    }`}
                  >
                    <Icon
                      className={`size-4 ${selected ? 'text-white' : 'text-zinc-500'}`}
                    />
                    <div>
                      <p className="text-xs font-semibold leading-snug">{label}</p>
                      <p
                        className={`mt-0.5 text-[10px] leading-snug ${
                          selected ? 'text-zinc-300' : 'text-muted-foreground'
                        }`}
                      >
                        {desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Promotion Details card */}
        {type && (
          <Card className="shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">{tt('promotionForm.promotionDetails')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Value field */}
              {showValueField && (
                <div className="space-y-1.5">
                  {type === 'COUPON' && (
                    <DiscountKindToggle value={discountKind} currency={currency} onChange={setDiscountKind} />
                  )}
                  <Label className="text-xs">{valueLabel(type, currency, tt, discountKind)}</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max={isPercent(type, discountKind) ? 100 : undefined}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="0.00"
                    className="h-8"
                  />
                </div>
              )}

              {/* Coupon code */}
              {showCouponField && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {tt('promotionForm.couponCode')} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    value={couponCode}
                    onChange={(e) => setCouponCode(normalizeCouponCode(e.target.value))}
                    placeholder={type === 'FREE_SHIPPING' ? 'FREESHIP' : 'SUMMER20'}
                    maxLength={64}
                    className="h-8 font-mono tracking-widest"
                  />
                  <p className="text-[10px] text-muted-foreground">{tt('promotionForm.uppercaseNoSpaces')}</p>
                  {type === 'FREE_SHIPPING' && (
                    <p className="text-[11px] text-muted-foreground">
                      {tt('promotionForm.freeShippingCodeHint')} {tt('promotionForm.freeShippingAllMethodsHint')}
                    </p>
                  )}
                </div>
              )}

              {/* Usage limit */}
              <div className="space-y-1.5">
                <Label className="text-xs">{tt('promotionForm.usageLimit')}</Label>
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={usageLimit}
                  onChange={(e) => setUsageLimit(e.target.value)}
                  placeholder={tt('promotionForm.unlimited')}
                  className="h-8"
                />
              </div>

              {/* Date range */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('promotionForm.startsAt')}</Label>
                  <Input
                    type="date"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="h-8"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('promotionForm.expiresAt')}</Label>
                  <Input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="h-8"
                  />
                  <p className="text-[10px] text-muted-foreground">{tt('promotionForm.leaveBlankNoExpiry')}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Product targeting */}
        {type && products.length > 0 && (
          <Card className="shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">{tt('promotionForm.applyToProducts')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-[10px] text-muted-foreground">
                {tt('promotionForm.applyToProductsDesc')}
              </p>
              <div className="max-h-48 overflow-y-auto space-y-1 rounded-md border p-2">
                {products.map((p) => {
                  const checked = selectedProductIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center gap-2 rounded-md px-2 py-1.5 cursor-pointer transition text-sm ${
                        checked ? 'bg-zinc-100 font-medium' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedProductIds((prev) =>
                            checked ? prev.filter((id) => id !== p.id) : [...prev, p.id],
                          )
                        }
                        className="rounded border-zinc-300"
                      />
                      <span className="truncate">{p.title}</span>
                    </label>
                  );
                })}
              </div>
              {selectedProductIds.length > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">
                    {tt('promotionForm.productsSelected', { count: selectedProductIds.length })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedProductIds([])}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    {tt('promotionForm.clearAll')}
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Details card */}
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">{tt('promotionForm.details')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">
                {tt('promotionForm.titleInLocale', { locale: LOCALE_LABELS[primaryLocale] || primaryLocale })}{' '}
                <span className="text-destructive">*</span>
              </Label>
              <Input
                dir={RTL_LOCALES.includes(primaryLocale) ? 'rtl' : undefined}
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder={tt('promotionForm.titlePlaceholder')}
                className="h-8"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{tt('promotionForm.descriptionOptional')}</Label>
              <RichTextEditor
                content={descEn}
                onChange={setDescEn}
                placeholder={tt('promotionForm.descriptionPlaceholder')}
              />
            </div>
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push('/creator/promotions')}
            disabled={saving}
          >
            {tc('cancel')}
          </Button>
          <Button type="submit" disabled={saving || !type}>
            {saving ? tt('promotionForm.creating') : tt('promotionForm.createPromotion')}
          </Button>
        </div>
      </form>
    </div>
  );
}
