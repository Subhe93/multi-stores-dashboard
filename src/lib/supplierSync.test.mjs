// Supplier catalog screens (store app `supplier_sync`, phase 1): pure logic
// of the connection form, the dry-run card and the report view.
// Run: node --experimental-strip-types --test src/lib/supplierSync.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONNECTION_STATUSES,
  MAX_MODEL_LIMIT,
  RUN_STATUSES,
  SUPPLIER_SYNC_BASE,
  canVerify,
  connectionBadgeClass,
  credentialIssues,
  credentialsBody,
  dryRunBlocker,
  dryRunBody,
  formatCount,
  formatDateTime,
  isRunActive,
  issueLevelKey,
  issuesQuery,
  languageLabel,
  normalizeConnection,
  normalizeConnector,
  normalizeIssuesPage,
  normalizeOverview,
  normalizeReport,
  normalizeRun,
  normalizeRunsPage,
  pageCount,
  parseModelLimit,
  rowMismatchTotal,
  progressPercent,
  runBadgeClass,
  runErrorCode,
  runStage,
  runsQuery,
  settingsBody,
  settingsDirty,
  settingsFromConnection,
  showRunnerMissing,
  supplierCodeKey,
  supplierErrorKey,
  supplierSyncVisible,
} from './supplierSync.ts';

const FIELDS = [
  { name: 'username', secret: false, maxLength: 128 },
  { name: 'password', secret: true, maxLength: 256 },
];

// Shape of the API answers (PHASE1-DESIGN 3.3), with fields that must never
// reach the screen state added on purpose.
const RAW_CONNECTION = {
  connector_key: 'roly',
  status: 'ACTIVE',
  credentials_saved: true,
  username_hint: 'sy***r@example.test',
  credentials_set_at: '2026-12-09T10:00:00.000Z',
  last_verified_at: '2026-12-09T10:00:05.000Z',
  last_check_at: '2026-12-09T10:00:05.000Z',
  last_error_code: null,
  config: { catalog: 'roly_stamina', include_outlet: false, source_langs: ['en-GB'], pause_ms: 1000, detail_batch: 25 },
  credentials_enc: 'v1:AAAA',
  username: 'synthetic-user@example.test',
  password: 'synthetic-password',
  access_token: 'synthetic-token',
};

const RAW_RUN = {
  id: 'run_1',
  kind: 'IMPORT',
  mode: 'DRY_RUN',
  status: 'RUNNING',
  options: { outlet: 'compare', langs: ['en-GB'], model_limit: null, stock_sample: true },
  progress: { stage: 'details', done: 50, total: 200 },
  stats: { detailed: 50, variants: 300, calls: { total: 9 } },
  issue_count: 4,
  error: null,
  attempt: 1,
  heartbeat_at: '2026-12-09T10:01:00.000Z',
  created_at: '2026-12-09T10:00:00.000Z',
  started_at: '2026-12-09T10:00:10.000Z',
  finished_at: null,
  has_report: false,
};

const RAW_OVERVIEW = {
  connectors: [
    {
      key: 'roly',
      name_key: 'supplierSync.connectors.roly',
      credential_fields: [
        { name: 'username', labelKey: 'supplierSync.connection.username', secret: false, maxLength: 128 },
        { name: 'password', labelKey: 'supplierSync.connection.password', secret: true, maxLength: 256 },
        { name: 'token', labelKey: 'x', secret: true, maxLength: 10 },
      ],
      catalogs: ['roly_stamina', 'roly', 'stamina'],
      languages: ['en-GB', 'sv-SE', 'nb-NO'],
      shapes_source: 'synthetic',
    },
  ],
  connection: RAW_CONNECTION,
  runner: { last_seen_at: null, seen_recently: false },
  active_run: RAW_RUN,
  last_finished_run: null,
};

const hasNo = (value, needles) => {
  const text = JSON.stringify(value);
  for (const needle of needles) assert.ok(!text.includes(needle), `leaked: ${needle}`);
};

test('the routes live under the store session path', () => {
  assert.equal(SUPPLIER_SYNC_BASE, '/stores/my/supplier-sync');
});

