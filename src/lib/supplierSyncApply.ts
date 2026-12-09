// Pure helpers of the import writer screens (Namez Business phase 2): the
// import card with its preview, the models table and the category mapping.
//
// Mirrors the API contract of `supplier-sync/apply/*` and `dto/models.dto.ts`
// / `dto/categories.dto.ts`. Every answer goes through a normalizer that
// copies named fields only and bounds every text. No price, no cost and no
// supplier address exists in any of these shapes.
//
// No React and no request here (the requests are in supplierSyncApply.api.ts),
// so `node --test` can load this file.

import { SUPPLIER_ERROR_CODES, SUPPLIER_SYNC_BASE, APPLY_RUN_STAGES } from './supplierSync.ts';

// ─── Lists mirrored from the API ─────────────────────────────────────────────

export const APPLY_SOURCES = ['fetch', 'ledger'] as const;
export type ApplySource = (typeof APPLY_SOURCES)[number];
export const IMAGE_MODES = ['none', 'supplier_url'] as const;
export type ImageMode = (typeof IMAGE_MODES)[number];
export const PUBLISH_MODES = ['never', 'when_ready'] as const;
export type PublishMode = (typeof PUBLISH_MODES)[number];
export const SUPPLIER_ORIGINS = ['roly', 'stamina'] as const;
export type SupplierOrigin = (typeof SUPPLIER_ORIGINS)[number];

export const MAX_MODEL_CODES = 200;
export const MODEL_CODE_MAX = 64;
/** Largest allowlist that may use supplier image addresses. */
export const IMAGE_PILOT_MAX_MODELS = 50;
/** Largest allowlist while the connector's answer shapes are not confirmed. */
export const SHAPES_UNVERIFIED_MAX_MODELS = 50;
/** A dry run older than this no longer allows an apply. */
export const DRY_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const MAX_APPLY_RUNS_PER_DAY = 6;

export const APPLY_STAGES = APPLY_RUN_STAGES;
export type ApplyStage = (typeof APPLY_STAGES)[number];

export const MODEL_ACTIONS = ['CREATE', 'UPDATE', 'UNCHANGED', 'SKIP', 'ARCHIVE', 'RESTORE'] as const;
export type ModelAction = (typeof MODEL_ACTIONS)[number];
export const LAST_APPLY_ACTIONS = [...MODEL_ACTIONS, 'ERROR'] as const;
export type LastApplyAction = (typeof LAST_APPLY_ACTIONS)[number];
export const LEDGER_MODEL_STATES = ['ACTIVE', 'MISSING', 'ARCHIVED', 'EXCLUDED'] as const;
export type LedgerModelState = (typeof LEDGER_MODEL_STATES)[number];
export const CATEGORY_MODES = ['AUTO', 'MAPPED', 'IGNORED'] as const;
export type CategoryMode = (typeof CATEGORY_MODES)[number];
export const FIELD_GROUPS = ['title', 'description', 'brand', 'mpn', 'status'] as const;
export type FieldGroup = (typeof FIELD_GROUPS)[number];
export const SHOP_PRODUCT_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'REJECTED', 'PUBLISHED', 'ARCHIVED'] as const;

/** Coded refusals of "start an import" (the old ones keep their sentences). */
export const APPLY_REFUSAL_CODES = [
  'SUPPLIER_NOT_VERIFIED',
  'SUPPLIER_ENV_DEVELOPMENT',
  'SUPPLIER_PLATFORM_CATEGORY_REQUIRED',
  'SUPPLIER_DRY_RUN_REQUIRED',
  'SUPPLIER_LEDGER_STALE',
  'SUPPLIER_SHAPES_UNVERIFIED',
  'SUPPLIER_IMAGE_MODE_REFUSED',
  'SUPPLIER_RUN_OPTIONS_INVALID',
  'SUPPLIER_RUN_ACTIVE',
  'SUPPLIER_RUN_LIMIT',
] as const;

/** Coded refusals of the models and categories routes. */
export const MAPPING_ERROR_CODES = [
  'SUPPLIER_MODEL_NOT_FOUND',
  'SUPPLIER_RUN_ACTIVE',
  'SUPPLIER_LOCK_FIELD_INVALID',
  'SUPPLIER_CATEGORY_NOT_FOUND',
  'SUPPLIER_CATEGORY_MODE_INVALID',
  'SUPPLIER_COLLECTION_NOT_FOUND',
] as const;

