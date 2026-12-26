// ── Store checkout settings (M5 W2-A, M5-PLAN §4 M5.1) ───────────────────────
// Dashboard mirror of `multi-stores-api/src/modules/stores/checkout-settings.ts`
// (the API validates; this file only shapes the form and the PUT body).
// `null` on the store means "platform defaults" = today's behaviour.

export const AFTER_ADD_TO_CART = ['stay', 'cart', 'checkout'] as const;
export type AfterAddToCart = (typeof AFTER_ADD_TO_CART)[number];

export const RETURN_MODES = ['button', 'auto'] as const;
export type ReturnMode = (typeof RETURN_MODES)[number];

export interface CheckoutSettings {
  after_add_to_cart: AfterAddToCart;
  phone_required: boolean;
  pay_button_label: Record<string, string> | null;
  coupon_param: string[];
  coupon_autoapply: boolean;
  // External site return (headless booking P3). Sent only when the store has
  // (or had) an external site, so other stores keep the exact former body.
  external_site_url?: string | null;
  return_url?: string | null;
  return_mode?: ReturnMode;
  back_label?: Record<string, string> | null;
  // Focused storefront: sent as true when on, and as false only to turn a
  // stored one off (the API keeps the stored value when the key is omitted).
  external_focus?: boolean;
  // Store without customer accounts: sent as true when on, and as false only
  // to turn a stored one off (omitted = the API keeps the stored value).
  no_customer_accounts?: boolean;
  // Show the shipping cost on the product page: sent as true when on, and as
  // false only to turn a stored one off (omitted = the API keeps it).
  show_shipping_early?: boolean;
  // Label of the "return to the website after payment" button per locale.
  // Sent only next to a site; null only to clear a stored one.
  return_label?: Record<string, string> | null;
  // Address on the store's own website that is told to drop its cache when
  // store data changes. Sent when filled, and as '' only to clear a stored
  // one (omitted = the API keeps it). Never part of the public storefront.
  external_revalidate_url?: string;
  // Look of the focused product page. Sent as 'goods' when chosen, and as
  // 'booking' only to reset a stored choice (omitted = the API keeps it).
  focus_product_layout?: FocusProductLayout;
  // Terms, returns and privacy links at checkout: sent as true when on, and
  // as false only to turn a stored one off (omitted = the API keeps it).
  checkout_legal_links?: boolean;
  // Mandatory terms checkbox at checkout (M190): sent as true when on, and as
  // false only to turn a stored one off (omitted = the API keeps it).
  terms_checkbox?: boolean;
  // Its links and version label: sent when filled, and as '' only to clear a
  // stored one (omitted = the API keeps it). Kept while the checkbox is off.
  terms_url?: string;
  privacy_url?: string;
  refund_url?: string;
  terms_version?: string;
  // Kustom checkout heading logo. Sent as swish / none when chosen, and as
  // 'klarna' only to reset a stored choice (omitted = the API keeps it).
  checkout_badge?: CheckoutBadge;
  // One line under that heading per locale; null only to clear a stored one.
  checkout_note?: Record<string, string> | null;
}

/** Looks of the focused product page; 'booking' is the standard one. */
export const FOCUS_PRODUCT_LAYOUTS = ['booking', 'goods'] as const;
export type FocusProductLayout = (typeof FOCUS_PRODUCT_LAYOUTS)[number];

/** Logo in the heading of the Kustom checkout ("Betala med [logo]"). */
export const CHECKOUT_BADGES = ['klarna', 'swish', 'none'] as const;
export type CheckoutBadge = (typeof CHECKOUT_BADGES)[number];
export const MAX_CHECKOUT_NOTE = 140;

export const DEFAULT_CHECKOUT_SETTINGS: Readonly<CheckoutSettings> = Object.freeze({
  after_add_to_cart: 'stay',
  phone_required: false,
  pay_button_label: null,
  coupon_param: ['coupon'],
  coupon_autoapply: false,
});