test('a normalized connection keeps the masked name and drops every secret-like field', () => {
  const view = normalizeConnection(RAW_CONNECTION);
  assert.equal(view.status, 'ACTIVE');
  assert.equal(view.credentials_saved, true);
  assert.equal(view.username_hint, 'sy***r@example.test');
  assert.deepEqual(view.config, { catalog: 'roly_stamina', include_outlet: false, source_langs: ['en-GB'] });
  assert.deepEqual(Object.keys(view).sort(), [
    'config',
    'connector_key',
    'credentials_saved',
    'credentials_set_at',
    'last_check_at',
    'last_error_code',
    'last_verified_at',
    'status',
    'username_hint',
  ]);
  hasNo(view, ['v1:AAAA', 'synthetic-user@example.test', 'synthetic-password', 'synthetic-token']);
  hasNo(normalizeOverview(RAW_OVERVIEW), ['v1:AAAA', 'synthetic-user@example.test', 'synthetic-password', 'synthetic-token']);
});

test('a connection of an unexpected form is rejected or made safe', () => {
  assert.equal(normalizeConnection(null), null);
  assert.equal(normalizeConnection({}), null);
  assert.equal(normalizeConnection('roly'), null);
  const odd = normalizeConnection({ connector_key: 'roly', status: 'WHATEVER', credentials_saved: 'yes', config: null });
  assert.equal(odd.status, 'UNVERIFIED');
  assert.equal(odd.credentials_saved, false);
  assert.equal(odd.username_hint, null);
  assert.deepEqual(odd.config, { catalog: '', include_outlet: false, source_langs: [] });
});

test('the connector keeps only the user name and password fields', () => {
  const connector = normalizeConnector(RAW_OVERVIEW.connectors[0]);
  assert.deepEqual(connector.credential_fields, FIELDS);
  assert.deepEqual(connector.catalogs, ['roly_stamina', 'roly', 'stamina']);
  assert.equal(connector.shapes_source, 'synthetic');
  assert.equal(normalizeConnector({ key: 'roly', shapes_source: 'probe' }).shapes_source, 'probe');
  // Anything but "probe" is treated as not confirmed.
  assert.equal(normalizeConnector({ key: 'roly', shapes_source: 'real' }).shapes_source, 'synthetic');
  assert.equal(normalizeConnector({}), null);
});

test('the overview: connectors, connection, runner and runs', () => {
  const overview = normalizeOverview(RAW_OVERVIEW);
  assert.equal(overview.connectors.length, 1);
  assert.equal(overview.connection.connector_key, 'roly');
  assert.deepEqual(overview.runner, { last_seen_at: null, seen_recently: false });
  assert.equal(overview.active_run.id, 'run_1');
  assert.equal(overview.last_finished_run, null);
  assert.equal(normalizeOverview(null), null);
  assert.equal(normalizeOverview([]), null);
  const empty = normalizeOverview({ connectors: [], connection: null });
  assert.deepEqual(empty.connectors, []);
  assert.equal(empty.connection, null);
  assert.equal(empty.active_run, null);
});

test('a run: counters from the stats, the error as a code only', () => {
  const run = normalizeRun(RAW_RUN);
  assert.equal(run.status, 'RUNNING');
  assert.deepEqual(run.progress, { stage: 'details', done: 50, total: 200 });
  assert.equal(run.models, 50);
  assert.equal(run.variants, 300);
  assert.equal(run.issue_count, 4);
  assert.equal(run.error_code, null);
  assert.deepEqual(run.options, { outlet: 'compare', model_limit: null });

  const failed = normalizeRun({ ...RAW_RUN, status: 'FAILED', error: 'SUPPLIER_SHAPE_MISMATCH: POST model: products is not an array' });
  assert.equal(failed.error_code, 'SUPPLIER_SHAPE_MISMATCH');
  // The raw text is never kept.
  assert.ok(!JSON.stringify(failed).includes('products is not an array'));
  assert.equal(normalizeRun({ ...RAW_RUN, error: 'something odd happened' }).error_code, 'INTERNAL_ERROR');
  assert.equal(normalizeRun({ ...RAW_RUN, stats: null }).models, null);
  assert.equal(normalizeRun({ status: 'RUNNING' }), null);
  assert.equal(normalizeRun({ ...RAW_RUN, status: 'NOPE' }).status, 'QUEUED');
});

