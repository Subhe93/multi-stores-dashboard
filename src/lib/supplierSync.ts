// Pure logic of the supplier catalog screens (store app `supplier_sync`,
// phase 1: connection, verify, dry run, dry-run report). No React, no fetch:
// everything here runs under `node --test`.
//
// Security rule of this file: the normalizers copy named fields only. A view
// kept in screen state can therefore never hold a login, an encrypted blob or
// a token, even if an answer carried one by mistake.

export const SUPPLIER_SYNC_APP_KEY = 'supplier_sync';
export const SUPPLIER_SYNC_BASE = '/stores/my/supplier-sync';
export const SUPPLIER_SYNC_HREF = '/creator/supplier-sync';

export const SUPPLIER_TABS = ['connection', 'import', 'prices', 'schedule', 'media', 'models', 'categories', 'runs'] as const;
export type SupplierTab = (typeof SUPPLIER_TABS)[number];

export const CONNECTION_STATUSES = ['UNVERIFIED', 'ACTIVE', 'NEEDS_RECONNECT', 'DISABLED'] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const RUN_STATUSES = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const RUN_STAGES = ['token', 'categories', 'list', 'prices', 'details', 'stock', 'finalize'] as const;
export type RunStage = (typeof RUN_STAGES)[number];

// Stages of an import run (dry run or apply); labels under `supplierSync.stage`.
/** Stages of a stock and a media run that the stages above do not name. */
export const OPS_RUN_STAGES = ['warehouses', 'diff', 'guards', 'ledger', 'shop', 'models'] as const;
export type OpsRunStage = (typeof OPS_RUN_STAGES)[number];
export const APPLY_RUN_STAGES = ['fetch', 'plan', 'collections', 'products', 'finalize', 'report'] as const;
export type ApplyRunStage = (typeof APPLY_RUN_STAGES)[number];

export const ISSUE_LEVELS = ['INFO', 'WARN', 'ERROR'] as const;
export type IssueLevel = (typeof ISSUE_LEVELS)[number];

/** Outlet choices a run can be started with (the two-pass 'compare' is gone). */
export const OUTLET_MODES = ['exclude', 'include'] as const;
/** Stored runs of the first connector version may still say 'compare'. */
export type OutletMode = (typeof OUTLET_MODES)[number] | 'compare';

// Settings contract of the WSCLIENTS connector (design 5.5). The API checks the
// values again; these lists drive the form and the normalizers.
export const SUPPLIER_ENVIRONMENTS = ['production', 'development'] as const;
export type SupplierEnvironment = (typeof SUPPLIER_ENVIRONMENTS)[number];
export const SUPPLIER_BRANDS = ['roly', 'stamina', 'roly_stamina'] as const;
/** Supplier warehouses by code: 2010 Murcia, 2020 Madrid, 2030 Barcelona, 2040 Canarias. */
export const SUPPLIER_WAREHOUSES = ['2010', '2020', '2030', '2040'] as const;
export const PRICE_BASES = ['confidential', 'customer'] as const;
export type PriceBase = (typeof PRICE_BASES)[number];
export const PRICE_TIERS = ['box', 'pack', 'unit'] as const;
export type PriceTier = (typeof PRICE_TIERS)[number];
export const FETCH_MODES = ['batched', 'brand_stream'] as const;
export type FetchMode = (typeof FETCH_MODES)[number];
export const DEFAULT_ENVIRONMENT: SupplierEnvironment = 'development';
export const DEFAULT_WAREHOUSES: readonly string[] = ['2010'];
export const DEFAULT_LANGUAGE = 'en-GB';
/** Language tag of the supplier API: two lower-case letters, a dash, two capitals. */
export const LANGUAGE_TAG = /^[a-z]{2}-[A-Z]{2}$/;

/** Upper bound of the "only the first models" option (API: MAX_MODEL_LIMIT). */
export const MAX_MODEL_LIMIT = 5000;
/** Poll interval of an active run. */
export const RUN_POLL_MS = 5000;
export const RUNS_PAGE_SIZE = 10;
export const ISSUES_PAGE_SIZE = 25;

// Every code the supplier routes and the connector can answer or store
// (`last_error_code`, the prefix of `run.error`). Each one has a friendly
// sentence under `errors.<CODE>` in the six locales (parity test).
export const SUPPLIER_ERROR_CODES = [
  // Route errors.
  'SUPPLIER_SYNC_INDEPENDENT_ONLY',
  'SUPPLIER_CONNECTOR_UNKNOWN',
  'SUPPLIER_CREDENTIALS_INCOMPLETE',
  'SUPPLIER_CREDENTIALS_INVALID',
  'SUPPLIER_CONFIG_INVALID',
  'SUPPLIER_NO_CREDENTIALS',
  'SUPPLIER_BUSY',
  'SUPPLIER_NEEDS_RECONNECT',
  'SUPPLIER_VERIFY_COOLDOWN',
  'SUPPLIER_NOT_VERIFIED',
  'SUPPLIER_RUN_ACTIVE',
  'SUPPLIER_RUN_LIMIT',
  'SUPPLIER_RUN_OPTIONS_INVALID',
  'SUPPLIER_RUN_NOT_FOUND',
  'SUPPLIER_RUN_NOT_FINISHED',
  // Connector errors.
  'SUPPLIER_AUTH_REJECTED',
  'SUPPLIER_AUTH_EXPIRED',
  'SUPPLIER_FORBIDDEN',
  'SUPPLIER_RATE_LIMITED',
  'SUPPLIER_UNAVAILABLE',
  'SUPPLIER_TIMEOUT',
  'SUPPLIER_TLS',
  'SUPPLIER_REDIRECT',
  'SUPPLIER_HOST_NOT_ALLOWED',
  'SUPPLIER_CALL_NOT_ALLOWED',
  'SUPPLIER_PRIVATE_ADDRESS',
  'SUPPLIER_TOO_LARGE',
  'SUPPLIER_NOT_JSON',
  'SUPPLIER_SHAPE_MISMATCH',
  'SUPPLIER_BUDGET_EXCEEDED',
  'SUPPLIER_CANCELLED',
  // Shop-writing runs are refused against the supplier test environment.
  'SUPPLIER_ENVIRONMENT_NOT_ALLOWED',
] as const;
export type SupplierErrorCode = (typeof SUPPLIER_ERROR_CODES)[number];

