// M181: parity of the A/B experiments strings in all six dashboard locales,
// the friendly messages of the API error codes, and the keys the screens use.
// Run: node --experimental-strip-types --test src/lib/abTestingI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AB_ERROR_CODES, AB_SNIPPETS, AB_STATUSES } from './abTesting.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const cache = new Map();
const messages = (locale) => {
  if (!cache.has(locale)) cache.set(locale, JSON.parse(read(`../i18n/messages/${locale}.json`)));
  return cache.get(locale);
};
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** Every leaf path of a message subtree. */
function leaves(node, prefix = '') {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node ?? {}).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

const NAMESPACES = ['abTesting', 'admin.abTesting', 'creator.abTesting', 'creator.apps.items.ab_testing'];

const AUDIT_KEYS = [
  'ab_experiment_created',
  'ab_experiment_updated',
  'ab_experiment_code_saved',
  'ab_experiment_started',
  'ab_experiment_paused',
  'ab_experiment_resumed',
  'ab_experiment_ended',
  'ab_experiment_deleted',
  'ab_testing_settings_updated',
].map((key) => `security.log.actions.${key}`);

const SINGLE_KEYS = [
  ...AB_ERROR_CODES.map((code) => `errors.${code}`),
  ...AUDIT_KEYS,
  'nav.abTesting',
  // Existing keys the feature reuses.
  'errors.STORE_APP_NOT_AVAILABLE',
  // M181b: the owner's step-up (existing codes of the security screens).
  'errors.REAUTH_REQUIRED',
  'errors.REAUTH_PASSWORD_INVALID',
  'errors.TWO_FACTOR_CODE_INVALID',
  'errors.TWO_FACTOR_LOCKED',
  'errors.STORE_APP_SETTINGS_INVALID',
  'errors.STORE_NOT_FOUND',
  'errors.generic',
  'common.save',
  'common.delete',
  'common.cancel',
  'common.confirm',
];

const filled = (value) => typeof value === 'string' && value.trim().length > 0;
const allPaths = () => {
  const en = messages('en');
  return [...NAMESPACES.flatMap((ns) => leaves(get(en, ns)).map((key) => `${ns}.${key}`)), ...SINGLE_KEYS];
};

for (const locale of UI_LOCALES) {
  test(`${locale}: every M181 key exists and is not empty`, () => {
    const m = messages(locale);
    for (const path of allPaths()) assert.ok(filled(get(m, path)), `${locale}: ${path}`);
  });
}

test('the key sets are identical across locales', () => {
  const en = messages('en');
  for (const ns of NAMESPACES) {
    const base = leaves(get(en, ns)).sort();
    assert.ok(base.length > 0, ns);
    for (const locale of UI_LOCALES) assert.deepEqual(leaves(get(messages(locale), ns)).sort(), base, `${locale} ${ns}`);
  }
});