test('runErrorCode reads the code prefix only', () => {
  assert.equal(runErrorCode('RUN_ATTEMPTS_EXHAUSTED: the runner stopped 3 times'), 'RUN_ATTEMPTS_EXHAUSTED');
  assert.equal(runErrorCode('SUPPLIER_TIMEOUT'), 'SUPPLIER_TIMEOUT');
  assert.equal(runErrorCode('lowercase: no'), null);
  assert.equal(runErrorCode(''), null);
  assert.equal(runErrorCode(null), null);
});

test('pages of runs and issues', () => {
  const runs = normalizeRunsPage({ items: [RAW_RUN, { nope: true }], total: 12, page: 2, limit: 10 });
  assert.equal(runs.items.length, 1);
  assert.equal(runs.total, 12);
  assert.equal(runs.page, 2);
  assert.deepEqual(normalizeRunsPage(null), { items: [], total: 0, page: 1, limit: 10 });
  const issues = normalizeIssuesPage({
    items: [{ id: 'i1', level: 'WARN', code: 'ZERO_PRICE', supplier_ref: 'R123', message: 'price is zero', created_at: '2026-12-09T10:00:00.000Z' }],
    total: 1,
    page: 1,
    limit: 25,
  });
  assert.deepEqual(issues.items[0], {
    id: 'i1',
    level: 'WARN',
    code: 'ZERO_PRICE',
    supplier_ref: 'R123',
    message: 'price is zero',
    created_at: '2026-12-09T10:00:00.000Z',
  });
  assert.equal(pageCount(0, 25), 1);
  assert.equal(pageCount(26, 25), 2);
  assert.equal(pageCount(50, 25), 2);
});

const RAW_REPORT = {
  v: 1,
  shapes_source: 'synthetic',
  connector: 'roly',
  catalog: 'roly_stamina',
  langs: ['en-GB'],
  outlet_mode: 'compare',
  complete: true,
  model_limit: null,
  failed_code: null,
  calls: { total: 164, retries: 2, failed: 0, bytes: 1, ms_total: 2, by_endpoint: { 'POST token': { n: 1, ms_max: 3, bytes_max: 4 }, 'POST model': { n: 160 } } },
  counts: {
    models: { listed: 47, detailed: 46, not_returned: 1, duplicates: 0, by_origin: {}, by_gender: {}, by_family_top: [] },
    variants: { total: 280, orphan: 1, duplicates: 2, per_model: { min: 1, median: 6, p95: 12, max: 14 }, ean_missing: 3 },
    categories: { tree: 6, top_level: 2, linked_models: 40, unknown_links: 1 },
    images: { distinct: 500, model_gallery: 200, variant: 280, measure: 20, by_host: {}, dropped_foreign_host: 2, models_without_image: 1 },
    price: { currency_assumed: 'EUR', min: '1.20', median: '4.50', max: '39.90', unparsed: 1, missing: 2 },
    zero_price: { variants: 5, models_all_zero: 1 },
    outlet: { measured: true, models: 3, variants: 18 },
    stock_sample: { asked: 100, returned: 98 },
  },
  ledger_diff: {
    models: { new: 46, changed: 0, unchanged: 0, missing: 0 },
    variants: { new: 280, changed: 0, unchanged: 0, missing: 0 },
    categories: { new: 6, changed: 0, unchanged: 0, missing: 0 },
  },
  shape: {
    fatal: null,
    row_mismatches: { models: 0, variants: 2, categories: 0 },
    unknown_fields: [{ level: 'products[]', field: 'UNITS_PACK', count: 280, types: ['number'] }],
    missing_expected_fields: [{ level: 'models[]', field: 'VIDEO' }],
    language_fallback_models: 4,
  },
  samples: {
    models: [{ code: 'M1', title: 'Synthetic tee', origin: null, gender: 'unisex', family: 'tees', variants: 6, images: 4, price_min: '1.20', price_max: '2.40', zero_price_variants: 0, category_ids: ['c1'], description_chars: 120, outlet: false }],
    variants: [{ sku: 'M1-01-S', model: 'M1', color: 'White', size: 'S', price: '1.20', ean: null }],
    zero_price: [{ sku: 'M2-01-S', model: 'M2', color: 'Black', size: 'S', price: '0', ean: null }],
    outlet: [],
    mismatches: [{ where: 'POST model', path: 'products[3].PRICE', expected: 'number|string', actual: 'object' }],
  },
  issues: { total: 9, stored: 9, truncated: false, by_level: { WARN: 7, ERROR: 2 }, by_code: { ZERO_PRICE: 5, ROW_SHAPE: 2, ORPHAN_VARIANT: 1, MISSING_IMAGE: 1 } },
  // Not part of the report contract: must not survive.
  token: 'synthetic-token',
};

