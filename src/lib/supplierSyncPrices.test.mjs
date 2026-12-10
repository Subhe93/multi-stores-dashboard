// Supplier price screens (sale prices and the REPRICE run): code lists, the
// normalizers, the exact figures of the live example against the independent
// hand table of the design, the form checks, the run bodies, and the texts.
// Run: node --experimental-strip-types --test src/lib/supplierSyncPrices.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from './supplierSyncPrices.ts';
import { normalizeRun, SUPPLIER_TABS } from './supplierSync.ts';
import { latestPlannedRun } from './supplierSyncApply.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const cache = new Map();
const messages = (locale) => {
  if (!cache.has(locale)) cache.set(locale, JSON.parse(read(`../i18n/messages/${locale}.json`)));
  return cache.get(locale);
};
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const args = (text) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
function leaves(node, prefix = '') {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node ?? {}).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

// ─── Code lists (the same words as the API constants) ───────────────────────

test('code lists spell the same words, in the same order, as the API', () => {
  assert.deepEqual([...P.SALE_STATES], ['PRICED', 'HELD', 'UNPRICED', 'MANUAL']);
  assert.deepEqual([...P.MODEL_PRICE_ACTIONS], ['PRICE', 'UNCHANGED', 'MANUAL', 'UNPRICED', 'SKIP']);
  assert.deepEqual([...P.PRICE_ACTIONS], ['PRICE', 'UNCHANGED', 'MANUAL', 'UNPRICED', 'SKIP', 'ERROR']);
  assert.deepEqual([...P.RULE_SET_STATUSES], ['DRAFT', 'APPLIED', 'SUPERSEDED', 'DISCARDED']);
  assert.deepEqual([...P.PENDING_STATUSES], ['PENDING', 'APPROVED', 'REJECTED', 'APPLIED', 'SUPERSEDED']);
  assert.deepEqual([...P.VARIANT_CHANGES], ['first_price', 'up', 'down', 'same', 'held', 'hidden', 'unhidden', 'unlinked', 'none']);
  assert.deepEqual([...P.RULE_SET_WARNING_CODES], ['BELOW_ONE', 'FACTOR_JUMP', 'FX_RANGE']);
  assert.equal(P.RULE_SET_ISSUE_CODES.length, 22);
  assert.deepEqual([...P.CONFIRMABLE_PRICE_GUARD_CODES], ['GUARD_UNPRICED_SHARE', 'GUARD_MEDIAN_JUMP', 'GUARD_EXTREME', 'GUARD_BELOW_COST', 'GUARD_RULE_NOT_EXPLAINING']);
  assert.deepEqual([...P.HARD_PRICE_GUARD_CODES], ['GUARD_APP_OFF', 'GUARD_STORE_UNREADABLE', 'PRICE_RULE_INVALID', 'REPRICE_PLAN_CHANGED', 'GUARD_PRICE_LOSS']);
  assert.equal(P.REPRICE_REFUSAL_CODES.length, 10);
  assert.equal(P.PRICE_ROUTE_ERROR_CODES.length, 10);
  assert.equal(P.REPRICE_DRY_RUN_MAX_AGE_MS, 24 * 60 * 60 * 1000);
  assert.deepEqual([...P.CHANGE_BUCKET_BOUNDS_PCT], [1, 5, 15, 30]);
  assert.equal(P.isPriceGuardCode('GUARD_EXTREME'), true);
  assert.equal(P.isPriceGuardCode('PRICE_MISSING'), false);
  assert.equal(P.isPriceGuardCode(null), false);
});

// ─── Normalizers ────────────────────────────────────────────────────────────

const PRIVATE = /(cost|base_price|price_detail|supplier_price|net_price|purchase|wholesale|margin_amount)/i;

test('no shape names a private column', () => {
  const src = read('./supplierSyncPrices.ts');
  // Names with the word cost: only the count and the switch of the public API.
  const hits = [...src.matchAll(/[A-Za-z_]*(?:cost|price_detail)[A-Za-z_]*/gi)].map((m) => m[0]);
  const allowed = /^(below_cost|allow_below_cost|GUARD_BELOW_COST|ALLOW_BELOW_COST|belowCost|allowBelowCost|cost)$/;
  for (const hit of new Set(hits)) assert.ok(allowed.test(hit), `private-looking name: ${hit}`);
  assert.equal(/price_detail/.test(src.replace(/\/\/.*$/gm, '')), false);
});

test('a rule set is copied field by field and bounded', () => {
  const set = P.normalizeRuleSet({
    v: 1,
    base_currency: 'EUR',
    secret: 'x',
    rules: [{ currency: 'SEK', scope: 'GLOBAL', scope_ref: null, multiplier: '2', fx_rate: '11.05', round_step: '1', round_mode: 'up', fx_set_at: '2026-12-01', extra: 'no' }],
    policy: { zero_price: 'hide', manual_prices: 'keep', update_mode: 'manual', hold_pct: 15, allow_below_cost: false, fx_reminder_days: 90, other: 1 },
  });
  assert.ok(set);
  assert.equal(set.rules.length, 1);
  assert.equal('extra' in set.rules[0], false);
  assert.equal('secret' in set, false);
  assert.equal('other' in set.policy, false);
  assert.equal(P.normalizeRuleSet('nope'), null);
  assert.equal(P.normalizeRuleSet(null), null);
});

