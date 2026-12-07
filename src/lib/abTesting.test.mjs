// M181: pure logic of the A/B experiments screens (normalizers, status rules
// for admin vs owner, snippets, byte counter, results state), and the
// contracts of the API client and the main components.
// Run: node --experimental-strip-types --test src/lib/abTesting.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AB_CODE_MAX_BYTES, AB_MAX_PRODUCTS, AB_MIN_DAYS, AB_MIN_VISITORS_PER_VARIANT, validateAbCode } from '@multi-stores/core/ab-testing';
import {
  AB_EMPTY_FORM,
  AB_ERROR_CODES,
  AB_OWNER_STATUSES,
  AB_PRICE_SECTION_KEY,
  AB_SNIPPETS,
  AB_STATUSES,
  abAllowedActions,
  abCan,
  abCodeBoxState,
  abDailyPairs,
  abEditableFields,
  abErrorDetail,
  abErrorField,
  abFieldEditable,
  abFormDirty,
  abFormFromDetail,
  abFormProblem,
  abListQuery,
  abListStatuses,
  abLiveCodeWarnings,
  abOwnerRole,
  abPatchBody,
  abPreselectedStore,
  abTransitionSavesFirst,
  abPreviewUrl,
  abRatePercent,
  abReferencesPrice,
  abSampleProgress,
  abSnippetSections,
  abStartBlocker,
  abStepUpBody,
  abStepUpRequired,
  abStoreOrigin,
  abPreviewOrigin,
  abVerdict,
  abWarningTone,
  buildAbSnippet,
  insertAbSnippet,
  normalizeExperimentDetail,
  normalizeExperimentSummary,
  normalizeExperimentsPage,
  normalizeOwnerSettings,
  normalizePickerProducts,
  normalizeResults,
  normalizeSections,
  normalizeSplit,
  normalizeStoreSettings,
} from './abTesting.ts';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

const SECTION = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'a'.repeat(64);

const summary = (over = {}) => ({
  id: 'exp-1',
  store_id: 'store-1',
  store_name: 'Sample store',
  store_slug: 'sample',
  name: 'Button colour',
  status: 'RUNNING',
  split_b: 50,
  goal: 'add_to_cart',
  products_count: 1,
  started_at: '2026-12-01T10:00:00.000Z',
  paused_at: null,
  ended_at: null,
  days_running: 5,
  visitors: { A: 40, B: 38 },
  created_at: '2026-11-30T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
  ...over,
});

const detail = (over = {}) => ({
  ...summary(),
  notes: null,
  css: `[data-section-id="${SECTION}"]{display:none!important}`,
  js: '',
  css_bytes: 78,
  js_bytes: 0,
  targets: [`[data-section-id="${SECTION}"]`],
  code_warnings: [],
  code_changed_at: null,
  products: [{ kind: 'product', id: 'p-1', title: 'Sample product', slug: 'sample-product', image_url: null, status: 'PUBLISHED' }],
  ended_by_role: null,
  app: { available: true, enabled: true },
  settings: { require_consent: false },
  preview_token: TOKEN,
  ...over,
});

const totals = (visitors, addToCart, over = {}) => ({
  visitors,
  add_to_cart: addToCart,
  checkout_started: 0,
  orders: 0,
  revenue: 0,
  add_to_cart_rate: visitors ? addToCart / visitors : null,
  ...over,
});

const results = (over = {}) => ({
  experiment: summary(),
  currency: 'SEK',
  goal: 'add_to_cart',
  thresholds: { min_days: 14, min_visitors_per_variant: 100 },
  days_running: 5,
  variants: { A: totals(40, 4), B: totals(38, 6) },
  enough_data: false,
  not_enough_reasons: ['days', 'sample'],
  probability_b_beats_a: null,
  daily: [],
  warnings: [],
  ...over,
});

// ─── Normalizers ─────────────────────────────────────────────────────────────

test('summary: a valid row is kept, a row without id or with an unknown status is dropped', () => {
  const row = normalizeExperimentSummary(summary());
  assert.equal(row.id, 'exp-1');
  assert.equal(row.status, 'RUNNING');
  assert.deepEqual(row.visitors, { A: 40, B: 38 });
  assert.equal(normalizeExperimentSummary({ ...summary(), id: '' }), null);
  assert.equal(normalizeExperimentSummary({ ...summary(), status: 'WON' }), null);
  assert.equal(normalizeExperimentSummary(null), null);
  assert.equal(normalizeExperimentSummary('x'), null);
});

test('summary: broken numbers never reach the table', () => {
  const row = normalizeExperimentSummary(summary({ split_b: 150, days_running: -3, visitors: { A: 'many', B: NaN }, products_count: 2.9 }));
  assert.equal(row.split_b, 50);
  assert.equal(row.days_running, 0);
  assert.deepEqual(row.visitors, { A: 0, B: 0 });
  assert.equal(row.products_count, 2);
  for (const bad of [0, 100, 49.5, '50', null]) assert.equal(normalizeSplit(bad), 50);
  assert.equal(normalizeSplit(1), 1);
  assert.equal(normalizeSplit(99), 99);
});

test('detail: the admin answer keeps the preview token, an owner answer has no such key', () => {
  const admin = normalizeExperimentDetail(detail());
  assert.equal(admin.preview_token, TOKEN);
  const ownerRaw = detail();
  delete ownerRaw.preview_token;
  const owner = normalizeExperimentDetail(ownerRaw);
  assert.equal('preview_token' in owner, false);
  assert.equal(owner.css, detail().css);
});

test('detail: products, warnings and flags are cleaned', () => {
  const d = normalizeExperimentDetail(
    detail({
      products: [{ kind: 'custom_product', id: 'c-1', title: 'Custom', slug: '', image_url: null, status: 'ACTIVE' }, { id: '' }, null],
      code_warnings: ['price_reference', 'made_up'],
      app: { available: 'yes', enabled: true },
      settings: { require_consent: 1 },
      ended_by_role: 'ROBOT',
      css_bytes: undefined,
    }),
  );
  assert.equal(d.products.length, 1);
  assert.equal(d.products[0].kind, 'custom_product');
  assert.equal(d.products[0].slug, null);
  assert.deepEqual(d.code_warnings, ['price_reference']);
  assert.deepEqual(d.app, { available: false, enabled: true });
  assert.equal(d.settings.require_consent, false);
  assert.equal(d.ended_by_role, null);
  // Missing byte count: computed here in UTF-8 bytes.
  assert.equal(d.css_bytes, Buffer.byteLength(detail().css, 'utf8'));
});

test('page: bad rows are dropped and the paging numbers are safe', () => {
  const page = normalizeExperimentsPage({ items: [summary(), { id: 'x' }, null], total: 1, page: 0, limit: 0 });
  assert.equal(page.items.length, 1);
  assert.equal(page.total, 1);
  assert.equal(page.page, 1);
  assert.equal(page.limit, 20);
  assert.deepEqual(normalizeExperimentsPage(undefined), { items: [], total: 0, page: 1, limit: 20 });
});

test('picker products: the busy experiment is kept, malformed rows are dropped', () => {
  const items = normalizePickerProducts({
    items: [
      { kind: 'product', id: 'p-1', title: 'One', slug: 'one', image_url: '/uploads/a.jpg', status: 'PUBLISHED', busy_experiment: { id: 'exp-9', name: 'Other test' } },
      { kind: 'product', id: 'p-2', title: 'Two', slug: 'two', image_url: null, status: 'PUBLISHED', busy_experiment: null },
      { kind: 'product' },
    ],
  });
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].busy_experiment, { id: 'exp-9', name: 'Other test' });
  assert.equal(items[1].busy_experiment, null);
  assert.deepEqual(normalizePickerProducts(null), []);
});

