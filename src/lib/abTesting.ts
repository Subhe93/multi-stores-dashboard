// M181: pure logic of the A/B experiments screens (authoring, owner read-only
// view, shared results). No React and no `@/` imports, so the unit tests load
// this file directly (abTesting.test.mjs).
//
// M181b: the owner of an INDEPENDENT store authors experiments alone (role
// 'owner_author', same actions as the admin). The owner of a marketplace
// store keeps the read-only view plus Stop (role 'owner').
//
// Contract: plans/namez-store-apps/M181-API-CONTRACT.md. Limits and the code
// checks come from `@multi-stores/core/ab-testing`, never from a second copy.

import {
  AB_CODE_MAX_BYTES,
  AB_MAX_PRODUCTS,
  AB_MIN_DAYS,
  AB_MIN_VISITORS_PER_VARIANT,
  abCodeWarnings,
  abUtf8Bytes,
  extractAbTargets,
  validateAbCode,
  type AbCodeWarning,
} from '@multi-stores/core/ab-testing';

// ─── Shapes ──────────────────────────────────────────────────────────────────

export const AB_STATUSES = ['DRAFT', 'RUNNING', 'PAUSED', 'ENDED'] as const;
export type AbStatus = (typeof AB_STATUSES)[number];
/** Statuses a read-only owner can see (drafts are listed for authors only). */
export const AB_OWNER_STATUSES = ['RUNNING', 'PAUSED', 'ENDED'] as const;

export type AbVariant = 'A' | 'B';
export type AbProductKind = 'product' | 'custom_product';
/**
 * - 'admin': platform admin, authors on any store.
 * - 'owner_author': owner of an independent store, authors on the own store.
 * - 'owner': owner of a marketplace store, read-only plus Stop.
 */
export type AbRole = 'admin' | 'owner_author' | 'owner';

export const AB_NAME_MAX = 120;
export const AB_NOTES_MAX = 1000;
export const AB_SPLIT_MIN = 1;
export const AB_SPLIT_MAX = 99;
export const AB_SPLIT_DEFAULT = 50;

export interface AbProductRef {
  kind: AbProductKind;
  id: string;
  title: string;
  slug: string | null;
  image_url: string | null;
  status: string;
}

export interface AbPickerProduct extends AbProductRef {
  /** Set when the product belongs to another RUNNING / PAUSED experiment. */
  busy_experiment: { id: string; name: string } | null;
}

export interface AbExperimentSummary {
  id: string;
  store_id: string;
  store_name: string;
  store_slug: string;
  name: string;
  status: AbStatus;
  split_b: number;
  goal: string;
  products_count: number;
  started_at: string | null;
  paused_at: string | null;
  ended_at: string | null;
  days_running: number;
  visitors: { A: number; B: number };
  created_at: string;
  updated_at: string;
}

export interface AbExperimentDetail extends AbExperimentSummary {
  /** Real public host (no scheme); null = platform subdomain or an older API. */
  store_public_host: string | null;
  notes: string | null;
  css: string;
  js: string;
  css_bytes: number;
  js_bytes: number;
  targets: string[];
  code_warnings: AbCodeWarning[];
  code_changed_at: string | null;
  products: AbProductRef[];
  ended_by_role: 'ADMIN' | 'CREATOR' | null;
  app: { available: boolean; enabled: boolean };
  settings: { require_consent: boolean };
  /** Answers to an author (admin, owner of an independent store) only. */
  preview_token?: string;
}

