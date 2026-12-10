// Pure helpers of the phase 4, 5 and 8 (a) screens of the supplier catalog app:
// schedules and stock freshness, the failure mail and call limit, the media
// settings with the owner's permission record, and the Swedish source text
// setting.
//
// Mirrors the API contract of `supplier-sync/schedule/schedule.types.ts`,
// `stock/stock.types.ts`, `media/media.types.ts`, `translate/translate.types.ts`
// and the DTOs in `dto/schedule.dto.ts`, `dto/media.dto.ts`,
// `dto/translation.dto.ts`. Every answer goes through a reader that copies
// named fields only, bounds every text and falls back to a default, so an
// answer of a slightly different shape still renders. No answer here carries
// a cost, a price, a credential or a token and no shape below has a field for
// one.
//
// No React and no request here (the requests are in supplierSyncOps.api.ts),
// so `node --test` can load this file.

import { SUPPLIER_SYNC_BASE, opsStatsOf } from './supplierSync.ts';
import { IMAGE_PILOT_MAX_MODELS, parseModelCodes } from './supplierSyncApply.ts';

export const SCHEDULE_BASE = `${SUPPLIER_SYNC_BASE}/schedule`;
export const STOCK_SUMMARY_PATH = `${SUPPLIER_SYNC_BASE}/stock/summary`;
export const MEDIA_BASE = `${SUPPLIER_SYNC_BASE}/media`;
export const TRANSLATION_BASE = `${SUPPLIER_SYNC_BASE}/translation`;

// ─── Small readers ───────────────────────────────────────────────────────────

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const rec = (v: unknown): Rec => (isRecord(v) ? v : {});
const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');
const strOrNull = (v: unknown, max = 200): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null);
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : fallback;

/** A whole number inside [min, max] from a form text; null otherwise. */
export function parseIntIn(text: string, min: number, max: number): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,9}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= min && n <= max ? n : null;
}

// ─── Run kinds and stages the new phases add ─────────────────────────────────

/** Kinds of run besides the import and the price run. */
export const OPS_RUN_KINDS = ['CATALOG', 'STOCK', 'MEDIA'] as const;
export type OpsRunKind = (typeof OPS_RUN_KINDS)[number];
export const isOpsRunKind = (v: unknown): v is OpsRunKind => typeof v === 'string' && (OPS_RUN_KINDS as readonly string[]).includes(v);

// ─── Codes ───────────────────────────────────────────────────────────────────

/** Refusals of the schedule, stock, media and text routes (sentences under `errors.<CODE>`). */
export const OPS_ERROR_CODES = [
  'SUPPLIER_DAILY_BUDGET',
  'SUPPLIER_ON_HOLD',
  'SUPPLIER_STOCK_DRY_RUN_REQUIRED',
  'SUPPLIER_SCHEDULE_NOT_READY',
  'SUPPLIER_SCHEDULE_KIND_INVALID',
  'SUPPLIER_SCHEDULE_SETTINGS_INVALID',
  'SUPPLIER_MEDIA_MODE_OFF',
  'SUPPLIER_MEDIA_PERMISSION_REQUIRED',
  'SUPPLIER_MEDIA_HOSTS_UNVERIFIED',
  'SUPPLIER_MEDIA_STORAGE_LOCAL',
  'SUPPLIER_MEDIA_DRY_RUN_REQUIRED',
  'SUPPLIER_MEDIA_NOTHING_IMPORTED',
  'SUPPLIER_MEDIA_SETTINGS_INVALID',
  'SUPPLIER_MEDIA_CONFIRMATION_REQUIRED',
  'SUPPLIER_TRANSLATION_LANG_INVALID',
] as const;

/** Issue kinds of a stock run (labels under `supplierSync.issueCode`). */
export const STOCK_ISSUE_CODES = [
  'STOCK_NEGATIVE',
  'STOCK_UNPARSED',
  'STOCK_DUPLICATE_ROW',
  'STOCK_CAPPED',
  'STOCK_INCOMING_FAR',
  'STOCK_TRACKING_OFF',
  'STOCK_ANSWER_EMPTY',
  'STOCK_ANSWER_SHORT',
  'STOCK_MATCH_LOW',
  'STOCK_ZERO_SHARE',
] as const;

/** Issue kinds of a media run. */
export const MEDIA_ISSUE_CODES = [
  'MEDIA_URL_REFUSED',
  'MEDIA_REDIRECT',
  'MEDIA_PRIVATE_ADDRESS',
  'MEDIA_TOO_LARGE',
  'MEDIA_TOO_SMALL',
  'MEDIA_TYPE',
  'MEDIA_DECODE_FAILED',
  'MEDIA_POISON',
  'MEDIA_SOURCE_GONE',
  'MEDIA_FETCH_FAILED',
  'MEDIA_FAILURE_STREAK',
  'MEDIA_RATE_LIMITED',
  'MEDIA_QUOTA',
  'MEDIA_BUDGET_REACHED',
  'MEDIA_LOST',
  'MEDIA_MODEL_CAPPED',
  'COLOR_IMAGE_VARIES',
  'COLOR_VALUE_UNMAPPED',
  'MEDIA_LOCKED',
  'MEDIA_OWNER_REMOVED',
  'GUARD_MEDIA_REMOVAL',
  'MEDIA_DELETE_DENIED',
] as const;

