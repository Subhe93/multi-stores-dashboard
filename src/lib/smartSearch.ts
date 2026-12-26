// Smart search app (plans/smart-search, stage 1a): pure helpers of the index
// status block on the app card. No React and no fetch here, so the file runs
// under `node --test`.

/** EMPTY = never built, BUILDING = first build running, READY = answering. */
export type SmartSearchIndexState = 'EMPTY' | 'BUILDING' | 'READY';

/** Answer of GET /smart-search/my/status and POST /smart-search/my/rebuild. */
export interface SmartSearchIndexStatus {
  status: SmartSearchIndexState;
  /** A build is running now (first build or a refresh of a READY index). */
  building: boolean;
  /** A rebuild is waiting for the worker. */
  queued: boolean;
  /** Search documents: one per product and language. */
  doc_count: number;
  /** Distinct words of the store's documents. */
  term_count: number;
  /** End of the last completed build (ISO), or null. */
  built_at: string | null;
  /** The last build failed; the worker retries it. */
  has_error: boolean;
}

/** What the card shows: one phase at a time. */
export type SmartSearchIndexPhase = 'ready' | 'building' | 'queued' | 'failed' | 'empty';

const STATES: readonly SmartSearchIndexState[] = ['EMPTY', 'BUILDING', 'READY'];

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/**
 * Lenient read of the API answer. Null when the status itself is unknown
 * (not an index answer at all); odd counters and dates fall back to 0 / null.
 */
export function normalizeIndexStatus(raw: unknown): SmartSearchIndexStatus | null {
  if (!isRecord(raw)) return null;
  const status = STATES.find((s) => s === raw.status);
  if (!status) return null;
  const builtAt = typeof raw.built_at === 'string' && !Number.isNaN(new Date(raw.built_at).getTime()) ? raw.built_at : null;
  return {
    status,
    building: raw.building === true,
    queued: raw.queued === true,
    doc_count: count(raw.doc_count),
    term_count: count(raw.term_count),
    built_at: builtAt,
    has_error: raw.has_error === true,
  };
}

/**
 * Phase shown on the card. A build that runs now wins. Then a failure: the
 * API keeps `has_error` until a build succeeds or the owner asks for a
 * rebuild (that request clears it), so an error means "the last build
 * failed and nothing has replaced it yet", also while the worker's own
 * retry is waiting in the queue and while the stored state is still
 * BUILDING after a failed first build. The card then shows the failure and
 * leaves the Rebuild button enabled. Then queued work, then the stored state.
 */
export function indexPhase(s: SmartSearchIndexStatus): SmartSearchIndexPhase {
  if (s.building) return 'building';
  if (s.has_error) return 'failed';
  if (s.queued) return 'queued';
  if (s.status === 'BUILDING') return 'building';
  return s.status === 'READY' ? 'ready' : 'empty';
}

/** True once the index answers searches and no build runs or waits. */
export function isIndexSettled(s: SmartSearchIndexStatus): boolean {
  return s.status === 'READY' && !s.building && !s.queued;
}

/**
 * The old index keeps answering during a refresh, so the storefront search is
 * live whenever the stored state is READY.
 */
export function isSearchLive(s: SmartSearchIndexStatus): boolean {
  return s.status === 'READY';
}

// The worker passes every 30 seconds: quick polls first, slower ones after a
// minute, and the card stops asking after about ten minutes (the owner can
// refresh by hand), so an open tab never polls for ever.
export const POLL_FAST_MS = 5_000;
export const POLL_SLOW_MS = 15_000;
export const POLL_FAST_ATTEMPTS = 12;
export const POLL_MAX_ATTEMPTS = 48;

/**
 * Delay before poll number `attempt` (0 = the first one after a load), or
 * null when no further poll is due: the index is settled, or the card has
 * asked long enough.
 */
export function nextPollDelay(
  s: SmartSearchIndexStatus | null,
  attempt: number,
  semanticPending = false,
): number | null {
  if (!s) return null;
  if (isIndexSettled(s)) {
    // The lexical index is done; keep asking only while the vector index is on its way.
    if (!semanticPending) return null;
    if (!Number.isInteger(attempt) || attempt < 0) return POLL_FAST_MS;
    if (attempt >= POLL_MAX_ATTEMPTS) return null;
    return attempt < POLL_FAST_ATTEMPTS ? POLL_FAST_MS : POLL_SLOW_MS;
  }
  // A failed build with nothing running or waiting: polling would only show
  // the same answer (also when the stored state is still BUILDING after a
  // failed first build). While the worker's retry is queued the card keeps
  // asking, so a retry that succeeds shows up by itself.
  if (s.has_error && !s.building && !s.queued) return null;
  if (!Number.isInteger(attempt) || attempt < 0) return POLL_FAST_MS;
  if (attempt >= POLL_MAX_ATTEMPTS) return null;
  return attempt < POLL_FAST_ATTEMPTS ? POLL_FAST_MS : POLL_SLOW_MS;
}