/** What the merchant edits: labels per locale as a flat map, params as text. */
export interface CheckoutSettingsForm {
  after_add_to_cart: AfterAddToCart;
  phone_required: boolean;
  pay_button_label: Record<string, string>;
  /** Comma / space separated query keys, e.g. "coupon, coupon1". */
  coupon_param_text: string;
  coupon_autoapply: boolean;
  /** The store's own website ('' = none). */
  external_site_url: string;
  /** After-payment target on that site ('' = the site URL); may hold
   *  {order_number} and {locale}. */
  return_url: string;
  return_mode: ReturnMode;
  /** "Back to site" label per store locale. */
  back_label: Record<string, string>;
  /** Focused storefront: present (true) only when on, so the form of every
   *  store without it is the former one. Needs a website address. */
  external_focus?: boolean;
  /** Look of the focused product page: present only as 'goods'. Kept while
   *  the focused storefront is off, so switching it back on restores it. */
  focus_product_layout?: Exclude<FocusProductLayout, 'booking'>;
  /** Store without customer accounts: present (true) only when on. Does not
   *  need a website address. */
  no_customer_accounts?: boolean;
  /** Shipping cost on the product page: present (true) only when on. */
  show_shipping_early?: boolean;
  /** Terms, returns and privacy links at checkout: present (true) only when on. */
  checkout_legal_links?: boolean;
  /** Mandatory terms checkbox at checkout: present (true) only when on. */
  terms_checkbox?: boolean;
  /** Links and version label of that checkbox, as typed: each present only
   *  while it has text. Kept while the checkbox is off, so switching it back
   *  on restores them. */
  terms_url?: string;
  privacy_url?: string;
  refund_url?: string;
  terms_version?: string;
  /** Label of the return button on the paid confirmation page per store
   *  locale: present only while at least one locale has text. */
  return_label?: Record<string, string>;
  /** Cache notification address on the store's own website, as typed:
   *  present only while it has text. Needs a website address. */
  external_revalidate_url?: string;
  /** Heading logo: present only as swish / none (absent = Klarna). */
  checkout_badge?: Exclude<CheckoutBadge, 'klarna'>;
  /** Line under the heading per store locale: present only with text. */
  checkout_note?: Record<string, string>;
}

const COUPON_PARAM_RE = /^[A-Za-z0-9_-]{1,32}$/;
export const MAX_PAY_BUTTON_LABEL = 60;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** The form state for a stored value (null / malformed → defaults). */
function labelMap(raw: unknown): Record<string, string> {
  const labels: Record<string, string> = {};
  if (isPlainObject(raw)) {
    for (const [locale, label] of Object.entries(raw)) {
      if (typeof label === 'string') labels[locale] = label;
    }
  }
  return labels;
}

/** True when at least one label of the map has text. */
function hasLabelText(map: Record<string, string>): boolean {
  return Object.values(map).some((label) => label.trim() !== '');
}

export function toCheckoutForm(raw: unknown): CheckoutSettingsForm {
  const s = isPlainObject(raw) ? raw : {};
  const returnLabel = labelMap(s.return_label);
  const labels = labelMap(s.pay_button_label);
  const site = typeof s.external_site_url === 'string' ? s.external_site_url : '';
  const params = Array.isArray(s.coupon_param)
    ? s.coupon_param.filter((k): k is string => typeof k === 'string')
    : [...DEFAULT_CHECKOUT_SETTINGS.coupon_param];
  return {
    after_add_to_cart: (AFTER_ADD_TO_CART as readonly string[]).includes(s.after_add_to_cart as string)
      ? (s.after_add_to_cart as AfterAddToCart)
      : DEFAULT_CHECKOUT_SETTINGS.after_add_to_cart,
    phone_required: typeof s.phone_required === 'boolean' ? s.phone_required : DEFAULT_CHECKOUT_SETTINGS.phone_required,
    pay_button_label: labels,
    coupon_param_text: (params.length ? params : DEFAULT_CHECKOUT_SETTINGS.coupon_param).join(', '),
    coupon_autoapply: typeof s.coupon_autoapply === 'boolean' ? s.coupon_autoapply : DEFAULT_CHECKOUT_SETTINGS.coupon_autoapply,
    external_site_url: site,
    return_url: site && typeof s.return_url === 'string' ? s.return_url : '',
    return_mode: site && s.return_mode === 'auto' ? 'auto' : 'button',
    back_label: site ? labelMap(s.back_label) : {},
    ...(site && s.external_focus === true ? { external_focus: true } : {}),
    ...(site && s.focus_product_layout === 'goods' ? { focus_product_layout: 'goods' as const } : {}),
    ...(s.no_customer_accounts === true ? { no_customer_accounts: true } : {}),
    ...(s.show_shipping_early === true ? { show_shipping_early: true } : {}),
    ...(s.checkout_legal_links === true ? { checkout_legal_links: true } : {}),
    ...termsKeys({
      terms_checkbox: s.terms_checkbox === true,
      terms_url: textOf(s.terms_url),
      privacy_url: textOf(s.privacy_url),
      refund_url: textOf(s.refund_url),
      terms_version: textOf(s.terms_version),
    }),
    ...(site && hasLabelText(returnLabel) ? { return_label: returnLabel } : {}),
    ...(site && textOf(s.external_revalidate_url) ? { external_revalidate_url: textOf(s.external_revalidate_url) } : {}),
    ...headingKeys(
      s.checkout_badge === 'swish' || s.checkout_badge === 'none' ? s.checkout_badge : undefined,
      labelMap(s.checkout_note),
    ),
  };
}

