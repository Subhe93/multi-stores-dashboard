'use client';

import { useEffect, useState, useCallback, type ComponentProps } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ArrowLeft, Package, Trash2, Languages, Loader2, Check, Upload, Star, AlertCircle, Info, Copy } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError, API_ORIGIN } from '@/lib/api';
import { useApiError } from '@/lib/useApiError';
import { useStoreType } from '@/lib/useStoreType';
import { IndependentStoreNotice } from '@/components/creator/IndependentStoreNotice';
import { useImageUpload } from '@/lib/useImageUpload';
import VariantSelector from '@/components/creator/VariantSelector';
import PricingStrategySelector from '@/components/creator/PricingStrategySelector';
import { findFloorViolation, type PriceFloorInfo } from '@/lib/customProductPriceFloor';
import CustomFieldRenderer from '@/components/creator/CustomFieldRenderer';
import FaqManager, { type Faq } from '@/components/product/FaqManager';
import { RichTextEditor } from '@/components/common/RichTextEditor';
import { DescriptionLocaleTools } from '@/components/common/rte/DescriptionLocaleTools';
import { isDescriptionTooLong, useDescriptionTranslate } from '@/lib/useDescriptionTranslate';
import { hasRichContent } from '@multi-stores/core/rich-content';
import { LocaleTabs, filledLocales, useTranslationPlaceholder } from '@/components/common/LocaleTabs';
import { BundlePicker } from '@/components/creator/bundles/BundlePicker';
import { computeProductPricingForBundleCheck } from '@/components/creator/bundles/economics';
import { CollectionTreePicker } from '@/components/creator/categories/CollectionTreePicker';
import { useCurrency } from '@/lib/useCurrency';
import { fetchMyStore, pickProductSlug, useStorefrontUrl } from '@/lib/useStorefrontUrl';
import { createHtmlCanon, stableJson, useBeforeUnloadWarning, useDirtyTracker } from '@/lib/useDirtyTracker';
import { ViewInStoreButton } from '@/components/product/ViewInStoreButton';
import {
  DeleteRedirectFailures,
  DeleteRedirectField,
  useDeleteRedirect,
} from '@/components/redirects/DeleteRedirect';
import { resolveSlugForSubmit, slugFromText, slugPreviewPath } from '@/lib/slug';
import { noticeIfSlugAdjusted } from '@/lib/useSlugField';
import { ProviderVideosPreview, type ProviderVideoLike } from '@/components/product/ProviderVideosPreview';
import { CONTENT_LOCALE_LABELS } from '@/lib/contentLocales';

const API_BASE = API_ORIGIN;

const LOCALE_LABELS: Record<string, string> = CONTENT_LOCALE_LABELS;
const RTL_LOCALES = ['ar'];

function resolveUrl(url?: string): string | undefined {
  if (!url) return undefined;
  return url.startsWith('http') ? url : `${API_BASE}${url}`;
}

interface ProductVariant {
  id: string;
  sku: string | null;
  price_adjustment: number;
  stock_quantity: number | null;
  options: Record<string, string>;
}

// Custom field shape as consumed by CustomFieldRenderer (single source of truth).
type ProductCustomField = ComponentProps<typeof CustomFieldRenderer>['fields'][number];

// Subset of the store payload used here (content-locale configuration).
interface StoreLanguageSettings {
  language_config?: { primary_locale?: string; secondary_locales?: string[] };
}

interface CustomProduct {
  id: string;
  import_mode: 'AS_IS' | 'CUSTOMIZE';
  pricing_type: 'SINGLE' | 'PER_VARIANT' | 'MARGIN';
  final_price: number;
  margin_amount?: number;
  status: 'DRAFT' | 'PENDING_REVIEW' | 'REJECTED' | 'PUBLISHED' | 'ARCHIVED';
  rejection_reason?: string;
  translations: { locale: string; title: string; description?: string; slug: string }[];
  selected_variants?: { id: string; variant_id: string; custom_price?: number; variant: ProductVariant }[];
  field_values?: { id: string; custom_field_id: string; value?: string; file_url?: string }[];
  bundles?: { bundle_id: string }[];
  creator_categories?: { creator_category_id: string; creator_category?: { id: string } }[];
  primary_creator_category_id?: string | null;
  mockup_images?: { url: string }[];
  faqs?: Faq[];
  /** Marketplace minimum price inputs (VAT rate); null = no minimum. */
  price_floor?: PriceFloorInfo | null;
  /** The stored price is below the minimum (provider base + VAT). */
  below_minimum?: boolean;
  product: {
    id: string;
    base_price: number;
    provider_id?: string;
    creator_id?: string;
    translations: { locale: string; title: string; description?: string }[];
    images?: { url: string; sort_order: number }[];
    /** The provider's product videos; this store shows them (D5). */
    videos?: ProviderVideoLike[];
    variants?: ProductVariant[];
    custom_fields?: ProductCustomField[];
  };
}

type Translator = ReturnType<typeof useTranslations>;

// Status options shown in the dropdown — provider-base products require review,
// so PUBLISHED isn't directly selectable; creators use the Submit for Review button.
const buildStatusOptionsFree = (t: Translator) => [
  { value: 'DRAFT', label: t('editCustomProduct.statusDraft'), description: t('editCustomProduct.statusDraftDesc') },
  { value: 'PUBLISHED', label: t('editCustomProduct.statusPublished'), description: t('editCustomProduct.statusPublishedDesc') },
  { value: 'ARCHIVED', label: t('editCustomProduct.statusArchived'), description: t('editCustomProduct.statusArchivedDesc') },
];

const buildStatusOptionsReview = (t: Translator) => [
  { value: 'DRAFT', label: t('editCustomProduct.statusDraft'), description: t('editCustomProduct.statusDraftDesc') },
  { value: 'ARCHIVED', label: t('editCustomProduct.statusArchived'), description: t('editCustomProduct.statusArchivedDesc') },
];

