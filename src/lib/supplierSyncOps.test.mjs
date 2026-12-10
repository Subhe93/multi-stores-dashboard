// Namez Business phases 4, 5 and 8 (a): the schedule, stock, media and supplier
// text screens. Pure helpers, request bodies, tolerant readers, and the six
// locales of every label the screens use.
// Run: node --experimental-strip-types --test src/lib/supplierSyncOps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  CALLS_PER_DAY_DEFAULT,
  CATALOG_PUBLISH_MODES,
  MEDIA_ISSUE_CODES,
  MEDIA_MODES,
  MEDIA_PURGE_MODES,
  MEDIA_SOURCE_STATUSES,
  OPS_ERROR_CODES,
  OPS_ISSUE_CODES,
  OPS_RUN_KINDS,
  STOCK_ISSUE_CODES,
  TEXT_ISSUE_CODES,
  UNTRANSLATED_POLICIES,
  catalogBody,
  catalogForm,
  catalogIssues,
  etaMinutes,
  isOpsRunErrorCode,
  limitsConfig,
  limitsForm,
  limitsInvalid,
  mediaReportCounts,
  mediaRunBody,
  mediaRunCodesIssue,
  mediaRunIsPilotList,
  mediaRunIssue,
  mediaSettingsBody,
  mediaSettingsForm,
  mediaSettingsIssues,
  modeAllowed,
  normalizeMediaSources,
  normalizeMediaSummary,
  normalizeScheduleOverview,
  normalizeStockSummary,
  normalizeTextSettings,
  parseIntIn,
  permissionBody,
  permissionFormValid,
  readCatalogSettings,
  readStockSettings,
  reportIssueTotals,
  stockBody,
  stockForm,
  stockFreshness,
  stockIssues,
  stockRunBody,
  textIssue,
  toggleDay,
  DEFAULT_MEDIA_RUN_FORM,
} from './supplierSyncOps.ts';
import { SUPPLIER_TABS, SUPPLIER_ISSUE_CODES, normalizeConnection, normalizeRun, runStage } from './supplierSync.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const cache = new Map();
const messages = (locale) => {
  if (!cache.has(locale)) cache.set(locale, JSON.parse(read(`../i18n/messages/${locale}.json`)));
  return cache.get(locale);
};
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const filled = (v) => typeof v === 'string' && v.trim().length > 0;

// ─── Schedules ───────────────────────────────────────────────────────────────

test('the schedule answer is read tolerantly: defaults for a missing row, no stray keys', () => {
  const empty = normalizeScheduleOverview(null);
  assert.equal(empty.catalog, null);
  assert.equal(empty.stock, null);
  assert.equal(empty.calls_24h, null);
  assert.equal(empty.hold, null);
  const view = normalizeScheduleOverview({
    schedules: [
      { kind: 'STOCK', enabled: true, settings: { interval_h: 12, publish: false, price_base: '9.99', cost: 'x' }, next_due_at: '2026-12-11T04:30:00.000Z', fail_streak: 2, last_error_code: 'SUPPLIER_TIMEOUT', secret: 'x' },
      { kind: 'CATALOG', enabled: false, settings: { time: '03:00', days: [1, 3, 3, 9], publish: 'when_ready' } },
    ],
    calls_24h: { used: 40, cap: 600 },
    process_seen_at: '2026-12-10T10:00:00.000Z',
    hold: { at: '2026-12-10T09:00:00.000Z', note: 'maintenance' },
  });
  assert.deepEqual(view.catalog.settings, { time: '03:00', timezone: 'Europe/Stockholm', days: [1, 3], jitter_min: 45, publish: 'when_ready' });
  assert.equal(view.stock.settings.interval_h, 12);
  assert.equal(view.stock.settings.publish, false);
  assert.equal(view.stock.settings.show_incoming, true);
  assert.equal(view.stock.fail_streak, 2);
  assert.deepEqual(view.calls_24h, { used: 40, cap: 600 });
  assert.deepEqual(view.hold, { at: '2026-12-10T09:00:00.000Z', note: 'maintenance' });
  assert.ok(!JSON.stringify(view).includes('9.99') && !JSON.stringify(view).includes('secret'));
  // Out-of-range stored values fall back to the defaults.
  assert.equal(readStockSettings({ interval_h: 1, stale_after_h: 5 }).interval_h, 48);
  assert.equal(readStockSettings({ stale_after_h: 5 }).stale_after_h, 120);
  assert.equal(readCatalogSettings({ time: '25:00' }).time, '02:30');
});