/** Codes of phase 2 that have a sentence under `errors.<CODE>` (phase 1 codes are not repeated). */
export const APPLY_ERROR_CODES: readonly string[] = [...new Set([...APPLY_REFUSAL_CODES, ...MAPPING_ERROR_CODES])].filter(
  (code) => !(SUPPLIER_ERROR_CODES as readonly string[]).includes(code),
);

/** Guard stops of an import: stored as the error of a failed run or as a preview guard. */
export const APPLY_GUARD_CODES = [
  'GUARD_DEACTIVATION_SHARE',
  'GUARD_EMPTY_LEDGER',
  'GUARD_STORE_UNREADABLE',
  'GUARD_APP_OFF',
  'GUARD_SHORT_LIST',
  'GUARD_ENV_DEVELOPMENT',
  'GUARD_LEDGER_UNQUALIFIED',
] as const;

/** Every kind of issue an import records (labels under `supplierSync.issueCode`). */
export const APPLY_ISSUE_CODES = [
  'MODEL_TOO_LARGE',
  'OPTION_MISSING',
  'COLOR_NAME_DUPLICATE',
  'GENDER_UNMAPPED',
  'CATEGORY_DEPTH_FLATTENED',
  'CATEGORY_UNMAPPED',
  'OPTION_CONFIG_INVALID',
  'SLUG_COLLISION',
  'FIELD_LOCKED',
  'PRODUCT_DELETED_BY_OWNER',
  'VARIANT_RECREATED',
  'VARIANT_UNLINKED',
  'WRITE_LOCK_TIMEOUT',
  'WRITE_FAILED',
  'MODEL_ARCHIVED',
  'MODEL_RESTORED',
  'MODEL_EXCLUDED',
  'TITLE_MISSING',
  'IMAGE_REFUSED',
  ...APPLY_GUARD_CODES,
] as const;

export const isApplyGuardCode = (code: unknown): boolean =>
  typeof code === 'string' && (APPLY_GUARD_CODES as readonly string[]).includes(code);

export const MODELS_PAGE_SIZE = 50;
export const MODELS_QUERY_MAX = 64;
export const PREVIEW_SAMPLES_MAX = 20;
export const PREVIEW_VALUES_MAX = 12;

// ─── Run options ─────────────────────────────────────────────────────────────

export interface ApplyOptions {
  source: ApplySource;
  /** The allowlist; null = every model of the ledger. */
  model_codes: string[] | null;
  origin: SupplierOrigin | null;
  image_mode: ImageMode;
  publish: PublishMode;
  refresh_text: boolean;
}

export const DEFAULT_APPLY_OPTIONS: Readonly<ApplyOptions> = Object.freeze({
  source: 'fetch',
  model_codes: null,
  origin: null,
  image_mode: 'none',
  publish: 'never',
  refresh_text: false,
});

/** The import form: the allowlist is kept as the text the owner typed. */
export interface ApplyForm {
  source: ApplySource;
  codesText: string;
  /** '' = both brands. */
  origin: '' | SupplierOrigin;
  image_mode: ImageMode;
  publish: PublishMode;
  refresh_text: boolean;
}

export const DEFAULT_APPLY_FORM: Readonly<ApplyForm> = Object.freeze({
  source: 'fetch',
  codesText: '',
  origin: '',
  image_mode: 'none',
  publish: 'never',
  refresh_text: false,
});

export interface ParsedCodes {
  codes: string[];
  /** Why the text cannot be sent; null when it can. */
  issue: 'tooMany' | 'tooLong' | null;
}

/** Model codes of the allowlist field: separated by spaces, commas, semicolons or lines; distinct. */
export function parseModelCodes(text: string): ParsedCodes {
  const seen = new Set<string>();
  let tooLong = false;
  for (const part of text.split(/[\s,;]+/)) {
    const code = part.trim();
    if (!code) continue;
    if (code.length > MODEL_CODE_MAX) {
      tooLong = true;
      continue;
    }
    seen.add(code);
  }
  const codes = [...seen];
  if (tooLong) return { codes, issue: 'tooLong' };
  if (codes.length > MAX_MODEL_CODES) return { codes, issue: 'tooMany' };
  return { codes, issue: null };
}