test('the report: counts, diff, shape, samples and issues', () => {
  const report = normalizeReport(RAW_REPORT);
  assert.equal(report.shapes_source, 'synthetic');
  assert.equal(report.complete, true);
  assert.equal(report.counts.models.detailed, 46);
  assert.equal(report.counts.models.listed, 47);
  assert.equal(report.counts.variants.total, 280);
  assert.deepEqual(report.counts.variants.per_model, { min: 1, median: 6, p95: 12, max: 14 });
  assert.equal(report.counts.categories.tree, 6);
  assert.equal(report.counts.images.distinct, 500);
  assert.deepEqual(report.counts.price, { currency: 'EUR', min: '1.20', median: '4.50', max: '39.90', unparsed: 1, missing: 2 });
  assert.deepEqual(report.counts.zero_price, { variants: 5, models_all_zero: 1 });
  assert.deepEqual(report.counts.outlet, { measured: true, models: 3, variants: 18 });
  assert.deepEqual(report.ledger_diff.models, { new: 46, changed: 0, unchanged: 0, missing: 0 });
  assert.deepEqual(report.calls.by_endpoint, [
    { endpoint: 'POST token', n: 1 },
    { endpoint: 'POST model', n: 160 },
  ]);
  assert.equal(report.shape.fatal, null);
  assert.deepEqual(report.shape.unknown_fields, [{ level: 'products[]', field: 'UNITS_PACK', count: 280, types: ['number'] }]);
  assert.deepEqual(report.shape.missing_expected_fields, [{ level: 'models[]', field: 'VIDEO' }]);
  assert.equal(report.samples.models[0].title, 'Synthetic tee');
  assert.equal(report.samples.variants[0].ean, null);
  // Zero-price samples are VARIANT rows (sku, model, colour, size).
  assert.deepEqual(report.samples.zero_price, [{ sku: 'M2-01-S', model: 'M2', color: 'Black', size: 'S', price: '0', ean: null }]);
  // Every answer kind counts toward the total of rows that did not fit.
  assert.deepEqual(report.shape.row_mismatches, { list: 0, models: 0, variants: 2, categories: 0, stock: 0 });
  assert.equal(rowMismatchTotal({ list: 1, models: 2, variants: 3, categories: 4, stock: 5 }), 15);
  assert.equal(report.samples.mismatches[0].path, 'products[3].PRICE');
  assert.deepEqual(report.issues.by_code, { ZERO_PRICE: 5, ROW_SHAPE: 2, ORPHAN_VARIANT: 1, MISSING_IMAGE: 1 });
  hasNo(report, ['synthetic-token']);
});

test('a failed or trimmed report still renders; another version does not', () => {
  const fatal = normalizeReport({
    v: 1,
    failed_code: 'SUPPLIER_SHAPE_MISMATCH',
    trimmed: true,
    shape: { fatal: { where: 'POST model', path: 'products', expected: 'array', actual: 'undefined', keys_found: ['models'] } },
  });
  assert.equal(fatal.failed_code, 'SUPPLIER_SHAPE_MISMATCH');
  assert.equal(fatal.trimmed, true);
  assert.equal(fatal.complete, false);
  assert.deepEqual(fatal.shape.fatal, { where: 'POST model', path: 'products', expected: 'array', actual: 'undefined' });
  assert.equal(fatal.counts.models.detailed, 0);
  assert.equal(fatal.counts.outlet.measured, false);
  assert.deepEqual(fatal.samples.models, []);
  assert.deepEqual(fatal.issues.by_code, {});
  // A price sent as a number is shown as text; "probe" lifts the banner.
  assert.equal(normalizeReport({ v: 1, shapes_source: 'probe' }).shapes_source, 'probe');
  assert.equal(normalizeReport({ v: 1, counts: { price: { min: 3.5 } } }).counts.price.min, '3.5');
  assert.equal(normalizeReport({ v: 2 }), null);
  assert.equal(normalizeReport(null), null);
});