export interface AbExperimentsPage {
  items: AbExperimentSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface AbVariantTotals {
  visitors: number;
  add_to_cart: number;
  checkout_started: number;
  orders: number;
  revenue: number;
  add_to_cart_rate: number | null;
}

export type AbNotEnoughReason = 'days' | 'sample';

export type AbResultWarning =
  | { code: 'target_missing'; variant: AbVariant; count: number }
  | { code: 'js_errors'; count: number }
  | { code: 'template_changed'; at: string }
  | { code: 'code_changed'; at: string }
  | { code: 'app_off' }
  | { code: 'capped'; day: string }
  | { code: 'no_template' };

export interface AbDailyRow {
  day: string;
  variant: AbVariant;
  visitors: number;
  add_to_cart: number;
  checkout_started: number;
  orders: number;
  revenue: number;
}

export interface AbResults {
  experiment: AbExperimentSummary | null;
  currency: string;
  goal: string;
  thresholds: { min_days: number; min_visitors_per_variant: number };
  days_running: number;
  variants: { A: AbVariantTotals; B: AbVariantTotals };
  enough_data: boolean;
  not_enough_reasons: AbNotEnoughReason[];
  probability_b_beats_a: number | null;
  daily: AbDailyRow[];
  warnings: AbResultWarning[];
}

export interface AbSection {
  id: string;
  section_key: string;
  parent_id: string | null;
  sort_order: number;
  is_hidden: boolean;
}

export interface AbSectionsAnswer {
  has_template: boolean;
  published_at: string | null;
  sections: AbSection[];
}

export interface AbStoreSettings {
  store_id: string;
  /** Label of the store ('' from an API that does not send it yet). */
  store_name: string;
  store_slug: string;
  /** Real public host (no scheme); null = platform subdomain or an older API. */
  store_public_host: string | null;
  app: { available: boolean; enabled: boolean };
  settings: { require_consent: boolean };
}

/** Answer of `GET /stores/my/ab-testing/settings` (contract b.1). */
export interface AbOwnerSettings extends AbStoreSettings {
  store_type: 'INDEPENDENT' | 'MARKETPLACE';
  /** True: the owner authors experiments (independent store). */
  can_manage: boolean;
  manage_blocked_reason: 'NOT_INDEPENDENT' | null;
}

// ─── Normalizers (the API answer is never trusted blindly) ───────────────────

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const amount = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function isAbStatus(value: unknown): value is AbStatus {
  return typeof value === 'string' && (AB_STATUSES as readonly string[]).includes(value);
}

/** Split percentage of B: a whole number 1..99, anything else is the default. */
export function normalizeSplit(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= AB_SPLIT_MIN && value <= AB_SPLIT_MAX
    ? value
    : AB_SPLIT_DEFAULT;
}

export function normalizeProductRef(raw: unknown): AbProductRef | null {
  if (!isRec(raw) || typeof raw.id !== 'string' || !raw.id) return null;
  return {
    kind: raw.kind === 'custom_product' ? 'custom_product' : 'product',
    id: raw.id,
    title: str(raw.title),
    slug: strOrNull(raw.slug),
    image_url: strOrNull(raw.image_url),
    status: str(raw.status),
  };
}

export function normalizePickerProducts(raw: unknown): AbPickerProduct[] {
  const items = isRec(raw) ? list(raw.items) : [];
  const out: AbPickerProduct[] = [];
  for (const item of items) {
    const ref = normalizeProductRef(item);
    if (!ref) continue;
    const busy = isRec(item) && isRec(item.busy_experiment) && typeof item.busy_experiment.id === 'string'
      ? { id: item.busy_experiment.id, name: str(item.busy_experiment.name) }
      : null;
    out.push({ ...ref, busy_experiment: busy });
  }
  return out;
}

export function normalizeExperimentSummary(raw: unknown): AbExperimentSummary | null {
  if (!isRec(raw) || typeof raw.id !== 'string' || !raw.id || !isAbStatus(raw.status)) return null;
  const visitors = isRec(raw.visitors) ? raw.visitors : {};
  return {
    id: raw.id,
    store_id: str(raw.store_id),
    store_name: str(raw.store_name),
    store_slug: str(raw.store_slug),
    name: str(raw.name),
    status: raw.status,
    split_b: normalizeSplit(raw.split_b),
    goal: str(raw.goal, 'add_to_cart'),
    products_count: count(raw.products_count),
    started_at: strOrNull(raw.started_at),
    paused_at: strOrNull(raw.paused_at),
    ended_at: strOrNull(raw.ended_at),
    days_running: count(raw.days_running),
    visitors: { A: count(visitors.A), B: count(visitors.B) },
    created_at: str(raw.created_at),
    updated_at: str(raw.updated_at),
  };
}

const CODE_WARNINGS: readonly AbCodeWarning[] = ['price_reference', 'no_targets', 'js_used'];

export function normalizeExperimentDetail(raw: unknown): AbExperimentDetail | null {
  const summary = normalizeExperimentSummary(raw);
  if (!summary || !isRec(raw)) return null;
  const css = str(raw.css);
  const js = str(raw.js);
  const app = isRec(raw.app) ? raw.app : {};
  const settings = isRec(raw.settings) ? raw.settings : {};
  const products = list(raw.products).map(normalizeProductRef).filter((p): p is AbProductRef => p !== null);
  const detail: AbExperimentDetail = {
    ...summary,
    products_count: products.length || summary.products_count,
    store_public_host: strOrNull(raw.store_public_host),
    notes: strOrNull(raw.notes),
    css,
    js,
    css_bytes: typeof raw.css_bytes === 'number' ? count(raw.css_bytes) : abUtf8Bytes(css),
    js_bytes: typeof raw.js_bytes === 'number' ? count(raw.js_bytes) : abUtf8Bytes(js),
    targets: list(raw.targets).filter((t): t is string => typeof t === 'string'),
    code_warnings: list(raw.code_warnings).filter((w): w is AbCodeWarning => CODE_WARNINGS.includes(w as AbCodeWarning)),
    code_changed_at: strOrNull(raw.code_changed_at),
    products,
    ended_by_role: raw.ended_by_role === 'ADMIN' || raw.ended_by_role === 'CREATOR' ? raw.ended_by_role : null,
    app: { available: app.available === true, enabled: app.enabled === true },
    settings: { require_consent: settings.require_consent === true },
  };
  // The key stays absent when the API did not send it (owner answers).
  if (typeof raw.preview_token === 'string' && raw.preview_token) detail.preview_token = raw.preview_token;
  return detail;
}

export function normalizeExperimentsPage(raw: unknown): AbExperimentsPage {
  const rec = isRec(raw) ? raw : {};
  const items = list(rec.items).map(normalizeExperimentSummary).filter((e): e is AbExperimentSummary => e !== null);
  return {
    items,
    total: Math.max(count(rec.total), items.length),
    page: Math.max(1, count(rec.page)),
    limit: count(rec.limit) || 20,
  };
}

function normalizeTotals(raw: unknown): AbVariantTotals {
  const rec = isRec(raw) ? raw : {};
  const visitors = count(rec.visitors);
  const rate = typeof rec.add_to_cart_rate === 'number' && Number.isFinite(rec.add_to_cart_rate) && visitors > 0
    ? Math.min(1, Math.max(0, rec.add_to_cart_rate))
    : null;
  return {
    visitors,
    add_to_cart: count(rec.add_to_cart),
    checkout_started: count(rec.checkout_started),
    orders: count(rec.orders),
    revenue: amount(rec.revenue),
    add_to_cart_rate: rate,
  };
}

const variantOf = (v: unknown): AbVariant | null => (v === 'A' || v === 'B' ? v : null);

function normalizeWarning(raw: unknown): AbResultWarning | null {
  if (!isRec(raw)) return null;
  switch (raw.code) {
    case 'target_missing': {
      const variant = variantOf(raw.variant);
      return variant ? { code: 'target_missing', variant, count: count(raw.count) } : null;
    }
    case 'js_errors':
      return { code: 'js_errors', count: count(raw.count) };
    case 'template_changed':
      return { code: 'template_changed', at: str(raw.at) };
    case 'code_changed':
      return { code: 'code_changed', at: str(raw.at) };
    case 'app_off':
      return { code: 'app_off' };
    case 'capped':
      return { code: 'capped', day: str(raw.day) };
    case 'no_template':
      return { code: 'no_template' };
    default:
      // A warning code this dashboard does not know is dropped, not shown raw.
      return null;
  }
}

/**
 * Results answer. The verdict fields are taken from the API as they are, with
 * one safety rule: a probability is kept only together with `enough_data`
 * (the UI must never show a probability on a thin sample).
 */
export function normalizeResults(raw: unknown): AbResults | null {
  if (!isRec(raw) || !isRec(raw.variants)) return null;
  const thresholds = isRec(raw.thresholds) ? raw.thresholds : {};
  const enough = raw.enough_data === true;
  const probability = typeof raw.probability_b_beats_a === 'number' && Number.isFinite(raw.probability_b_beats_a)
    ? Math.min(1, Math.max(0, raw.probability_b_beats_a))
    : null;
  const reasons = list(raw.not_enough_reasons).filter((r): r is AbNotEnoughReason => r === 'days' || r === 'sample');
  const daily: AbDailyRow[] = [];
  for (const row of list(raw.daily)) {
    if (!isRec(row)) continue;
    const variant = variantOf(row.variant);
    if (!variant || typeof row.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.day)) continue;
    daily.push({
      day: row.day,
      variant,
      visitors: count(row.visitors),
      add_to_cart: count(row.add_to_cart),
      checkout_started: count(row.checkout_started),
      orders: count(row.orders),
      revenue: amount(row.revenue),
    });
  }
  return {
    experiment: normalizeExperimentSummary(raw.experiment),
    currency: str(raw.currency),
    goal: str(raw.goal, 'add_to_cart'),
    thresholds: {
      min_days: count(thresholds.min_days) || AB_MIN_DAYS,
      min_visitors_per_variant: count(thresholds.min_visitors_per_variant) || AB_MIN_VISITORS_PER_VARIANT,
    },
    days_running: count(raw.days_running),
    variants: { A: normalizeTotals(raw.variants.A), B: normalizeTotals(raw.variants.B) },
    enough_data: enough,
    // "Not enough" always names a reason, so the page never shows an empty state line.
    not_enough_reasons: enough ? [] : reasons.length ? reasons : ['days', 'sample'],
    probability_b_beats_a: enough ? probability : null,
    daily,
    warnings: list(raw.warnings).map(normalizeWarning).filter((w): w is AbResultWarning => w !== null),
  };
}

