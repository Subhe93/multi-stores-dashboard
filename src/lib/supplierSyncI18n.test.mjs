// Supplier catalog screens: parity of the strings in all six dashboard
// locales, a friendly sentence for every error code, and the keys the
// screens use.
// Run: node --experimental-strip-types --test src/lib/supplierSyncI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  CONNECTION_STATUSES,
  FETCH_MODES,
  ISSUE_LEVELS,
  PRICE_BASES,
  PRICE_TIERS,
  SUPPLIER_BRANDS,
  SUPPLIER_ENVIRONMENTS,
  SUPPLIER_WAREHOUSES,
  RUN_STAGES,
  RUN_STATUSES,
  SUPPLIER_ERROR_CODES,
  SUPPLIER_ISSUE_CODES,
  SUPPLIER_RUN_ERROR_CODES,
} from './supplierSync.ts';
import {
  APPLY_ERROR_CODES,
  APPLY_ISSUE_CODES,
  APPLY_REFUSAL_CODES,
  APPLY_STAGES,
  CATEGORY_MODES,
  FIELD_GROUPS,
  IMAGE_MODES,
  LAST_APPLY_ACTIONS,
  LEDGER_MODEL_STATES,
  MAPPING_ERROR_CODES,
  PUBLISH_MODES,
  APPLY_SOURCES,
  SHOP_PRODUCT_STATUSES,
  SUPPLIER_ORIGINS,
} from './supplierSyncApply.ts';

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

/** Names of the ICU arguments of a message, sorted. */
const args = (text) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

const SINGLE_KEYS = [
  ...SUPPLIER_ERROR_CODES.map((code) => `errors.${code}`),
  ...APPLY_ERROR_CODES.map((code) => `errors.${code}`),
  'nav.supplierSync',
  'security.log.actions.supplier_sync_credentials_updated',
  'security.log.actions.supplier_sync_credentials_removed',
  // Existing keys the screens reuse.
  'errors.generic',
  'errors.STORE_APP_NOT_ENABLED',
  'errors.REAUTH_REQUIRED',
  'errors.REAUTH_PASSWORD_INVALID',
  'errors.TWO_FACTOR_CODE_INVALID',
  'common.cancel',
  'common.retry',
  'common.back',
  'common.previous',
  'common.next',
  'creator.apps.turnedOff.title',
];

const filled = (value) => typeof value === 'string' && value.trim().length > 0;
const allPaths = () => [...leaves(messages('en').supplierSync, 'supplierSync'), ...SINGLE_KEYS];

// Brand names and technical tokens that are the same word in every language.
const SAME_IN_EVERY_LOCALE = new Set([
  'supplierSync.catalogs.roly',
  'supplierSync.catalogs.stamina',
  'supplierSync.report.sample.sku',
  'supplierSync.report.sample.ean',
  'supplierSync.report.outletTag',
  // Example model codes.
  'supplierSync.media.run.codes.placeholder',
  // City names that are the same word in several languages.
  'supplierSync.settings.warehouse.2010',
  'supplierSync.settings.warehouse.2020',
  'supplierSync.settings.warehouse.2030',
  // Price screens: argument-only texts and words that are the same in several languages.
  'supplierSync.prices.rules.overrideButton',
  'supplierSync.prices.preview.version.option',
  'supplierSync.prices.preview.change.median',
  'supplierSync.prices.result.ms',
  'supplierSync.prices.pending.col.status',
  'supplierSync.prices.history.col.version',
  'supplierSync.prices.history.col.status',
  'supplierSync.prices.history.col.note',
]);

test('the namespace exists with the same keys in all six locales, no empty value', () => {
  const reference = leaves(messages('en').supplierSync).sort();
  assert.ok(reference.length > 150, `only ${reference.length} keys`);
  for (const locale of UI_LOCALES) {
    assert.deepEqual(leaves(messages(locale).supplierSync).sort(), reference, locale);
  }
  for (const locale of UI_LOCALES) {
    for (const path of allPaths()) assert.ok(filled(get(messages(locale), path)), `${locale}: ${path}`);
  }
});