test('sections and store settings', () => {
  const s = normalizeSections({
    has_template: true,
    published_at: '2026-12-01T00:00:00.000Z',
    sections: [{ id: SECTION, section_key: 'product-buy', parent_id: null, sort_order: 2, is_hidden: false }, { section_key: 'x' }],
  });
  assert.equal(s.has_template, true);
  assert.equal(s.sections.length, 1);
  assert.deepEqual(normalizeSections(null), { has_template: false, published_at: null, sections: [] });
  assert.deepEqual(normalizeStoreSettings({ store_id: 's', app: { available: true, enabled: false }, settings: { require_consent: true } }), {
    store_id: 's',
    store_name: '',
    store_slug: '',
    store_public_host: null,
    app: { available: true, enabled: false },
    settings: { require_consent: true },
  });
  // The setting defaults to false.
  assert.equal(normalizeStoreSettings({ store_id: 's' }).settings.require_consent, false);
  assert.equal(normalizeStoreSettings(null), null);
});

test('results: numbers, thresholds and daily rows', () => {
  const r = normalizeResults(
    results({
      daily: [
        { day: '2026-12-02', variant: 'A', visitors: 10, add_to_cart: 1, checkout_started: 0, orders: 0, revenue: 0 },
        { day: '2026-12-02', variant: 'B', visitors: 9, add_to_cart: 2, checkout_started: 1, orders: 1, revenue: 199.5 },
        { day: 'yesterday', variant: 'A', visitors: 1 },
        { day: '2026-12-03', variant: 'C', visitors: 1 },
      ],
      thresholds: {},
    }),
  );
  assert.equal(r.daily.length, 2);
  assert.equal(r.daily[1].revenue, 199.5);
  assert.deepEqual(r.thresholds, { min_days: AB_MIN_DAYS, min_visitors_per_variant: AB_MIN_VISITORS_PER_VARIANT });
  assert.equal(r.variants.A.add_to_cart_rate, 0.1);
  assert.equal(normalizeResults({}), null);
  assert.equal(normalizeResults(null), null);
});

test('results: a probability is never shown without enough data', () => {
  const thin = normalizeResults(results({ enough_data: false, probability_b_beats_a: 0.97, not_enough_reasons: [] }));
  assert.equal(thin.probability_b_beats_a, null);
  // "Not enough" always names a reason.
  assert.deepEqual(thin.not_enough_reasons, ['days', 'sample']);
  assert.deepEqual(abVerdict(thin), { kind: 'not_enough', reasons: ['days', 'sample'] });

  const enough = normalizeResults(results({ enough_data: true, probability_b_beats_a: 0.8731, not_enough_reasons: ['days'] }));
  assert.equal(enough.probability_b_beats_a, 0.8731);
  assert.deepEqual(enough.not_enough_reasons, []);
  assert.deepEqual(abVerdict(enough), { kind: 'probability', percent: 87.3 });

  // Enough data but no probability from the API: still no invented number.
  const odd = normalizeResults(results({ enough_data: true, probability_b_beats_a: null }));
  assert.equal(abVerdict(odd).kind, 'not_enough');
  // Out-of-range values are clamped.
  assert.equal(normalizeResults(results({ enough_data: true, probability_b_beats_a: 3 })).probability_b_beats_a, 1);
});

test('results: no rate without visitors', () => {
  const r = normalizeResults(results({ variants: { A: totals(0, 0, { add_to_cart_rate: 0.5 }), B: totals(10, 3) } }));
  assert.equal(r.variants.A.add_to_cart_rate, null);
  assert.equal(abRatePercent(r.variants.A.add_to_cart_rate), null);
  assert.equal(abRatePercent(0.1234), 12.34);
  assert.equal(abRatePercent(0), 0);
});

test('results: unknown warning codes are dropped, known ones keep their fields', () => {
  const r = normalizeResults(
    results({
      warnings: [
        { code: 'target_missing', variant: 'B', count: 7 },
        { code: 'target_missing', variant: 'Z', count: 7 },
        { code: 'js_errors', count: 3 },
        { code: 'template_changed', at: '2026-12-03T08:00:00.000Z' },
        { code: 'code_changed', at: '2026-12-04T08:00:00.000Z' },
        { code: 'app_off' },
        { code: 'capped', day: '2026-12-02' },
        { code: 'no_template' },
        { code: 'winner_found' },
      ],
    }),
  );
  assert.deepEqual(r.warnings.map((w) => w.code), ['target_missing', 'js_errors', 'template_changed', 'code_changed', 'app_off', 'capped', 'no_template']);
  assert.equal(abWarningTone(r.warnings[0]), 'danger');
  assert.equal(abWarningTone(r.warnings[2]), 'warn');
  assert.equal(abWarningTone(r.warnings[6]), 'info');
});

test('sample progress: days and visitors of each variant, capped at 100 %', () => {
  const p = abSampleProgress(normalizeResults(results({ days_running: 7, variants: { A: totals(250, 10), B: totals(50, 4) } })));
  assert.deepEqual(p.days, { value: 7, target: 14, percent: 50, done: false });
  assert.deepEqual(p.A, { value: 250, target: 100, percent: 100, done: true });
  assert.deepEqual(p.B, { value: 50, target: 100, percent: 50, done: false });
});

test('daily pairs: both variants side by side, newest day first, missing side is zero', () => {
  const pairs = abDailyPairs([
    { day: '2026-12-01', variant: 'A', visitors: 5, add_to_cart: 1, checkout_started: 0, orders: 0, revenue: 0 },
    { day: '2026-12-02', variant: 'B', visitors: 7, add_to_cart: 2, checkout_started: 1, orders: 1, revenue: 50 },
    { day: '2026-12-01', variant: 'B', visitors: 6, add_to_cart: 0, checkout_started: 0, orders: 0, revenue: 0 },
  ]);
  assert.deepEqual(pairs.map((p) => p.day), ['2026-12-02', '2026-12-01']);
  assert.equal(pairs[0].A.visitors, 0);
  assert.equal(pairs[0].B.visitors, 7);
  assert.equal(pairs[1].A.visitors, 5);
  assert.equal(pairs[1].B.visitors, 6);
});

// ─── Status rules ────────────────────────────────────────────────────────────

test('the owner of a marketplace store can only end, and only a running or paused experiment', () => {
  assert.deepEqual([...abAllowedActions('RUNNING', 'owner')], ['end']);
  assert.deepEqual([...abAllowedActions('PAUSED', 'owner')], ['end']);
  assert.deepEqual([...abAllowedActions('ENDED', 'owner')], []);
  assert.deepEqual([...abAllowedActions('DRAFT', 'owner')], []);
  for (const status of AB_STATUSES) {
    for (const action of ['save', 'start', 'pause', 'resume', 'duplicate', 'delete', 'regenerate_preview']) {
      assert.equal(abCan(status, 'owner', action), false, `${status} ${action}`);
    }
  }
  // Drafts are never part of the read-only owner's status filter.
  assert.deepEqual([...AB_OWNER_STATUSES], ['RUNNING', 'PAUSED', 'ENDED']);
  assert.deepEqual([...abListStatuses('owner')], ['RUNNING', 'PAUSED', 'ENDED']);
});

