// Pure helpers of the price screens (Namez Business phase 3): the rule set
// form, the live price example, the sale price preview of a REPRICE run, the
// pending list and the coded refusals.
//
// Mirrors the API contract of `supplier-sync/dto/prices.dto.ts`,
// `pricing/pricing.constants.ts` and `pricing/pricing.types.ts`. Every answer
// goes through a normalizer that copies named fields only and bounds every
// text. The API sends sale prices and the owner's own rules; it never sends a
// supplier base, a cost or a price detail, and no shape below has a field for
// one.
//
// Money rule: amounts are decimal TEXT end to end. Nothing here adds,
// multiplies or rounds a price with a number type. The live example calls the
// shared function (`@multi-stores/core/supplier-price`), the same code the
// API uses to price, and its "exact" figure is plain integer (BigInt)
// arithmetic.
//
// No React and no request here (the requests are in supplierSyncPrices.api.ts),
// so `node --test` can load this file.

import { salePrice, validatePriceRule, type PriceRule } from '@multi-stores/core/supplier-price';
import { SUPPLIER_SYNC_BASE, type SupplierRunView } from './supplierSync.ts';

// ─── Lists mirrored from the API ─────────────────────────────────────────────

export const PRICES_BASE = `${SUPPLIER_SYNC_BASE}/prices`;

export const SALE_STATES = ['PRICED', 'HELD', 'UNPRICED', 'MANUAL'] as const;
export type SaleState = (typeof SALE_STATES)[number];
export const MODEL_PRICE_ACTIONS = ['PRICE', 'UNCHANGED', 'MANUAL', 'UNPRICED', 'SKIP'] as const;
export type ModelPriceAction = (typeof MODEL_PRICE_ACTIONS)[number];
export const PRICE_ACTIONS = [...MODEL_PRICE_ACTIONS, 'ERROR'] as const;
export type PriceAction = (typeof PRICE_ACTIONS)[number];
export const RULE_SET_STATUSES = ['DRAFT', 'APPLIED', 'SUPERSEDED', 'DISCARDED'] as const;
export type RuleSetStatus = (typeof RULE_SET_STATUSES)[number];
export const PENDING_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'APPLIED', 'SUPERSEDED'] as const;
export type PendingStatus = (typeof PENDING_STATUSES)[number];
export const PENDING_DECISIONS = ['approve', 'reject'] as const;
export type PendingDecision = (typeof PENDING_DECISIONS)[number];

/** How the sale price of one variant moves in a plan (one word per variant). */
export const VARIANT_CHANGES = ['first_price', 'up', 'down', 'same', 'held', 'hidden', 'unhidden', 'unlinked', 'none'] as const;
export type VariantChange = (typeof VARIANT_CHANGES)[number];

export const RULE_SCOPES = ['GLOBAL', 'ORIGIN'] as const;
export type RuleScope = (typeof RULE_SCOPES)[number];
export const ROUND_MODES = ['up', 'nearest'] as const;
export type RoundMode = (typeof ROUND_MODES)[number];
export const ZERO_PRICE_MODES = ['hide'] as const;
export const MANUAL_PRICE_MODES = ['keep', 'overwrite'] as const;
export type ManualPriceMode = (typeof MANUAL_PRICE_MODES)[number];
export const UPDATE_MODES = ['manual', 'auto'] as const;
export type UpdateMode = (typeof UPDATE_MODES)[number];
export const PRICE_ORIGINS = ['roly', 'stamina'] as const;
export type PriceOrigin = (typeof PRICE_ORIGINS)[number];

export const REPRICE_STAGES = ['plan', 'prices', 'finalize', 'report'] as const;
export type RepriceStage = (typeof REPRICE_STAGES)[number];
export const REPRICE_TRIGGERS = ['manual', 'rule_change', 'supplier_change'] as const;
export type RepriceTrigger = (typeof REPRICE_TRIGGERS)[number];

export const MAX_RULES_PER_SET = 12;
export const DECIMAL_TEXT_MAX = 16;
export const RULE_NOTE_MAX = 200;
export const HOLD_PCT_MIN = 1;
export const HOLD_PCT_MAX = 100;
export const FX_REMINDER_DAYS_MIN = 7;
export const FX_REMINDER_DAYS_MAX = 730;
export const MAX_ACCEPT_CODES = 8;
export const PENDING_PAGE_SIZE = 50;
export const PENDING_DECIDE_MAX_SKUS = 500;
export const SUPPLIER_SKU_MAX = 64;
export const MODEL_CODE_QUERY_MAX = 64;
/** A dry run older than this no longer allows an apply (the API's limit). */
export const REPRICE_DRY_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** The change histogram: five buckets (0-1, 1-5, 5-15, 15-30, above 30 percent). */
export const CHANGE_BUCKET_BOUNDS_PCT = [1, 5, 15, 30] as const;
export const PRICE_SAMPLES_MAX = 20;
export const MARGIN_MODEL_CODES_MAX = 50;

/** Warnings of a save that need `confirm: [code]` in the body. */
export const RULE_SET_WARNING_CODES = ['BELOW_ONE', 'FACTOR_JUMP', 'FX_RANGE'] as const;
export type RuleSetWarningCode = (typeof RULE_SET_WARNING_CODES)[number];

/** Why a save of a rule set is refused (labels under `supplierSync.prices.ruleIssue`). */
export const RULE_SET_ISSUE_CODES = [
  'MULTIPLIER',
  'FX_RATE',
  'ROUND_STEP',
  'ROUND_MODE',
  'RULE_SET_SHAPE',
  'RULE_SET_TOO_MANY',
  'BASE_CURRENCY',
  'RULE_CURRENCY',
  'RULE_SCOPE',
  'RULE_SCOPE_REF',
  'RULE_DUPLICATE',
  'RULE_GLOBAL_MISSING',
  'RULE_STORE_CURRENCY',
  'RULE_BASE_FX',
  'ROUND_STEP_BAND',
  'FX_SET_AT',
  'ZERO_PRICE',
  'MANUAL_PRICES',
  'UPDATE_MODE',
  'HOLD_PCT',
  'ALLOW_BELOW_COST',
  'FX_REMINDER_DAYS',
] as const;
export type RuleSetIssueCode = (typeof RULE_SET_ISSUE_CODES)[number];

/** Guards the owner cannot accept: an apply stops before its first write. */
export const HARD_PRICE_GUARD_CODES = [
  'GUARD_APP_OFF',
  'GUARD_STORE_UNREADABLE',
  'PRICE_RULE_INVALID',
  'REPRICE_PLAN_CHANGED',
  'GUARD_PRICE_LOSS',
] as const;
/** Guards that block unless the request lists them in `accept`. */
export const CONFIRMABLE_PRICE_GUARD_CODES = [
  'GUARD_UNPRICED_SHARE',
  'GUARD_MEDIAN_JUMP',
  'GUARD_EXTREME',
  'GUARD_BELOW_COST',
  'GUARD_RULE_NOT_EXPLAINING',
] as const;
export type ConfirmablePriceGuardCode = (typeof CONFIRMABLE_PRICE_GUARD_CODES)[number];
export const PRICE_GUARD_CODES = [...HARD_PRICE_GUARD_CODES, ...CONFIRMABLE_PRICE_GUARD_CODES] as const;
export type PriceGuardCode = (typeof PRICE_GUARD_CODES)[number];

/** Every kind of issue a price run records (labels under `supplierSync.issueCode`). */
export const PRICE_ISSUE_CODES = [
  'PRICE_MISSING',
  'PRICE_MANUAL',
  'PRICE_HELD',
  'PRICE_ZERO_UNPUBLISHED',
  'PRICE_ROWS_MOVED',
  'PRICE_VARIANT_UNLINKED',
  'PRICE_OUT_OF_RANGE',
  'WRITE_LOCK_TIMEOUT',
  'WRITE_FAILED',
  ...PRICE_GUARD_CODES,
] as const;