export function normalizeSections(raw: unknown): AbSectionsAnswer {
  const rec = isRec(raw) ? raw : {};
  const sections: AbSection[] = [];
  for (const item of list(rec.sections)) {
    if (!isRec(item) || typeof item.id !== 'string' || !item.id) continue;
    sections.push({
      id: item.id,
      section_key: str(item.section_key),
      parent_id: strOrNull(item.parent_id),
      sort_order: typeof item.sort_order === 'number' && Number.isFinite(item.sort_order) ? item.sort_order : 0,
      is_hidden: item.is_hidden === true,
    });
  }
  return { has_template: rec.has_template === true, published_at: strOrNull(rec.published_at), sections };
}

export function normalizeStoreSettings(raw: unknown): AbStoreSettings | null {
  if (!isRec(raw)) return null;
  const app = isRec(raw.app) ? raw.app : {};
  const settings = isRec(raw.settings) ? raw.settings : {};
  return {
    store_id: str(raw.store_id),
    store_name: str(raw.store_name),
    store_slug: str(raw.store_slug),
    store_public_host: strOrNull(raw.store_public_host),
    app: { available: app.available === true, enabled: app.enabled === true },
    settings: { require_consent: settings.require_consent === true },
  };
}

/**
 * Owner settings. Authoring is offered only on an explicit `can_manage: true`
 * of an INDEPENDENT store: anything else is the read-only view.
 */
