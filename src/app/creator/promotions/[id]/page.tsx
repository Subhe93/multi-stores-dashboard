'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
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
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { RichTextEditor } from '@/components/common/RichTextEditor';
import { useCurrency } from '@/lib/useCurrency';
import { useStoreType } from '@/lib/useStoreType';
import { DiscountKindToggle, type DiscountKind } from '@/components/creator/DiscountKindToggle';
import { CONTENT_LOCALE_LABELS } from '@/lib/contentLocales';
import { CampaignLinkCard, type CampaignLinkStore } from '@/components/creator/CampaignLinkCard';
import { LinkedAffiliateBadge, useLinkedAffiliates } from '@/components/affiliates/LinkedAffiliateBadge';
import {
  campaignLinkInactive,
  normalizeCouponCode,
  promotionTakesCode,
  type CampaignLinkWindow,
} from '@/lib/campaignLink';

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

type PromotionStatus = 'ACTIVE' | 'EXPIRED' | 'DISABLED';

interface Promotion {
  id: string;
  type: PromotionType;
  level: string;
  value: number;
  coupon_code?: string;
  usage_limit?: number;
  usage_count: number;
  starts_at?: string;
  expires_at?: string;
  status: PromotionStatus;
  conditions?: { product_ids?: string[]; min_amount?: number; min_quantity?: number; discount_kind?: DiscountKind };
  translations: { locale: string; title: string; description?: string }[];
}

// Minimal shape of the store response used by this page.
interface StoreLocaleInfo extends Partial<CampaignLinkStore> {
  language_config?: { primary_locale?: string };
}

// Minimal product shape (custom product or own product) used for targeting.
interface TargetProduct {
  id: string;
  translations?: { locale: string; title?: string }[];
  product?: { translations?: { locale: string; title?: string }[] };
}

// ─── Type options (display only) ─────────────────────────────────────────────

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