/** The text fields of the terms checkbox (M190). */
export const TERMS_TEXT_FIELDS = ['terms_url', 'privacy_url', 'refund_url', 'terms_version'] as const;
export type TermsTextField = (typeof TERMS_TEXT_FIELDS)[number];
type TermsFormKeys = Pick<CheckoutSettingsForm, 'terms_checkbox' | TermsTextField>;

function textOf(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw !== '' ? raw : undefined;
}

/** The terms checkbox keys of the form, in their fixed place and order. */
function termsKeys(src: TermsFormKeys): TermsFormKeys {
  return {
    ...(src.terms_checkbox === true ? { terms_checkbox: true } : {}),
    ...(src.terms_url ? { terms_url: src.terms_url } : {}),
    ...(src.privacy_url ? { privacy_url: src.privacy_url } : {}),
    ...(src.refund_url ? { refund_url: src.refund_url } : {}),
    ...(src.terms_version ? { terms_version: src.terms_version } : {}),
  };
}

/** The heading keys of the form, in their fixed place at the end. */
function headingKeys(
  badge: CheckoutSettingsForm['checkout_badge'],
  note: Record<string, string> | undefined,
): Pick<CheckoutSettingsForm, 'checkout_badge' | 'checkout_note'> {
  return {
    ...(badge ? { checkout_badge: badge } : {}),
    ...(note && hasLabelText(note) ? { checkout_note: note } : {}),
  };
}

/** The form with the checkout heading logo set (Klarna = key absent). */
export function withCheckoutBadge(form: CheckoutSettingsForm, badge: CheckoutBadge): CheckoutSettingsForm {
  const rest: CheckoutSettingsForm = { ...form };
  delete rest.checkout_badge;
  delete rest.checkout_note;
  return { ...rest, ...headingKeys(badge === 'klarna' ? undefined : badge, form.checkout_note) };
}

/** The form with the heading note of one locale set (no text left = key absent). */
export function withCheckoutNote(form: CheckoutSettingsForm, locale: string, text: string): CheckoutSettingsForm {
  const { checkout_badge, checkout_note, ...rest } = form;
  return { ...rest, ...headingKeys(checkout_badge, { ...(checkout_note ?? {}), [locale]: text }) };
}

/**
 * The form with its optional keys in the order `toCheckoutForm` writes them,
 * so switching an option on and off again gives the saved shape back (the
 * card compares the two forms as JSON).
 */
function withOptionalKeys(
  form: CheckoutSettingsForm,
  patch: Pick<
    CheckoutSettingsForm,
    | 'external_focus'
    | 'focus_product_layout'
    | 'no_customer_accounts'
    | 'show_shipping_early'
    | 'checkout_legal_links'
    | 'terms_checkbox'
    | TermsTextField
    | 'return_label'
    | 'external_revalidate_url'
  >,
): CheckoutSettingsForm {
  const {
    external_focus,
    focus_product_layout,
    no_customer_accounts,
    show_shipping_early,
    checkout_legal_links,
    terms_checkbox,
    terms_url,
    privacy_url,
    refund_url,
    terms_version,
    return_label,
    external_revalidate_url,
    checkout_badge,
    checkout_note,
    ...rest
  } = { ...form, ...patch };
  return {
    ...rest,
    ...(external_focus === true ? { external_focus: true } : {}),
    ...(focus_product_layout === 'goods' ? { focus_product_layout } : {}),
    ...(no_customer_accounts === true ? { no_customer_accounts: true } : {}),
    ...(show_shipping_early === true ? { show_shipping_early: true } : {}),
    ...(checkout_legal_links === true ? { checkout_legal_links: true } : {}),
    ...termsKeys({ terms_checkbox, terms_url, privacy_url, refund_url, terms_version }),
    ...(return_label && hasLabelText(return_label) ? { return_label } : {}),
    ...(external_revalidate_url ? { external_revalidate_url } : {}),
    ...headingKeys(checkout_badge, checkout_note),
  };
}

/** The form with the focused storefront switched on or off (off = key absent). */
export function withExternalFocus(form: CheckoutSettingsForm, on: boolean): CheckoutSettingsForm {
  return withOptionalKeys(form, { external_focus: on });
}