/** Coded refusals of "start a price run" (sentences under `errors.<CODE>`). */
export const REPRICE_REFUSAL_CODES = [
  'SUPPLIER_RUN_ACTIVE',
  'SUPPLIER_RUN_LIMIT',
  'SUPPLIER_RUN_OPTIONS_INVALID',
  'PRICE_RULE_SET_MISSING',
  'PRICE_RULE_SET_INVALID',
  'PRICE_STORE_CURRENCY',
  'PRICE_LEDGER_NOT_QUALIFIED',
  'PRICE_DRY_RUN_REQUIRED',
  'SUPPLIER_SHAPES_UNVERIFIED',
  'PRICE_NOTHING_IMPORTED',
] as const;

/** Coded refusals of the price routes (rules, pending list, model look-up). */
export const PRICE_ROUTE_ERROR_CODES = [
  'PRICE_RULES_INVALID',
  'PRICE_RULES_CONFIRM_REQUIRED',
  'PRICE_DRAFT_MISSING',
  'PRICE_RULE_SET_MISSING',
  'SUPPLIER_RUN_ACTIVE',
  'SUPPLIER_NOT_VERIFIED',
  'SUPPLIER_MODEL_NOT_FOUND',
  'PRICE_PENDING_NOT_FOUND',
  'PRICE_PENDING_INVALID',
  'PRICE_MODEL_NOT_MANUAL',
] as const;

/** Codes of phase 3 with a sentence under `errors.<CODE>`; the earlier phases' codes are not repeated. */
export const PRICE_ERROR_CODES: readonly string[] = [...new Set([...REPRICE_REFUSAL_CODES, ...PRICE_ROUTE_ERROR_CODES])].filter(
  (code) =>
    ![
      'SUPPLIER_RUN_ACTIVE',
      'SUPPLIER_RUN_LIMIT',
      'SUPPLIER_RUN_OPTIONS_INVALID',
      'SUPPLIER_SHAPES_UNVERIFIED',
      'SUPPLIER_NOT_VERIFIED',
      'SUPPLIER_MODEL_NOT_FOUND',
    ].includes(code),
);

export const isPriceGuardCode = (code: unknown): boolean => typeof code === 'string' && (PRICE_GUARD_CODES as readonly string[]).includes(code);
const isConfirmableGuard = (code: string): code is ConfirmablePriceGuardCode => (CONFIRMABLE_PRICE_GUARD_CODES as readonly string[]).includes(code);

// ─── Rule set ────────────────────────────────────────────────────────────────

export interface RuleSetRule {
  /** Upper-case three-letter code of the sale price. */
  currency: string;
  scope: RuleScope;
  /** ORIGIN: 'roly' | 'stamina'. GLOBAL: null. */
  scope_ref: PriceOrigin | null;
  /** Decimal text. */
  multiplier: string;
  fx_rate: string;
  round_step: string;
  round_mode: RoundMode;
  /** The day the rate was set (YYYY-MM-DD); null when it never was. */
  fx_set_at: string | null;
}

export interface PricePolicy {
  zero_price: 'hide';
  manual_prices: ManualPriceMode;
  update_mode: UpdateMode;
  hold_pct: number;
  allow_below_cost: boolean;
  fx_reminder_days: number;
}

export interface RuleSet {
  v: 1;
  /** What the ledger base is expected to be ('EUR'). */
  base_currency: string;
  rules: RuleSetRule[];
  policy: PricePolicy;
}

export interface FxAgeView {
  currency: string;
  scope: RuleScope;
  scope_ref: PriceOrigin | null;
  fx_set_at: string | null;
  age_days: number | null;
  stale: boolean;
}

export interface RuleSetView {
  version: number;
  status: RuleSetStatus;
  /** Null when the stored set no longer validates (`valid: false`). */
  rules: RuleSet | null;
  valid: boolean;
  frozen: boolean;
  note: string | null;
  created_by: string | null;
  created_at: string | null;
  applied_at: string | null;
  applied_run_id: string | null;
  fx: FxAgeView[];
}

export interface PriceRulesAnswer {
  store_currency: string;
  applied: RuleSetView | null;
  draft: RuleSetView | null;
  defaults: RuleSet;
  /** Band step per currency ({"SEK": "1", "EUR": "0.05"}). */
  band_steps: Record<string, string>;
  /** A version some variants were priced with although its apply did not finish. */
  unfinished_version: number | null;
  pending_count: number;
  history: RuleSetView[];
}

export interface SaveRuleSetAnswer {
  draft: RuleSetView;
  confirmed: string[];
}

// ─── Model look-up, pending list ─────────────────────────────────────────────

export interface VariantPriceView {
  supplier_sku: string;
  state: SaleState;
  change: VariantChange;
  old_amount: string | null;
  new_amount: string | null;
  change_pct: string | null;
  active_before: boolean | null;
  active_after: boolean | null;
  alt: Record<string, string>;
}

export interface ModelPriceView {
  code: string;
  product_id: string | null;
  version: number;
  currency: string;
  action: ModelPriceAction;
  base_price_before: string | null;
  base_price_after: string | null;
  manual: boolean;
  zero_guard: boolean;
  variants: VariantPriceView[];
}

export interface PendingPriceView {
  supplier_sku: string;
  model_code: string;
  currency: string;
  old_amount: string;
  new_amount: string;
  change_pct: string;
  status: PendingStatus;
  run_id: string | null;
  decided_at: string | null;
  updated_at: string | null;
}

export interface PendingPricesAnswer {
  items: PendingPriceView[];
  total: number;
  page: number;
  limit: number;
  by_status: Record<string, number>;
}

// ─── Run options and blocks ──────────────────────────────────────────────────

export interface RepriceOptions {
  rule_set_version: number | null;
  model_codes: string[] | null;
  origin: PriceOrigin | null;
  trigger: RepriceTrigger;
  /** Price the variants held back for a large supplier-side change. */
  approve_held: boolean;
  /** APPLY only: the digest of the dry run the owner saw. */
  confirm_digest: string | null;
  /** APPLY only: confirmable guard codes the owner accepted. */
  accept: string[];
}

export const DEFAULT_REPRICE_OPTIONS: Readonly<RepriceOptions> = Object.freeze({
  rule_set_version: null,
  model_codes: null,
  origin: null,
  trigger: 'manual',
  approve_held: false,
  confirm_digest: null,
  accept: [],
});

export interface DirectionStats {
  n: number;
  min_pct: string;
  median_pct: string;
  p95_pct: string;
  max_pct: string;
}

export interface ChangeStats {
  up: DirectionStats | null;
  down: DirectionStats | null;
  median_pct: string | null;
  max_factor: string | null;
  /** Five numbers: variants per bucket of CHANGE_BUCKET_BOUNDS_PCT. */
  histogram: number[];
}

export interface RepriceCounts {
  models: Record<ModelPriceAction, number>;
  variants: Record<VariantChange, number>;
  priced_before: number;
  priced_after: number;
  below_cost: number;
  zero_guard: number;
}

export interface PriceGuardResult {
  code: string;
  blocking: boolean;
  confirmable: boolean;
  detail: Record<string, number | string | boolean | null>;
}

export interface PriceSample {
  model_code: string;
  supplier_sku: string;
  old_amount: string | null;
  new_amount: string;
  change_pct: string | null;
}