test('the schedule forms: validation, bodies with exactly the keys the API accepts', () => {
  const c = catalogForm(null);
  assert.deepEqual(catalogIssues(c), []);
  assert.deepEqual(catalogIssues({ ...c, time: '06:00' }), ['timeWindow']);
  assert.deepEqual(catalogIssues({ ...c, time: '' }), ['timeInvalid']);
  assert.deepEqual(catalogIssues({ ...c, days: [] }), ['daysRequired']);
  assert.deepEqual(catalogIssues({ ...c, jitter_min: '121' }), ['jitterInvalid']);
  assert.deepEqual(Object.keys(catalogBody(c).settings).sort(), ['days', 'jitter_min', 'publish', 'time', 'timezone']);
  assert.equal(catalogBody({ ...c, enabled: true }).enabled, true);
  assert.deepEqual(toggleDay([1, 2, 3], 2), [1, 3]);
  assert.deepEqual(toggleDay([1, 3], 2), [1, 2, 3]);
  const s = stockForm(null);
  assert.deepEqual(stockIssues(s), []);
  assert.deepEqual(stockIssues({ ...s, interval_h: '5' }), ['intervalInvalid']);
  assert.deepEqual(stockIssues({ ...s, stale_after_h: '23' }), ['staleInvalid']);
  assert.deepEqual(Object.keys(stockBody(s).settings).sort(), ['interval_h', 'jitter_min', 'publish', 'show_incoming', 'stale_after_h', 'time', 'timezone']);
  assert.equal(stockBody(s).settings.interval_h, 48);
  assert.equal(stockBody(s).settings.stale_after_h, 120);
  assert.deepEqual([...CATALOG_PUBLISH_MODES], ['never', 'when_ready']);
});

test('the call cap and failure mail: defaults, bounds, config keys', () => {
  assert.deepEqual(limitsForm(undefined), { calls_per_day: '600', failure_mail: true });
  assert.deepEqual(limitsForm({ calls_per_day: 900, failure_mail: false }), { calls_per_day: '900', failure_mail: false });
  assert.equal(limitsInvalid({ calls_per_day: '99', failure_mail: true }), true);
  assert.equal(limitsInvalid({ calls_per_day: '2001', failure_mail: true }), true);
  assert.equal(limitsInvalid({ calls_per_day: '100', failure_mail: true }), false);
  assert.deepEqual(limitsConfig({ calls_per_day: '700', failure_mail: false }), { calls_per_day: 700, failure_mail: false });
  assert.equal(CALLS_PER_DAY_DEFAULT, 600);
  // The connection reader keeps the two keys only when the API sends them (older answers stay unchanged).
  const without = normalizeConnection({ connector_key: 'roly', config: {} });
  assert.ok(!('calls_per_day' in without.config) && !('failure_mail' in without.config));
  const withKeys = normalizeConnection({ connector_key: 'roly', config: { calls_per_day: 800, failure_mail: false } });
  assert.equal(withKeys.config.calls_per_day, 800);
  assert.equal(withKeys.config.failure_mail, false);
});

// ─── Stock ───────────────────────────────────────────────────────────────────

test('the stock summary and freshness', () => {
  const s = normalizeStockSummary({ variants: 25000, known: 24000, unknown: 1000, zero: 300, with_incoming: 50, last_ok_at: '2026-12-10T04:40:00.000Z', stale: false, stale_after_h: 120, warehouses: ['2010'], extra: 1 });
  assert.equal(s.known, 24000);
  assert.deepEqual(s.warehouses, ['2010']);
  assert.ok(!('extra' in s));
  assert.equal(stockFreshness(s), 'fresh');
  assert.equal(stockFreshness({ ...s, stale: true }), 'stale');
  assert.equal(stockFreshness({ ...s, last_ok_at: null }), 'never');
  assert.equal(normalizeStockSummary(undefined).variants, 0);
});

test('stock runs: the check sends no option, the guard flag only on a confirmed write', () => {
  assert.deepEqual(stockRunBody('DRY_RUN', true), { kind: 'STOCK', mode: 'DRY_RUN', options: {} });
  assert.deepEqual(stockRunBody('APPLY', false), { kind: 'STOCK', mode: 'APPLY', options: {} });
  assert.deepEqual(stockRunBody('APPLY', true), { kind: 'STOCK', mode: 'APPLY', options: { accept_guard: true } });
});