// Codes the runner itself stores on a failed run (never an API answer). Their
// names are generic, so their sentences live under `supplierSync.runErrors`
// and not in the shared `errors` namespace.
export const SUPPLIER_RUN_ERROR_CODES = ['RUN_ATTEMPTS_EXHAUSTED', 'RUN_ABANDONED', 'SUPPLIER_APP_OFF', 'RUN_KIND_UNSUPPORTED', 'INTERNAL_ERROR'] as const;

// Kinds of issue a dry run records (labels under `supplierSync.issueCode`).
export const SUPPLIER_ISSUE_CODES = [
  'ROW_SHAPE',
  'MODEL_NOT_RETURNED',
  'DUPLICATE_MODEL',
  'DUPLICATE_SKU',
  'ORPHAN_VARIANT',
  'ZERO_PRICE',
  'PRICE_UNPARSED',
  'IMAGE_HOST_UNKNOWN',
  'MISSING_IMAGE',
  'EMPTY_TITLE',
  'CATEGORY_UNKNOWN',
  'LANG_FALLBACK',
  'STOCK_NOT_RETURNED',
  'CURRENCY_UNEXPECTED',
  'CATEGORY_ID_COLLISION',
  'FLAG_UNPARSED',
  'ITEMCODE_COMPOSITION',
  'MODEL_FIELD_VARIES',
  'PVP_MISMATCH',
  // A whole read that did not mark the items it did not see as missing.
  'MISSING_SWEEP_SKIPPED',
  // The connector read no currency and assumed the store's.
  'CURRENCY_ASSUMED',
  // Fetch-side stops of a catalogue read: an empty or much shorter model
  // list, or a catalogue call that answers no row for most models.
  'SUPPLIER_LIST_SHORT',
  'SUPPLIER_LIST_EMPTY',
  'SUPPLIER_CATALOG_HOLLOW',
] as const;

import type { ApplyPreviewBlock, ApplyReportBlock } from './supplierSyncApply.ts';
import type { RepricePreviewBlock, RepriceReportBlock } from './supplierSyncPrices.ts';

// ─── Views ───────────────────────────────────────────────────────────────────

export interface SupplierFieldSpec {
  name: string;
  secret: boolean;
  maxLength: number;
}

export type ShapesSource = 'synthetic' | 'documented' | 'probe';

export interface SupplierConnectorView {
  key: string;
  credential_fields: SupplierFieldSpec[];
  /** Brands the connector offers (the API may still call the list `catalogs`). */
  brands: string[];
  languages: string[];
  shapes_source: ShapesSource;
}

export interface SupplierConnectionConfig {
  environment: SupplierEnvironment;
  /** The old key `catalog` is read as the brand. */
  brand: string;
  include_outlet: boolean;
  source_langs: string[];
  warehouses: string[];
  price_base: PriceBase;
  price_tier: PriceTier;
  fetch_mode: FetchMode;
  /** Platform category new imported products are filed under; null until the owner chose one. */
  platform_category_id: string | null;
  /** Daily supplier call cap (phase 4); present only when the API sends it. */
  calls_per_day?: number;
  /** Failure mail to the owner (phase 4); present only when the API sends it. */
  failure_mail?: boolean;
}

export interface SupplierVerifyInfo {
  environment: SupplierEnvironment | null;
  /** Lifetime of the supplier session token in seconds, when the API reports it. */
  token_ttl_s: number | null;
}

export interface SupplierConnectionView {
  connector_key: string;
  status: ConnectionStatus;
  credentials_saved: boolean;
  /** Masked user name; the full name never reaches the browser. */
  username_hint: string | null;
  credentials_set_at: string | null;
  last_verified_at: string | null;
  last_check_at: string | null;
  last_error_code: string | null;
  config: SupplierConnectionConfig;
  verify_info: SupplierVerifyInfo | null;
}

export const RUN_KINDS = ['IMPORT', 'REPRICE', 'CATALOG', 'STOCK', 'MEDIA'] as const;
export type RunKind = (typeof RUN_KINDS)[number];

export interface SupplierRunProgress {
  stage: string;
  done: number;
  total: number;
}

export interface SupplierRunView {
  id: string;
  /** What the run does: an import (catalog, plan, apply), a sale price run, a stock check or a media run. */
  kind: RunKind;
  /** A dry run plans, an apply writes to the shop. */
  mode: 'DRY_RUN' | 'APPLY';
  status: RunStatus;
  options: { outlet: OutletMode; model_limit: number | null };
  progress: SupplierRunProgress | null;
  /** Counters of the run so far (models and variants written to the ledger). */
  models: number | null;
  variants: number | null;
  issue_count: number;
  /** Code prefix of the stored error; the raw text is never shown. */
  error_code: string | null;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  /** The owner asked to stop a run that has not ended yet. */
  cancel_requested: boolean;
  has_report: boolean;
  /** Flat counters of a stock or media run (bytes, files, models); absent for the other kinds. */
  ops_stats?: Record<string, number>;
}

export interface SupplierOverview {
  connectors: SupplierConnectorView[];
  connection: SupplierConnectionView | null;
  runner: { last_seen_at: string | null; seen_recently: boolean };
  /** Beacon of the sync process (loop mode); absent in an answer of an older API. */
  sync_process?: { last_seen_at: string | null; seen_recently: boolean };
  active_run: SupplierRunView | null;
  last_finished_run: SupplierRunView | null;
}

export interface SupplierRunsPage {
  items: SupplierRunView[];
  total: number;
  page: number;
  limit: number;
}

export interface SupplierIssueView {
  id: string;
  level: string;
  code: string;
  supplier_ref: string | null;
  message: string;
  created_at: string | null;
}

export interface SupplierIssuesPage {
  items: SupplierIssueView[];
  total: number;
  page: number;
  limit: number;
}

export interface DiffCounts {
  new: number;
  changed: number;
  unchanged: number;
  missing: number;
}

export interface ReportMismatch {
  where: string;
  path: string;
  expected: string;
  actual: string;
}