export interface AltCurrencyBlock {
  currency: string;
  priced: number;
  samples: { model_code: string; supplier_sku: string; amount: string }[];
}

export interface MarginBlock {
  ran: boolean;
  checked: number;
  below_cost: number;
  thin: number;
  by_band: { min_qty: number; pct: number; checked: number; below_cost: number; thin: number }[];
  model_codes: string[];
}

export interface RepricePreviewBlock {
  options: RepriceOptions;
  rule_set: { version: number; fingerprint: string; rules: RuleSet | null };
  currency: string;
  ledger_run_id: string;
  counts: RepriceCounts;
  change: ChangeStats;
  samples: { up: PriceSample[]; down: PriceSample[]; even: PriceSample[] };
  alt: AltCurrencyBlock[];
  margin: MarginBlock;
  issues: Record<string, number>;
  guards: PriceGuardResult[];
  blocking: boolean;
  needs_accept: string[];
  /** sha256 hex of the plan: sent back as `confirm_digest` by an apply. */
  digest: string;
}

export interface DurationStats {
  n: number;
  p50: number;
  p95: number;
  max: number;
}

export interface RepriceReportBlock {
  options: RepriceOptions;
  rule_set_version: number;
  currency: string;
  ledger_run_id: string;
  models: Record<PriceAction, number>;
  variants: Record<SaleState, number>;
  changes: Record<VariantChange, number>;
  zero_guard: number;
  pending: number;
  guards: PriceGuardResult[];
  tx_ms: DurationStats;
  lock_timeouts: number;
  retries: number;
  rows_moved: number;
  index: { rebuild_calls: number; price_rebuilds: number; rank_refreshes: number; store_rebuilds: number };
  revalidations: number;
  stage_ms: Record<string, number>;
  finished: boolean;
}

// ─── Small readers ───────────────────────────────────────────────────────────

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const rec = (v: unknown): Rec => (isRecord(v) ? v : {});
const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.slice(0, max) : '');
const strOrNull = (v: unknown, max = 500): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : fallback;
const strings = (v: unknown, max: number, each = 64): string[] =>
  list(v)
    .filter((x): x is string => typeof x === 'string' && x.length > 0)
    .slice(0, max)
    .map((x) => x.slice(0, each));
const counter = (v: unknown, max = 64): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(rec(v)).slice(0, max)) if (typeof n === 'number' && Number.isFinite(n)) out[k.slice(0, 64)] = n;
  return out;
};
/** A counter over a fixed list of keys: every key present, a missing one is 0. */
function fixedCounter<T extends string>(keys: readonly T[], v: unknown): Record<T, number> {
  const o = rec(v);
  return Object.fromEntries(keys.map((k) => [k, num(o[k])])) as Record<T, number>;
}
/** A decimal arrives as text; a number is accepted too (the API never sends one). */
const DECIMAL_ANY = /^-?\d+(?:\.\d+)?$/;
/** Decimal text (a number is turned into its text); anything else is null. */
const decimal = (v: unknown): string | null => {
  const text = typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  return text.length > 0 && text.length <= 32 && DECIMAL_ANY.test(text) ? text : null;
};

// ─── Normalizers: rule sets ──────────────────────────────────────────────────

function originOrNull(v: unknown): PriceOrigin | null {
  return typeof v === 'string' && (PRICE_ORIGINS as readonly string[]).includes(v) ? (v as PriceOrigin) : null;
}

function normalizeRule(raw: unknown): RuleSetRule | null {
  const o = rec(raw);
  const currency = str(o.currency, 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const scope = oneOf(o.scope, RULE_SCOPES, 'GLOBAL');
  return {
    currency,
    scope,
    scope_ref: scope === 'ORIGIN' ? originOrNull(o.scope_ref) : null,
    multiplier: str(o.multiplier, DECIMAL_TEXT_MAX),
    fx_rate: str(o.fx_rate, DECIMAL_TEXT_MAX),
    round_step: str(o.round_step, DECIMAL_TEXT_MAX),
    round_mode: oneOf(o.round_mode, ROUND_MODES, 'up'),
    fx_set_at: strOrNull(o.fx_set_at, 10),
  };
}

function normalizePolicy(raw: unknown): PricePolicy {
  const o = rec(raw);
  return {
    zero_price: 'hide',
    manual_prices: oneOf(o.manual_prices, MANUAL_PRICE_MODES, 'keep'),
    update_mode: oneOf(o.update_mode, UPDATE_MODES, 'manual'),
    hold_pct: num(o.hold_pct),
    allow_below_cost: o.allow_below_cost === true,
    fx_reminder_days: num(o.fx_reminder_days),
  };
}

/** A rule set as the API stores it; null when it has no rules array. */
export function normalizeRuleSet(raw: unknown): RuleSet | null {
  if (!isRecord(raw) || !Array.isArray(raw.rules)) return null;
  return {
    v: 1,
    base_currency: str(raw.base_currency, 3).toUpperCase() || 'EUR',
    rules: list(raw.rules)
      .slice(0, MAX_RULES_PER_SET)
      .map(normalizeRule)
      .filter((r): r is RuleSetRule => r !== null),
    policy: normalizePolicy(raw.policy),
  };
}

function normalizeFx(raw: unknown): FxAgeView | null {
  const o = rec(raw);
  const currency = str(o.currency, 3);
  if (!currency) return null;
  const scope = oneOf(o.scope, RULE_SCOPES, 'GLOBAL');
  return {
    currency,
    scope,
    scope_ref: scope === 'ORIGIN' ? originOrNull(o.scope_ref) : null,
    fx_set_at: strOrNull(o.fx_set_at, 10),
    age_days: numOrNull(o.age_days),
    stale: o.stale === true,
  };
}

export function normalizeRuleSetView(raw: unknown): RuleSetView | null {
  if (!isRecord(raw)) return null;
  const version = num(raw.version);
  if (!(version >= 1)) return null;
  const rules = normalizeRuleSet(raw.rules);
  return {
    version,
    status: oneOf(raw.status, RULE_SET_STATUSES, 'SUPERSEDED'),
    rules,
    valid: raw.valid === true && rules !== null,
    frozen: raw.frozen === true,
    note: strOrNull(raw.note, RULE_NOTE_MAX),
    created_by: strOrNull(raw.created_by, 64),
    created_at: strOrNull(raw.created_at, 40),
    applied_at: strOrNull(raw.applied_at, 40),
    applied_run_id: strOrNull(raw.applied_run_id, 64),
    fx: list(raw.fx)
      .slice(0, MAX_RULES_PER_SET)
      .map(normalizeFx)
      .filter((f): f is FxAgeView => f !== null),
  };
}

function textCounter(v: unknown, max = 16): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, x] of Object.entries(rec(v)).slice(0, max)) {
    const d = decimal(x);
    if (d !== null) out[k.slice(0, 3)] = d;
  }
  return out;
}

export function normalizePriceRulesAnswer(raw: unknown): PriceRulesAnswer | null {
  if (!isRecord(raw)) return null;
  const defaults = normalizeRuleSet(raw.defaults);
  if (!defaults) return null;
  return {
    store_currency: str(raw.store_currency, 3).toUpperCase(),
    applied: normalizeRuleSetView(raw.applied),
    draft: normalizeRuleSetView(raw.draft),
    defaults,
    band_steps: textCounter(raw.band_steps),
    unfinished_version: numOrNull(raw.unfinished_version),
    pending_count: num(raw.pending_count),
    history: list(raw.history)
      .slice(0, 50)
      .map(normalizeRuleSetView)
      .filter((v): v is RuleSetView => v !== null),
  };
}