test('the pending answer keeps named fields and drops rows without a number', () => {
  const answer = P.normalizePendingAnswer({
    items: [
      { supplier_sku: 'A1', model_code: 'M1', currency: 'SEK', old_amount: '10.00', new_amount: '12.00', change_pct: '20.00', status: 'PENDING', run_id: 'r', private: 'x' },
      { supplier_sku: 'A2', old_amount: 'abc', new_amount: '1.00' },
      { supplier_sku: '', old_amount: '1', new_amount: '2' },
    ],
    total: 1,
    page: 2,
    by_status: { PENDING: 1 },
  });
  assert.equal(answer.items.length, 1);
  assert.equal('private' in answer.items[0], false);
  assert.equal(answer.page, 2);
  assert.deepEqual(P.normalizeDecideAnswer({ changed: 3, x: 1 }), { changed: 3 });
  assert.deepEqual(P.normalizeDecideAnswer(null), { changed: 0 });
});

test('the repriceOptions normalizer accepts only what the API accepts', () => {
  const digest = 'a'.repeat(64);
  const o = P.normalizeRepriceOptions({ rule_set_version: 3, model_codes: ['A', 'B'], origin: 'roly', trigger: 'rule_change', approve_held: true, confirm_digest: digest, accept: ['GUARD_EXTREME'], zzz: 1 });
  assert.equal(o.rule_set_version, 3);
  assert.equal(o.origin, 'roly');
  assert.equal(o.trigger, 'rule_change');
  assert.equal(o.approve_held, true);
  assert.equal(o.confirm_digest, digest);
  assert.equal('zzz' in o, false);
  const bad = P.normalizeRepriceOptions({ rule_set_version: 0, origin: 'other', trigger: 'x', approve_held: 'yes', confirm_digest: 'short' });
  assert.equal(bad.rule_set_version, null);
  assert.equal(bad.origin, null);
  assert.equal(bad.trigger, 'manual');
  assert.equal(bad.approve_held, false);
  assert.equal(bad.confirm_digest, null);
});

function previewBlock(over = {}) {
  return P.normalizeRepricePreview({
    options: { rule_set_version: 2, approve_held: false },
    rule_set: { version: 2, fingerprint: 'f'.repeat(16) },
    currency: 'SEK',
    ledger_run_id: 'L1',
    counts: { variants: { up: 5, down: 2, same: 10 }, models: { PRICE: 3 }, priced_before: 17, priced_after: 17, zero_guard: 0 },
    needs_accept: [],
    guards: [],
    blocking: false,
    digest: 'd'.repeat(64),
    ...over,
  });
}

test('a preview block is bounded and a hard guard blocks even without the flag', () => {
  const p = previewBlock();
  assert.equal(p.digest, 'd'.repeat(64));
  assert.equal(p.counts.variants.up, 5);
  assert.equal(p.counts.variants.held, 0);
  assert.equal(p.change.histogram.length, 5);
  assert.equal(p.blocking, false);
  const hard = previewBlock({ guards: [{ code: 'GUARD_PRICE_LOSS', blocking: true, confirmable: false, detail: {} }] });
  assert.equal(hard.blocking, true);
  const noDigest = previewBlock({ digest: 'xyz' });
  assert.equal(noDigest.digest, '');
  assert.equal(P.normalizeRepricePreview(null), null);
  assert.equal(P.normalizeRepriceReport(undefined), null);
  assert.deepEqual(P.repriceBlocksOf({}), { reprice_preview: null, reprice: null });
});

test('a model price view keeps nothing private', () => {
  const m = P.normalizeModelPrice({
    code: 'M1',
    version: 2,
    currency: 'SEK',
    action: 'PRICE',
    base_price_before: '76.00',
    base_price_after: '76.00',
    manual: false,
    zero_guard: false,
    variants: [{ supplier_sku: 'S1', state: 'PRICED', change: 'up', old_amount: '70.00', new_amount: '76.00', change_pct: '8.57', active_before: true, active_after: true, cost: '3.40', supplier_amount: '3.40' }],
  });
  assert.ok(m);
  assert.equal(m.variants.length, 1);
  assert.equal(JSON.stringify(m).includes('3.40'), false);
  assert.equal(P.normalizeModelPrice({}), null);
});

// ─── Exact figures (the independent hand table of the design, 14.3) ──────────

const SEK = { multiplier: '2', fx_rate: '11.05', round_step: '1', round_mode: 'up' };
const EUR = { multiplier: '2.5', fx_rate: '1', round_step: '0.05', round_mode: 'up' };

// [base, SEK shown, SEK exact (2 places, half up), EUR shown, EUR exact]
const HAND = [
  ['3.13', 70, '69.17', 7.85, '7.83'],
  ['3.40', 76, '75.14', 8.5, '8.50'],
  ['1.00', 23, '22.10', 2.5, '2.50'],
  ['10.00', 221, '221.00', 25, '25.00'],
  ['2.00', 45, '44.20', 5, '5.00'],
  ['20.00', 442, '442.00', 50, '50.00'],
  ['0.95', 21, '21.00', 2.4, '2.38'],
  ['4.5248', 100, '100.00', 11.35, '11.31'],
  ['4.5249', 101, '100.00', 11.35, '11.31'],
  ['21.50', 476, '475.15', 53.75, '53.75'],
  ['100.00', 2210, '2210.00', 250, '250.00'],
  ['0.01', 1, '0.22', 0.05, '0.03'],
  ['7.69', 170, '169.95', 19.25, '19.23'],
  ['1.06', 24, '23.43', 2.65, '2.65'],
  ['1.62', 36, '35.80', 4.05, '4.05'],
  ['3.24', 72, '71.60', 8.1, '8.10'],
];