function statusOptions(t: Translator) {
  return [
    { value: 'ACTIVE', label: t('promotionForm.statusActiveLabel'), description: t('promotionForm.statusActiveDesc') },
    { value: 'DISABLED', label: t('promotionForm.statusDisabledLabel'), description: t('promotionForm.statusDisabledDesc') },
  ];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

export default function EditPromotionPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();
  // Affiliate link of this coupon (affiliates app): read-only badge.
  const linkedAffiliates = useLinkedAffiliates(token);
  const router = useRouter();
  const { currency } = useCurrency();
  const { storeType } = useStoreType();
  const tt = useTranslations('creator');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const TYPE_OPTIONS = typeOptions(tt);
  const STATUS_OPTIONS = statusOptions(tt);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  // Form state
  const [type, setType] = useState<PromotionType | null>(null);
  const [value, setValue] = useState('');
  const [discountKind, setDiscountKind] = useState<DiscountKind>('percentage');
  // Conditions as loaded, so a save keeps keys this form does not edit
  // (min_amount, min_quantity) instead of wiping them.
  const [loadedConditions, setLoadedConditions] = useState<Record<string, unknown>>({});
  const [couponCode, setCouponCode] = useState('');
  // The code stored on the server ('' = none yet). A stored code is locked;
  // a promotion that takes a code and has none can still be given one.
  const [savedCode, setSavedCode] = useState('');
  // Store slice the campaign link is built from (public URL + checkout settings).
  const [linkStore, setLinkStore] = useState<CampaignLinkStore | null>(null);
  // Dates and usage limit as stored on the server: they decide whether the
  // campaign link applies its code right now (unsaved edits do not).
  const [savedWindow, setSavedWindow] = useState<CampaignLinkWindow>({});
  const [usageLimit, setUsageLimit] = useState('');
  const [usageCount, setUsageCount] = useState(0);
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [status, setStatus] = useState<PromotionStatus>('ACTIVE');
  const [titleEn, setTitleEn] = useState('');
  const [descEn, setDescEn] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [products, setProducts] = useState<{ id: string; title: string }[]>([]);
  const [primaryLocale, setPrimaryLocale] = useState('en');

  const showValueField = type !== null && type !== 'FREE_SHIPPING' && type !== 'BUY_X_GET_Y';
  // COUPON and FREE_SHIPPING are applied through a code (M182); one without
  // a stored code can be given one here.
  const canAddCode = promotionTakesCode(type) && !savedCode;
  // A codeless free-shipping promotion is neither applied nor shown.
  const freeShippingWithoutCode = type === 'FREE_SHIPPING' && !savedCode;

  // The single title field targets the store's primary locale, not hardcoded English.
  // The same response carries what the campaign link needs.
  useEffect(() => {
    if (!token) return;
    api<StoreLocaleInfo>('/stores/my/store', { token })
      .then((s) => {
        setPrimaryLocale(s?.language_config?.primary_locale || 'en');
        setLinkStore(
          s?.slug
            ? {
                slug: s.slug,
                custom_domain: s.custom_domain,
                public_host: s.public_host,
                checkout_settings: s.checkout_settings,
              }
            : null,
        );
      })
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

  // Fetch promotion
  const fetchPromotion = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      const promo = await api<Promotion>(`/promotions/${id}`, { token });
      setType(promo.type);
      setValue(String(promo.value || ''));
      setCouponCode(promo.coupon_code || '');
      setSavedCode(promo.coupon_code || '');
      setSavedWindow({
        starts_at: promo.starts_at,
        expires_at: promo.expires_at,
        usage_limit: promo.usage_limit,
        usage_count: promo.usage_count,
      });
      setUsageLimit(promo.usage_limit ? String(promo.usage_limit) : '');
      setUsageCount(promo.usage_count || 0);
      setStartsAt(promo.starts_at ? promo.starts_at.slice(0, 10) : '');
      setExpiresAt(promo.expires_at ? promo.expires_at.slice(0, 10) : '');
      setStatus(promo.status);

      // Prefer the store's primary locale, then English, then whatever exists.
      const trans =
        promo.translations?.find((t) => t.locale === primaryLocale) ??
        promo.translations?.find((t) => t.locale === 'en') ??
        promo.translations?.[0];
      setTitleEn(trans?.title || '');
      setDescEn(trans?.description || '');

      // Pre-fill product targeting and the coupon discount kind (absent =
      // percentage, how every coupon worked before the switch existed).
      const conds = promo.conditions;
      setLoadedConditions((conds as Record<string, unknown>) || {});
      setDiscountKind(conds?.discount_kind === 'fixed' ? 'fixed' : 'percentage');
      if (conds?.product_ids?.length) setSelectedProductIds(conds.product_ids);
    } catch {
      setError(tt('promotionForm.failedLoad'));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, id, primaryLocale]);

  useEffect(() => {
    fetchPromotion();
  }, [fetchPromotion]);

  // Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleEn.trim()) {
      setError(tt('promotionForm.titleRequired'));
      return;
    }
    if (isPercent(type, discountKind) && (parseFloat(value) || 0) > 100) {
      setError(tt('promotionForm.percentMax'));
      return;
    }
    if (!token) return;

    setSaving(true);
    setError('');
    setSaved(false);

    const payload: Record<string, unknown> = {
      value: parseFloat(value) || 0,
      status,
      translations: [
        {
          locale: primaryLocale,
          title: titleEn.trim(),
          ...(descEn.trim() ? { description: descEn.trim() } : {}),
        },
      ],
    };

    // Blank fields clear the stored value (null); omitting the key would
    // silently keep the previous value on the server.
    payload.usage_limit = usageLimit ? parseInt(usageLimit, 10) : null;
    payload.expires_at = expiresAt || null;
    const { product_ids: _ids, discount_kind: _kind, ...keptConditions } = loadedConditions;
    payload.conditions = {
      ...keptConditions,
      ...(selectedProductIds.length > 0 ? { product_ids: selectedProductIds } : {}),
      ...(type === 'COUPON' ? { discount_kind: discountKind } : {}),
    };

    // A code is sent only to give one to a promotion that has none: a stored
    // code stays locked (links and printed codes keep working), and every
    // other save keeps the exact former body.
    const newCode = canAddCode ? normalizeCouponCode(couponCode) : '';
    if (newCode) payload.coupon_code = newCode;

    try {
      await api(`/promotions/${id}`, {
        method: 'PUT',
        token,
        body: JSON.stringify(payload),
      });
      setSavedWindow((w) => ({
        ...w,
        usage_limit: usageLimit ? parseInt(usageLimit, 10) : null,
        expires_at: expiresAt || null,
      }));
      if (newCode) {
        setSavedCode(newCode);
        setCouponCode(newCode);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      // A known API code (e.g. the code is already taken) reads in the UI language.
      const errCode = err instanceof ApiError ? err.code : undefined;
      setError(
        errCode && te.has(errCode)
          ? te(errCode)
          : (err instanceof Error && err.message) || tt('promotionForm.failedUpdate'),
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!type && error) {
    return (
      <div className="space-y-4 py-12 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" size="sm" onClick={() => router.push('/creator/promotions')}>
          {tt('promotionForm.backToPromotions')}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon-sm" onClick={() => router.push('/creator/promotions')}>
          <ArrowLeft className="size-4 rtl:-scale-x-100" />
        </Button>
        <div className="flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{tt('promotionForm.editTitle')}</h1>
          <p className="text-sm text-muted-foreground">{tt('promotionForm.editSubtitle')}</p>
          {linkedAffiliates.has(id) && (
            <div className="mt-1.5">
              <LinkedAffiliateBadge info={linkedAffiliates.get(id)} />
            </div>
          )}
        </div>
        {saved && (
          <span className="text-xs text-emerald-600 font-medium">{tt('promotionForm.savedSuccess')}</span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="max-w-2xl space-y-4">
        {/* Error banner */}
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        )}

        {/* Promotion Type (read-only) */}
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">{tt('promotionForm.promotionType')}</CardTitle>
              <Badge variant="secondary" className="text-[10px]">{tt('promotionForm.cannotBeChanged')}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {TYPE_OPTIONS.map(({ type: t, icon: Icon, label, desc }) => {
                const selected = type === t;
                return (
                  <div
                    key={t}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-start transition-all ${
                      selected
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-border bg-background opacity-40'
                    }`}
                  >
                    <Icon className={`size-4 ${selected ? 'text-white' : 'text-zinc-500'}`} />
                    <div>
                      <p className="text-xs font-semibold leading-snug">{label}</p>
                      <p className={`mt-0.5 text-[10px] leading-snug ${selected ? 'text-zinc-300' : 'text-muted-foreground'}`}>
                        {desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Promotion Details */}
        {type && (
          <Card className="shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">{tt('promotionForm.promotionDetails')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {/* Status */}
                <div className="space-y-1.5">
                  <Label className="text-xs">{tc('status')}</Label>
                  <SearchableSelect
                    value={status}
                    onChange={(v) => setStatus(v as PromotionStatus)}
                    placeholder={tt('promotionForm.selectStatus')}
                    options={STATUS_OPTIONS}
                  />
                </div>

                {/* Usage info */}
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('promotionForm.usage')}</Label>
                  <div className="flex items-center h-8 px-3 rounded-md border bg-muted/50 text-sm text-muted-foreground">
                    {usageLimit
                      ? tt('promotionForm.usedCountLimit', { count: usageCount, limit: usageLimit })
                      : tt('promotionForm.usedCount', { count: usageCount })}
                  </div>
                </div>
              </div>

              {/* Value */}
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

              {/* Coupon code: read-only once stored */}
              {savedCode && (
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('promotionForm.couponCode')}</Label>
                  <div className="flex items-center h-8 px-3 rounded-md border bg-muted/50 font-mono text-sm tracking-widest">
                    {savedCode}
                  </div>
                  <p className="text-[10px] text-muted-foreground">{tt('promotionForm.couponLocked')}</p>
                  {type === 'FREE_SHIPPING' && (
                    <p className="text-[11px] text-muted-foreground">
                      {tt('promotionForm.freeShippingAllMethodsHint')}
                    </p>
                  )}
                </div>
              )}

              {/* Coupon code: a promotion that takes a code and has none yet */}
              {canAddCode && (
                <div className="space-y-1.5">
                  {freeShippingWithoutCode && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                    >
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <div className="space-y-0.5">
                        <p className="font-semibold">{tt('promotionForm.freeShippingNoCodeTitle')}</p>
                        <p>{tt('promotionForm.freeShippingNoCodeBody')}</p>
                      </div>
                    </div>
                  )}
                  <Label htmlFor="promo_coupon_code" className="text-xs">{tt('promotionForm.couponCode')}</Label>
                  <Input
                    id="promo_coupon_code"
                    value={couponCode}
                    onChange={(e) => setCouponCode(normalizeCouponCode(e.target.value))}
                    placeholder={type === 'FREE_SHIPPING' ? 'FREESHIP' : 'SUMMER20'}
                    maxLength={64}
                    className="h-8 font-mono tracking-widest"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    {tt('promotionForm.uppercaseNoSpaces')} {tt('promotionForm.addCodeHint')}
                  </p>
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
                  <div className="flex items-center h-8 px-3 rounded-md border bg-muted/50 text-sm text-muted-foreground">
                    {startsAt || '—'}
                  </div>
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

        {/* Campaign link of a promotion with a stored code */}
        {savedCode && (
          <CampaignLinkCard
            code={savedCode}
            store={linkStore}
            inactive={campaignLinkInactive({ ...savedWindow, status })}
          />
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
                            checked ? prev.filter((pid) => pid !== p.id) : [...prev, p.id],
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

        {/* Details */}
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
          <Button type="submit" disabled={saving}>
            {saving ? tc('saving') : tt('promotionForm.saveChanges')}
          </Button>
        </div>
      </form>
    </div>
  );
}