/** Message group of a failed request (texts under creator.smartSearch.errors). */
export type SmartSearchErrorKind = 'rateLimited' | 'notEnabled' | 'network' | 'generic';

export function indexErrorKind(err: unknown): SmartSearchErrorKind {
  const e = isRecord(err) ? err : {};
  if (e.status === 429) return 'rateLimited';
  if (e.code === 'STORE_APP_NOT_ENABLED') return 'notEnabled';
  // `api()` throws an ApiError with a status for every HTTP answer; a
  // rejected fetch (offline, DNS, CORS) carries none.
  if (typeof e.status !== 'number') return 'network';
  return 'generic';
}

// ---------------------------------------------------------------------------
// Stage 2: semantic (local embeddings) block of the same card.
// ---------------------------------------------------------------------------

export type SemanticUnavailableReason = 'disabled' | 'runtime_missing' | 'model_missing';
export type SemanticIndexState = 'OFF' | 'EMPTY' | 'BUILDING' | 'READY';

/** The `semantic` key of GET /smart-search/my/status and POST .../rebuild. */
export interface SmartSearchSemanticStatus {
  /** The store setting. */
  enabled: boolean;
  /** This server can run it. */
  available: boolean;
  unavailable_reason: SemanticUnavailableReason | null;
  status: SemanticIndexState;
  building: boolean;
  /** Work is pending but waits for the nightly window. */
  waiting_window: boolean;
  window_utc: { start_hour: number; end_hour: number } | null;
  vector_count: number;
  pending_count: number;
  built_at: string | null;
  has_error: boolean;
  model: string;
}

export type SemanticPhase = 'unavailable' | 'off' | 'building' | 'failed' | 'waiting' | 'ready' | 'empty';

const SEMANTIC_STATES: readonly SemanticIndexState[] = ['OFF', 'EMPTY', 'BUILDING', 'READY'];
const UNAVAILABLE_REASONS: readonly SemanticUnavailableReason[] = ['disabled', 'runtime_missing', 'model_missing'];

function hour(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 24 ? v : null;
}

/**
 * Lenient read of the `semantic` key. Null when the key is missing or not an
 * object (older API): the card then hides the whole block.
 */
export function normalizeSemanticStatus(raw: unknown): SmartSearchSemanticStatus | null {
  if (!isRecord(raw) || !isRecord(raw.semantic)) return null;
  const s = raw.semantic;
  const status = SEMANTIC_STATES.find((x) => x === s.status);
  if (!status) return null;
  const available = s.available === true;
  const reason = UNAVAILABLE_REASONS.find((x) => x === s.unavailable_reason) ?? null;
  const w = isRecord(s.window_utc) ? s.window_utc : null;
  const start = w ? hour(w.start_hour) : null;
  const end = w ? hour(w.end_hour) : null;
  const builtAt = typeof s.built_at === 'string' && !Number.isNaN(new Date(s.built_at).getTime()) ? s.built_at : null;
  return {
    enabled: s.enabled === true,
    available,
    unavailable_reason: available ? null : reason,
    status,
    building: s.building === true,
    waiting_window: s.waiting_window === true,
    window_utc: start !== null && end !== null ? { start_hour: start, end_hour: end } : null,
    vector_count: count(s.vector_count),
    pending_count: count(s.pending_count),
    built_at: builtAt,
    has_error: s.has_error === true,
    model: typeof s.model === 'string' ? s.model : '',
  };
}

/** One phase at a time; order follows the API contract. */
export function semanticPhase(s: SmartSearchSemanticStatus): SemanticPhase {
  if (!s.available) return 'unavailable';
  if (!s.enabled) return 'off';
  if (s.building) return 'building';
  if (s.has_error) return 'failed';
  if (s.waiting_window) return 'waiting';
  if (s.status === 'READY') return 'ready';
  if (s.status === 'BUILDING') return 'building';
  return 'empty';
}

/** Keep asking while the vector index is on its way; never for 'waiting'. */
export function semanticNeedsPoll(s: SmartSearchSemanticStatus | null): boolean {
  if (!s || !s.enabled || !s.available) return false;
  return s.building || (s.status !== 'READY' && !s.waiting_window);
}

/**
 * Current values of the smart_search settings, with the documented defaults.
 * A stored min_chars outside 2..5 reads as 2, like the API's own lenient
 * read: sending it back would make the API refuse the whole save.
 */
export function readSmartSearchSettings(raw: unknown): { suggest: boolean; min_chars: number; semantic: boolean } {
  const r = isRecord(raw) ? raw : {};
  const minChars = r.min_chars;
  return {
    suggest: typeof r.suggest === 'boolean' ? r.suggest : true,
    min_chars: typeof minChars === 'number' && Number.isInteger(minChars) && minChars >= 2 && minChars <= 5 ? minChars : 2,
    semantic: r.semantic === true,
  };
}

/** Full settings object for PUT /stores/my/apps/smart_search (the API replaces it). */
export function smartSearchSettingsBody(current: unknown, patch: { semantic: boolean }) {
  return { settings: { ...readSmartSearchSettings(current), ...patch } };
}