/** Issue kinds of the supplier text (phase 8 branch (a)) and the import's text overlay. */
export const TEXT_ISSUE_CODES = ['TEXT_NOT_TARGET', 'TERM_NAME_VARIES', 'TERM_MISSING', 'TRANSLATION_PENDING', 'TEXT_UNTRANSLATED'] as const;

/** Every issue kind the three phases add, plus the one the connector reports for an assumed currency. */
export const OPS_ISSUE_CODES = [...STOCK_ISSUE_CODES, ...MEDIA_ISSUE_CODES, ...TEXT_ISSUE_CODES] as const;

/**
 * Codes a failed run can store as its error although they are issue labels:
 * a guard that stopped a stock or media run, a media streak or quota stop.
 */
export const OPS_RUN_ERROR_ISSUE_CODES = [
  'STOCK_ANSWER_EMPTY',
  'STOCK_ANSWER_SHORT',
  'STOCK_MATCH_LOW',
  'STOCK_ZERO_SHARE',
  'MEDIA_FAILURE_STREAK',
  'MEDIA_RATE_LIMITED',
  'GUARD_MEDIA_REMOVAL',
  'MEDIA_QUOTA',
] as const;

export const isOpsRunErrorCode = (code: unknown): boolean =>
  typeof code === 'string' && (OPS_RUN_ERROR_ISSUE_CODES as readonly string[]).includes(code);

// ─── Schedules ───────────────────────────────────────────────────────────────

export const SCHEDULE_KINDS = ['CATALOG', 'STOCK'] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

export const CATALOG_PUBLISH_MODES = ['never', 'when_ready'] as const;
export type CatalogPublishMode = (typeof CATALOG_PUBLISH_MODES)[number];

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const DEFAULT_TIMEZONE = 'Europe/Stockholm';

export const CATALOG_TIME_EARLIEST = '00:00';
export const CATALOG_TIME_LATEST = '05:30';
export const CATALOG_TIME_DEFAULT = '02:30';
export const CATALOG_JITTER_DEFAULT = 45;
export const JITTER_MIN = 0;
export const JITTER_MAX = 120;
export const STOCK_INTERVAL_DEFAULT = 48;
export const STOCK_INTERVAL_MIN = 6;
export const STOCK_INTERVAL_MAX = 168;
export const STOCK_TIME_DEFAULT = '04:30';
export const STOCK_JITTER_DEFAULT = 30;
export const STALE_AFTER_DEFAULT = 120;
export const STALE_AFTER_MIN = 24;
export const STALE_AFTER_MAX = 720;

export const CALLS_PER_DAY_DEFAULT = 600;
export const CALLS_PER_DAY_MIN = 100;
export const CALLS_PER_DAY_MAX = 2000;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isHhmm = (v: string): boolean => HHMM.test(v);

export interface CatalogSettings {
  time: string;
  timezone: string;
  days: number[];
  jitter_min: number;
  publish: CatalogPublishMode;
}

export interface StockSettings {
  interval_h: number;
  time: string;
  timezone: string;
  jitter_min: number;
  publish: boolean;
  show_incoming: boolean;
  stale_after_h: number;
}

export interface ScheduleItem<S> {
  kind: ScheduleKind;
  enabled: boolean;
  settings: S;
  next_due_at: string | null;
  last_ok_at: string | null;
  last_failed_at: string | null;
  last_error_code: string | null;
  fail_streak: number;
  down_since: string | null;
  throttle_level: number;
  /** Why it cannot be switched on now (an error code with a sentence), or null. */
  blocked_by: string | null;
}

export interface ScheduleOverview {
  catalog: ScheduleItem<CatalogSettings> | null;
  stock: ScheduleItem<StockSettings> | null;
  calls_24h: { used: number; cap: number } | null;
  /** The sync process beacon; null when never seen. */
  process_seen_at: string | null;
  hold: { at: string; note: string | null } | null;
}

function intIn(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback;
}

function days(v: unknown): number[] {
  const set = new Set<number>();
  for (const d of list(v)) if (typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 7) set.add(d);
  return set.size > 0 ? [...set].sort((a, b) => a - b) : [...WEEKDAYS];
}

export function readCatalogSettings(raw: unknown): CatalogSettings {
  const o = rec(raw);
  return {
    time: typeof o.time === 'string' && HHMM.test(o.time) ? o.time : CATALOG_TIME_DEFAULT,
    timezone: str(o.timezone, 64) || DEFAULT_TIMEZONE,
    days: days(o.days),
    jitter_min: intIn(o.jitter_min, JITTER_MIN, JITTER_MAX, CATALOG_JITTER_DEFAULT),
    publish: oneOf(o.publish, CATALOG_PUBLISH_MODES, 'never'),
  };
}