const STATUS_COLORS: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-700',
  DRAFT: 'bg-zinc-100 text-zinc-700',
  PENDING_REVIEW: 'bg-amber-50 text-amber-700',
  REJECTED: 'bg-red-50 text-red-700',
  ARCHIVED: 'bg-zinc-100 text-zinc-500',
};

type PricingType = 'SINGLE' | 'PER_VARIANT' | 'MARGIN';
type LocaleTranslation = { title: string; description: string; slug: string };

// PUT /custom-products/:id payload; optional keys are only sent when relevant.
interface UpdateCustomProductBody {
  pricing_type: PricingType;
  translations: { locale: string; title: string; description?: string; slug: string }[];
  status?: string;
  final_price?: number;
  margin_amount?: number;
  selected_variants?: { variant_id: string; custom_price?: number }[];
  field_values?: { custom_field_id: string; value?: string; file_url?: string }[];
  mockup_image_urls?: string[];
  bundle_ids?: string[];
  creator_category_ids?: string[];
  primary_creator_category_id?: string | null;
}

export default function EditCustomProduct() {
  const { fmt } = useCurrency();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const t = useTranslations('creator');
  const tc = useTranslations('common');
  const tRedirect = useTranslations('creator.redirects.onDelete');
  // "Redirect the old address?" option of the delete dialog; when the delete
  // went through but the redirect failed, the dialog stays to say so.
  const redirect = useDeleteRedirect();
  const [deletedWithIssue, setDeletedWithIssue] = useState(false);
  const tSlug = useTranslations('common.slug');
  // Save-state / storefront-link strings shared with the own-product editor.
  const tp = useTranslations('product');
  const translationPlaceholder = useTranslationPlaceholder();
  // Coded API errors (e.g. PRIMARY_COLLECTION_NOT_LINKED) become translated messages.
  const apiError = useApiError();
  const tRte = useTranslations('components');
  // M176: markup-preserving description translation and its "not translated" reason.
  const descTranslate = useDescriptionTranslate();

  const { pickAndUpload, uploading: imageUploading } = useImageUpload(token);
  const [product, setProduct] = useState<CustomProduct | null>(null);
  // Stores whose prices exclude VAT get the minimum without the "incl. VAT" wording.
  const belowMinimumKey =
    product?.price_floor?.prices_include_vat === false
      ? 'customProductForm.errBelowMinimumExclVat'
      : 'customProductForm.errBelowMinimum';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [featuredImageUrl, setFeaturedImageUrl] = useState<string | null>(null);
  const { storeType } = useStoreType();

  // Language config
  const [primaryLocale, setPrimaryLocale] = useState('en');
  const [allLocales, setAllLocales] = useState<string[]>(['en']);
  const [activeLocale, setActiveLocale] = useState('en');
  const [translations, setTranslations] = useState<Record<string, LocaleTranslation>>({
    en: { title: '', description: '', slug: '' },
  });
  const [translatingLocale, setTranslatingLocale] = useState('');
  // Locale the primary tab was seeded from (store switched content language).
  const [seededFrom, setSeededFrom] = useState('');

  // Pricing
  const [pricingType, setPricingType] = useState<PricingType>('SINGLE');
  const [finalPrice, setFinalPrice] = useState('');
  const [marginAmount, setMarginAmount] = useState('');
  const [variantPrices, setVariantPrices] = useState<Record<string, string>>({});

  // Variants & fields
  const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, { value?: string; file_url?: string }>>({});

  // Images
  const [selectedImageUrls, setSelectedImageUrls] = useState<string[]>([]);

  // FAQs
  const [faqs, setFaqs] = useState<Faq[]>([]);

  // Bundles attached to this custom product
  const [bundleIds, setBundleIds] = useState<string[]>([]);

  // Creator collections attached to this custom product
  const [creatorCategoryIds, setCreatorCategoryIds] = useState<string[]>([]);
  const [primaryCreatorCategoryId, setPrimaryCreatorCategoryId] = useState<string | null>(null);

  // WP-style slug input: free typing, sanitized on blur and on save. An
  // existing slug never follows the title; duplicates get `-2` server-side.
  const [slugTyped, setSlugTyped] = useState(false);

  // Other
  const [status, setStatus] = useState('DRAFT');

  // Learns the rich-text editor's own re-serialisation of stored HTML so it
  // does not count as an unsaved change.
  const [htmlCanon] = useState(createHtmlCanon);
  const { productUrl, baseUrl } = useStorefrontUrl();

  const setTransField = (locale: string, field: keyof LocaleTranslation, value: string) => {
    setTranslations((prev) => ({ ...prev, [locale]: { ...prev[locale], [field]: value } }));
  };

  const fetchAll = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      const [store, productRes] = await Promise.all([
        // Shared with the store link / storefront URL hook (one request per page).
        fetchMyStore(token) as Promise<StoreLanguageSettings>,
        api<CustomProduct>(`/custom-products/${id}`, { token }),
      ]);

      const primary: string = store.language_config?.primary_locale || 'en';
      const secondary: string[] = store.language_config?.secondary_locales || [];
      const all = [primary, ...secondary.filter((l: string) => l !== primary)];
      setPrimaryLocale(primary);
      setAllLocales(all);
      setActiveLocale(primary);

      setProduct(productRes);
      setStatus(productRes.status);
      setBundleIds((productRes.bundles ?? []).map((b) => b.bundle_id));
      const linkedIds = (productRes.creator_categories ?? [])
        .map((link) => link.creator_category?.id || link.creator_category_id)
        .filter((id): id is string => typeof id === 'string');
      setCreatorCategoryIds(linkedIds);
      // Older products have no stored primary: the first linked collection is it.
      setPrimaryCreatorCategoryId(
        productRes.primary_creator_category_id && linkedIds.includes(productRes.primary_creator_category_id)
          ? productRes.primary_creator_category_id
          : linkedIds[0] ?? null,
      );

      // Pricing
      setPricingType(productRes.pricing_type || 'SINGLE');
      setFinalPrice(String(productRes.final_price || ''));
      setMarginAmount(String(productRes.margin_amount || ''));

      // Selected variants
      const svIds = (productRes.selected_variants || []).map((sv) => sv.variant_id);
      setSelectedVariantIds(svIds);

      // Variant prices
      const vp: Record<string, string> = {};
      (productRes.selected_variants || []).forEach((sv) => {
        if (sv.custom_price !== undefined && sv.custom_price !== null) {
          vp[sv.variant_id] = String(sv.custom_price);
        }
      });
      setVariantPrices(vp);

      // Field values
      const fv: Record<string, { value?: string; file_url?: string }> = {};
      (productRes.field_values || []).forEach((f) => {
        fv[f.custom_field_id] = { value: f.value || undefined, file_url: f.file_url || undefined };
      });
      setFieldValues(fv);

      // Mockup images
      const imgUrls = productRes.mockup_images?.map((img) => img.url) || [];
      setSelectedImageUrls(imgUrls);
      setFeaturedImageUrl(imgUrls[0] || null);

      // Translations. Rows under locales the store no longer configures are
      // kept (the API replaces all translations on save). If the primary tab
      // would be empty because the store switched its content language, seed
      // it from the best available row so the product doesn't look nameless.
      const merged: Record<string, LocaleTranslation> = {};
      all.forEach((l) => { merged[l] = { title: '', description: '', slug: '' }; });
      (productRes.translations || []).forEach((tr) => {
        merged[tr.locale] = { title: tr.title || '', description: tr.description || '', slug: tr.slug || '' };
      });
      if (!merged[primary]?.title?.trim()) {
        const donor =
          (merged['en']?.title?.trim() ? 'en' : undefined) ||
          Object.keys(merged).find((l) => l !== primary && merged[l]?.title?.trim());
        if (donor) {
          merged[primary] = { ...merged[donor]! };
          setSeededFrom(donor);
        }
      }
      setTranslations(merged);

      setFaqs(productRes.faqs || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [token, id]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleSlugInput = (raw: string) => {
    setSlugTyped(true);
    setTransField(primaryLocale, 'slug', raw);
  };

  const handleSlugBlur = () => {
    const raw = translations[primaryLocale]?.slug || '';
    if (!raw.trim()) {
      // An emptied slug is generated from the title (as WP does on save).
      setSlugTyped(false);
      setTransField(primaryLocale, 'slug', slugFromText(translations[primaryLocale]?.title, primaryLocale));
      return;
    }
    if (!slugTyped) return;
    const clean = slugFromText(raw, primaryLocale);
    if (!clean) return; // keep the text; the message below explains
    setSlugTyped(false);
    setTransField(primaryLocale, 'slug', clean);
  };

  // The primary slug a save would send ('' when nothing usable remains).
  const primarySlugFinal = resolveSlugForSubmit({
    slug: translations[primaryLocale]?.slug,
    typed: slugTyped,
    title: translations[primaryLocale]?.title,
    locale: primaryLocale,
  });

  // ── Unsaved changes ──
  // Everything a save sends, normalised so equivalent values compare equal.
  // FAQs write through immediately and are not part of the form state.
  const makeSnapshot = () => {
    const trans: Record<string, unknown> = {};
    for (const [locale, tr] of Object.entries(translations)) {
      const description = htmlCanon.canon(tr?.description);
      const row = {
        title: tr?.title || '',
        // Markup without text or media (Tiptap's empty `<p></p>`) counts as empty.
        description: hasRichContent(description) ? description : '',
        slug: tr?.slug || '',
      };
      if (row.title || row.description || row.slug) trans[locale] = row;
    }
    return stableJson({
      trans,
      status,
      pricingType,
      finalPrice,
      marginAmount,
      variantPrices: Object.fromEntries(Object.entries(variantPrices).filter(([, v]) => v !== '')),
      selectedVariantIds: [...selectedVariantIds].sort(),
      fieldValues: Object.fromEntries(
        Object.entries(fieldValues)
          .filter(([, v]) => v.value?.trim() || v.file_url?.trim())
          .map(([k, v]) => [k, { value: v.value || '', file_url: v.file_url || '' }]),
      ),
      selectedImageUrls,
      featuredImageUrl,
      bundleIds,
      creatorCategoryIds,
      primaryCreatorCategoryId,
    });
  };
  const { dirty, saveToken, markSaved } = useDirtyTracker(loading || !product ? null : makeSnapshot());
  useBeforeUnloadWarning(dirty);

  const handleTranslateTo = async (targetLocale: string) => {
    const sourceTitle = translations[primaryLocale]?.title || '';
    if (!sourceTitle.trim() || translatingLocale) return;
    setTranslatingLocale(targetLocale);
    try {
      const res = await api<{ translated: string }>('/translations/translate-text', {
        method: 'POST',
        token: token ?? undefined,
        body: JSON.stringify({ text: sourceTitle, source_locale: primaryLocale, target_locale: targetLocale }),
      });
      if (res.translated) setTransField(targetLocale, 'title', res.translated);
    } catch {
      // silent
    }
    try {
      // M176: the description keeps its tags, images and videos. Only an
      // empty target is filled, so hand-written text is never replaced.
      const sourceDescription = translations[primaryLocale]?.description || '';
      if (hasRichContent(sourceDescription) && !hasRichContent(translations[targetLocale]?.description || '')) {
        const html = await descTranslate.translate({
          token,
          html: sourceDescription,
          sourceLocale: primaryLocale,
          targetLocale,
          media: 'full',
        });
        if (html) setTransField(targetLocale, 'description', html);
      }
    } finally {
      setTranslatingLocale('');
    }
  };

  const handleSave = async () => {
    if (!token || !product) return;
    // What this save persists and the interaction count at its start, so
    // edits made while it runs stay unsaved.
    const savedSnapshot = makeSnapshot();
    const interactionsAtStart = saveToken();
    setSaving(true);
    setSaveError('');
    try {
      // WordPress slug rules (any script is kept). Stored slugs the user did
      // not touch are sent as they are; a secondary locale without a slug
      // derives one from its title, else reuses the primary slug.
      const primarySlug = primarySlugFinal;
      setSlugTyped(false);
      const translationsPayload = Object.entries(translations)
        .filter(([, tr]) => tr.title.trim())
        .map(([locale, tr]) => ({
          locale,
          title: tr.title,
          description: tr.description || undefined,
          slug: locale === primaryLocale
            ? primarySlug
            : resolveSlugForSubmit({ slug: tr.slug, title: tr.title, locale: primaryLocale, fallback: primarySlug }),
        }));

      const body: UpdateCustomProductBody = {
        pricing_type: pricingType,
        translations: translationsPayload,
      };
      // Only send status if the creator explicitly changed it — otherwise let the backend
      // auto-revert PUBLISHED → PENDING_REVIEW when content changes.
      if (status !== product.status) {
        body.status = status;
      }

      if (pricingType === 'SINGLE') body.final_price = parseFloat(finalPrice) || 0;
      if (pricingType === 'MARGIN') body.margin_amount = parseFloat(marginAmount) || 0;

      // Send updated variants if in CUSTOMIZE mode
      if (product.import_mode === 'CUSTOMIZE') {
        body.selected_variants = selectedVariantIds.map((vid) => ({
          variant_id: vid,
          ...(pricingType === 'PER_VARIANT' ? { custom_price: parseFloat(variantPrices[vid] || '0') } : {}),
        }));
      } else if (pricingType === 'PER_VARIANT') {
        // AS_IS but per-variant pricing: send all with prices
        body.selected_variants = selectedVariantIds.map((vid) => ({
          variant_id: vid,
          custom_price: parseFloat(variantPrices[vid] || '0'),
        }));
      }

      // Field values
      const fieldEntries = Object.entries(fieldValues).filter(
        ([, v]) => v.value?.trim() || v.file_url?.trim(),
      );
      if (fieldEntries.length > 0) {
        body.field_values = fieldEntries.map(([custom_field_id, data]) => ({
          custom_field_id,
          value: data.value || undefined,
          file_url: data.file_url || undefined,
        }));
      }

      // Mockup images — featured image first (sort_order=0)
      const sorted = featuredImageUrl
        ? [featuredImageUrl, ...selectedImageUrls.filter((u) => u !== featuredImageUrl)]
        : selectedImageUrls;
      body.mockup_image_urls = sorted;

      body.bundle_ids = bundleIds;
      body.creator_category_ids = creatorCategoryIds;
      body.primary_creator_category_id = primaryCreatorCategoryId;

      const updated = await api<{ translations?: { locale: string; slug?: string | null }[] } | null>(
        `/custom-products/${id}`,
        { method: 'PUT', token, body: JSON.stringify(body) },
      );
      // The server may suffix a duplicate slug (`-2`); the reload below shows it.
      noticeIfSlugAdjusted(primarySlug, updated?.translations?.find((tr) => tr.locale === primaryLocale)?.slug);
      // The reload below may normalise values (server-derived slugs, an
      // auto-revert to review); markSaved lets the baseline absorb it.
      markSaved(savedSnapshot, interactionsAtStart);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      fetchAll();
      return true;
    } catch (err) {
      const minimum =
        err instanceof ApiError && err.code === 'CUSTOM_PRODUCT_PRICE_BELOW_MINIMUM'
          ? Number(err.payload?.minimum)
          : NaN;
      setSaveError(
        Number.isFinite(minimum)
          ? t(belowMinimumKey, { price: fmt(minimum) })
          : err instanceof ApiError && err.code
          ? apiError(err)
          : isDescriptionTooLong(err)
          ? tRte('rteDescriptionTooLong')
          : (err instanceof Error && err.message) || t('editCustomProduct.failedSave'),
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (!token) return;
    setSaveError('');
    // Save first to persist any pending edits; bail out if save failed.
    const ok = await handleSave();
    if (!ok) return;
    setSaving(true);
    try {
      await api(`/custom-products/${id}/submit`, { method: 'POST', token });
      fetchAll();
    } catch (err) {
      const e = err as { message?: string };
      setSaveError(e?.message || t('editCustomProduct.failedSubmit'));
    } finally {
      setSaving(false);
    }
  };

  /** Storefront address of the stored product (`/products/<slug>`), or null. */
  const storedPath = (): string | null => {
    const slug = pickProductSlug(product?.translations, primaryLocale);
    return slug ? `/products/${slug}` : null;
  };

  // Server-side clone of the saved custom product; a dirty form asks first.
  const handleDuplicate = async () => {
    if (!token || duplicating) return;
    if (dirty && !window.confirm(tp('unsavedLeaveConfirm'))) return;
    setDuplicating(true);
    try {
      const created = await api<{ id: string }>(`/custom-products/${id}/duplicate`, { method: 'POST', token });
      if (created?.id) router.push(`/creator/custom-products/${created.id}`);
    } catch (err) {
      console.error('Duplicate failed:', err);
      alert(t('myProducts.duplicateFailed'));
    } finally {
      setDuplicating(false);
    }
  };

  const handleDelete = async () => {
    if (!token) return;
    const plan = redirect.prepare();
    if (!plan) return;
    setDeleting(true);
    setDeleteError('');
    try {
      // Every public address (per-locale slugs) is read before the delete.
      const sources = await redirect.productSources(plan, [
        { kind: 'custom-product', id: String(id), fallback: storedPath() },
      ]);
      await api(`/custom-products/${id}`, { method: 'DELETE', token });
      // A success is shown on the list page this editor returns to.
      const failed = await redirect.apply(plan, sources, { flash: true });
      if (failed.length) {
        setDeleting(false);
        setDeletedWithIssue(true);
        return;
      }
      router.push('/creator/custom-products');
    } catch (err) {
      const e = err as { message?: string };
      setDeleteError(e?.message || t('editCustomProduct.failedDelete'));
      setDeleting(false);
    }
  };

  // Independent stores sell only their own products — custom (imported provider)
  // products do not apply, so direct navigation gets a friendly notice.
  if (storeType === 'INDEPENDENT') {
    return <IndependentStoreNotice description={t('independent.customNotAvailable')} />;
  }

  if (loading) return <p className="text-sm text-muted-foreground p-6">{tc('loading')}</p>;
  if (!product) return <p className="text-sm text-muted-foreground p-6">{t('editCustomProduct.notFound')}</p>;

  // Does the base product belong to a provider? If so → review workflow applies.
  const requiresReview = !!product.product.provider_id;
  const canSubmitForReview = requiresReview && (status === 'DRAFT' || status === 'REJECTED' || product.status === 'REJECTED');

  const basePrice = Number(product.product.base_price);
  const providerName = product.product.translations.find((tr) => tr.locale === 'en')?.title || '—';
  const hasMultipleLocales = allLocales.length > 1;
  const isRtl = RTL_LOCALES.includes(activeLocale);
  const primaryTitle = translations[primaryLocale]?.title || '';
  const allVariants = product.product.variants || [];
  const hasCustomFields = (product.product.custom_fields?.length ?? 0) > 0;
  const selectedVariantsForPricing = allVariants.filter((v) => selectedVariantIds.includes(v.id));
  // Minimum price (provider base + VAT). Saving is blocked only when the
  // pricing was changed: texts of an existing below-minimum product can still
  // be saved (the API applies the same rule).
  const floorViolation = findFloorViolation({
    floor: product.price_floor,
    pricingType,
    basePrice,
    variants: selectedVariantsForPricing.map((v) => ({ id: v.id, price_adjustment: Number(v.price_adjustment || 0) })),
    finalPrice,
    marginAmount,
    variantPrices,
  });
  const cents = (v: string | number | null | undefined) => Math.round((parseFloat(String(v ?? '')) || 0) * 100);
  const storedVariantPrices = new Map(
    (product.selected_variants || []).map((sv) => [sv.variant_id, cents(sv.custom_price)]),
  );
  const pricingChanged =
    pricingType !== product.pricing_type ||
    (pricingType === 'SINGLE' && cents(finalPrice) !== cents(product.final_price)) ||
    (pricingType === 'MARGIN' && cents(marginAmount) !== cents(product.margin_amount)) ||
    selectedVariantIds.length !== storedVariantPrices.size ||
    selectedVariantIds.some(
      (vid) =>
        !storedVariantPrices.has(vid) ||
        (pricingType === 'PER_VARIANT' && cents(variantPrices[vid]) !== storedVariantPrices.get(vid)),
    );
  const saveBlockedByMinimum = !!floorViolation && pricingChanged;
  // Storefront link: what is live (persisted status and slug), not unsaved edits.
  const liveSlug = pickProductSlug(product.translations, primaryLocale);
  const isLive = product.status === 'PUBLISHED';

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (dirty && !window.confirm(tp('unsavedLeaveConfirm'))) return;
            router.back();
          }}
        >
          <ArrowLeft className="w-4 h-4 me-1 rtl:rotate-180" /> {tc('back')}
        </Button>
        <div className="flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{t('editCustomProduct.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('editCustomProduct.subtitle')}</p>
        </div>
        <Badge
          variant="outline"
          className={`text-[10px] font-semibold ${
            product.import_mode === 'AS_IS'
              ? 'bg-blue-50 text-blue-700 border-blue-200'
              : 'bg-purple-50 text-purple-700 border-purple-200'
          }`}
        >
          {product.import_mode === 'AS_IS' ? t('editCustomProduct.importedAsIs') : t('editCustomProduct.customized')}
        </Badge>
        <Badge variant="secondary" className={`text-[10px] font-semibold ${STATUS_COLORS[status] || ''}`}>
          {t(`editCustomProduct.status_${status}`)}
        </Badge>
        {dirty && (
          <span className="flex items-center gap-1.5 text-xs text-amber-700">
            <span className="size-1.5 rounded-full bg-amber-500" />
            {tp('unsavedChanges')}
          </span>
        )}
        {baseUrl && (
          <ViewInStoreButton
            href={isLive ? productUrl(liveSlug) : null}
            disabledHint={!isLive ? tp('viewInStoreNotPublished') : tp('viewInStoreNoSlug')}
          />
        )}
        <Button variant="outline" size="sm" className="gap-1" onClick={handleDuplicate} disabled={duplicating}>
          {duplicating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
          {t('myProducts.duplicate')}
        </Button>
      </div>

      {/* ── Two-column grid ─────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">

      {/* ═══ LEFT COLUMN ═══ (main content) */}
      <div className="lg:col-span-2 space-y-6">

      {/* Provider product info */}
      <Card className="shadow-none bg-zinc-50 border-dashed">
        <CardContent className="py-3 flex items-center gap-3">
          <Package className="w-4 h-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground">{t('editCustomProduct.providerProduct')}</p>
            <p className="text-sm font-medium">{providerName}</p>
          </div>
          <Badge variant="secondary" className="ms-auto text-[10px]">{t('editCustomProduct.basePrice', { price: fmt(basePrice) })}</Badge>
        </CardContent>
      </Card>

      {/* Variant Selection (CUSTOMIZE mode only) */}
      {product.import_mode === 'CUSTOMIZE' && allVariants.length > 0 && (
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('editCustomProduct.selectedVariants')}</CardTitle>
          </CardHeader>
          <CardContent>
            <VariantSelector
              variants={allVariants}
              selectedIds={selectedVariantIds}
              onChange={setSelectedVariantIds}
              basePrice={basePrice}
            />
          </CardContent>
        </Card>
      )}

      {/* Custom Fields */}
      {hasCustomFields && (
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('editCustomProduct.customFields')}</CardTitle>
          </CardHeader>
          <CardContent>
            <CustomFieldRenderer
              fields={product.product.custom_fields!}
              values={fieldValues}
              onChange={(fieldId, data) =>
                setFieldValues((prev) => ({ ...prev, [fieldId]: data }))
              }
              locale={primaryLocale}
              primaryLocale={primaryLocale}
              token={token}
            />
          </CardContent>
        </Card>
      )}

      {/* Product Images */}
      {product.product.images && product.product.images.length > 0 && (
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">
                {t('editCustomProduct.images')}
                <span className="text-muted-foreground font-normal ms-1 text-xs">
                  {t('editCustomProduct.selectedCount', { count: selectedImageUrls.length })}
                </span>
              </CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={imageUploading}
                  onClick={async () => {
                    const imgs = await pickAndUpload('custom-products', true);
                    if (imgs.length) {
                      const newUrls = imgs.map((i) => i.url);
                      setSelectedImageUrls((prev) => [...prev, ...newUrls]);
                      if (!featuredImageUrl) setFeaturedImageUrl(newUrls[0]!);
                    }
                  }}
                >
                  {imageUploading ? <Loader2 className="w-3 h-3 animate-spin me-1" /> : <Upload className="w-3 h-3 me-1" />}
                  {t('editCustomProduct.upload')}
                </Button>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">
              {t('editCustomProduct.imageRatioHint')}
            </p>
          </CardHeader>
          <CardContent>
            {selectedImageUrls.length === 0 ? (
              <div className="text-center py-6 text-sm text-muted-foreground">
                {t('editCustomProduct.noImagesYet')}
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-2">
                {selectedImageUrls.map((url, i) => {
                  const imgUrl = resolveUrl(url);
                  const isFeatured = url === featuredImageUrl;
                  return (
                    <div key={i} className="relative group aspect-square rounded-lg overflow-hidden border-2 border-zinc-200">
                      {imgUrl && <img src={imgUrl} alt="" className="w-full h-full object-cover" />}
                      {isFeatured && (
                        <div className="absolute top-1 inset-s-1 bg-amber-500 text-white rounded-full p-0.5">
                          <Star className="w-3 h-3 fill-current" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100">
                        {!isFeatured && (
                          <button
                            type="button"
                            onClick={() => setFeaturedImageUrl(url)}
                            className="p-1.5 bg-white rounded-full shadow text-amber-600 hover:text-amber-700"
                            title={t('editCustomProduct.setAsFeatured')}
                          >
                            <Star className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedImageUrls((prev) => prev.filter((u) => u !== url));
                            if (featuredImageUrl === url) {
                              const remaining = selectedImageUrls.filter((u) => u !== url);
                              setFeaturedImageUrl(remaining[0] || null);
                            }
                          }}
                          className="p-1.5 bg-white rounded-full shadow text-red-500 hover:text-red-600"
                          title={tc('remove')}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Select from base product */}
            {(product.product.images?.length ?? 0) > 0 && (
              <div className="mt-4 pt-4 border-t">
                <p className="text-xs font-medium text-muted-foreground mb-2">{t('editCustomProduct.selectFromBase')}</p>
                <div className="grid grid-cols-6 gap-1.5">
                  {(product.product.images ?? []).map((img, i) => {
                    const imgUrl = resolveUrl(img.url);
                    const isSelected = selectedImageUrls.includes(img.url);
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setSelectedImageUrls((prev) => prev.filter((u) => u !== img.url));
                            if (featuredImageUrl === img.url) {
                              const remaining = selectedImageUrls.filter((u) => u !== img.url);
                              setFeaturedImageUrl(remaining[0] || null);
                            }
                          } else {
                            setSelectedImageUrls((prev) => [...prev, img.url]);
                            if (!featuredImageUrl) setFeaturedImageUrl(img.url);
                          }
                        }}
                        className={`relative aspect-square rounded-md overflow-hidden border-2 transition ${
                          isSelected ? 'border-zinc-900 ring-1 ring-zinc-900' : 'border-zinc-200 hover:border-zinc-400 opacity-60 hover:opacity-100'
                        }`}
                      >
                        {imgUrl && <img src={imgUrl} alt="" className="w-full h-full object-cover" />}
                        {isSelected && (
                          <div className="absolute top-0.5 inset-e-0.5 w-4 h-4 rounded-full bg-zinc-900 flex items-center justify-center">
                            <Check className="w-2.5 h-2.5 text-white" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Read-only: the provider's videos this store shows. */}
            {(product.product.videos?.length ?? 0) > 0 && (
              <div className="mt-4 pt-4 border-t">
                <ProviderVideosPreview videos={product.product.videos} />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Pricing */}
      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t('editCustomProduct.pricing')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {product.below_minimum && !pricingChanged && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="alert">
              <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
              <p>{t('editCustomProduct.belowMinimumWarning')}</p>
            </div>
          )}
          <PricingStrategySelector
            pricingType={pricingType}
            onPricingTypeChange={setPricingType}
            finalPrice={finalPrice}
            onFinalPriceChange={setFinalPrice}
            marginAmount={marginAmount}
            onMarginAmountChange={setMarginAmount}
            variantPrices={variantPrices}
            onVariantPriceChange={(vid, price) =>
              setVariantPrices((prev) => ({ ...prev, [vid]: price }))
            }
            selectedVariants={selectedVariantsForPricing}
            basePrice={basePrice}
            priceFloor={product.price_floor}
          />
        </CardContent>
      </Card>

      {/* Details — with language tabs */}
      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">{t('editCustomProduct.details')}</CardTitle>
        </CardHeader>

        {hasMultipleLocales && (
          <LocaleTabs
            className="px-6"
            value={activeLocale}
            onChange={setActiveLocale}
            locales={allLocales}
            primaryLocale={primaryLocale}
            filled={filledLocales(allLocales, translations, (tr) => !!tr?.title?.trim())}
          />
        )}

        <CardContent className="space-y-4 pt-4">
          {seededFrom && (
            <div className="flex items-start gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{tp('seededFromLocale', { locale: LOCALE_LABELS[seededFrom] || seededFrom.toUpperCase() })}</span>
            </div>
          )}
          {activeLocale !== primaryLocale && (
            <div className="flex items-center justify-between p-2.5 bg-zinc-50 rounded-lg border border-dashed">
              <span className="text-xs text-muted-foreground">
                {t('editCustomProduct.autoTranslateFrom')} <strong>{LOCALE_LABELS[primaryLocale] || primaryLocale}</strong>
                {primaryTitle ? `: "${primaryTitle.substring(0, 35)}${primaryTitle.length > 35 ? '…' : ''}"` : ''}
              </span>
              <button
                type="button"
                onClick={() => handleTranslateTo(activeLocale)}
                disabled={!!translatingLocale || !primaryTitle.trim()}
                className="flex items-center gap-1 text-xs text-primary font-medium hover:underline disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ms-3"
              >
                {translatingLocale === activeLocale ? (
                  <><Loader2 className="w-3 h-3 animate-spin" /> {t('editCustomProduct.translating')}</>
                ) : (
                  <><Languages className="w-3 h-3" /> {t('editCustomProduct.autoTranslate')}</>
                )}
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">
              {t('editCustomProduct.titleLabel')} {activeLocale === primaryLocale && <span className="text-red-500">*</span>}
            </Label>
            <Input
              dir={isRtl ? 'rtl' : 'ltr'}
              className="h-8 text-sm"
              placeholder={translationPlaceholder({
                locale: activeLocale,
                primaryLocale,
                baseValue: primaryTitle,
                primaryPlaceholder: t('editCustomProduct.titlePlaceholder'),
              })}
              value={translations[activeLocale]?.title || ''}
              onChange={(e) => setTransField(activeLocale, 'title', e.target.value)}
            />
          </div>

          {activeLocale === primaryLocale && (
            <div className="space-y-1.5">
              <Label className="text-xs">{t('editCustomProduct.slugLabel')}</Label>
              <Input
                dir="auto"
                className={`h-8 text-sm font-mono ${
                  !primarySlugFinal ? 'border-red-400 focus-visible:ring-red-400' : ''
                }`}
                value={translations[primaryLocale]?.slug || ''}
                onChange={(e) => handleSlugInput(e.target.value)}
                onBlur={handleSlugBlur}
              />
              {!primarySlugFinal ? (
                <p className="text-[11px] text-red-600">
                  {(translations[primaryLocale]?.slug || '').trim() ? tSlug('errUnusable') : tSlug('errRequired')}
                </p>
              ) : baseUrl ? (
                <p className="text-[11px] text-muted-foreground break-all">
                  {tSlug('previewLabel')}:{' '}
                  <span className="font-mono text-foreground" dir="ltr">
                    {baseUrl}
                    {slugPreviewPath('/products', primarySlugFinal)}
                  </span>
                </p>
              ) : null}
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">{t('editCustomProduct.descriptionLabel')}</Label>
            <RichTextEditor
              media="full"
              dir={isRtl ? 'rtl' : 'ltr'}
              content={translations[activeLocale]?.description || ''}
              onChange={(val) => {
                htmlCanon.learn(translations[activeLocale]?.description, val);
                setTransField(activeLocale, 'description', val);
              }}
              placeholder={translationPlaceholder({
                locale: activeLocale,
                primaryLocale,
                baseValue: translations[primaryLocale]?.description,
                primaryPlaceholder: t('editCustomProduct.descriptionPlaceholder'),
              })}
            />
            <DescriptionLocaleTools
              canCopy={
                activeLocale !== primaryLocale
                && !hasRichContent(translations[activeLocale]?.description || '')
                && hasRichContent(translations[primaryLocale]?.description || '')
              }
              primaryLabel={LOCALE_LABELS[primaryLocale] || primaryLocale}
              onCopy={() => {
                descTranslate.clearNotice();
                setTransField(activeLocale, 'description', translations[primaryLocale]?.description || '');
              }}
              notice={descTranslate.notice?.locale === activeLocale ? descTranslate.notice.text : null}
              onDismissNotice={descTranslate.clearNotice}
            />
          </div>
        </CardContent>
      </Card>

      {/* FAQs */}
      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t('editCustomProduct.faq')}</CardTitle>
        </CardHeader>
        <CardContent>
          <FaqManager
            productId={id}
            faqs={faqs}
            onChange={setFaqs}
            locales={allLocales}
            primaryLocale={primaryLocale}
            createUrl={`/custom-products/${id}/faqs`}
            faqBaseUrl="/custom-products/faqs"
            sortUrl={`/custom-products/${id}/faqs/sort`}
          />
        </CardContent>
      </Card>

      {/* ═══ END LEFT COLUMN ═══ */}
      </div>

      {/* ═══ RIGHT COLUMN ═══ (sticky sidebar) */}
      <div className="lg:sticky lg:top-20 space-y-4">

        {/* Status & Review */}
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('editCustomProduct.statusReview')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {product.status === 'PENDING_REVIEW' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-700">
                <p className="font-semibold">{t('editCustomProduct.pendingReviewTitle')}</p>
                <p className="mt-0.5">{t('editCustomProduct.pendingReviewDesc')}</p>
              </div>
            )}
            {product.status === 'REJECTED' && product.rejection_reason && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                <p className="font-semibold">{t('editCustomProduct.changesRequestedTitle')}</p>
                <p className="mt-0.5 whitespace-pre-wrap">{product.rejection_reason}</p>
                <p className="mt-1.5 text-[10px] text-red-600">
                  {t('editCustomProduct.changesRequestedHint')}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">{t('editCustomProduct.statusLabel')}</Label>
              {product.status === 'PENDING_REVIEW' ? (
                <div className="h-9 px-3 flex items-center rounded-md border bg-zinc-50 text-sm text-zinc-600">
                  {t('editCustomProduct.pendingReviewLocked')}
                </div>
              ) : (
                <SearchableSelect
                  value={status}
                  onChange={setStatus}
                  placeholder={t('editCustomProduct.selectStatus')}
                  options={requiresReview ? buildStatusOptionsReview(t) : buildStatusOptionsFree(t)}
                />
              )}
              {requiresReview && (
                <p className="text-[10px] text-muted-foreground">
                  {t('editCustomProduct.needsApprovalHint')}
                </p>
              )}
            </div>

            {canSubmitForReview && (
              <Button
                type="button"
                size="sm"
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={handleSubmitForReview}
                disabled={saving}
              >
                {saving ? t('editCustomProduct.submitting') : product.status === 'REJECTED' ? t('editCustomProduct.resubmitForReview') : t('editCustomProduct.submitForReview')}
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Actions */}
        <Card className="shadow-none">
          <CardContent className="py-3 space-y-2">
            {!dirty && !saving ? (
              // Nothing to save: a muted state instead of the black button.
              <Button
                size="sm"
                variant="secondary"
                className="w-full gap-1 disabled:opacity-100 text-muted-foreground"
                disabled
                title={isLive ? tp('publishedUpToDateHint') : undefined}
              >
                <Check className="size-3.5 text-emerald-600" />
                {isLive ? tp('publishedState') : tp('savedState')}
              </Button>
            ) : (
              <Button
                size="sm"
                className="w-full"
                onClick={handleSave}
                disabled={
                  saving ||
                  saveBlockedByMinimum ||
                  !primarySlugFinal ||
                  (!translations[primaryLocale]?.title?.trim() &&
                    !product.translations.find((tr) => tr.locale === primaryLocale)?.title?.trim())
                }
              >
                {saving ? tc('saving') : t('editCustomProduct.saveChanges')}
              </Button>
            )}
            {saveBlockedByMinimum && floorViolation && (
              <p className="text-xs text-red-700 text-center" role="alert">
                {t(belowMinimumKey, { price: fmt(floorViolation.minimum) })}
              </p>
            )}
            {saved && (
              <p className="text-xs text-emerald-600 font-medium text-center">{t('editCustomProduct.savedExclaim')}</p>
            )}
            {saveError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 space-y-1">
                <div className="flex items-start gap-1.5">
                  <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
                  <p className="font-medium leading-relaxed">{saveError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSaveError('')}
                  className="text-[10px] text-red-500 hover:underline ps-5"
                >
                  {t('editCustomProduct.dismiss')}
                </button>
              </div>
            )}
            <Button
              variant="outline"
              size="sm"
              className="w-full text-red-500 border-red-200 hover:bg-red-50"
              onClick={() => setDeleteConfirm(true)}
            >
              <Trash2 className="w-3.5 h-3.5 me-1.5" /> {tc('delete')}
            </Button>
          </CardContent>
        </Card>

        {/* Collections */}
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{t('editCustomProduct.collections')}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-muted-foreground mb-2">
              {t('editCustomProduct.collectionsDesc')}
            </p>
            <CollectionTreePicker
              scope="public"
              value={creatorCategoryIds}
              onChange={setCreatorCategoryIds}
              primaryId={primaryCreatorCategoryId}
              primaryLocale={primaryLocale}
              onPrimaryChange={setPrimaryCreatorCategoryId}
            />
          </CardContent>
        </Card>

        {/* Tags (INTERNAL collections): never shown in the store; created inline. */}
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">{tp('internalCategories')}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[11px] text-muted-foreground mb-2">{tp('internalCategoriesHelp')}</p>
            <CollectionTreePicker
              scope="internal"
              value={creatorCategoryIds}
              onChange={setCreatorCategoryIds}
              primaryId={primaryCreatorCategoryId}
              primaryLocale={primaryLocale}
              onPrimaryChange={setPrimaryCreatorCategoryId}
            />
          </CardContent>
        </Card>

        {/* Bundles */}
        <Card className="shadow-none">
          <CardContent className="pt-5">
            <BundlePicker
              value={bundleIds}
              onChange={setBundleIds}
              productPricing={
                product
                  ? computeProductPricingForBundleCheck({
                      pricingType,
                      baseProviderPrice: Number(product.product.base_price),
                      hasProvider: Boolean(product.product.provider_id),
                      finalPrice: parseFloat(finalPrice) || 0,
                      marginAmount: parseFloat(marginAmount) || 0,
                      selectedVariants: selectedVariantsForPricing.map((v) => ({
                        id: v.id,
                        price_adjustment: Number(v.price_adjustment) || 0,
                      })),
                      variantCustomPrices: Object.fromEntries(
                        Object.entries(variantPrices).map(([k, v]) => [
                          k,
                          parseFloat(v) || 0,
                        ]),
                      ),
                    })
                  : undefined
              }
            />
          </CardContent>
        </Card>

      {/* ═══ END RIGHT COLUMN ═══ */}
      </div>

      {/* ═══ END GRID ═══ */}
      </div>

      {/* Delete Confirmation */}
      <Dialog
        open={deleteConfirm}
        onOpenChange={(open) => {
          if (deletedWithIssue) {
            router.push('/creator/custom-products');
            return;
          }
          setDeleteConfirm(open);
          if (!open) setDeleteError('');
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('editCustomProduct.deleteTitle')}</DialogTitle>
          </DialogHeader>
          {deletedWithIssue ? (
            <>
              <p className="py-2 text-sm text-muted-foreground">{tRedirect('deletedTitle')}</p>
              <DeleteRedirectFailures failures={redirect.failures} />
              <DialogFooter>
                <Button size="sm" onClick={() => router.push('/creator/custom-products')}>{tRedirect('backToList')}</Button>
              </DialogFooter>
            </>
          ) : (
          <>
          <p className="text-sm text-muted-foreground py-2">
            {t('editCustomProduct.deleteConfirm')}
          </p>
          <DeleteRedirectField
            choiceRef={redirect.choiceRef}
            paths={storedPath() ? [storedPath()!] : []}
            defaultEnabled={product.status === 'PUBLISHED'}
            suggestions={[
              { path: '/products', label: tRedirect('targets.products') },
              { path: '/', label: tRedirect('targets.home') },
            ]}
            disabled={deleting}
          />
          {deleteError && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {deleteError}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeleteConfirm(false)} disabled={deleting}>{tc('cancel')}</Button>
            <Button variant="destructive" size="sm" onClick={handleDelete} disabled={deleting}>
              {deleting ? t('editCustomProduct.deleting') : tc('delete')}
            </Button>
          </DialogFooter>
          </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