export function normalizeSaveAnswer(raw: unknown): SaveRuleSetAnswer | null {
  const o = rec(raw);
  const draft = normalizeRuleSetView(o.draft);
  return draft ? { draft, confirmed: strings(o.confirmed, 8, 24) } : null;
}

// ─── Normalizers: model look-up, pending list ────────────────────────────────

function normalizeVariantPrice(raw: unknown): VariantPriceView {
  const o = rec(raw);
  return {
    supplier_sku: str(o.supplier_sku, SUPPLIER_SKU_MAX),
    state: oneOf(o.state, SALE_STATES, 'UNPRICED'),
    change: oneOf(o.change, VARIANT_CHANGES, 'none'),
    old_amount: decimal(o.old_amount),
    new_amount: decimal(o.new_amount),
    change_pct: decimal(o.change_pct),
    active_before: typeof o.active_before === 'boolean' ? o.active_before : null,
    active_after: typeof o.active_after === 'boolean' ? o.active_after : null,
    alt: textCounter(o.alt),
  };
}

export function normalizeModelPrice(raw: unknown): ModelPriceView | null {
  const o = rec(raw);
  const code = str(o.code, MODEL_CODE_QUERY_MAX);
  if (!code) return null;
  return {
    code,
    product_id: strOrNull(o.product_id, 64),
    version: num(o.version),
    currency: str(o.currency, 3),
    action: oneOf(o.action, MODEL_PRICE_ACTIONS, 'SKIP'),
    base_price_before: decimal(o.base_price_before),
    base_price_after: decimal(o.base_price_after),
    manual: o.manual === true,
    zero_guard: o.zero_guard === true,
    variants: list(o.variants).slice(0, 500).map(normalizeVariantPrice),
  };
}

export function normalizePendingPrice(raw: unknown): PendingPriceView | null {
  const o = rec(raw);
  const sku = str(o.supplier_sku, SUPPLIER_SKU_MAX);
  const oldAmount = decimal(o.old_amount);
  const newAmount = decimal(o.new_amount);
  if (!sku || oldAmount === null || newAmount === null) return null;
  return {
    supplier_sku: sku,
    model_code: str(o.model_code, MODEL_CODE_QUERY_MAX),
    currency: str(o.currency, 3),
    old_amount: oldAmount,
    new_amount: newAmount,
    change_pct: decimal(o.change_pct) ?? '0.00',
    status: oneOf(o.status, PENDING_STATUSES, 'PENDING'),
    run_id: strOrNull(o.run_id, 64),
    decided_at: strOrNull(o.decided_at, 40),
    updated_at: strOrNull(o.updated_at, 40),
  };
}

export function normalizePendingAnswer(raw: unknown): PendingPricesAnswer {
  const o = rec(raw);
  const items = list(o.items)
    .map(normalizePendingPrice)
    .filter((v): v is PendingPriceView => v !== null);
  return { items, total: Math.max(num(o.total), items.length), page: num(o.page) || 1, limit: num(o.limit) || PENDING_PAGE_SIZE, by_status: counter(o.by_status, 8) };
}

export function normalizeDecideAnswer(raw: unknown): { changed: number } {
  return { changed: num(rec(raw).changed) };
}

// ─── Normalizers: run blocks ─────────────────────────────────────────────────

export function normalizeRepriceOptions(raw: unknown): RepriceOptions {
  const o = rec(raw);
  const codes = strings(o.model_codes, 200, 64);
  const digest = typeof o.confirm_digest === 'string' && /^[0-9a-f]{64}$/.test(o.confirm_digest) ? o.confirm_digest : null;
  const version = numOrNull(o.rule_set_version);
  return {
    rule_set_version: version !== null && Number.isInteger(version) && version >= 1 ? version : null,
    model_codes: codes.length > 0 ? codes : null,
    origin: originOrNull(o.origin),
    trigger: oneOf(o.trigger, REPRICE_TRIGGERS, 'manual'),
    approve_held: o.approve_held === true,
    confirm_digest: digest,
    accept: strings(o.accept, MAX_ACCEPT_CODES, 48),
  };
}

function guards(raw: unknown): PriceGuardResult[] {
  return list(raw)
    .slice(0, 20)
    .map((g) => {
      const o = rec(g);
      const detail: PriceGuardResult['detail'] = {};
      for (const [k, v] of Object.entries(rec(o.detail)).slice(0, 12)) {
        if (typeof v === 'number' && Number.isFinite(v)) detail[k.slice(0, 32)] = v;
        else if (typeof v === 'string') detail[k.slice(0, 32)] = v.slice(0, 32);
        else if (typeof v === 'boolean' || v === null) detail[k.slice(0, 32)] = v;
      }
      return { code: str(o.code, 48), blocking: o.blocking === true, confirmable: o.confirmable === true, detail };
    })
    .filter((g) => g.code.length > 0);
}

function direction(raw: unknown): DirectionStats | null {
  if (!isRecord(raw)) return null;
  return {
    n: num(raw.n),
    min_pct: decimal(raw.min_pct) ?? '0.00',
    median_pct: decimal(raw.median_pct) ?? '0.00',
    p95_pct: decimal(raw.p95_pct) ?? '0.00',
    max_pct: decimal(raw.max_pct) ?? '0.00',
  };
}

function histogram(raw: unknown): number[] {
  const values = list(raw).slice(0, CHANGE_BUCKET_BOUNDS_PCT.length + 1).map(num);
  while (values.length < CHANGE_BUCKET_BOUNDS_PCT.length + 1) values.push(0);
  return values;
}

function sample(raw: unknown): PriceSample {
  const o = rec(raw);
  return {
    model_code: str(o.model_code, MODEL_CODE_QUERY_MAX),
    supplier_sku: str(o.supplier_sku, SUPPLIER_SKU_MAX),
    old_amount: decimal(o.old_amount),
    new_amount: decimal(o.new_amount) ?? '',
    change_pct: decimal(o.change_pct),
  };
}

const samples = (raw: unknown): PriceSample[] => list(raw).slice(0, PRICE_SAMPLES_MAX).map(sample);

function duration(raw: unknown): DurationStats {
  const o = rec(raw);
  return { n: num(o.n), p50: num(o.p50), p95: num(o.p95), max: num(o.max) };
}

function marginBlock(raw: unknown): MarginBlock {
  const o = rec(raw);
  return {
    ran: o.ran === true,
    checked: num(o.checked),
    below_cost: num(o.below_cost),
    thin: num(o.thin),
    by_band: list(o.by_band)
      .slice(0, 12)
      .map((b) => {
        const r = rec(b);
        return { min_qty: num(r.min_qty), pct: num(r.pct), checked: num(r.checked), below_cost: num(r.below_cost), thin: num(r.thin) };
      }),
    model_codes: strings(o.model_codes, MARGIN_MODEL_CODES_MAX, MODEL_CODE_QUERY_MAX),
  };
}