/** The form with the look of the focused product page set (booking = key absent). */
export function withFocusProductLayout(form: CheckoutSettingsForm, layout: FocusProductLayout): CheckoutSettingsForm {
  return withOptionalKeys(form, { focus_product_layout: layout === 'goods' ? 'goods' : undefined });
}

/** The form with the checkout legal links on or off (off = key absent). */
export function withCheckoutLegalLinks(form: CheckoutSettingsForm, on: boolean): CheckoutSettingsForm {
  return withOptionalKeys(form, { checkout_legal_links: on });
}

/** The form with the mandatory terms checkbox on or off (off = key absent;
 *  its links and version stay in the form). */
export function withTermsCheckbox(form: CheckoutSettingsForm, on: boolean): CheckoutSettingsForm {
  return withOptionalKeys(form, { terms_checkbox: on });
}

/** The form with one link / the version of the terms checkbox set as typed
 *  (no text = key absent). */
export function withTermsField(form: CheckoutSettingsForm, key: TermsTextField, value: string): CheckoutSettingsForm {
  return withOptionalKeys(form, { [key]: value === '' ? undefined : value });
}

/** The form with "store without customer accounts" on or off (off = key absent). */
export function withNoCustomerAccounts(form: CheckoutSettingsForm, on: boolean): CheckoutSettingsForm {
  return withOptionalKeys(form, { no_customer_accounts: on });
}

/** The form with "show shipping cost early" on or off (off = key absent). */
export function withShippingEarly(form: CheckoutSettingsForm, on: boolean): CheckoutSettingsForm {
  return withOptionalKeys(form, { show_shipping_early: on });
}

/**
 * The form with the after-payment button text of one locale set. The key is
 * removed when no locale has text left (`null` as locale drops it outright).
 */
export function withReturnLabel(form: CheckoutSettingsForm, locale: string | null, text = ''): CheckoutSettingsForm {
  if (locale === null) return withOptionalKeys(form, { return_label: undefined });
  return withOptionalKeys(form, { return_label: { ...(form.return_label ?? {}), [locale]: text } });
}

/** The form with the cache notification address set as typed (no text = key absent). */
export function withExternalRevalidateUrl(form: CheckoutSettingsForm, value: string): CheckoutSettingsForm {
  return withOptionalKeys(form, { external_revalidate_url: value === '' ? undefined : value });
}

/** A label map without the locales whose text is empty (never sent anyway). */
function filledLabels(map: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [locale, label] of Object.entries(map)) {
    if (label.trim() !== '') out[locale] = label;
  }
  return out;
}

/**
 * Whether two forms are the same for the "unsaved changes" check. A locale
 * field that was typed into and emptied again leaves an empty entry in its
 * label map; such entries are ignored, as the request body drops them too.
 */
export function sameCheckoutForm(a: CheckoutSettingsForm, b: CheckoutSettingsForm): boolean {
  const comparable = (form: CheckoutSettingsForm): string =>
    JSON.stringify({
      ...form,
      pay_button_label: filledLabels(form.pay_button_label),
      back_label: filledLabels(form.back_label),
      ...(form.return_label ? { return_label: filledLabels(form.return_label) } : {}),
      // Surrounding spaces of a link / version are trimmed before sending.
      ...Object.fromEntries(
        TERMS_TEXT_FIELDS.filter((k) => form[k] !== undefined).map((k) => [k, (form[k] ?? '').trim() || undefined]),
      ),
      ...(form.external_revalidate_url !== undefined
        ? { external_revalidate_url: form.external_revalidate_url.trim() || undefined }
        : {}),
    });
  return comparable(a) === comparable(b);
}

/** "coupon, coupon1 kampanj" → ['coupon', 'coupon1', 'kampanj'] (deduplicated, order kept). */
export function parseCouponParams(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    const key = part.trim();
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}

export interface CheckoutFormErrors {
  coupon_param?: string;
  pay_button_label?: string;
  /** Reason code (same names as the API `reason`), see externalUrlProblem. */
  external_site_url?: ExternalUrlReason;
  return_url?: ExternalUrlReason;
  external_revalidate_url?: ExternalUrlReason;
  back_label?: string;
  return_label?: string;
  /** Terms checkbox (M190): reason code per field, see termsFieldProblems. */
  terms_url?: TermsFieldReason;
  privacy_url?: TermsFieldReason;
  refund_url?: TermsFieldReason;
  terms_version?: TermsFieldReason;
}