test('M181b: the owner of an independent store has every action of the admin', () => {
  for (const status of AB_STATUSES) {
    assert.deepEqual([...abAllowedActions(status, 'owner_author')], [...abAllowedActions(status, 'admin')], status);
  }
  assert.deepEqual([...abAllowedActions('DRAFT', 'owner_author')], ['save', 'start', 'duplicate', 'delete', 'regenerate_preview']);
  assert.deepEqual([...abAllowedActions('PAUSED', 'owner_author')], ['save', 'resume', 'end', 'duplicate', 'regenerate_preview']);
  // An ended experiment can only be copied; a draft is the only thing deleted.
  assert.deepEqual([...abAllowedActions('ENDED', 'owner_author')], ['duplicate']);
  assert.equal(abCan('RUNNING', 'owner_author', 'delete'), false);
  // Authors filter on drafts too.
  assert.deepEqual([...abListStatuses('owner_author')], [...AB_STATUSES]);
  assert.deepEqual([...abListStatuses('admin')], [...AB_STATUSES]);
});

test('M181b: owner settings decide between authoring and read-only, and fail closed', () => {
  const independent = normalizeOwnerSettings({
    store_id: 's1',
    store_name: 'Sample Store',
    store_slug: 'sample',
    store_type: 'INDEPENDENT',
    can_manage: true,
    manage_blocked_reason: null,
    app: { available: true, enabled: false },
    settings: { require_consent: true },
  });
  assert.deepEqual(independent, {
    store_id: 's1',
    store_name: 'Sample Store',
    store_slug: 'sample',
    store_public_host: null,
    store_type: 'INDEPENDENT',
    can_manage: true,
    manage_blocked_reason: null,
    app: { available: true, enabled: false },
    settings: { require_consent: true },
  });
  assert.equal(abOwnerRole(independent), 'owner_author');

  const marketplace = normalizeOwnerSettings({ store_id: 's2', store_type: 'MARKETPLACE', can_manage: false, manage_blocked_reason: 'NOT_INDEPENDENT', app: { available: true, enabled: true } });
  assert.equal(marketplace.can_manage, false);
  assert.equal(marketplace.manage_blocked_reason, 'NOT_INDEPENDENT');
  assert.equal(abOwnerRole(marketplace), 'owner');

  // Never authoring on a half answer: a truthy non-boolean, a marketplace
  // store that claims it, an unknown store type, or no answer at all.
  for (const raw of [
    { store_type: 'INDEPENDENT', can_manage: 'true' },
    { store_type: 'INDEPENDENT' },
    { store_type: 'MARKETPLACE', can_manage: true },
    { store_type: 'SOMETHING', can_manage: true },
    { can_manage: true },
  ]) {
    const value = normalizeOwnerSettings(raw);
    assert.equal(value.can_manage, false, JSON.stringify(raw));
    assert.equal(value.manage_blocked_reason, 'NOT_INDEPENDENT', JSON.stringify(raw));
    assert.equal(abOwnerRole(value), 'owner');
  }
  assert.equal(normalizeOwnerSettings(null), null);
  assert.equal(normalizeOwnerSettings('x'), null);
  assert.equal(abOwnerRole(null), 'owner');
  assert.equal(abOwnerRole(undefined), 'owner');
});

test('M181b: only REAUTH_REQUIRED opens the password prompt, and the body carries the fields only with a password', () => {
  assert.equal(abStepUpRequired({ code: 'REAUTH_REQUIRED' }), true);
  for (const code of ['REAUTH_PASSWORD_INVALID', 'TWO_FACTOR_CODE_INVALID', 'TWO_FACTOR_LOCKED', 'AB_APP_NOT_ENABLED', 'AB_OWNER_INDEPENDENT_ONLY', undefined]) {
    assert.equal(abStepUpRequired({ code }), false, String(code));
  }
  assert.equal(abStepUpRequired(null), false);
  assert.equal(abStepUpRequired(new Error('REAUTH_REQUIRED')), false);

  assert.deepEqual(abStepUpBody(), {});
  assert.deepEqual(abStepUpBody(null), {});
  assert.deepEqual(abStepUpBody({ current_password: '' }), {});
  assert.deepEqual(abStepUpBody({ current_password: '', totp_code: '123456' }), {});
  assert.deepEqual(abStepUpBody({ current_password: 'sample-pass' }), { current_password: 'sample-pass' });
  assert.deepEqual(abStepUpBody({ current_password: 'sample-pass', totp_code: '123456' }), { current_password: 'sample-pass', totp_code: '123456' });
});

test('admin actions follow the status machine of the contract', () => {
  assert.deepEqual([...abAllowedActions('DRAFT', 'admin')], ['save', 'start', 'duplicate', 'delete', 'regenerate_preview']);
  assert.deepEqual([...abAllowedActions('RUNNING', 'admin')], ['save', 'pause', 'end', 'duplicate', 'regenerate_preview']);
  assert.deepEqual([...abAllowedActions('PAUSED', 'admin')], ['save', 'resume', 'end', 'duplicate', 'regenerate_preview']);
  assert.deepEqual([...abAllowedActions('ENDED', 'admin')], ['duplicate']);
  // Only a draft can be deleted; an ended experiment has no new preview token.
  for (const status of ['RUNNING', 'PAUSED', 'ENDED']) assert.equal(abCan(status, 'admin', 'delete'), false);
  assert.equal(abCan('ENDED', 'admin', 'regenerate_preview'), false);
});

test('editable fields: code, split and products only in DRAFT or PAUSED', () => {
  assert.deepEqual([...abEditableFields('DRAFT')], ['name', 'notes', 'split_b', 'css', 'js', 'products']);
  assert.deepEqual([...abEditableFields('PAUSED')], ['name', 'notes', 'split_b', 'css', 'js', 'products']);
  assert.deepEqual([...abEditableFields('RUNNING')], ['name', 'notes']);
  assert.deepEqual([...abEditableFields('ENDED')], []);
  assert.equal(abFieldEditable('RUNNING', 'css'), false);
  assert.equal(abFieldEditable('RUNNING', 'js'), false);
  assert.equal(abFieldEditable('PAUSED', 'js'), true);
});

// ─── Form ────────────────────────────────────────────────────────────────────

test('form problem: the same codes the API answers, first problem wins', () => {
  const ok = { ...AB_EMPTY_FORM, name: 'Test' };
  assert.equal(abFormProblem(ok), null);
  assert.deepEqual(abFormProblem({ ...ok, name: '   ' }), { field: 'name', code: 'AB_NAME_INVALID' });
  assert.deepEqual(abFormProblem({ ...ok, name: 'x'.repeat(121) }), { field: 'name', code: 'AB_NAME_INVALID' });
  assert.deepEqual(abFormProblem({ ...ok, notes: 'x'.repeat(1001) }), { field: 'notes', code: 'AB_NOTES_TOO_LONG' });
  for (const split of [0, 100, 12.5]) assert.deepEqual(abFormProblem({ ...ok, split_b: split }), { field: 'split_b', code: 'AB_SPLIT_INVALID' });
  const many = Array.from({ length: AB_MAX_PRODUCTS + 1 }, (_, i) => ({ kind: 'product', id: `p-${i}` }));
  assert.deepEqual(abFormProblem({ ...ok, products: many }), { field: 'products', code: 'AB_TOO_MANY_PRODUCTS' });
  assert.deepEqual(abFormProblem({ ...ok, css: 'a'.repeat(AB_CODE_MAX_BYTES + 1) }), { field: 'css', code: 'AB_CODE_TOO_LARGE' });
  assert.deepEqual(abFormProblem({ ...ok, js: 'a'.repeat(AB_CODE_MAX_BYTES + 1) }), { field: 'js', code: 'AB_CODE_TOO_LARGE' });
  assert.deepEqual(abFormProblem({ ...ok, css: '@import url(x.css);' }), { field: 'css', code: 'AB_CSS_FORBIDDEN' });
  assert.deepEqual(abFormProblem({ ...ok, js: 'document.write("</script>")' }), { field: 'js', code: 'AB_JS_FORBIDDEN' });
  // Exactly at the limit is fine.
  assert.equal(abFormProblem({ ...ok, css: 'a'.repeat(AB_CODE_MAX_BYTES) }), null);
});