export interface ReportModelSample {
  code: string;
  title: string;
  variants: number;
  images: number;
  price_min: string | null;
  price_max: string | null;
  zero_price_variants: number;
  outlet: boolean;
}

export interface ReportVariantSample {
  sku: string;
  model: string;
  color: string;
  size: string;
  price: string | null;
  ean: string | null;
}

/** Min / median / max of a price figure, as decimal text. */
export interface ReportRange {
  min: string | null;
  median: string | null;
  max: string | null;
}

export interface ReportStockWarehouse {
  warehouse: string;
  rows: number;
  with_onhand: number;
  matched: number;
  unmatched: number;
  with_incoming: number;
}

/** Extra measurements of a version 2 report (WSCLIENTS connector). */
export interface ReportV2 {
  models: { by_origin: Record<string, number>; by_gender: Record<string, number>; for_children: number; novelty: number; uncatalog: number };
  price: {
    currencies: string[];
    base: ReportRange | null;
    cost: ReportRange | null;
    kinds: Record<string, number>;
    without_price_row: number;
    price_rows_without_variant: number;
    pvp_mismatch: number;
    customer_equals_conf: number | null;
  };
  stock: ReportStockWarehouse[];
  /** Readable facts about the answer shapes: [label key, text]. */
  shape_facts: [string, string][];
}

export interface SupplierReport {
  v: number;
  shapes_source: ShapesSource;
  connector: string;
  /** The brand (v2) or the catalog (v1). */
  catalog: string;
  environment: SupplierEnvironment | null;
  catalog_version: string | null;
  fetch_mode: string | null;
  v2: ReportV2 | null;
  langs: string[];
  outlet_mode: string;
  complete: boolean;
  model_limit: number | null;
  failed_code: string | null;
  trimmed: boolean;
  calls: { total: number; retries: number; failed: number; by_endpoint: { endpoint: string; n: number }[] };
  counts: {
    models: { listed: number; detailed: number; not_returned: number; duplicates: number };
    variants: { total: number; orphan: number; duplicates: number; ean_missing: number; per_model: { min: number; median: number; p95: number; max: number } };
    categories: { tree: number; top_level: number; linked_models: number; unknown_links: number };
    images: { distinct: number; models_without_image: number; dropped_foreign_host: number };
    price: { currency: string; min: string | null; median: string | null; max: string | null; unparsed: number; missing: number };
    zero_price: { variants: number; models_all_zero: number };
    outlet: { measured: boolean; models: number; variants: number };
    stock_sample: { asked: number; returned: number };
  };
  ledger_diff: { models: DiffCounts; variants: DiffCounts; categories: DiffCounts };
  shape: {
    fatal: ReportMismatch | null;
    row_mismatches: { list: number; models: number; variants: number; categories: number; prices: number; stock: number };
    unknown_fields: { level: string; field: string; count: number; types: string[] }[];
    missing_expected_fields: { level: string; field: string }[];
    language_fallback_models: number;
  };
  samples: {
    models: ReportModelSample[];
    variants: ReportVariantSample[];
    /** Zero-price VARIANTS (the API samples variant rows here). */
    zero_price: ReportVariantSample[];
    outlet: ReportModelSample[];
    mismatches: ReportMismatch[];
  };
  issues: { total: number; stored: number; truncated: boolean; by_level: Record<string, number>; by_code: Record<string, number> };
  /** Import blocks (filled by the report request; absent in a plain dry-run report). */
  apply_preview?: ApplyPreviewBlock | null;
  apply?: ApplyReportBlock | null;
  /** Sale price blocks of a REPRICE run (the preview of a dry run, the result of an apply). */
  reprice_preview?: RepricePreviewBlock | null;
  reprice?: RepriceReportBlock | null;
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
const strings = (v: unknown, max = 100): string[] =>
  list(v).filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, max);
const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : fallback;
/** A price arrives as text (decimal string); a number is accepted too. */
const price = (v: unknown): string | null =>
  typeof v === 'string' && v ? v.slice(0, 32) : typeof v === 'number' && Number.isFinite(v) ? String(v) : null;
const counter = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(rec(v))) if (typeof n === 'number' && Number.isFinite(n)) out[k.slice(0, 64)] = n;
  return out;
};

// ─── Normalizers ─────────────────────────────────────────────────────────────

export function normalizeConnector(raw: unknown): SupplierConnectorView | null {
  const o = rec(raw);
  const key = str(o.key, 32);
  if (!key) return null;
  return {
    key,
    credential_fields: list(o.credential_fields)
      .map((f) => {
        const r = rec(f);
        return { name: str(r.name, 32), secret: r.secret === true, maxLength: num(r.maxLength) || 256 };
      })
      .filter((f) => f.name === 'username' || f.name === 'password'),
    brands: strings(o.brands ?? o.catalogs, 20),
    languages: strings(o.languages, 100),
    shapes_source: oneOf(o.shapes_source, ['synthetic', 'documented', 'probe'] as const, 'documented'),
  };
}

function verifyInfo(v: unknown): SupplierVerifyInfo | null {
  if (!isRecord(v)) return null;
  return {
    environment: SUPPLIER_ENVIRONMENTS.find((e) => e === v.environment) ?? null,
    token_ttl_s: numOrNull(v.token_ttl_s),
  };
}

/** Warehouse codes the connector knows, in canonical order, no repeats. */
function knownWarehouses(v: unknown): string[] {
  const given = new Set(strings(v, 8));
  return SUPPLIER_WAREHOUSES.filter((w) => given.has(w));
}