export type ApplyFormIssue = 'codesTooMany' | 'codesTooLong' | 'imageNeedsAllowlist';

/** Problems of the form that block "Plan the import"; each has a friendly sentence. */
export function applyFormIssues(form: ApplyForm): ApplyFormIssue[] {
  const parsed = parseModelCodes(form.codesText);
  const issues: ApplyFormIssue[] = [];
  if (parsed.issue === 'tooMany') issues.push('codesTooMany');
  if (parsed.issue === 'tooLong') issues.push('codesTooLong');
  if (form.image_mode === 'supplier_url' && (parsed.codes.length < 1 || parsed.codes.length > IMAGE_PILOT_MAX_MODELS)) {
    issues.push('imageNeedsAllowlist');
  }
  return issues;
}

/** The options object of a run body. Empty allowlist and brand are left out. */
export function applyOptionsFromForm(form: ApplyForm): ApplyOptions {
  const { codes } = parseModelCodes(form.codesText);
  return {
    source: form.source,
    model_codes: codes.length > 0 ? codes : null,
    origin: form.origin === '' ? null : form.origin,
    image_mode: form.image_mode,
    publish: form.publish,
    refresh_text: form.refresh_text,
  };
}

/**
 * Body of "Plan the import" (dry run) and of "Apply" (the previewed options,
 * unchanged). The outlet choice follows the connection setting; the stock
 * sample is not needed for an import.
 */
export function importRunBody(mode: 'DRY_RUN' | 'APPLY', includeOutlet: boolean, options: ApplyOptions) {
  return {
    kind: 'IMPORT' as const,
    mode,
    options: {
      outlet: includeOutlet ? ('include' as const) : ('exclude' as const),
      stock_check: false,
      source: options.source,
      ...(options.model_codes && options.model_codes.length > 0 ? { model_codes: options.model_codes } : {}),
      ...(options.origin ? { origin: options.origin } : {}),
      image_mode: options.image_mode,
      publish: options.publish,
      refresh_text: options.refresh_text,
    },
  };
}

// ─── Preview and report blocks ───────────────────────────────────────────────

export interface PlanCounts {
  models: Record<ModelAction, number>;
  skipped: Record<string, number>;
  variants: { create: number; activate: number; deactivate: number; relink: number };
  collections: { create: number; update: number };
  links: { add: number; remove: number };
  locks: Record<string, number>;
  publish: number;
}

export interface GuardResult {
  code: string;
  blocking: boolean;
}

export interface ModelSnapshot {
  title: string | null;
  status: string;
  variants: number;
  active_variants: number;
  colors: string[];
  sizes: string[];
  links: number;
}

export interface PreviewSample {
  supplier_code: string;
  action: ModelAction;
  skip_reason: string | null;
  before: ModelSnapshot | null;
  after: ModelSnapshot | null;
}

export interface ApplyPreviewBlock {
  options: ApplyOptions;
  text_lang: string;
  text_lang_is_primary: boolean;
  ledger_run_id: string;
  counts: PlanCounts;
  issues: Record<string, number>;
  guards: GuardResult[];
  blocking: boolean;
  samples: PreviewSample[];
}

export interface DurationStats {
  n: number;
  p50: number;
  p95: number;
  max: number;
}

export interface ApplyReportBlock {
  options: ApplyOptions;
  text_lang: string;
  ledger_run_id: string;
  models: Record<LastApplyAction, number>;
  variants: PlanCounts['variants'];
  collections: { created: number; updated: number; adopted: number };
  links: { added: number; removed: number };
  locks: Record<string, number>;
  published: number;
  guards: GuardResult[];
  tx_ms: DurationStats;
  lock_timeouts: number;
  retries: number;
  index: { rebuild_calls: number; rank_refreshes: number; store_rebuilds: number };
  revalidations: number;
  stage_ms: Record<string, number>;
}

// ─── Small readers ───────────────────────────────────────────────────────────

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const rec = (v: unknown): Rec => (isRecord(v) ? v : {});
const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.slice(0, max) : '');
const strOrNull = (v: unknown, max = 500): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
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

