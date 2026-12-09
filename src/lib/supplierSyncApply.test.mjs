// Import writer screens (Namez Business phase 2): option validation, the
// request bodies, the answer normalizers, the plan rules and the error-code
// lists mirrored from the API.
// Run: node --experimental-strip-types --test src/lib/supplierSyncApply.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  APPLY_ERROR_CODES,
  APPLY_GUARD_CODES,
  APPLY_ISSUE_CODES,
  APPLY_REFUSAL_CODES,
  APPLY_SOURCES,
  APPLY_STAGES,
  CATEGORY_MODES,
  DEFAULT_APPLY_FORM,
  DRY_RUN_MAX_AGE_MS,
  FIELD_GROUPS,
  IMAGE_MODES,
  LAST_APPLY_ACTIONS,
  LEDGER_MODEL_STATES,
  MAPPING_ERROR_CODES,
  MODEL_ACTIONS,
  PUBLISH_MODES,
  applyBlocker,
  applyBlocksOf,
  applyFormIssues,
  applyOptionsFromForm,
  categoryBody,
  categoryMappingReady,
  importRunBody,
  includeIsReimport,
  isApplyGuardCode,
  latestPlannedRun,
  modelsQuery,
  normalizeApplyPreview,
  normalizeApplyReport,
  normalizeCategoriesAnswer,
  normalizeModelsAnswer,
  parseModelCodes,
  planBlocker,
  planIsEmpty,
  plannedWrites,
  platformCategoryOptions,
  reportInput,
  unlockBody,
} from './supplierSyncApply.ts';
import { SUPPLIER_ERROR_CODES, normalizeRun, runStage } from './supplierSync.ts';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

// ─── Lists mirrored from the API ─────────────────────────────────────────────

test('the lists match the API constants', () => {
  assert.deepEqual([...APPLY_SOURCES], ['fetch', 'ledger']);
  assert.deepEqual([...IMAGE_MODES], ['none', 'supplier_url']);
  assert.deepEqual([...PUBLISH_MODES], ['never', 'when_ready']);
  assert.deepEqual([...MODEL_ACTIONS], ['CREATE', 'UPDATE', 'UNCHANGED', 'SKIP', 'ARCHIVE', 'RESTORE']);
  assert.deepEqual([...LAST_APPLY_ACTIONS], [...MODEL_ACTIONS, 'ERROR']);
  assert.deepEqual([...LEDGER_MODEL_STATES], ['ACTIVE', 'MISSING', 'ARCHIVED', 'EXCLUDED']);
  assert.deepEqual([...CATEGORY_MODES], ['AUTO', 'MAPPED', 'IGNORED']);
  assert.deepEqual([...FIELD_GROUPS], ['title', 'description', 'brand', 'mpn', 'status']);
  assert.deepEqual([...APPLY_STAGES], ['fetch', 'plan', 'collections', 'products', 'finalize', 'report']);
  assert.equal(APPLY_ISSUE_CODES.length, 26);
  assert.equal(new Set(APPLY_ISSUE_CODES).size, 26);
  assert.equal(APPLY_GUARD_CODES.length, 7);
  for (const code of APPLY_GUARD_CODES) assert.ok(APPLY_ISSUE_CODES.includes(code), code);
  assert.equal(APPLY_REFUSAL_CODES.length, 10);
  assert.equal(MAPPING_ERROR_CODES.length, 6);
  assert.equal(DRY_RUN_MAX_AGE_MS, 24 * 60 * 60 * 1000);
});

test('the phase 2 error codes are the ones phase 1 does not know yet', () => {
  assert.equal(APPLY_ERROR_CODES.length, 11);
  for (const code of APPLY_ERROR_CODES) assert.ok(!SUPPLIER_ERROR_CODES.includes(code), code);
  // The repeated codes keep their phase 1 sentences.
  for (const code of ['SUPPLIER_NOT_VERIFIED', 'SUPPLIER_RUN_ACTIVE', 'SUPPLIER_RUN_LIMIT', 'SUPPLIER_RUN_OPTIONS_INVALID']) {
    assert.ok(SUPPLIER_ERROR_CODES.includes(code), code);
    assert.ok(!APPLY_ERROR_CODES.includes(code), code);
  }
  assert.ok(isApplyGuardCode('GUARD_SHORT_LIST'));
  assert.ok(!isApplyGuardCode('WRITE_FAILED'));
  assert.ok(!isApplyGuardCode(null));
});

// ─── The import form ─────────────────────────────────────────────────────────