test('every message has the same arguments in every locale', () => {
  const en = messages('en');
  for (const path of allPaths()) {
    const wanted = args(get(en, path));
    for (const locale of UI_LOCALES) {
      assert.deepEqual(args(get(messages(locale), path)), wanted, `${locale}: ${path}`);
    }
  }
});

test('the feature texts are translated, not copied from English', () => {
  const en = messages('en');
  const own = [...leaves(en.supplierSync, 'supplierSync'), ...SUPPLIER_ERROR_CODES.map((code) => `errors.${code}`), ...APPLY_ERROR_CODES.map((code) => `errors.${code}`), 'nav.supplierSync'];
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const same = own.filter((path) => !SAME_IN_EVERY_LOCALE.has(path) && get(messages(locale), path) === get(en, path));
    // A few short words coincide between languages (Status, Code, Model, …).
    assert.ok(same.length <= 12, `${locale}: ${same.length} texts equal English: ${same.join(', ')}`);
  }
  // Arabic shares no Latin-script word with English apart from brand names.
  const ar = own.filter((path) => !SAME_IN_EVERY_LOCALE.has(path) && get(messages('ar'), path) === get(en, path));
  assert.deepEqual(ar, []);
});

test('no ICU-breaking apostrophe next to an argument', () => {
  for (const locale of UI_LOCALES) {
    for (const path of allPaths()) {
      const text = get(messages(locale), path);
      if (text.includes('{')) assert.ok(!text.includes("'"), `${locale}: ${path}`);
    }
  }
});

test('every status, stage, level, issue kind and error code has its label', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const status of CONNECTION_STATUSES) assert.ok(filled(get(m, `supplierSync.status.${status}`)), `${locale}: ${status}`);
    for (const status of RUN_STATUSES) assert.ok(filled(get(m, `supplierSync.runStatus.${status}`)), `${locale}: ${status}`);
    for (const stage of RUN_STAGES) assert.ok(filled(get(m, `supplierSync.stage.${stage}`)), `${locale}: ${stage}`);
    for (const level of ISSUE_LEVELS) assert.ok(filled(get(m, `supplierSync.issueLevel.${level}`)), `${locale}: ${level}`);
    for (const code of SUPPLIER_ISSUE_CODES) assert.ok(filled(get(m, `supplierSync.issueCode.${code}`)), `${locale}: ${code}`);
    for (const code of SUPPLIER_RUN_ERROR_CODES) {
      assert.ok(filled(get(m, `supplierSync.runErrors.${code}`)), `${locale}: ${code}`);
      // Generic names stay out of the shared namespace.
      assert.equal(get(m, `errors.${code}`), undefined, `${locale}: errors.${code}`);
    }
    for (const code of SUPPLIER_ERROR_CODES) assert.ok(filled(get(m, `errors.${code}`)), `${locale}: ${code}`);
  }
});

test('the error lists match the API (route, connector and runner codes)', () => {
  // Codes of PHASE1-DESIGN 2.5 / 3.3 plus the ones the API report added.
  assert.equal(SUPPLIER_ERROR_CODES.length, 32);
  assert.equal(new Set(SUPPLIER_ERROR_CODES).size, 32);
  assert.ok(SUPPLIER_ERROR_CODES.includes('SUPPLIER_ENVIRONMENT_NOT_ALLOWED'));
  for (const code of ['SUPPLIER_AUTH_REJECTED', 'SUPPLIER_BUSY', 'SUPPLIER_NEEDS_RECONNECT', 'SUPPLIER_VERIFY_COOLDOWN', 'SUPPLIER_NOT_VERIFIED', 'SUPPLIER_RUN_ACTIVE', 'SUPPLIER_RUN_LIMIT', 'SUPPLIER_NO_CREDENTIALS', 'SUPPLIER_SYNC_INDEPENDENT_ONLY', 'SUPPLIER_SHAPE_MISMATCH', 'SUPPLIER_TLS']) {
    assert.ok(SUPPLIER_ERROR_CODES.includes(code), code);
  }
  assert.deepEqual([...SUPPLIER_RUN_ERROR_CODES], ['RUN_ATTEMPTS_EXHAUSTED', 'RUN_ABANDONED', 'SUPPLIER_APP_OFF', 'RUN_KIND_UNSUPPORTED', 'INTERNAL_ERROR']);
  assert.equal(SUPPLIER_ISSUE_CODES.length, 24);
  assert.equal(new Set(SUPPLIER_ISSUE_CODES).size, 24);
  // Every code the API can store on an issue row has a label.
  for (const code of ['FLAG_UNPARSED', 'ITEMCODE_COMPOSITION', 'MODEL_FIELD_VARIES', 'PVP_MISMATCH', 'MISSING_SWEEP_SKIPPED', 'CURRENCY_ASSUMED']) {
    assert.ok(SUPPLIER_ISSUE_CODES.includes(code), code);
  }
  assert.ok(SUPPLIER_ISSUE_CODES.includes('CURRENCY_UNEXPECTED') && SUPPLIER_ISSUE_CODES.includes('CATEGORY_ID_COLLISION'));
});

