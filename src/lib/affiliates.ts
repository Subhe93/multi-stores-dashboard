// Affiliates store app (plans/affiliate/PHASE1-PLAN.md, CONTRACT.md):
// pure helpers of the owner's Affiliates page and the "linked to affiliate"
// coupon badge. URL state, settings, rate and money text (integer minor
// units only, never float sums), the share link, form checks and friendly
// error keys. No React, no fetch, so the node test runner can load it.

import {
  AFFILIATE_CODE_MAX,
  AFFILIATE_HOLD_DAYS_DEFAULT,
  AFFILIATE_HOLD_DAYS_MAX,
  AFFILIATE_HOLD_DAYS_MIN,
  AFFILIATE_LABEL_MAX,
  AFFILIATE_RATE_BP_MAX,
  AFFILIATE_REASON_MAX,
  AFFILIATE_REFERENCE_MAX,
  AFFILIATES_APP_KEY,
  DEFAULT_AFFILIATES_SETTINGS,
  type AffiliateCommissionStatus,
  type AffiliateDiscountKind,
  type AffiliatesSettings,
  type AffiliateTotals,
  type LinkedPromotionsResponse,
  type OwnerAffiliateListResponse,
  type OwnerAffiliateRow,
} from './affiliates.types.ts';

export const AFFILIATES_HREF = '/creator/affiliates';
export const AFFILIATES_BASE = '/stores/my/affiliates';
/** Where the coupon-link switch lives (Settings > Store > Checkout). */
export const COUPON_LINK_SETTINGS_HREF = '/creator/settings?tab=store';
/** Query key when the store sends none (same default as the campaign link). */
export const DEFAULT_AFFILIATE_COUPON_PARAM = 'coupon';
export const AFFILIATE_NOTE_MAX = 500;
/** Rows per page of the commissions and payouts tabs. */
export const AFFILIATE_PAGE_SIZE = 50;

export { AFFILIATES_APP_KEY };

// ─── Menu rule ───────────────────────────────────────────────────────────────

/**
 * The menu item shows while the app is available or enabled (reviews rule):
 * balances, payouts and adjustments stay reachable after it is switched off.
 */
export function affiliatesNavVisible(
  apps: readonly { key: string; available: boolean; enabled: boolean }[] | null | undefined,
): boolean {
  return !!apps?.some((a) => a.key === AFFILIATES_APP_KEY && (a.available || a.enabled));
}

// ─── URL state ───────────────────────────────────────────────────────────────

export const AFFILIATE_TABS = ['affiliates', 'commissions', 'payouts'] as const;
export type AffiliateTab = (typeof AFFILIATE_TABS)[number];

export const AFFILIATE_COMMISSION_STATUSES: readonly AffiliateCommissionStatus[] = [
  'UNPAID',
  'PENDING',
  'APPROVED',
  'PAID',
  'VOID',
];

export interface AffiliatePageState {
  tab: AffiliateTab;
  /** Customer.id filter of the commissions / payouts tabs. */
  customer: string;
  status: '' | AffiliateCommissionStatus;
  /** YYYY-MM-DD, inclusive. */
  from: string;
  to: string;
  page: number;
}

/** Minimal read-only view of URLSearchParams. */
interface ParamsLike {
  get(name: string): string | null;
}