function form() {
  return P.ruleSetToForm({
    v: 1,
    base_currency: 'EUR',
    rules: [
      { currency: 'SEK', scope: 'GLOBAL', scope_ref: null, ...SEK, fx_set_at: '2026-12-01' },
      { currency: 'EUR', scope: 'GLOBAL', scope_ref: null, ...EUR, fx_set_at: '2026-12-01' },
    ],
    policy: { zero_price: 'hide', manual_prices: 'keep', update_mode: 'manual', hold_pct: 15, allow_below_cost: false, fx_reminder_days: 90 },
  });
}

test('the live example matches the hand table for all 16 bases in SEK and EUR', () => {
  const f = form();
  for (const [base, sek, sekExact, eur, eurExact] of HAND) {
    const r = P.liveExample(f, base, '');
    assert.equal(r.ok, true, base);
    const bySek = r.lines.find((l) => l.currency === 'SEK');
    const byEur = r.lines.find((l) => l.currency === 'EUR');
    assert.equal(Number(bySek.shown), sek, `SEK ${base}`);
    assert.equal(bySek.exact, sekExact, `SEK exact ${base}`);
    assert.equal(Number(byEur.shown), eur, `EUR ${base}`);
    assert.equal(byEur.exact, eurExact, `EUR exact ${base}`);
    assert.equal(bySek.showFx, true);
    assert.equal(byEur.showFx, false);
  }
});

test('the live example reads a comma as the point and refuses bad input', () => {
  const f = form();
  assert.equal(P.liveExample(f, '3,13', '').ok, true);
  assert.deepEqual(P.liveExample(f, '', ''), { ok: false, reason: 'empty' });
  assert.deepEqual(P.liveExample(f, '  ', ''), { ok: false, reason: 'empty' });
  assert.deepEqual(P.liveExample(f, 'abc', ''), { ok: false, reason: 'invalid' });
  assert.deepEqual(P.liveExample(f, '-3', ''), { ok: false, reason: 'invalid' });
  assert.equal(P.exampleBase(' 3,5 '), '3.5');
  // Trailing zeros after four places are no amount: shown like 3.13.
  assert.equal(P.exampleBase('3.13000'), '3.1300');
  assert.equal(P.liveExample(f, '3.13000', '').ok, true);
  assert.equal(P.liveExample(f, '3.13001', '').ok, false);
});

test('a brand override changes the example only for that brand', () => {
  const f = form();
  const ov = P.overrideRow(f, 'SEK', 'roly');
  assert.ok(ov);
  ov.multiplier = '3';
  f.rules.push(ov);
  const roly = P.liveExample(f, '10.00', 'roly').lines.find((l) => l.currency === 'SEK');
  const stamina = P.liveExample(f, '10.00', 'stamina').lines.find((l) => l.currency === 'SEK');
  const none = P.liveExample(f, '10.00', '').lines.find((l) => l.currency === 'SEK');
  assert.equal(roly.exact, '331.50');
  assert.equal(stamina.exact, '221.00');
  assert.equal(none.exact, '221.00');
});

test('exactProduct, isWholeMultiple and isOne are exact', () => {
  assert.equal(P.exactProduct('3.13', SEK), '69.17');
  assert.equal(P.exactProduct('0.01', SEK), '0.22');
  assert.equal(P.exactProduct('abc', SEK), null);
  assert.equal(P.exactProduct('1', { multiplier: '1.005', fx_rate: '1' }), '1.01');
  assert.equal(P.isWholeMultiple('1', '0.05'), true);
  assert.equal(P.isWholeMultiple('0.05', '1'), false);
  assert.equal(P.isWholeMultiple('0.15', '0.05'), true);
  assert.equal(P.isWholeMultiple('0.1', '0.05'), true);
  assert.equal(P.isWholeMultiple('0.07', '0.05'), false);
  assert.equal(P.isWholeMultiple('0', '1'), false);
  assert.equal(P.isWholeMultiple('x', '1'), false);
  assert.equal(P.isOne('1'), true);
  assert.equal(P.isOne('1.000000'), true);
  assert.equal(P.isOne('1.0001'), false);
  assert.equal(P.isOne('x'), false);
});

// ─── Money and percent text ─────────────────────────────────────────────────

test('money and percent text', () => {
  assert.equal(P.formatMoney(null, 'SEK', 'en'), '–');
  assert.equal(P.formatMoney('abc', 'SEK', 'en'), '–');
  assert.match(P.formatMoney('70.00', 'SEK', 'en'), /70/);
  assert.match(P.formatMoney('70.50', 'SEK', 'en'), /70\.50/);
  assert.equal(P.formatPct(null, 'en'), '–');
  assert.match(P.formatPct('12.5', 'en'), /^\+12\.50 %$/);
  assert.match(P.formatPct('-3', 'en'), /3\.00 %$/);
});

// ─── Run bodies and the apply flow ──────────────────────────────────────────