test('patch body: only changed fields; an untouched form sends nothing', () => {
  const saved = abFormFromDetail(normalizeExperimentDetail(detail()));
  assert.equal(abPatchBody(saved, { ...saved }), null);
  assert.equal(abFormDirty(saved, { ...saved }), false);
  assert.deepEqual(abPatchBody(saved, { ...saved, name: 'New name ' }), { name: 'New name' });
  assert.deepEqual(abPatchBody(saved, { ...saved, notes: 'why' }), { notes: 'why' });
  assert.deepEqual(abPatchBody({ ...saved, notes: 'why' }, { ...saved, notes: '  ' }), { notes: null });
  assert.deepEqual(abPatchBody(saved, { ...saved, split_b: 30 }), { split_b: 30 });
  assert.deepEqual(abPatchBody(saved, { ...saved, js: 'ab.setText("h2","x")' }), { js: 'ab.setText("h2","x")' });
  assert.deepEqual(abPatchBody(saved, { ...saved, products: [] }), { products: [] });
  // Same products in the same order: nothing to send.
  assert.equal(abPatchBody(saved, { ...saved, products: [{ kind: 'product', id: 'p-1' }] }), null);
  assert.equal(abFormDirty(saved, { ...saved, css: '' }), true);
});

test('start blocker: products, code, then the app', () => {
  const app = { available: true, enabled: true };
  const p = [{ kind: 'product', id: 'p-1' }];
  assert.equal(abStartBlocker({ css: 'a{}', js: '', products: p }, app), null);
  assert.equal(abStartBlocker({ css: '', js: 'x()', products: p }, app), null);
  assert.equal(abStartBlocker({ css: 'a{}', js: '', products: [] }, app), 'AB_NO_PRODUCTS');
  assert.equal(abStartBlocker({ css: ' ', js: '\n', products: p }, app), 'AB_NO_CODE');
  assert.equal(abStartBlocker({ css: 'a{}', js: '', products: p }, { available: true, enabled: false }), 'AB_APP_NOT_ENABLED');
  assert.equal(abStartBlocker({ css: 'a{}', js: '', products: p }, { available: false, enabled: true }), 'AB_APP_NOT_ENABLED');
});

// ─── Code boxes ──────────────────────────────────────────────────────────────

test('byte counter counts UTF-8 bytes against the shared limit', () => {
  assert.deepEqual(abCodeBoxState(''), { bytes: 0, max: AB_CODE_MAX_BYTES, over: false, near: false });
  assert.equal(abCodeBoxState('abc').bytes, 3);
  // Non-ASCII text is longer in bytes than in characters.
  assert.equal(abCodeBoxState('é').bytes, 2);
  assert.equal(abCodeBoxState('€').bytes, 3);
  assert.equal(abCodeBoxState('😀').bytes, 4);
  assert.equal(abCodeBoxState('a'.repeat(AB_CODE_MAX_BYTES)).over, false);
  assert.equal(abCodeBoxState('a'.repeat(AB_CODE_MAX_BYTES)).near, true);
  assert.equal(abCodeBoxState('a'.repeat(AB_CODE_MAX_BYTES + 1)).over, true);
  // 10 001 two-byte characters are over the limit although under 20 000 chars.
  assert.equal(abCodeBoxState('é'.repeat(10001)).over, true);
  assert.equal(abCodeBoxState('a'.repeat(17000)).near, false);
});

test('displayed-price guard: any price reference warns, an empty form does not', () => {
  assert.deepEqual(abLiveCodeWarnings('', '  '), []);
  assert.equal(abReferencesPrice('', ''), false);
  assert.equal(abReferencesPrice('[data-section-key="product-price"]{color:red}', ''), true);
  assert.equal(abReferencesPrice('', `ab.setText('[data-product-price]', '1 kr')`), true);
  assert.equal(abReferencesPrice('.price{display:none}', ''), true);
  assert.equal(abReferencesPrice(`[data-section-id="${SECTION}"]{display:none}`, ''), false);
  const w = abLiveCodeWarnings('.box{color:red}', 'ab.setText("h2","x")');
  assert.ok(w.includes('no_targets'));
  assert.ok(w.includes('js_used'));
  assert.deepEqual(abLiveCodeWarnings(`[data-section-id="${SECTION}"]{display:none}`, ''), []);
});

// ─── Snippets ────────────────────────────────────────────────────────────────

test('the four ready snippets (plus the JS move) exist and name their box', () => {
  assert.deepEqual(AB_SNIPPETS.map((s) => s.kind), ['hide', 'recolor', 'text', 'move_top', 'move_before']);
  const box = Object.fromEntries(AB_SNIPPETS.map((s) => [s.kind, s.box]));
  // Prefer CSS: hiding, recolouring and moving to the top are CSS.
  assert.deepEqual(box, { hide: 'css', recolor: 'css', text: 'js', move_top: 'css', move_before: 'js' });
});

test('snippets are built for the picked section and target the stable attributes', () => {
  assert.equal(buildAbSnippet('hide', { section: SECTION }), `[data-section-id="${SECTION}"]{display:none!important}`);
  assert.equal(buildAbSnippet('text', { section: SECTION }), `ab.setText('[data-section-id="${SECTION}"] h2', 'New text');`);
  assert.equal(
    buildAbSnippet('move_top', { section: SECTION }),
    `:has(>[data-section-id="${SECTION}"]){display:flex;flex-direction:column}[data-section-id="${SECTION}"]{order:-1}`,
  );
  assert.equal(
    buildAbSnippet('move_before', { section: SECTION, other: OTHER }),
    `ab.moveBefore('[data-section-id="${SECTION}"]', '[data-section-id="${OTHER}"]');`,
  );
  // The buy button snippet needs no section: it targets the section keys.
  assert.equal(buildAbSnippet('recolor'), '[data-section-key="product-buy"],[data-section-key="add-to-cart"]{--theme-colors-primary:#E11D48;--theme-colors-primaryContrast:#ffffff}');
  for (const s of AB_SNIPPETS) assert.match(s.template, /data-section-(id|key)=/);
});

test('a snippet is not built without the sections it needs, or with an unsafe id', () => {
  assert.equal(buildAbSnippet('hide'), null);
  assert.equal(buildAbSnippet('hide', { section: '' }), null);
  assert.equal(buildAbSnippet('move_before', { section: SECTION }), null);
  assert.equal(buildAbSnippet('move_before', { section: SECTION, other: SECTION }), null);
  assert.equal(buildAbSnippet('hide', { section: 'x"]{}body{display:none' }), null);
  assert.equal(buildAbSnippet('text', { section: `a');alert(1);//` }), null);
});

test('every built snippet passes the shared code check and none touches the price', () => {
  for (const s of AB_SNIPPETS) {
    const text = buildAbSnippet(s.kind, { section: SECTION, other: OTHER });
    const check = s.box === 'css' ? validateAbCode(text, '') : validateAbCode('', text);
    assert.equal(check.ok, true, s.kind);
    assert.equal(check.warnings.includes('price_reference'), false, s.kind);
    assert.equal(check.warnings.includes('no_targets'), false, s.kind);
    assert.ok(check.targets.length > 0, s.kind);
  }
});

test('the price block is never offered as a snippet target', () => {
  const sections = [
    { id: SECTION, section_key: 'product-gallery', parent_id: null, sort_order: 0, is_hidden: false },
    { id: OTHER, section_key: AB_PRICE_SECTION_KEY, parent_id: null, sort_order: 1, is_hidden: false },
  ];
  assert.deepEqual(abSnippetSections(sections).map((s) => s.section_key), ['product-gallery']);
});