export function readStockSettings(raw: unknown): StockSettings {
  const o = rec(raw);
  return {
    interval_h: intIn(o.interval_h, STOCK_INTERVAL_MIN, STOCK_INTERVAL_MAX, STOCK_INTERVAL_DEFAULT),
    time: typeof o.time === 'string' && HHMM.test(o.time) ? o.time : STOCK_TIME_DEFAULT,
    timezone: str(o.timezone, 64) || DEFAULT_TIMEZONE,
    jitter_min: intIn(o.jitter_min, JITTER_MIN, JITTER_MAX, STOCK_JITTER_DEFAULT),
    publish: o.publish !== false,
    show_incoming: o.show_incoming !== false,
    stale_after_h: intIn(o.stale_after_h, STALE_AFTER_MIN, STALE_AFTER_MAX, STALE_AFTER_DEFAULT),
  };
}

function scheduleItem<S>(raw: unknown, read: (settings: unknown) => S, kind: ScheduleKind): ScheduleItem<S> {
  const o = rec(raw);
  return {
    kind,
    enabled: o.enabled === true,
    settings: read(o.settings),
    next_due_at: strOrNull(o.next_due_at, 40),
    last_ok_at: strOrNull(o.last_ok_at, 40),
    last_failed_at: strOrNull(o.last_failed_at, 40),
    last_error_code: strOrNull(o.last_error_code, 64),
    fail_streak: Math.max(0, Math.floor(num(o.fail_streak))),
    down_since: strOrNull(o.down_since, 40),
    throttle_level: Math.max(0, Math.floor(num(o.throttle_level))),
    blocked_by: strOrNull(o.blocked_by, 64),
  };
}

/** The answer of the schedule route; a missing schedule row stays null so the screen shows its defaults. */
export function normalizeScheduleOverview(raw: unknown): ScheduleOverview {
  const o = rec(raw);
  const rows = list(o.schedules).map(rec);
  const find = (kind: ScheduleKind) => rows.find((r) => r.kind === kind);
  const catalog = find('CATALOG');
  const stock = find('STOCK');
  const calls = rec(o.calls_24h);
  const hold = rec(o.hold);
  const holdAt = strOrNull(hold.at, 40);
  return {
    catalog: catalog ? scheduleItem(catalog, readCatalogSettings, 'CATALOG') : null,
    stock: stock ? scheduleItem(stock, readStockSettings, 'STOCK') : null,
    calls_24h: isRecord(o.calls_24h) ? { used: Math.max(0, num(calls.used)), cap: Math.max(0, num(calls.cap)) } : null,
    process_seen_at: strOrNull(o.process_seen_at, 40),
    hold: holdAt ? { at: holdAt, note: strOrNull(hold.note, 200) } : null,
  };
}

/** One schedule row after a save (the route answers with the saved row). */
export function normalizeScheduleItem(raw: unknown, kind: ScheduleKind): ScheduleItem<CatalogSettings> | ScheduleItem<StockSettings> {
  return kind === 'CATALOG' ? scheduleItem(raw, readCatalogSettings, kind) : scheduleItem(raw, readStockSettings, kind);
}

// Forms keep the numbers as text while they are typed.

export interface CatalogScheduleForm {
  enabled: boolean;
  time: string;
  timezone: string;
  days: number[];
  jitter_min: string;
  publish: CatalogPublishMode;
}

export interface StockScheduleForm {
  enabled: boolean;
  interval_h: string;
  time: string;
  timezone: string;
  jitter_min: string;
  publish: boolean;
  show_incoming: boolean;
  stale_after_h: string;
}

export function catalogForm(item: Pick<ScheduleItem<CatalogSettings>, 'enabled' | 'settings'> | null): CatalogScheduleForm {
  const s = item?.settings ?? readCatalogSettings(null);
  return { enabled: item?.enabled === true, time: s.time, timezone: s.timezone, days: [...s.days], jitter_min: String(s.jitter_min), publish: s.publish };
}

export function stockForm(item: Pick<ScheduleItem<StockSettings>, 'enabled' | 'settings'> | null): StockScheduleForm {
  const s = item?.settings ?? readStockSettings(null);
  return {
    enabled: item?.enabled === true,
    interval_h: String(s.interval_h),
    time: s.time,
    timezone: s.timezone,
    jitter_min: String(s.jitter_min),
    publish: s.publish,
    show_incoming: s.show_incoming,
    stale_after_h: String(s.stale_after_h),
  };
}

export type ScheduleIssue = 'timeInvalid' | 'timeWindow' | 'daysRequired' | 'jitterInvalid' | 'intervalInvalid' | 'staleInvalid';

export function catalogIssues(form: CatalogScheduleForm): ScheduleIssue[] {
  const out: ScheduleIssue[] = [];
  if (!isHhmm(form.time)) out.push('timeInvalid');
  else if (form.time < CATALOG_TIME_EARLIEST || form.time > CATALOG_TIME_LATEST) out.push('timeWindow');
  if (form.days.length === 0) out.push('daysRequired');
  if (parseIntIn(form.jitter_min, JITTER_MIN, JITTER_MAX) === null) out.push('jitterInvalid');
  return out;
}