test('model codes: separators, duplicates, bounds', () => {
  assert.deepEqual(parseModelCodes('CA6554, CA6555\nCA6554;  CA6556\t'), { codes: ['CA6554', 'CA6555', 'CA6556'], issue: null });
  assert.deepEqual(parseModelCodes('  \n '), { codes: [], issue: null });
  assert.equal(parseModelCodes('x'.repeat(65)).issue, 'tooLong');
  assert.equal(parseModelCodes('x'.repeat(64)).issue, null);
  const many = Array.from({ length: 201 }, (_, i) => `M${i}`).join(' ');
  assert.equal(parseModelCodes(many).issue, 'tooMany');
  assert.equal(parseModelCodes(many.split(' ').slice(0, 200).join(' ')).issue, null);
});

test('form problems: the allowlist bounds and the image pilot rule', () => {
  assert.deepEqual(applyFormIssues({ ...DEFAULT_APPLY_FORM }), []);
  assert.deepEqual(applyFormIssues({ ...DEFAULT_APPLY_FORM, image_mode: 'supplier_url' }), ['imageNeedsAllowlist']);
  assert.deepEqual(applyFormIssues({ ...DEFAULT_APPLY_FORM, image_mode: 'supplier_url', codesText: 'A1 A2' }), []);
  const fifty = Array.from({ length: 50 }, (_, i) => `M${i}`).join(' ');
  assert.deepEqual(applyFormIssues({ ...DEFAULT_APPLY_FORM, image_mode: 'supplier_url', codesText: fifty }), []);
  assert.deepEqual(applyFormIssues({ ...DEFAULT_APPLY_FORM, image_mode: 'supplier_url', codesText: `${fifty} M51` }), ['imageNeedsAllowlist']);
  assert.deepEqual(applyFormIssues({ ...DEFAULT_APPLY_FORM, codesText: 'x'.repeat(65) }), ['codesTooLong']);
});

test('options and the run body: defaults leave the optional keys out, nothing else is sent', () => {
  const options = applyOptionsFromForm({ ...DEFAULT_APPLY_FORM });
  assert.deepEqual(options, { source: 'fetch', model_codes: null, origin: null, image_mode: 'none', publish: 'never', refresh_text: false });
  assert.deepEqual(importRunBody('DRY_RUN', false, options), {
    kind: 'IMPORT',
    mode: 'DRY_RUN',
    options: { outlet: 'exclude', stock_check: false, source: 'fetch', image_mode: 'none', publish: 'never', refresh_text: false },
  });
  const pilot = applyOptionsFromForm({ ...DEFAULT_APPLY_FORM, source: 'ledger', codesText: 'A1,A2', origin: 'roly', refresh_text: true });
  const body = importRunBody('APPLY', true, pilot);
  assert.equal(body.mode, 'APPLY');
  assert.deepEqual(body.options, {
    outlet: 'include',
    stock_check: false,
    source: 'ledger',
    model_codes: ['A1', 'A2'],
    origin: 'roly',
    image_mode: 'none',
    publish: 'never',
    refresh_text: true,
  });
  assert.deepEqual(Object.keys(body).sort(), ['kind', 'mode', 'options']);
});

// ─── Plan rules ──────────────────────────────────────────────────────────────

const RAW_PREVIEW = {
  v: 1,
  options: { source: 'ledger', model_codes: ['CA6554'], origin: 'roly', image_mode: 'none', publish: 'never', refresh_text: false },
  text_lang: 'en-GB',
  text_lang_is_primary: false,
  ledger_run_id: 'run_1',
  counts: {
    models: { CREATE: 24, UPDATE: 2, UNCHANGED: 3, SKIP: 1, ARCHIVE: 0, RESTORE: 0 },
    skipped: { MODEL_TOO_LARGE: 1 },
    variants: { create: 700, activate: 0, deactivate: 4, relink: 0 },
    collections: { create: 12, update: 0 },
    links: { add: 90, remove: 2 },
    locks: { title: 2 },
    publish: 0,
  },
  issues: { OPTION_MISSING: 3, FIELD_LOCKED: 2 },
  guards: [{ code: 'GUARD_SHORT_LIST', blocking: false, detail: { share: 0.4 } }],
  blocking: false,
  samples: [
    {
      supplier_code: 'CA6554',
      action: 'CREATE',
      before: null,
      after: { title: 'Beagle T-shirt', status: 'DRAFT', variants: 12, active_variants: 12, colors: ['White', 'Black'], sizes: ['S', 'M'], links: 3, price: '12.00', cost_amount: '3.10' },
    },
  ],
  price_base_amount: '9.99',
};