export function normalizeApplyOptions(raw: unknown): ApplyOptions {
  const o = rec(raw);
  const codes = strings(o.model_codes, MAX_MODEL_CODES, MODEL_CODE_MAX);
  return {
    source: oneOf(o.source, APPLY_SOURCES, 'fetch'),
    model_codes: codes.length > 0 ? codes : null,
    origin: typeof o.origin === 'string' && (SUPPLIER_ORIGINS as readonly string[]).includes(o.origin) ? (o.origin as SupplierOrigin) : null,
    image_mode: oneOf(o.image_mode, IMAGE_MODES, 'none'),
    publish: oneOf(o.publish, PUBLISH_MODES, 'never'),
    refresh_text: o.refresh_text === true,
  };
}

function planVariants(raw: unknown): PlanCounts['variants'] {
  const o = rec(raw);
  return { create: num(o.create), activate: num(o.activate), deactivate: num(o.deactivate), relink: num(o.relink) };
}

function planCounts(raw: unknown): PlanCounts {
  const o = rec(raw);
  const collections = rec(o.collections);
  const links = rec(o.links);
  return {
    models: fixedCounter(MODEL_ACTIONS, o.models),
    skipped: counter(o.skipped),
    variants: planVariants(o.variants),
    collections: { create: num(collections.create), update: num(collections.update) },
    links: { add: num(links.add), remove: num(links.remove) },
    locks: counter(o.locks),
    publish: num(o.publish),
  };
}

function guards(raw: unknown): GuardResult[] {
  return list(raw)
    .slice(0, 20)
    .map((g) => {
      const o = rec(g);
      return { code: str(o.code, 48), blocking: o.blocking === true };
    })
    .filter((g) => g.code.length > 0);
}

function snapshot(raw: unknown): ModelSnapshot | null {
  if (!isRecord(raw)) return null;
  return {
    title: strOrNull(raw.title, 300),
    status: str(raw.status, 16),
    variants: num(raw.variants),
    active_variants: num(raw.active_variants),
    colors: strings(raw.colors, PREVIEW_VALUES_MAX, 200),
    sizes: strings(raw.sizes, PREVIEW_VALUES_MAX, 200),
    links: num(raw.links),
  };
}

function sample(raw: unknown): PreviewSample {
  const o = rec(raw);
  return {
    supplier_code: str(o.supplier_code, MODEL_CODE_MAX),
    action: oneOf(o.action, MODEL_ACTIONS, 'SKIP'),
    skip_reason: strOrNull(o.skip_reason, 48),
    before: snapshot(o.before),
    after: snapshot(o.after),
  };
}

/** Block `apply_preview` of a dry-run report; null when the report has none. */
export function normalizeApplyPreview(raw: unknown): ApplyPreviewBlock | null {
  if (!isRecord(raw)) return null;
  const g = guards(raw.guards);
  return {
    options: normalizeApplyOptions(raw.options),
    text_lang: str(raw.text_lang, 16),
    text_lang_is_primary: raw.text_lang_is_primary === true,
    ledger_run_id: str(raw.ledger_run_id, 64),
    counts: planCounts(raw.counts),
    issues: counter(raw.issues),
    guards: g,
    // A blocking guard in the list blocks even when the flag is missing.
    blocking: raw.blocking === true || g.some((x) => x.blocking),
    samples: list(raw.samples).slice(0, PREVIEW_SAMPLES_MAX).map(sample),
  };
}

function duration(raw: unknown): DurationStats {
  const o = rec(raw);
  return { n: num(o.n), p50: num(o.p50), p95: num(o.p95), max: num(o.max) };
}

/** Block `apply` of an import run's report; null when the report has none. */
export function normalizeApplyReport(raw: unknown): ApplyReportBlock | null {
  if (!isRecord(raw)) return null;
  const collections = rec(raw.collections);
  const links = rec(raw.links);
  const index = rec(raw.index);
  return {
    options: normalizeApplyOptions(raw.options),
    text_lang: str(raw.text_lang, 16),
    ledger_run_id: str(raw.ledger_run_id, 64),
    models: fixedCounter(LAST_APPLY_ACTIONS, raw.models),
    variants: planVariants(raw.variants),
    collections: { created: num(collections.created), updated: num(collections.updated), adopted: num(collections.adopted) },
    links: { added: num(links.added), removed: num(links.removed) },
    locks: counter(raw.locks),
    published: num(raw.published),
    guards: guards(raw.guards),
    tx_ms: duration(raw.tx_ms),
    lock_timeouts: num(raw.lock_timeouts),
    retries: num(raw.retries),
    index: { rebuild_calls: num(index.rebuild_calls), rank_refreshes: num(index.rank_refreshes), store_rebuilds: num(index.store_rebuilds) },
    revalidations: num(raw.revalidations),
    stage_ms: counter(raw.stage_ms),
  };
}