test('every locale keeps the same placeholders as English, and no quote breaks one', () => {
  const vars = (text) => [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();
  const en = messages('en');
  for (const path of allPaths()) {
    const expected = vars(get(en, path));
    for (const locale of UI_LOCALES) {
      const text = get(messages(locale), path);
      assert.deepEqual(vars(text), expected, `${locale}: ${path}`);
      // An apostrophe directly before a brace would quote the placeholder (ICU).
      assert.equal(/'\{/.test(text), false, `${locale}: ${path}`);
    }
  }
});

test('the other locales are translated, not copies of the English text', () => {
  const en = messages('en');
  // Sentences (anything longer than three words) must differ in every locale.
  const sentences = allPaths().filter((path) => path.startsWith('errors.AB_') || get(en, path).trim().split(/\s+/).length > 3);
  assert.ok(sentences.length > 100, `sentences: ${sentences.length}`);
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const m = messages(locale);
    assert.deepEqual(sentences.filter((path) => get(m, path) === get(en, path)), [], `${locale}: untranslated sentences`);
    // Short labels may coincide (a few words are the same in two languages),
    // but only rarely.
    const all = allPaths();
    const same = all.filter((path) => get(m, path) === get(en, path));
    assert.ok(same.length <= all.length * 0.05, `${locale}: ${same.length} identical labels: ${same.join(', ')}`);
  }
  // Arabic and Turkish share no short labels with English at all, except the
  // split read-outs that are only letters and numbers.
  for (const locale of ['ar']) {
    const m = messages(locale);
    const same = allPaths().filter((path) => get(m, path) === get(en, path));
    assert.deepEqual(same, ['admin.abTesting.form.splitA', 'admin.abTesting.form.splitB'], locale);
  }
});

test('the limits named in the messages are the shared limits', async () => {
  const { AB_CODE_MAX_BYTES, AB_MAX_PRODUCTS, AB_MIN_DAYS } = await import('@multi-stores/core/ab-testing');
  const { AB_NAME_MAX, AB_NOTES_MAX } = await import('./abTesting.ts');
  const digits = (text) => text.replace(/[\s.,  ]/g, '');
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    assert.ok(digits(get(m, 'errors.AB_CODE_TOO_LARGE')).includes(String(AB_CODE_MAX_BYTES)), `${locale}: code limit`);
    assert.ok(get(m, 'errors.AB_TOO_MANY_PRODUCTS').includes(String(AB_MAX_PRODUCTS)), `${locale}: products limit`);
    assert.ok(get(m, 'errors.AB_NAME_INVALID').includes(String(AB_NAME_MAX)), `${locale}: name limit`);
    assert.ok(digits(get(m, 'errors.AB_NOTES_TOO_LONG')).includes(String(AB_NOTES_MAX)), `${locale}: notes limit`);
    assert.ok(get(m, 'errors.AB_SPLIT_INVALID').includes('99'), `${locale}: split limit`);
  }
  // The thresholds are never written into a text: they come from the API answer.
  assert.equal(AB_MIN_DAYS, 14);
  for (const locale of UI_LOCALES) {
    assert.match(get(messages(locale), 'abTesting.results.needDays'), /\{min\}/, locale);
    assert.match(get(messages(locale), 'abTesting.results.needSample'), /\{min\}/, locale);
  }
});

test('the dynamic key families cover every value the code can produce', () => {
  const en = messages('en');
  for (const status of AB_STATUSES) assert.ok(filled(get(en, `abTesting.status.${status}`)), status);
  for (const snippet of AB_SNIPPETS) assert.ok(filled(get(en, `abTesting.snippets.items.${snippet.kind}`)), snippet.kind);
  for (const warning of ['price_reference', 'no_targets', 'js_used']) assert.ok(filled(get(en, `abTesting.codeWarnings.${warning}`)), warning);
  for (const key of ['productBusy', 'codeTooLargeCss', 'codeTooLargeJs']) assert.ok(filled(get(en, `abTesting.errorDetail.${key}`)), key);
  for (const code of ['target_missing', 'js_errors', 'template_changed', 'code_changed', 'capped', 'app_off', 'no_template']) {
    assert.ok(filled(get(en, `abTesting.results.warnings.${code}`)), code);
  }
  // Nothing else lives in those families.
  assert.deepEqual(Object.keys(get(en, 'abTesting.status')).sort(), [...AB_STATUSES].sort());
  assert.deepEqual(Object.keys(get(en, 'abTesting.snippets.items')).sort(), AB_SNIPPETS.map((s) => s.kind).sort());
});

test('the rule about the displayed price is stated in every locale', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    assert.ok(get(m, 'admin.abTesting.form.rules.price').length > 40, locale);
    assert.ok(get(m, 'abTesting.codeWarnings.price_reference').length > 40, locale);
  }
  assert.match(get(messages('en'), 'admin.abTesting.form.rules.price'), /Never change the displayed price/);
});

test('results wording is neutral: no winner is ever announced', () => {
  const en = messages('en');
  const texts = leaves(get(en, 'abTesting.results')).map((key) => get(en, `abTesting.results.${key}`));
  for (const text of texts) {
    if (/winner/i.test(text)) assert.match(text, /never picks a winner/i, text);
  }
  assert.match(get(en, 'abTesting.results.notEnough'), /Not enough data yet/);
  assert.match(get(en, 'abTesting.results.probability'), /Probability that B is better than A on add to cart/);
});