/** Block `reprice_preview` of a REPRICE report; null when the report has none. */
export function normalizeRepricePreview(raw: unknown): RepricePreviewBlock | null {
  if (!isRecord(raw)) return null;
  const digest = typeof raw.digest === 'string' && /^[0-9a-f]{64}$/.test(raw.digest) ? raw.digest : '';
  const ruleSet = rec(raw.rule_set);
  const g = guards(raw.guards);
  const change = rec(raw.change);
  const counts = rec(raw.counts);
  const s = rec(raw.samples);
  return {
    options: normalizeRepriceOptions(raw.options),
    rule_set: { version: num(ruleSet.version), fingerprint: str(ruleSet.fingerprint, 64), rules: normalizeRuleSet(ruleSet.rules) },
    currency: str(raw.currency, 3),
    ledger_run_id: str(raw.ledger_run_id, 64),
    counts: {
      models: fixedCounter(MODEL_PRICE_ACTIONS, rec(counts).models),
      variants: fixedCounter(VARIANT_CHANGES, rec(counts).variants),
      priced_before: num(counts.priced_before),
      priced_after: num(counts.priced_after),
      below_cost: num(counts.below_cost),
      zero_guard: num(counts.zero_guard),
    },
    change: {
      up: direction(change.up),
      down: direction(change.down),
      median_pct: decimal(change.median_pct),
      max_factor: decimal(change.max_factor),
      histogram: histogram(change.histogram),
    },
    samples: { up: samples(s.up), down: samples(s.down), even: samples(s.even) },
    alt: list(raw.alt)
      .slice(0, 8)
      .map((a) => {
        const r = rec(a);
        return {
          currency: str(r.currency, 3),
          priced: num(r.priced),
          samples: list(r.samples)
            .slice(0, PRICE_SAMPLES_MAX)
            .map((x) => {
              const q = rec(x);
              return { model_code: str(q.model_code, MODEL_CODE_QUERY_MAX), supplier_sku: str(q.supplier_sku, SUPPLIER_SKU_MAX), amount: decimal(q.amount) ?? '' };
            }),
        };
      })
      .filter((a) => a.currency.length > 0),
    margin: marginBlock(raw.margin),
    issues: counter(raw.issues),
    guards: g,
    // A blocking hard guard in the list blocks even when the flag is missing.
    blocking: raw.blocking === true || g.some((x) => x.blocking && !x.confirmable),
    needs_accept: strings(raw.needs_accept, 16, 48),
    digest,
  };
}

/** Block `reprice` of an apply report. */
export function normalizeRepriceReport(raw: unknown): RepriceReportBlock | null {
  if (!isRecord(raw)) return null;
  const index = rec(raw.index);
  return {
    options: normalizeRepriceOptions(raw.options),
    rule_set_version: num(raw.rule_set_version),
    currency: str(raw.currency, 3),
    ledger_run_id: str(raw.ledger_run_id, 64),
    models: fixedCounter(PRICE_ACTIONS, raw.models),
    variants: fixedCounter(SALE_STATES, raw.variants),
    changes: fixedCounter(VARIANT_CHANGES, raw.changes),
    zero_guard: num(raw.zero_guard),
    pending: num(raw.pending),
    guards: guards(raw.guards),
    tx_ms: duration(raw.tx_ms),
    lock_timeouts: num(raw.lock_timeouts),
    retries: num(raw.retries),
    rows_moved: num(raw.rows_moved),
    index: {
      rebuild_calls: num(index.rebuild_calls),
      price_rebuilds: num(index.price_rebuilds),
      rank_refreshes: num(index.rank_refreshes),
      store_rebuilds: num(index.store_rebuilds),
    },
    revalidations: num(raw.revalidations),
    stage_ms: counter(raw.stage_ms),
    finished: raw.finished === true,
  };
}

/** Both sale price blocks of a raw report. */
export function repriceBlocksOf(raw: unknown): { reprice_preview: RepricePreviewBlock | null; reprice: RepriceReportBlock | null } {
  const o = rec(raw);
  return { reprice_preview: normalizeRepricePreview(o.reprice_preview), reprice: normalizeRepriceReport(o.reprice) };
}

// ─── Exact decimal text arithmetic (display only) ────────────────────────────

const DECIMAL_TEXT = /^(\d+)(?:\.(\d+))?$/;

interface Scaled {
  /** The digits without the point. */
  value: bigint;
  /** Digits after the point. */
  scale: number;
}

// BigInt literals need an ES2020 target, so the small constants are built.
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);

/** 10 to the power of a whole number, exactly. */
function pow10(n: number): bigint {
  return BigInt(`1${'0'.repeat(n)}`);
}

function scaled(text: string): Scaled | null {
  const m = DECIMAL_TEXT.exec(text);
  if (!m) return null;
  const fraction = m[2] ?? '';
  return { value: BigInt(m[1] + fraction), scale: fraction.length };
}

/** `value / 10^scale` as text with exactly `places` places, half rounded up. */
function toPlaces(value: bigint, scale: number, places: number): string {
  let v = value;
  if (scale > places) {
    const unit = pow10(scale - places);
    const q = v / unit;
    // Half rounds up: the remainder is compared with half the unit.
    v = (v % unit) * TWO >= unit ? q + ONE : q;
  } else if (scale < places) {
    v = v * pow10(places - scale);
  }
  const digits = v.toString().padStart(places + 1, '0');
  return places === 0 ? digits : `${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

/** Whole value of `a` is a positive whole multiple of `b` (both decimal text). */
export function isWholeMultiple(a: string, b: string): boolean {
  const x = scaled(a);
  const y = scaled(b);
  if (!x || !y || y.value === ZERO || x.value === ZERO) return false;
  const scale = Math.max(x.scale, y.scale);
  const xs = x.value * pow10(scale - x.scale);
  const ys = y.value * pow10(scale - y.scale);
  return xs % ys === ZERO;
}

/** The decimal text equals one (1, 1.0, 1.000000). */
export function isOne(text: string): boolean {
  const x = scaled(text);
  return !!x && x.value === pow10(x.scale);
}

/**
 * `base x multiplier x fx_rate` before rounding, shown to two places (half
 * up). A figure for the live example only: the price itself is `salePrice`.
 */
export function exactProduct(base: string, rule: Pick<PriceRule, 'multiplier' | 'fx_rate'>): string | null {
  const a = scaled(base);
  const b = scaled(rule.multiplier);
  const c = scaled(rule.fx_rate);
  if (!a || !b || !c) return null;
  return toPlaces(a.value * b.value * c.value, a.scale + b.scale + c.scale, 2);
}

// ─── Money and percent text ──────────────────────────────────────────────────

/**
 * A sale price with its currency for display. The amount is decimal text of
 * at most two places and below ten million, so the number conversion is exact
 * to the cent; no price is computed from the result.
 */
export function formatMoney(amount: string | null | undefined, currency: string, locale: string): string {
  if (!amount || !DECIMAL_TEXT.test(amount)) return '–';
  const n = Number(amount);
  const wholeOnly = /^\d+(?:\.0+)?$/.test(amount);
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: wholeOnly ? 0 : 2, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${amount} ${currency}`.trim();
  }
}

/** A percent given as text ("12.34", "-3.50") with the sign always shown. */
export function formatPct(value: string | null | undefined, locale: string): string {
  if (!value || !/^-?\d+(?:\.\d+)?$/.test(value)) return '–';
  const n = Number(value);
  try {
    return `${new Intl.NumberFormat(locale, { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} %`;
  } catch {
    return `${value} %`;
  }
}

// ─── Run body ────────────────────────────────────────────────────────────────

/**
 * Body of "Preview" (dry run) and "Apply" for a price run. Only the options
 * of this kind are sent; the API refuses the options of an import.
 */
export function repriceRunBody(mode: 'DRY_RUN' | 'APPLY', options: RepriceOptions) {
  const accept = [...new Set(options.accept)].sort();
  return {
    kind: 'REPRICE' as const,
    mode,
    options: {
      ...(options.rule_set_version !== null ? { rule_set_version: options.rule_set_version } : {}),
      ...(options.model_codes && options.model_codes.length > 0 ? { model_codes: options.model_codes } : {}),
      ...(options.origin ? { origin: options.origin } : {}),
      trigger: options.trigger,
      approve_held: options.approve_held,
      ...(mode === 'APPLY' && options.confirm_digest ? { confirm_digest: options.confirm_digest } : {}),
      ...(mode === 'APPLY' && accept.length > 0 ? { accept } : {}),
    },
  };
}