/**
 * The raw report as `normalizeReport` should read it. A report that carries an
 * import block but no version (an import from the ledger reads nothing, so it
 * may hold the blocks alone) is read as version 2.
 */
export function reportInput(raw: unknown): unknown {
  if (isRecord(raw) && raw.v === undefined && (isRecord(raw.apply) || isRecord(raw.apply_preview) || isRecord(raw.reprice) || isRecord(raw.reprice_preview))) return { ...raw, v: 2 };
  return raw;
}

/** Both import blocks of a raw report. */
export function applyBlocksOf(raw: unknown): { apply_preview: ApplyPreviewBlock | null; apply: ApplyReportBlock | null } {
  const o = rec(raw);
  return { apply_preview: normalizeApplyPreview(o.apply_preview), apply: normalizeApplyReport(o.apply) };
}

// ─── Preview rules ───────────────────────────────────────────────────────────

/** Models a plan would create or change in the shop. */
export function plannedWrites(counts: PlanCounts): number {
  const m = counts.models;
  return m.CREATE + m.UPDATE + m.ARCHIVE + m.RESTORE;
}

/** A plan that would change nothing in the shop. */
export function planIsEmpty(counts: PlanCounts): boolean {
  return (
    plannedWrites(counts) === 0 &&
    counts.collections.create === 0 &&
    counts.collections.update === 0 &&
    counts.links.add === 0 &&
    counts.links.remove === 0 &&
    counts.variants.create + counts.variants.activate + counts.variants.deactivate + counts.variants.relink === 0
  );
}

export interface PlannedRun {
  id: string;
  finished_at: string | null;
}

/** The newest successful dry run that has a report and is young enough to allow an apply. */
export function latestPlannedRun(
  runs: readonly { id: string; kind?: string; mode: string; status: string; has_report: boolean; finished_at: string | null; created_at: string | null }[],
  now: number,
): PlannedRun | null {
  for (const run of runs) {
    // A sale price dry run is another plan: it never stands in for an import plan.
    if (run.kind === 'REPRICE' || run.mode !== 'DRY_RUN' || run.status !== 'SUCCEEDED' || !run.has_report) continue;
    const at = Date.parse(run.finished_at ?? run.created_at ?? '');
    if (!Number.isFinite(at)) continue;
    return now - at <= DRY_RUN_MAX_AGE_MS ? { id: run.id, finished_at: run.finished_at } : null;
  }
  return null;
}

export type ApplyBlocker =
  | 'needsVerified'
  | 'runActive'
  | 'noPlan'
  | 'planBlocked'
  | 'planEmpty'
  | 'categoryRequired'
  | 'developmentEnvironment'
  | null;

/** Why "Apply" is disabled; null when it may be pressed. */
export function applyBlocker(input: {
  connectionActive: boolean;
  runActive: boolean;
  environment: string | null;
  platformCategoryId: string | null;
  preview: ApplyPreviewBlock | null;
}): ApplyBlocker {
  if (input.runActive) return 'runActive';
  if (!input.connectionActive) return 'needsVerified';
  if (input.environment === 'development') return 'developmentEnvironment';
  if (!input.platformCategoryId) return 'categoryRequired';
  if (!input.preview) return 'noPlan';
  if (input.preview.blocking) return 'planBlocked';
  if (planIsEmpty(input.preview.counts)) return 'planEmpty';
  return null;
}

/** Whether "Plan the import" may be pressed. */
export function planBlocker(input: { connectionActive: boolean; runActive: boolean; options: ApplyOptions }): 'needsVerified' | 'runActive' | null {
  if (input.runActive) return 'runActive';
  // An import from the ledger reads nothing from the supplier, so it needs no login.
  if (input.options.source === 'fetch' && !input.connectionActive) return 'needsVerified';
  return null;
}