test('the preview block keeps named fields only, bounded, and never a price', () => {
  const preview = normalizeApplyPreview(RAW_PREVIEW);
  assert.equal(preview.text_lang, 'en-GB');
  assert.equal(preview.text_lang_is_primary, false);
  assert.equal(preview.counts.models.CREATE, 24);
  assert.deepEqual(preview.options.model_codes, ['CA6554']);
  assert.deepEqual(preview.guards, [{ code: 'GUARD_SHORT_LIST', blocking: false }]);
  assert.equal(preview.blocking, false);
  assert.equal(preview.samples[0].after.title, 'Beagle T-shirt');
  assert.equal(preview.samples[0].before, null);
  const text = JSON.stringify(preview);
  for (const secret of ['12.00', '3.10', '9.99', 'cost_amount', 'price_base_amount', 'detail']) assert.ok(!text.includes(secret), secret);
});

test('a blocking guard blocks even without the flag; a missing block is null', () => {
  const preview = normalizeApplyPreview({ ...RAW_PREVIEW, blocking: undefined, guards: [{ code: 'GUARD_EMPTY_LEDGER', blocking: true }] });
  assert.equal(preview.blocking, true);
  assert.equal(normalizeApplyPreview(null), null);
  assert.equal(normalizeApplyPreview('x'), null);
  // A sparse block still renders: every counter is 0.
  const sparse = normalizeApplyPreview({});
  assert.equal(sparse.counts.models.CREATE, 0);
  assert.deepEqual(sparse.samples, []);
  assert.equal(sparse.options.source, 'fetch');
  assert.equal(planIsEmpty(sparse.counts), true);
});

test('the executed block: outcomes by action, timings, guards', () => {
  const block = normalizeApplyReport({
    v: 1,
    options: { source: 'fetch' },
    text_lang: 'sv-SE',
    ledger_run_id: 'run_2',
    models: { CREATE: 20, ERROR: 1, UNKNOWN: 9 },
    variants: { create: 500, activate: 1, deactivate: 2, relink: 0 },
    collections: { created: 5, updated: 1, adopted: 2 },
    links: { added: 40, removed: 1 },
    locks: { title: 1 },
    published: 0,
    guards: [],
    tx_ms: { n: 21, p50: 80, p95: 400, max: 900 },
    lock_timeouts: 1,
    retries: 1,
    index: { rebuild_calls: 2, rank_refreshes: 1, store_rebuilds: 0 },
    revalidations: 1,
    stage_ms: { products: 12000, plan: 'x' },
  });
  assert.equal(block.models.CREATE, 20);
  assert.equal(block.models.ERROR, 1);
  assert.ok(!('UNKNOWN' in block.models));
  assert.equal(block.tx_ms.p95, 400);
  assert.deepEqual(block.stage_ms, { products: 12000 });
  assert.equal(block.collections.adopted, 2);
  assert.equal(normalizeApplyReport(undefined), null);
});

test('both blocks are read from a raw report; a report of blocks only gets a version', () => {
  const blocks = applyBlocksOf({ v: 2, apply_preview: RAW_PREVIEW });
  assert.ok(blocks.apply_preview);
  assert.equal(blocks.apply, null);
  assert.deepEqual(applyBlocksOf({ v: 2 }), { apply_preview: null, apply: null });
  assert.deepEqual(reportInput({ apply: { v: 1 } }), { apply: { v: 1 }, v: 2 });
  assert.deepEqual(reportInput({ v: 1, apply: { v: 1 } }), { v: 1, apply: { v: 1 } });
  assert.equal(reportInput(null), null);
});

test('plan totals: only shop changes count as writes', () => {
  const { counts } = normalizeApplyPreview(RAW_PREVIEW);
  assert.equal(plannedWrites(counts), 26);
  assert.equal(planIsEmpty(counts), false);
  const empty = normalizeApplyPreview({ counts: { models: { UNCHANGED: 30, SKIP: 2 } } }).counts;
  assert.equal(plannedWrites(empty), 0);
  assert.equal(planIsEmpty(empty), true);
});

const run = (over) => ({ id: 'r', mode: 'DRY_RUN', status: 'SUCCEEDED', has_report: true, finished_at: '2026-12-09T10:00:00.000Z', created_at: '2026-12-09T09:50:00.000Z', ...over });
const NOW = Date.parse('2026-12-09T12:00:00.000Z');

