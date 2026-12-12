// Pure helpers of the provider's custom-product review screens
// (`/provider/reviews`, `/provider/reviews/[id]`, M183 C5): friendly errors,
// status labels and locale-aware dates.
// Kept free of React, `@/` imports and browser globals so node:test can load it.

function codeOf(err: unknown): unknown {
  if (err instanceof Error || (!!err && typeof err === 'object' && !Array.isArray(err))) {
    return (err as { code?: unknown }).code;
  }
  return undefined;
}

/**
 * Translation key (under `errors.`) of a failed request, or `null` when the
 * page's own fallback message must be shown. Raw API text (`err.message`) is
 * never used.
 */
export function providerErrorKey(err: unknown, hasTranslation: (code: string) => boolean): string | null {
  const code = codeOf(err);
  return typeof code === 'string' && code && hasTranslation(code) ? code : null;
}

export const CUSTOM_PRODUCT_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'REJECTED', 'PUBLISHED', 'ARCHIVED'] as const;
export type CustomProductStatus = (typeof CUSTOM_PRODUCT_STATUSES)[number];

/**
 * Key (under `creator.editCustomProduct.`) of a custom-product status, or
 * `null` for an unknown status (shown as the raw value).
 */
export function customProductStatusKey(status: unknown): string | null {
  return typeof status === 'string' && (CUSTOM_PRODUCT_STATUSES as readonly string[]).includes(status)
    ? `status_${status}`
    : null;
}

/** Short date in the dashboard UI locale ('—' for a missing or invalid value). */
export function formatProviderDate(value: string | null | undefined, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return date.toLocaleDateString('en', { day: '2-digit', month: 'short', year: 'numeric' });
  }
}