// ─── Media ───────────────────────────────────────────────────────────────────

test('the media summary is read tolerantly, settings derived from the byte limits when not sent', () => {
  const m = normalizeMediaSummary({
    mode: 'copy',
    permission: { allows: 'copy', reference: 'email 2026-12-01', confirmed_at: '2026-12-02T10:00:00.000Z', confirmed_by: 'user-1' },
    hosts_verified: true,
    stored: { files: 12, bytes: 5 * 1024 * 1024 },
    quota_bytes: 6 * 1024 * 1024 * 1024,
    fetched_24h_bytes: 1024,
    daily_bytes: 3 * 1024 * 1024 * 1024,
    sources_by_status: { STORED: 12, FAILED: 2, BOGUS: 5 },
    reclaimable_bytes: 0,
    last_run: { id: 'r1', status: 'SUCCEEDED', finished_at: null },
  });
  assert.equal(m.mode, 'copy');
  assert.deepEqual(m.permission, { allows: 'copy', reference: 'email 2026-12-01', confirmed_at: '2026-12-02T10:00:00.000Z' });
  assert.ok(!JSON.stringify(m).includes('user-1'));
  assert.deepEqual(m.sources_by_status, { STORED: 12, FAILED: 2 });
  assert.equal(m.settings.quota_mb, 6144);
  assert.equal(m.settings.daily_mb, 3072);
  assert.equal(m.settings.gallery_cap, 8);
  assert.equal(normalizeMediaSummary(null).mode, 'off');
  assert.equal(normalizeMediaSummary({ mode: 'weird' }).mode, 'off');
  assert.equal(normalizeMediaSummary({ permission: { allows: 'copy' } }).permission, null);
});

test('the mode needs a permission record that covers it', () => {
  assert.equal(modeAllowed('off', null), true);
  assert.equal(modeAllowed('link', null), false);
  assert.equal(modeAllowed('copy', null), false);
  assert.equal(modeAllowed('link', { allows: 'link' }), true);
  assert.equal(modeAllowed('copy', { allows: 'link' }), false);
  assert.equal(modeAllowed('copy', { allows: 'copy' }), true);
  assert.deepEqual([...MEDIA_MODES], ['off', 'link', 'copy']);
});

test('the permission record: the confirmation is required and always sent as true', () => {
  assert.equal(permissionFormValid({ allows: 'link', reference: 'x', confirm: false }), false);
  assert.equal(permissionFormValid({ allows: 'link', reference: '   ', confirm: true }), false);
  assert.equal(permissionFormValid({ allows: 'link', reference: 'x'.repeat(201), confirm: true }), false);
  assert.equal(permissionFormValid({ allows: 'copy', reference: 'email', confirm: true }), true);
  assert.deepEqual(permissionBody({ allows: 'copy', reference: '  email  ', confirm: true }), { permission: { allows: 'copy', reference: 'email', confirm: true } });
});

test('the media numbers: bounds and a body of the changed values only', () => {
  const saved = { gallery_cap: 8, pause_ms: 500, daily_mb: 3072, quota_mb: 6144, recheck_days: 30 };
  const form = mediaSettingsForm(saved);
  assert.deepEqual(mediaSettingsIssues(form), []);
  assert.deepEqual(mediaSettingsBody(form, saved), {});
  assert.deepEqual(mediaSettingsBody({ ...form, gallery_cap: '10', recheck_days: '0' }, saved), { gallery_cap: 10, recheck_days: 0 });
  assert.deepEqual(mediaSettingsIssues({ ...form, gallery_cap: '3', pause_ms: '100', daily_mb: '100', quota_mb: '20000', recheck_days: '366' }), ['galleryCap', 'pause', 'daily', 'quota', 'recheck']);
  assert.equal(parseIntIn('12', 4, 12), 12);
  assert.equal(parseIntIn('1e3', 1, 5000), null);
  assert.equal(parseIntIn('-1', 0, 5), null);
});

test('media runs: options only when they differ from the default, purge only on the download', () => {
  assert.deepEqual(mediaRunBody('DRY_RUN', DEFAULT_MEDIA_RUN_FORM), { kind: 'MEDIA', mode: 'DRY_RUN', options: {} });
  const f = { ...DEFAULT_MEDIA_RUN_FORM, max_files: '100', retry_failed: true, recheck: true, sample_check: true, purge: 'unreferenced' };
  assert.deepEqual(mediaRunBody('DRY_RUN', f).options, { max_files: 100, retry_failed: true, recheck: true, sample_check: true });
  assert.deepEqual(mediaRunBody('APPLY', f).options, { max_files: 100, retry_failed: true, recheck: true, purge: 'unreferenced' });
  assert.deepEqual([...MEDIA_PURGE_MODES], ['none', 'unreferenced']);
});