const ID_RE = /^[A-Za-z0-9-]{1,64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDay(value: string): boolean {
  if (!DAY_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parseAffiliatePageState(params: ParamsLike): AffiliatePageState {
  const tabRaw = params.get('tab') ?? '';
  const tab = (AFFILIATE_TABS as readonly string[]).includes(tabRaw) ? (tabRaw as AffiliateTab) : 'affiliates';
  const customerRaw = params.get('customer') ?? '';
  const statusRaw = params.get('status') ?? '';
  const fromRaw = params.get('from') ?? '';
  const toRaw = params.get('to') ?? '';
  const pageRaw = Number(params.get('page') ?? '1');
  return {
    tab,
    customer: ID_RE.test(customerRaw) ? customerRaw : '',
    status: (AFFILIATE_COMMISSION_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as AffiliateCommissionStatus)
      : '',
    from: isDay(fromRaw) ? fromRaw : '',
    to: isDay(toRaw) ? toRaw : '',
    page: Number.isInteger(pageRaw) && pageRaw > 1 && pageRaw <= 10_000 ? pageRaw : 1,
  };
}

/**
 * Applies a patch to the current query string ('' removes a key). Any change
 * other than `page` goes back to page 1; the default tab is left out.
 */
export function patchAffiliateParams(current: string, patch: Record<string, string>): string {
  const sp = new URLSearchParams(current);
  for (const [key, value] of Object.entries(patch)) {
    if (value) sp.set(key, value);
    else sp.delete(key);
  }
  if (!('page' in patch)) sp.delete('page');
  if (sp.get('tab') === 'affiliates') sp.delete('tab');
  return sp.toString();
}

/** API query (leading `?`) of the commissions tab. */
export function commissionListQuery(state: AffiliatePageState, limit = AFFILIATE_PAGE_SIZE): string {
  const sp = new URLSearchParams();
  sp.set('page', String(state.page));
  sp.set('limit', String(limit));
  if (state.customer) sp.set('customer_id', state.customer);
  if (state.status) sp.set('status', state.status);
  if (state.from) sp.set('from', state.from);
  if (state.to) sp.set('to', state.to);
  return `?${sp.toString()}`;
}

/** API query (leading `?`) of the payouts tab. */
export function payoutListQuery(state: AffiliatePageState, limit = AFFILIATE_PAGE_SIZE): string {
  const sp = new URLSearchParams();
  sp.set('page', String(state.page));
  sp.set('limit', String(limit));
  if (state.customer) sp.set('customer_id', state.customer);
  return `?${sp.toString()}`;
}

export function isCommissionListFiltered(state: AffiliatePageState): boolean {
  return !!(state.customer || state.status || state.from || state.to);
}

/** DataTable pagination meta of a paged answer. */
export function pageMeta(page: { page: number; limit: number; total: number }): {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
} {
  const limit = page.limit > 0 ? page.limit : AFFILIATE_PAGE_SIZE;
  return { page: page.page, limit, total: page.total, totalPages: Math.max(1, Math.ceil(page.total / limit)) };
}

// ─── Settings ────────────────────────────────────────────────────────────────

function intIn(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Lenient read of StoreApp.settings: unknown or out-of-range values fall back to the defaults. */
export function normalizeAffiliatesSettings(raw: unknown): AffiliatesSettings {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    hold_days: intIn(obj.hold_days, AFFILIATE_HOLD_DAYS_MIN, AFFILIATE_HOLD_DAYS_MAX) ?? DEFAULT_AFFILIATES_SETTINGS.hold_days,
    self_purchase: obj.self_purchase === 'count' ? 'count' : 'void',
    default_rate_bp: intIn(obj.default_rate_bp, 0, AFFILIATE_RATE_BP_MAX) ?? DEFAULT_AFFILIATES_SETTINGS.default_rate_bp,
  };
}

export function sameAffiliatesSettings(a: AffiliatesSettings, b: AffiliatesSettings): boolean {
  return a.hold_days === b.hold_days && a.self_purchase === b.self_purchase && a.default_rate_bp === b.default_rate_bp;
}

/** The body the settings card sends: always all three keys (the API replaces the object). */
export function prepareAffiliatesSettings(form: AffiliatesSettings): AffiliatesSettings {
  return normalizeAffiliatesSettings(form);
}

/** Hold days typed by the owner: an integer 0..90, else null. */
export function parseHoldDays(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  return intIn(Number(trimmed), AFFILIATE_HOLD_DAYS_MIN, AFFILIATE_HOLD_DAYS_MAX);
}

export { AFFILIATE_HOLD_DAYS_DEFAULT };

// ─── Rate (basis points <-> percent text) ─────────────────────────────────────

/** 1000 -> "10", 1250 -> "12.5", 5 -> "0.05". String math, no float. */
export function bpToPercentText(bp: number): string {
  if (!Number.isInteger(bp) || bp < 0) return '';
  const whole = Math.floor(bp / 100);
  const frac = String(bp % 100).padStart(2, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/**
 * Percent text typed by the owner ("10", "12,5") -> basis points, or null
 * when it is not a number with at most two decimals. The range is checked
 * by the caller (a code needs 1..5000, the store default 0..5000).
 */
export function percentTextToBp(text: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** A code rate: 0.01 % .. 50 %. */
export function isCodeRateBp(bp: number | null): bp is number {
  return bp !== null && Number.isInteger(bp) && bp >= 1 && bp <= AFFILIATE_RATE_BP_MAX;
}

/** The store default rate: 0 % .. 50 %. */
export function isDefaultRateBp(bp: number | null): bp is number {
  return bp !== null && Number.isInteger(bp) && bp >= 0 && bp <= AFFILIATE_RATE_BP_MAX;
}

/** "10 %" style text of a rate, with the locale's decimal sign. */
export function formatRate(bp: number, locale: string): string {
  if (!Number.isInteger(bp)) return '–';
  try {
    return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(bp / 10000);
  } catch {
    return `${bpToPercentText(bp)} %`;
  }
}

// ─── Money (decimal strings, integer minor units) ─────────────────────────────

const MONEY_RE = /^(-)?(\d{1,12})(?:\.(\d{1,4}))?$/;

/** Decimals the currency is stored with (2 for SEK / EUR, 0 for JPY). */
export function currencyDecimals(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * A wire amount ("72.00", "-14.40", "926") in integer minor units of
 * `decimals` places, or null for anything that is not decimal text.
 */
export function moneyToMinor(amount: string | null | undefined, decimals = 2): number | null {
  if (typeof amount !== 'string') return null;
  const m = MONEY_RE.exec(amount.trim());
  if (!m) return null;
  const frac = m[3] ?? '';
  if (frac.length > decimals && /[1-9]/.test(frac.slice(decimals))) return null;
  const minor = Number(m[2]) * 10 ** decimals + Number(frac.slice(0, decimals).padEnd(decimals, '0') || '0');
  return m[1] && minor !== 0 ? -minor : minor;
}

/** Integer minor units -> wire text with exactly `decimals` places. */
export function minorToMoney(minor: number, decimals = 2): string {
  if (!Number.isInteger(minor)) return '';
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  if (decimals === 0) return `${sign}${abs}`;
  const factor = 10 ** decimals;
  return `${sign}${Math.floor(abs / factor)}.${String(abs % factor).padStart(decimals, '0')}`;
}

/** Amount > 0 (exact, on minor units). */
export function isPositiveMoney(amount: string | null | undefined): boolean {
  const minor = moneyToMinor(amount, 4);
  return minor !== null && minor > 0;
}

export function isNegativeMoney(amount: string | null | undefined): boolean {
  const minor = moneyToMinor(amount, 4);
  return minor !== null && minor < 0;
}

/** Display text of a wire amount in its currency. */
export function formatAffiliateMoney(amount: string | null | undefined, currency: string, locale: string): string {
  if (typeof amount !== 'string' || !MONEY_RE.test(amount.trim())) return '–';
  const text = amount.trim();
  const places = (text.split('.')[1] ?? '').length;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    }).format(Number(text));
  } catch {
    return `${text} ${currency}`.trim();
  }
}

/**
 * Money typed by the owner ("14,40", "-5") -> wire text with the currency's
 * decimals, or null. `allowNegative` for adjustments; zero is never valid.
 * The absolute value stays below 10^8 (Decimal(10,2)).
 */
export function parseMoneyInput(text: string, decimals: number, allowNegative: boolean): string | null {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  const re = decimals > 0 ? new RegExp(`^(-)?(\\d{1,8})(?:\\.(\\d{1,${decimals}}))?$`) : /^(-)?(\d{1,8})$/;
  const m = re.exec(cleaned);
  if (!m) return null;
  if (m[1] && !allowNegative) return null;
  const minor = moneyToMinor(cleaned, decimals);
  if (minor === null || minor === 0) return null;
  if (Math.abs(minor) >= 10 ** 8 * 10 ** decimals) return null;
  return minorToMoney(minor, decimals);
}

/** A row can be marked paid when its available balance is above zero. */
export function canMarkPaid(totals: AffiliateTotals): boolean {
  return isPositiveMoney(totals.available);
}

/** The payout API errors that mean "the balance moved": reload the list. */
export function isBalanceChanged(err: unknown): boolean {
  const code = errorCode(err);
  return code === 'AFFILIATE_TOTAL_CHANGED' || code === 'AFFILIATE_NOTHING_DUE';
}

/** New total sent with AFFILIATE_TOTAL_CHANGED (`params.total`), when present. */
export function changedTotal(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const payload = (err as { payload?: unknown }).payload;
  const params = payload && typeof payload === 'object' ? (payload as { params?: unknown }).params : undefined;
  const total = params && typeof params === 'object' ? (params as { total?: unknown }).total : undefined;
  return typeof total === 'string' && MONEY_RE.test(total) ? total : null;
}

// ─── Dates ───────────────────────────────────────────────────────────────────

/** Today as YYYY-MM-DD in the browser's local calendar (the payout date default). */
export function localToday(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** A payout date: a real day, not after today. */
export function isPayoutDate(value: string, today: string = localToday()): boolean {
  return isDay(value) && value <= today;
}

// ─── Codes and share link ────────────────────────────────────────────────────

/** What the code field keeps while typing: upper case, no whitespace (the API stores it so). */
export function normalizeAffiliateCode(raw: string): string {
  return raw.toUpperCase().replace(/\s/g, '').slice(0, AFFILIATE_CODE_MAX);
}

/** Local pre-check of a code before the availability request. */
export function codeShapeIssue(code: string): 'EMPTY' | 'TOO_LONG' | null {
  if (!code) return 'EMPTY';
  if (code.length > AFFILIATE_CODE_MAX) return 'TOO_LONG';
  return null;
}

/**
 * Code suggestion from the affiliate's name: letters and digits of the
 * first word, upper case, at most 12 characters ("Sara Ali" -> "SARA").
 */
export function suggestCode(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return first
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 12);
}

const COUPON_PARAM_RE = /^[A-Za-z0-9_-]{1,32}$/;

/**
 * Share link of a code: the store's public base URL + `?<param>=CODE`
 * (the storefront applies it when coupon links are on). Null when a part is
 * missing.
 */
export function affiliateShareLink(
  baseUrl: string | null | undefined,
  code: string | null | undefined,
  couponParam: string | null | undefined,
): string | null {
  const trimmed = (code ?? '').trim();
  const base = (baseUrl ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!trimmed || !base) return null;
  const param = couponParam && COUPON_PARAM_RE.test(couponParam.trim()) ? couponParam.trim() : DEFAULT_AFFILIATE_COUPON_PARAM;
  return `${base}/?${param}=${encodeURIComponent(trimmed)}`;
}

// ─── Add affiliate form ──────────────────────────────────────────────────────

export type AffiliateCodeSource = 'new' | 'existing';

export interface AddAffiliateForm {
  customer_id: string;
  label: string;
  rate: string;
  note: string;
  source: AffiliateCodeSource;
  code: string;
  discount_kind: AffiliateDiscountKind;
  discount_value: string;
  promotion_id: string;
}

export type AddAffiliateField = 'customer_id' | 'label' | 'rate' | 'note' | 'code' | 'discount_value' | 'promotion_id';

export interface AddAffiliateIssue {
  field: AddAffiliateField;
  /** Key under creator.affiliates.add.issues. */
  key: string;
}

export function emptyAddAffiliateForm(settings: AffiliatesSettings): AddAffiliateForm {
  return {
    customer_id: '',
    label: '',
    rate: settings.default_rate_bp > 0 ? bpToPercentText(settings.default_rate_bp) : '',
    note: '',
    source: 'new',
    code: '',
    discount_kind: 'percentage',
    discount_value: '0',
    promotion_id: '',
  };
}

/**
 * Buyer discount typed by the owner -> number, or null. 0 is allowed (the
 * code then only attributes the sale). Percent: 0..100 with at most two
 * decimals; fixed: >= 0 with at most the currency's decimals.
 */
export function parseDiscountValue(text: string, kind: AffiliateDiscountKind, decimals: number): number | null {
  const cleaned = text.trim().replace(',', '.');
  const places = kind === 'percentage' ? 2 : decimals;
  const re = places > 0 ? new RegExp(`^\\d{1,8}(?:\\.\\d{1,${places}})?$`) : /^\d{1,8}$/;
  if (!re.test(cleaned)) return null;
  const value = Number(cleaned);
  if (kind === 'percentage' && value > 100) return null;
  return value;
}

/** Problems of the add form, in screen order (empty = ready to send). */
export function addAffiliateIssues(form: AddAffiliateForm, decimals: number): AddAffiliateIssue[] {
  const issues: AddAffiliateIssue[] = [];
  if (!form.customer_id) issues.push({ field: 'customer_id', key: 'customerRequired' });
  const label = form.label.trim();
  if (!label) issues.push({ field: 'label', key: 'labelRequired' });
  else if (label.length > AFFILIATE_LABEL_MAX) issues.push({ field: 'label', key: 'labelTooLong' });
  if (form.source === 'new') {
    const shape = codeShapeIssue(normalizeAffiliateCode(form.code));
    if (shape === 'EMPTY') issues.push({ field: 'code', key: 'codeRequired' });
    if (parseDiscountValue(form.discount_value, form.discount_kind, decimals) === null) {
      issues.push({ field: 'discount_value', key: form.discount_kind === 'percentage' ? 'discountPercent' : 'discountFixed' });
    }
  } else if (!form.promotion_id) {
    issues.push({ field: 'promotion_id', key: 'couponRequired' });
  }
  if (!isCodeRateBp(percentTextToBp(form.rate))) issues.push({ field: 'rate', key: 'rateRange' });
  if (form.note.trim().length > AFFILIATE_NOTE_MAX) issues.push({ field: 'note', key: 'noteTooLong' });
  return issues;
}

/** POST /stores/my/affiliates/codes body (exactly one of promotion_id / new_coupon). */
export function createAffiliateBody(form: AddAffiliateForm, decimals: number): {
  customer_id: string;
  label: string;
  rate_bp: number;
  note?: string;
  promotion_id?: string;
  new_coupon?: { code: string; discount_kind: AffiliateDiscountKind; value: number };
} {
  const note = form.note.trim();
  const base = {
    customer_id: form.customer_id,
    label: form.label.trim(),
    rate_bp: percentTextToBp(form.rate) ?? 0,
    ...(note ? { note } : {}),
  };
  if (form.source === 'existing') return { ...base, promotion_id: form.promotion_id };
  return {
    ...base,
    new_coupon: {
      code: normalizeAffiliateCode(form.code),
      discount_kind: form.discount_kind,
      value: parseDiscountValue(form.discount_value, form.discount_kind, decimals) ?? 0,
    },
  };
}

// ─── Reason / reference fields ───────────────────────────────────────────────

/** A required reason (adjustment, void): 1..500 characters after trim. */
export function isReasonValid(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= AFFILIATE_REASON_MAX;
}

export function isReferenceValid(text: string): boolean {
  return text.trim().length <= AFFILIATE_REFERENCE_MAX;
}

// ─── Responses ───────────────────────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Guarded read of GET /stores/my/affiliates (a broken answer becomes an empty list). */
export function normalizeAffiliateList(raw: unknown): OwnerAffiliateListResponse {
  const obj = isRecord(raw) ? raw : {};
  const items = Array.isArray(obj.items) ? (obj.items.filter(isRecord) as unknown as OwnerAffiliateRow[]) : [];
  return {
    currency: typeof obj.currency === 'string' && obj.currency ? obj.currency : 'SEK',
    app_enabled: obj.app_enabled === true,
    coupon_autoapply: obj.coupon_autoapply === true,
    coupon_param:
      typeof obj.coupon_param === 'string' && COUPON_PARAM_RE.test(obj.coupon_param)
        ? obj.coupon_param
        : DEFAULT_AFFILIATE_COUPON_PARAM,
    settings: normalizeAffiliatesSettings(obj.settings),
    has_unpaid_balance: obj.has_unpaid_balance === true,
    items: items.filter((row) => typeof row.key === 'string' && isRecord(row.totals)),
  };
}

/** The code a row shows: its newest ACTIVE code, else its newest one. */
export function currentCode(row: OwnerAffiliateRow) {
  return row.codes.find((c) => c.status === 'ACTIVE') ?? row.codes[0] ?? null;
}

/** Display name of an affiliate row: the customer, else the code label. */
export function affiliateRowName(row: OwnerAffiliateRow): string {
  return row.customer?.name || row.customer?.email || currentCode(row)?.label || '';
}

export interface LinkedPromotionInfo {
  label: string;
  customer_name: string | null;
  status: 'ACTIVE' | 'ENDED';
}

/** promotion_id -> link of GET /stores/my/affiliates/linked-promotions. */
export function linkedPromotionMap(raw: unknown): Map<string, LinkedPromotionInfo> {
  const map = new Map<string, LinkedPromotionInfo>();
  const items = isRecord(raw) && Array.isArray((raw as Partial<LinkedPromotionsResponse>).items) ? (raw.items as unknown[]) : [];
  for (const item of items) {
    if (!isRecord(item) || typeof item.promotion_id !== 'string' || !item.promotion_id) continue;
    const status = item.status === 'ENDED' ? 'ENDED' : 'ACTIVE';
    const current = map.get(item.promotion_id);
    // One link per promotion (unique); an ACTIVE one wins if the answer repeats it.
    if (current && current.status === 'ACTIVE') continue;
    map.set(item.promotion_id, {
      label: typeof item.label === 'string' ? item.label : '',
      customer_name: typeof item.customer_name === 'string' && item.customer_name ? item.customer_name : null,
      status,
    });
  }
  return map;
}

/** Badge text source of a linked coupon: the affiliate's name, else the label. */
export function linkedBadgeName(info: LinkedPromotionInfo): string {
  return info.customer_name || info.label;
}

// ─── Errors ──────────────────────────────────────────────────────────────────

function errorCode(err: unknown): string | undefined {
  const code = err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code ? code : undefined;
}

/**
 * Key under creator.affiliates.errors of a failed request: its code when
 * translated there, else "generic". Raw API or validator text is never
 * shown; PROMOTION_COUPON_CODE_TAKEN has a neutral text that names no store.
 */
export function affiliateErrorKey(err: unknown, hasTranslation: (code: string) => boolean): string {
  const code = errorCode(err);
  return code && hasTranslation(code) ? code : 'generic';
}

/** Error codes the page translates (pinned by the i18n test). */
export const AFFILIATE_ERROR_CODES = [
  'AFFILIATE_INPUT_INVALID',
  'AFFILIATE_CUSTOMER_NOT_FOUND',
  'AFFILIATE_PROMOTION_NOT_FOUND',
  'AFFILIATE_PROMOTION_NOT_ELIGIBLE',
  'AFFILIATE_PROMOTION_LINKED',
  'AFFILIATE_CUSTOMER_HAS_CODE',
  'AFFILIATE_APP_NOT_ENABLED',
  'AFFILIATE_STORE_NOT_INDEPENDENT',
  'AFFILIATE_CODE_NOT_FOUND',
  'AFFILIATE_CODE_ENDED',
  'AFFILIATE_COMMISSION_NOT_FOUND',
  'AFFILIATE_STORE_AMOUNT_SET',
  'AFFILIATE_COMMISSION_PAID',
  'AFFILIATE_NOTHING_DUE',
  'AFFILIATE_TOTAL_CHANGED',
  'PROMOTION_COUPON_CODE_TAKEN',
  'PROMOTION_PERCENT_OVER_100',
] as const;