test('a run body carries the options of this kind only', () => {
  const dry = P.repriceRunBody('DRY_RUN', P.repriceOptionsFromForm({ version: 2, codes: ['A'], origin: 'roly', approve_held: false }));
  assert.equal(dry.kind, 'REPRICE');
  assert.equal(dry.mode, 'DRY_RUN');
  assert.deepEqual(dry.options, { rule_set_version: 2, model_codes: ['A'], origin: 'roly', trigger: 'manual', approve_held: false });
  const empty = P.repriceRunBody('DRY_RUN', P.repriceOptionsFromForm({ version: null, codes: [], origin: '', approve_held: false }));
  assert.deepEqual(empty.options, { trigger: 'manual', approve_held: false });
  // A dry run never sends a digest or an accept list.
  const withDigest = P.repriceRunBody('DRY_RUN', { ...P.DEFAULT_REPRICE_OPTIONS, confirm_digest: 'a'.repeat(64), accept: ['GUARD_EXTREME'] });
  assert.equal('confirm_digest' in withDigest.options, false);
  assert.equal('accept' in withDigest.options, false);
  const apply = P.repriceRunBody('APPLY', { ...P.DEFAULT_REPRICE_OPTIONS, confirm_digest: 'a'.repeat(64), accept: ['GUARD_MEDIAN_JUMP', 'GUARD_EXTREME', 'GUARD_EXTREME'] });
  assert.equal(apply.options.confirm_digest, 'a'.repeat(64));
  assert.deepEqual(apply.options.accept, ['GUARD_EXTREME', 'GUARD_MEDIAN_JUMP']);
  // The import options never appear.
  for (const key of ['fields', 'images', 'publish', 'collections', 'category_mode']) assert.equal(key in apply.options, false);
});

test('an apply repeats the previewed options with the digest and only valid accept codes', () => {
  const p = previewBlock({ options: { rule_set_version: 2, approve_held: true, origin: 'stamina', model_codes: ['A'] }, needs_accept: ['GUARD_EXTREME', 'GUARD_MEDIAN_JUMP'] });
  const o = P.applyOptionsOfPreview(p, ['GUARD_EXTREME', 'GUARD_BELOW_COST', 'GUARD_PRICE_LOSS', 'nonsense', 'GUARD_EXTREME']);
  assert.equal(o.rule_set_version, 2);
  assert.equal(o.approve_held, true);
  assert.equal(o.origin, 'stamina');
  assert.deepEqual(o.model_codes, ['A']);
  assert.equal(o.confirm_digest, 'd'.repeat(64));
  // GUARD_BELOW_COST was not raised by the preview, GUARD_PRICE_LOSS is not confirmable.
  assert.deepEqual(o.accept, ['GUARD_EXTREME']);
  assert.equal(P.allAccepted(p, ['GUARD_EXTREME']), false);
  assert.equal(P.allAccepted(p, ['GUARD_EXTREME', 'GUARD_MEDIAN_JUMP']), true);
  assert.equal(P.allAccepted(previewBlock(), []), true);
});

test('the latest plan is a successful price dry run younger than 24 hours', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const run = (over) => ({ id: 'x', kind: 'REPRICE', mode: 'DRY_RUN', status: 'SUCCEEDED', has_report: true, finished_at: '2026-12-09T10:00:00Z', created_at: '2026-12-09T09:55:00Z', ...over });
  assert.equal(P.latestRepricePlan([run({ id: 'a' })], now).id, 'a');
  assert.equal(P.latestRepricePlan([run({ kind: 'IMPORT' })], now), null);
  assert.equal(P.latestRepricePlan([run({ mode: 'APPLY' })], now), null);
  assert.equal(P.latestRepricePlan([run({ status: 'FAILED' })], now), null);
  assert.equal(P.latestRepricePlan([run({ has_report: false })], now), null);
  assert.equal(P.latestRepricePlan([run({ finished_at: '2026-12-08T11:59:00Z' })], now), null);
  assert.equal(P.latestRepricePlan([run({ finished_at: '2026-12-08T12:00:00Z' })], now).id, 'x');
  // The newest matching run decides, an older one is not used when the newest is too old.
  assert.equal(P.latestRepricePlan([run({ id: 'new', finished_at: '2026-12-07T10:00:00Z' }), run({ id: 'old' })], now), null);
  // An import run in front is skipped.
  assert.equal(P.latestRepricePlan([run({ id: 'imp', kind: 'IMPORT' }), run({ id: 'ok' })], now).id, 'ok');
});

test('the apply blocker names the first reason, in a fixed order', () => {
  const ok = previewBlock({ counts: { variants: { up: 1 }, zero_guard: 0 } });
  assert.equal(P.priceApplyBlocker({ runActive: true, preview: ok, currentVersion: 2 }), 'runActive');
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: null, currentVersion: 2 }), 'noPlan');
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: previewBlock({ digest: '' }), currentVersion: 2 }), 'noPlan');
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: previewBlock({ blocking: true }), currentVersion: 2 }), 'planBlocked');
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: ok, currentVersion: 3 }), 'versionMoved');
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: previewBlock({ counts: { variants: { same: 4 }, zero_guard: 0 } }), currentVersion: 2 }), 'planEmpty');
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: previewBlock({ counts: { variants: { same: 4 }, zero_guard: 2 } }), currentVersion: 2 }), null);
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: ok, currentVersion: 2 }), null);
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: ok, currentVersion: null }), null);
  // The order: a running run beats everything, a blocked plan beats a moved version.
  assert.equal(P.priceApplyBlocker({ runActive: false, preview: previewBlock({ blocking: true }), currentVersion: 9 }), 'planBlocked');
});