export function normalizeOwnerSettings(raw: unknown): AbOwnerSettings | null {
  const base = normalizeStoreSettings(raw);
  if (!base || !isRec(raw)) return null;
  const independent = raw.store_type === 'INDEPENDENT';
  const canManage = independent && raw.can_manage === true;
  return {
    ...base,
    store_type: independent ? 'INDEPENDENT' : 'MARKETPLACE',
    can_manage: canManage,
    manage_blocked_reason: canManage ? null : 'NOT_INDEPENDENT',
  };
}

/** Role of a store owner on the experiments screens. */
export function abOwnerRole(settings: Pick<AbOwnerSettings, 'can_manage'> | null | undefined): 'owner_author' | 'owner' {
  return settings?.can_manage === true ? 'owner_author' : 'owner';
}

/** Statuses offered in the status filter of the list. */
export function abListStatuses(role: AbRole): readonly AbStatus[] {
  return role === 'owner' ? AB_OWNER_STATUSES : AB_STATUSES;
}

/**
 * New experiment: the picker option of a store the form did not pick itself
 * (preselected from the list filter), built from its settings answer.
 * `keep` is false when the app is not available for the store: the form
 * then clears the preselection instead of failing at the first save.
 */
export function abPreselectedStore(settings: AbStoreSettings): {
  option: { store_id: string; store_name: string; store_slug: string; available: boolean; enabled: boolean };
  keep: boolean;
} {
  return {
    option: {
      store_id: settings.store_id,
      store_name: settings.store_name,
      store_slug: settings.store_slug,
      available: settings.app.available,
      enabled: settings.app.enabled,
    },
    keep: settings.app.available,
  };
}

/**
 * Whether a status action saves the pending edits first. Starting and
 * resuming put what is on screen in front of visitors, so they do. Pausing
 * and ending must work at once, also while an edit on screen is invalid
 * (an unsaved forbidden token must never keep a running experiment live).
 */
export function abTransitionSavesFirst(action: 'start' | 'pause' | 'resume' | 'end'): boolean {
  return action === 'start' || action === 'resume';
}

// ─── Status rules ────────────────────────────────────────────────────────────

export type AbAction = 'save' | 'start' | 'pause' | 'resume' | 'end' | 'duplicate' | 'delete' | 'regenerate_preview';

const AUTHOR_ACTIONS: Record<AbStatus, readonly AbAction[]> = {
  DRAFT: ['save', 'start', 'duplicate', 'delete', 'regenerate_preview'],
  RUNNING: ['save', 'pause', 'end', 'duplicate', 'regenerate_preview'],
  PAUSED: ['save', 'resume', 'end', 'duplicate', 'regenerate_preview'],
  ENDED: ['duplicate'],
};

/**
 * Actions offered for an experiment. An author (the admin, or the owner of an
 * independent store) follows the status machine. The owner of a marketplace
 * store has exactly one, and only while there is something to stop: `end`.
 */
export function abAllowedActions(status: AbStatus, role: AbRole): readonly AbAction[] {
  if (role === 'owner') return status === 'RUNNING' || status === 'PAUSED' ? ['end'] : [];
  return AUTHOR_ACTIONS[status];
}


export function abCan(status: AbStatus, role: AbRole, action: AbAction): boolean {
  return abAllowedActions(status, role).includes(action);
}

export type AbField = 'name' | 'notes' | 'split_b' | 'css' | 'js' | 'products';

