// Tracking id rules of the "Tracking & cookies" card (TrackingSettingsCard).
// Mirror of the API DTO rules (multi-stores-api modules/stores/dto/store.dto.ts).

export type TrackingIdField =
  | 'ga4_measurement_id'
  | 'meta_pixel_id'
  | 'tiktok_pixel_id'
  | 'clarity_project_id'
  | 'gtm_container_id';

export const TRACKING_ID_FIELDS: TrackingIdField[] = [
  'ga4_measurement_id',
  'meta_pixel_id',
  'tiktok_pixel_id',
  'clarity_project_id',
  'gtm_container_id',
];

// Checked against the normalized value: GA4 and TikTok ids are stored
// upper-cased, Microsoft Clarity project ids (10 lower-case letters/digits
// today, e.g. "sxtuobatm6") lower-cased, Meta pixel ids as typed.
export const TRACKING_ID_RULES: Record<TrackingIdField, RegExp> = {
  ga4_measurement_id: /^$|^G-[A-Z0-9]{4,}$/i,
  meta_pixel_id: /^$|^[0-9]{5,32}$/,
  tiktok_pixel_id: /^$|^[A-Z0-9]{8,64}$/i,
  clarity_project_id: /^$|^[a-z0-9]{8,12}$/,
  // Google Tag Manager container ids, e.g. "GTM-WH48P24B" (stored upper-cased).
  gtm_container_id: /^$|^GTM-[A-Z0-9]{4,12}$/,
};

/** Trimmed, in the case the API stores. */
export function normalizeTrackingId(field: TrackingIdField, raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (field === 'meta_pixel_id') return trimmed;
  return field === 'clarity_project_id' ? trimmed.toLowerCase() : trimmed.toUpperCase();
}

/** Whether a typed id is acceptable (empty clears it). */
export function isValidTrackingId(field: TrackingIdField, raw: string): boolean {
  return TRACKING_ID_RULES[field].test(normalizeTrackingId(field, raw));
}

/**
 * The Clarity part of the PUT body: present only when the id changed against
 * the saved one, so saving never clears an id the form was not seeded with.
 * An empty string clears it on the API side.
 */
export function clarityPatch(typed: string, saved: string): { clarity_project_id?: string } {
  const next = normalizeTrackingId('clarity_project_id', typed);
  const prev = normalizeTrackingId('clarity_project_id', saved);
  return next === prev ? {} : { clarity_project_id: next };
}

/**
 * Clarity is always consent-gated on the storefront; the card warns when the
 * owner turns the consent banner off while a Clarity id is set.
 */
export function showClarityConsentWarning(clarityId: string, consentRequired: boolean): boolean {
  return !consentRequired && normalizeTrackingId('clarity_project_id', clarityId) !== '';
}

// ── Google Tag Manager (M188) ────────────────────────────────────────────────

/**
 * off = never loaded; preview = only browsers that opened the store with
 * ?gtm_preview=1 (Tag Assistant testing); live = every visitor who accepts
 * Marketing cookies. Mirror of the API `GTM_MODES`.
 */
export const GTM_MODES = ['off', 'preview', 'live'] as const;
export type GtmMode = (typeof GTM_MODES)[number];

/** A stored or typed mode, falling back to off for anything unknown. */
export function toGtmMode(value: unknown): GtmMode {
  return (GTM_MODES as readonly unknown[]).includes(value) ? (value as GtmMode) : 'off';
}

/**
 * The GTM part of the PUT body: each key only when it changed against the
 * saved value (same safety idea as `clarityPatch`), so a parent that does not
 * seed the GTM fields can never clear them by saving. An empty id clears it.
 */
export function gtmPatch(
  typedId: string,
  savedId: string,
  mode: GtmMode,
  savedMode: GtmMode,
): { gtm_container_id?: string; gtm_mode?: GtmMode } {
  const out: { gtm_container_id?: string; gtm_mode?: GtmMode } = {};
  const next = normalizeTrackingId('gtm_container_id', typedId);
  if (next !== normalizeTrackingId('gtm_container_id', savedId)) out.gtm_container_id = next;
  if (mode !== savedMode) out.gtm_mode = mode;
  return out;
}

/** Mode is on but no container id is set: the storefront treats it as off. */
export function showGtmMissingIdWarning(mode: GtmMode, gtmId: string): boolean {
  return mode !== 'off' && normalizeTrackingId('gtm_container_id', gtmId) === '';
}

/**
 * GA4 is set here and GTM is on: if the container also holds GA4 tags, page
 * views and purchases are counted twice.
 */
export function showGtmGa4DoubleWarning(ga4Id: string, gtmId: string, mode: GtmMode): boolean {
  return (
    mode !== 'off' &&
    normalizeTrackingId('ga4_measurement_id', ga4Id) !== '' &&
    normalizeTrackingId('gtm_container_id', gtmId) !== ''
  );
}

/** The storefront link that turns GTM preview on for this browser session. */
export function gtmPreviewUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  return `${base}/?gtm_preview=1`;
}