/** Keys of the form that are not valid; empty when the form can be saved. */
export function checkoutFormErrors(form: CheckoutSettingsForm): CheckoutFormErrors {
  const errors: CheckoutFormErrors = {};
  const bad = parseCouponParams(form.coupon_param_text).filter((k) => !COUPON_PARAM_RE.test(k));
  if (bad.length) errors.coupon_param = bad[0];
  const long = Object.entries(form.pay_button_label).find(([, label]) => label.trim().length > MAX_PAY_BUTTON_LABEL);
  if (long) errors.pay_button_label = long[0];
  const site = form.external_site_url.trim();
  const ret = form.return_url.trim();
  const revalidate = (form.external_revalidate_url ?? '').trim();
  if (site) {
    const siteProblem = externalUrlProblem(site, false);
    if (siteProblem) errors.external_site_url = siteProblem;
    if (revalidate) {
      const problem = externalRevalidateUrlProblem(revalidate);
      if (problem) errors.external_revalidate_url = problem;
      else if (!siteProblem && !sameSiteHost(revalidate, site)) errors.external_revalidate_url = 'host_not_allowed';
    }
    if (ret) {
      const retProblem = externalUrlProblem(ret, true);
      if (retProblem) errors.return_url = retProblem;
      else if (!siteProblem && !sameSiteHost(ret, site)) errors.return_url = 'host_not_allowed';
    }
    const longBack = Object.entries(form.back_label).find(([, label]) => label.trim().length > MAX_PAY_BUTTON_LABEL);
    if (longBack) errors.back_label = longBack[0];
    const longReturn = Object.entries(form.return_label ?? {}).find(([, label]) => label.trim().length > MAX_PAY_BUTTON_LABEL);
    if (longReturn) errors.return_label = longReturn[0];
  } else {
    if (ret) errors.return_url = 'external_site_url_required';
    if (revalidate) errors.external_revalidate_url = 'external_site_url_required';
  }
  Object.assign(errors, termsFieldProblems(form));
  return errors;
}

// ── Mandatory terms checkbox (M190) ────────────────────────────────────────
// Mirror of the API rules (`parseTermsLink`, `parseTermsVersion` and the
// "required together" rule in `checkout-settings.ts`); the API stays the
// authority.

export const TERMS_FIELD_REASONS = ['required', 'invalid_link', 'https_required', 'too_long', 'invalid_version'] as const;
export type TermsFieldReason = (typeof TERMS_FIELD_REASONS)[number];

export const MAX_TERMS_URL_LENGTH = 500;
export const MAX_TERMS_VERSION_LENGTH = 40;
const TERMS_RELATIVE_PATH_RE = /^\/(?!\/)[A-Za-z0-9/_.~-]{1,199}$/;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/;

/** Why a terms / privacy / returns link would be refused, or null when valid. */
export function termsLinkProblem(raw: string): TermsFieldReason | null {
  const value = raw.trim();
  if (!value) return 'required';
  if (value.length > MAX_TERMS_URL_LENGTH) return 'too_long';
  if (CONTROL_CHARS_RE.test(value) || /\s/.test(value)) return 'invalid_link';
  if (value.startsWith('/')) return TERMS_RELATIVE_PATH_RE.test(value) ? null : 'invalid_link';
  if (/^http:\/\//i.test(value)) return 'https_required';
  if (!/^https:\/\//i.test(value)) return 'invalid_link';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'invalid_link';
  }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) return 'invalid_link';
  return null;
}

/** Why a terms version label would be refused, or null when valid. */
export function termsVersionProblem(raw: string): TermsFieldReason | null {
  const value = raw.trim();
  if (!value) return 'required';
  if (value.length > MAX_TERMS_VERSION_LENGTH) return 'too_long';
  return CONTROL_CHARS_RE.test(value) ? 'invalid_version' : null;
}

/**
 * The terms checkbox fields that cannot be saved. A filled field is checked
 * even while the checkbox is off (the API validates what it stores); an empty
 * one is a problem only for the three fields the switched-on checkbox needs.
 */
export function termsFieldProblems(form: CheckoutSettingsForm): Partial<Record<TermsTextField, TermsFieldReason>> {
  const out: Partial<Record<TermsTextField, TermsFieldReason>> = {};
  for (const key of TERMS_TEXT_FIELDS) {
    const value = (form[key] ?? '').trim();
    if (!value) {
      if (form.terms_checkbox === true && key !== 'refund_url') out[key] = 'required';
      continue;
    }
    const problem = key === 'terms_version' ? termsVersionProblem(value) : termsLinkProblem(value);
    if (problem) out[key] = problem;
  }
  return out;
}

