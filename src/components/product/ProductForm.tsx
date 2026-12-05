'use client';

import { useState, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ArrowLeft, Loader2, Languages, Info, Check, Copy, LayoutList } from 'lucide-react';
import { RichTextEditor } from '@/components/common/RichTextEditor';
import { DescriptionLocaleTools } from '@/components/common/rte/DescriptionLocaleTools';
import { isDescriptionTooLong, useDescriptionTranslate } from '@/lib/useDescriptionTranslate';
import { hasRichContent } from '@multi-stores/core/rich-content';
import { LocaleTabs, filledLocales, useTranslationPlaceholder } from '@/components/common/LocaleTabs';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { VariantManager, type VariantOption, type GeneratedVariant } from './VariantManager';
import { CustomFieldManager, type CustomField } from './CustomFieldManager';
import FaqManager, { type Faq } from './FaqManager';
import { StoriesManager, type StoryOpenRequest } from './StoriesManager';
import { ProductContentCard } from './ProductContentCard';
import { PRODUCT_CONTENT_CARD_ANCHOR } from '@/lib/productContentBuilder';
import { BundlePicker } from '@/components/creator/bundles/BundlePicker';
import { CollectionTreePicker } from '@/components/creator/categories/CollectionTreePicker';
import { useImageUpload } from '@/lib/useImageUpload';
import { ImageGallery } from './ImageGallery';
import { ImageAltEditor } from './ImageAltEditor';
import { altTranslationsPayload, altTranslationsSnapshot } from '@/lib/imageAlt';
import {
  featuredFirst, featuredVideoMissingPoster, shouldSendVideos, videoFromServer, videosKey, videosNeedImage, videosPayload,
  type EditorVideo, type ProductVideoOut,
} from '@/lib/productMedia';
import { fetchVideoConfig, videoFeatureFlags, type VideoUploadConfig } from '@/lib/useVideoUpload';
import {
  adoptStoryIds, describeStoryError, firstInvalidStory, isStoryErrorCode, shouldSendStories, storiesKey,
  storiesPayload, storyFromServer, type EditorStory, type ProductStoryOut,
} from '@/lib/productStories';
import { useAuth } from '@/lib/auth';
import { api, ApiError, API_ORIGIN } from '@/lib/api';
import { pickMedia } from '@/components/media/MediaPicker';
import { useMediaScope } from '@/components/media/mediaLibraryStore';
import { collectLocalItems, toUploadedImage, type MediaTab } from '@/lib/mediaLibrary';
import { getMediaLibraryEnabled, mediaOwnOrigins, useMediaLibraryEnabled } from '@/lib/mediaLibraryConfig';
import { useApiError } from '@/lib/useApiError';
import { isAppEnabled, useStoreApps } from '@/lib/useStoreApps';
import { flattenFieldTree, readConfigIssues, readErrorParamList } from '@/lib/personalization';
import { useConfigIssueText } from '@/components/apps/personalization/useConfigIssueText';
import Link from 'next/link';
import { useCurrency } from '@/lib/useCurrency';
import { localizedTaxText, type TaxClass } from '@/lib/taxRate';
import { isValidGtin } from '@/lib/gtin';
import { MAX_PER_ORDER_MAX, MAX_PER_ORDER_MIN, maxPerOrderPayload, maxPerOrderText, parseMaxPerOrder } from '@/lib/maxPerOrder';
import { productStockPayload, variantStockSummary } from '@/lib/variantStock';
import { productRequiresShipping, requiresShippingPayload } from '@/lib/requiresShipping';
import { EMAIL_NOTE_MAX, emailNotePayload, emailNoteText } from '@/lib/emailNote';
import {
  isPrimaryLabelLocale, labelsFromRow, labelsKey, labelsPayload, optionLabelsErrorLocale, optionListFor, type FormOptionLabels,
} from '@/lib/variantOptionLabels';
import { OptionLabelsEditor } from './OptionLabelsEditor';
import { fetchMyStore, pickProductSlug, useStorefrontUrl } from '@/lib/useStorefrontUrl';
import { CONTENT_LOCALE_CODES, PLATFORM_PRIMARY_LOCALE, isReviewLocale } from '@/lib/contentLocales';
import { createHtmlCanon, stableJson, useBeforeUnloadWarning, useDirtyTracker } from '@/lib/useDirtyTracker';
import { ViewInStoreButton } from './ViewInStoreButton';
import { PreviewOnStoreButton } from './PreviewOnStoreButton';
import { resolveSlugForSubmit, slugFromText, slugPreviewPath } from '@/lib/slug';
import { noticeIfSlugAdjusted } from '@/lib/useSlugField';
import { CONTENT_LOCALE_LABELS } from '@/lib/contentLocales';

// ─────────────────────────────────────────
// Constants
// ─────────────────────────────────────────
const LOCALE_LABELS: Record<string, string> = CONTENT_LOCALE_LABELS;
const RTL_LOCALES = ['ar'];

/**
 * Flags of the video / story change keys: every field the editor keeps, so the
 * "changed since loaded" check does not depend on when the video config
 * (`features`) arrives. Payloads use the real flags (`mediaFlags`).
 */
const CHANGE_KEY_FLAGS = { allowFeaturedVideo: true, allowAutoplay: true } as const;

/** Pick a translation row preferring the store primary locale, then English, then the first available */
interface TranslationRow { locale: string; name?: string; label?: string }
const pickTranslation = (translations: TranslationRow[] | undefined, primaryLocale: string): TranslationRow | undefined =>
  translations?.find(tr => tr.locale === primaryLocale) ||
  translations?.find(tr => tr.locale === 'en') ||
  translations?.[0];

// ─────────────────────────────────────────
// Local API shapes (only the fields this form reads)
// ─────────────────────────────────────────
interface SelectOption { value: string; label: string }

interface ShippingProfile { id: string; name: string; is_default: boolean }

interface StoreResponse {
  language_config?: { primary_locale?: string; secondary_locales?: string[] } | null;
}

interface CategoryNode {
  id: string;
  slug: string;
  translations?: TranslationRow[];
  children?: CategoryNode[];
}

interface CategoryAttribute {
  id: string;
  name: string;
  type: string;
  is_required?: boolean;
  unit?: string | null;
  options?: string[] | null;
  translations?: TranslationRow[];
}

/** Attribute value as edited in the form: checkbox → boolean, everything else → string */
type AttrValue = string | boolean | null | undefined;

interface ProductImage {
  id: string;
  url: string;
  alt_text?: string;
  /** M170 A: alt text per language other than the store's primary one. */
  alt_translations?: Record<string, string> | null;
  is_featured?: boolean;
  variant_id?: string | null;
}

interface ProductTranslationRow {
  locale: string;
  title?: string | null;
  description?: string | null;
  // M4.4: null for products that never had one; absent on older API builds.
  short_description?: string | null;
  // P4 E2: owner-only confirmation email note; absent on older API builds.
  email_note?: string | null;
  // M159: display labels of the variant options in this locale; absent on
  // older API builds, null when none.
  variant_option_labels?: unknown;
  slug?: string | null;
  meta_title?: string | null;
  meta_desc?: string | null;
}

interface ProductVariantRow {
  id: string;
  options: Record<string, string>;
  price_adjustment?: number | string | null;
  compare_at_price?: number | string | null;
  sku?: string | null;
  stock_quantity: number | null;
  is_active: boolean;
  images?: { url: string }[];
}

interface ProductResponse {
  id: string;
  category_id?: string | null;
  product_type?: string | null;
  customization_type?: string | null;
  base_price?: number | string | null;
  compare_at_price?: number | string | null;
  cost_price?: number | string | null;
  sku?: string | null;
  track_inventory?: boolean | null;
  stock_quantity?: number | null;
  /** Present on an API with the column (P1 B2); null = unlimited. */
  max_per_order?: number | null;
  weight?: number | string | null;
  weight_unit?: string | null;
  status?: string | null;
  images?: ProductImage[];
  /** Product videos; always an array on an API that supports them. */
  videos?: ProductVideoOut[];
  custom_fields?: CustomField[];
  faqs?: Faq[];
  /** Customer stories; always an array on an API that supports them. */
  stories?: ProductStoryOut[];
  bundles?: { bundle_id: string }[];
  creator_categories?: {
    creator_category_id?: string | null;
    creator_category?: { id?: string | null } | null;
  }[];
  /** The linked collection that drives the storefront breadcrumb / URL path. */
  primary_creator_category_id?: string | null;
  shipping_profile_id?: string | null;
  // False = service / digital product (no shipping); missing = physical.
  requires_shipping?: boolean | null;
  tax_class_id?: string | null;
  tax_exempt?: boolean | null;
  // Feed data (feeds app, M5.6).
  gtin?: string | null;
  mpn?: string | null;
  brand?: string | null;
  google_product_category?: string | null;
  condition?: string | null;
  feed_excluded?: boolean | null;
  translations?: ProductTranslationRow[];
  variants?: ProductVariantRow[];
  variant_option_config?: VariantOption[] | null;
  attributes?: { template_id: string; value: AttrValue }[];
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <p data-field-error className="text-[11px] text-red-600 mt-1 flex items-center gap-1">
      <span>⚠</span> {msg}
    </p>
  );
}

interface ProductFormProps {
  mode: 'create' | 'edit';
  productId?: string;
  backUrl: string;
  postCreateUrl?: string;
}

// Translation state per locale. Each locale has its own slug — secondary
// locales can have a custom URL slug, otherwise we derive one (see save logic).
// `short_description` stays undefined until it was loaded or edited: the API
// keeps the stored value of a locale whose payload omits it (M4.4 X19).
type LocaleTranslation = {
  title: string;
  description: string;
  slug: string;
  short_description?: string;
  // Order confirmation email note (P4 E2), plain text. Undefined until it
  // was loaded or edited, like short_description: the API keeps the stored
  // note of a locale whose payload omits it.
  email_note?: string;
  // M159: display labels of the variant option names / values in this
  // locale. Undefined until loaded or edited: the API keeps the stored
  // labels of a locale whose payload omits them.
  variant_option_labels?: FormOptionLabels;
  // Per-locale SEO (product translation row).
  meta_title?: string;
  meta_desc?: string;
};

/**
 * Tiptap leaves `<p></p>` behind when cleared; markup without text is empty.
 * Media counts as content: an image-, embed- or video-only description is
 * not blank (M176, R6).
 */
const isBlankHtml = (html: string) => !hasRichContent(html);