test('guard verdicts and the typed store name', () => {
  assert.equal(P.guardVerdict({ code: 'x', blocking: false, confirmable: true, detail: {} }), 'ok');
  assert.equal(P.guardVerdict({ code: 'x', blocking: true, confirmable: true, detail: {} }), 'needsAccept');
  assert.equal(P.guardVerdict({ code: 'x', blocking: true, confirmable: false, detail: {} }), 'blocks');
  assert.equal(P.typedNameMatches(' Namez ', 'namez'), true);
  assert.equal(P.typedNameMatches('Namez AB', 'namez'), false);
  assert.equal(P.typedNameMatches('', ''), false);
  assert.equal(P.typedNameMatches('x', null), false);
});

test('histogram widths and bucket bounds', () => {
  assert.deepEqual(P.histogramWidths([0, 0, 0, 0, 0]), [0, 0, 0, 0, 0]);
  const w = P.histogramWidths([10, 5, 0, 0, 0]);
  assert.equal(w[0], 100);
  assert.equal(w[1], 50);
  assert.deepEqual(P.bucketBounds(0), { from: 0, to: 1 });
  assert.deepEqual(P.bucketBounds(3), { from: 15, to: 30 });
  assert.deepEqual(P.bucketBounds(4), { from: 30, to: null });
});

// ─── Form: body, checks and issue placement ─────────────────────────────────

test('the save body trims, drops the local key and clears the day of a changed rate', () => {
  const f = form();
  assert.equal(JSON.stringify(P.saveRuleSetBody(f)).includes('"id"'), false);
  f.rules[0].fx_rate = ' 11.10 ';
  f.note = '  hello  ';
  const body = P.saveRuleSetBody(f, ['FX_RANGE', 'BELOW_ONE', 'FX_RANGE']);
  assert.equal(body.rules[0].fx_rate, '11.10');
  assert.equal(body.rules[0].fx_set_at, null);
  assert.equal(body.rules[1].fx_set_at, '2026-12-01');
  assert.equal(body.note, 'hello');
  assert.deepEqual(body.confirm, ['BELOW_ONE', 'FX_RANGE']);
  assert.equal(body.policy.hold_pct, 15);
  assert.equal(P.formIsUnchanged(form(), P.startingSet({ draft: null, applied: null, defaults: P.ruleSetToForm ? { v: 1, base_currency: 'EUR', rules: [], policy: { zero_price: 'hide', manual_prices: 'keep', update_mode: 'manual', hold_pct: 15, allow_below_cost: false, fx_reminder_days: 90 } } : null }).set, ''), false);
});

const CONTEXT = { storeCurrency: 'SEK', bandSteps: { SEK: '1', EUR: '0.05' } };

test('a good form has no issue', () => {
  assert.deepEqual(P.ruleFormIssues(form(), CONTEXT), []);
});

test('the form check mirrors the API codes and the places they belong', () => {
  const f = form();
  f.rules[0].multiplier = '0';
  f.policy.hold_pct = '0';
  f.policy.fx_reminder_days = '3';
  const issues = P.ruleFormIssues(f, CONTEXT);
  const has = (code, path) => issues.some((i) => i.code === code && i.path === path);
  assert.ok(has('MULTIPLIER', 'rules.0.multiplier'));
  assert.ok(has('HOLD_PCT', 'policy.hold_pct'));
  assert.ok(has('FX_REMINDER_DAYS', 'policy.fx_reminder_days'));
  const targets = P.issueTargets(issues);
  assert.deepEqual(targets.rows[0].multiplier, ['MULTIPLIER']);
  assert.deepEqual(targets.policy.hold_pct, ['HOLD_PCT']);
});

test('the band step rule: SEK step must be a whole multiple of 1, EUR of 0.05', () => {
  const sekOff = form();
  sekOff.rules[0].round_step = '0.5';
  assert.ok(P.ruleFormIssues(sekOff, CONTEXT).some((i) => i.code === 'ROUND_STEP_BAND' && i.path === 'rules.0.round_step'));
  const sekTwo = form();
  sekTwo.rules[0].round_step = '5';
  assert.equal(P.ruleFormIssues(sekTwo, CONTEXT).some((i) => i.code === 'ROUND_STEP_BAND'), false);
  const eurOff = form();
  eurOff.rules[1].round_step = '0.03';
  assert.ok(P.ruleFormIssues(eurOff, CONTEXT).some((i) => i.code === 'ROUND_STEP_BAND' && i.path === 'rules.1.round_step'));
  const eurOk = form();
  eurOk.rules[1].round_step = '0.10';
  assert.equal(P.ruleFormIssues(eurOk, CONTEXT).some((i) => i.code === 'ROUND_STEP_BAND'), false);
});