test('media runs: a model list is sent as model_codes (the 50-model pilot can start from the screen)', () => {
  const f = { ...DEFAULT_MEDIA_RUN_FORM, codesText: 'CA6424, CA1032\nCA6424;  ' };
  assert.deepEqual(mediaRunBody('DRY_RUN', f).options, { model_codes: ['CA6424', 'CA1032'] });
  assert.deepEqual(mediaRunBody('APPLY', f).options, { model_codes: ['CA6424', 'CA1032'] });
  assert.equal(mediaRunIsPilotList(f), true);
  assert.equal(mediaRunIsPilotList(DEFAULT_MEDIA_RUN_FORM), false);
  const fifty = { ...DEFAULT_MEDIA_RUN_FORM, codesText: Array.from({ length: 50 }, (_, i) => `M${i}`).join(' ') };
  const fiftyOne = { ...DEFAULT_MEDIA_RUN_FORM, codesText: Array.from({ length: 51 }, (_, i) => `M${i}`).join(' ') };
  assert.equal(mediaRunIsPilotList(fifty), true);
  assert.equal(mediaRunIsPilotList(fiftyOne), false);
  // Too many or too long codes block the start with their own sentence.
  const many = { ...DEFAULT_MEDIA_RUN_FORM, codesText: Array.from({ length: 201 }, (_, i) => `M${i}`).join(' ') };
  assert.equal(mediaRunCodesIssue(many), 'tooMany');
  assert.equal(mediaRunIssue(many), true);
  const long = { ...DEFAULT_MEDIA_RUN_FORM, codesText: 'X'.repeat(65) };
  assert.equal(mediaRunCodesIssue(long), 'tooLong');
  assert.equal(mediaRunCodesIssue(f), null);
  assert.equal(mediaRunIssue(f), false);
});

test('media run model list: labels in every language', () => {
  for (const locale of ['en', 'ar', 'sv', 'de', 'fr', 'tr']) {
    const m = JSON.parse(readFileSync(new URL(`../i18n/messages/${locale}.json`, import.meta.url), 'utf8'));
    for (const key of ['label', 'placeholder', 'hint', 'count', 'tooMany', 'tooLong']) {
      const v = m.supplierSync.media.run.codes[key];
      assert.ok(typeof v === 'string' && v.trim().length > 0, `${locale}: media.run.codes.${key}`);
    }
    for (const code of ['SUPPLIER_LIST_SHORT', 'SUPPLIER_LIST_EMPTY', 'SUPPLIER_CATALOG_HOLLOW']) {
      assert.ok(typeof m.errors[code] === 'string' && m.errors[code].length > 0, `${locale}: errors.${code}`);
      assert.ok(typeof m.supplierSync.issueCode[code] === 'string', `${locale}: issueCode.${code}`);
    }
  }
});

test('the problem list shows file names only', () => {
  const page = normalizeMediaSources({
    items: [{ id: 's1', model_codes: ['PA123', 'PA124'], role: 'gallery', status: 'FAILED', error_code: 'MEDIA_FETCH_FAILED', attempts: 3, file_name: 'a.jpg', url: 'https://static.gorfactory.es/secret/a.jpg' }, { nope: 1 }],
    total: 1,
    page: 1,
    limit: 20,
  });
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].file_name, 'a.jpg');
  assert.ok(!JSON.stringify(page).includes('gorfactory'));
});