/** Options of a dry run from the form: the version, the allowlist, the brand. */
export function repriceOptionsFromForm(form: { version: number | null; codes: string[]; origin: '' | PriceOrigin; approve_held: boolean }): RepriceOptions {
  return {
    ...DEFAULT_REPRICE_OPTIONS,
    accept: [],
    rule_set_version: form.version,
    model_codes: form.codes.length > 0 ? form.codes : null,
    origin: form.origin === '' ? null : form.origin,
    approve_held: form.approve_held,
  };
}

/**
 * The options of an apply: exactly those of the previewed dry run, plus the
 * digest the owner saw and the guards the owner accepted. A guard code that
 * is not confirmable, or that the preview did not raise, is dropped.
 */
export function applyOptionsOfPreview(preview: RepricePreviewBlock, accepted: readonly string[]): RepriceOptions {
  const allowed = new Set(preview.needs_accept);
  return {
    ...preview.options,
    confirm_digest: preview.digest || null,
    accept: [...new Set(accepted)].filter((code) => isConfirmableGuard(code) && allowed.has(code)).sort(),
  };
}

// ─── The plan to apply ───────────────────────────────────────────────────────

export interface PlannedReprice {
  id: string;
  finished_at: string | null;
}

/** The newest successful price dry run with a report that is young enough to allow an apply. */
export function latestRepricePlan(
  runs: readonly Pick<SupplierRunView, 'id' | 'kind' | 'mode' | 'status' | 'has_report' | 'finished_at' | 'created_at'>[],
  now: number,
): PlannedReprice | null {
  for (const run of runs) {
    if (run.kind !== 'REPRICE' || run.mode !== 'DRY_RUN' || run.status !== 'SUCCEEDED' || !run.has_report) continue;
    const at = Date.parse(run.finished_at ?? run.created_at ?? '');
    if (!Number.isFinite(at)) continue;
    return now - at <= REPRICE_DRY_RUN_MAX_AGE_MS ? { id: run.id, finished_at: run.finished_at } : null;
  }
  return null;
}

/** Changes a plan would write to the shop (a price, or showing / hiding a variant). */
export function plannedPriceWrites(counts: RepriceCounts): number {
  const v = counts.variants;
  return v.first_price + v.up + v.down + v.hidden + v.unhidden;
}

/** Large supplier-side changes the preview holds back. */
export const heldCount = (counts: RepriceCounts): number => counts.variants.held;

export type PriceApplyBlocker = 'runActive' | 'noPlan' | 'planBlocked' | 'planEmpty' | 'versionMoved' | null;

/** Why "Apply" is disabled; null when it may be pressed. */
export function priceApplyBlocker(input: {
  runActive: boolean;
  preview: RepricePreviewBlock | null;
  /** The rule set version the screen would apply (the draft, else the applied one). */
  currentVersion: number | null;
}): PriceApplyBlocker {
  if (input.runActive) return 'runActive';
  const p = input.preview;
  if (!p || !p.digest) return 'noPlan';
  if (p.blocking) return 'planBlocked';
  if (input.currentVersion !== null && p.rule_set.version !== input.currentVersion) return 'versionMoved';
  if (plannedPriceWrites(p.counts) === 0 && p.counts.zero_guard === 0) return 'planEmpty';
  return null;
}

/** Every confirmable guard the preview raised is accepted. */
export function allAccepted(preview: RepricePreviewBlock, accepted: readonly string[]): boolean {
  return preview.needs_accept.every((code) => accepted.includes(code));
}

export type GuardVerdict = 'blocks' | 'needsAccept' | 'ok';

export function guardVerdict(guard: PriceGuardResult): GuardVerdict {
  if (!guard.blocking) return 'ok';
  return guard.confirmable ? 'needsAccept' : 'blocks';
}

/** The apply dialog's last gate: the store's name typed in full (compared without case or edge spaces). */
export function typedNameMatches(typed: string, storeName: string | null | undefined): boolean {
  const want = (storeName ?? '').trim().toLowerCase();
  return want.length > 0 && typed.trim().toLowerCase() === want;
}

/** The most useful word of a change: `up` and `first_price` are public price changes, `held` waits. */
export function changeBadgeClass(change: VariantChange): string {
  switch (change) {
    case 'up':
    case 'first_price':
    case 'unhidden':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'down':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'held':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'hidden':
    case 'unlinked':
      return 'bg-zinc-100 text-zinc-700 border-zinc-200';
    default:
      return 'bg-zinc-50 text-zinc-600 border-zinc-200';
  }
}

export function pendingBadgeClass(status: PendingStatus): string {
  switch (status) {
    case 'PENDING':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'APPROVED':
    case 'APPLIED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'REJECTED':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-zinc-50 text-zinc-600 border-zinc-200';
  }
}

/** Width, in percent, of each histogram bar (the tallest is 100). */
export function histogramWidths(histogram: readonly number[]): number[] {
  const max = Math.max(0, ...histogram);
  return histogram.map((n) => (max > 0 ? Math.round((n / max) * 100) : 0));
}

/** The label of a histogram bucket: bounds as numbers, the last is open. */
export function bucketBounds(index: number): { from: number; to: number | null } {
  const bounds = CHANGE_BUCKET_BOUNDS_PCT;
  return { from: index === 0 ? 0 : bounds[index - 1], to: index < bounds.length ? bounds[index] : null };
}

// ─── Rule set form ───────────────────────────────────────────────────────────

export interface RuleRowForm {
  /** Local key of the row (never sent). */
  id: string;
  currency: string;
  scope: RuleScope;
  scope_ref: '' | PriceOrigin;
  multiplier: string;
  fx_rate: string;
  round_step: string;
  round_mode: RoundMode;
  /** The day of the saved rate; null for a new row. */
  fx_set_at: string | null;
  /** The rate as loaded, to tell whether the owner changed it. */
  fx_rate_loaded: string;
}

export interface PolicyForm {
  manual_prices: ManualPriceMode;
  update_mode: UpdateMode;
  hold_pct: string;
  allow_below_cost: boolean;
  fx_reminder_days: string;
}

export interface PricesForm {
  base_currency: string;
  rules: RuleRowForm[];
  policy: PolicyForm;
  note: string;
}

let rowCounter = 0;
export const newRowId = (): string => `r${(rowCounter += 1)}`;

export function ruleSetToForm(set: RuleSet, note = ''): PricesForm {
  return {
    base_currency: set.base_currency,
    rules: set.rules.map((r) => ({
      id: newRowId(),
      currency: r.currency,
      scope: r.scope,
      scope_ref: r.scope_ref ?? '',
      multiplier: r.multiplier,
      fx_rate: r.fx_rate,
      round_step: r.round_step,
      round_mode: r.round_mode,
      fx_set_at: r.fx_set_at,
      fx_rate_loaded: r.fx_rate,
    })),
    policy: {
      manual_prices: set.policy.manual_prices,
      update_mode: set.policy.update_mode,
      hold_pct: String(set.policy.hold_pct),
      allow_below_cost: set.policy.allow_below_cost,
      fx_reminder_days: String(set.policy.fx_reminder_days),
    },
    note,
  };
}

/** What the form starts from: the draft, else the applied set, else the defaults. */
export function startingSet(answer: Pick<PriceRulesAnswer, 'draft' | 'applied' | 'defaults'>): { set: RuleSet; note: string; from: 'draft' | 'applied' | 'defaults' } {
  if (answer.draft?.rules) return { set: answer.draft.rules, note: answer.draft.note ?? '', from: 'draft' };
  if (answer.applied?.rules) return { set: answer.applied.rules, note: '', from: 'applied' };
  return { set: answer.defaults, note: '', from: 'defaults' };
}