// ─── Models and categories (views) ───────────────────────────────────────────

export interface ModelLockView {
  field: FieldGroup;
  at: string | null;
}

export interface SupplierModelView {
  code: string;
  model_id: string | null;
  brand: string | null;
  name: string | null;
  state: LedgerModelState;
  excluded_reason: 'owner' | 'product_deleted' | null;
  variant_count: number;
  missing_count: number;
  product_id: string | null;
  product_status: string | null;
  locks: ModelLockView[];
  last_apply_action: LastApplyAction | null;
  last_apply_run_id: string | null;
  applied_at: string | null;
  last_seen_at: string | null;
}

export interface SupplierModelsAnswer {
  items: SupplierModelView[];
  total: number;
  page: number;
  limit: number;
  by_state: Record<string, number>;
}

export function normalizeModel(raw: unknown): SupplierModelView | null {
  const o = rec(raw);
  const code = str(o.code, MODEL_CODE_MAX);
  if (!code) return null;
  const reason = o.excluded_reason;
  return {
    code,
    model_id: strOrNull(o.model_id, 64),
    brand: strOrNull(o.brand, 32),
    name: strOrNull(o.name, 300),
    state: oneOf(o.state, LEDGER_MODEL_STATES, 'ACTIVE'),
    excluded_reason: reason === 'owner' || reason === 'product_deleted' ? reason : null,
    variant_count: num(o.variant_count),
    missing_count: num(o.missing_count),
    product_id: strOrNull(o.product_id, 64),
    product_status: strOrNull(o.product_status, 16),
    locks: list(o.locks)
      .slice(0, FIELD_GROUPS.length)
      .flatMap((l) => {
        const field = str(rec(l).field, 16);
        return (FIELD_GROUPS as readonly string[]).includes(field) ? [{ field: field as FieldGroup, at: strOrNull(rec(l).at, 40) }] : [];
      }),
    last_apply_action: typeof o.last_apply_action === 'string' && (LAST_APPLY_ACTIONS as readonly string[]).includes(o.last_apply_action) ? (o.last_apply_action as LastApplyAction) : null,
    last_apply_run_id: strOrNull(o.last_apply_run_id, 64),
    applied_at: strOrNull(o.applied_at, 40),
    last_seen_at: strOrNull(o.last_seen_at, 40),
  };
}

export function normalizeModelsAnswer(raw: unknown): SupplierModelsAnswer {
  const o = rec(raw);
  return {
    items: list(o.items)
      .map(normalizeModel)
      .filter((m): m is SupplierModelView => m !== null),
    total: num(o.total),
    page: Math.max(1, num(o.page)),
    limit: Math.max(1, num(o.limit) || MODELS_PAGE_SIZE),
    by_state: counter(o.by_state, 8),
  };
}

export interface CategoryCollectionView {
  id: string;
  name: string | null;
  slug: string;
  managed: boolean;
}

export interface SupplierCategoryView {
  id: string;
  parent_id: string | null;
  name: string | null;
  brand: string | null;
  sort_order: number | null;
  depth: number;
  state: 'ACTIVE' | 'MISSING';
  mode: CategoryMode;
  collection: CategoryCollectionView | null;
  model_count: number;
}

export interface SupplierCategoriesAnswer {
  items: SupplierCategoryView[];
  total: number;
}

function collectionView(raw: unknown): CategoryCollectionView | null {
  if (!isRecord(raw)) return null;
  const id = str(raw.id, 64);
  if (!id) return null;
  return { id, name: strOrNull(raw.name, 200), slug: str(raw.slug, 200), managed: raw.managed === true };
}

export function normalizeCategory(raw: unknown): SupplierCategoryView | null {
  const o = rec(raw);
  const id = str(o.id, 64);
  if (!id) return null;
  return {
    id,
    parent_id: strOrNull(o.parent_id, 64),
    name: strOrNull(o.name, 300),
    brand: strOrNull(o.brand, 32),
    sort_order: typeof o.sort_order === 'number' && Number.isFinite(o.sort_order) ? o.sort_order : null,
    depth: Math.max(0, Math.min(12, num(o.depth))),
    state: o.state === 'MISSING' ? 'MISSING' : 'ACTIVE',
    mode: oneOf(o.mode, CATEGORY_MODES, 'AUTO'),
    collection: collectionView(o.collection),
    model_count: num(o.model_count),
  };
}