export function normalizeConnection(raw: unknown): SupplierConnectionView | null {
  const o = rec(raw);
  const connectorKey = str(o.connector_key, 32);
  if (!connectorKey) return null;
  const config = rec(o.config);
  return {
    connector_key: connectorKey,
    status: oneOf(o.status, CONNECTION_STATUSES, 'UNVERIFIED'),
    credentials_saved: o.credentials_saved === true,
    username_hint: strOrNull(o.username_hint, 128),
    credentials_set_at: strOrNull(o.credentials_set_at, 40),
    last_verified_at: strOrNull(o.last_verified_at, 40),
    last_check_at: strOrNull(o.last_check_at, 40),
    last_error_code: strOrNull(o.last_error_code, 64),
    config: {
      environment: oneOf(config.environment, SUPPLIER_ENVIRONMENTS, DEFAULT_ENVIRONMENT),
      brand: str(config.brand ?? config.catalog, 32),
      include_outlet: config.include_outlet === true,
      source_langs: strings(config.source_langs, 2),
      warehouses: knownWarehouses(config.warehouses),
      price_base: oneOf(config.price_base, PRICE_BASES, 'confidential'),
      price_tier: oneOf(config.price_tier, PRICE_TIERS, 'box'),
      fetch_mode: oneOf(config.fetch_mode, FETCH_MODES, 'batched'),
      platform_category_id: strOrNull(config.platform_category_id, 64),
      ...(typeof config.calls_per_day === 'number' && Number.isFinite(config.calls_per_day) ? { calls_per_day: config.calls_per_day } : {}),
      ...(typeof config.failure_mail === 'boolean' ? { failure_mail: config.failure_mail } : {}),
    },
    verify_info: verifyInfo(o.verify_info),
  };
}

/**
 * Flat numbers of the `media` or `stock_run` block of a run's stats (nested
 * counters become `outer.inner`); null when the run has neither.
 */