/** The first terms checkbox problem of the form, or null when it can be saved. */
export function termsCheckboxIssue(form: CheckoutSettingsForm): { field: TermsTextField; reason: TermsFieldReason } | null {
  const problems = termsFieldProblems(form);
  for (const field of TERMS_TEXT_FIELDS) {
    const reason = problems[field];
    if (reason) return { field, reason };
  }
  return null;
}

/**
 * The field / reason of a STORE_CHECKOUT_SETTINGS_INVALID API error about the
 * terms checkbox (the API names the key in its message), else null.
 */
export function termsSettingsRejection(err: unknown): { field: TermsTextField; reason: TermsFieldReason } | null {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (e?.code !== 'STORE_CHECKOUT_SETTINGS_INVALID' || typeof e.message !== 'string') return null;
  const required = /^terms_checkbox requires (\w+)/.exec(e.message);
  if (required) {
    const field = TERMS_TEXT_FIELDS.find((k) => k === required[1]);
    return field ? { field, reason: 'required' } : null;
  }
  const field = TERMS_TEXT_FIELDS.find((k) => (e.message as string).startsWith(`${k} must be `));
  if (!field) return null;
  return { field, reason: field === 'terms_version' ? 'invalid_version' : 'invalid_link' };
}

// ── External site URLs (headless booking P3) ──────────────────────────────
// Light mirror of the API rules (`external-site-hosts.ts`) so the merchant
// sees the problem before saving; the API stays the authority.

export const EXTERNAL_URL_REASONS = [
  'invalid_url',
  'too_long',
  'https_required',
  'userinfo_not_allowed',
  'port_not_allowed',
  'host_not_allowed',
  'placeholder_not_allowed',
  'external_site_url_required',
  // The address is the platform, a store address on it, or this store's own domain.
  'store_host_not_allowed',
] as const;
export type ExternalUrlReason = (typeof EXTERNAL_URL_REASONS)[number];

export const ORDER_NUMBER_PLACEHOLDER = '{order_number}';
export const LOCALE_PLACEHOLDER = '{locale}';
const MAX_EXTERNAL_URL_LENGTH = 500;
// Stand-ins for the allowed return_url placeholders while the URL is parsed.
const PLACEHOLDER_SENTINELS: readonly (readonly [string, string])[] = [
  [ORDER_NUMBER_PLACEHOLDER, 'zzorderxnumberzz'],
  [LOCALE_PLACEHOLDER, 'zzreturnxlocalezz'],
];
const HOST_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function toSentinels(value: string): string {
  return PLACEHOLDER_SENTINELS.reduce((url, [token, sentinel]) => url.split(token).join(sentinel), value);
}

function isDnsHostName(hostname: string): boolean {
  if (!hostname || hostname.length > 253 || hostname.startsWith('[')) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return false;
  const labels = hostname.split('.');
  if (labels.length < 2 || /^\d+$/.test(labels[labels.length - 1] || '')) return false;
  return labels.every((l) => HOST_LABEL_RE.test(l));
}