test('visibility: an independent store with the app available AND enabled, nothing else', () => {
  const row = (available, enabled) => [{ key: 'ab_testing', available: true, enabled: true }, { key: 'supplier_sync', available, enabled }];
  assert.equal(supplierSyncVisible(row(true, true), 'INDEPENDENT'), true);
  // Available but switched off, or a raw toggle without availability.
  assert.equal(supplierSyncVisible(row(true, false), 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible(row(false, true), 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible(row(false, false), 'INDEPENDENT'), false);
  // No row at all (every store that never got the app).
  assert.equal(supplierSyncVisible([{ key: 'ab_testing', available: true, enabled: true }], 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible([], 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible(null, 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible(undefined, 'INDEPENDENT'), false);
  // A marketplace store, or a store type not known yet.
  assert.equal(supplierSyncVisible(row(true, true), 'MARKETPLACE'), false);
  assert.equal(supplierSyncVisible(row(true, true), null), false);
});

test('badges exist for every status', () => {
  for (const status of CONNECTION_STATUSES) assert.match(connectionBadgeClass(status), /^bg-/);
  for (const status of RUN_STATUSES) assert.match(runBadgeClass(status), /^bg-/);
  assert.equal(issueLevelKey('WARN'), 'WARN');
  assert.equal(issueLevelKey('FATAL'), 'INFO');
});

test('run state: active, stage, percent', () => {
  assert.equal(isRunActive({ status: 'QUEUED' }), true);
  assert.equal(isRunActive({ status: 'RUNNING' }), true);
  assert.equal(isRunActive({ status: 'SUCCEEDED' }), false);
  assert.equal(isRunActive({ status: 'FAILED' }), false);
  assert.equal(isRunActive({ status: 'CANCELLED' }), false);
  assert.equal(isRunActive(null), false);
  assert.equal(runStage({ progress: { stage: 'details', done: 1, total: 2 } }), 'details');
  assert.equal(runStage({ progress: { stage: 'unknown', done: 1, total: 2 } }), null);
  assert.equal(runStage({ progress: null }), null);
  assert.equal(progressPercent({ status: 'RUNNING', progress: { stage: 'details', done: 50, total: 200 } }), 25);
  assert.equal(progressPercent({ status: 'RUNNING', progress: { stage: 'details', done: 500, total: 200 } }), 100);
  // No total yet (signing in), queued, or finished: indeterminate.
  assert.equal(progressPercent({ status: 'RUNNING', progress: { stage: 'token', done: 0, total: 0 } }), null);
  assert.equal(progressPercent({ status: 'QUEUED', progress: null }), null);
  assert.equal(progressPercent({ status: 'SUCCEEDED', progress: { stage: 'finalize', done: 5, total: 5 } }), null);
  assert.equal(progressPercent(null), null);
});

test('the "runner is not running" notice: for a queued or running run without a recent heartbeat', () => {
  const overview = (status, seen) => ({ active_run: status ? { status } : null, runner: { last_seen_at: null, seen_recently: seen } });
  assert.equal(showRunnerMissing(overview('QUEUED', false)), true);
  assert.equal(showRunnerMissing(overview('QUEUED', true)), false);
  // A running run whose runner died: the owner must see why nothing moves.
  assert.equal(showRunnerMissing(overview('RUNNING', false)), true);
  assert.equal(showRunnerMissing(overview('RUNNING', true)), false);
  assert.equal(showRunnerMissing(overview('SUCCEEDED', false)), false);
  assert.equal(showRunnerMissing(overview(null, false)), false);
  assert.equal(showRunnerMissing(null), false);
});

test('verify is off after a rejected login, and a run tells when a stop was asked', () => {
  const connection = (status, saved = true) => ({ status, credentials_saved: saved });
  assert.equal(canVerify(connection('UNVERIFIED')), true);
  assert.equal(canVerify(connection('ACTIVE')), true);
  // The API refuses it (SUPPLIER_NEEDS_RECONNECT): the login must be saved again.
  assert.equal(canVerify(connection('NEEDS_RECONNECT')), false);
  assert.equal(canVerify(connection('DISABLED', false)), false);
  assert.equal(canVerify(null), false);
  assert.equal(normalizeRun({ id: 'r1', status: 'RUNNING', cancel_requested: true }).cancel_requested, true);
  assert.equal(normalizeRun({ id: 'r1', status: 'RUNNING' }).cancel_requested, false);
  const has = () => false;
  assert.deepEqual(supplierCodeKey('RUN_ABANDONED', has), { namespace: 'runErrors', key: 'RUN_ABANDONED' });
  assert.deepEqual(supplierCodeKey('SUPPLIER_APP_OFF', has), { namespace: 'runErrors', key: 'SUPPLIER_APP_OFF' });
});

test('start is blocked until the connection is verified, and while a run is active', () => {
  const connection = (status, saved = true) => ({ status, credentials_saved: saved });
  assert.equal(dryRunBlocker({ connection: connection('ACTIVE'), active_run: null }), null);
  assert.equal(dryRunBlocker({ connection: connection('UNVERIFIED'), active_run: null }), 'needsVerified');
  assert.equal(dryRunBlocker({ connection: connection('NEEDS_RECONNECT'), active_run: null }), 'needsVerified');
  assert.equal(dryRunBlocker({ connection: connection('DISABLED', false), active_run: null }), 'needsVerified');
  assert.equal(dryRunBlocker({ connection: connection('ACTIVE', false), active_run: null }), 'needsVerified');
  assert.equal(dryRunBlocker({ connection: null, active_run: null }), 'needsVerified');
  assert.equal(dryRunBlocker({ connection: connection('ACTIVE'), active_run: { status: 'QUEUED' } }), 'runActive');
  assert.equal(dryRunBlocker(null), 'needsVerified');
});

test('errors: the code when a sentence exists, never the raw text', () => {
  const has = (code) => code === 'SUPPLIER_AUTH_REJECTED' || code === 'generic';
  assert.equal(supplierErrorKey({ code: 'SUPPLIER_AUTH_REJECTED', message: 'raw' }, has), 'SUPPLIER_AUTH_REJECTED');
  assert.equal(supplierErrorKey({ code: 'SOMETHING_NEW', message: 'username must be shorter than 128' }, has), 'generic');
  assert.equal(supplierErrorKey(new Error('username should not be empty'), has), 'generic');
  assert.equal(supplierErrorKey(null, has), 'generic');
  const coded = Object.assign(new Error('raw'), { code: 'SUPPLIER_AUTH_REJECTED' });
  assert.equal(supplierErrorKey(coded, has), 'SUPPLIER_AUTH_REJECTED');
  assert.deepEqual(supplierCodeKey('SUPPLIER_AUTH_REJECTED', has), { namespace: 'errors', key: 'SUPPLIER_AUTH_REJECTED' });
  assert.deepEqual(supplierCodeKey('UNKNOWN_CODE', has), { namespace: 'errors', key: 'generic' });
  assert.deepEqual(supplierCodeKey(null, has), { namespace: 'errors', key: 'generic' });
  // The runner's own codes have their sentences in the feature namespace.
  assert.deepEqual(supplierCodeKey('INTERNAL_ERROR', has), { namespace: 'runErrors', key: 'INTERNAL_ERROR' });
  assert.deepEqual(supplierCodeKey('RUN_ATTEMPTS_EXHAUSTED', has), { namespace: 'runErrors', key: 'RUN_ATTEMPTS_EXHAUSTED' });
});

test('the login form: friendly problems before any request', () => {
  assert.deepEqual(credentialIssues(FIELDS, { username: '', password: '' }), ['usernameRequired', 'passwordRequired']);
  assert.deepEqual(credentialIssues(FIELDS, { username: '   ', password: 'x' }), ['usernameRequired']);
  assert.deepEqual(credentialIssues(FIELDS, { username: 'api-user', password: '' }), ['passwordRequired']);
  assert.deepEqual(credentialIssues(FIELDS, { username: 'u'.repeat(129), password: 'p'.repeat(257) }), ['usernameTooLong', 'passwordTooLong']);
  assert.deepEqual(credentialIssues(FIELDS, { username: 'u'.repeat(128), password: 'p'.repeat(256) }), []);
  // Without a field list the API limits apply.
  assert.deepEqual(credentialIssues([], { username: 'u'.repeat(129), password: 'p' }), ['usernameTooLong']);
  // A password of spaces is taken as typed.
  assert.deepEqual(credentialIssues(FIELDS, { username: 'api-user', password: '   ' }), []);
});

test('the login body: user name trimmed, password exactly as typed, nothing else', () => {
  assert.deepEqual(credentialsBody('roly', { username: '  api-user ', password: ' p a s s ' }), {
    connector_key: 'roly',
    username: 'api-user',
    password: ' p a s s ',
  });
});

test('settings: defaults from the connector, a body without any login field', () => {
  const connector = { catalogs: ['roly_stamina', 'roly', 'stamina'], languages: ['en-GB', 'sv-SE'] };
  assert.deepEqual(settingsFromConnection(null, connector), { catalog: 'roly_stamina', include_outlet: false, language: 'en-GB' });
  const stored = settingsFromConnection({ config: { catalog: 'stamina', include_outlet: true, source_langs: ['sv-SE'] } }, connector);
  assert.deepEqual(stored, { catalog: 'stamina', include_outlet: true, language: 'sv-SE' });
  // A stored value the connector no longer offers falls back to the first one.
  assert.deepEqual(settingsFromConnection({ config: { catalog: 'gone', include_outlet: false, source_langs: ['xx-XX'] } }, connector), {
    catalog: 'roly_stamina',
    include_outlet: false,
    language: 'en-GB',
  });
  const body = settingsBody('roly', stored);
  assert.deepEqual(body, { connector_key: 'roly', config: { catalog: 'stamina', include_outlet: true, source_langs: ['sv-SE'] } });
  assert.ok(!('username' in body) && !('password' in body));
  assert.equal(settingsDirty(stored, { ...stored }), false);
  assert.equal(settingsDirty(stored, { ...stored, include_outlet: false }), true);
  assert.equal(settingsDirty(stored, { ...stored, language: 'en-GB' }), true);
});

test('the model limit field', () => {
  assert.equal(MAX_MODEL_LIMIT, 5000);
  assert.equal(parseModelLimit(''), null);
  assert.equal(parseModelLimit('  '), null);
  assert.equal(parseModelLimit('25'), 25);
  assert.equal(parseModelLimit(' 5000 '), 5000);
  assert.equal(parseModelLimit('0'), 'invalid');
  assert.equal(parseModelLimit('5001'), 'invalid');
  assert.equal(parseModelLimit('2.5'), 'invalid');
  assert.equal(parseModelLimit('-3'), 'invalid');
  assert.equal(parseModelLimit('abc'), 'invalid');
});

test('the dry-run body: always a dry run, outlet mode from the two switches', () => {
  assert.deepEqual(dryRunBody({ countOutlet: true, includeOutlet: false, modelLimit: null }), {
    kind: 'IMPORT',
    mode: 'DRY_RUN',
    options: { outlet: 'compare' },
  });
  assert.deepEqual(dryRunBody({ countOutlet: false, includeOutlet: true, modelLimit: 25 }).options, { outlet: 'include', model_limit: 25 });
  assert.deepEqual(dryRunBody({ countOutlet: false, includeOutlet: false, modelLimit: null }).options, { outlet: 'exclude' });
  for (const countOutlet of [true, false]) {
    const body = dryRunBody({ countOutlet, includeOutlet: true, modelLimit: 1 });
    assert.equal(body.kind, 'IMPORT');
    assert.equal(body.mode, 'DRY_RUN');
  }
});

test('queries of the lists', () => {
  assert.equal(runsQuery(1), '?page=1&limit=10');
  assert.equal(runsQuery(0), '?page=1&limit=10');
  assert.equal(issuesQuery({ page: 2 }), '?page=2&limit=25');
  assert.equal(issuesQuery({ level: 'ERROR', code: 'ZERO_PRICE', page: 1 }), '?level=ERROR&code=ZERO_PRICE&page=1&limit=25');
  // Values outside the known forms are not sent.
  assert.equal(issuesQuery({ level: 'all', code: 'bad code!', page: 1 }), '?page=1&limit=25');
});

test('formatting', () => {
  assert.equal(formatCount(1234567, 'en'), '1,234,567');
  assert.equal(formatCount(0, 'en'), '0');
  assert.equal(formatCount(null, 'en'), '–');
  assert.equal(formatCount(undefined, 'en'), '–');
  assert.equal(formatCount(12, 'not a locale'), '12');
  assert.equal(formatDateTime(null, 'en'), null);
  assert.equal(formatDateTime('not a date', 'en'), null);
  assert.match(formatDateTime('2026-12-09T10:00:00.000Z', 'en'), /2026/);
  assert.match(languageLabel('en-GB', 'en'), /English.*· en-GB$/);
  assert.equal(languageLabel('not a tag!', 'en'), 'not a tag!');
});