export function stockIssues(form: StockScheduleForm): ScheduleIssue[] {
  const out: ScheduleIssue[] = [];
  if (!isHhmm(form.time)) out.push('timeInvalid');
  if (parseIntIn(form.interval_h, STOCK_INTERVAL_MIN, STOCK_INTERVAL_MAX) === null) out.push('intervalInvalid');
  if (parseIntIn(form.jitter_min, JITTER_MIN, JITTER_MAX) === null) out.push('jitterInvalid');
  if (parseIntIn(form.stale_after_h, STALE_AFTER_MIN, STALE_AFTER_MAX) === null) out.push('staleInvalid');
  return out;
}

/** Body of PUT /schedule/CATALOG; only the five keys the API accepts. */
export function catalogBody(form: CatalogScheduleForm) {
  return {
    enabled: form.enabled,
    settings: {
      time: form.time,
      timezone: form.timezone,
      days: [...form.days].sort((a, b) => a - b),
      jitter_min: parseIntIn(form.jitter_min, JITTER_MIN, JITTER_MAX) ?? CATALOG_JITTER_DEFAULT,
      publish: form.publish,
    },
  };
}

/** Body of PUT /schedule/STOCK. */
export function stockBody(form: StockScheduleForm) {
  return {
    enabled: form.enabled,
    settings: {
      interval_h: parseIntIn(form.interval_h, STOCK_INTERVAL_MIN, STOCK_INTERVAL_MAX) ?? STOCK_INTERVAL_DEFAULT,
      time: form.time,
      timezone: form.timezone,
      jitter_min: parseIntIn(form.jitter_min, JITTER_MIN, JITTER_MAX) ?? STOCK_JITTER_DEFAULT,
      publish: form.publish,
      show_incoming: form.show_incoming,
      stale_after_h: parseIntIn(form.stale_after_h, STALE_AFTER_MIN, STALE_AFTER_MAX) ?? STALE_AFTER_DEFAULT,
    },
  };
}

export const toggleDay = (current: readonly number[], day: number): number[] =>
  WEEKDAYS.filter((d) => (d === day ? !current.includes(d) : current.includes(d)));

export const catalogDirty = (a: CatalogScheduleForm, b: CatalogScheduleForm): boolean =>
  a.enabled !== b.enabled ||
  a.time !== b.time ||
  a.timezone !== b.timezone ||
  a.jitter_min !== b.jitter_min ||
  a.publish !== b.publish ||
  a.days.join(',') !== b.days.join(',');

export const stockDirty = (a: StockScheduleForm, b: StockScheduleForm): boolean =>
  a.enabled !== b.enabled ||
  a.interval_h !== b.interval_h ||
  a.time !== b.time ||
  a.timezone !== b.timezone ||
  a.jitter_min !== b.jitter_min ||
  a.publish !== b.publish ||
  a.show_incoming !== b.show_incoming ||
  a.stale_after_h !== b.stale_after_h;

/** Time zones for the select; the browser's list, else the stored zone and the default. */
export function timezoneChoices(current: string): string[] {
  let zones: string[] = [];
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    zones = intl.supportedValuesOf ? intl.supportedValuesOf('timeZone') : [];
  } catch {
    zones = [];
  }
  const set = new Set<string>([DEFAULT_TIMEZONE, ...zones]);
  if (current) set.add(current);
  return [...set];
}

// ─── Connection limits (call cap and failure mail) ───────────────────────────

export interface LimitsForm {
  calls_per_day: string;
  failure_mail: boolean;
}

export function limitsForm(config: { calls_per_day?: number; failure_mail?: boolean } | null | undefined): LimitsForm {
  return {
    calls_per_day: String(intIn(config?.calls_per_day, CALLS_PER_DAY_MIN, CALLS_PER_DAY_MAX, CALLS_PER_DAY_DEFAULT)),
    failure_mail: config?.failure_mail !== false,
  };
}

export const limitsInvalid = (form: LimitsForm): boolean => parseIntIn(form.calls_per_day, CALLS_PER_DAY_MIN, CALLS_PER_DAY_MAX) === null;
export const limitsDirty = (a: LimitsForm, b: LimitsForm): boolean => a.calls_per_day !== b.calls_per_day || a.failure_mail !== b.failure_mail;

/** The two config keys the limits card writes (merged into the full settings body by the caller). */
export function limitsConfig(form: LimitsForm): { calls_per_day: number; failure_mail: boolean } {
  return {
    calls_per_day: parseIntIn(form.calls_per_day, CALLS_PER_DAY_MIN, CALLS_PER_DAY_MAX) ?? CALLS_PER_DAY_DEFAULT,
    failure_mail: form.failure_mail,
  };
}

// ─── Stock summary ───────────────────────────────────────────────────────────