test('structure checks: duplicate, missing global, store currency, base rate, scope', () => {
  const dup = form();
  dup.rules.push({ ...dup.rules[0], id: 'dup' });
  assert.ok(P.ruleFormIssues(dup, CONTEXT).some((i) => i.code === 'RULE_DUPLICATE'));

  const noGlobal = form();
  noGlobal.rules.push({ ...noGlobal.rules[0], id: 'o', currency: 'NOK', scope: 'ORIGIN', scope_ref: 'roly' });
  assert.ok(P.ruleFormIssues(noGlobal, CONTEXT).some((i) => i.code === 'RULE_GLOBAL_MISSING'));

  const noRef = form();
  noRef.rules.push({ ...noRef.rules[0], id: 'r', scope: 'ORIGIN', scope_ref: '' });
  assert.ok(P.ruleFormIssues(noRef, CONTEXT).some((i) => i.code === 'RULE_SCOPE_REF'));

  const noStore = form();
  noStore.rules = noStore.rules.filter((r) => r.currency !== 'SEK');
  assert.ok(P.ruleFormIssues(noStore, CONTEXT).some((i) => i.code === 'RULE_STORE_CURRENCY'));

  const baseFx = form();
  baseFx.rules[1].fx_rate = '1.2';
  assert.ok(P.ruleFormIssues(baseFx, CONTEXT).some((i) => i.code === 'RULE_BASE_FX' && i.path === 'rules.1.fx_rate'));

  const none = form();
  none.rules = [];
  assert.ok(P.ruleFormIssues(none, CONTEXT).some((i) => i.code === 'RULE_SET_SHAPE'));

  const many = form();
  many.rules = Array.from({ length: 13 }, (_, i) => ({ ...many.rules[0], id: `m${i}`, currency: `X${String.fromCharCode(65 + i)}Z` }));
  assert.ok(P.ruleFormIssues(many, CONTEXT).some((i) => i.code === 'RULE_SET_TOO_MANY'));
});

test('issue placement: row fields, whole rows, policy, the rest; unknown codes become the shape issue', () => {
  const t = P.issueTargets([
    { code: 'MULTIPLIER', path: 'rules.2.multiplier' },
    { code: 'RULE_DUPLICATE', path: 'rules.1' },
    { code: 'HOLD_PCT', path: 'policy.hold_pct' },
    { code: 'BASE_CURRENCY', path: 'base_currency' },
    { code: 'BASE_CURRENCY', path: 'base_currency' },
    { code: 'MADE_UP', path: 'rules' },
  ]);
  assert.deepEqual(t.rows[2].multiplier, ['MULTIPLIER']);
  assert.deepEqual(t.rows[1][''], ['RULE_DUPLICATE']);
  assert.deepEqual(t.policy.hold_pct, ['HOLD_PCT']);
  assert.deepEqual(t.general, ['BASE_CURRENCY', 'RULE_SET_SHAPE']);
});

test('overrides: a copy of the global rule, one per currency and brand, bounded', () => {
  const f = form();
  assert.equal(P.missingOverrides(f).length, 4);
  const a = P.overrideRow(f, 'SEK', 'roly');
  assert.equal(a.scope, 'ORIGIN');
  assert.equal(a.multiplier, '2');
  assert.equal(P.overrideRow(f, 'NOK', 'roly'), null);
  f.rules.push(a);
  assert.equal(P.overrideRow(f, 'SEK', 'roly'), null);
  assert.equal(P.missingOverrides(f).length, 3);
});

test('a refused save: code, issues and warnings are read from the error', () => {
  const err = Object.assign(new Error('x'), {
    code: 'PRICE_RULES_INVALID',
    payload: { issues: [{ code: 'MULTIPLIER', path: 'rules.0.multiplier', extra: 1 }, { code: '', path: 'x' }], warnings: ['FX_RANGE', 'BOGUS'] },
  });
  assert.deepEqual(P.saveFailure(err), { code: 'PRICE_RULES_INVALID', issues: [{ code: 'MULTIPLIER', path: 'rules.0.multiplier' }], warnings: ['FX_RANGE'] });
  assert.deepEqual(P.saveFailure(null), { code: null, issues: [], warnings: [] });
  assert.deepEqual(P.saveFailure('boom'), { code: null, issues: [], warnings: [] });
});

// ─── Days ───────────────────────────────────────────────────────────────────

test('whole days since a calendar day, and the rate reminder', () => {
  const now = Date.parse('2026-12-09T23:30:00Z');
  assert.equal(P.daysSince('2026-12-09', now), 0);
  assert.equal(P.daysSince('2026-12-01', now), 8);
  assert.equal(P.daysSince('2026-12-10', now), 0);
  assert.equal(P.daysSince('2026-02-31', now), null);
  assert.equal(P.daysSince('nope', now), null);
  assert.equal(P.daysSince(null, now), null);
  const f = form();
  const row = { ...f.rules[0], fx_set_at: '2026-08-01' };
  assert.deepEqual(P.fxAge(row, f, now), { changed: false, days: 130, stale: true });
  assert.equal(P.fxAge({ ...row, fx_set_at: '2026-12-01' }, f, now).stale, false);
  assert.deepEqual(P.fxAge({ ...row, fx_rate: '12' }, f, now), { changed: true, days: null, stale: false });
  // The base currency has no rate to keep fresh.
  assert.equal(P.fxAge({ ...f.rules[1], fx_set_at: '2020-01-01' }, f, now).stale, false);
  assert.match(P.formatDay('2026-12-09', 'en'), /2026/);
  assert.equal(P.formatDay('x', 'en'), 'x');
  assert.equal(P.formatDay(null, 'en'), '–');
  assert.equal(P.ageDays('2026-12-08T12:00:00Z', Date.parse('2026-12-09T13:00:00Z')), 1);
  assert.equal(P.ageDays('bad', 0), null);
});