test('the plan to apply: newest successful dry run with a report, not older than a day', () => {
  assert.deepEqual(latestPlannedRun([run({ id: 'a' }), run({ id: 'b' })], NOW), { id: 'a', finished_at: '2026-12-09T10:00:00.000Z' });
  // Applies, failed runs and runs without a report are passed over.
  assert.equal(latestPlannedRun([run({ id: 'x', mode: 'APPLY' }), run({ id: 'y', status: 'FAILED' }), run({ id: 'z', has_report: false }), run({ id: 'ok' })], NOW).id, 'ok');
  // The newest dry run is too old: an older one is older still.
  assert.equal(latestPlannedRun([run({ finished_at: '2026-12-08T11:59:59.000Z' })], NOW), null);
  assert.equal(latestPlannedRun([run({ finished_at: '2026-12-08T12:00:00.000Z' })], NOW).id, 'r');
  assert.equal(latestPlannedRun([], NOW), null);
  assert.equal(latestPlannedRun([run({ finished_at: null, created_at: 'not a date' })], NOW), null);
});

test('why Apply is off, in order', () => {
  const preview = normalizeApplyPreview(RAW_PREVIEW);
  const base = { connectionActive: true, runActive: false, environment: 'production', platformCategoryId: 'cat_1', preview };
  assert.equal(applyBlocker(base), null);
  assert.equal(applyBlocker({ ...base, runActive: true }), 'runActive');
  assert.equal(applyBlocker({ ...base, connectionActive: false }), 'needsVerified');
  assert.equal(applyBlocker({ ...base, environment: 'development' }), 'developmentEnvironment');
  assert.equal(applyBlocker({ ...base, platformCategoryId: null }), 'categoryRequired');
  assert.equal(applyBlocker({ ...base, preview: null }), 'noPlan');
  assert.equal(applyBlocker({ ...base, preview: { ...preview, blocking: true } }), 'planBlocked');
  assert.equal(applyBlocker({ ...base, preview: normalizeApplyPreview({}) }), 'planEmpty');
});

test('why Plan is off: an import from the ledger needs no supplier login', () => {
  const ledger = applyOptionsFromForm({ ...DEFAULT_APPLY_FORM, source: 'ledger' });
  const fetch = applyOptionsFromForm({ ...DEFAULT_APPLY_FORM });
  assert.equal(planBlocker({ connectionActive: false, runActive: false, options: fetch }), 'needsVerified');
  assert.equal(planBlocker({ connectionActive: false, runActive: false, options: ledger }), null);
  assert.equal(planBlocker({ connectionActive: true, runActive: true, options: ledger }), 'runActive');
  assert.equal(planBlocker({ connectionActive: true, runActive: false, options: fetch }), null);
});

// ─── Models and categories ───────────────────────────────────────────────────

test('models: named fields only, unknown values fall back, locks of unknown groups are dropped', () => {
  const answer = normalizeModelsAnswer({
    items: [
      {
        code: 'CA6554',
        model_id: '6554',
        brand: 'roly',
        name: 'Beagle',
        state: 'EXCLUDED',
        excluded_reason: 'product_deleted',
        variant_count: 12,
        missing_count: 0,
        product_id: 'p1',
        product_status: 'DRAFT',
        locks: [{ field: 'title', at: '2026-12-09T10:00:00.000Z' }, { field: 'sku', at: 'x' }],
        last_apply_action: 'CREATE',
        last_apply_run_id: 'run_1',
        applied_at: '2026-12-09T10:00:00.000Z',
        last_seen_at: '2026-12-09T09:00:00.000Z',
        cost_amount: '3.10',
      },
      { code: '' },
      { code: 'X1', state: 'WEIRD', excluded_reason: 'nope', last_apply_action: 'NOPE' },
    ],
    total: 2,
    page: 0,
    limit: 50,
    by_state: { ACTIVE: 1, EXCLUDED: 1, bad: 'x' },
  });
  assert.equal(answer.items.length, 2);
  const [a, b] = answer.items;
  assert.deepEqual(a.locks, [{ field: 'title', at: '2026-12-09T10:00:00.000Z' }]);
  assert.equal(includeIsReimport(a), true);
  assert.equal(b.state, 'ACTIVE');
  assert.equal(b.excluded_reason, null);
  assert.equal(b.last_apply_action, null);
  assert.equal(answer.page, 1);
  assert.deepEqual(answer.by_state, { ACTIVE: 1, EXCLUDED: 1 });
  assert.ok(!JSON.stringify(answer).includes('3.10'));
  assert.equal(includeIsReimport({ excluded_reason: 'owner' }), false);
});

test('models query and bodies', () => {
  assert.equal(modelsQuery({ page: 1 }), '?page=1&limit=50');
  assert.equal(modelsQuery({ state: 'EXCLUDED', q: ' ca65 ', page: 3 }), '?state=EXCLUDED&q=ca65&page=3&limit=50');
  assert.equal(modelsQuery({ state: 'BOGUS', q: 'x'.repeat(100), page: 0.2 }), `?q=${'x'.repeat(64)}&page=1&limit=50`);
  assert.deepEqual(unlockBody('title'), { field: 'title' });
});

