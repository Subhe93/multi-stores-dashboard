// Parity test of the Affiliates strings in all six dashboard locales, and of
// the static keys the affiliates components ask for.
// Run: node --experimental-strip-types --test src/lib/affiliatesI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AFFILIATE_COMMISSION_STATUSES, AFFILIATE_ERROR_CODES, AFFILIATE_TABS } from './affiliates.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const cache = new Map();
const messages = (locale) => {
  if (!cache.has(locale)) cache.set(locale, JSON.parse(read(`../i18n/messages/${locale}.json`)));
  return cache.get(locale);
};
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

function leaves(node, prefix = '') {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node ?? {}).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

const NAMESPACES = ['creator.affiliates', 'creator.apps.items.affiliates'];
const SINGLE_KEYS = ['nav.affiliates', 'common.actions', 'common.cancel', 'common.close', 'common.save', 'common.retry', 'common.loading'];
const filled = (value) => typeof value === 'string' && value.trim().length > 0;

for (const locale of UI_LOCALES) {
  test(`${locale}: every affiliates key exists and is not empty`, () => {
    const m = messages(locale);
    for (const ns of NAMESPACES) {
      const keys = leaves(get(m, ns));
      assert.ok(keys.length > 0, `${locale}: ${ns}`);
      for (const key of keys) assert.ok(filled(get(m, `${ns}.${key}`)), `${locale}: ${ns}.${key}`);
    }
    for (const key of SINGLE_KEYS) assert.ok(filled(get(m, key)), `${locale}: ${key}`);
    for (const key of ['name', 'description', 'confirmDisableTitle', 'confirmDisableBody', 'confirmDisableAction']) {
      assert.ok(filled(get(m, `creator.apps.items.affiliates.${key}`)), `${locale}: apps.items.affiliates.${key}`);
    }
  });
}

test('the key sets are identical across locales', () => {
  const en = messages('en');
  for (const ns of NAMESPACES) {
    const base = leaves(get(en, ns)).sort();
    for (const locale of UI_LOCALES) assert.deepEqual(leaves(get(messages(locale), ns)).sort(), base, `${locale} ${ns}`);
  }
});

test('every locale keeps the same placeholders as English', () => {
  const PLURAL_WORDS = ['zero', 'one', 'two', 'few', 'many', 'other'];
  const vars = (text) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((m) => m[1]))].filter((v) => !PLURAL_WORDS.includes(v)).sort();
  const en = messages('en');
  for (const ns of NAMESPACES) {
    for (const key of leaves(get(en, ns))) {
      const expected = vars(get(en, `${ns}.${key}`));
      for (const locale of UI_LOCALES) assert.deepEqual(vars(get(messages(locale), `${ns}.${key}`)), expected, `${locale}: ${ns}.${key}`);
    }
  }
});