/** Fields an author may change in a status (contract 1.4). */
export function abEditableFields(status: AbStatus): readonly AbField[] {
  if (status === 'ENDED') return [];
  if (status === 'RUNNING') return ['name', 'notes'];
  return ['name', 'notes', 'split_b', 'css', 'js', 'products'];
}

export function abFieldEditable(status: AbStatus, field: AbField): boolean {
  return abEditableFields(status).includes(field);
}

/** An experiment that still occupies its products (shown as "active"). */
export function abIsActive(status: AbStatus): boolean {
  return status === 'RUNNING' || status === 'PAUSED';
}

// ─── Form ────────────────────────────────────────────────────────────────────

export interface AbFormValues {
  name: string;
  notes: string;
  split_b: number;
  css: string;
  js: string;
  products: Array<{ kind: AbProductKind; id: string }>;
}

export function abFormFromDetail(detail: AbExperimentDetail): AbFormValues {
  return {
    name: detail.name,
    notes: detail.notes ?? '',
    split_b: detail.split_b,
    css: detail.css,
    js: detail.js,
    products: detail.products.map((p) => ({ kind: p.kind, id: p.id })),
  };
}

export const AB_EMPTY_FORM: AbFormValues = { name: '', notes: '', split_b: AB_SPLIT_DEFAULT, css: '', js: '', products: [] };

export type AbFormProblem =
  | { field: 'name'; code: 'AB_NAME_INVALID' }
  | { field: 'notes'; code: 'AB_NOTES_TOO_LONG' }
  | { field: 'split_b'; code: 'AB_SPLIT_INVALID' }
  | { field: 'products'; code: 'AB_TOO_MANY_PRODUCTS' }
  | { field: 'css' | 'js'; code: 'AB_CODE_TOO_LARGE' | 'AB_CSS_FORBIDDEN' | 'AB_JS_FORBIDDEN' };

/**
 * First problem of the form, with the same code the API would answer, so the
 * message and the field to jump to are the same before and after the request.
 */
export function abFormProblem(values: AbFormValues): AbFormProblem | null {
  const name = values.name.trim();
  if (name.length < 1 || name.length > AB_NAME_MAX) return { field: 'name', code: 'AB_NAME_INVALID' };
  if (values.notes.length > AB_NOTES_MAX) return { field: 'notes', code: 'AB_NOTES_TOO_LONG' };
  if (!Number.isInteger(values.split_b) || values.split_b < AB_SPLIT_MIN || values.split_b > AB_SPLIT_MAX) {
    return { field: 'split_b', code: 'AB_SPLIT_INVALID' };
  }
  if (values.products.length > AB_MAX_PRODUCTS) return { field: 'products', code: 'AB_TOO_MANY_PRODUCTS' };
  const check = validateAbCode(values.css, values.js);
  if (!check.ok) return { field: check.field, code: check.code };
  return null;
}

const sameProducts = (a: AbFormValues['products'], b: AbFormValues['products']) =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id && p.kind === b[i].kind);

/**
 * Body of the PATCH: only the fields that really changed. A RUNNING experiment
 * therefore never sends its locked code fields, and an untouched form sends
 * nothing (`null`).
 */
export function abPatchBody(saved: AbFormValues, next: AbFormValues): Partial<AbFormValues> & { notes?: string | null } | null {
  const body: Record<string, unknown> = {};
  if (next.name.trim() !== saved.name.trim()) body.name = next.name.trim();
  if (next.notes !== saved.notes) body.notes = next.notes.trim() === '' ? null : next.notes;
  if (next.split_b !== saved.split_b) body.split_b = next.split_b;
  if (next.css !== saved.css) body.css = next.css;
  if (next.js !== saved.js) body.js = next.js;
  if (!sameProducts(saved.products, next.products)) body.products = next.products;
  return Object.keys(body).length ? (body as Partial<AbFormValues>) : null;
}

export function abFormDirty(saved: AbFormValues, next: AbFormValues): boolean {
  return abPatchBody(saved, next) !== null;
}

/** Why "Start" cannot work yet, checked before the request (same codes as the API). */
export function abStartBlocker(
  values: Pick<AbFormValues, 'css' | 'js' | 'products'>,
  app: { available: boolean; enabled: boolean },
): 'AB_NO_PRODUCTS' | 'AB_NO_CODE' | 'AB_APP_NOT_ENABLED' | null {
  if (values.products.length === 0) return 'AB_NO_PRODUCTS';
  if (values.css.trim() === '' && values.js.trim() === '') return 'AB_NO_CODE';
  if (!app.available || !app.enabled) return 'AB_APP_NOT_ENABLED';
  return null;
}

// ─── Step-up (owner authoring, contract b.2) ─────────────────────────────────

/** Password (and 2FA code) sent again with a protected owner request. */
export interface AbStepUpCredentials {
  current_password: string;
  totp_code?: string;
}