// ─── Queries and the pending list ───────────────────────────────────────────

test('pending and model queries', () => {
  assert.equal(P.pendingQuery({ page: 1 }), '?page=1&limit=50');
  assert.equal(P.pendingQuery({ status: 'PENDING', page: 0 }), '?status=PENDING&page=1&limit=50');
  assert.deepEqual(P.decideBody('all', 'approve'), { skus: 'all', decision: 'approve' });
  assert.equal(P.decideBody(Array.from({ length: 600 }, (_, i) => `S${i}`), 'reject').skus.length, 500);
  assert.equal(P.modelPriceQuery(3), '?version=3');
  assert.equal(P.modelPriceQuery(null), '');
  assert.equal(P.modelPriceQuery(0), '');
  assert.equal(P.modelSearchCode(' A1 '), 'A1');
  assert.equal(P.modelSearchCode('a b'), null);
  assert.equal(P.modelSearchCode(''), null);
  assert.equal(P.modelSearchCode('x'.repeat(65)), null);
});

test('the versions to choose from, the draft first, no invalid or repeated one', () => {
  const v = (version, status, valid = true) => ({ version, status, valid });
  assert.deepEqual(
    P.versionOptions({ draft: v(4, 'DRAFT'), applied: v(3, 'APPLIED'), history: [v(4, 'DRAFT'), v(3, 'APPLIED'), v(2, 'SUPERSEDED'), v(1, 'SUPERSEDED', false)] }),
    [{ version: 4, status: 'DRAFT' }, { version: 3, status: 'APPLIED' }, { version: 2, status: 'SUPERSEDED' }],
  );
  assert.equal(P.defaultVersion({ draft: v(4, 'DRAFT'), applied: v(3, 'APPLIED') }), 4);
  assert.equal(P.defaultVersion({ draft: v(4, 'DRAFT', false), applied: v(3, 'APPLIED') }), 3);
  assert.equal(P.defaultVersion({ draft: null, applied: null }), null);
});

// ─── The run view, the tabs and the plan of an import ───────────────────────

test('the tab list has the prices tab between import and models', () => {
  assert.deepEqual([...SUPPLIER_TABS], ['connection', 'import', 'prices', 'schedule', 'media', 'models', 'categories', 'runs']);
});

test('a run view knows its kind and an import plan is never a price plan', () => {
  const base = { id: 'r1', status: 'SUCCEEDED', mode: 'DRY_RUN', stage: 'report', has_report: true, finished_at: '2026-12-09T10:00:00Z', created_at: '2026-12-09T09:00:00Z' };
  assert.equal(normalizeRun({ ...base, kind: 'REPRICE' }).kind, 'REPRICE');
  assert.equal(normalizeRun({ ...base, kind: 'IMPORT' }).kind, 'IMPORT');
  assert.equal(normalizeRun({ ...base }).kind, 'IMPORT');
  assert.equal(normalizeRun({ ...base, kind: 'weird' }).kind, 'IMPORT');
  const price = normalizeRun({ ...base, id: 'price', kind: 'REPRICE' });
  const imp = normalizeRun({ ...base, id: 'imp', kind: 'IMPORT', finished_at: '2026-12-09T08:00:00Z' });
  const now = Date.parse('2026-12-09T12:00:00Z');
  const found = latestPlannedRun([price, imp], now);
  assert.equal(found?.id, 'imp');
});

// ─── Texts ──────────────────────────────────────────────────────────────────

const LISTS = {
  'supplierSync.prices.ruleIssue': P.RULE_SET_ISSUE_CODES,
  'supplierSync.prices.saleState': P.SALE_STATES,
  'supplierSync.prices.modelAction': P.MODEL_PRICE_ACTIONS,
  'supplierSync.prices.change': P.VARIANT_CHANGES,
  'supplierSync.prices.pendingStatus': P.PENDING_STATUSES,
  'supplierSync.prices.ruleStatus': P.RULE_SET_STATUSES,
  'supplierSync.prices.stage': P.REPRICE_STAGES,
  'supplierSync.issueCode': P.PRICE_ISSUE_CODES,
  errors: P.PRICE_ERROR_CODES,
};

test('every code of every list has a friendly text in all six locales', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const [prefix, list] of Object.entries(LISTS)) {
      for (const code of list) {
        const text = get(m, `${prefix}.${code}`);
        assert.ok(typeof text === 'string' && text.trim().length > 0, `${locale}: ${prefix}.${code}`);
      }
    }
    for (const code of P.RULE_SET_WARNING_CODES) {
      const text = get(m, `supplierSync.prices.warning.${code}`);
      assert.ok(typeof text === 'string' && text.trim().length > 0, `${locale}: warning.${code}`);
    }
    for (const code of P.PRICE_GUARD_CODES) {
      assert.ok(get(m, `supplierSync.issueCode.${code}`), `${locale}: issueCode.${code}`);
    }
    for (const code of P.CONFIRMABLE_PRICE_GUARD_CODES) {
      assert.ok(get(m, `supplierSync.prices.apply.accept.${code}`), `${locale}: accept.${code}`);
    }
    for (const mode of ['DRY_RUN', 'APPLY', 'IMPORT_DRY_RUN', 'IMPORT_APPLY']) assert.ok(get(m, `supplierSync.prices.runKind.${mode}`), `${locale}: runKind.${mode}`);
  }
});