export function ProductForm({ mode, productId, backUrl, postCreateUrl }: ProductFormProps) {
  const t = useTranslations();
  const apiError = useApiError();
  const describeIssues = useConfigIssueText();
  const { currency } = useCurrency();
  const { token, user } = useAuth();
  const isCreator = user?.role === 'CREATOR';
  const hasUser = !!user;
  const router = useRouter();
  const pathname = usePathname();
  // Personalization app (M4.1): only for the creator's own products (D2).
  const { apps: storeApps } = useStoreApps();
  const personalizationOn = isCreator && isAppEnabled(storeApps, 'personalization');

  // ── UI state ──────────────────────────────────────────────
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  // M180: the "Page content" card reports whether it is on screen (app on, or
  // content that can still be removed), which shows the header shortcut to it.
  const [pageContentVisible, setPageContentVisible] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  // Product option issues of a save (config errors, option still used by fields),
  // repeated next to the options card the form scrolls to.
  const [optionsError, setOptionsError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // ── Language config ───────────────────────────────────────
  const [primaryLocale, setPrimaryLocale] = useState('en');
  const [allLocales, setAllLocales] = useState<string[]>(['en']);
  const [activeLocale, setActiveLocale] = useState('en');
  // translations[locale] = { title, description, slug }
  const [translations, setTranslations] = useState<Record<string, LocaleTranslation>>({
    en: { title: '', description: '', slug: '' },
  });
  const [translatingLocale, setTranslatingLocale] = useState('');
  // M176: markup-preserving description translation and its "not translated" reason.
  const descTranslate = useDescriptionTranslate();
  // Locale the primary tab was seeded from when the store's language set no
  // longer covers the product's stored translations (see the seeding effect).
  const [seededFrom, setSeededFrom] = useState('');
  const seededRef = useRef(false);
  const [localeConfigLoaded, setLocaleConfigLoaded] = useState(false);

  // ── Other product fields ───────────────────────────────────
  const [categories, setCategories] = useState<SelectOption[]>([]);
  const [categoryAttrs, setCategoryAttrs] = useState<CategoryAttribute[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [productType, setProductType] = useState('TRADITIONAL');
  const [customizationType, setCustomizationType] = useState('');
  const [basePrice, setBasePrice] = useState('');
  const [comparePrice, setComparePrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sku, setSku] = useState('');
  const [trackInventory, setTrackInventory] = useState(false);
  const [stockQty, setStockQty] = useState('');
  // Max units of this product per order (empty = unlimited). The key is sent
  // only when set, or as null to clear a stored limit (see maxPerOrderPayload).
  const [maxPerOrder, setMaxPerOrder] = useState('');
  const [savedMaxPerOrder, setSavedMaxPerOrder] = useState('');
  const [serverHasMaxPerOrder, setServerHasMaxPerOrder] = useState(false);
  // Stored confirmation email note per content locale (P4 E2): emptying a
  // stored note sends null; an empty locale without one sends no key.
  const [savedEmailNotes, setSavedEmailNotes] = useState<Record<string, string>>({});
  // M159: option labels as stored per locale (decides null = clear on save).
  const [savedOptionLabels, setSavedOptionLabels] = useState<Record<string, FormOptionLabels>>({});
  const [weight, setWeight] = useState('');
  const [weightUnit, setWeightUnit] = useState('kg');
  // "Physical product" (Shopify): off = no shipping at checkout. The stored
  // value decides whether a save has to send the key at all.
  const [requiresShipping, setRequiresShipping] = useState(true);
  const [savedRequiresShipping, setSavedRequiresShipping] = useState(true);
  const [status, setStatus] = useState('DRAFT');
  const [attrValues, setAttrValues] = useState<Record<string, AttrValue>>({});
  const [images, setImages] = useState<ProductImage[]>([]);
  // Product videos (grid order). `serverHasVideos`: the editor GET returned a
  // `videos` array, so this API stores them and a save may send the field.
  const [videos, setVideos] = useState<EditorVideo[]>([]);
  const [serverHasVideos, setServerHasVideos] = useState(false);
  // Videos as loaded / last saved: a save sends `videos` only when they changed.
  const [savedVideosKey, setSavedVideosKey] = useState('[]');
  const [videoConfig, setVideoConfig] = useState<VideoUploadConfig | null>(null);
  const [mediaError, setMediaError] = useState('');
  const [variantOptions, setVariantOptions] = useState<VariantOption[]>([]);
  const [variants, setVariants] = useState<GeneratedVariant[]>([]);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  // Customer stories (display order). `serverHasStories`: the editor GET
  // returned a `stories` array, so this API stores them (an older one rejects
  // the key on save).
  const [stories, setStories] = useState<EditorStory[]>([]);
  const [serverHasStories, setServerHasStories] = useState(false);
  // Stories as loaded / last saved: an edit save sends `stories` only when they
  // changed (each sent story rewrites its row and translations server side).
  const [savedStoriesKey, setSavedStoriesKey] = useState('[]');
  // What the API accepts in a save (`features` of the video config; false on
  // an older API). The payloads use them; the change keys use CHANGE_KEY_FLAGS
  // so a config that loads after the product never makes the media "changed".
  const mediaFlags = videoFeatureFlags(videoConfig);
  const [storyRequest, setStoryRequest] = useState<StoryOpenRequest | null>(null);
  const [storiesError, setStoriesError] = useState('');
  const [bundleIds, setBundleIds] = useState<string[]>([]);
  const [creatorCategoryIds, setCreatorCategoryIds] = useState<string[]>([]);
  const [primaryCreatorCategoryId, setPrimaryCreatorCategoryId] = useState<string | null>(null);
  const [shippingProfiles, setShippingProfiles] = useState<ShippingProfile[]>([]);
  const [shippingProfileId, setShippingProfileId] = useState('');
  // Tax: platform + own-store classes; '' = the scope's default class.
  const [taxClasses, setTaxClasses] = useState<TaxClass[]>([]);
  const [taxClassId, setTaxClassId] = useState('');
  const [taxExempt, setTaxExempt] = useState(false);
  // Feed data (Google Merchant / Meta catalog): identifiers live on the
  // product whatever apps are on; the feeds app reads them.
  const [gtin, setGtin] = useState('');
  const [mpn, setMpn] = useState('');
  const [brand, setBrand] = useState('');
  const [googleProductCategory, setGoogleProductCategory] = useState('');
  const [condition, setCondition] = useState('new');
  const [feedExcluded, setFeedExcluded] = useState(false);
  // Persisted status / primary slug (edit mode): drive the header buttons and
  // the storefront link, which must reflect what is live, not unsaved edits.
  const [savedStatus, setSavedStatus] = useState('DRAFT');
  const [savedSlug, setSavedSlug] = useState('');
  // WP-style slug input: the primary slug follows the title while `slugAuto`
  // (new products only, until the user edits it). Locales whose slug the user
  // typed since the last sanitize are in `slugTypedRef` (sanitized on blur/save).
  const [slugAuto, setSlugAuto] = useState(mode === 'create');
  const slugTypedRef = useRef<Set<string>>(new Set());
  // Learns the rich-text editor's own re-serialisation of stored HTML so it
  // does not count as an unsaved change.
  const [htmlCanon] = useState(createHtmlCanon);
  const { productUrl, baseUrl } = useStorefrontUrl();

  const { pickAndUpload, uploading } = useImageUpload(token);

  // Media library (M179). Off (older API, store not in the rollout list, the
  // config request failed): every image button below behaves exactly as before.
  // The value follows the switch: when the listing reports the library off
  // during a session, the library buttons go away.
  const libraryEnabled = useMediaLibraryEnabled(!!token);
  // "This product" tab of the dialog: the images this form holds right now,
  // saved or not. The description editor gets its product context from here too.
  useMediaScope({
    productId: mode === 'edit' ? productId : undefined,
    getLocalItems: () =>
      collectLocalItems(
        {
          images,
          variants,
          options: variantOptions,
          descriptions: Object.values(translations).map((tr) => tr?.description),
        },
        // Every own host, as the API names them (legacy absolute rows).
        mediaOwnOrigins(),
      ),
  });
  /** A library pick in the shape the gallery and the variants take from an upload. */
  const pickFromLibrary = async (opts: { source: string; multiple: boolean; defaultTab: MediaTab; max?: number }) => {
    const picked = await pickMedia({
      kind: 'image',
      folder: 'products',
      multiple: opts.multiple,
      max: opts.max,
      defaultTab: opts.defaultTab,
      forceLibrary: true,
      context: { source: opts.source, ...(mode === 'edit' && productId ? { productId } : {}) },
    });
    return picked.map((item) => toUploadedImage(item, API_ORIGIN, mediaOwnOrigins()));
  };
  /** Variant, bulk variant and option value image: the dialog when the library is on, else the file picker. */
  const pickVariantImage = async () => {
    if (!libraryEnabled || !(await getMediaLibraryEnabled())) return pickAndUpload('products', false);
    return pickFromLibrary({ source: 'product-variant', multiple: false, defaultTab: 'product' });
  };
  const uiLocale = useLocale();

  // ── Helpers ───────────────────────────────────────────────
  const primaryTitle = translations[primaryLocale]?.title || '';
  // M159: options a display label can be given for (config order first).
  const optionList = optionListFor(variantOptions, variants);
  const translationPlaceholder = useTranslationPlaceholder();

  const setTransField = (locale: string, field: keyof LocaleTranslation, value: string) => {
    setTranslations(prev => ({
      ...prev,
      [locale]: { ...prev[locale], [field]: value },
    }));
  };

  // Provider price help: the platform commission taken from the base price
  // (null = unknown, the help text then omits the number).
  const [platformCommission, setPlatformCommission] = useState<number | null>(null);
  useEffect(() => {
    if (!token || !hasUser || isCreator) return;
    api<{ commission_type?: string; commission_value?: number | string }>('/admin/platform-config', { token })
      .then((cfg) => {
        const value = Number(cfg?.commission_value);
        if ((cfg?.commission_type ?? 'percentage') === 'percentage' && Number.isFinite(value)) {
          setPlatformCommission(value);
        }
      })
      .catch(() => {});
  }, [token, hasUser, isCreator]);

  // ── Fetch store language config ────────────────────────────
  useEffect(() => {
    if (!token || !hasUser) return;
    // Providers (and admins) have no store: their base products are sold by
    // stores in any content language, so they edit every platform content
    // locale with the platform fallback ('en') as primary.
    const localeConfig: Promise<{ primary: string; secondary: string[] }> = isCreator
      // Shared with the store link / storefront URL hook (one request per page).
      ? (fetchMyStore(token) as Promise<StoreResponse>).then(store => ({
          primary: store.language_config?.primary_locale || 'en',
          secondary: store.language_config?.secondary_locales || [],
        }))
      // Locales still in review (not yet public) are left out of this list.
      : Promise.resolve({
          primary: PLATFORM_PRIMARY_LOCALE,
          secondary: CONTENT_LOCALE_CODES.filter((l) => !isReviewLocale(l)),
        });
    localeConfig
      .then(({ primary, secondary }) => {
        const all = [primary, ...secondary.filter((l: string) => l !== primary)];
        setPrimaryLocale(primary);
        setAllLocales(all);
        setActiveLocale(primary);
        // Initialise empty slots for every configured locale, KEEPING rows for
        // locales that are no longer configured (a store that switched its
        // content language). The API replaces all translations on save, so
        // dropping them from state here would silently delete them.
        setTranslations(prev => {
          const next: Record<string, LocaleTranslation> = { ...prev };
          all.forEach(l => { if (!next[l]) next[l] = { title: '', description: '', slug: '' }; });
          return next;
        });
        setLocaleConfigLoaded(true);
      })
      .catch(() => {}); // no store yet — keep defaults
  }, [token, hasUser, isCreator]);

  // ── Fetch video upload config (null on an API without video routes) ──
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetchVideoConfig(token).then(cfg => { if (!cancelled) setVideoConfig(cfg); });
    return () => { cancelled = true; };
  }, [token]);

  // ── Fetch shipping profiles ────────────────────────────────
  useEffect(() => {
    if (!token) return;
    api<ShippingProfile[]>('/shipping/profiles', { token })
      .then(profiles => setShippingProfiles(Array.isArray(profiles) ? profiles : []))
      .catch(() => {});
  }, [token]);

  // ── Fetch tax classes (platform + caller's store) ──────────
  useEffect(() => {
    if (!token) return;
    api<TaxClass[]>('/taxes/classes', { token })
      .then(classes => setTaxClasses(Array.isArray(classes) ? classes : []))
      .catch(() => {});
  }, [token]);

  // ── Fetch categories ──────────────────────────────────────
  useEffect(() => {
    api<CategoryNode[]>('/categories').then(cats => {
      const flat: SelectOption[] = [];
      const flatten = (items: CategoryNode[], prefix = '') => {
        for (const c of items) {
          const name = pickTranslation(c.translations, primaryLocale)?.name || c.slug;
          flat.push({ value: c.id, label: prefix + name });
          if (c.children) flatten(c.children, prefix + '— ');
        }
      };
      flatten(Array.isArray(cats) ? cats : []);
      setCategories(flat);
    });
  }, [primaryLocale]);

  // ── Fetch product data (edit mode) ────────────────────────
  useEffect(() => {
    if (mode !== 'edit' || !token || !productId) return;
    api<ProductResponse>(`/products/${productId}`, { token }).then(p => {

      setCategoryId(p.category_id || '');
      setProductType(p.product_type || 'TRADITIONAL');
      setCustomizationType(p.customization_type || '');
      setBasePrice(String(p.base_price || ''));
      setComparePrice(p.compare_at_price ? String(p.compare_at_price) : '');
      setCostPrice(p.cost_price ? String(p.cost_price) : '');
      setSku(p.sku || '');
      setTrackInventory(p.track_inventory || false);
      setStockQty(p.stock_quantity ? String(p.stock_quantity) : '');
      setMaxPerOrder(maxPerOrderText(p.max_per_order));
      setSavedMaxPerOrder(maxPerOrderText(p.max_per_order));
      setServerHasMaxPerOrder(Object.prototype.hasOwnProperty.call(p, 'max_per_order'));
      setWeight(p.weight ? String(p.weight) : '');
      setWeightUnit(p.weight_unit || 'kg');
      setRequiresShipping(productRequiresShipping(p));
      setSavedRequiresShipping(productRequiresShipping(p));
      setStatus(p.status || 'DRAFT');
      setSavedStatus(p.status || 'DRAFT');
      setSavedSlug(pickProductSlug(p.translations, primaryLocale) || '');
      // Featured image first: the grid shows the storefront order.
      setImages(featuredFirst((p.images || []).filter((img) => !img.variant_id)));
      setServerHasVideos(Array.isArray(p.videos));
      const loadedVideos = Array.isArray(p.videos) ? p.videos.map(videoFromServer) : [];
      setVideos(loadedVideos);
      setSavedVideosKey(videosKey(loadedVideos, CHANGE_KEY_FLAGS));
      // Repeater children may arrive nested or flat; the editor works on a flat list.
      setCustomFields(flattenFieldTree(p.custom_fields));
      setFaqs(p.faqs || []);
      setServerHasStories(Array.isArray(p.stories));
      const loadedStories = Array.isArray(p.stories) ? p.stories.map(storyFromServer) : [];
      setStories(loadedStories);
      setSavedStoriesKey(storiesKey(loadedStories, CHANGE_KEY_FLAGS));
      setBundleIds((p.bundles || []).map((b: { bundle_id: string }) => b.bundle_id));
      // Pre-fill creator collections. API returns links of the shape
      // { creator_category_id, creator_category: {...} }; either field works.
      const linkedIds = (p.creator_categories || [])
        .map((link) => link?.creator_category?.id || link?.creator_category_id)
        .filter((id): id is string => typeof id === 'string');
      setCreatorCategoryIds(linkedIds);
      // Older products have no stored primary: the first linked collection is it.
      setPrimaryCreatorCategoryId(
        p.primary_creator_category_id && linkedIds.includes(p.primary_creator_category_id)
          ? p.primary_creator_category_id
          : linkedIds[0] ?? null,
      );
      setShippingProfileId(p.shipping_profile_id || '');
      setTaxClassId(p.tax_class_id || '');
      setTaxExempt(!!p.tax_exempt);
      setGtin(p.gtin || '');
      setMpn(p.mpn || '');
      setBrand(p.brand || '');
      setGoogleProductCategory(p.google_product_category || '');
      setCondition(p.condition || 'new');
      setFeedExcluded(!!p.feed_excluded);

      // Populate translations for all configured locales
      const loadedNotes: Record<string, string> = {};
      (p.translations || []).forEach((t) => {
        const note = emailNoteText(t);
        if (note !== undefined) loadedNotes[t.locale] = note;
      });
      setSavedEmailNotes(loadedNotes);
      const loadedLabels: Record<string, FormOptionLabels> = {};
      (p.translations || []).forEach((t) => {
        const labels = labelsFromRow(t);
        if (labels !== undefined) loadedLabels[t.locale] = labels;
      });
      setSavedOptionLabels(loadedLabels);
      setTranslations(prev => {
        const next = { ...prev };
        (p.translations || []).forEach((t) => {
          next[t.locale] = {
            title: t.title || '',
            description: t.description || '',
            slug: t.slug || '',
            ...('short_description' in t ? { short_description: t.short_description || '' } : {}),
            ...(t.locale in loadedNotes ? { email_note: loadedNotes[t.locale] } : {}),
            ...(t.locale in loadedLabels ? { variant_option_labels: loadedLabels[t.locale] } : {}),
            meta_title: t.meta_title || '',
            meta_desc: t.meta_desc || '',
          };
        });
        return next;
      });

      // Variants
      const variantRows = p.variants ?? [];
      if (variantRows.length > 0) {
        // Use persisted config if available (preserves styles, colorMap, etc.)
        if (Array.isArray(p.variant_option_config) && p.variant_option_config.length > 0) {
          setVariantOptions(p.variant_option_config);
        } else {
          // Fallback: reconstruct from variant data (old products without config)
          const optionNames = Object.keys(variantRows[0]!.options || {});
          const opts: VariantOption[] = optionNames.map(name => {
            const vals = variantRows.map((v) => String(v.options[name] || '')).filter(Boolean);
            return { name, style: 'text' as const, values: Array.from(new Set(vals)) };
          });
          setVariantOptions(opts);
        }
        const variantImageMap: Record<string, string> = {};
        (p.images || []).forEach((img) => {
          if (img.variant_id) variantImageMap[img.variant_id] = img.url;
        });
        setVariants(variantRows.map((v) => ({
          id: v.id,
          _key: v.id || `v-${Date.now()}-${Math.random()}`,
          options: v.options,
          price: Number(p.base_price) + (Number(v.price_adjustment) || 0),
          compare_at_price: v.compare_at_price ? Number(v.compare_at_price) : 0,
          sku: v.sku || '',
          stock_quantity: v.stock_quantity,
          is_active: v.is_active,
          image_url: variantImageMap[v.id] || v.images?.[0]?.url || undefined,
        })));
      }

      const av: Record<string, AttrValue> = {};
      (p.attributes || []).forEach((a) => { av[a.template_id] = a.value; });
      setAttrValues(av);
    }).catch(console.error).finally(() => setLoading(false));
  }, [mode, token, productId, primaryLocale]);

  // ── Fetch attrs when category changes ─────────────────────
  useEffect(() => {
    if (!categoryId) { setCategoryAttrs([]); return; }
    api<CategoryAttribute[]>(`/categories/${categoryId}/attributes`)
      .then(attrs => setCategoryAttrs(Array.isArray(attrs) ? attrs : []))
      .catch(() => setCategoryAttrs([]));
  }, [categoryId]);

  // ── Seed an empty primary tab from an orphan translation ──
  // A store that switched its primary content language leaves older products
  // translated only under the previous locale; every configured-locale tab
  // then comes up empty and the product looks like it lost its name. Seed the
  // primary tab once from the best available row (en, then any) so the
  // creator sees the content and can store it under the current language —
  // the original row stays in state and is re-sent on save.
  useEffect(() => {
    if (mode !== 'edit' || loading || !localeConfigLoaded || seededRef.current) return;
    if (translations[primaryLocale]?.title?.trim()) return;
    const donor =
      (translations['en']?.title?.trim() ? 'en' : undefined) ||
      Object.keys(translations).find((l) => l !== primaryLocale && translations[l]?.title?.trim());
    if (!donor) return;
    seededRef.current = true;
    setSeededFrom(donor);
    setTranslations((prev) => ({ ...prev, [primaryLocale]: { ...prev[donor]! } }));
  }, [mode, loading, localeConfigLoaded, translations, primaryLocale]);

  // ── Auto-slug from primary locale title (WP sanitize_title) ─
  useEffect(() => {
    if (!slugAuto) return;
    const auto = slugFromText(primaryTitle, primaryLocale);
    if ((translations[primaryLocale]?.slug || '') !== auto) setTransField(primaryLocale, 'slug', auto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryTitle, slugAuto, primaryLocale]);

  // Slug input handlers: free typing, sanitized when the field loses focus.
  const handleSlugInput = (locale: string, raw: string) => {
    slugTypedRef.current.add(locale);
    if (locale === primaryLocale) setSlugAuto(false);
    setTransField(locale, 'slug', raw);
  };
  const handleSlugBlur = (locale: string) => {
    const raw = translations[locale]?.slug || '';
    if (!raw.trim()) {
      slugTypedRef.current.delete(locale);
      // An emptied primary slug follows the title again (as WP regenerates it).
      if (locale === primaryLocale) setSlugAuto(true);
      else setTransField(locale, 'slug', '');
      return;
    }
    if (!slugTypedRef.current.has(locale)) return;
    const clean = slugFromText(raw, primaryLocale);
    // Keep unusable text visible so the validation message can point at it.
    if (!clean) return;
    slugTypedRef.current.delete(locale);
    setTransField(locale, 'slug', clean);
  };

  // ── Unsaved changes ───────────────────────────────────────
  // Everything a save sends, normalised so equivalent values compare equal
  // (empty locale slots, blank rich text, local-only keys such as _key).
  // In edit mode custom fields and FAQs write through immediately, so they
  // are not part of the form's unsaved state.
  const richText = (html: string | undefined) => {
    const v = htmlCanon.canon(html);
    return isBlankHtml(v) ? '' : v;
  };
  const makeSnapshot = (statusOverride?: string, trOverride?: Record<string, LocaleTranslation>) => {
    const trans: Record<string, unknown> = {};
    for (const [locale, tr] of Object.entries(trOverride ?? translations)) {
      const row = {
        title: tr?.title || '',
        description: richText(tr?.description),
        short_description: richText(tr?.short_description),
        email_note: (tr?.email_note || '').trim(),
        option_labels: labelsKey(tr?.variant_option_labels, optionList),
        slug: tr?.slug || '',
        meta_title: tr?.meta_title || '',
        meta_desc: tr?.meta_desc || '',
      };
      if (row.title || row.description || row.short_description || row.email_note || row.option_labels || row.slug || row.meta_title || row.meta_desc) trans[locale] = row;
    }
    return stableJson({
      trans,
      categoryId, productType, customizationType, basePrice, comparePrice, costPrice, sku,
      trackInventory, stockQty, maxPerOrder: maxPerOrder.trim(), weight, weightUnit, requiresShipping, status: statusOverride ?? status,
      attrs: Object.fromEntries(Object.entries(attrValues).filter(([, v]) => v !== '' && v != null)),
      images: images.map(img => ({
        url: img.url,
        alt: img.alt_text || '',
        alts: altTranslationsSnapshot(img, primaryLocale),
        featured: !!img.is_featured,
      })),
      // No row ids: adopting the stored ids after a save is not an edit.
      videos: videos.map(v => ({
        kind: v.kind, url: v.url, poster: v.poster_url || '', alt: v.alt, position: v.position,
        autoplay: v.autoplay, loop: v.autoplay && v.loop,
      })),
      stories: storiesKey(stories, CHANGE_KEY_FLAGS),
      variantOptions,
      variants: variants.map(v => ({
        options: v.options,
        price: v.price,
        compare: v.compare_at_price || 0,
        sku: v.sku || '',
        stock: v.stock_quantity ?? null,
        active: v.is_active,
        image: v.image_url || '',
      })),
      bundleIds, creatorCategoryIds, primaryCreatorCategoryId, shippingProfileId, taxClassId, taxExempt,
      gtin, mpn, brand, googleProductCategory, condition, feedExcluded,
      ...(mode === 'create' ? { customFields, faqs } : {}),
    });
  };
  const { dirty, saveToken, markSaved } = useDirtyTracker(loading ? null : makeSnapshot());
  useBeforeUnloadWarning(dirty && !saving);

  // ── Auto-translate to target locale ───────────────────────
  const handleTranslateTo = async (targetLocale: string) => {
    if (!primaryTitle.trim() || translatingLocale) return;
    setTranslatingLocale(targetLocale);
    try {
      const res = await api<{ translated: string }>('/translations/translate-text', {
        method: 'POST',
        token: token ?? undefined,
        body: JSON.stringify({ text: primaryTitle, source_locale: primaryLocale, target_locale: targetLocale }),
      });
      if (res.translated) setTransField(targetLocale, 'title', res.translated);
      // M176: the description keeps its tags, images and videos. Only an
      // empty target is filled, so hand-written text is never replaced.
      const sourceDescription = translations[primaryLocale]?.description || '';
      if (!isBlankHtml(sourceDescription) && isBlankHtml(translations[targetLocale]?.description || '')) {
        const html = await descTranslate.translate({
          token,
          html: sourceDescription,
          sourceLocale: primaryLocale,
          targetLocale,
          media: isCreator ? 'full' : 'images',
        });
        if (html) setTransField(targetLocale, 'description', html);
      }
    } catch (err) {
      setError(apiError(err));
    } finally {
      setTranslatingLocale('');
    }
  };

  // ── Validation ────────────────────────────────────────────
  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!primaryTitle.trim()) errs.title = t('product.errTitleRequired');
    else if (!resolveSlugForSubmit({
      slug: translations[primaryLocale]?.slug,
      typed: slugTypedRef.current.has(primaryLocale),
      title: primaryTitle,
      locale: primaryLocale,
    })) errs.slug = t('common.slug.errUnusable');
    if (!categoryId)          errs.categoryId = t('product.errCategoryRequired');
    if (!basePrice || parseFloat(basePrice) <= 0)
                              errs.basePrice = t('product.errPricePositive');
    if (productType === 'CUSTOMIZABLE' && !customizationType)
                              errs.customizationType = t('product.errSelectCustomization');
    if (comparePrice && parseFloat(comparePrice) <= parseFloat(basePrice || '0'))
                              errs.comparePrice = t('product.errComparePrice');
    if (gtin.trim() && !isValidGtin(gtin.trim()))
                              errs.gtin = t('product.errGtinInvalid');
    if (parseMaxPerOrder(maxPerOrder) === 'invalid')
                              errs.maxPerOrder = t('product.errMaxPerOrder', { min: MAX_PER_ORDER_MIN, max: MAX_PER_ORDER_MAX });
    // A video needs at least one product-level image (the first slot is an image).
    if (videosNeedImage(images.length, videos.length)) errs.media = t('image.videoRequiresImage');
    // The video shown first needs a poster (cannot normally happen: the grid enforces it).
    else if (featuredVideoMissingPoster(videos, mediaFlags)) errs.media = t('image.featuredVideoNeedsPoster');
    setMediaError(errs.media || '');
    categoryAttrs.filter(a => a.is_required).forEach(a => {
      const val = attrValues[a.id];
      if (val === '' || val == null || val === false)
        errs[`attr_${a.id}`] = t('product.errFieldRequired', { field: pickTranslation(a.translations, primaryLocale)?.label || a.name });
    });
    // SEO fields of a secondary locale are saved only with that locale's
    // title, so block the save instead of dropping them silently.
    const seoWithoutTitle = allLocales.filter((locale) => {
      if (locale === primaryLocale) return false;
      const tr = translations[locale];
      return !!(tr && !tr.title?.trim() && (tr.meta_title?.trim() || tr.meta_desc?.trim()));
    });
    seoWithoutTitle.forEach((locale) => {
      errs[`title_${locale}`] = t('product.errSeoNeedsTitle', {
        locale: LOCALE_LABELS[locale] || locale.toUpperCase(),
      });
    });
    // Jump to the first such locale's tab when the primary tab has no error.
    if (seoWithoutTitle.length > 0 && !errs.title && !errs.slug) setActiveLocale(seoWithoutTitle[0]);
    setFieldErrors(errs);
    // A story without media or name: open it (only when the stories are sent).
    const badStory = shouldSendStories({ mode, serverHasStories, storyCount: stories.length, changed: storiesKey(stories, CHANGE_KEY_FLAGS) !== savedStoriesKey })
      ? firstInvalidStory(stories)
      : null;
    if (Object.keys(errs).length === 0 && badStory) {
      const message = t(badStory.problem === 'mediaRequired' ? 'story.mediaRequired' : 'story.nameRequired');
      setError(message);
      openStoryWithError(badStory.index, message);
      return false;
    }
    if (Object.keys(errs).length > 0) {
      setError(t('product.fixErrorsBeforeSaving'));
      setTimeout(() => document.querySelector('[data-field-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return false;
    }
    return true;
  };

  // Scrolls to the customer stories card and opens one story with a message.
  const openStoryWithError = (index: number | null, message: string) => {
    setTimeout(() => document.getElementById('product-stories')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    if (index === null) {
      setStoriesError(message);
      return;
    }
    setStoriesError('');
    setStoryRequest(prev => ({ index, message, nonce: (prev?.nonce ?? 0) + 1 }));
  };

  // Scrolls to the media card (images and videos).
  const jumpToMedia = () => {
    setTimeout(() => document.getElementById('product-media')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  // Scrolls to the product options card (variant options / variation cards).
  const jumpToOptions = () => {
    setTimeout(() => document.getElementById('product-options')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  // ── Save ──────────────────────────────────────────────────
  // 'publish' saves as PUBLISHED, 'draft' as DRAFT, 'current' with the status
  // picked in the sidebar.
  const handleSave = async (intent: 'publish' | 'draft' | 'current' = 'current') => {
    if (!token) return;
    if (!validate()) return;
    const targetStatus = intent === 'publish' ? 'PUBLISHED' : intent === 'draft' ? 'DRAFT' : status;
    // Sanitize typed slugs (WP sanitize_title) and show them in the inputs.
    // Untouched stored slugs are sent as they are; the server normalizes too.
    const cleanTranslations: Record<string, LocaleTranslation> = { ...translations };
    for (const locale of slugTypedRef.current) {
      const tr = cleanTranslations[locale];
      if (!tr) continue;
      cleanTranslations[locale] = { ...tr, slug: slugFromText(tr.slug, primaryLocale) };
    }
    slugTypedRef.current.clear();
    setTranslations(cleanTranslations);
    // What this save persists (with its final status) and the interaction
    // count at its start, so edits made while it runs stay unsaved.
    let savedSnapshot = makeSnapshot(targetStatus, cleanTranslations);
    const interactionsAtStart = saveToken();
    setSaving(true);
    setError('');
    setOptionsError('');
    setMediaError('');
    setStoriesError('');
    setFieldErrors({});
    // Path prefix of the create-mode custom field being written, so a config
    // error names that field instead of an anonymous one.
    let failedFieldPrefix = '';

    try {
      const finalStatus = targetStatus;

      // WordPress slug rules (any script is kept; the store's primary locale
      // picks the accent folding). A locale's own slug wins; an empty one is
      // derived from its title, else the primary slug is reused.
      const primarySlug = resolveSlugForSubmit({
        slug: cleanTranslations[primaryLocale]?.slug,
        title: primaryTitle,
        locale: primaryLocale,
      });

      const translationsPayload = Object.entries(cleanTranslations)
        .filter(([, t]) => t.title.trim())
        .map(([locale, t]) => {
          const resolved = resolveSlugForSubmit({
            slug: t.slug,
            title: t.title,
            locale: primaryLocale,
            fallback: primarySlug,
          });
          return {
            locale,
            title: t.title,
            description: t.description || '',
            // Only when loaded or edited, so an untouched locale keeps its stored value.
            ...(t.short_description !== undefined
              ? { short_description: isBlankHtml(t.short_description) ? '' : t.short_description }
              : {}),
            // Only when set, or null to clear a stored note (no key otherwise).
            ...emailNotePayload(t.email_note, savedEmailNotes[locale]),
            // M159: only when loaded or edited, or null to clear stored labels.
            ...labelsPayload(t.variant_option_labels, savedOptionLabels[locale], optionList, isPrimaryLabelLocale(locale, primaryLocale)),
            slug: locale === primaryLocale ? primarySlug : resolved,
            meta_title: t.meta_title || undefined,
            meta_desc: t.meta_desc || undefined,
          };
        });

      // Variants and images ride along in the same request — the API syncs
      // them server-side in one transaction. Sending the existing variant id
      // lets the server update in place, keeping ids stable across saves.
      const variantsPayload = variants.map(v => ({
        id: v.id || undefined,
        options: v.options,
        price_adjustment: (v.price || 0) - (parseFloat(basePrice) || 0),
        compare_at_price: v.compare_at_price || undefined,
        sku: v.sku || undefined,
        stock_quantity: v.stock_quantity ?? undefined,
        is_active: v.is_active,
        image_url: v.image_url || undefined,
      }));
      const imagesPayload = images.map(img => ({
        url: img.url,
        alt_text: (img.alt_text || '').trim() || undefined,
        // M170 A: always explicit (an object or null), so a cleared text is
        // cleared; only older clients rely on the API carry-over.
        alt_translations: altTranslationsPayload(img, primaryLocale),
        is_featured: !!img.is_featured,
      }));

      const body: Record<string, unknown> = {
        category_id: categoryId,
        product_type: productType,
        customization_type: productType === 'CUSTOMIZABLE' ? customizationType : undefined,
        base_price: parseFloat(basePrice),
        compare_at_price: comparePrice ? parseFloat(comparePrice) : undefined,
        cost_price: costPrice ? parseFloat(costPrice) : undefined,
        sku: sku || undefined,
        track_inventory: trackInventory,
        // With variants the stock lives on the variant rows: the product-level
        // number is not sent, so a save never overwrites it with a stale value.
        stock_quantity: productStockPayload(stockQty, variants),
        ...maxPerOrderPayload(maxPerOrder, { mode, serverHasKey: serverHasMaxPerOrder, savedText: savedMaxPerOrder }),
        weight: weight ? parseFloat(weight) : undefined,
        weight_unit: weightUnit,
        // Only when off, or to switch a stored "off" back on (no key otherwise).
        // Weight and profile stay stored while the product needs no shipping.
        ...requiresShippingPayload(requiresShipping, { mode, savedValue: savedRequiresShipping }),
        variant_option_config: variantOptions.length > 0 ? variantOptions : undefined,
        shipping_profile_id: shippingProfileId || undefined,
        // null = default class of the scope (platform or store).
        tax_class_id: taxClassId || null,
        tax_exempt: taxExempt,
        // Feed data: '' clears the stored value (null); "new" is the default.
        gtin: gtin.trim() || null,
        mpn: mpn.trim() || null,
        brand: brand.trim() || null,
        google_product_category: googleProductCategory.trim() || null,
        condition: condition === 'new' ? null : condition,
        feed_excluded: feedExcluded,
        status: finalStatus,
        translations: translationsPayload,
        attributes: Object.entries(attrValues).filter(([, v]) => v !== '' && v != null).map(([tid, value]) => ({ template_id: tid, value })),
        variants: variantsPayload,
        images: imagesPayload,
        // Only for an API that stores videos (edit) or when videos were added
        // (create); otherwise the stored rows stay untouched.
        ...(shouldSendVideos({ mode, serverHasVideos, videoCount: videos.length, changed: videosKey(videos, CHANGE_KEY_FLAGS) !== savedVideosKey })
          ? { videos: videosPayload(videos, mediaFlags) }
          : {}),
        // Edit: only for an API that stores stories and only when they changed
        // (then the full list); create: only when stories were added.
        // Absent = stored rows untouched.
        ...(shouldSendStories({ mode, serverHasStories, storyCount: stories.length, changed: storiesKey(stories, CHANGE_KEY_FLAGS) !== savedStoriesKey })
          ? { stories: storiesPayload(stories, mediaFlags) }
          : {}),
        ...(isCreator ? { bundle_ids: bundleIds, creator_category_ids: creatorCategoryIds, primary_creator_category_id: primaryCreatorCategoryId } : {}),
      };

      // The server may suffix a duplicate slug (`-2`): show what it stored.
      const sentSlugs = new Map(translationsPayload.map((row) => [row.locale, row.slug]));
      const adoptServerSlugs = (rows: ProductTranslationRow[] | undefined): string | null => {
        let primaryStored: string | null = null;
        const next = { ...cleanTranslations };
        let changed = false;
        for (const row of rows ?? []) {
          const sent = sentSlugs.get(row.locale);
          if (!row.slug || sent === undefined) continue;
          if (row.locale === primaryLocale) primaryStored = row.slug;
          noticeIfSlugAdjusted(sent, row.slug);
          const current = next[row.locale];
          if (current && current.slug !== row.slug) {
            next[row.locale] = { ...current, slug: row.slug };
            changed = true;
          }
        }
        if (changed) {
          setTranslations(next);
          savedSnapshot = makeSnapshot(targetStatus, next);
        }
        return primaryStored;
      };

      let pid = productId;
      let storedPrimarySlug: string | null = null;
      if (mode === 'create') {
        const product = await api<Pick<ProductResponse, 'id' | 'translations'>>('/products', { method: 'POST', token: token ?? undefined, body: JSON.stringify(body) });
        pid = product.id;
        adoptServerSlugs(product?.translations);
      } else {
        const updated = await api<Pick<ProductResponse, 'variants' | 'translations' | 'videos' | 'stories'>>(`/products/${pid}`, { method: 'PUT', token, body: JSON.stringify(body) });
        // Adopt the stored ids of new videos (same order as sent) so the next
        // save updates them in place and keeps their created_at.
        const sentVideos = (body.videos as ReturnType<typeof videosPayload> | undefined) ?? null;
        const storedVideos = Array.isArray(updated?.videos) ? updated.videos : null;
        if (sentVideos) setSavedVideosKey(videosKey(videos, CHANGE_KEY_FLAGS));
        if (sentVideos && storedVideos && storedVideos.length === sentVideos.length) {
          const idByIndex = new Map(storedVideos.map((row, i) => [i, row]));
          const sentUrls = sentVideos.map(v => v.url);
          setVideos(prev => prev.map((v, i) => {
            const row = idByIndex.get(i);
            return !v.serverId && row && sentUrls[i] === v.url ? { ...v, serverId: row.id } : v;
          }));
        }
        // Same for new stories, so the next save updates them in place.
        const sentStories = (body.stories as ReturnType<typeof storiesPayload> | undefined) ?? null;
        if (sentStories) setSavedStoriesKey(storiesKey(stories, CHANGE_KEY_FLAGS));
        if (sentStories && Array.isArray(updated?.stories)) {
          const storedStories = updated.stories;
          setStories(prev => (prev.length === sentStories.length ? adoptStoryIds(prev, sentStories, storedStories) : prev));
        }
        storedPrimarySlug = adoptServerSlugs(updated?.translations);
        // Adopt the server-assigned ids for newly created variants so the next
        // save updates them in place instead of recreating them. Match on a
        // key-sorted options signature — jsonb does not preserve key order.
        const optionsKey = (o: Record<string, string>) =>
          JSON.stringify(Object.entries(o || {}).sort(([a], [b]) => a.localeCompare(b)));
        const serverVariants: ProductVariantRow[] = Array.isArray(updated?.variants) ? updated.variants : [];
        const idByOptions = new Map(serverVariants.map(sv => [optionsKey(sv.options), sv.id]));
        setVariants(prev => prev.map(v => ({
          ...v,
          id: idByOptions.get(optionsKey(v.options)) ?? v.id,
        })));
      }

      // Persist custom fields + FAQs that were accumulated locally during create.
      // In edit mode these write through their own managers immediately, so we
      // skip them here to avoid duplicates.
      if (pid && mode === 'create') {
        // Parents first so repeater children can point at their real id
        // (children carry the parent's temp id until then).
        const realIds = new Map<string, string>();
        // Local-only keys (temp id, order, parent link) and read-only preset keys are not sent.
        const dtoOf = (f: CustomField): Record<string, unknown> => {
          const copy: Record<string, unknown> = { ...f };
          for (const key of ['id', 'sort_order', 'parent_id', 'preset_key', 'preset_ref']) delete copy[key];
          return copy;
        };
        const topLevel = customFields.filter(f => !f.parent_id);
        for (let i = 0; i < topLevel.length; i++) {
          const field = topLevel[i]!;
          failedFieldPrefix = field.name;
          const created = await api<{ id?: string } | null>(`/products/${pid}/custom-fields`, {
            method: 'POST', token,
            body: JSON.stringify({ ...dtoOf(field), sort_order: i }),
          });
          if (field.id && created?.id) realIds.set(field.id, created.id);
        }
        // A sub-field's sort_order is its index within its own parent.
        const childIndex = new Map<string, number>();
        for (const field of customFields.filter(f => f.parent_id)) {
          const parentId = field.parent_id ? realIds.get(field.parent_id) : undefined;
          if (!parentId) continue;
          const index = childIndex.get(parentId) ?? 0;
          childIndex.set(parentId, index + 1);
          const parentName = customFields.find(f => f.id === field.parent_id)?.name;
          failedFieldPrefix = parentName ? `${parentName}.children[${index}]` : field.name;
          await api(`/products/${pid}/custom-fields`, {
            method: 'POST', token,
            body: JSON.stringify({ ...dtoOf(field), parent_id: parentId, sort_order: index }),
          });
        }
        failedFieldPrefix = '';
        for (let i = 0; i < faqs.length; i++) {
          const faq = faqs[i]!;
          if (faq.id) continue;
          await api(`/products/${pid}/faqs`, {
            method: 'POST', token,
            body: JSON.stringify({ sort_order: i, translations: faq.translations }),
          });
        }
      }

      if (mode === 'create') {
        router.push(postCreateUrl ? `${postCreateUrl}/${pid}` : `/provider/products/${pid}`);
      } else {
        // The sidebar status follows what was saved (Publish / Switch to draft).
        setStatus(finalStatus);
        setSavedStatus(finalStatus);
        setSavedSlug(storedPrimarySlug || primarySlug);
        setSavedMaxPerOrder(maxPerOrder.trim());
        setSavedRequiresShipping(requiresShipping);
        setSavedEmailNotes(prev => {
          const next = { ...prev };
          for (const [locale, tr] of Object.entries(cleanTranslations)) {
            if (tr?.email_note !== undefined && tr.title.trim()) next[locale] = tr.email_note.trim();
          }
          return next;
        });
        setSavedOptionLabels(prev => {
          const next = { ...prev };
          for (const [locale, tr] of Object.entries(cleanTranslations)) {
            if (tr?.variant_option_labels !== undefined && tr.title.trim() && !isPrimaryLabelLocale(locale, primaryLocale)) {
              next[locale] = tr.variant_option_labels;
            }
          }
          return next;
        });
        markSaved(savedSnapshot, interactionsAtStart);
        setSaved(t('product.productSaved'));
        setTimeout(() => setSaved(''), 3000);
      }
    } catch (err) {
      // Coded API errors (e.g. a custom field rejected while persisting the
      // create-mode fields) are translated; class-validator lists stay as-is.
      if (err instanceof ApiError && err.code === 'PERSONALIZATION_CONFIG_INVALID') {
        const issues = readConfigIssues(err.payload).map(issue => ({
          ...issue,
          path: failedFieldPrefix && issue.path ? `${failedFieldPrefix}.${issue.path}` : issue.path,
        }));
        const { lines, firstArea } = describeIssues(issues, { optionNames: variantOptions.map(o => o.name) });
        const text = [apiError(err), ...lines].join('\n');
        setError(text);
        if (firstArea === 'productOptions') {
          setOptionsError(text);
          jumpToOptions();
        }
      } else if (err instanceof ApiError && err.code === 'PERSONALIZATION_OPTION_IN_USE') {
        const fields = readErrorParamList(err.payload, 'fields');
        const options = readErrorParamList(err.payload, 'options');
        const detail = fields.length > 0
          ? t('product.optionInUseDetail', { options: options.join(', ') || '—', fields: fields.join(', ') })
          : '';
        const text = [apiError(err), detail].filter(Boolean).join('\n');
        setError(text);
        setOptionsError(text);
        jumpToOptions();
      } else if (err instanceof ApiError && err.code && err.code.startsWith('VIDEO_')) {
        // Product video refusals: shown on the media card, which is scrolled into view.
        const text = err.code === 'VIDEO_REQUIRES_IMAGE'
          ? t('image.videoRequiresImage')
          : err.code === 'VIDEO_LIMIT_EXCEEDED'
            ? t('image.videoLimitReached', { max: typeof err.payload?.max === 'number' ? err.payload.max : 3 })
            : apiError(err);
        setError(text);
        setMediaError(text);
        jumpToMedia();
      } else if (err instanceof ApiError && isStoryErrorCode(err.code)) {
        // Customer story refusals: the named story is opened with the message.
        const { key, values, index } = describeStoryError(err.code, err.payload, stories.length);
        const text = t.has(key) ? t(key, values) : apiError(err);
        setError(text);
        openStoryWithError(index, text);
      } else if (err instanceof ApiError && err.code && err.code.startsWith('PRODUCT_OPTION_LABELS_')) {
        // M159: option labels refused; open the language of the first issue
        // and scroll to the option labels.
        const text = apiError(err);
        setError(text);
        const locale = optionLabelsErrorLocale(err.payload);
        if (locale && locale !== primaryLocale) setActiveLocale(locale);
        setTimeout(() => document.getElementById('product-option-labels')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
      } else if (err instanceof ApiError && err.code === 'PRODUCT_IMAGE_ALT_INVALID') {
        // M170 A: an image alt text was refused; show the media card.
        setError(apiError(err));
        jumpToMedia();
      } else if (err instanceof ApiError && err.code === 'PRODUCT_GTIN_INVALID') {
        setFieldErrors(p => ({ ...p, gtin: t('product.errGtinInvalid') }));
        setError(t('product.errGtinInvalid'));
      } else if (err instanceof ApiError && err.code) setError(apiError(err));
      // M176 (R10): the description length cap, in plain words.
      else if (isDescriptionTooLong(err)) setError(t('components.rteDescriptionTooLong'));
      else if (err instanceof ApiError && Array.isArray(err.errors)) setError(err.errors.join(' · '));
      else setError((err instanceof Error && err.message) || t('product.failedToSave'));
    } finally {
      setSaving(false);
    }
  };

  // Re-reads the fields after a write (edit mode); children are flattened.
  const reloadCustomFields = async () => {
    if (!productId || !token) return;
    const p = await api<Pick<ProductResponse, 'custom_fields'>>(`/products/${productId}`, { token });
    setCustomFields(flattenFieldTree(p.custom_fields));
  };

  const handleAddCustomField = async (field: Omit<CustomField, 'sort_order'>) => {
    if (mode === 'edit' && productId && token) {
      await api(`/products/${productId}/custom-fields`, { method: 'POST', token: token ?? undefined, body: JSON.stringify(field) });
      await reloadCustomFields();
    } else {
      setCustomFields(prev => [...prev, { ...field, id: `temp-${Date.now()}`, sort_order: prev.length }]);
    }
  };

  const handleUpdateCustomField = async (fid: string, field: Omit<CustomField, 'sort_order'>) => {
    if (token && !fid.startsWith('temp-')) {
      await api(`/custom-fields/${fid}`, { method: 'PUT', token, body: JSON.stringify(field) });
      if (productId) {
        await reloadCustomFields();
        return;
      }
    }
    setCustomFields(prev => prev.map(f => f.id === fid ? { ...f, ...field, id: fid } : f));
  };

  const handleDeleteCustomField = async (fid: string) => {
    if (!window.confirm(t('customField.confirmDelete'))) return;
    if (token && !fid.startsWith('temp-')) {
      await api(`/custom-fields/${fid}`, { method: 'DELETE', token });
    }
    // Deleting a repeater also removes its children (cascade on the server).
    setCustomFields(prev => prev.filter(f => f.id !== fid && f.parent_id !== fid));
  };

  // New order of one sibling set (top-level fields or one repeater's children).
  // Applied optimistically; a refused order (e.g. PERSONALIZATION_CONFIG_INVALID
  // for a forward reference) restores the previous one and rethrows.
  const handleReorderCustomFields = async (orderedIds: string[]) => {
    const previous = customFields;
    const rank = new Map(orderedIds.map((id, i) => [id, i]));
    // Keep the array order in step too: create mode persists in array order.
    const slots = previous.flatMap((f, i) => (f.id && rank.has(f.id) ? [i] : []));
    const next = [...previous];
    orderedIds.forEach((id, i) => {
      const field = previous.find(f => f.id === id);
      if (field && slots[i] !== undefined) next[slots[i]!] = { ...field, sort_order: i };
    });
    setCustomFields(next);
    if (mode !== 'edit' || !productId || !token || orderedIds.some(id => id.startsWith('temp-'))) return;
    try {
      await api(`/products/${productId}/custom-fields/sort`, {
        method: 'PUT', token, body: JSON.stringify({ field_ids: orderedIds }),
      });
    } catch (err) {
      setCustomFields(previous);
      throw err;
    }
  };

  if (loading) return (
    <div className="flex justify-center py-12">
      <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
    </div>
  );

  const isRtl = RTL_LOCALES.includes(activeLocale);
  const hasMultipleLocales = allLocales.length > 1;

  // Header actions (WordPress-style): a live product with nothing to save
  // shows a muted "Published" state; edits turn it into "Update".
  const isEdit = mode === 'edit';
  const liveAndKept = isEdit && savedStatus === 'PUBLISHED' && status === 'PUBLISHED';
  const upToDate = isEdit && !dirty;
  const spinner = saving ? <Loader2 className="size-3.5 animate-spin" /> : null;
  // Server-side clone of the saved product (draft, "(Copy)" title, unique
  // slug); unsaved edits are not part of it, so a dirty form asks first. The
  // clone opens at this page's own route with the new id.
  const handleDuplicate = async () => {
    if (!productId || !token || duplicating) return;
    if (dirty && !window.confirm(t('product.unsavedLeaveConfirm'))) return;
    setDuplicating(true);
    try {
      const created = await api<{ id: string }>(`/products/${productId}/duplicate`, { method: 'POST', token });
      if (created?.id) router.push(pathname.replace(productId, created.id));
    } catch (err) {
      console.error('Duplicate failed:', err);
      alert(t('product.duplicateFailed'));
    } finally {
      setDuplicating(false);
    }
  };

  const confirmLeave = (e: React.MouseEvent) => {
    if (dirty && !window.confirm(t('product.unsavedLeaveConfirm'))) e.preventDefault();
  };

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <Link href={backUrl} onClick={confirmLeave} className="inline-flex items-center justify-center h-8 w-8 rounded-md hover:bg-muted transition">
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          </Link>
          <h1 className="text-xl font-semibold tracking-tight">
            {mode === 'create' ? t('product.addProduct') : primaryTitle || t('product.editProduct')}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saved ? (
            <span className="text-xs text-emerald-600 font-medium">{saved}</span>
          ) : isEdit && dirty ? (
            <span className="flex items-center gap-1.5 text-xs text-amber-700">
              <span className="size-1.5 rounded-full bg-amber-500" />
              {t('product.unsavedChanges')}
            </span>
          ) : null}
          {isEdit && isCreator && baseUrl && savedStatus === 'DRAFT' ? (
            // Saved draft: the storefront serves it to the owner only (edit-hint
            // hand-off); unsaved edits are not part of the preview.
            <PreviewOnStoreButton
              href={productUrl(savedSlug)}
              disabledHint={t('product.viewInStoreNoSlug')}
            />
          ) : isEdit && isCreator && baseUrl ? (
            <ViewInStoreButton
              href={savedStatus === 'PUBLISHED' ? productUrl(savedSlug) : null}
              disabledHint={
                savedStatus !== 'PUBLISHED'
                  ? t('product.viewInStoreNotPublished')
                  : t('product.viewInStoreNoSlug')
              }
            />
          ) : null}
          {isEdit && isCreator && pageContentVisible && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              onClick={() => document.getElementById(PRODUCT_CONTENT_CARD_ANCHOR)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              <LayoutList className="w-3.5 h-3.5" />
              {t('product.pageContent.headerAction')}
            </Button>
          )}
          {isEdit && (
            <Button variant="outline" size="sm" className="gap-1" onClick={handleDuplicate} disabled={duplicating || saving}>
              {duplicating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
              {t('product.duplicate')}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(backUrl)}
            disabled={isEdit && (!dirty || saving)}
          >
            {t('product.discard')}
          </Button>
          {liveAndKept ? (
            <Button variant="outline" size="sm" className="gap-1" onClick={() => handleSave('draft')} disabled={saving}>
              {t('product.switchToDraft')}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              onClick={() => handleSave('current')}
              disabled={saving || upToDate}
            >
              {spinner}
              {upToDate ? (
                <>
                  <Check className="size-3.5" />
                  {t('product.savedState')}
                </>
              ) : status === 'DRAFT' ? (
                t('product.saveDraft')
              ) : (
                t('product.save')
              )}
            </Button>
          )}
          {liveAndKept && upToDate ? (
            <Button
              size="sm"
              variant="secondary"
              className="gap-1 disabled:opacity-100 text-muted-foreground"
              disabled
              aria-label={t('product.publishedUpToDateHint')}
              title={t('product.publishedUpToDateHint')}
            >
              <Check className="size-3.5 text-emerald-600" />
              {t('product.publishedState')}
            </Button>
          ) : (
            <Button size="sm" className="gap-1" onClick={() => handleSave('publish')} disabled={saving}>
              {spinner}
              {liveAndKept ? t('product.update') : t('product.publish')}
            </Button>
          )}
        </div>
      </div>

      {error && <div role="alert" className="bg-red-50 text-red-600 text-xs p-3 rounded-lg border border-red-200 mb-4 whitespace-pre-line">{error}</div>}

      <div className="grid grid-cols-3 gap-6">
        {/* LEFT COLUMN */}
        <div className="col-span-2 space-y-5">

          {/* Title & Description — language tabs */}
          <Card className="shadow-none">
            {hasMultipleLocales && (
              <LocaleTabs
                className="px-6 pt-4"
                value={activeLocale}
                onChange={setActiveLocale}
                locales={allLocales}
                primaryLocale={primaryLocale}
                filled={filledLocales(allLocales, translations, (tr) => !!tr?.title?.trim())}
              />
            )}

            <CardContent className="pt-5 space-y-4">
              {seededFrom && (
                <div className="flex items-start gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{t('product.seededFromLocale', { locale: LOCALE_LABELS[seededFrom] || seededFrom.toUpperCase() })}</span>
                </div>
              )}
              {/* Translate button for secondary locales */}
              {activeLocale !== primaryLocale && (
                <div className="flex items-center justify-between p-2.5 bg-zinc-50 rounded-lg border border-dashed">
                  <span className="text-xs text-muted-foreground">
                    {t('product.autoTranslateFrom')}{' '}
                    <strong>{LOCALE_LABELS[primaryLocale] || primaryLocale}</strong>
                    {primaryTitle ? `: "${primaryTitle.substring(0, 40)}${primaryTitle.length > 40 ? '…' : ''}"` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTranslateTo(activeLocale)}
                    disabled={!!translatingLocale || !primaryTitle.trim()}
                    className="flex items-center gap-1 text-xs text-primary font-medium hover:underline disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ms-3"
                  >
                    {translatingLocale === activeLocale
                      ? <><Loader2 className="w-3 h-3 animate-spin" /> {t('product.translating')}</>
                      : <><Languages className="w-3 h-3" /> {t('product.autoTranslate')}</>}
                  </button>
                </div>
              )}

              {/* Title field */}
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('product.title')} {activeLocale === primaryLocale && <span className="text-red-500">*</span>}
                </Label>
                <Input
                  dir={isRtl ? 'rtl' : 'ltr'}
                  placeholder={translationPlaceholder({
                    locale: activeLocale,
                    primaryLocale,
                    baseValue: primaryTitle,
                    primaryPlaceholder: t('product.titlePlaceholder'),
                  })}
                  value={translations[activeLocale]?.title || ''}
                  onChange={e => {
                    setTransField(activeLocale, 'title', e.target.value);
                    if (activeLocale === primaryLocale && fieldErrors.title)
                      setFieldErrors(p => ({ ...p, title: '' }));
                    if (activeLocale !== primaryLocale && fieldErrors[`title_${activeLocale}`])
                      setFieldErrors(p => ({ ...p, [`title_${activeLocale}`]: '' }));
                  }}
                  className={(activeLocale === primaryLocale ? fieldErrors.title : fieldErrors[`title_${activeLocale}`]) ? 'border-red-400 focus-visible:ring-red-400' : ''}
                />
                <FieldError msg={activeLocale === primaryLocale ? fieldErrors.title : fieldErrors[`title_${activeLocale}`]} />
              </div>

              {/* Description field */}
              <div className="space-y-1.5">
                <Label className="text-xs">{t('common.description')}</Label>
                {/* M176: creators may add images, embeds and video. A provider's
                    product reaches every store that sells it: images only. */}
                <RichTextEditor
                  media={isCreator ? 'full' : 'images'}
                  dir={isRtl ? 'rtl' : 'ltr'}
                  content={translations[activeLocale]?.description || ''}
                  onChange={val => {
                    htmlCanon.learn(translations[activeLocale]?.description, val);
                    setTransField(activeLocale, 'description', val);
                  }}
                />
                <DescriptionLocaleTools
                  canCopy={
                    activeLocale !== primaryLocale
                    && isBlankHtml(translations[activeLocale]?.description || '')
                    && !isBlankHtml(translations[primaryLocale]?.description || '')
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

              {/* Short description per locale (M4.4), shown near add-to-cart on the storefront */}
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.shortDescription')}</Label>
                <RichTextEditor
                  preserve
                  dir={isRtl ? 'rtl' : 'ltr'}
                  content={translations[activeLocale]?.short_description || ''}
                  onChange={val => {
                    htmlCanon.learn(translations[activeLocale]?.short_description, val);
                    setTransField(activeLocale, 'short_description', val);
                  }}
                  placeholder={translationPlaceholder({
                    locale: activeLocale,
                    primaryLocale,
                    baseValue: translations[primaryLocale]?.short_description,
                    primaryPlaceholder: t('product.shortDescriptionPlaceholder'),
                  })}
                />
              </div>

              {/* Order confirmation email note per locale (P4 E2): plain
                  text under this product's line in that email only. */}
              <div className="space-y-1.5">
                <Label htmlFor="product-email-note" className="text-xs">{t('product.emailNote')}</Label>
                <Textarea
                  id="product-email-note"
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className="text-sm min-h-16"
                  maxLength={EMAIL_NOTE_MAX}
                  rows={2}
                  value={translations[activeLocale]?.email_note || ''}
                  onChange={e => setTransField(activeLocale, 'email_note', e.target.value)}
                  placeholder={
                    activeLocale === primaryLocale
                      ? t('product.emailNotePlaceholder')
                      : translations[primaryLocale]?.email_note || t('product.emailNotePlaceholder')
                  }
                />
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[10px] text-muted-foreground leading-snug">{t('product.emailNoteHelp')}</p>
                  <span className="text-[10px] text-muted-foreground tabular-nums shrink-0" dir="ltr">
                    {(translations[activeLocale]?.email_note || '').length}/{EMAIL_NOTE_MAX}
                  </span>
                </div>
              </div>

              {/* M159: option names / values in this language (display only;
                  the primary language holds the canonical names). */}
              {!isPrimaryLabelLocale(activeLocale, primaryLocale) && optionList.length > 0 && (
                <OptionLabelsEditor
                  optionList={optionList}
                  labels={translations[activeLocale]?.variant_option_labels}
                  onChange={(next) => setTranslations(prev => ({
                    ...prev,
                    [activeLocale]: { ...prev[activeLocale], variant_option_labels: next },
                  }))}
                  languageLabel={LOCALE_LABELS[activeLocale] || activeLocale}
                  hasTitle={!!translations[activeLocale]?.title?.trim()}
                  isRtl={isRtl}
                  colorMaps={Object.fromEntries(variantOptions.map(o => [o.name, o.style === 'color' ? o.colorMap : undefined]))}
                />
              )}

              {/* URL slug per locale (WordPress rules, any script). Leaving it
                  empty for a secondary locale derives it from that locale's
                  title, else reuses the primary slug. */}
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('product.urlSlug')}
                  {activeLocale === primaryLocale && <span className="text-red-500"> *</span>}
                </Label>
                <Input
                  dir="auto"
                  className="h-8 text-sm font-mono"
                  value={translations[activeLocale]?.slug || ''}
                  onChange={e => handleSlugInput(activeLocale, e.target.value)}
                  onBlur={() => handleSlugBlur(activeLocale)}
                  placeholder={
                    activeLocale === primaryLocale
                      ? ''
                      : translations[primaryLocale]?.slug || ''
                  }
                />
                {activeLocale === primaryLocale && <FieldError msg={fieldErrors.slug} />}
                {activeLocale === primaryLocale && baseUrl && (
                  <p className="text-[11px] text-muted-foreground break-all">
                    {t('common.slug.previewLabel')}:{' '}
                    <span className="font-mono text-foreground" dir="ltr">
                      {baseUrl}
                      {slugPreviewPath('/products', translations[primaryLocale]?.slug)}
                    </span>
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">{t('common.slug.hint')}</p>
              </div>
            </CardContent>
          </Card>

          {/* Images and videos */}
          <div id="product-media" className="scroll-mt-4" {...(mediaError ? { 'data-field-error': true } : {})}>
            <ImageGallery
              images={images}
              onChange={setImages}
              onPickAndUpload={(multiple) => pickAndUpload('products', multiple)}
              // Second button beside the upload; only with the media library on (M179).
              onPickFromLibrary={libraryEnabled
                ? () => pickFromLibrary({ source: 'product-gallery', multiple: true, max: 20, defaultTab: 'all' })
                : undefined}
              // Video covers live in the poster folder the API sweeps when unused.
              onPickPoster={() => pickAndUpload('video-posters', false)}
              uploading={uploading}
              videos={videos}
              onVideosChange={(next) => { setVideos(next); setMediaError(''); }}
              // Edit mode on an API without videos: no video UI, nothing is sent.
              videoConfig={mode === 'create' || serverHasVideos ? videoConfig : null}
              token={token}
              mediaError={mediaError}
            />
            {/* M170 A: alt text per image and language (hidden without images). */}
            <ImageAltEditor
              images={images}
              onChange={setImages}
              activeLocale={activeLocale}
              onLocaleChange={setActiveLocale}
              locales={allLocales}
              primaryLocale={primaryLocale}
              languageLabel={LOCALE_LABELS[activeLocale] || activeLocale}
              titleFallback={translations[activeLocale]?.title || translations[primaryLocale]?.title || ''}
              isRtl={isRtl}
            />
          </div>

          {/* Variants */}
          <div id="product-options" className="scroll-mt-4">
            {optionsError && <div role="alert" className="bg-red-50 text-red-600 text-xs p-3 rounded-lg border border-red-200 mb-3 whitespace-pre-line">{optionsError}</div>}
            <VariantManager
              options={variantOptions}
              onOptionsChange={setVariantOptions}
              variants={variants}
              onVariantsChange={setVariants}
              basePrice={parseFloat(basePrice) || 0}
              onPickImage={libraryEnabled ? pickVariantImage : () => pickAndUpload('products', false)}
              // The nested value dialog keeps the file picker (M179).
              onPickImageUpload={() => pickAndUpload('products', false)}
              uploading={uploading}
              personalization={personalizationOn}
              locales={allLocales}
              primaryLocale={primaryLocale}
            />
          </div>

          {/* Dynamic Attributes */}
          {categoryAttrs.length > 0 && (
            <Card className="shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  {t('product.specifications')}
                  <Badge variant="secondary" className="ms-2 text-[10px]">{t('product.fieldsCount', { count: categoryAttrs.length })}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4">
                  {categoryAttrs.map((attr) => {
                    const label = pickTranslation(attr.translations, primaryLocale)?.label || attr.name;
                    const errKey = `attr_${attr.id}`;
                    const clearErr = () => { if (fieldErrors[errKey]) setFieldErrors(p => ({ ...p, [errKey]: '' })); };
                    return (
                      <div key={attr.id} className="space-y-1.5">
                        <Label className="text-xs">{label} {attr.is_required && <span className="text-red-500">*</span>}</Label>
                        {attr.type === 'BOOLEAN' ? (
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" className="rounded accent-primary"
                              checked={!!attrValues[attr.id]}
                              onChange={e => { setAttrValues({ ...attrValues, [attr.id]: e.target.checked }); clearErr(); }} />
                            <span className="text-xs">{t('common.yes')}</span>
                          </label>
                        ) : attr.type === 'SELECT' && Array.isArray(attr.options) ? (
                          <SearchableSelect
                            value={(attrValues[attr.id] || '') as string}
                            onChange={v => { setAttrValues({ ...attrValues, [attr.id]: v }); clearErr(); }}
                            placeholder={t('product.selectField', { field: label })}
                            options={attr.options.map((o: string) => ({ value: o, label: o }))}
                          />
                        ) : (
                          <Input
                            className={`h-8 text-sm ${fieldErrors[errKey] ? 'border-red-400' : ''}`}
                            placeholder={attr.unit ? `(${attr.unit})` : ''}
                            value={(attrValues[attr.id] || '') as string}
                            onChange={e => { setAttrValues({ ...attrValues, [attr.id]: e.target.value }); clearErr(); }}
                          />
                        )}
                        <FieldError msg={fieldErrors[errKey]} />
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Customer Input Fields */}
          <CustomFieldManager
            fields={customFields}
            onAdd={handleAddCustomField}
            onUpdate={handleUpdateCustomField}
            onDelete={handleDeleteCustomField}
            onReorder={handleReorderCustomFields}
            locales={allLocales}
            primaryLocale={primaryLocale}
            personalization={personalizationOn}
            variantOptions={variantOptions}
            productId={mode === 'edit' ? productId : undefined}
            onFieldsChanged={reloadCustomFields}
          />

          {/* FAQ */}
          <Card className="shadow-none">
            <CardContent className="pt-5">
              <FaqManager
                productId={mode === 'edit' ? productId : undefined}
                faqs={faqs}
                onChange={setFaqs}
                locales={allLocales}
                primaryLocale={primaryLocale}
              />
            </CardContent>
          </Card>

          {/* Customer stories (saved with the product). Edit mode on an API
              without stories: no card, nothing is sent. */}
          {(mode === 'create' || serverHasStories) && (
            <Card id="product-stories" className="shadow-none scroll-mt-4">
              <CardContent className="pt-5">
                <StoriesManager
                  stories={stories}
                  onChange={(next) => { setStories(next); setStoriesError(''); }}
                  locales={allLocales}
                  primaryLocale={primaryLocale}
                  token={token}
                  videoConfig={videoConfig}
                  openRequest={storyRequest}
                  error={storiesError}
                />
              </CardContent>
            </Card>
          )}

          {/* Page content built in the page builder (M180): the creator's own
              products only. Renders nothing while the store app is off and
              the product has no content. */}
          {isCreator && (
            <ProductContentCard
              mode={mode}
              productId={productId}
              token={token}
              appEnabled={isAppEnabled(storeApps, 'product_content')}
              dirty={dirty}
              onVisibleChange={setPageContentVisible}
            />
          )}

          {/* SEO — per content locale (shares the active language tab) */}
          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.seo')}</CardTitle></CardHeader>
            {hasMultipleLocales && (
              <LocaleTabs
                className="px-6"
                value={activeLocale}
                onChange={setActiveLocale}
                locales={allLocales}
                primaryLocale={primaryLocale}
                filled={filledLocales(allLocales, translations, (tr) => !!(tr?.meta_title?.trim() || tr?.meta_desc?.trim()))}
              />
            )}
            <CardContent className="space-y-3 pt-3">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.pageTitle')}</Label>
                <Input
                  className="h-8 text-sm"
                  dir={isRtl ? 'rtl' : 'ltr'}
                  value={translations[activeLocale]?.meta_title || ''}
                  maxLength={255}
                  onChange={e => setTransField(activeLocale, 'meta_title', e.target.value)}
                />
              </div>
              <div className="space-y-1.5"><Label className="text-xs">{t('product.metaDescription')}</Label>
                <textarea
                  rows={2}
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                  value={translations[activeLocale]?.meta_desc || ''}
                  maxLength={1000}
                  onChange={e => setTransField(activeLocale, 'meta_desc', e.target.value)}
                />
              </div>
              {activeLocale !== primaryLocale && !translations[activeLocale]?.title?.trim() && (
                <p className="text-[10px] text-muted-foreground">{t('product.seoNeedsTitle')}</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-5">
          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('common.status')}</CardTitle></CardHeader>
            <CardContent>
              <SearchableSelect value={status} onChange={setStatus} options={[
                { value: 'DRAFT', label: t('product.statusDraft'), description: t('product.statusDraftDesc') },
                { value: 'PUBLISHED', label: t('product.statusPublished'), description: t('product.statusPublishedDesc') },
                { value: 'ARCHIVED', label: t('product.statusArchived'), description: t('product.statusArchivedDesc') },
              ]} />
            </CardContent>
          </Card>

          {/* Bundles — creator-only. Creator-owned products have no provider
              cost, so the picker shows no "below cost" warnings here. */}
          {isCreator && (
            <Card className="shadow-none">
              <CardContent className="pt-5">
                <BundlePicker
                  value={bundleIds}
                  onChange={setBundleIds}
                  productPricing={{
                    unitPrice: parseFloat(basePrice) || 0,
                    providerBasePrice: 0,
                  }}
                />
              </CardContent>
            </Card>
          )}

          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.productType')}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <label className="flex items-center gap-2.5 p-2.5 border rounded-lg cursor-pointer hover:bg-zinc-50 transition has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="pt" value="TRADITIONAL" checked={productType === 'TRADITIONAL'} onChange={() => setProductType('TRADITIONAL')} className="accent-primary" />
                <div><p className="text-xs font-medium">{t('product.traditional')}</p><p className="text-[10px] text-muted-foreground">{t('product.traditionalDesc')}</p></div>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 border rounded-lg cursor-pointer hover:bg-zinc-50 transition has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="pt" value="CUSTOMIZABLE" checked={productType === 'CUSTOMIZABLE'} onChange={() => setProductType('CUSTOMIZABLE')} className="accent-primary" />
                <div><p className="text-xs font-medium">{t('product.customizable')}</p><p className="text-[10px] text-muted-foreground">{t('product.customizableDesc')}</p></div>
              </label>
              {productType === 'CUSTOMIZABLE' && (
                <>
                  <SearchableSelect
                    value={customizationType}
                    onChange={v => { setCustomizationType(v); if (fieldErrors.customizationType) setFieldErrors(p => ({ ...p, customizationType: '' })); }}
                    placeholder={t('product.method')}
                    options={[
                      { value: 'PRINT', label: t('product.custPrint') }, { value: 'ENGRAVE', label: t('product.custEngrave') },
                      { value: 'PRINT_3D', label: t('product.cust3dPrint') }, { value: 'EMBROIDERY', label: t('product.custEmbroidery') },
                      { value: 'HANDMADE', label: t('product.custHandmade') }, { value: 'OTHER', label: t('product.custOther') },
                    ]}
                  />
                  <FieldError msg={fieldErrors.customizationType} />
                </>
              )}
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.pricing')}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.priceRequired')}</Label>
                <div className={`flex items-stretch rounded-lg border ${fieldErrors.basePrice ? 'border-red-400' : 'border-input'} overflow-hidden focus-within:ring-2 focus-within:ring-ring/40`}>
                  <span className="flex items-center px-2.5 bg-zinc-50 border-e text-[11px] font-semibold text-muted-foreground tracking-wide">{currency}</span>
                  <Input
                    type="number"
                    step="0.01"
                    className="h-8 text-sm border-0 rounded-none focus-visible:ring-0 focus-visible:border-0 shadow-none"
                    value={basePrice}
                    onChange={e => { setBasePrice(e.target.value); if (fieldErrors.basePrice) setFieldErrors(p => ({ ...p, basePrice: '' })); }}
                    placeholder="0.00"
                  />
                </div>
                <p className="text-[10px] text-muted-foreground leading-snug">
                  {/* A provider's price is the base stores pay; stores set the customer price. */}
                  {isCreator
                    ? t('product.priceHelp')
                    : platformCommission !== null
                      ? t('product.priceHelpProvider', { percent: platformCommission })
                      : t('product.priceHelpProviderNoPercent')}
                </p>
                <FieldError msg={fieldErrors.basePrice} />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.compareAt')}</Label>
                <div className={`flex items-stretch rounded-lg border ${fieldErrors.comparePrice ? 'border-red-400' : 'border-input'} overflow-hidden focus-within:ring-2 focus-within:ring-ring/40`}>
                  <span className="flex items-center px-2.5 bg-zinc-50 border-e text-[11px] font-semibold text-muted-foreground tracking-wide">{currency}</span>
                  <Input
                    type="number"
                    step="0.01"
                    className="h-8 text-sm border-0 rounded-none focus-visible:ring-0 focus-visible:border-0 shadow-none"
                    value={comparePrice}
                    onChange={e => { setComparePrice(e.target.value); if (fieldErrors.comparePrice) setFieldErrors(p => ({ ...p, comparePrice: '' })); }}
                    placeholder="0.00"
                  />
                </div>
                <p className="text-[10px] text-muted-foreground leading-snug">
                  {t('product.compareAtHelp')}
                </p>
                <FieldError msg={fieldErrors.comparePrice} />
              </div>

              <Separator />

              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.costPerItem')}</Label>
                <div className="flex items-stretch rounded-lg border border-input overflow-hidden focus-within:ring-2 focus-within:ring-ring/40">
                  <span className="flex items-center px-2.5 bg-zinc-50 border-e text-[11px] font-semibold text-muted-foreground tracking-wide">{currency}</span>
                  <Input
                    type="number"
                    step="0.01"
                    className="h-8 text-sm border-0 rounded-none focus-visible:ring-0 focus-visible:border-0 shadow-none"
                    value={costPrice}
                    onChange={e => setCostPrice(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
                <p className="text-[10px] text-muted-foreground leading-snug">
                  {t('product.costPerItemHelp')}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.inventory')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="rounded accent-primary" checked={trackInventory} onChange={e => setTrackInventory(e.target.checked)} />
                <span className="text-xs font-medium">{t('product.trackInventory')}</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label className="text-xs">{t('product.sku')}</Label><Input className="h-8 text-sm font-mono" value={sku} onChange={e => setSku(e.target.value)} /></div>
                {/* With variants the stock is sold from the variant rows, so the
                    product-level number is read-only: the sum of the active
                    variants, or "per variant" when one of them is untracked. */}
                {(() => {
                  const stock = variantStockSummary(variants);
                  if (stock.kind === 'product') {
                    return (
                      <div className="space-y-1.5"><Label className="text-xs">{t('product.quantity')}</Label><Input type="number" className="h-8 text-sm" value={stockQty} onChange={e => setStockQty(e.target.value)} /></div>
                    );
                  }
                  return (
                    <div className="space-y-1.5">
                      <Label htmlFor="product-quantity-variants" className="text-xs">{t('product.quantity')}</Label>
                      <Input
                        id="product-quantity-variants"
                        type="text"
                        readOnly
                        aria-readonly="true"
                        aria-describedby="product-quantity-variants-help"
                        className="h-8 text-sm bg-zinc-50 text-muted-foreground"
                        value={stock.kind === 'sum' ? String(stock.total) : t('product.quantityPerVariant')}
                      />
                      <p id="product-quantity-variants-help" className="text-[10px] text-muted-foreground leading-snug">
                        {stock.kind === 'sum' ? t('product.quantityFromVariantsHelp') : t('product.quantityPerVariantHelp')}
                      </p>
                    </div>
                  );
                })()}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="product-max-per-order" className="text-xs">{t('product.maxPerOrder')}</Label>
                <Input
                  id="product-max-per-order"
                  type="number"
                  inputMode="numeric"
                  min={MAX_PER_ORDER_MIN}
                  max={MAX_PER_ORDER_MAX}
                  step={1}
                  className={`h-8 text-sm ${fieldErrors.maxPerOrder ? 'border-red-400' : ''}`}
                  value={maxPerOrder}
                  placeholder={t('product.maxPerOrderPlaceholder')}
                  onChange={e => { setMaxPerOrder(e.target.value); if (fieldErrors.maxPerOrder) setFieldErrors(p => ({ ...p, maxPerOrder: '' })); }}
                />
                <FieldError msg={fieldErrors.maxPerOrder} />
                <p className="text-[10px] text-muted-foreground leading-snug">{t('product.maxPerOrderHelp')}</p>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.shipping')}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {/* "Physical product" (Shopify): off for services and digital
                  products. Profile and weight are hidden then, never cleared. */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="rounded accent-primary"
                    checked={requiresShipping}
                    onChange={e => setRequiresShipping(e.target.checked)}
                  />
                  <span className="text-xs font-medium">{t('product.physicalProduct')}</span>
                </label>
                {!requiresShipping && (
                  <p className="text-[10px] text-muted-foreground leading-snug">{t('product.physicalProductHelp')}</p>
                )}
              </div>
              {requiresShipping && (<>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.shippingProfile')}</Label>
                <SearchableSelect
                  value={shippingProfileId}
                  onChange={setShippingProfileId}
                  options={[
                    { value: '', label: t('product.useDefaultProfile') },
                    ...shippingProfiles.map(p => ({
                      value: p.id,
                      label: `${p.name}${p.is_default ? ` ${t('product.defaultSuffix')}` : ''}`,
                    })),
                  ]}
                  placeholder={t('product.selectShippingProfile')}
                />
                <p className="text-[10px] text-muted-foreground">
                  {t('product.manageProfilesIn')}{' '}
                  <Link href={isCreator ? '/creator/shipping' : '/provider/shipping'} className="text-primary hover:underline">
                    {t('product.shippingSettings')}
                  </Link>
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label className="text-xs">{t('product.weight')}</Label><Input type="number" step="0.01" className="h-8 text-sm" value={weight} onChange={e => setWeight(e.target.value)} /></div>
                <div className="space-y-1.5"><Label className="text-xs">{t('product.unit')}</Label>
                  <SearchableSelect value={weightUnit} onChange={setWeightUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'g', label: 'g' }, { value: 'lb', label: 'lb' }]} /></div>
              </div>
              </>)}
            </CardContent>
          </Card>

          {/* Tax — class picks which rate applies per country; exempt products
              are always taxed at 0 %. Empty selection = the scope default class. */}
          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.tax')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.taxClass')}</Label>
                {(() => {
                  // Store-scoped default wins over the platform default.
                  const scopeDefault = taxClasses.find(c => c.is_default && c.store_id) || taxClasses.find(c => c.is_default);
                  const defaultLabel = scopeDefault
                    ? t('product.taxClassDefaultNamed', { name: localizedTaxText(scopeDefault.name, uiLocale, scopeDefault.key) })
                    : t('product.taxClassDefault');
                  return (
                    <SearchableSelect
                      value={taxClassId}
                      onChange={setTaxClassId}
                      options={[
                        { value: '', label: defaultLabel },
                        ...taxClasses.map(c => ({
                          value: c.id,
                          label: localizedTaxText(c.name, uiLocale, c.key),
                          description: c.key,
                        })),
                      ]}
                      placeholder={defaultLabel}
                    />
                  );
                })()}
                <p className="text-[10px] text-muted-foreground">{t('product.taxClassHint')}</p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="rounded accent-primary" checked={taxExempt} onChange={e => setTaxExempt(e.target.checked)} />
                <span className="text-xs font-medium">{t('product.taxExempt')}</span>
              </label>
              <p className="text-[10px] text-muted-foreground">{t('product.taxExemptHint')}</p>
            </CardContent>
          </Card>

          {/* Feed data — identifiers the Google Merchant / Meta catalog feeds
              need (feeds app). Stored on the product; empty = not set. */}
          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.feedData')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-[10px] text-muted-foreground">{t('product.feedDataHint')}</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('product.feedGtin')}</Label>
                  <Input className="h-8 text-sm font-mono" inputMode="numeric" maxLength={14} value={gtin} onChange={e => { setGtin(e.target.value); if (fieldErrors.gtin) setFieldErrors(p => ({ ...p, gtin: '' })); }} placeholder="7310865004703" />
                  <FieldError msg={fieldErrors.gtin} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('product.feedMpn')}</Label>
                  <Input className="h-8 text-sm font-mono" maxLength={70} value={mpn} onChange={e => setMpn(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.feedBrand')}</Label>
                <Input className="h-8 text-sm" maxLength={70} value={brand} onChange={e => setBrand(e.target.value)} />
                <p className="text-[10px] text-muted-foreground">{t('product.feedBrandHint')}</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.feedGoogleCategory')}</Label>
                <Input className="h-8 text-sm" maxLength={191} value={googleProductCategory} onChange={e => setGoogleProductCategory(e.target.value)} placeholder="1604" />
                <p className="text-[10px] text-muted-foreground">{t('product.feedGoogleCategoryHint')}</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('product.feedCondition')}</Label>
                <SearchableSelect
                  value={condition}
                  onChange={setCondition}
                  options={[
                    { value: 'new', label: t('product.feedConditionNew') },
                    { value: 'refurbished', label: t('product.feedConditionRefurbished') },
                    { value: 'used', label: t('product.feedConditionUsed') },
                  ]}
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="rounded accent-primary" checked={feedExcluded} onChange={e => setFeedExcluded(e.target.checked)} />
                <span className="text-xs font-medium">{t('product.feedExcluded')}</span>
              </label>
              <p className="text-[10px] text-muted-foreground">{t('product.feedExcludedHint')}</p>
            </CardContent>
          </Card>

          {/* Collections — creator-only; groups this product into the creator's
              own store collections (Shopify-style). */}
          {isCreator && (
            <Card className="shadow-none">
              <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.collections')}</CardTitle></CardHeader>
              <CardContent>
                <div>
                  <Label className="text-xs">{t('product.collections')}</Label>
                  <p className="text-xs text-muted-foreground mb-2">
                    {t('product.collectionsHelp')}
                  </p>
                  <CollectionTreePicker
                    scope="public"
                    value={creatorCategoryIds}
                    onChange={setCreatorCategoryIds}
                    primaryId={primaryCreatorCategoryId}
                    primaryLocale={primaryLocale}
                    onPrimaryChange={setPrimaryCreatorCategoryId}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Tags (INTERNAL collections): never shown in the store, kept apart
              from the storefront collections. Same id list as above; new
              tags are created inline from the picker's search box. */}
          {isCreator && (
            <Card className="shadow-none">
              <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.internalCategories')}</CardTitle></CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground mb-2">{t('product.internalCategoriesHelp')}</p>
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
          )}

          {/* Marketplace category (platform catalog): last, after the
              store's own collections and tags. */}
          <Card className="shadow-none">
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">{t('product.category')}</CardTitle></CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground mb-2">{t('product.categoryHelp')}</p>
              <SearchableSelect
                value={categoryId}
                onChange={v => { setCategoryId(v); if (fieldErrors.categoryId) setFieldErrors(p => ({ ...p, categoryId: '' })); }}
                placeholder={t('common.select')} searchPlaceholder={t('common.searchEllipsis')}
                options={categories}
              />
              <FieldError msg={fieldErrors.categoryId} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