/**
 * The API asks for the password: the same request is repeated with the
 * credentials. Only this code opens the prompt; a wrong password or code is
 * answered inside the prompt, any other error belongs to the form.
 */
export function abStepUpRequired(err: unknown): boolean {
  return isRec(err) && err.code === 'REAUTH_REQUIRED';
}

/** Body fields of the step-up; nothing is added without a password. */
export function abStepUpBody(credentials?: AbStepUpCredentials | null): { current_password?: string; totp_code?: string } {
  if (!credentials?.current_password) return {};
  return {
    current_password: credentials.current_password,
    ...(credentials.totp_code ? { totp_code: credentials.totp_code } : {}),
  };
}

// ─── Code boxes ──────────────────────────────────────────────────────────────

export interface AbCodeBoxState {
  bytes: number;
  max: number;
  over: boolean;
  /** Close to the limit (90 %): the counter turns amber. */
  near: boolean;
}

/** Byte counter of one code box (UTF-8 bytes, the unit of the API limit). */
export function abCodeBoxState(text: string): AbCodeBoxState {
  const bytes = abUtf8Bytes(text);
  return { bytes, max: AB_CODE_MAX_BYTES, over: bytes > AB_CODE_MAX_BYTES, near: bytes > AB_CODE_MAX_BYTES * 0.9 };
}

/**
 * Live remarks on the code while typing. Empty boxes have no remarks (an
 * empty draft should not warn about "no targets").
 */
export function abLiveCodeWarnings(css: string, js: string): AbCodeWarning[] {
  if (css.trim() === '' && js.trim() === '') return [];
  return abCodeWarnings(css, js, extractAbTargets(css, js));
}

/** The displayed price must never be changed by experiment code. */
export function abReferencesPrice(css: string, js: string): boolean {
  return abLiveCodeWarnings(css, js).includes('price_reference');
}

// ─── Ready snippets ──────────────────────────────────────────────────────────

export type AbSnippetKind = 'hide' | 'recolor' | 'text' | 'move_top' | 'move_before';

export interface AbSnippetDefinition {
  kind: AbSnippetKind;
  box: 'css' | 'js';
  /** Needs a picked section (`SECTION`). */
  needsSection: boolean;
  /** Needs a second section (`OTHER`). */
  needsOther: boolean;
  template: string;
}

/** Section key of the price block: never offered as a snippet target. */
export const AB_PRICE_SECTION_KEY = 'product-price';

// `SECTION` / `OTHER` are replaced by the picked section ids. The hooks are
// the stable `data-section-id` / `data-section-key` attributes the storefront
// SectionRenderer puts on every section wrapper.
export const AB_SNIPPETS: readonly AbSnippetDefinition[] = [
  { kind: 'hide', box: 'css', needsSection: true, needsOther: false, template: '[data-section-id="SECTION"]{display:none!important}' },
  {
    kind: 'recolor',
    box: 'css',
    needsSection: false,
    needsOther: false,
    template: '[data-section-key="product-buy"],[data-section-key="add-to-cart"]{--theme-colors-primary:#E11D48;--theme-colors-primaryContrast:#ffffff}',
  },
  { kind: 'text', box: 'js', needsSection: true, needsOther: false, template: `ab.setText('[data-section-id="SECTION"] h2', 'New text');` },
  {
    kind: 'move_top',
    box: 'css',
    needsSection: true,
    needsOther: false,
    template: ':has(>[data-section-id="SECTION"]){display:flex;flex-direction:column}[data-section-id="SECTION"]{order:-1}',
  },
  {
    kind: 'move_before',
    box: 'js',
    needsSection: true,
    needsOther: true,
    template: `ab.moveBefore('[data-section-id="SECTION"]', '[data-section-id="OTHER"]');`,
  },
];

export function abSnippet(kind: AbSnippetKind): AbSnippetDefinition {
  const found = AB_SNIPPETS.find((s) => s.kind === kind);
  if (!found) throw new Error(`Unknown snippet: ${kind}`);
  return found;
}

/** Section ids are uuids; anything else could break out of the selector string. */
const SAFE_SECTION_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Text of a snippet for the picked sections, or null while a section it needs
 * is not picked (or is not a plain id).
 */
export function buildAbSnippet(kind: AbSnippetKind, picked: { section?: string | null; other?: string | null } = {}): string | null {
  const def = abSnippet(kind);
  const section = picked.section ?? '';
  const other = picked.other ?? '';
  if (def.needsSection && !SAFE_SECTION_ID.test(section)) return null;
  if (def.needsOther && (!SAFE_SECTION_ID.test(other) || other === section)) return null;
  return def.template.replaceAll('SECTION', section).replaceAll('OTHER', other);
}