export function opsStatsOf(stats: unknown): Record<string, number> | null {
  if (!isRecord(stats)) return null;
  const block = isRecord(stats.media) ? stats.media : isRecord(stats.stock_run) ? stats.stock_run : null;
  if (!block) return null;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(block)) {
    if (typeof value === 'number' && Number.isFinite(value)) out[key.slice(0, 48)] = value;
    else if (isRecord(value)) {
      for (const [inner, n] of Object.entries(value)) {
        if (typeof n === 'number' && Number.isFinite(n)) out[`${key}.${inner}`.slice(0, 64)] = n;
      }
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Code prefix of a stored run error ("CODE: text"); null when there is none. */
export function runErrorCode(error: unknown): string | null {
  if (typeof error !== 'string') return null;
  const match = /^([A-Z][A-Z0-9_]{2,63})(?::|$)/.exec(error.trim());
  return match ? match[1] : null;
}

export function normalizeRun(raw: unknown): SupplierRunView | null {
  const o = rec(raw);
  const id = str(o.id, 64);
  if (!id) return null;
  const options = rec(o.options);
  const progress = isRecord(o.progress) ? o.progress : null;
  const stats = isRecord(o.stats) ? o.stats : null;
  const error = typeof o.error === 'string' && o.error ? o.error : null;
  const opsStats = opsStatsOf(stats);
  return {
    id,
    // An older API answer has no kind: the run is an import.
    kind: oneOf(o.kind, RUN_KINDS, 'IMPORT'),
    mode: o.mode === 'APPLY' ? 'APPLY' : 'DRY_RUN',
    status: oneOf(o.status, RUN_STATUSES, 'QUEUED'),
    options: {
      outlet: oneOf(options.outlet, [...OUTLET_MODES, 'compare'] as const, 'exclude'),
      model_limit: numOrNull(options.model_limit),
    },
    progress: progress ? { stage: str(progress.stage, 32), done: num(progress.done), total: num(progress.total) } : null,
    models: stats ? numOrNull(stats.detailed) : null,
    variants: stats ? numOrNull(stats.variants) : null,
    issue_count: num(o.issue_count),
    // An error without a known prefix still counts as an error.
    error_code: error ? (runErrorCode(error) ?? 'INTERNAL_ERROR') : null,
    created_at: strOrNull(o.created_at, 40),
    started_at: strOrNull(o.started_at, 40),
    finished_at: strOrNull(o.finished_at, 40),
    cancel_requested: o.cancel_requested === true,
    has_report: o.has_report === true,
    ...(opsStats ? { ops_stats: opsStats } : {}),
  };
}

export function normalizeOverview(raw: unknown): SupplierOverview | null {
  if (!isRecord(raw)) return null;
  const runner = rec(raw.runner);
  const syncProcess = isRecord(raw.sync_process) ? raw.sync_process : null;
  return {
    connectors: list(raw.connectors).map(normalizeConnector).filter((c): c is SupplierConnectorView => !!c),
    connection: normalizeConnection(raw.connection),
    runner: { last_seen_at: strOrNull(runner.last_seen_at, 40), seen_recently: runner.seen_recently === true },
    ...(syncProcess
      ? { sync_process: { last_seen_at: strOrNull(syncProcess.last_seen_at, 40), seen_recently: syncProcess.seen_recently === true } }
      : {}),
    active_run: normalizeRun(raw.active_run),
    last_finished_run: normalizeRun(raw.last_finished_run),
  };
}

function pageOf<T>(raw: unknown, item: (v: unknown) => T | null, fallbackLimit: number) {
  const o = rec(raw);
  const items = list(o.items).map(item).filter((v): v is T => v !== null);
  return { items, total: Math.max(num(o.total), items.length), page: num(o.page) || 1, limit: num(o.limit) || fallbackLimit };
}

export function normalizeRunsPage(raw: unknown): SupplierRunsPage {
  return pageOf(raw, normalizeRun, RUNS_PAGE_SIZE);
}

export function normalizeIssue(raw: unknown): SupplierIssueView | null {
  const o = rec(raw);
  const id = str(o.id, 64);
  if (!id) return null;
  return {
    id,
    level: str(o.level, 16),
    code: str(o.code, 64),
    supplier_ref: strOrNull(o.supplier_ref, 128),
    message: str(o.message, 500),
    created_at: strOrNull(o.created_at, 40),
  };
}

export function normalizeIssuesPage(raw: unknown): SupplierIssuesPage {
  return pageOf(raw, normalizeIssue, ISSUES_PAGE_SIZE);
}

const diff = (v: unknown): DiffCounts => {
  const o = rec(v);
  return { new: num(o.new), changed: num(o.changed), unchanged: num(o.unchanged), missing: num(o.missing) };
};

const mismatch = (v: unknown): ReportMismatch | null => {
  if (!isRecord(v)) return null;
  return { where: str(v.where, 40), path: str(v.path, 160), expected: str(v.expected, 80), actual: str(v.actual, 80) };
};

const modelSample = (v: unknown): ReportModelSample => {
  const o = rec(v);
  return {
    code: str(o.code, 64),
    title: str(o.title, 200),
    variants: num(o.variants),
    images: num(o.images),
    price_min: price(o.price_min),
    price_max: price(o.price_max),
    zero_price_variants: num(o.zero_price_variants),
    outlet: o.outlet === true,
  };
};

const variantSample = (v: unknown): ReportVariantSample => {
  const o = rec(v);
  return {
    sku: str(o.sku, 64),
    model: str(o.model, 64),
    color: str(o.color, 200),
    size: str(o.size, 64),
    price: price(o.price),
    ean: strOrNull(o.ean, 32),
  };
};

const range = (v: unknown): ReportRange | null =>
  isRecord(v) ? { min: price(v.min), median: price(v.median), max: price(v.max) } : null;

const FACT_TEXT_MAX = 600;

/** `text` cut to `max` with an ellipsis, so a cut list does not read as whole. */
const cutFact = (text: string, max = FACT_TEXT_MAX): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** One `{key, values}` entry of a fact list: "key (a: 1, b: 2)". */
function factEntry(v: Rec): string {
  const key = str(v.key, 64);
  const values = isRecord(v.values)
    ? Object.entries(v.values)
        .slice(0, 12)
        .map(([k, x]) => `${k.slice(0, 40)}: ${factText(x)}`)
        .join(', ')
    : factText(v.values);
  return values ? `${key} (${values})` : key;
}

/** Text of one fact value of the shape block: text, number, list or counter. */
function factText(v: unknown): string {
  if (typeof v === 'string') return v.slice(0, 200);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) {
    // The API sends a fact topic as a list of {key, values} entries.
    const entries = v.slice(0, 20);
    const keyed = entries.length > 0 && entries.every((e) => isRecord(e) && typeof e.key === 'string');
    return cutFact(keyed ? entries.map((e) => factEntry(e as Rec)).join('; ') : entries.map(factText).join(', '));
  }
  if (isRecord(v)) {
    return Object.entries(v)
      .slice(0, 20)
      .map(([k, x]) => `${k.slice(0, 40)}: ${factText(x)}`)
      .join('; ')
      .slice(0, 300);
  }
  return '';
}

/** A warehouse code as the supplier writes it (2010, 2020, ...). */
const WAREHOUSE_CODE = /^[0-9A-Za-z]{1,8}$/;

/**
 * Warehouse rows. The API sends `counts.stock` as
 * `{checked, variants, variants_matched, warehouses: {<code>: row}}`; an
 * array of rows and a bare object keyed by warehouse code are read too.
 * Only an entry whose value is a row counts: a summary number is never a
 * warehouse.
 */
function stockRows(v: unknown): ReportStockWarehouse[] {
  const source = isRecord(v) && isRecord(v.warehouses) ? v.warehouses : v;
  const entries: [string, unknown][] = Array.isArray(source)
    ? source.map((row) => [str(rec(row).warehouse, 8), row] as [string, unknown])
    : Object.entries(rec(source));
  return entries
    .filter(([code, row]) => WAREHOUSE_CODE.test(code) && isRecord(row))
    .slice(0, 8)
    .map(([code, row]) => {
      const o = rec(row);
      return {
        warehouse: code.slice(0, 8),
        rows: num(o.rows),
        with_onhand: num(o.with_onhand),
        matched: num(o.matched),
        unmatched: num(o.unmatched),
        with_incoming: num(o.with_incoming),
      };
    });
}

const SHAPE_FACT_KEYS = ['field_varies', 'flag_vocab', 'list_separators', 'envelopes', 'field_case'] as const;

function reportV2(raw: Rec): ReportV2 {
  const counts = rec(raw.counts);
  const models = rec(counts.models);
  const p = rec(counts.price);
  const shape = rec(raw.shape);
  const shapeFacts: [string, string][] = [];
  for (const key of SHAPE_FACT_KEYS) {
    const text = factText(shape[key]);
    if (text) shapeFacts.push([key, text]);
  }
  return {
    models: {
      by_origin: counter(models.by_origin),
      by_gender: counter(models.by_gender),
      for_children: num(models.for_children),
      novelty: num(models.novelty),
      uncatalog: num(models.uncatalog),
    },
    price: {
      currencies: Array.isArray(p.currencies) ? strings(p.currencies, 8) : Object.keys(counter(p.currencies)).slice(0, 8),
      base: range(p.base),
      cost: range(p.cost),
      kinds: counter(p.kinds),
      without_price_row: num(p.without_price_row),
      price_rows_without_variant: num(p.price_rows_without_variant),
      pvp_mismatch: num(p.pvp_mismatch),
      customer_equals_conf: numOrNull(p.customer_equals_conf),
    },
    stock: Array.isArray(counts.stock) || isRecord(counts.stock) ? stockRows(counts.stock) : [],
    shape_facts: shapeFacts,
  };
}

/**
 * The dry-run report (version 1 or 2). Unknown keys are dropped and every
 * number defaults to 0, so a report trimmed to fit the size cap still renders.
 * Null when the answer is not a report of a known version.
 */
export function normalizeReport(raw: unknown): SupplierReport | null {
  if (!isRecord(raw) || (raw.v !== 1 && raw.v !== 2)) return null;
  const isV2 = raw.v === 2;
  const counts = rec(raw.counts);
  const models = rec(counts.models);
  const variants = rec(counts.variants);
  const perModel = rec(variants.per_model);
  const categories = rec(counts.categories);
  const images = rec(counts.images);
  const priceCounts = rec(counts.price);
  const zero = rec(counts.zero_price);
  const outlet = rec(counts.outlet);
  const stock = rec(counts.stock_sample);
  // Version 2 reports the price currencies as a list; version 1 one assumed currency.
  const v2 = isV2 ? reportV2(raw) : null;
  const calls = rec(raw.calls);
  const ledger = rec(raw.ledger_diff);
  const shape = rec(raw.shape);
  const rows = rec(shape.row_mismatches);
  const samples = rec(raw.samples);
  const issues = rec(raw.issues);
  return {
    v: raw.v,
    shapes_source: oneOf(raw.shapes_source, ['synthetic', 'documented', 'probe'] as const, isV2 ? 'documented' : 'synthetic'),
    connector: str(raw.connector, 32),
    catalog: str(raw.brand ?? raw.catalog, 32),
    environment: SUPPLIER_ENVIRONMENTS.find((e) => e === raw.environment) ?? null,
    catalog_version: strOrNull(raw.catalog_version, 16),
    fetch_mode: strOrNull(raw.fetch_mode, 24),
    v2,
    langs: strings(raw.langs, 4),
    outlet_mode: str(raw.outlet_mode, 16),
    complete: raw.complete === true,
    model_limit: numOrNull(raw.model_limit),
    failed_code: strOrNull(raw.failed_code, 64),
    trimmed: raw.trimmed === true,
    calls: {
      total: num(calls.total),
      retries: num(calls.retries),
      failed: num(calls.failed),
      by_endpoint: Object.entries(rec(calls.by_endpoint))
        .slice(0, 20)
        .map(([endpoint, v]) => ({ endpoint: endpoint.slice(0, 64), n: num(rec(v).n) })),
    },
    counts: {
      models: { listed: num(models.listed), detailed: num(models.detailed), not_returned: num(models.not_returned), duplicates: num(models.duplicates) },
      variants: {
        total: num(variants.total),
        orphan: num(variants.orphan),
        duplicates: num(variants.duplicates),
        ean_missing: num(variants.ean_missing),
        per_model: { min: num(perModel.min), median: num(perModel.median), p95: num(perModel.p95), max: num(perModel.max) },
      },
      categories: { tree: num(categories.tree), top_level: num(categories.top_level), linked_models: num(categories.linked_models), unknown_links: num(categories.unknown_links) },
      images: { distinct: num(images.distinct), models_without_image: num(images.models_without_image), dropped_foreign_host: num(images.dropped_foreign_host) },
      price: {
        // Version 1 named the one currency `currency_assumed`, version 2 `currency_expected`.
        currency: str(priceCounts.currency_assumed ?? priceCounts.currency_expected, 8) || (v2 && v2.price.currencies.length === 1 ? v2.price.currencies[0] : ''),
        // Version 2 keeps the sale base range under `base`.
        min: price(priceCounts.min ?? rec(priceCounts.base).min),
        median: price(priceCounts.median ?? rec(priceCounts.base).median),
        max: price(priceCounts.max ?? rec(priceCounts.base).max),
        unparsed: num(priceCounts.unparsed),
        missing: num(priceCounts.missing),
      },
      zero_price: { variants: num(zero.variants), models_all_zero: num(zero.models_all_zero) },
      outlet: { measured: outlet.measured === true, models: num(outlet.models), variants: num(outlet.variants) },
      stock_sample: { asked: num(stock.asked), returned: num(stock.returned) },
    },
    ledger_diff: { models: diff(ledger.models), variants: diff(ledger.variants), categories: diff(ledger.categories) },
    shape: {
      fatal: mismatch(shape.fatal),
      row_mismatches: { list: num(rows.list), models: num(rows.models), variants: num(rows.variants), categories: num(rows.categories), prices: num(rows.prices), stock: num(rows.stock) },
      unknown_fields: list(shape.unknown_fields)
        .slice(0, 200)
        .map((f) => {
          const o = rec(f);
          return { level: str(o.level, 64), field: str(o.field, 96), count: num(o.count), types: strings(o.types, 8) };
        }),
      missing_expected_fields: list(shape.missing_expected_fields)
        .slice(0, 200)
        .map((f) => {
          const o = rec(f);
          return { level: str(o.level, 64), field: str(o.field, 96) };
        }),
      language_fallback_models: num(shape.language_fallback_models),
    },
    samples: {
      models: list(samples.models).slice(0, 20).map(modelSample),
      variants: list(samples.variants).slice(0, 20).map(variantSample),
      zero_price: list(samples.zero_price).slice(0, 10).map(variantSample),
      outlet: list(samples.outlet).slice(0, 10).map(modelSample),
      mismatches: list(samples.mismatches)
        .slice(0, 20)
        .map(mismatch)
        .filter((m): m is ReportMismatch => !!m),
    },
    issues: {
      total: num(issues.total),
      stored: num(issues.stored),
      truncated: issues.truncated === true,
      by_level: counter(issues.by_level),
      by_code: counter(issues.by_code),
    },
  };
}

// ─── Visibility ──────────────────────────────────────────────────────────────

interface AppRow {
  key: string;
  available: boolean;
  enabled: boolean;
}

/**
 * The menu item and the screens exist only for an INDEPENDENT store whose
 * app is both made available by the admin and switched on. Every other store
 * gets no item, and the pages make no request to the supplier routes.
 */
export function supplierSyncVisible(apps: readonly AppRow[] | null | undefined, storeType: string | null | undefined): boolean {
  if (storeType !== 'INDEPENDENT' || !apps) return false;
  const app = apps.find((a) => a.key === SUPPLIER_SYNC_APP_KEY);
  return !!app && app.available === true && app.enabled === true;
}

// ─── Status helpers ──────────────────────────────────────────────────────────

const CONNECTION_BADGES: Record<ConnectionStatus, string> = {
  UNVERIFIED: 'bg-amber-50 text-amber-700 border-amber-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NEEDS_RECONNECT: 'bg-red-50 text-red-700 border-red-200',
  DISABLED: 'bg-zinc-100 text-zinc-700 border-zinc-200',
};

const RUN_BADGES: Record<RunStatus, string> = {
  QUEUED: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  RUNNING: 'bg-sky-50 text-sky-700 border-sky-200',
  SUCCEEDED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  CANCELLED: 'bg-amber-50 text-amber-700 border-amber-200',
};

const ISSUE_BADGES: Record<string, string> = {
  INFO: 'bg-sky-50 text-sky-700 border-sky-200',
  WARN: 'bg-amber-50 text-amber-700 border-amber-200',
  ERROR: 'bg-red-50 text-red-700 border-red-200',
};

export const connectionBadgeClass = (status: ConnectionStatus): string => CONNECTION_BADGES[status];
export const runBadgeClass = (status: RunStatus): string => RUN_BADGES[status];
export const issueBadgeClass = (level: string): string => ISSUE_BADGES[level] ?? ISSUE_BADGES.INFO;

/** A known issue level, else INFO (the label of an unknown level). */
export const issueLevelKey = (level: string): IssueLevel => oneOf(level, ISSUE_LEVELS, 'INFO');

export function isRunActive(run: Pick<SupplierRunView, 'status'> | null | undefined): boolean {
  return !!run && (run.status === 'QUEUED' || run.status === 'RUNNING');
}

/** A known stage, else null (the bar then shows the status text only). */
export function runStage(run: Pick<SupplierRunView, 'progress'> | null | undefined): RunStage | ApplyRunStage | OpsRunStage | null {
  const stage = run?.progress?.stage;
  if (typeof stage !== 'string') return null;
  if ((RUN_STAGES as readonly string[]).includes(stage)) return stage as RunStage;
  if ((APPLY_RUN_STAGES as readonly string[]).includes(stage)) return stage as ApplyRunStage;
  return (OPS_RUN_STAGES as readonly string[]).includes(stage) ? (stage as OpsRunStage) : null;
}

/**
 * Percent of the progress bar, or null for an indeterminate bar (queued, or
 * a stage without a total such as signing in).
 */
export function progressPercent(run: Pick<SupplierRunView, 'status' | 'progress'> | null | undefined): number | null {
  if (!run || run.status !== 'RUNNING' || !run.progress) return null;
  const { done, total } = run.progress;
  if (!(total > 0)) return null;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/**
 * "The sync runner is not running": a run is queued or running, no run of
 * this connection had a heartbeat lately, and the sync process (loop mode)
 * left no recent beacon either. A RUNNING run counts too: its runner may
 * have been killed, and Cancel then ends the run at once.
 */
export function showRunnerMissing(
  overview: Pick<SupplierOverview, 'active_run' | 'runner' | 'sync_process'> | null | undefined,
): boolean {
  if (!isRunActive(overview?.active_run)) return false;
  return !overview!.runner.seen_recently && overview!.sync_process?.seen_recently !== true;
}

/** Total of rows that did not fit the expected format, over every answer kind. */
export function rowMismatchTotal(rows: SupplierReport['shape']['row_mismatches']): number {
  return rows.list + rows.models + rows.variants + rows.categories + rows.prices + rows.stock;
}

/**
 * Verify is one real login at the supplier. After a rejected login the API
 * refuses it until the login is saved again, so the button is off.
 */
export function canVerify(connection: Pick<SupplierConnectionView, 'status' | 'credentials_saved'> | null | undefined): boolean {
  return !!connection && connection.credentials_saved && connection.status !== 'NEEDS_RECONNECT';
}

export type StartBlocker = 'needsVerified' | 'runActive' | null;

/** Why "Start dry run" is disabled; null when it may be pressed. */
export function dryRunBlocker(overview: Pick<SupplierOverview, 'connection' | 'active_run'> | null | undefined): StartBlocker {
  if (isRunActive(overview?.active_run)) return 'runActive';
  if (overview?.connection?.status !== 'ACTIVE' || !overview.connection.credentials_saved) return 'needsVerified';
  return null;
}

// ─── Errors ──────────────────────────────────────────────────────────────────

/**
 * Translation key (under `errors`) of a failed request: the API code when a
 * sentence exists for it, the generic one otherwise. Raw server or validator
 * text is never shown on these screens.
 */
export function supplierErrorKey(err: unknown, hasTranslation: (code: string) => boolean): string {
  const code = isRecord(err) || err instanceof Error ? (err as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code && hasTranslation(code) ? code : 'generic';
}

/**
 * Where the sentence of a stored code lives (`last_error_code`, the prefix
 * of `run.error`): the runner's own codes under `supplierSync.runErrors`,
 * every other translated code under `errors`, else the generic message.
 */
export function supplierCodeKey(
  code: string | null | undefined,
  hasTranslation: (code: string) => boolean,
): { namespace: 'errors' | 'runErrors'; key: string } {
  if (code && (SUPPLIER_RUN_ERROR_CODES as readonly string[]).includes(code)) return { namespace: 'runErrors', key: code };
  return { namespace: 'errors', key: code && hasTranslation(code) ? code : 'generic' };
}

// ─── Forms ───────────────────────────────────────────────────────────────────

export type CredentialIssue = 'usernameRequired' | 'passwordRequired' | 'usernameTooLong' | 'passwordTooLong';

const maxOf = (fields: readonly SupplierFieldSpec[], name: string, fallback: number): number =>
  fields.find((f) => f.name === name)?.maxLength || fallback;

/**
 * Problems of the login form, checked before the step-up dialog opens so a
 * wrong form never consumes a two-step code. The user name is compared
 * trimmed; the password is taken exactly as typed.
 */
export function credentialIssues(fields: readonly SupplierFieldSpec[], values: { username: string; password: string }): CredentialIssue[] {
  const issues: CredentialIssue[] = [];
  const username = values.username.trim();
  if (!username) issues.push('usernameRequired');
  else if (username.length > maxOf(fields, 'username', 128)) issues.push('usernameTooLong');
  if (!values.password) issues.push('passwordRequired');
  else if (values.password.length > maxOf(fields, 'password', 256)) issues.push('passwordTooLong');
  return issues;
}

/** Body of the login save. The step-up fields are added by the caller. */
export function credentialsBody(connectorKey: string, values: { username: string; password: string }) {
  return { connector_key: connectorKey, username: values.username.trim(), password: values.password };
}

export interface SettingsForm {
  environment: SupplierEnvironment;
  brand: string;
  include_outlet: boolean;
  language: string;
  warehouses: string[];
  price_base: PriceBase;
  price_tier: PriceTier;
  fetch_mode: FetchMode;
  /** '' = none chosen yet. */
  platform_category_id: string;
}

/** Brands to offer: the connector's list, or the known three when it sent none. */
export const brandOptions = (connector: Pick<SupplierConnectorView, 'brands'>): string[] =>
  connector.brands.length > 0 ? connector.brands : [...SUPPLIER_BRANDS];

export function settingsFromConnection(
  connection: Pick<SupplierConnectionView, 'config'> | null,
  connector: Pick<SupplierConnectorView, 'brands' | 'languages'>,
): SettingsForm {
  const config = connection?.config;
  const brands = brandOptions(connector);
  const brand = config && brands.includes(config.brand) ? config.brand : (brands.includes('roly_stamina') ? 'roly_stamina' : brands[0]);
  const wanted = config?.source_langs[0];
  // Without a language list from the API any well-formed tag is kept.
  const known = connector.languages.length > 0 ? connector.languages.includes(wanted ?? '') : LANGUAGE_TAG.test(wanted ?? '');
  const language = wanted && known ? wanted : (connector.languages[0] ?? DEFAULT_LANGUAGE);
  return {
    environment: config?.environment ?? DEFAULT_ENVIRONMENT,
    brand,
    include_outlet: config?.include_outlet === true,
    language,
    warehouses: config && config.warehouses.length > 0 ? [...config.warehouses] : [...DEFAULT_WAREHOUSES],
    price_base: config?.price_base ?? 'confidential',
    price_tier: config?.price_tier ?? 'box',
    fetch_mode: config?.fetch_mode ?? 'batched',
    platform_category_id: config?.platform_category_id ?? '',
  };
}

export type SettingsIssue = 'warehousesRequired' | 'languageInvalid';

/** Problems of the settings form that block the save. */
export function settingsIssues(form: Pick<SettingsForm, 'warehouses' | 'language'>): SettingsIssue[] {
  const issues: SettingsIssue[] = [];
  if (form.warehouses.length < 1) issues.push('warehousesRequired');
  if (!LANGUAGE_TAG.test(form.language)) issues.push('languageInvalid');
  return issues;
}

/** Adds or removes one warehouse; the result keeps the canonical order. */
export function toggleWarehouse(current: readonly string[], code: string, on: boolean): string[] {
  const next = new Set(current);
  if (on) next.add(code);
  else next.delete(code);
  return SUPPLIER_WAREHOUSES.filter((w) => next.has(w));
}

/** Body of the settings save: no login field, so no step-up is asked. */
export function settingsBody(connectorKey: string, form: SettingsForm) {
  return {
    connector_key: connectorKey,
    config: {
      environment: form.environment,
      brand: form.brand,
      include_outlet: form.include_outlet,
      source_langs: [form.language],
      warehouses: SUPPLIER_WAREHOUSES.filter((w) => form.warehouses.includes(w)),
      price_base: form.price_base,
      price_tier: form.price_tier,
      fetch_mode: form.fetch_mode,
      // Sent only once chosen: the API refuses an import without it.
      ...(form.platform_category_id ? { platform_category_id: form.platform_category_id } : {}),
    },
  };
}

export const settingsDirty = (a: SettingsForm, b: SettingsForm): boolean =>
  a.environment !== b.environment ||
  a.brand !== b.brand ||
  a.include_outlet !== b.include_outlet ||
  a.language !== b.language ||
  a.price_base !== b.price_base ||
  a.price_tier !== b.price_tier ||
  a.fetch_mode !== b.fetch_mode ||
  a.platform_category_id !== b.platform_category_id ||
  a.warehouses.join(',') !== b.warehouses.join(',');

/** Changing the environment needs a new verify: the form asks first. */
export const environmentChanged = (a: Pick<SettingsForm, 'environment'>, b: Pick<SettingsForm, 'environment'>): boolean =>
  a.environment !== b.environment;

/**
 * The "only the first models" field: empty means the whole catalog. Returns
 * the number, null for empty, or 'invalid' (not a whole number in 1..5000).
 */
export function parseModelLimit(text: string): number | null | 'invalid' {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d{1,5}$/.test(value)) return 'invalid';
  const n = Number(value);
  return n >= 1 && n <= MAX_MODEL_LIMIT ? n : 'invalid';
}

/**
 * Body of "Start dry run". The outlet choice is `include` or `exclude` (one
 * pass; outlet rows are marked by the supplier). `stock_check` also reads the
 * stock of the chosen warehouses.
 */
export function dryRunBody(input: { includeOutlet: boolean; stockCheck: boolean; modelLimit: number | null }) {
  const outlet: OutletMode = input.includeOutlet ? 'include' : 'exclude';
  return {
    kind: 'IMPORT' as const,
    mode: 'DRY_RUN' as const,
    options: {
      outlet,
      stock_check: input.stockCheck,
      ...(input.modelLimit !== null ? { model_limit: input.modelLimit } : {}),
    },
  };
}

// ─── Queries and formatting ──────────────────────────────────────────────────

export function runsQuery(page: number, limit: number = RUNS_PAGE_SIZE): string {
  return `?page=${Math.max(1, Math.floor(page))}&limit=${limit}`;
}

export function issuesQuery(params: { level?: string; code?: string; page: number; limit?: number }): string {
  const sp = new URLSearchParams();
  if (params.level && (ISSUE_LEVELS as readonly string[]).includes(params.level)) sp.set('level', params.level);
  if (params.code && /^[A-Z0-9_]{1,48}$/.test(params.code)) sp.set('code', params.code);
  sp.set('page', String(Math.max(1, Math.floor(params.page))));
  sp.set('limit', String(params.limit ?? ISSUES_PAGE_SIZE));
  return `?${sp.toString()}`;
}

export const pageCount = (total: number, limit: number): number => Math.max(1, Math.ceil(total / Math.max(1, limit)));

/** A count with the locale's grouping; a dash for "no value". */
export function formatCount(value: number | null | undefined, locale: string): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  try {
    return new Intl.NumberFormat(locale).format(value);
  } catch {
    return String(value);
  }
}

/** Date and time of an ISO text in the locale; null when there is none. */
export function formatDateTime(value: string | null | undefined, locale: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return d.toISOString();
  }
}

/** "English (United Kingdom) · en-GB" for the language select. */
export function languageLabel(tag: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(tag);
    return name && name !== tag ? `${name} · ${tag}` : tag;
  } catch {
    return tag;
  }
}
