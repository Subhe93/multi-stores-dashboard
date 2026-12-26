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
export function nextPollDelay(s: SmartSearchIndexStatus | null, attempt: number): number | null {
  if (!s || isIndexSettled(s)) return null;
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