/** Sections a snippet may target: the price block is left out on purpose. */
export function abSnippetSections(sections: readonly AbSection[]): AbSection[] {
  return sections.filter((s) => s.section_key !== AB_PRICE_SECTION_KEY);
}

/**
 * Inserts a snippet at the cursor (replacing the selection) on a line of its
 * own. Returns the new text and where the cursor goes (after the snippet).
 */
export function insertAbSnippet(text: string, snippet: string, start?: number | null, end?: number | null): { text: string; cursor: number } {
  const from = Math.min(Math.max(0, start ?? text.length), text.length);
  const to = Math.min(Math.max(from, end ?? from), text.length);
  const before = text.slice(0, from);
  const after = text.slice(to);
  const lead = before === '' || before.endsWith('\n') ? '' : '\n';
  const tail = after === '' || after.startsWith('\n') ? '' : '\n';
  const inserted = `${lead}${snippet}${tail}`;
  return { text: `${before}${inserted}${after}`, cursor: before.length + lead.length + snippet.length };
}

// ─── Preview link ────────────────────────────────────────────────────────────

/** Platform subdomain origin of a store: `<slug>.<web host>` (admin side). */
export function abStoreOrigin(webOrigin: string, storeSlug: string): string | null {
  if (!storeSlug) return null;
  try {
    const u = new URL(webOrigin);
    return `${u.protocol}//${storeSlug}.${u.host}`;
  } catch {
    return null;
  }
}

/**
 * Origin the preview link is built on: the store's real public host when the
 * API sent one (same host the campaign link uses), else the platform subdomain.
 */
export function abPreviewOrigin(webOrigin: string, storeSlug: string, publicHost: string | null | undefined): string | null {
  const host = (publicHost ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) return `https://${host.toLowerCase()}`;
  return abStoreOrigin(webOrigin, storeSlug);
}

/**
 * Private preview link of one product: forces variant B and is never counted.
 * Null when a part is missing (no token for the owner, product without slug).
 */
export function abPreviewUrl(origin: string | null, productSlug: string | null | undefined, token: string | null | undefined): string | null {
  if (!origin || !productSlug || !token || !/^[0-9a-f]{64}$/i.test(token)) return null;
  return `${origin.replace(/\/+$/, '')}/products/${encodeURIComponent(productSlug)}?ab_preview=${token}`;
}

// ─── Results ─────────────────────────────────────────────────────────────────

export interface AbProgress {
  value: number;
  target: number;
  /** 0..100, whole number, capped. */
  percent: number;
  done: boolean;
}

function progress(value: number, target: number): AbProgress {
  const safeTarget = Math.max(1, target);
  return { value, target: safeTarget, percent: Math.min(100, Math.floor((value / safeTarget) * 100)), done: value >= safeTarget };
}

/** Progress towards the two thresholds: days, and visitors of each variant. */
export function abSampleProgress(results: Pick<AbResults, 'days_running' | 'thresholds' | 'variants'>): {
  days: AbProgress;
  A: AbProgress;
  B: AbProgress;
} {
  return {
    days: progress(results.days_running, results.thresholds.min_days),
    A: progress(results.variants.A.visitors, results.thresholds.min_visitors_per_variant),
    B: progress(results.variants.B.visitors, results.thresholds.min_visitors_per_variant),
  };
}

export type AbVerdict =
  | { kind: 'not_enough'; reasons: AbNotEnoughReason[] }
  /** `percent`: probability that B is better than A on add to cart, 0..100. */
  | { kind: 'probability'; percent: number };

/**
 * State line of the results page. A probability is shown only when the API
 * says there is enough data AND sent one; there is never a "winner".
 */
export function abVerdict(results: Pick<AbResults, 'enough_data' | 'not_enough_reasons' | 'probability_b_beats_a'>): AbVerdict {
  if (results.enough_data && results.probability_b_beats_a !== null) {
    return { kind: 'probability', percent: Math.round(results.probability_b_beats_a * 1000) / 10 };
  }
  const reasons = results.not_enough_reasons.length ? results.not_enough_reasons : (['days', 'sample'] as AbNotEnoughReason[]);
  return { kind: 'not_enough', reasons };
}

/** `0.1234` -> `12.34`; null stays null (no visitors: shown as a dash). */
export function abRatePercent(rate: number | null): number | null {
  return rate === null ? null : Math.round(rate * 10000) / 100;
}

export interface AbDailyPair {
  day: string;
  A: Omit<AbDailyRow, 'day' | 'variant'>;
  B: Omit<AbDailyRow, 'day' | 'variant'>;
}

const EMPTY_DAY = { visitors: 0, add_to_cart: 0, checkout_started: 0, orders: 0, revenue: 0 };