test('categories: tree order is kept, depth and mode are bounded', () => {
  const answer = normalizeCategoriesAnswer({
    items: [
      { id: '1', parent_id: null, name: 'Clothing', brand: 'roly', sort_order: 1, depth: 0, state: 'ACTIVE', mode: 'AUTO', collection: { id: 'c1', name: 'Clothing', slug: 'clothing', managed: true }, model_count: 40 },
      { id: '2', parent_id: '1', name: 'T-shirts', depth: 99, state: 'MISSING', mode: 'MAPPED', collection: { id: '' }, model_count: 'x' },
      { name: 'no id' },
    ],
    total: 3,
  });
  assert.equal(answer.items.length, 2);
  assert.deepEqual(answer.items[0].collection, { id: 'c1', name: 'Clothing', slug: 'clothing', managed: true });
  assert.equal(answer.items[1].depth, 12);
  assert.equal(answer.items[1].collection, null);
  assert.equal(answer.items[1].state, 'MISSING');
  assert.equal(answer.items[1].model_count, 0);
  assert.equal(normalizeCategoriesAnswer(null).items.length, 0);
});

test('category save: a collection goes with MAPPED only, and MAPPED needs one', () => {
  assert.deepEqual(categoryBody('AUTO', 'c1'), { mode: 'AUTO' });
  assert.deepEqual(categoryBody('IGNORED', null), { mode: 'IGNORED' });
  assert.deepEqual(categoryBody('MAPPED', 'c1'), { mode: 'MAPPED', creator_category_id: 'c1' });
  assert.deepEqual(categoryBody('MAPPED', null), { mode: 'MAPPED' });
  assert.equal(categoryMappingReady('MAPPED', null), false);
  assert.equal(categoryMappingReady('MAPPED', 'c1'), true);
  assert.equal(categoryMappingReady('AUTO', null), true);
});

test('platform category options: path labels, the dashboard language first, the slug as the last resort', () => {
  const tree = [
    { id: 'a', slug: 'apparel', translations: [{ locale: 'en', name: 'Apparel' }, { locale: 'sv', name: 'Kläder' }], children: [{ id: 'b', slug: 'tops', translations: [{ locale: 'en', name: 'Tops' }] }] },
    { id: 'c', slug: 'bags', translations: [] },
    { slug: 'no-id' },
  ];
  assert.deepEqual(platformCategoryOptions(tree, 'sv'), [
    { value: 'a', label: 'Kläder' },
    { value: 'b', label: 'Kläder › Tops' },
    { value: 'c', label: 'bags' },
  ]);
  assert.deepEqual(platformCategoryOptions(tree)[0], { value: 'a', label: 'Apparel' });
  assert.deepEqual(platformCategoryOptions(null), []);
});

// ─── Run view and stages ─────────────────────────────────────────────────────

test('a run knows whether it is a plan or an import; import stages are known', () => {
  assert.equal(normalizeRun({ id: 'r1', mode: 'APPLY' }).mode, 'APPLY');
  assert.equal(normalizeRun({ id: 'r1', mode: 'DRY_RUN' }).mode, 'DRY_RUN');
  assert.equal(normalizeRun({ id: 'r1' }).mode, 'DRY_RUN');
  for (const stage of APPLY_STAGES) assert.equal(runStage({ progress: { stage, done: 1, total: 2 } }), stage);
  assert.equal(runStage({ progress: { stage: 'prices', done: 1, total: 2 } }), 'prices');
  assert.equal(runStage({ progress: { stage: 'nope', done: 1, total: 2 } }), null);
});

// ─── Static rules ────────────────────────────────────────────────────────────

test('the route path is spelled in the helper files only', () => {
  for (const file of ['./supplierSyncApply.ts', './supplierSyncApply.api.ts']) {
    assert.ok(!read(file).includes('/stores/my/supplier-sync'), file);
  }
});

test('no screen shows a price, a cost or a supplier address', () => {
  for (const file of ['../components/supplier-sync/ApplyPreview.tsx', '../components/supplier-sync/ApplyCard.tsx', '../components/supplier-sync/ModelsTable.tsx', '../components/supplier-sync/CategoryMapTable.tsx']) {
    const src = read(file);
    assert.ok(!/cost_|price_|\.price\b|\.cost\b|\bean\b/i.test(src), file);
    assert.ok(!/localStorage|sessionStorage|console\.|document\.cookie/.test(src), file);
  }
});