test('insert at the cursor: own line, selection replaced, cursor after the snippet', () => {
  assert.deepEqual(insertAbSnippet('', 'X{}', 0, 0), { text: 'X{}', cursor: 3 });
  // No cursor known (box never focused): appended on a new line.
  assert.deepEqual(insertAbSnippet('a{}', 'X{}'), { text: 'a{}\nX{}', cursor: 7 });
  assert.deepEqual(insertAbSnippet('a{}\n', 'X{}', 4, 4), { text: 'a{}\nX{}', cursor: 7 });
  // In the middle of a line: the snippet gets its own line.
  assert.deepEqual(insertAbSnippet('a{}b{}', 'X{}', 3, 3), { text: 'a{}\nX{}\nb{}', cursor: 7 });
  // A selection is replaced.
  assert.deepEqual(insertAbSnippet('a{}OLDb{}', 'X{}', 3, 6), { text: 'a{}\nX{}\nb{}', cursor: 7 });
  // Out-of-range positions are clamped.
  assert.deepEqual(insertAbSnippet('a{}', 'X{}', 99, 120), { text: 'a{}\nX{}', cursor: 7 });
});

// ─── Preview link ────────────────────────────────────────────────────────────

test('preview link: store subdomain + product slug + private token', () => {
  assert.equal(abStoreOrigin('https://shop.example.com', 'sample'), 'https://sample.shop.example.com');
  assert.equal(abStoreOrigin('http://localhost:3003', 'sample'), 'http://sample.localhost:3003');
  assert.equal(abStoreOrigin('not a url', 'sample'), null);
  // A real public host wins; no host (null / missing / junk) falls back to the subdomain.
  assert.equal(abPreviewOrigin('https://shop.example.com', 'sample', 'Namez.se'), 'https://namez.se');
  assert.equal(abPreviewOrigin('https://shop.example.com', 'sample', null), 'https://sample.shop.example.com');
  assert.equal(abPreviewOrigin('https://shop.example.com', 'sample', undefined), 'https://sample.shop.example.com');
  assert.equal(abPreviewOrigin('https://shop.example.com', 'sample', 'bad host/x'), 'https://sample.shop.example.com');
  assert.equal(normalizeExperimentDetail({ id: 'e1', status: 'DRAFT', store_public_host: 'namez.se' }).store_public_host, 'namez.se');
  assert.equal(normalizeExperimentDetail({ id: 'e1', status: 'DRAFT' }).store_public_host, null);
  assert.equal(normalizeStoreSettings({ store_public_host: 'namez.se' }).store_public_host, 'namez.se');
  assert.equal(abStoreOrigin('https://shop.example.com', ''), null);
  assert.equal(
    abPreviewUrl('https://sample.shop.example.com', 'blue shirt', TOKEN),
    `https://sample.shop.example.com/products/blue%20shirt?ab_preview=${TOKEN}`,
  );
  assert.equal(abPreviewUrl('https://sample.shop.example.com/', 'shirt', TOKEN), `https://sample.shop.example.com/products/shirt?ab_preview=${TOKEN}`);
});

test('no preview link without a token, a slug or an origin', () => {
  assert.equal(abPreviewUrl('https://sample.shop.example.com', 'shirt', undefined), null);
  assert.equal(abPreviewUrl('https://sample.shop.example.com', 'shirt', 'short'), null);
  assert.equal(abPreviewUrl('https://sample.shop.example.com', 'shirt', `${TOKEN}&x=1`), null);
  assert.equal(abPreviewUrl('https://sample.shop.example.com', null, TOKEN), null);
  assert.equal(abPreviewUrl(null, 'shirt', TOKEN), null);
});

// ─── Errors and queries ──────────────────────────────────────────────────────

test('an API error points at its form field', () => {
  assert.equal(abErrorField('AB_NAME_INVALID'), 'name');
  assert.equal(abErrorField('AB_NOTES_TOO_LONG'), 'notes');
  assert.equal(abErrorField('AB_SPLIT_INVALID'), 'split_b');
  for (const code of ['AB_NO_PRODUCTS', 'AB_PRODUCT_BUSY', 'AB_PRODUCT_INVALID', 'AB_TOO_MANY_PRODUCTS']) assert.equal(abErrorField(code), 'products');
  assert.equal(abErrorField('AB_CSS_FORBIDDEN'), 'css');
  assert.equal(abErrorField('AB_JS_FORBIDDEN'), 'js');
  assert.equal(abErrorField('AB_CODE_TOO_LARGE', { field: 'js' }), 'js');
  assert.equal(abErrorField('AB_CODE_TOO_LARGE', { field: 'css' }), 'css');
  assert.equal(abErrorField('AB_STATUS_FORBIDS_EDIT', { field: 'split_b', status: 'RUNNING' }), 'split_b');
  assert.equal(abErrorField('AB_STATUS_FORBIDS_EDIT', { field: 'made_up' }), null);
  assert.equal(abErrorField('AB_INVALID_TRANSITION'), null);
  assert.equal(abErrorField(undefined), null);
});

test('errors with details get the specific message', () => {
  assert.deepEqual(abErrorDetail('AB_PRODUCT_BUSY', { experiment_name: ' Other test ' }), { key: 'productBusy', values: { name: 'Other test' } });
  assert.equal(abErrorDetail('AB_PRODUCT_BUSY', {}), null);
  assert.deepEqual(abErrorDetail('AB_CODE_TOO_LARGE', { field: 'css', max: 20000 }), { key: 'codeTooLargeCss', values: { max: 20000 } });
  assert.deepEqual(abErrorDetail('AB_CODE_TOO_LARGE', { field: 'js' }), { key: 'codeTooLargeJs', values: { max: AB_CODE_MAX_BYTES } });
  assert.equal(abErrorDetail('AB_NO_CODE', {}), null);
  assert.equal(abErrorDetail(undefined), null);
  assert.ok(AB_ERROR_CODES.includes('STORE_APP_SETTINGS_ADMIN_ONLY'));
});

test('list query: only known filters, search trimmed and capped', () => {
  assert.equal(abListQuery({}), '');
  assert.equal(abListQuery({ page: 1 }), '');
  assert.equal(
    abListQuery({ store_id: 's-1', status: 'RUNNING', search: '  red  ', page: 2, limit: 20 }),
    '?store_id=s-1&status=RUNNING&search=red&page=2&limit=20',
  );
  assert.equal(abListQuery({ status: 'WON' }), '');
  assert.equal(abListQuery({ limit: 500 }), '?limit=100');
  assert.equal(new URLSearchParams(abListQuery({ search: 'x'.repeat(300) })).get('search').length, 100);
});

// ─── API client contract ─────────────────────────────────────────────────────