test('run reports of stock and media runs are read as numbers only', () => {
  const counts = mediaReportCounts({ media: { files_downloaded: 3, bytes_downloaded: 2048, budget_reached: 'daily', sources: { STORED: 3 }, price_detail: 'x' } });
  assert.deepEqual(counts, { files_downloaded: 3, bytes_downloaded: 2048, 'sources.STORED': 3 });
  assert.equal(mediaReportCounts({}), null);
  assert.deepEqual(reportIssueTotals({ issues: { total: 5, by_code: { MEDIA_TOO_LARGE: 5 } } }), { total: 5, by_code: { MEDIA_TOO_LARGE: 5 } });
  assert.deepEqual(reportIssueTotals(null), { total: 0, by_code: {} });
  const run = normalizeRun({ id: 'r', kind: 'MEDIA', mode: 'DRY_RUN', status: 'SUCCEEDED', stats: { media: { files_downloaded: 2, models: { WRITE: 4 } } } });
  assert.equal(run.kind, 'MEDIA');
  assert.deepEqual(run.ops_stats, { files_downloaded: 2, 'models.WRITE': 4 });
  assert.equal(normalizeRun({ id: 'r', kind: 'STOCK' }).kind, 'STOCK');
  assert.equal(normalizeRun({ id: 'r', kind: 'CATALOG' }).kind, 'CATALOG');
  assert.equal(normalizeRun({ id: 'r', kind: 'weird' }).kind, 'IMPORT');
  assert.ok(!('ops_stats' in normalizeRun({ id: 'r', kind: 'IMPORT', stats: { detailed: 3 } })));
  assert.equal(runStage({ progress: { stage: 'warehouses', done: 0, total: 0 } }), 'warehouses');
  assert.equal(runStage({ progress: { stage: 'models', done: 0, total: 0 } }), 'models');
});

test('the time left of a run', () => {
  const start = '2026-12-10T10:00:00.000Z';
  const now = Date.parse(start) + 10 * 60_000;
  assert.equal(etaMinutes(start, 100, 400, now), 30);
  assert.equal(etaMinutes(start, 0, 400, now), null);
  assert.equal(etaMinutes(null, 100, 400, now), null);
  assert.equal(etaMinutes(start, 400, 400, now), null);
});

// ─── Supplier text ───────────────────────────────────────────────────────────

test('the text settings: defaults and the language check', () => {
  const view = normalizeTextSettings({ settings: { enabled: true, target_lang: 'sv-SE', source_lang: 'en-GB', untranslated: 'skip', api_key: 'x' }, source_langs: ['sv-SE', 'en-GB'], primary_locale: 'sv', last: { complete: 10, held: 1, untranslated: 2 } });
  assert.deepEqual(view.settings, { enabled: true, target_lang: 'sv-SE', source_lang: 'en-GB', untranslated: 'skip' });
  assert.ok(!JSON.stringify(view).includes('api_key'));
  assert.deepEqual(view.last, { complete: 10, held: 1, untranslated: 2 });
  const d = normalizeTextSettings(null);
  assert.deepEqual(d.settings, { enabled: false, target_lang: 'sv-SE', source_lang: 'en-GB', untranslated: 'source_draft' });
  assert.equal(d.last, null);
  assert.equal(textIssue({ ...d.settings, source_lang: 'sv-SE' }), 'sameLanguage');
  assert.equal(textIssue({ ...d.settings, source_lang: 'english' }), 'languageInvalid');
  assert.equal(textIssue(d.settings), null);
});

// ─── Labels in the six locales ───────────────────────────────────────────────

