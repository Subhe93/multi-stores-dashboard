// ── Coupon campaign link (M182) ──────────────────────────────────────────────
// A promotion with a coupon code can be handed out as a private link:
// `<store URL>/?<param>=<CODE>`. The storefront captures the code from any
// store page when `checkout_settings.coupon_autoapply` is on and reads the
// keys listed in `checkout_settings.coupon_param` (see the web's
// `captureCouponFromSearch`). Pure helpers only: no React, no fetch.

/** Promotion types that are applied through a coupon code. */
export const CODE_PROMOTION_TYPES = ['COUPON', 'FREE_SHIPPING'] as const;

/** Query key used when the store has no (valid) `coupon_param`. */
export const DEFAULT_COUPON_PARAM = 'coupon';

// Same shape the API and the checkout settings form accept for a key.
const COUPON_PARAM_RE = /^[A-Za-z0-9_-]{1,32}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** True for the promotion types that carry a coupon code (COUPON, FREE_SHIPPING). */
export function promotionTakesCode(type: string | null | undefined): boolean {
  return (CODE_PROMOTION_TYPES as readonly string[]).includes(type ?? '');
}

/**
 * True when a promotion of this type does nothing without a code: a codeless
 * FREE_SHIPPING promotion is neither applied at checkout nor shown to
 * shoppers, and a COUPON is by definition a code.
 */
export function promotionRequiresCode(type: string | null | undefined): boolean {
  return promotionTakesCode(type);
}

/** What the code field keeps while typing: upper case, no whitespace. */
export function normalizeCouponCode(raw: string): string {
  return raw.toUpperCase().replace(/\s/g, '');
}

/**
 * The query key of the campaign link: the first valid key of
 * `checkout_settings.coupon_param`, else "coupon". `null` settings mean the
 * platform defaults.
 */
export function campaignLinkParam(checkoutSettings: unknown): string {
  const raw = isPlainObject(checkoutSettings) ? checkoutSettings.coupon_param : undefined;
  if (Array.isArray(raw)) {
    for (const key of raw) {
      if (typeof key === 'string' && COUPON_PARAM_RE.test(key.trim())) return key.trim();
    }
  }
  return DEFAULT_COUPON_PARAM;
}

/** True when the storefront applies codes from links (off by default). */
export function campaignAutoApplyOn(checkoutSettings: unknown): boolean {
  return isPlainObject(checkoutSettings) && checkoutSettings.coupon_autoapply === true;
}

/**
 * The campaign link of a coupon code on a store, or null when either part is
 * missing. `baseUrl` is the store's public origin (a path is kept, a query
 * string or fragment is dropped); the link opens the store home page.
 */
export function buildCampaignLink(
  baseUrl: string | null | undefined,
  code: string | null | undefined,
  checkoutSettings: unknown,
): string | null {
  const trimmedCode = (code ?? '').trim();
  const base = (baseUrl ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!trimmedCode || !base) return null;
  return `${base}/?${campaignLinkParam(checkoutSettings)}=${encodeURIComponent(trimmedCode)}`;
}

/** What decides whether a stored code can be used right now. */
export interface CampaignLinkWindow {
  status?: string | null;
  /** ISO dates as the API returns them. */
  starts_at?: string | null;
  expires_at?: string | null;
  usage_limit?: number | null;
  usage_count?: number | null;
}

/**
 * True when the link would open the store without applying the code: the
 * promotion is not ACTIVE, has not started, has expired or has used up its
 * limit. The API keeps status ACTIVE past the expiry date and at the usage
 * limit, so the status alone is not enough (same checks as the API's coupon
 * validation).
 */
export function campaignLinkInactive(promo: CampaignLinkWindow, now: Date = new Date()): boolean {
  if (promo.status !== 'ACTIVE') return true;
  const at = (iso: string | null | undefined): number | null => {
    if (!iso) return null;
    const ms = new Date(iso).getTime();
    return Number.isNaN(ms) ? null : ms;
  };
  const starts = at(promo.starts_at);
  if (starts !== null && starts > now.getTime()) return true;
  const expires = at(promo.expires_at);
  if (expires !== null && expires < now.getTime()) return true;
  const limit = Number(promo.usage_limit) || 0;
  return limit > 0 && (Number(promo.usage_count) || 0) >= limit;
}

/**
 * Promotion types a store may create. A creator's free-shipping code exists
 * on INDEPENDENT stores only: on a marketplace store the shipping charge is
 * the platform's, and the API refuses it.
 */
export function promotionTypeAllowed(type: string, storeType: string | null | undefined): boolean {
  return type !== 'FREE_SHIPPING' || storeType === 'INDEPENDENT';
}