test('the read-only owner side of the API client: reads plus one write, end', () => {
  const src = read('./abTesting.api.ts');
  const start = src.indexOf('// ─── Store owner (read-only + stop)');
  const end = src.indexOf('// ─── Store owner, authoring');
  assert.ok(start > 0 && end > start);
  const ownerPart = src.slice(start, end);
  const exported = [...ownerPart.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(exported, ['ownerGetSettings', 'ownerListExperiments', 'ownerGetExperiment', 'ownerGetResults', 'ownerEndExperiment']);
  // One POST (end) and nothing else that writes.
  assert.deepEqual([...ownerPart.matchAll(/method: '(\w+)'/g)].map((m) => m[1]), ['POST']);
  assert.match(ownerPart, /\/experiments\/\$\{id\(experimentId\)\}\/end`/);
  assert.match(ownerPart, /`\$\{OWNER\}\/settings`/);
  assert.equal(/ADMIN|\/admin\//.test(ownerPart), false);
  // A preview token is never kept on the read-only side.
  assert.equal([...ownerPart.matchAll(/delete value\.preview_token/g)].length, 2);
  assert.match(src, /const OWNER = '\/stores\/my\/ab-testing';/);
  assert.match(src, /const ADMIN = '\/admin\/ab-testing';/);
});

test('the admin side covers every route of the contract', () => {
  const src = read('./abTesting.api.ts');
  for (const fragment of [
    '`${ADMIN}/experiments${abListQuery(params)}`',
    "method: 'POST'",
    "method: 'PATCH'",
    '`${ADMIN}/experiments/${id(experimentId)}/${action}`',
    '/duplicate`',
    "method: 'DELETE'",
    '/preview-token`',
    '/results`',
    '`${ADMIN}/stores/${id(storeId)}/products?',
    '`${ADMIN}/stores/${id(storeId)}/sections`',
    '`${ADMIN}/stores/${id(storeId)}/settings`',
    'JSON.stringify({ require_consent: requireConsent })',
  ]) {
    assert.ok(src.includes(fragment), fragment);
  }
  assert.match(src, /export type AbTransition = 'start' \| 'pause' \| 'resume' \| 'end';/);
});

