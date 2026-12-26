// Smart search app (stage 1a): helpers of the index block on the app card,
// the registry entry, and parity of the strings in all six dashboard locales.
// Run: node --experimental-strip-types --test src/lib/smartSearch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  normalizeSemanticStatus,
  semanticNeedsPoll,
  semanticPhase,
  smartSearchSettingsBody,
  POLL_FAST_ATTEMPTS,
  POLL_FAST_MS,
  POLL_MAX_ATTEMPTS,
  POLL_SLOW_MS,
  indexErrorKind,
  indexPhase,
  isIndexSettled,
  isSearchLive,
  nextPollDelay,
  normalizeIndexStatus,
} from './smartSearch.ts';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const messages = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`));

function leaves(node, prefix = '') {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node ?? {}).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

const base = {
  status: 'READY',
  building: false,
  queued: false,
  doc_count: 10,
  term_count: 40,
  built_at: '2026-12-26T10:00:00.000Z',
  has_error: false,
};
const st = (over = {}) => ({ ...base, ...over });

test('normalize: reads a full answer and ignores unknown keys', () => {
  assert.deepEqual(normalizeIndexStatus({ ...base, doc_version: 3, extra: 'x' }), base);
});

test('normalize: an answer without a known status is not an index answer', () => {
  for (const raw of [null, undefined, 'READY', [], {}, { status: 'DONE' }, { status: 1 }]) {
    assert.equal(normalizeIndexStatus(raw), null);
  }
});

test('normalize: odd counters, flags and dates fall back', () => {
  assert.deepEqual(
    normalizeIndexStatus({ status: 'EMPTY', building: 'yes', queued: 1, doc_count: -4, term_count: '9', built_at: 'soon', has_error: null }),
    { status: 'EMPTY', building: false, queued: false, doc_count: 0, term_count: 0, built_at: null, has_error: false },
  );
  assert.equal(normalizeIndexStatus({ status: 'READY', doc_count: 12.7 }).doc_count, 12);
  assert.equal(normalizeIndexStatus({ status: 'READY', doc_count: Number.NaN }).doc_count, 0);
  assert.equal(normalizeIndexStatus({ status: 'READY', built_at: null }).built_at, null);
});

test('phase: running work wins, then a failure, then the stored state', () => {
  assert.equal(indexPhase(st()), 'ready');
  assert.equal(indexPhase(st({ status: 'EMPTY', built_at: null })), 'empty');
  assert.equal(indexPhase(st({ status: 'BUILDING' })), 'building');
  assert.equal(indexPhase(st({ building: true })), 'building');
  assert.equal(indexPhase(st({ queued: true })), 'queued');
  assert.equal(indexPhase(st({ building: true, queued: true })), 'building');
  assert.equal(indexPhase(st({ has_error: true })), 'failed');
  assert.equal(indexPhase(st({ status: 'EMPTY', has_error: true })), 'failed');
  // A build that runs now does not read as failed.
  assert.equal(indexPhase(st({ has_error: true, building: true })), 'building');
  // A rebuild the owner just asked for: the API cleared the error.
  assert.equal(indexPhase(st({ has_error: false, queued: true })), 'queued');
});

test('phase: a failed first build shows the failure, not a spinner', () => {
  // The API leaves status BUILDING after a failed first build, with the
  // lease released (building: false) and last_error set.
  const failedFirst = st({ status: 'BUILDING', building: false, has_error: true, built_at: null, doc_count: 0 });
  assert.equal(indexPhase(failedFirst), 'failed');
  // The worker's retry waiting out its back-off is still a failure to show.
  assert.equal(indexPhase({ ...failedFirst, queued: true }), 'failed');
  assert.equal(indexPhase(st({ has_error: true, queued: true })), 'failed');
  // The card disables Rebuild only for the phases building / queued.
  for (const s of [failedFirst, { ...failedFirst, queued: true }]) {
    assert.ok(!['building', 'queued'].includes(indexPhase(s)));
  }
  // Nothing running or waiting: no poll; a queued retry is still polled.
  assert.equal(nextPollDelay(failedFirst, 0), null);
  assert.equal(nextPollDelay({ ...failedFirst, queued: true }, 0), POLL_FAST_MS);
});

test('settled and live: the contract of the status poll', () => {
  assert.equal(isIndexSettled(st()), true);
  assert.equal(isIndexSettled(st({ building: true })), false);
  assert.equal(isIndexSettled(st({ queued: true })), false);
  assert.equal(isIndexSettled(st({ status: 'EMPTY' })), false);
  assert.equal(isIndexSettled(st({ status: 'BUILDING' })), false);
  // A READY index keeps answering while it is refreshed.
  assert.equal(isSearchLive(st({ building: true, queued: true })), true);
  assert.equal(isSearchLive(st({ status: 'BUILDING' })), false);
  assert.equal(isSearchLive(st({ status: 'EMPTY' })), false);
});

test('poll delay: none without a status or once settled', () => {
  assert.equal(nextPollDelay(null, 0), null);
  assert.equal(nextPollDelay(st(), 0), null);
  assert.equal(nextPollDelay(st({ has_error: true }), 0), null);
});

test('poll delay: fast, then slow, then stops', () => {
  const queued = st({ queued: true });
  assert.equal(nextPollDelay(queued, 0), POLL_FAST_MS);
  assert.equal(nextPollDelay(queued, POLL_FAST_ATTEMPTS - 1), POLL_FAST_MS);
  assert.equal(nextPollDelay(queued, POLL_FAST_ATTEMPTS), POLL_SLOW_MS);
  assert.equal(nextPollDelay(queued, POLL_MAX_ATTEMPTS - 1), POLL_SLOW_MS);
  assert.equal(nextPollDelay(queued, POLL_MAX_ATTEMPTS), null);
  assert.equal(nextPollDelay(queued, POLL_MAX_ATTEMPTS + 5), null);
  // Odd attempt numbers never stop or speed up the poll.
  assert.equal(nextPollDelay(queued, -1), POLL_FAST_MS);
  assert.equal(nextPollDelay(queued, 1.5), POLL_FAST_MS);
  // The whole run stays within about ten minutes.
  let total = 0;
  for (let i = 0; nextPollDelay(queued, i) !== null; i++) total += nextPollDelay(queued, i);
  assert.ok(total >= 5 * 60_000 && total <= 12 * 60_000, `${total} ms`);
});

test('poll delay: every unsettled state with work pending is polled', () => {
  assert.equal(nextPollDelay(st({ building: true }), 0), POLL_FAST_MS);
  assert.equal(nextPollDelay(st({ status: 'BUILDING' }), 0), POLL_FAST_MS);
  // The status route queues an EMPTY store by itself, so it is polled too.
  assert.equal(nextPollDelay(st({ status: 'EMPTY' }), 0), POLL_FAST_MS);
  assert.equal(nextPollDelay(st({ has_error: true, queued: true }), 0), POLL_FAST_MS);
  assert.equal(nextPollDelay(st({ has_error: true, building: true }), 0), POLL_FAST_MS);
  // A failure with nothing waiting is left to the worker's own retry.
  assert.equal(nextPollDelay(st({ status: 'EMPTY', has_error: true }), 0), null);
});

test('error kind: throttle, app off, network, anything else', () => {
  assert.equal(indexErrorKind({ status: 429, message: 'ThrottlerException: Too Many Requests' }), 'rateLimited');
  assert.equal(indexErrorKind({ status: 403, code: 'STORE_APP_NOT_ENABLED' }), 'notEnabled');
  assert.equal(indexErrorKind({ status: 500 }), 'generic');
  assert.equal(indexErrorKind({ status: 403, code: 'FORBIDDEN' }), 'generic');
  assert.equal(indexErrorKind(new TypeError('Failed to fetch')), 'network');
  assert.equal(indexErrorKind(null), 'network');
  assert.equal(indexErrorKind('boom'), 'network');
});

test('registry: smart_search is a visible app for any store type, without a settings page', () => {
  assert.ok(isStoreAppKey('smart_search'));
  assert.ok(STORE_APP_KEYS.includes('smart_search'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('smart_search'));
  assert.equal(STORE_APPS.smart_search.key, 'smart_search');
  assert.equal(STORE_APPS.smart_search.requiresIndependent, false);
  assert.deepEqual(STORE_APPS.smart_search.dependsOn, []);
  // The index block sits on the app card itself.
  assert.equal(STORE_APP_HREFS.smart_search, null);
});

test('strings: same keys in all six locales, none empty, every key the card reads', () => {
  const reference = leaves(messages('en').creator.smartSearch).sort();
  const used = [
    'title',
    ...['ready', 'building', 'queued', 'failed', 'empty'].map((p) => `phase.${p}`),
    ...['ready', 'building', 'queued', 'failed', 'empty', 'refreshing'].map((p) => `hint.${p}`),
    'documents',
    'documentsHint',
    'builtAt',
    'neverBuilt',
    'rebuild',
    'refresh',
    'retry',
    'rebuildRequested',
    'stalled',
    ...['rateLimited', 'notEnabled', 'network', 'generic'].map((k) => `errors.${k}`),
    'semantic.title',
    'semantic.toggleLabel',
    'semantic.toggleHint',
    ...['off', 'empty', 'building', 'ready', 'waiting', 'failed', 'unavailable'].map((p) => `semantic.phase.${p}`),
    ...['empty', 'building', 'ready', 'waiting', 'failed', 'unavailable'].map((p) => `semantic.hint.${p}`),
    'semantic.vectors',
    'semantic.pending',
    'semantic.builtAt',
    'semantic.saveFailed',
  ].sort();
  assert.deepEqual(reference, used);
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    assert.deepEqual(leaves(m.creator.smartSearch).sort(), reference, locale);
    for (const p of reference) {
      const text = get(m.creator.smartSearch, p);
      assert.ok(typeof text === 'string' && text.trim().length > 0, `${locale}: ${p}`);
      // No ICU arguments in this namespace: a stray brace would throw at render.
      assert.ok(!/[{}]/.test(text), `${locale}: ${p}`);
    }
    for (const k of ['name', 'description']) {
      const text = get(m, `creator.apps.items.smart_search.${k}`);
      assert.ok(typeof text === 'string' && text.trim().length > 0, `${locale}: items.smart_search.${k}`);
    }
  }
});

test('strings: translations are not copies of English', () => {
  const en = messages('en').creator.smartSearch;
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const m = messages(locale).creator.smartSearch;
    for (const p of ['title', 'rebuild', 'hint.ready', 'errors.rateLimited', 'errors.generic']) {
      assert.notEqual(get(m, p), get(en, p), `${locale}: ${p}`);
    }
  }
});

const sem = {
  enabled: true, available: true, status: 'READY', building: false, waiting_window: false,
  window_utc: { start_hour: 1, end_hour: 5 }, vector_count: 5, pending_count: 0,
  built_at: '2026-12-26T10:00:00.000Z', has_error: false, model: 'me5s-q8-v1',
};

test('semantic: missing key means not offered', () => {
  assert.equal(normalizeSemanticStatus(base), null);
  assert.equal(normalizeSemanticStatus({ ...base, semantic: { ...sem, status: 'x' } }), null);
  assert.equal(normalizeSemanticStatus({ ...base, semantic: sem }).vector_count, 5);
});

test('semantic: phase rule and polling', () => {
  const p = (o) => semanticPhase({ ...sem, ...o });
  assert.equal(p({ available: false, enabled: true }), 'unavailable');
  assert.equal(p({ enabled: false, status: 'OFF' }), 'off');
  assert.equal(p({ building: true }), 'building');
  assert.equal(p({ has_error: true }), 'failed');
  assert.equal(p({ waiting_window: true, status: 'EMPTY' }), 'waiting');
  assert.equal(p({}), 'ready');
  assert.equal(p({ status: 'BUILDING' }), 'building');
  assert.equal(p({ status: 'EMPTY' }), 'empty');
  assert.equal(semanticNeedsPoll({ ...sem, status: 'BUILDING' }), true);
  assert.equal(semanticNeedsPoll({ ...sem, status: 'EMPTY', waiting_window: true }), false);
  assert.equal(semanticNeedsPoll(sem), false);
});

test('semantic: settings body always carries all three keys', () => {
  assert.deepEqual(smartSearchSettingsBody({}, { semantic: true }), { settings: { suggest: true, min_chars: 2, semantic: true } });
  assert.deepEqual(smartSearchSettingsBody({ suggest: false, min_chars: 3 }, { semantic: false }).settings, { suggest: false, min_chars: 3, semantic: false });
  // The API only accepts 2..5 on a save: a stored value outside it is sent as the default.
  for (const stored of [0, 1, 6, 99, -3, 2.5, '3', null]) {
    assert.equal(smartSearchSettingsBody({ min_chars: stored }, { semantic: true }).settings.min_chars, 2, String(stored));
  }
  for (const stored of [2, 3, 4, 5]) {
    assert.equal(smartSearchSettingsBody({ min_chars: stored }, { semantic: true }).settings.min_chars, stored);
  }
});