/** A new override row for one brand (ORIGIN rule), copied from the global rule of its currency. */
export function overrideRow(form: PricesForm, currency: string, origin: PriceOrigin): RuleRowForm | null {
  const global = form.rules.find((r) => r.scope === 'GLOBAL' && r.currency === currency);
  if (!global) return null;
  if (form.rules.some((r) => r.scope === 'ORIGIN' && r.currency === currency && r.scope_ref === origin)) return null;
  if (form.rules.length >= MAX_RULES_PER_SET) return null;
  return {
    id: newRowId(),
    currency,
    scope: 'ORIGIN',
    scope_ref: origin,
    multiplier: global.multiplier,
    fx_rate: global.fx_rate,
    round_step: global.round_step,
    round_mode: global.round_mode,
    fx_set_at: global.fx_set_at,
    fx_rate_loaded: global.fx_rate,
  };
}

/** Overrides the owner may still add: (currency, brand) pairs with no ORIGIN rule yet. */
export function missingOverrides(form: PricesForm): { currency: string; origin: PriceOrigin }[] {
  if (form.rules.length >= MAX_RULES_PER_SET) return [];
  const out: { currency: string; origin: PriceOrigin }[] = [];
  for (const g of form.rules.filter((r) => r.scope === 'GLOBAL')) {
    for (const origin of PRICE_ORIGINS) {
      if (!form.rules.some((r) => r.scope === 'ORIGIN' && r.currency === g.currency && r.scope_ref === origin)) out.push({ currency: g.currency, origin });
    }
  }
  return out;
}

const WHOLE = /^\d{1,9}$/;

/** The text of a whole-number field as a number; null when it is not a whole number. */
export function wholeNumber(text: string): number | null {
  const t = text.trim();
  return WHOLE.test(t) ? Number(t) : null;
}

/** The body of `PUT /prices/rules/draft`. A rate the owner changed has no day: the API stamps today. */
export function saveRuleSetBody(form: PricesForm, confirm: readonly string[] = []) {
  const note = form.note.trim();
  return {
    base_currency: form.base_currency,
    rules: form.rules.map((r) => ({
      currency: r.currency,
      scope: r.scope,
      scope_ref: r.scope === 'ORIGIN' && r.scope_ref !== '' ? r.scope_ref : null,
      multiplier: r.multiplier.trim(),
      fx_rate: r.fx_rate.trim(),
      round_step: r.round_step.trim(),
      round_mode: r.round_mode,
      fx_set_at: r.fx_rate.trim() === r.fx_rate_loaded.trim() ? r.fx_set_at : null,
    })),
    policy: {
      zero_price: 'hide' as const,
      manual_prices: form.policy.manual_prices,
      update_mode: form.policy.update_mode,
      hold_pct: wholeNumber(form.policy.hold_pct) ?? 0,
      allow_below_cost: form.policy.allow_below_cost,
      fx_reminder_days: wholeNumber(form.policy.fx_reminder_days) ?? 0,
    },
    ...(note ? { note: note.slice(0, RULE_NOTE_MAX) } : {}),
    ...(confirm.length > 0 ? { confirm: [...new Set(confirm)].sort() } : {}),
  };
}

/** The form equals the stored set (nothing to save). */
export function formIsUnchanged(form: PricesForm, set: RuleSet, note: string): boolean {
  return JSON.stringify(saveRuleSetBody(form)) === JSON.stringify(saveRuleSetBody(ruleSetToForm(set, note)));
}

// ─── Form checks (a mirror of the API's validator, for friendly early errors) ─

export interface FormIssue {
  code: RuleSetIssueCode;
  /** 'rules.0.multiplier', 'policy.hold_pct', 'base_currency', 'rules'. */
  path: string;
}

/**
 * Problems the owner can see before saving. The API checks the same things
 * again (strictly, with the band table and the applied set), so this list may
 * be shorter than the API's but never longer.
 */
export function ruleFormIssues(form: PricesForm, context: { storeCurrency: string; bandSteps: Readonly<Record<string, string>> }): FormIssue[] {
  const issues: FormIssue[] = [];
  const add = (code: RuleSetIssueCode, path: string) => issues.push({ code, path });
  if (form.rules.length === 0) add('RULE_SET_SHAPE', 'rules');
  if (form.rules.length > MAX_RULES_PER_SET) add('RULE_SET_TOO_MANY', 'rules');
  const seen = new Set<string>();
  form.rules.forEach((row, i) => {
    const check = validatePriceRule({ multiplier: row.multiplier.trim(), fx_rate: row.fx_rate.trim(), round_step: row.round_step.trim(), round_mode: row.round_mode });
    if (!check.ok) for (const code of check.issues) add(code as RuleSetIssueCode, `rules.${i}.${fieldOfIssue(code)}`);
    const key = `${row.currency}|${row.scope}|${row.scope === 'ORIGIN' ? row.scope_ref : ''}`;
    if (seen.has(key)) add('RULE_DUPLICATE', `rules.${i}`);
    seen.add(key);
    if (row.scope === 'ORIGIN' && row.scope_ref === '') add('RULE_SCOPE_REF', `rules.${i}.scope_ref`);
    if (row.scope === 'ORIGIN' && !form.rules.some((g) => g.scope === 'GLOBAL' && g.currency === row.currency)) add('RULE_GLOBAL_MISSING', `rules.${i}`);
    if (row.currency === form.base_currency && !isOne(row.fx_rate.trim())) add('RULE_BASE_FX', `rules.${i}.fx_rate`);
    const band = context.bandSteps[row.currency];
    if (band && check.ok && !isWholeMultiple(row.round_step.trim(), band)) add('ROUND_STEP_BAND', `rules.${i}.round_step`);
  });
  if (context.storeCurrency && !form.rules.some((r) => r.scope === 'GLOBAL' && r.currency === context.storeCurrency)) add('RULE_STORE_CURRENCY', 'rules');
  const hold = wholeNumber(form.policy.hold_pct);
  if (hold === null || hold < HOLD_PCT_MIN || hold > HOLD_PCT_MAX) add('HOLD_PCT', 'policy.hold_pct');
  const days = wholeNumber(form.policy.fx_reminder_days);
  if (days === null || days < FX_REMINDER_DAYS_MIN || days > FX_REMINDER_DAYS_MAX) add('FX_REMINDER_DAYS', 'policy.fx_reminder_days');
  return issues;
}

function fieldOfIssue(code: string): string {
  switch (code) {
    case 'MULTIPLIER':
      return 'multiplier';
    case 'FX_RATE':
      return 'fx_rate';
    case 'ROUND_STEP':
      return 'round_step';
    default:
      return 'round_mode';
  }
}

export interface IssueTargets {
  /** Issue codes per row index and field ('' = the row as a whole). */
  rows: Record<number, Record<string, RuleSetIssueCode[]>>;
  /** Issues of the policy fields, by field name. */
  policy: Record<string, RuleSetIssueCode[]>;
  /** Everything else (the set as a whole). */
  general: RuleSetIssueCode[];
}

/** Sorts the issues of a form check or of a refused save by where they belong on the screen. */
export function issueTargets(issues: readonly { code: string; path: string }[]): IssueTargets {
  const out: IssueTargets = { rows: {}, policy: {}, general: [] };
  for (const issue of issues) {
    const code = (RULE_SET_ISSUE_CODES as readonly string[]).includes(issue.code) ? (issue.code as RuleSetIssueCode) : 'RULE_SET_SHAPE';
    const row = /^rules\.(\d+)(?:\.(\w+))?$/.exec(issue.path);
    const policy = /^policy\.(\w+)$/.exec(issue.path);
    if (row) {
      const index = Number(row[1]);
      const field = row[2] ?? '';
      const fields = (out.rows[index] ??= {});
      (fields[field] ??= []).push(code);
    } else if (policy) {
      (out.policy[policy[1]] ??= []).push(code);
    } else if (!out.general.includes(code)) {
      out.general.push(code);
    }
  }
  return out;
}