test('M181b: the owner authoring side covers every route of the contract and never sends a store id', () => {
  const src = read('./abTesting.api.ts');
  const start = src.indexOf('// ─── Store owner, authoring');
  const end = src.indexOf('// ─── One client for the shared screens');
  assert.ok(start > 0 && end > start);
  const part = src.slice(start, end);
  const exported = [...part.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(exported, [
    'ownerAuthorGetExperiment',
    'ownerCreateExperiment',
    'ownerUpdateExperiment',
    'ownerTransition',
    'ownerDuplicateExperiment',
    'ownerDeleteExperiment',
    'ownerRegeneratePreviewToken',
    'ownerSearchProducts',
    'ownerGetSections',
  ]);
  for (const fragment of [
    '`${OWNER}/experiments`',
    "method: 'PATCH'",
    '`${OWNER}/experiments/${id(experimentId)}/${action}`',
    '/duplicate`',
    "method: 'DELETE'",
    '/preview-token`',
    '`${OWNER}/products?',
    '`${OWNER}/sections`',
  ]) {
    assert.ok(part.includes(fragment), fragment);
  }
  // The store comes from the session: no store id, no admin route.
  assert.equal(/store_id|storeId|ADMIN|\/admin\//.test(part), false);
  // Step-up fields: on create, update and start only.
  assert.equal([...part.matchAll(/abStepUpBody\(credentials\)/g)].length, 3);
  assert.match(part, /action === 'start' \? \{ body: JSON\.stringify\(abStepUpBody\(credentials\)\) \} : \{\}/);
  // The author keeps the preview token of the detail.
  assert.equal(/delete value\.preview_token/.test(part), false);
  // The consent setting stays with the admin: no owner call writes settings.
  assert.equal(/settings/.test(part), false);
  assert.equal([...src.matchAll(/require_consent: requireConsent/g)].length, 1);
});

test('M181b: one client interface, an admin and an owner implementation', () => {
  const src = read('./abTesting.api.ts');
  const part = src.slice(src.indexOf('// ─── One client for the shared screens'));
  assert.match(part, /export interface AbAuthoringClient \{\n {2}role: 'admin' \| 'owner_author';/);
  const admin = part.slice(part.indexOf('export function adminAbClient'), part.indexOf('export function ownerAbClient'));
  const owner = part.slice(part.indexOf('export function ownerAbClient'));
  const methods = ['list', 'get', 'results', 'create', 'update', 'transition', 'duplicate', 'remove', 'regeneratePreviewToken', 'searchProducts', 'getSections'];
  for (const method of methods) {
    assert.match(admin, new RegExp(`\\n {4}${method}: \\(`), `admin ${method}`);
    assert.match(owner, new RegExp(`\\n {4}${method}: \\(`), `owner ${method}`);
  }
  assert.match(admin, /role: 'admin',/);
  assert.match(owner, /role: 'owner_author',/);
  // The owner client calls owner routes only and drops any store id it is given.
  assert.equal(/admin[A-Z]\w+\(/.test(owner), false);
  assert.equal(/owner[A-Z]\w+\(/.test(admin), false);
  assert.match(owner, /list: \(\{ status, search, page, limit \}\) => ownerListExperiments\(token, \{ status, search, page, limit \}\)/);
  assert.match(owner, /create: \(_storeId, values, credentials\) => ownerCreateExperiment\(token, values, credentials\)/);
  assert.match(owner, /searchProducts: \(_storeId, search, signal\) => ownerSearchProducts\(token, search, signal\)/);
  // The owner's step-up credentials reach create, update and transition.
  assert.equal([...owner.matchAll(/credentials\)/g)].length, 6);
  assert.equal(/credentials/.test(admin), false);
});

// ─── Component contracts ─────────────────────────────────────────────────────

test('marketplace owner view: read-only, a Stop button behind a confirm', () => {
  const page = read('../app/creator/ab-testing/[id]/page.tsx');
  const start = page.indexOf('function ReadOnlyExperiment(');
  const end = page.indexOf('function ExperimentPage(');
  assert.ok(start > 0 && end > start);
  const view = page.slice(start, end);
  assert.equal(/admin[A-Z]\w+\(|client\./.test(view), false, 'no authoring API call');
  assert.equal(/ExperimentForm|ExperimentEditor|SnippetBar|ProductPicker|CodeBox/.test(view), false, 'no authoring component');
  assert.equal(/<textarea|<Textarea|<Input|<input/.test(view), false, 'no editable field');
  assert.match(view, /abCan\(experiment\.status, 'owner', 'end'\)/);
  assert.match(view, /ownerEndExperiment\(token, experiment\.id\)/);
  assert.match(view, /ownerGetExperiment\(token, id\)/);
  assert.match(view, /<ConfirmDialog[\s\S]*onConfirm=\{stop\}/);
  // The consent card is rendered without the admin prop (read-only).
  assert.match(view, /<ConsentSettingCard requireConsent=\{experiment\.settings\.require_consent\} \/>/);
});

test('code box: left-to-right monospace textarea with the byte counter', () => {
  const src = read('../components/ab-testing/CodeBox.tsx');
  assert.match(src, /dir="ltr"/);
  assert.match(src, /font-mono/);
  assert.match(src, /abCodeBoxState\(value\)/);
  assert.match(src, /readOnly=\{readOnly\}/);
  assert.match(src, /spellCheck=\{false\}/);
});

test('authoring form: rules panel, price warning, snippets, preview with copy, status actions', () => {
  const src = read('../components/ab-testing/ExperimentForm.tsx');
  // The displayed-price rule is always shown, and the live warning list too.
  assert.match(src, /t\('rules\.price'\)/);
  assert.match(src, /abLiveCodeWarnings\(values\.css, values\.js\)/);
  assert.match(src, /referencesPrice && \(/);
  for (const part of ['<SnippetBar', '<ProductPicker', '<CodeBox', '<ConsentSettingCard', '<ExperimentStatusBadge']) assert.ok(src.includes(part), part);
  // Preview link: built locally, copy and regenerate.
  assert.match(src, /abPreviewUrl\(abPreviewOrigin\(WEB_ORIGIN, current\.store_slug, current\.store_public_host\)/);
  assert.match(src, /navigator\.clipboard\.writeText\(previewUrl\)/);
  assert.match(src, /client\.regeneratePreviewToken\(current\.id\)/);
  // Every status action goes through the shared rule, for the author's role.
  assert.match(src, /const role = client\.role;/);
  for (const action of ['save', 'start', 'pause', 'resume', 'end', 'delete']) assert.ok(src.includes(`abCan(status, role, '${action}')`), action);
  // Start, end, delete and a new preview link are confirmed first.
  for (const kind of ['start', 'end', 'delete', 'regenerate']) assert.ok(src.includes(`open={confirm === '${kind}'}`), kind);
  // Locked code fields while running or ended.
  assert.match(src, /readOnly=\{codeLocked\}/);
  assert.match(src, /const codeLocked = !editable\('css'\);/);
  // Errors are friendly and jump to the field.
  assert.match(src, /abErrorField\(e\?\.code, e\?\.payload\)/);
  assert.match(src, /scrollIntoView/);
});

test('results component: per-variant table, progress, state line, warnings, no winner wording', () => {
  const src = read('../components/ab-testing/ExperimentResults.tsx');
  assert.match(src, /abVerdict\(results\)/);
  assert.match(src, /abSampleProgress\(results\)/);
  assert.match(src, /data-state="not-enough"/);
  assert.match(src, /data-state="probability"/);
  assert.match(src, /role="progressbar"/);
  for (const key of ['metrics.visitors', 'metrics.addToCart', 'metrics.addToCartRate', 'metrics.checkoutStarted', 'metrics.orders', 'metrics.revenue']) {
    assert.ok(src.includes(`t('${key}')`), key);
  }
  for (const code of ['target_missing', 'js_errors', 'template_changed', 'code_changed', 'capped', 'app_off', 'no_template']) {
    assert.ok(src.includes(`t('warnings.${code}'`), code);
  }
  assert.equal(/winner/i.test(src.replace(/Never a winner|notes\.noWinner/g, '')), false);
});

test('RTL: the new screens use logical classes only', () => {
  const files = [
    '../components/ab-testing/CodeBox.tsx',
    '../components/ab-testing/ConsentSettingCard.tsx',
    '../components/ab-testing/ExperimentEditor.tsx',
    '../components/ab-testing/ExperimentForm.tsx',
    '../components/ab-testing/ExperimentList.tsx',
    '../components/ab-testing/ExperimentResults.tsx',
    '../components/ab-testing/ExperimentStatusBadge.tsx',
    '../components/ab-testing/ProductPicker.tsx',
    '../components/ab-testing/SnippetBar.tsx',
    '../app/admin/ab-testing/page.tsx',
    '../app/admin/ab-testing/new/page.tsx',
    '../app/admin/ab-testing/[id]/page.tsx',
    '../app/creator/ab-testing/page.tsx',
    '../app/creator/ab-testing/new/page.tsx',
    '../app/creator/ab-testing/[id]/page.tsx',
  ];
  // Physical spacing / position / alignment utilities. `text-left` is allowed
  // only on code (always dir="ltr").
  const physical = /(?<![\w-])(?:ml|mr|pl|pr)-\d|(?<![\w-])(?:left|right)-\d|(?<![\w-])text-right\b|(?<![\w-])(?:border|rounded)-[lr]\b/;
  for (const file of files) {
    const src = read(file);
    assert.equal(physical.test(src), false, file);
    for (const line of src.split('\n').filter((l) => l.includes('text-left'))) {
      assert.ok(/font-mono/.test(line), `${file}: text-left outside a code box`);
    }
  }
});

// ─── Review fixes (M181) ─────────────────────────────────────────────────────

test('status actions: start and resume save pending edits first, pause and end never do', () => {
  assert.equal(abTransitionSavesFirst('start'), true);
  assert.equal(abTransitionSavesFirst('resume'), true);
  assert.equal(abTransitionSavesFirst('pause'), false);
  assert.equal(abTransitionSavesFirst('end'), false);
  const form = readFileSync(fileURLToPath(new URL('../components/ab-testing/ExperimentForm.tsx', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
  // The form asks the rule instead of always saving before a status change.
  assert.match(form, /const savesFirst = abTransitionSavesFirst\(action\);/);
  assert.match(form, /savesFirst && dirty \? await save\(\) : current/);
  assert.doesNotMatch(form, /const base = dirty \? await save\(\) : current/);
});

test('preselected store: labelled from its settings answer, dropped when the app is not available', () => {
  const settings = normalizeStoreSettings({
    store_id: 's1',
    store_name: 'Sample Store',
    store_slug: 'sample',
    app: { available: true, enabled: false },
    settings: { require_consent: true },
  });
  assert.deepEqual(abPreselectedStore(settings), {
    option: { store_id: 's1', store_name: 'Sample Store', store_slug: 'sample', available: true, enabled: false },
    keep: true,
  });
  // An older API answer without the label fields still normalizes.
  const bare = normalizeStoreSettings({ store_id: 's2', app: { available: false, enabled: false }, settings: {} });
  assert.equal(bare.store_name, '');
  assert.equal(bare.store_slug, '');
  assert.equal(abPreselectedStore(bare).keep, false);
  const form = readFileSync(fileURLToPath(new URL('../components/ab-testing/ExperimentForm.tsx', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
  assert.match(form, /abPreselectedStore\(s\)/);
  assert.match(form, /if \(!preselected\.keep\) \{[^}]*setStoreId\(''\);/);
});

test('code blocks use the logical text-start class, never text-left', () => {
  for (const file of [
    '../components/ab-testing/ExperimentForm.tsx',
    '../components/ab-testing/CodeBox.tsx',
    '../app/creator/ab-testing/[id]/page.tsx',
  ]) {
    const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
    assert.doesNotMatch(source, /text-(left|right)/, file);
  }
});

// ─── M181b: the owner of an independent store authors alone ──────────────────

test('M181b: the shared components take the API client, none calls an admin route itself', () => {
  for (const file of ['ExperimentList.tsx', 'ExperimentEditor.tsx', 'ProductPicker.tsx']) {
    const src = read(`../components/ab-testing/${file}`);
    assert.equal(/admin[A-Z]\w+\(|owner[A-Z]\w+\(/.test(src), false, file);
    assert.match(src, /client: AbAuthoringClient/, file);
  }
  const form = read('../components/ab-testing/ExperimentForm.tsx');
  assert.match(form, /client: AbAuthoringClient;/);
  // Only the two admin-only reads are called directly, behind the admin role.
  assert.deepEqual([...new Set([...form.matchAll(/(admin[A-Z]\w+)\(/g)].map((m) => m[1]))].sort(), ['adminGetStoreSettings', 'adminSearchStores']);
  assert.match(form, /if \(!isNew \|\| !isAdmin\) return;/);
  assert.match(form, /if \(isNew && isAdmin\) \{/);
  assert.equal(/owner[A-Z]\w+\(/.test(form), false);
  for (const call of ['client.create(storeId, values, credentials)', 'client.update(current.id, body, credentials)', 'client.transition(base.id, action, credentials)', 'client.duplicate(current.id)', 'client.remove(current.id)', 'client.getSections(storeId)']) {
    assert.ok(form.includes(call), call);
  }
  const picker = read('../components/ab-testing/ProductPicker.tsx');
  assert.match(picker, /client\.searchProducts\(storeId, query, ac\.signal\)/);
});

test('M181b: the form hides the store picker from an owner and shows the consent setting read-only', () => {
  const form = read('../components/ab-testing/ExperimentForm.tsx');
  assert.match(form, /const isAdmin = role === 'admin';/);
  assert.match(form, /\{isAdmin && \(\n\s+<div className="space-y-1\.5" id="ab-store-field">/);
  assert.match(form, /\{isAdmin && storeId && requireConsent !== null && app\?\.available && \(\n\s+<ConsentSettingCard/);
  // The owner reads the value (contract b.0) and never gets the switch: no \`admin\` prop.
  assert.match(form, /\{!isAdmin && requireConsent !== null && <ConsentSettingCard requireConsent=\{requireConsent\} \/>\}/);
  assert.equal([...form.matchAll(/<ConsentSettingCard/g)].length, 2);
  assert.equal([...form.matchAll(/admin=\{\{ token, storeId, onSaved: setRequireConsent \}\}/g)].length, 1);
  // A new owner experiment has no detail yet: the value comes from the settings read.
  assert.match(form, /experiment \? experiment\.settings\.require_consent : ownStore\?\.require_consent \?\? null/);
  for (const rel of ['../app/creator/ab-testing/new/page.tsx', '../app/creator/ab-testing/[id]/page.tsx']) {
    assert.match(read(rel), /require_consent: settings\.settings\.require_consent \}\}/, rel);
  }
  // The owner's store is the session's own.
  assert.match(form, /experiment\?\.store_id \?\? ownStore\?\.store_id \?\? initialStoreId \?\? ''/);
  assert.match(form, /experiment\?\.app \?\? ownStore\?\.app \?\? null/);
  // The owner is sent to Apps when the app is switched off.
  assert.match(form, /<Link href="\/creator\/apps"/);
});

test('M181b: saving JS and starting go through the password prompt when the API asks', () => {
  const form = read('../components/ab-testing/ExperimentForm.tsx');
  assert.match(form, /if \(!abStepUpRequired\(err\)\) throw err;/);
  // A wrong password or code stays inside the prompt; other errors reach the form.
  assert.match(form, /if \(isReauthError\(again\)\) throw again;\n[\s\S]{0,120}reject\(again\);/);
  assert.match(form, /cancel: \(\) => reject\(STEP_UP_CANCELLED\)/);
  assert.equal([...form.matchAll(/if \(err !== STEP_UP_CANCELLED\) failFromApi\(err\);/g)].length, 2);
  assert.equal([...form.matchAll(/await withStepUp\(/g)].length, 3);
  assert.match(form, /<ReauthDialog\n\s+action=\{stepUp\?\.action \?\? null\}/);
  // The confirm question closes before the prompt opens (one dialog at a time).
  assert.match(form, /if \(!abStepUpRequired\(err\)\) throw err;\n[^\n]*\n\s+setConfirm\(null\);/);
  // A start right after a protected save is a second prompt: its text asks for a new code.
  assert.match(form, /setConfirm\(null\);\n\s+promptedRef\.current = true;/);
  assert.match(form, /promptedRef\.current = false;\n\s+const base = savesFirst && dirty \? await save\(\) : current;/);
  assert.match(form, /const startPrompt = promptedRef\.current \? to\('reauthStartAfterSave'\) : to\('reauthStart'\);/);
  assert.match(form, /client\.transition\(base\.id, action, credentials\), startPrompt\)/);
  // Not protected: duplicate, delete and a new preview link.
  for (const call of ['client.duplicate(current.id)', 'client.remove(current.id)', 'client.regeneratePreviewToken(current.id)']) {
    assert.ok(form.includes(call), call);
    assert.equal(form.includes(`withStepUp(() => ${call}`), false, call);
  }
});

test('M181b: owner pages give authoring to an independent store only', () => {
  const list = read('../app/creator/ab-testing/page.tsx');
  const fresh = read('../app/creator/ab-testing/new/page.tsx');
  const page = read('../app/creator/ab-testing/[id]/page.tsx');
  for (const src of [list, fresh, page]) {
    assert.equal(/admin[A-Z]\w+\(|adminAbClient/.test(src), false, 'no admin API on an owner page');
    assert.match(src, /useAbOwnerAccess\(token/);
  }
  // List: authoring client only when the API says so; otherwise read-only rows and the notice.
  assert.match(list, /const author = abOwnerRole\(access\.settings\) === 'owner_author';/);
  assert.match(list, /token && author \? ownerAbClient\(token\) : null/);
  assert.match(list, /<ExperimentList basePath="\/creator\/ab-testing" list=\{list\} client=\{client\} \/>/);
  assert.match(list, /t\('marketplaceNote'\)/);
  assert.match(list, /href="\/creator\/ab-testing\/new"/);
  assert.match(list, /AppTurnedOff/);
  // New: the form only with can_manage, on the own store, without a store id from the URL.
  assert.match(fresh, /if \(!settings \|\| !settings\.can_manage\) \{/);
  assert.match(fresh, /<ExperimentForm\n\s+client=\{client\}\n\s+token=\{token\}\n\s+ownStore=\{\{ store_id: settings\.store_id/);
  assert.equal(/initialStoreId|useSearchParams/.test(fresh), false);
  // Detail: the editor for the author, the read-only view for a marketplace owner.
  assert.match(page, /if \(settings && abOwnerRole\(settings\) === 'owner_author'\) \{/);
  assert.match(page, /<ExperimentEditor\n\s+client=\{client\}/);
  assert.match(page, /return <ReadOnlyExperiment token=\{token\} id=\{id\} \/>;/);
  // The access hook never grants authoring on a failed read.
  const hook = read('../components/ab-testing/useAbOwnerAccess.ts');
  assert.match(hook, /setState\(\{ settings: null, loading: false, failed: true, error \}\)/);
  // A failed read is an error with a retry on all three pages, not the marketplace view.
  assert.match(hook, /\}, \[token, enabled, attempt\]\);/);
  assert.match(hook, /setAttempt\(\(n\) => n \+ 1\);/);
  assert.match(hook, /return \{ \.\.\.state, retry \};/);
  for (const src of [list, fresh, page]) {
    assert.match(src, /<span>\{abError\(access\.error\)\}<\/span>\n\s+<Button size="sm" variant="outline" className="bg-white" onClick=\{access\.retry\}>/);
  }
  assert.match(list, /\{!author && !access\.failed && \(/);
  assert.ok(page.indexOf('if (access.failed) {') > 0 && page.indexOf('if (access.failed) {') < page.indexOf('return <ReadOnlyExperiment token={token} id={id} />;'));
});

test('M181b: the list offers row actions by role and the status filter of the role', () => {
  const src = read('../components/ab-testing/ExperimentList.tsx');
  assert.match(src, /const role: AbRole = client\?\.role \?\? 'owner';/);
  assert.match(src, /abCan\(row\.status, role, 'duplicate'\)/);
  assert.match(src, /abCan\(row\.status, role, 'delete'\)/);
  assert.match(src, /abListStatuses\(role\)/);
  // No menu at all on read-only rows; the store column is the admin's.
  assert.match(src, /\.\.\.\(client\n\s+\? \[\n\s+\{\n\s+key: 'actions',/);
  assert.match(src, /\.\.\.\(showStore\n/);
  const admin = read('../app/admin/ab-testing/page.tsx');
  assert.match(admin, /<ExperimentList\n\s+basePath="\/admin\/ab-testing"\n\s+list=\{list\}\n\s+client=\{client\}\n\s+showStore/);
  assert.match(admin, /adminAbClient\(token\)/);
});

test('M181b: the owner error code has a field-less friendly message', () => {
  assert.ok(AB_ERROR_CODES.includes('AB_OWNER_INDEPENDENT_ONLY'));
  assert.equal(abErrorField('AB_OWNER_INDEPENDENT_ONLY'), null);
  assert.equal(abErrorDetail('AB_OWNER_INDEPENDENT_ONLY'), null);
  assert.equal(abErrorField('AB_APP_NOT_ENABLED'), null);
});