export interface StockSummary {
  variants: number;
  known: number;
  unknown: number;
  zero: number;
  with_incoming: number;
  last_ok_at: string | null;
  stale: boolean;
  stale_after_h: number;
  warehouses: string[];
}

export function normalizeStockSummary(raw: unknown): StockSummary {
  const o = rec(raw);
  return {
    variants: Math.max(0, num(o.variants)),
    known: Math.max(0, num(o.known)),
    unknown: Math.max(0, num(o.unknown)),
    zero: Math.max(0, num(o.zero)),
    with_incoming: Math.max(0, num(o.with_incoming)),
    last_ok_at: strOrNull(o.last_ok_at, 40),
    stale: o.stale === true,
    stale_after_h: intIn(o.stale_after_h, STALE_AFTER_MIN, STALE_AFTER_MAX, STALE_AFTER_DEFAULT),
    warehouses: list(o.warehouses).filter((w): w is string => typeof w === 'string').slice(0, 8),
  };
}

/** Hours since an ISO time; null for no time. */
export function hoursSince(iso: string | null, now: number = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now - t) / 3_600_000));
}

/** "Fresh", "stale" or "never read" for the freshness line of the stock card. */
export type StockFreshness = 'never' | 'fresh' | 'stale';
export const stockFreshness = (s: Pick<StockSummary, 'last_ok_at' | 'stale'>): StockFreshness =>
  !s.last_ok_at ? 'never' : s.stale ? 'stale' : 'fresh';

/** Options of a manual stock run. `accept_guard` only on an apply the owner confirmed. */
export function stockRunBody(mode: 'DRY_RUN' | 'APPLY', acceptGuard: boolean) {
  return {
    kind: 'STOCK' as const,
    mode,
    options: mode === 'APPLY' && acceptGuard ? { accept_guard: true } : {},
  };
}

// ─── Media ───────────────────────────────────────────────────────────────────

export const MEDIA_MODES = ['off', 'link', 'copy'] as const;
export type MediaMode = (typeof MEDIA_MODES)[number];
export const MEDIA_PERMISSION_ALLOWS = ['link', 'copy'] as const;
export type MediaPermissionAllows = (typeof MEDIA_PERMISSION_ALLOWS)[number];
export const MEDIA_PERMISSION_REFERENCE_MAX = 200;
export const MEDIA_SOURCE_STATUSES = ['PENDING', 'FETCHING', 'STORED', 'SOURCE_GONE', 'FAILED', 'SKIPPED', 'QUARANTINED'] as const;
export type MediaSourceStatus = (typeof MEDIA_SOURCE_STATUSES)[number];
/** Statuses the problems table filters on. */
export const MEDIA_PROBLEM_STATUSES = ['FAILED', 'SOURCE_GONE', 'QUARANTINED'] as const;
export const MEDIA_PURGE_MODES = ['none', 'unreferenced'] as const;
export type MediaPurgeMode = (typeof MEDIA_PURGE_MODES)[number];
export const MEDIA_SOURCES_PAGE_SIZE = 20;

export const GALLERY_CAP_DEFAULT = 8;
export const GALLERY_CAP_MIN = 4;
export const GALLERY_CAP_MAX = 12;
export const MEDIA_PAUSE_DEFAULT = 500;
export const MEDIA_PAUSE_MIN = 250;
export const MEDIA_PAUSE_MAX = 5000;
export const MEDIA_DAILY_MB_DEFAULT = 3 * 1024;
export const MEDIA_DAILY_MB_MIN = 512;
export const MEDIA_DAILY_MB_MAX = 10 * 1024;
export const MEDIA_QUOTA_MB_DEFAULT = 6 * 1024;
export const MEDIA_QUOTA_MB_MIN = 512;
/** Above this only the platform admin may raise the quota. */
export const MEDIA_QUOTA_MB_OWNER_MAX = 10 * 1024;
export const MEDIA_RECHECK_DEFAULT = 30;
export const MEDIA_RECHECK_MAX = 365;
export const MEDIA_MAX_FILES_DEFAULT = 4000;
export const MEDIA_MAX_FILES_MAX = 10000;

const MB = 1024 * 1024;

export interface MediaPermissionView {
  allows: MediaPermissionAllows;
  reference: string;
  confirmed_at: string | null;
}

export interface MediaSettingsValues {
  gallery_cap: number;
  pause_ms: number;
  daily_mb: number;
  quota_mb: number;
  recheck_days: number;
}

export interface MediaSummary {
  mode: MediaMode;
  permission: MediaPermissionView | null;
  hosts_verified: boolean;
  stored: { files: number; bytes: number };
  quota_bytes: number;
  fetched_24h_bytes: number;
  daily_bytes: number;
  sources_by_status: Partial<Record<MediaSourceStatus, number>>;
  reclaimable_bytes: number;
  last_run: { id: string; status: string; finished_at: string | null } | null;
  /** The saved settings. The route may send them as `settings`; otherwise they are derived from the byte limits. */
  settings: MediaSettingsValues;
}