/** Why an external URL would be refused, or null when it looks valid. */
export function externalUrlProblem(raw: string, allowPlaceholder: boolean): ExternalUrlReason | null {
  const value = raw.trim();
  if (!value) return 'invalid_url';
  if (value.length > MAX_EXTERNAL_URL_LENGTH) return 'too_long';
  if (/[\s\\]/.test(value)) return 'invalid_url';
  if (!/^https:\/\//i.test(value)) return 'https_required';
  const authority = value.slice('https://'.length).split(/[/?#]/, 1)[0] || '';
  if (/[{}]/.test(authority)) return 'placeholder_not_allowed';
  for (const token of value.match(/\{[^{}]*\}/g) ?? []) {
    if (!allowPlaceholder || !PLACEHOLDER_SENTINELS.some(([known]) => known === token)) return 'placeholder_not_allowed';
  }
  const swapped = toSentinels(value);
  if (/[{}]/.test(swapped)) return 'placeholder_not_allowed';
  let url: URL;
  try {
    url = new URL(swapped);
  } catch {
    return 'invalid_url';
  }
  if (url.username || url.password || authority.includes('@')) return 'userinfo_not_allowed';
  if (url.port) return 'port_not_allowed';
  if (!isDnsHostName(url.hostname)) return 'host_not_allowed';
  return null;
}

/**
 * Why a cache notification address would be refused, or null when it looks
 * valid: the external URL rules without placeholders, and no control
 * characters. The "same host as the website" rule is checked by the caller.
 */
export function externalRevalidateUrlProblem(raw: string): ExternalUrlReason | null {
  if (CONTROL_CHARS_RE.test(raw.trim())) return 'invalid_url';
  return externalUrlProblem(raw, false);
}

function hostOf(url: string): string | null {
  try {
    return new URL(toSentinels(url.trim())).hostname;
  } catch {
    return null;
  }
}

/** True when `url` uses the site host or its `www.` twin (exact, no suffix match). */
export function sameSiteHost(url: string, site: string): boolean {
  const host = hostOf(url);
  const siteHost = hostOf(site);
  if (!host || !siteHost) return false;
  const twin = siteHost.startsWith('www.') ? siteHost.slice(4) : `www.${siteHost}`;
  return host === siteHost || host === twin;
}

/** Comparable form of a site URL (what the API stores), '' for none. */
function normalizedSite(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  try {
    return new URL(value).href;
  } catch {
    return value;
  }
}

/**
 * Whether saving `form` sets or replaces the external site URL, which the
 * API only accepts with the password (+ 2FA code). Clearing it does not.
 */
export function externalSiteNeedsReauth(form: CheckoutSettingsForm, saved: CheckoutSettingsForm): boolean {
  const next = normalizedSite(form.external_site_url);
  return next !== '' && next !== normalizedSite(saved.external_site_url);
}

/** The fields a CHECKOUT_EXTERNAL_URL_NOT_ALLOWED API error can name. */
export type ExternalUrlField = 'external_site_url' | 'return_url' | 'external_revalidate_url';

/** The `field` / `reason` of a CHECKOUT_EXTERNAL_URL_NOT_ALLOWED API error. */
export function externalUrlRejection(
  err: unknown,
): { field: ExternalUrlField; reason: ExternalUrlReason } | null {
  const e = err as { code?: unknown; payload?: Record<string, unknown> } | null;
  if (e?.code !== 'CHECKOUT_EXTERNAL_URL_NOT_ALLOWED') return null;
  const named = e.payload?.field;
  const field: ExternalUrlField =
    named === 'return_url' || named === 'external_revalidate_url' ? named : 'external_site_url';
  const raw = e.payload?.reason;
  const reason = (EXTERNAL_URL_REASONS as readonly unknown[]).includes(raw) ? (raw as ExternalUrlReason) : 'invalid_url';
  return { field, reason };
}

/**
 * The PUT /stores/my/store body for the form: the full settings object, or
 * `null` when every value is the default so the store is stored as "no
 * overrides" (and its storefront payload stays byte-identical).
 */
function trimmedLabels(map: Record<string, string>): Record<string, string> | null {
  const labels: Record<string, string> = {};
  for (const [locale, label] of Object.entries(map)) {
    const trimmed = label.trim();
    if (trimmed) labels[locale] = trimmed;
  }
  return Object.keys(labels).length ? labels : null;
}

/**
 * `hadExternalSite`: the stored settings carry an external site. Clearing it
 * then sends `external_site_url: null` explicitly (the API keeps stored
 * external keys when a body omits them all). Stores that never had one get
 * exactly the former body.
 *
 * `hadExternalFocus`: the stored settings have the focused storefront on.
 * Turning it off then sends `external_focus: false` explicitly; a store that
 * never had it on sends no `external_focus` key at all (the former body).
 *
 * `had.noCustomerAccounts` / `had.returnLabel`: the stored settings have the
 * option on / a button text. Only then is turning it off sent explicitly
 * (`false` / `null`); a store that never used them sends neither key.
 * `had.focusProductLayout` / `had.legalLinks` follow the same rule
 * (`'booking'` / `false`), and so do the terms checkbox keys
 * (`had.termsCheckbox` → `false`; `had.termsUrl` / `privacyUrl` /
 * `refundUrl` / `termsVersion` → `''`), and the cache notification address
 * (`had.externalRevalidateUrl` → `''`; clearing the website address clears it
 * on the API side without naming it).
 */
export function toCheckoutBody(
  form: CheckoutSettingsForm,
  hadExternalSite = false,
  hadExternalFocus = false,
  had: {
    shippingEarly?: boolean;
    noCustomerAccounts?: boolean;
    returnLabel?: boolean;
    checkoutBadge?: boolean;
    checkoutNote?: boolean;
    focusProductLayout?: boolean;
    legalLinks?: boolean;
    termsCheckbox?: boolean;
    termsUrl?: boolean;
    privacyUrl?: boolean;
    refundUrl?: boolean;
    termsVersion?: boolean;
    externalRevalidateUrl?: boolean;
  } = {},
): CheckoutSettings | null {
  const params = parseCouponParams(form.coupon_param_text);
  const settings: CheckoutSettings = {
    after_add_to_cart: form.after_add_to_cart,
    phone_required: form.phone_required,
    pay_button_label: trimmedLabels(form.pay_button_label),
    coupon_param: params.length ? params : [...DEFAULT_CHECKOUT_SETTINGS.coupon_param],
    coupon_autoapply: form.coupon_autoapply,
  };
  const site = form.external_site_url.trim();
  if (site) {
    settings.external_site_url = site;
    settings.return_url = form.return_url.trim() || null;
    settings.return_mode = form.return_mode;
    settings.back_label = trimmedLabels(form.back_label);
    const returnLabel = trimmedLabels(form.return_label ?? {});
    if (returnLabel) settings.return_label = returnLabel;
    else if (had.returnLabel) settings.return_label = null;
    if (form.external_focus === true) settings.external_focus = true;
    else if (hadExternalFocus) settings.external_focus = false;
    if (form.focus_product_layout) settings.focus_product_layout = form.focus_product_layout;
    else if (had.focusProductLayout) settings.focus_product_layout = 'booking';
    const revalidate = (form.external_revalidate_url ?? '').trim();
    if (revalidate) settings.external_revalidate_url = revalidate;
    else if (had.externalRevalidateUrl) settings.external_revalidate_url = '';
  } else if (hadExternalSite) {
    settings.external_site_url = null;
    settings.return_url = null;
  }
  // Independent of the website address.
  if (form.no_customer_accounts === true) settings.no_customer_accounts = true;
  else if (had.noCustomerAccounts) settings.no_customer_accounts = false;
  if (form.show_shipping_early === true) settings.show_shipping_early = true;
  else if (had.shippingEarly) settings.show_shipping_early = false;
  if (form.checkout_legal_links === true) settings.checkout_legal_links = true;
  else if (had.legalLinks) settings.checkout_legal_links = false;
  // Terms checkbox (M190): each key is sent when set, and cleared explicitly
  // (false / '') only when it was stored.
  if (form.terms_checkbox === true) settings.terms_checkbox = true;
  else if (had.termsCheckbox) settings.terms_checkbox = false;
  const hadTerms: Record<TermsTextField, boolean | undefined> = {
    terms_url: had.termsUrl,
    privacy_url: had.privacyUrl,
    refund_url: had.refundUrl,
    terms_version: had.termsVersion,
  };
  for (const key of TERMS_TEXT_FIELDS) {
    const value = (form[key] ?? '').trim();
    if (value) settings[key] = value;
    else if (hadTerms[key]) settings[key] = '';
  }
  // Checkout heading: sent when chosen; a stored choice is reset explicitly.
  if (form.checkout_badge) settings.checkout_badge = form.checkout_badge;
  else if (had.checkoutBadge) settings.checkout_badge = 'klarna';
  const note = trimmedLabels(form.checkout_note ?? {});
  if (note) settings.checkout_note = note;
  else if (had.checkoutNote) settings.checkout_note = null;
  return isDefaultCheckoutSettings(settings) ? null : settings;
}

export function isDefaultCheckoutSettings(s: CheckoutSettings): boolean {
  const d = DEFAULT_CHECKOUT_SETTINGS;
  return (
    s.after_add_to_cart === d.after_add_to_cart &&
    s.phone_required === d.phone_required &&
    s.coupon_autoapply === d.coupon_autoapply &&
    s.pay_button_label === null &&
    !s.external_site_url &&
    s.no_customer_accounts !== true &&
    s.show_shipping_early !== true &&
    s.checkout_legal_links !== true &&
    s.terms_checkbox !== true &&
    TERMS_TEXT_FIELDS.every((k) => !s[k]) &&
    (!s.checkout_badge || s.checkout_badge === 'klarna') &&
    !s.checkout_note &&
    s.coupon_param.length === d.coupon_param.length &&
    s.coupon_param.every((k, i) => k === d.coupon_param[i])
  );
}

/** Namez (namez.se) recommended values, shown in the card's help text. */
export const NAMEZ_RECOMMENDED: Readonly<CheckoutSettings> = Object.freeze({
  after_add_to_cart: 'checkout',
  phone_required: false,
  pay_button_label: { sv: 'Betala med kort' },
  coupon_param: ['coupon', 'coupon1'],
  coupon_autoapply: true,
});