test('the two counters are ICU plurals in every locale', () => {
  for (const locale of UI_LOCALES) {
    for (const key of ['stalePending', 'missingFx']) {
      const text = get(messages(locale), `creator.affiliates.${key}`);
      assert.match(text, /^\{count, plural, /, `${locale}: ${key}`);
      assert.match(text, /other \{/, `${locale}: ${key}`);
    }
  }
});

test('every status, void reason, tab and error code is translated', () => {
  const reasons = ['ORDER_GONE', 'TEST', 'TRASHED', 'CANCELLED', 'REFUNDED', 'RETURNED', 'ABANDONED', 'SELF', 'MANUAL'];
  for (const locale of UI_LOCALES) {
    const a = get(messages(locale), 'creator.affiliates');
    for (const s of AFFILIATE_COMMISSION_STATUSES) assert.ok(filled(a.commissionStatus[s]), `${locale}: status ${s}`);
    for (const r of reasons) assert.ok(filled(a.voidReasons[r]), `${locale}: reason ${r}`);
    for (const tab of AFFILIATE_TABS) assert.ok(filled(a.tabs[tab]), `${locale}: tab ${tab}`);
    for (const code of [...AFFILIATE_ERROR_CODES, 'generic']) assert.ok(filled(a.errors[code]), `${locale}: error ${code}`);
  }
});

test('the code-taken text is neutral: it names no other store', () => {
  for (const locale of UI_LOCALES) {
    const a = get(messages(locale), 'creator.affiliates');
    for (const text of [a.errors.PROMOTION_COUPON_CODE_TAKEN, a.add.codeUnavailable, a.add.issues.codeTaken]) {
      assert.doesNotMatch(text, /store|shop|butik|boutique|mağaza|متجر/i, `${locale}: ${text}`);
    }
  }
});

test('the other locales are translated, not copies of the English text', () => {
  const en = messages('en');
  // Words that are legitimately the same in several languages.
  const same = new Set([
    'columns.code', 'columns.status', 'columns.date', 'columns.rate', 'columns.amount', 'columns.order', 'columns.affiliate',
    'filters.status', 'filters.affiliate', 'add.code', 'add.note', 'tabs.commissions', 'adjust.affiliate', 'commissionStatus.VOID',
    'void.reason', 'adjust.reason',
  ]);
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const m = messages(locale);
    const identical = leaves(get(en, 'creator.affiliates')).filter(
      (key) => !same.has(key) && get(m, `creator.affiliates.${key}`) === get(en, `creator.affiliates.${key}`),
    );
    assert.deepEqual(identical, [], `${locale}: untranslated creator.affiliates keys`);
  }
});

// Static `t('...')` keys of each component must exist under its namespace.
const COMPONENTS = [
  '../app/creator/affiliates/page.tsx',
  '../components/affiliates/AffiliatesManager.tsx',
  '../components/affiliates/AddAffiliateDialog.tsx',
  '../components/affiliates/EditCodeDialog.tsx',
  '../components/affiliates/PayoutDialog.tsx',
  '../components/affiliates/AdjustDialog.tsx',
  '../components/affiliates/CommissionActionDialog.tsx',
  '../components/affiliates/CommissionsTab.tsx',
  '../components/affiliates/PayoutsTab.tsx',
  '../components/affiliates/AffiliateSettingsCard.tsx',
  '../components/affiliates/CommissionStatusBadge.tsx',
  '../components/affiliates/LinkedAffiliateBadge.tsx',
];

test('every static key the affiliates components use exists in English', () => {
  const en = messages('en');
  for (const file of COMPONENTS) {
    const code = read(file);
    assert.ok(code.includes("useTranslations('creator.affiliates')"), `${file}: namespace`);
    const keys = [...code.matchAll(/[^\w.]t\('([\w.]+)'/g)].map((m) => m[1]);
    // A component may use only template keys (the status badge).
    assert.ok(keys.length > 0 || code.includes('t(`'), file);
    for (const key of keys) assert.equal(typeof get(en, `creator.affiliates.${key}`), 'string', `${file}: ${key}`);
    const common = [...code.matchAll(/[^\w.]tc\('([\w.]+)'/g)].map((m) => m[1]);
    for (const key of common) assert.equal(typeof get(en, `common.${key}`), 'string', `${file}: common.${key}`);
  }
  // Dynamic add-form issue keys come from addAffiliateIssues.
  const issues = ['customerRequired', 'labelRequired', 'labelTooLong', 'codeRequired', 'codeTaken', 'discountPercent', 'discountFixed', 'couponRequired', 'rateRange', 'noteTooLong'];
  for (const key of issues) assert.equal(typeof get(en, `creator.affiliates.add.issues.${key}`), 'string', key);
  const lib = read('./affiliates.ts');
  for (const m of lib.matchAll(/key: '(\w+)'/g)) assert.ok(issues.includes(m[1]), `issue key ${m[1]} listed`);
});

test('the Arabic texts use the agreed term for affiliates', () => {
  const ar = messages('ar');
  assert.equal(get(ar, 'nav.affiliates'), 'المسوّقون');
  assert.match(get(ar, 'creator.affiliates.linked.badge'), /^مرتبط بمسوّق: \{name\}$/);
  assert.equal(get(ar, 'creator.affiliates.end.disableCoupon'), 'أوقف الكوبون أيضاً');
});