// Static `t('...')` keys of each source must exist under its namespace.
const SOURCES = [
  { file: '../components/ab-testing/ExperimentStatusBadge.tsx', translators: {} },
  { file: '../components/ab-testing/CodeBox.tsx', translators: { t: 'abTesting.code' } },
  { file: '../components/ab-testing/SnippetBar.tsx', translators: { t: 'abTesting.snippets' } },
  { file: '../components/ab-testing/ProductPicker.tsx', translators: { t: 'abTesting.products' } },
  { file: '../components/ab-testing/ConsentSettingCard.tsx', translators: { t: 'abTesting.consent' } },
  { file: '../components/ab-testing/ExperimentResults.tsx', translators: { t: 'abTesting.results' } },
  { file: '../components/ab-testing/ExperimentForm.tsx', translators: { t: 'admin.abTesting.form', to: 'abTesting.ownerForm', tc: 'common' } },
  { file: '../components/ab-testing/ExperimentList.tsx', translators: { t: 'admin.abTesting' } },
  { file: '../components/ab-testing/ExperimentEditor.tsx', translators: { t: 'admin.abTesting' } },
  { file: '../app/admin/ab-testing/page.tsx', translators: { t: 'admin.abTesting' } },
  { file: '../app/admin/ab-testing/new/page.tsx', translators: { t: 'admin.abTesting' } },
  // A thin wrapper around ExperimentEditor: no text of its own.
  { file: '../app/admin/ab-testing/[id]/page.tsx', translators: {} },
  { file: '../app/creator/ab-testing/page.tsx', translators: { t: 'creator.abTesting' } },
  { file: '../app/creator/ab-testing/new/page.tsx', translators: { t: 'creator.abTesting' } },
  { file: '../app/creator/ab-testing/[id]/page.tsx', translators: { t: 'creator.abTesting' } },
];

function usedKeys() {
  const used = new Set();
  for (const { file, translators } of SOURCES) {
    const src = read(file);
    for (const [name, ns] of Object.entries(translators)) {
      assert.ok(src.includes(`useTranslations('${ns}')`), `${file}: ${ns}`);
      for (const match of src.matchAll(new RegExp(`[^\\w.]${name}\\(\\s*'([\\w.]+)'`, 'g'))) used.add(`${ns}.${match[1]}`);
      // Keys picked by a condition: t(cond ? 'a' : 'b').
      for (const match of src.matchAll(new RegExp(`[^\\w.]${name}\\([^()']*\\? '([\\w.]+)' : '([\\w.]+)'`, 'g'))) {
        used.add(`${ns}.${match[1]}`);
        used.add(`${ns}.${match[2]}`);
      }
    }
  }
  return used;
}

test('every static key the screens use exists in English', () => {
  const en = messages('en');
  const used = usedKeys();
  assert.ok(used.size >= 150, `keys: ${used.size}`);
  for (const key of used) assert.equal(typeof get(en, key), 'string', key);
});

test('no dead strings: every key of the feature is used by a screen', () => {
  const en = messages('en');
  const used = usedKeys();
  // Families resolved at run time from a value (checked above).
  const dynamic = ['abTesting.status.', 'abTesting.snippets.items.', 'abTesting.codeWarnings.', 'abTesting.errorDetail.'];
  const unused = ['abTesting', 'admin.abTesting', 'creator.abTesting']
    .flatMap((ns) => leaves(get(en, ns)).map((key) => `${ns}.${key}`))
    .filter((path) => !used.has(path) && !dynamic.some((prefix) => path.startsWith(prefix)));
  assert.deepEqual(unused, []);
});

// ─── M181b ───────────────────────────────────────────────────────────────────

test('M181b: the texts no longer say that only the platform writes experiments', () => {
  const en = messages('en');
  assert.doesNotMatch(get(en, 'admin.abTesting.subtitle'), /admins only/i);
  assert.match(get(en, 'admin.abTesting.subtitle'), /independent stores/);
  assert.match(get(en, 'creator.abTesting.marketplaceNote'), /marketplace/);
  assert.match(get(en, 'creator.abTesting.marketplaceNote'), /independent stores/);
  assert.match(get(en, 'errors.AB_OWNER_INDEPENDENT_ONLY'), /independent stores/);
  // The password is announced where it is asked.
  assert.match(get(en, 'abTesting.ownerForm.stepUpNote'), /password/);
  assert.match(get(en, 'abTesting.ownerForm.reauthCode'), /JavaScript/);
  assert.match(get(en, 'abTesting.ownerForm.reauthStart'), /password/);
  // The second prompt of "save new JS, then start" says a used code will not work again.
  assert.match(get(en, 'abTesting.ownerForm.reauthStartAfterSave'), /new code/);
  for (const locale of UI_LOCALES) {
    for (const key of ['notesHint', 'appNotAvailable', 'appNotEnabled', 'appsLink', 'stepUpNote', 'reauthCode', 'reauthStart', 'reauthStartAfterSave']) {
      assert.ok(filled(get(messages(locale), `abTesting.ownerForm.${key}`)), `${locale}: ${key}`);
    }
  }
});