test('every code the three phases add has a friendly sentence in all six locales', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const code of OPS_ERROR_CODES) assert.ok(filled(get(m, `errors.${code}`)), `${locale}: errors.${code}`);
    for (const code of [...OPS_ISSUE_CODES, 'CURRENCY_ASSUMED']) assert.ok(filled(get(m, `supplierSync.issueCode.${code}`)), `${locale}: issueCode.${code}`);
    for (const kind of [...OPS_RUN_KINDS, 'IMPORT', 'REPRICE', 'APPLY', 'DRY_RUN']) assert.ok(filled(get(m, `supplierSync.kind.${kind}`)), `${locale}: kind.${kind}`);
    for (const kind of OPS_RUN_KINDS) assert.ok(filled(get(m, `supplierSync.opsReport.kind.${kind}`)), `${locale}: opsReport.kind.${kind}`);
    for (const stage of ['warehouses', 'diff', 'guards', 'ledger', 'shop', 'models']) assert.ok(filled(get(m, `supplierSync.stage.${stage}`)), `${locale}: stage.${stage}`);
    for (const tab of ['schedule', 'media']) assert.ok(filled(get(m, `supplierSync.tabs.${tab}`)), `${locale}: tabs.${tab}`);
    for (const status of MEDIA_SOURCE_STATUSES) {
      assert.ok(filled(get(m, `supplierSync.media.problems.status.${status}`)), `${locale}: problems.status.${status}`);
      assert.ok(filled(get(m, `supplierSync.opsReport.stat.sources.${status}`)), `${locale}: stat.sources.${status}`);
    }
    for (const v of CATALOG_PUBLISH_MODES) assert.ok(filled(get(m, `supplierSync.schedule.catalog.publish.${v}`)), `${locale}: ${v}`);
    for (const v of UNTRANSLATED_POLICIES) assert.ok(filled(get(m, `supplierSync.text.policy.${v}`)), `${locale}: ${v}`);
    for (const v of MEDIA_MODES) assert.ok(filled(get(m, `supplierSync.media.mode.${v}.label`)) && filled(get(m, `supplierSync.media.mode.${v}.text`)), `${locale}: mode ${v}`);
    for (const v of MEDIA_PURGE_MODES) assert.ok(filled(get(m, `supplierSync.media.run.purge.${v}`)), `${locale}: purge ${v}`);
    for (const v of ['runActive', 'needsVerified']) {
      assert.ok(filled(get(m, `supplierSync.stock.blocker.${v}`)), `${locale}: stock blocker ${v}`);
      assert.ok(filled(get(m, `supplierSync.media.run.blocker.${v}`)), `${locale}: media blocker ${v}`);
    }
    for (const v of ['never', 'fresh', 'stale']) assert.ok(filled(get(m, `supplierSync.stock.freshness.${v}`)), `${locale}: freshness ${v}`);
    for (const v of ['timeInvalid', 'timeWindow', 'daysRequired', 'jitterInvalid', 'intervalInvalid', 'staleInvalid']) assert.ok(filled(get(m, `supplierSync.schedule.issues.${v}`)), `${locale}: schedule issue ${v}`);
    for (const v of ['link', 'copy']) {
      assert.ok(filled(get(m, `supplierSync.media.permission.allows.${v}`)), `${locale}: allows ${v}`);
      assert.ok(filled(get(m, `supplierSync.media.permission.dialog.${v}.label`)), `${locale}: dialog ${v}`);
    }
  }
  assert.equal(SUPPLIER_ISSUE_CODES.includes('CURRENCY_ASSUMED'), true);
  assert.equal(SUPPLIER_TABS.indexOf('schedule') > SUPPLIER_TABS.indexOf('prices'), true);
});

test('the run errors the phases add are routed to the issue-code sentences', () => {
  for (const code of ['STOCK_ANSWER_SHORT', 'MEDIA_FAILURE_STREAK', 'GUARD_MEDIA_REMOVAL', 'MEDIA_QUOTA']) assert.equal(isOpsRunErrorCode(code), true, code);
  for (const code of ['SUPPLIER_TIMEOUT', 'INTERNAL_ERROR', null, undefined]) assert.equal(isOpsRunErrorCode(code), false);
  const all = new Set([...STOCK_ISSUE_CODES, ...MEDIA_ISSUE_CODES, ...TEXT_ISSUE_CODES]);
  assert.equal(all.size, STOCK_ISSUE_CODES.length + MEDIA_ISSUE_CODES.length + TEXT_ISSUE_CODES.length);
});

test('the permission dialog says what the owner states, and the screens never show an address or a cost', () => {
  const en = messages('en').supplierSync;
  assert.match(en.media.permission.dialog.statement, /written permission/);
  assert.match(en.media.mode.intro, /written permission/);
  assert.match(en.text.intro, /Nothing is translated by a machine/);
  assert.match(en.schedule.stock.overwriteNote, /overwritten/);
  for (const file of ['MediaProblemsTable.tsx', 'MediaRunCard.tsx', 'MediaSettingsCard.tsx', 'StockCard.tsx', 'ScheduleCard.tsx', 'OpsRunReport.tsx']) {
    const src = read(`../components/supplier-sync/${file}`);
    assert.ok(!/cost|price_detail|price_base|\.url\b|source_url/i.test(src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), file);
  }
});

test('the new screens ask only the routes of the three phases', () => {
  const api = read('./supplierSyncOps.api.ts');
  for (const path of ['SCHEDULE_BASE', 'STOCK_SUMMARY_PATH', 'MEDIA_BASE', 'TRANSLATION_BASE']) assert.ok(api.includes(path), path);
  assert.ok(!api.includes('/stores/my/supplier-sync'), 'the route path is spelled in the pure helper file only');
  const page = read('../app/creator/supplier-sync/page.tsx');
  assert.match(page, /<ScheduleTab /);
  assert.match(page, /<MediaTab /);
  assert.match(page, /<TextSettingsCard /);
});