test('the price texts have the same keys and arguments in all six locales', () => {
  const en = messages('en');
  const own = leaves(en.supplierSync.prices, 'supplierSync.prices');
  assert.ok(own.length > 250);
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    assert.deepEqual(leaves(m.supplierSync.prices, 'supplierSync.prices').sort(), [...own].sort(), locale);
    for (const path of own) assert.deepEqual(args(get(m, path)), args(get(en, path)), `${locale}: ${path}`);
  }
});

test('no price text has an ICU-breaking apostrophe or an empty value', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    const paths = [...leaves(m.supplierSync.prices, 'supplierSync.prices'), ...P.PRICE_ISSUE_CODES.map((c) => `supplierSync.issueCode.${c}`), ...P.PRICE_ERROR_CODES.map((c) => `errors.${c}`)];
    for (const path of paths) {
      const text = get(m, path);
      assert.ok(typeof text === 'string' && text.trim().length > 0, `${locale}: ${path}`);
      if (text.includes('{')) assert.ok(!text.includes("'"), `${locale}: ${path}`);
    }
  }
});

test('no text shows a cost, a base price or a private column name', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const path of leaves(m.supplierSync.prices, 'supplierSync.prices')) {
      const text = get(m, path);
      assert.equal(/price_detail|base_price|supplier_price/i.test(text), false, `${locale}: ${path}`);
    }
  }
});

// ─── Source checks of the new screens ───────────────────────────────────────

const COMPONENT_DIR = '../components/supplier-sync/';
const PRICE_COMPONENTS = ['PricesTab', 'PriceRulesCard', 'PricePolicyCard', 'RepriceCard', 'RepricePreview', 'ModelPriceLookup', 'PendingPricesTable', 'RuleHistory'];

test('the price screens use logical (RTL-safe) classes only', () => {
  const physical = /\b(?:ml|mr|pl|pr|left|right|text-left|text-right|border-l|border-r|rounded-l|rounded-r)-(?:\d|\[|auto|px|full)/;
  for (const name of PRICE_COMPONENTS) {
    const src = read(`${COMPONENT_DIR}${name}.tsx`);
    const classes = [...src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] ?? m[2] ?? '');
    for (const c of classes) assert.equal(physical.test(c), false, `${name}: ${c}`);
  }
});

test('every literal key the price screens ask for exists in all six locales', () => {
  const missing = [];
  for (const name of PRICE_COMPONENTS) {
    const src = read(`${COMPONENT_DIR}${name}.tsx`);
    const spaces = new Map();
    for (const m of src.matchAll(/const\s+(\w+)\s*=\s*useTranslations\('([^']+)'\)/g)) spaces.set(m[1], m[2]);
    for (const m of src.matchAll(/\b(t|ta|tp|tc|tb|th|ts|tco|tr|tpr|ti)\(\s*'([^']+)'/g)) {
      const ns = spaces.get(m[1]);
      if (!ns) continue;
      for (const locale of UI_LOCALES) if (get(messages(locale), `${ns}.${m[2]}`) === undefined) missing.push(`${name} ${locale}: ${ns}.${m[2]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the dynamic keys of the price screens resolve for every value they can take', () => {
  const m = messages('en').supplierSync.prices;
  for (const k of ['runActive', 'noVersion', 'unsaved', 'codes']) assert.ok(m.preview.planBlocker[k], `planBlocker.${k}`);
  for (const k of ['runActive', 'noPlan', 'planBlocked', 'planEmpty', 'versionMoved']) assert.ok(m.preview.blocker[k], `blocker.${k}`);
  for (const k of P.MANUAL_PRICE_MODES) assert.ok(m.policy.manual.hint[k], `manual.hint.${k}`);
  for (const k of P.UPDATE_MODES) assert.ok(m.policy.update.hint[k], `update.hint.${k}`);
  for (const k of P.ROUND_MODES) assert.ok(m.rules.roundModes[k], `roundModes.${k}`);
  for (const k of ['draft', 'applied', 'defaults']) assert.ok(m.startFrom[k], `startFrom.${k}`);
});

test('the price screens never name a private column and never log', () => {
  const files = [...PRICE_COMPONENTS.map((n) => `${COMPONENT_DIR}${n}.tsx`), './supplierSyncPrices.ts', './supplierSyncPrices.api.ts'];
  for (const rel of files) {
    const src = read(rel);
    assert.equal(/price_detail/.test(src), false, rel);
    assert.equal(/console\.(log|info|debug|warn)/.test(src), false, rel);
  }
});

test('the price API client is used only by the supplier screens', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.(ts|tsx)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const users = walk(root).filter((f) => /supplierSyncPrices\.api['"]/.test(readFileSync(f, 'utf8')));
  for (const f of users) assert.ok(/components[\\/]supplier-sync[\\/]|app[\\/]creator[\\/]supplier-sync[\\/]/.test(f), f);
  assert.ok(users.length >= 3);
});