/** One row per day with both variants side by side, newest day first. */
export function abDailyPairs(daily: readonly AbDailyRow[]): AbDailyPair[] {
  const byDay = new Map<string, AbDailyPair>();
  for (const row of daily) {
    const pair = byDay.get(row.day) ?? { day: row.day, A: { ...EMPTY_DAY }, B: { ...EMPTY_DAY } };
    pair[row.variant] = {
      visitors: row.visitors,
      add_to_cart: row.add_to_cart,
      checkout_started: row.checkout_started,
      orders: row.orders,
      revenue: row.revenue,
    };
    byDay.set(row.day, pair);
  }
  return [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/** Message key (under `abTesting.results.warnings`) and severity of a warning. */
export function abWarningTone(warning: AbResultWarning): 'danger' | 'warn' | 'info' {
  switch (warning.code) {
    case 'target_missing':
    case 'js_errors':
    case 'app_off':
      return 'danger';
    case 'template_changed':
    case 'code_changed':
    case 'capped':
      return 'warn';
    default:
      return 'info';
  }
}

// ─── Friendly errors ─────────────────────────────────────────────────────────

/** Every code of the contract (section 5); each has a text under `errors.<code>`. */
export const AB_ERROR_CODES = [
  'AB_EXPERIMENT_NOT_FOUND',
  'AB_INVALID_TRANSITION',
  'AB_STATUS_FORBIDS_EDIT',
  'AB_NO_PRODUCTS',
  'AB_NO_CODE',
  'AB_APP_NOT_ENABLED',
  'AB_PRODUCT_BUSY',
  'AB_PRODUCT_INVALID',
  'AB_CODE_TOO_LARGE',
  'AB_CSS_FORBIDDEN',
  'AB_JS_FORBIDDEN',
  'AB_NAME_INVALID',
  'AB_NOTES_TOO_LONG',
  'AB_SPLIT_INVALID',
  'AB_TOO_MANY_PRODUCTS',
  'AB_OWNER_INDEPENDENT_ONLY',
  'STORE_APP_SETTINGS_ADMIN_ONLY',
] as const;

export type AbErrorCode = (typeof AB_ERROR_CODES)[number];

/** Form field an API error points at, so the form can scroll to it. */
export function abErrorField(code: string | undefined, payload?: Record<string, unknown>): AbField | null {
  switch (code) {
    case 'AB_NAME_INVALID':
      return 'name';
    case 'AB_NOTES_TOO_LONG':
      return 'notes';
    case 'AB_SPLIT_INVALID':
      return 'split_b';
    case 'AB_NO_PRODUCTS':
    case 'AB_PRODUCT_BUSY':
    case 'AB_PRODUCT_INVALID':
    case 'AB_TOO_MANY_PRODUCTS':
      return 'products';
    case 'AB_CSS_FORBIDDEN':
      return 'css';
    case 'AB_JS_FORBIDDEN':
      return 'js';
    case 'AB_NO_CODE':
      return 'css';
    case 'AB_CODE_TOO_LARGE':
      return payload?.field === 'js' ? 'js' : 'css';
    case 'AB_STATUS_FORBIDS_EDIT': {
      const field = payload?.field;
      return field === 'name' || field === 'notes' || field === 'split_b' || field === 'css' || field === 'js' || field === 'products'
        ? field
        : null;
    }
    default:
      return null;
  }
}

/**
 * A more specific message for errors that carry details: the key under
 * `abTesting.errorDetail` and its values. Null: use the plain `errors.<code>`.
 */
export function abErrorDetail(
  code: string | undefined,
  payload?: Record<string, unknown>,
): { key: 'productBusy' | 'codeTooLargeCss' | 'codeTooLargeJs'; values: Record<string, string | number> } | null {
  if (code === 'AB_PRODUCT_BUSY' && typeof payload?.experiment_name === 'string' && payload.experiment_name.trim()) {
    return { key: 'productBusy', values: { name: payload.experiment_name.trim() } };
  }
  if (code === 'AB_CODE_TOO_LARGE' && (payload?.field === 'css' || payload?.field === 'js')) {
    const max = typeof payload.max === 'number' && payload.max > 0 ? payload.max : AB_CODE_MAX_BYTES;
    return { key: payload.field === 'css' ? 'codeTooLargeCss' : 'codeTooLargeJs', values: { max } };
  }
  return null;
}

// ─── List query ──────────────────────────────────────────────────────────────

export function abListQuery(params: { store_id?: string; status?: string; search?: string; page?: number; limit?: number }): string {
  const sp = new URLSearchParams();
  if (params.store_id) sp.set('store_id', params.store_id);
  if (params.status && isAbStatus(params.status)) sp.set('status', params.status);
  const search = (params.search ?? '').trim().slice(0, 100);
  if (search) sp.set('search', search);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(Math.min(100, Math.max(1, params.limit))));
  const s = sp.toString();
  return s ? `?${s}` : '';
}