export function readMediaPermission(raw: unknown): MediaPermissionView | null {
  const o = rec(raw);
  const allows = oneOf(o.allows, MEDIA_PERMISSION_ALLOWS, 'link');
  const reference = str(o.reference, MEDIA_PERMISSION_REFERENCE_MAX);
  if (!isRecord(raw) || !reference) return null;
  return { allows, reference, confirmed_at: strOrNull(o.confirmed_at, 40) };
}

export function normalizeMediaSummary(raw: unknown): MediaSummary {
  const o = rec(raw);
  const stored = rec(o.stored);
  const quotaBytes = Math.max(0, num(o.quota_bytes));
  const dailyBytes = Math.max(0, num(o.daily_bytes));
  const s = rec(o.settings);
  const byStatus: Partial<Record<MediaSourceStatus, number>> = {};
  for (const status of MEDIA_SOURCE_STATUSES) {
    const n = rec(o.sources_by_status)[status];
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) byStatus[status] = n;
  }
  const last = rec(o.last_run);
  const lastId = strOrNull(last.id, 64);
  return {
    mode: oneOf(o.mode, MEDIA_MODES, 'off'),
    permission: readMediaPermission(o.permission),
    hosts_verified: o.hosts_verified === true,
    stored: { files: Math.max(0, num(stored.files)), bytes: Math.max(0, num(stored.bytes)) },
    quota_bytes: quotaBytes,
    fetched_24h_bytes: Math.max(0, num(o.fetched_24h_bytes)),
    daily_bytes: dailyBytes,
    sources_by_status: byStatus,
    reclaimable_bytes: Math.max(0, num(o.reclaimable_bytes)),
    last_run: lastId ? { id: lastId, status: str(last.status, 16), finished_at: strOrNull(last.finished_at, 40) } : null,
    settings: {
      gallery_cap: intIn(s.gallery_cap, GALLERY_CAP_MIN, GALLERY_CAP_MAX, GALLERY_CAP_DEFAULT),
      pause_ms: intIn(s.pause_ms, MEDIA_PAUSE_MIN, MEDIA_PAUSE_MAX, MEDIA_PAUSE_DEFAULT),
      daily_mb: intIn(s.daily_mb, MEDIA_DAILY_MB_MIN, MEDIA_DAILY_MB_MAX, dailyBytes > 0 ? Math.round(dailyBytes / MB) : MEDIA_DAILY_MB_DEFAULT),
      quota_mb: typeof s.quota_mb === 'number' && s.quota_mb >= MEDIA_QUOTA_MB_MIN ? Math.floor(s.quota_mb) : quotaBytes > 0 ? Math.round(quotaBytes / MB) : MEDIA_QUOTA_MB_DEFAULT,
      recheck_days: intIn(s.recheck_days, 0, MEDIA_RECHECK_MAX, MEDIA_RECHECK_DEFAULT),
    },
  };
}

export interface MediaSourceRow {
  id: string;
  model_codes: string[];
  role: string | null;
  status: MediaSourceStatus;
  error_code: string | null;
  attempts: number;
  file_name: string;
}

export interface MediaSourcesPage {
  items: MediaSourceRow[];
  total: number;
  page: number;
  limit: number;
}

export function normalizeMediaSources(raw: unknown): MediaSourcesPage {
  const o = rec(raw);
  const items = list(o.items ?? o.sources)
    .map((row): MediaSourceRow | null => {
      const r = rec(row);
      const id = strOrNull(r.id, 64);
      if (!id) return null;
      return {
        id,
        model_codes: list(r.model_codes).filter((c): c is string => typeof c === 'string').slice(0, 5),
        role: strOrNull(r.role, 16),
        status: oneOf(r.status, MEDIA_SOURCE_STATUSES, 'FAILED'),
        error_code: strOrNull(r.error_code, 64),
        attempts: Math.max(0, Math.floor(num(r.attempts))),
        // Only the file name is shown, never an address.
        file_name: str(r.file_name, 120),
      };
    })
    .filter((x): x is MediaSourceRow => x !== null);
  return { items, total: Math.max(items.length, num(o.total)), page: Math.max(1, num(o.page, 1)), limit: Math.max(1, num(o.limit, MEDIA_SOURCES_PAGE_SIZE)) };
}

export function mediaSourcesQuery(params: { status?: string; q?: string; page: number; limit?: number }): string {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  const q = params.q?.trim();
  if (q) sp.set('q', q.slice(0, 64));
  sp.set('page', String(params.page));
  sp.set('limit', String(params.limit ?? MEDIA_SOURCES_PAGE_SIZE));
  return `?${sp.toString()}`;
}

export interface MediaSettingsForm {
  gallery_cap: string;
  pause_ms: string;
  daily_mb: string;
  quota_mb: string;
  recheck_days: string;
}

export function mediaSettingsForm(values: MediaSettingsValues): MediaSettingsForm {
  return {
    gallery_cap: String(values.gallery_cap),
    pause_ms: String(values.pause_ms),
    daily_mb: String(values.daily_mb),
    quota_mb: String(values.quota_mb),
    recheck_days: String(values.recheck_days),
  };
}