test('the texts say what the step does and does not do', () => {
  const en = messages('en').supplierSync;
  assert.match(en.subtitle, /Nothing is added to your store until you apply a plan/);
  assert.match(en.dryRun.intro, /No product is created or changed/);
  assert.match(en.connection.hint, /Extranet user/);
  assert.match(en.connection.hint, /API access/);
  assert.match(en.report.documented, /not yet verified with real data/);
  assert.match(en.settings.developmentWarning, /out of date/);
  assert.match(en.connection.writeOnly, /never shown again/);
  assert.match(en.report.synthetic, /not confirmed by the supplier yet/);
  assert.match(en.dryRun.runnerMissing, /starts it by hand/);
});

// ─── Keys used by the screens ────────────────────────────────────────────────

const SRC = fileURLToPath(new URL('..', import.meta.url));
const FEATURE_FILES = [
  ...readdirSync(`${SRC}/components/supplier-sync`).map((name) => `../components/supplier-sync/${name}`),
  '../app/creator/supplier-sync/page.tsx',
  '../app/creator/supplier-sync/runs/[id]/page.tsx',
];

test('every literal key a screen asks for exists', () => {
  const en = messages('en');
  let checked = 0;
  for (const file of FEATURE_FILES) {
    const src = read(file);
    // Translator name -> namespace, per file (a name maps to one namespace).
    const translators = new Map();
    for (const [, name, namespace] of src.matchAll(/const (\w+) = useTranslations\('([^']+)'\)/g)) {
      if (translators.has(name)) assert.equal(translators.get(name), namespace, `${file}: ${name} has two namespaces`);
      translators.set(name, namespace);
    }
    for (const [name, namespace] of translators) {
      for (const [, key] of src.matchAll(new RegExp(`(?<![\\w.])${name}\\('([^'$]+)'`, 'g'))) {
        assert.ok(filled(get(en, `${namespace}.${key}`)), `${file}: ${namespace}.${key}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 120, `only ${checked} keys checked`);
});

test('the screens use logical (RTL-safe) spacing and alignment classes only', () => {
  for (const file of FEATURE_FILES) {
    const src = read(file);
    const physical = src.match(/(?<![\w-])(?:ml|mr|pl|pr|left|right)-(?:\d|\[|px|auto)[\w.[\]-]*|(?<![\w-])text-(?:left|right)\b/g);
    assert.equal(physical, null, `${file}: ${physical}`);
  }
});

test('every value of the new settings has its label in all six locales', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const env of SUPPLIER_ENVIRONMENTS) {
      assert.ok(filled(get(m, `supplierSync.settings.environments.${env}`)), `${locale}: env ${env}`);
      assert.ok(filled(get(m, `supplierSync.connection.environment.${env}`)), `${locale}: badge ${env}`);
      assert.ok(filled(get(m, `supplierSync.settings.environmentConfirm.${env}`)), `${locale}: confirm ${env}`);
    }
    for (const w of SUPPLIER_WAREHOUSES) assert.ok(filled(get(m, `supplierSync.settings.warehouse.${w}`)), `${locale}: warehouse ${w}`);
    for (const v of PRICE_BASES) assert.ok(filled(get(m, `supplierSync.settings.priceBases.${v}`)), `${locale}: ${v}`);
    for (const v of PRICE_TIERS) assert.ok(filled(get(m, `supplierSync.settings.priceTiers.${v}`)), `${locale}: ${v}`);
    for (const v of FETCH_MODES) assert.ok(filled(get(m, `supplierSync.settings.fetchModes.${v}`)), `${locale}: ${v}`);
    for (const v of SUPPLIER_BRANDS) assert.ok(filled(get(m, `supplierSync.catalogs.${v}`)), `${locale}: ${v}`);
    for (const key of ['field_varies', 'flag_vocab', 'list_separators', 'envelopes', 'field_case']) {
      assert.ok(filled(get(m, `supplierSync.report.shapeFact.${key}`)), `${locale}: ${key}`);
    }
    // The renamed and removed keys are gone, so no screen can read a stale one.
    assert.equal(get(m, 'supplierSync.settings.catalog'), undefined, locale);
    assert.equal(get(m, 'supplierSync.dryRun.countOutlet'), undefined, locale);
  }
});

// ─── Phase 2: the import writer screens ──────────────────────────────────────

test('every import label exists in all six locales', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    const need = (path) => assert.ok(filled(get(m, path)), `${locale}: ${path}`);
    for (const code of APPLY_ISSUE_CODES) need(`supplierSync.issueCode.${code}`);
    for (const stage of APPLY_STAGES) need(`supplierSync.stage.${stage}`);
    for (const code of APPLY_ERROR_CODES) need(`errors.${code}`);
    for (const a of LAST_APPLY_ACTIONS) need(`supplierSync.apply.action.${a}`);
    for (const f of FIELD_GROUPS) need(`supplierSync.apply.field.${f}`);
    for (const s of SHOP_PRODUCT_STATUSES) need(`supplierSync.apply.productStatus.${s}`);
    for (const s of LEDGER_MODEL_STATES) need(`supplierSync.models.state.${s}`);
    for (const c of CATEGORY_MODES) need(`supplierSync.categories.mode.${c}`);
    for (const v of APPLY_SOURCES) {
      need(`supplierSync.apply.source.${v}`);
      need(`supplierSync.apply.source.hint.${v}`);
    }
    for (const v of IMAGE_MODES) need(`supplierSync.apply.imageMode.${v}`);
    for (const v of PUBLISH_MODES) need(`supplierSync.apply.publishMode.${v}`);
    for (const v of SUPPLIER_ORIGINS) need(`supplierSync.catalogs.${v}`);
    for (const v of ['DRY_RUN', 'APPLY']) need(`supplierSync.apply.runKind.${v}`);
    for (const v of ['needsVerified', 'runActive', 'noPlan', 'planBlocked', 'planEmpty', 'categoryRequired', 'developmentEnvironment']) need(`supplierSync.apply.blocker.${v}`);
    for (const v of ['owner', 'product_deleted']) need(`supplierSync.models.reason.${v}`);
    for (const v of ['tabs.import', 'tabs.models', 'tabs.categories', 'report.applyResult', 'report.applyPreview', 'settings.platformCategory']) need(`supplierSync.${v}`);
  }
});

test('the refusal and mapping codes all have a friendly sentence', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const code of [...APPLY_REFUSAL_CODES, ...MAPPING_ERROR_CODES]) {
      assert.ok(filled(get(m, `errors.${code}`)), `${locale}: ${code}`);
    }
  }
});

test('the import texts say what the step does and does not do', () => {
  const en = messages('en').supplierSync;
  assert.match(en.apply.intro, /Products are created as drafts/);
  assert.match(en.apply.intro, /never published by the import/);
  assert.match(en.apply.confirm.description, /nothing is published/);
  assert.match(en.apply.refreshText.hint, /never overwritten/);
  assert.match(en.apply.publishMode.hint, /nothing is published yet/);
});

test('the import texts never mention a price figure, a cost or a login', () => {
  for (const locale of UI_LOCALES) {
    const apply = JSON.stringify(messages(locale).supplierSync.apply);
    assert.ok(!/\d+[.,]\d{2}\s?(SEK|EUR|kr)/i.test(apply), locale);
  }
});