export function normalizeCategoriesAnswer(raw: unknown): SupplierCategoriesAnswer {
  const o = rec(raw);
  const items = list(o.items)
    .map(normalizeCategory)
    .filter((c): c is SupplierCategoryView => c !== null);
  return { items, total: num(o.total) || items.length };
}

// ─── Requests: queries and bodies ────────────────────────────────────────────

export const MODELS_BASE = `${SUPPLIER_SYNC_BASE}/models`;
export const CATEGORIES_BASE = `${SUPPLIER_SYNC_BASE}/categories`;

export function modelsQuery(params: { state?: string; q?: string; page: number; limit?: number }): string {
  const sp = new URLSearchParams();
  if (params.state && (LEDGER_MODEL_STATES as readonly string[]).includes(params.state)) sp.set('state', params.state);
  const q = (params.q ?? '').trim().slice(0, MODELS_QUERY_MAX);
  if (q) sp.set('q', q);
  sp.set('page', String(Math.max(1, Math.floor(params.page))));
  sp.set('limit', String(params.limit ?? MODELS_PAGE_SIZE));
  return `?${sp.toString()}`;
}

export const unlockBody = (field: FieldGroup) => ({ field });

/** Body of the mapping save; a collection is sent with MAPPED only. */
export function categoryBody(mode: CategoryMode, collectionId: string | null) {
  return mode === 'MAPPED' && collectionId ? { mode, creator_category_id: collectionId } : { mode };
}

/** MAPPED needs a collection before it can be saved. */
export const categoryMappingReady = (mode: CategoryMode, collectionId: string | null): boolean =>
  mode !== 'MAPPED' || !!collectionId;

// ─── Display helpers ─────────────────────────────────────────────────────────

const STATE_BADGES: Record<LedgerModelState, string> = {
  ACTIVE: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  MISSING: 'border-amber-200 bg-amber-50 text-amber-800',
  ARCHIVED: 'border-zinc-200 bg-zinc-100 text-zinc-600',
  EXCLUDED: 'border-red-200 bg-red-50 text-red-700',
};
export const modelStateBadgeClass = (state: LedgerModelState): string => STATE_BADGES[state];

const ACTION_BADGES: Record<LastApplyAction, string> = {
  CREATE: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  UPDATE: 'border-sky-200 bg-sky-50 text-sky-700',
  UNCHANGED: 'border-zinc-200 bg-zinc-50 text-zinc-600',
  SKIP: 'border-amber-200 bg-amber-50 text-amber-800',
  ARCHIVE: 'border-zinc-200 bg-zinc-100 text-zinc-700',
  RESTORE: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  ERROR: 'border-red-200 bg-red-50 text-red-700',
};
export const actionBadgeClass = (action: LastApplyAction): string => ACTION_BADGES[action];

/** Include on an excluded model whose product the owner deleted means "import again". */
export const includeIsReimport = (model: Pick<SupplierModelView, 'excluded_reason'>): boolean => model.excluded_reason === 'product_deleted';

/** Indent of a category row in whole steps (logical padding is applied by the caller). */
export const categoryIndent = (depth: number): number => Math.max(0, Math.min(6, Math.floor(depth)));

interface CategoryNode {
  id: string;
  slug?: string;
  translations?: { locale: string; name: string }[];
  children?: CategoryNode[];
}

/** "Parent › Child" options of the platform category tree (`GET /categories`). */
export function platformCategoryOptions(nodes: unknown, locale?: string): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  const walk = (items: unknown, trail: string[], depth: number) => {
    if (!Array.isArray(items) || depth > 6) return;
    for (const raw of items.slice(0, 500)) {
      const node = rec(raw) as unknown as CategoryNode;
      const id = str(node.id, 64);
      if (!id) continue;
      const tr = list(node.translations).map(rec);
      const preferred = locale ? tr.find((x) => x.locale === locale) : undefined;
      const name = str((preferred ?? tr[0])?.name, 200).trim() || str(node.slug, 200) || id;
      const path = [...trail, name];
      out.push({ value: id, label: path.join(' › ') });
      walk(node.children, path, depth + 1);
    }
  };
  walk(nodes, [], 0);
  return out;
}