export type MediaSettingsIssue = 'galleryCap' | 'pause' | 'daily' | 'quota' | 'recheck';

export function mediaSettingsIssues(form: MediaSettingsForm): MediaSettingsIssue[] {
  const out: MediaSettingsIssue[] = [];
  if (parseIntIn(form.gallery_cap, GALLERY_CAP_MIN, GALLERY_CAP_MAX) === null) out.push('galleryCap');
  if (parseIntIn(form.pause_ms, MEDIA_PAUSE_MIN, MEDIA_PAUSE_MAX) === null) out.push('pause');
  if (parseIntIn(form.daily_mb, MEDIA_DAILY_MB_MIN, MEDIA_DAILY_MB_MAX) === null) out.push('daily');
  if (parseIntIn(form.quota_mb, MEDIA_QUOTA_MB_MIN, MEDIA_QUOTA_MB_OWNER_MAX) === null) out.push('quota');
  if (parseIntIn(form.recheck_days, 0, MEDIA_RECHECK_MAX) === null) out.push('recheck');
  return out;
}

/** Body of PUT /media/settings with only the values that differ from the saved ones. */
export function mediaSettingsBody(form: MediaSettingsForm, saved: MediaSettingsValues): Record<string, number> {
  const next = {
    gallery_cap: parseIntIn(form.gallery_cap, GALLERY_CAP_MIN, GALLERY_CAP_MAX),
    pause_ms: parseIntIn(form.pause_ms, MEDIA_PAUSE_MIN, MEDIA_PAUSE_MAX),
    daily_mb: parseIntIn(form.daily_mb, MEDIA_DAILY_MB_MIN, MEDIA_DAILY_MB_MAX),
    quota_mb: parseIntIn(form.quota_mb, MEDIA_QUOTA_MB_MIN, MEDIA_QUOTA_MB_OWNER_MAX),
    recheck_days: parseIntIn(form.recheck_days, 0, MEDIA_RECHECK_MAX),
  };
  const out: Record<string, number> = {};
  for (const key of Object.keys(next) as (keyof typeof next)[]) {
    const value = next[key];
    if (value !== null && value !== saved[key]) out[key] = value;
  }
  return out;
}

/** The mode the owner may choose now: `link` and `copy` need a permission record that covers them. */
export function modeAllowed(mode: MediaMode, permission: Pick<MediaPermissionView, 'allows'> | null): boolean {
  if (mode === 'off') return true;
  if (!permission) return false;
  return mode === 'link' || permission.allows === 'copy';
}

export interface PermissionForm {
  allows: MediaPermissionAllows;
  reference: string;
  confirm: boolean;
}

export const permissionFormValid = (form: PermissionForm): boolean =>
  form.confirm && form.reference.trim().length > 0 && form.reference.trim().length <= MEDIA_PERMISSION_REFERENCE_MAX;

/** Body of PUT /media/settings that records the permission; the confirmation flag is always sent as true. */
export function permissionBody(form: PermissionForm) {
  return { permission: { allows: form.allows, reference: form.reference.trim(), confirm: true as const } };
}

/** Body of a media run. */
export interface MediaRunForm {
  max_files: string;
  retry_failed: boolean;
  recheck: boolean;
  sample_check: boolean;
  purge: MediaPurgeMode;
  /**
   * Model codes the run is limited to (spaces, commas or lines); empty =
   * every imported model. A list of at most 50 is the pilot that needs no
   * recorded permission on a store that is not live yet.
   */
  codesText: string;
}

export const DEFAULT_MEDIA_RUN_FORM: MediaRunForm = {
  max_files: String(MEDIA_MAX_FILES_DEFAULT),
  retry_failed: false,
  recheck: false,
  sample_check: false,
  purge: 'none',
  codesText: '',
};

/** Why the model list cannot be sent (a friendly sentence each); null when it can. */
export const mediaRunCodesIssue = (form: MediaRunForm): 'tooMany' | 'tooLong' | null => parseModelCodes(form.codesText).issue;

/** The list is short enough to be the pilot (at most 50 models). */
export const mediaRunIsPilotList = (form: MediaRunForm): boolean => {
  const n = parseModelCodes(form.codesText).codes.length;
  return n > 0 && n <= IMAGE_PILOT_MAX_MODELS;
};

export const mediaRunIssue = (form: MediaRunForm): boolean =>
  parseIntIn(form.max_files, 1, MEDIA_MAX_FILES_MAX) === null || mediaRunCodesIssue(form) !== null;