export interface SaveFailure {
  code: string | null;
  issues: { code: string; path: string }[];
  warnings: RuleSetWarningCode[];
}

/** What a refused save tells the screen: the code, the field issues and the warnings to confirm. */
export function saveFailure(err: unknown): SaveFailure {
  const e = isRecord(err) || err instanceof Error ? (err as { code?: unknown; payload?: unknown }) : {};
  const payload = rec(e.payload);
  return {
    code: typeof e.code === 'string' ? e.code : null,
    issues: list(payload.issues)
      .slice(0, 50)
      .map((i) => ({ code: str(rec(i).code, 32), path: str(rec(i).path, 64) }))
      .filter((i) => i.code.length > 0),
    warnings: list(payload.warnings).filter((w): w is RuleSetWarningCode => typeof w === 'string' && (RULE_SET_WARNING_CODES as readonly string[]).includes(w)),
  };
}

// ─── Exchange rate age ───────────────────────────────────────────────────────

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from a calendar day (YYYY-MM-DD, UTC) to `now`; null when it is not a day. */
export function daysSince(day: string | null | undefined, now: number): number | null {
  if (!day) return null;
  const m = CALENDAR_DAY.exec(day);
  if (!m) return null;
  const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // A day that does not exist (2026-02-31) rolls over: not a date.
  if (new Date(at).toISOString().slice(0, 10) !== day) return null;
  const n = new Date(now);
  const today = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  return Math.max(0, Math.floor((today - at) / DAY_MS));
}

/**
 * The age of the rate of one row and whether the reminder line shows. A rule
 * in the base currency has no rate to keep fresh. A rate the owner has just
 * changed has no day yet ("today when saved").
 */
export function fxAge(row: Pick<RuleRowForm, 'currency' | 'fx_rate' | 'fx_rate_loaded' | 'fx_set_at'>, form: Pick<PricesForm, 'base_currency' | 'policy'>, now: number): { changed: boolean; days: number | null; stale: boolean } {
  const changed = row.fx_rate.trim() !== row.fx_rate_loaded.trim();
  if (changed) return { changed: true, days: null, stale: false };
  const days = daysSince(row.fx_set_at, now);
  const reminder = wholeNumber(form.policy.fx_reminder_days);
  const stale = row.currency !== form.base_currency && days !== null && reminder !== null && days > reminder;
  return { changed: false, days, stale };
}

/** A calendar day (YYYY-MM-DD) in the locale's medium date form; the text itself when it is not a day. */
export function formatDay(day: string | null | undefined, locale: string): string {
  if (!day || daysSince(day, 0) === null) return day ?? '–';
  const m = CALENDAR_DAY.exec(day)!;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  try {
    return d.toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  } catch {
    return day;
  }
}

// ─── The live price example ──────────────────────────────────────────────────

export interface ExampleLine {
  currency: string;
  /** The typed supplier price and the factors, as text. */
  multiplier: string;
  fx_rate: string;
  /** The factor of the rate is shown only when it is not 1. */
  showFx: boolean;
  /** base x multiplier x rate before rounding, two places. */
  exact: string;
  /** The shown price (a whole multiple of the step, two places). */
  shown: string;
}

export type ExampleResult = { ok: true; base: string; lines: ExampleLine[] } | { ok: false; reason: 'empty' | 'invalid' };

/** The typed price as decimal text: spaces trimmed, a comma read as the point. */
export function exampleBase(text: string): string {
  const base = text.trim().replace(',', '.');
  // Zeros after the fourth place change no amount: '3.13000' is '3.1300'.
  const m = /^(\d+\.\d{4})0+$/.exec(base);
  return m ? m[1] : base;
}

/**
 * The live example of the rules card: a supplier price in the base currency
 * and what each currency's rule makes of it. Every shown price comes from the
 * shared price function, the code the API prices with. The typed number is
 * never sent anywhere.
 *
 * With a brand chosen, a currency uses that brand's rule when the set has one
 * and the global rule otherwise (the API's rule choice).
 */
export function liveExample(form: Pick<PricesForm, 'rules'>, baseText: string, origin: '' | PriceOrigin): ExampleResult {
  const base = exampleBase(baseText);
  if (base === '') return { ok: false, reason: 'empty' };
  const currencies = [...new Set(form.rules.map((r) => r.currency))];
  const lines: ExampleLine[] = [];
  for (const currency of currencies) {
    const row =
      (origin !== '' ? form.rules.find((r) => r.currency === currency && r.scope === 'ORIGIN' && r.scope_ref === origin) : undefined) ??
      form.rules.find((r) => r.currency === currency && r.scope === 'GLOBAL');
    if (!row) continue;
    const rule: PriceRule = { multiplier: row.multiplier.trim(), fx_rate: row.fx_rate.trim(), round_step: row.round_step.trim(), round_mode: row.round_mode };
    const shown = salePrice(base, rule);
    const exact = exactProduct(base, rule);
    if (shown === null || exact === null) continue;
    lines.push({ currency, multiplier: rule.multiplier, fx_rate: rule.fx_rate, showFx: !isOne(rule.fx_rate), exact, shown });
  }
  return lines.length > 0 ? { ok: true, base, lines } : { ok: false, reason: 'invalid' };
}

// ─── Pending list ────────────────────────────────────────────────────────────

export function pendingQuery(params: { status?: PendingStatus; page: number }): string {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  sp.set('page', String(Math.max(1, Math.floor(params.page))));
  sp.set('limit', String(PENDING_PAGE_SIZE));
  return `?${sp.toString()}`;
}

export function decideBody(skus: readonly string[] | 'all', decision: PendingDecision) {
  return { skus: skus === 'all' ? ('all' as const) : [...skus].slice(0, PENDING_DECIDE_MAX_SKUS), decision };
}

export function modelPriceQuery(version: number | null): string {
  return version !== null && Number.isInteger(version) && version >= 1 ? `?version=${version}` : '';
}

/** Whole days between an ISO time and now; null when it is not a time. */
export function ageDays(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / DAY_MS)) : null;
}

/** The model codes of the model search box: trimmed, bounded; null when empty. */
export function modelSearchCode(text: string): string | null {
  const code = text.trim();
  return code.length > 0 && code.length <= MODEL_CODE_QUERY_MAX && !/\s/.test(code) ? code : null;
}

/** Dropdown options of the rule set to preview: the draft first, then the applied set, then older ones. */
export function versionOptions(answer: Pick<PriceRulesAnswer, 'draft' | 'applied' | 'history'>): { version: number; status: RuleSetStatus }[] {
  const seen = new Set<number>();
  const out: { version: number; status: RuleSetStatus }[] = [];
  for (const v of [answer.draft, answer.applied, ...answer.history]) {
    if (!v || !v.valid || seen.has(v.version)) continue;
    seen.add(v.version);
    out.push({ version: v.version, status: v.status });
  }
  return out;
}

/** The version a preview uses when the owner picked none: the draft, else the applied set. */
export function defaultVersion(answer: Pick<PriceRulesAnswer, 'draft' | 'applied'>): number | null {
  if (answer.draft?.valid) return answer.draft.version;
  if (answer.applied?.valid) return answer.applied.version;
  return null;
}