export function mediaRunBody(mode: 'DRY_RUN' | 'APPLY', form: MediaRunForm) {
  const options: Record<string, unknown> = {};
  const maxFiles = parseIntIn(form.max_files, 1, MEDIA_MAX_FILES_MAX);
  if (maxFiles !== null && maxFiles !== MEDIA_MAX_FILES_DEFAULT) options.max_files = maxFiles;
  if (form.retry_failed) options.retry_failed = true;
  if (form.recheck) options.recheck = true;
  if (mode === 'DRY_RUN' && form.sample_check) options.sample_check = true;
  if (mode === 'APPLY' && form.purge !== 'none') options.purge = form.purge;
  const { codes } = parseModelCodes(form.codesText ?? '');
  if (codes.length > 0) options.model_codes = codes;
  return { kind: 'MEDIA' as const, mode, options };
}

/** Share of the quota used, 0 to 100; null when there is no quota to compare with. */
export function percentOf(part: number, whole: number): number | null {
  return whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : null;
}

/** Bytes as MB or GB with one decimal, in the locale. */
export function formatBytes(bytes: number, locale: string): string {
  const mb = bytes / MB;
  const [value, unit] = mb >= 1024 ? [mb / 1024, 'GB'] : [mb, 'MB'];
  try {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value)} ${unit}`;
  } catch {
    return `${Math.round(value)} ${unit}`;
  }
}

/** The media block of a finished run's raw report: numbers only (bytes and counts). */
export function mediaReportCounts(raw: unknown): Record<string, number> | null {
  return opsStatsOf({ media: rec(raw).media });
}

/** The stock block of a finished run's raw report. */
export function stockReportCounts(raw: unknown): Record<string, number> | null {
  return opsStatsOf({ stock_run: rec(raw).stock });
}

/** Issue totals of a raw report of any kind: { total, by_code }. */
export function reportIssueTotals(raw: unknown): { total: number; by_code: Record<string, number> } {
  const issues = rec(rec(raw).issues);
  const by_code: Record<string, number> = {};
  for (const [code, n] of Object.entries(rec(issues.by_code))) if (typeof n === 'number' && Number.isFinite(n)) by_code[code.slice(0, 64)] = n;
  return { total: Math.max(0, num(issues.total, Object.values(by_code).reduce((a, b) => a + b, 0))), by_code };
}

// ─── Swedish source text (phase 8, branch (a)) ───────────────────────────────

export const UNTRANSLATED_POLICIES = ['source_draft', 'skip'] as const;
export type UntranslatedPolicy = (typeof UNTRANSLATED_POLICIES)[number];
export const TEXT_TARGET_DEFAULT = 'sv-SE';
export const TEXT_SOURCE_DEFAULT = 'en-GB';

export interface TextSettingsData {
  enabled: boolean;
  target_lang: string;
  source_lang: string;
  untranslated: UntranslatedPolicy;
}

export interface TextSettingsAnswer {
  settings: TextSettingsData;
  source_langs: string[];
  primary_locale: string;
  last: { complete: number; held: number; untranslated: number } | null;
}

export function normalizeTextSettings(raw: unknown): TextSettingsAnswer {
  const o = rec(raw);
  const s = rec(o.settings);
  const last = rec(o.last);
  return {
    settings: {
      enabled: s.enabled === true,
      target_lang: str(s.target_lang, 10) || TEXT_TARGET_DEFAULT,
      source_lang: str(s.source_lang, 10) || TEXT_SOURCE_DEFAULT,
      untranslated: oneOf(s.untranslated, UNTRANSLATED_POLICIES, 'source_draft'),
    },
    source_langs: list(o.source_langs).filter((l): l is string => typeof l === 'string').slice(0, 4),
    primary_locale: str(o.primary_locale, 10),
    last: isRecord(o.last)
      ? { complete: Math.max(0, num(last.complete)), held: Math.max(0, num(last.held)), untranslated: Math.max(0, num(last.untranslated)) }
      : null,
  };
}

export const textDirty = (a: TextSettingsData, b: TextSettingsData): boolean =>
  a.enabled !== b.enabled || a.target_lang !== b.target_lang || a.source_lang !== b.source_lang || a.untranslated !== b.untranslated;

/** Both languages must be well-formed tags and differ. */
export const textIssue = (s: TextSettingsData): 'languageInvalid' | 'sameLanguage' | null => {
  const tag = /^[a-z]{2}-[A-Z]{2}$/;
  if (!tag.test(s.target_lang) || !tag.test(s.source_lang)) return 'languageInvalid';
  return s.target_lang === s.source_lang ? 'sameLanguage' : null;
};

/** Body of PUT /translation. */
export const textBody = (s: TextSettingsData) => ({
  enabled: s.enabled,
  target_lang: s.target_lang,
  source_lang: s.source_lang,
  untranslated: s.untranslated,
});

/** Minutes left for a run that reports done / total, from the time it has run so far; null when it cannot be told yet. */
export function etaMinutes(startedAt: string | null, done: number, total: number, now: number = Date.now()): number | null {
  if (!startedAt || !(total > 0) || !(done > 0) || done >= total) return null;
  const start = Date.parse(startedAt);
  if (Number.isNaN(start) || now <= start) return null;
  const perItem = (now - start) / done;
  return Math.max(1, Math.round((perItem * (total - done)) / 60_000));
}
