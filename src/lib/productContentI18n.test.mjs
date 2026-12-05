// M180: parity of the product page content strings in all six dashboard
// locales, the friendly messages of the API error codes, and the static keys
// the card and the builder ask for.
// Run: node --experimental-strip-types --test src/lib/productContentI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAX_PRODUCT_CONTENT_SECTIONS } from '@multi-stores/core/product-content';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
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

const NAMESPACES = ['product.pageContent', 'builder.productContent', 'creator.apps.items.product_content'];

// Every code the API contract lists for the dashboard (M180-API-CONTRACT.md).
const ERROR_CODES = [
  'PRODUCT_CONTENT_APP_DISABLED',
  'PRODUCT_CONTENT_SECTION_NOT_ALLOWED',
  'PRODUCT_CONTENT_TOO_MANY_SECTIONS',
  'PRODUCT_CONTENT_EMPTY',
  'PRODUCT_CONTENT_SLOT_NOT_ALLOWED',
  'PRODUCT_CONTENT_FIELD_NOT_EDITABLE',
  'PRODUCT_CONTENT_CUSTOM_NOT_SUPPORTED',
  'PRODUCT_CONTENT_USE_ENSURE',
  'PAGE_UNPUBLISH_NOT_SUPPORTED',
];

const SINGLE_KEYS = [
  ...ERROR_CODES.map((code) => `errors.${code}`),
  'builder.pageType.PRODUCT_CONTENT',
  // Existing keys the feature reuses.
  'errors.PRODUCT_NOT_FOUND',
  'errors.PAGE_NOT_FOUND',
  'errors.PAGE_FORBIDDEN',
  'errors.generic',
  'product.unsavedLeaveConfirm',
  'common.retry',
  'common.cancel',
];

// Keys the card and the builder need; extra keys may exist, these must.
const REQUIRED = {
  'product.pageContent': [
    'title', 'headerAction', 'description', 'saveFirst', 'loading', 'loadFailed',
    'statusPublished', 'statusDraft', 'statusAppOff',
    'appOffNotice', 'appsLink', 'noTemplateNotice', 'templateLink',
    'noneHint', 'sectionCount', 'draftHint', 'publishedAt', 'positionHint',
    'build', 'edit', 'opening', 'unpublish', 'delete', 'working', 'unpublished', 'deleted', 'gone',
    'confirmUnpublish.title', 'confirmUnpublish.text', 'confirmUnpublish.confirm',
    'confirmDelete.title', 'confirmDelete.text', 'confirmDelete.textLive', 'confirmDelete.confirm',
  ],
  'builder.productContent': ['emptyTitle', 'emptyHint', 'publishFailed'],
  'creator.apps.items.product_content': ['name', 'description'],
};

const filled = (value) => typeof value === 'string' && value.trim().length > 0;

for (const locale of UI_LOCALES) {
  test(`${locale}: every M180 key exists and is not empty`, () => {
    const m = messages(locale);
    for (const [ns, keys] of Object.entries(REQUIRED)) {
      for (const key of keys) assert.ok(filled(get(m, `${ns}.${key}`)), `${locale}: ${ns}.${key}`);
    }
    for (const ns of NAMESPACES) {
      for (const key of leaves(get(m, ns))) assert.ok(filled(get(m, `${ns}.${key}`)), `${locale}: ${ns}.${key}`);
    }
    for (const key of SINGLE_KEYS) assert.ok(filled(get(m, key)), `${locale}: ${key}`);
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

test('every locale keeps the same placeholders as English', () => {
  const PLURAL_WORDS = ['zero', 'one', 'two', 'few', 'many', 'other'];
  const vars = (text) => [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].filter((v) => !PLURAL_WORDS.includes(v)).sort();
  const en = messages('en');
  const paths = [...NAMESPACES.flatMap((ns) => leaves(get(en, ns)).map((key) => `${ns}.${key}`)), ...SINGLE_KEYS];
  for (const path of paths) {
    const expected = vars(get(en, path));
    for (const locale of UI_LOCALES) assert.deepEqual(vars(get(messages(locale), path)), expected, `${locale}: ${path}`);
  }
  // The plural message is a plural in every locale.
  for (const locale of UI_LOCALES) {
    assert.match(get(messages(locale), 'product.pageContent.sectionCount'), /^\{count, plural, .*other \{.*\}\}$/, locale);
  }
});

test('the other locales are translated, not copies of the English text', () => {
  const en = messages('en');
  const paths = [
    ...['product.pageContent', 'builder.productContent'].flatMap((ns) => leaves(get(en, ns)).map((key) => `${ns}.${key}`)),
    ...ERROR_CODES.map((code) => `errors.${code}`),
    'builder.pageType.PRODUCT_CONTENT',
  ];
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const m = messages(locale);
    const identical = paths.filter((path) => get(m, path) === get(en, path));
    assert.deepEqual(identical, [], `${locale}: untranslated keys`);
  }
});

test('the section limit in the message is the shared limit', () => {
  for (const locale of UI_LOCALES) {
    assert.ok(
      get(messages(locale), 'errors.PRODUCT_CONTENT_TOO_MANY_SECTIONS').includes(String(MAX_PRODUCT_CONTENT_SECTIONS)),
      locale,
    );
  }
});

test('the messages name the app and the slot the way the UI does', () => {
  // The app name (Apps page), the page type label and the slot label of the
  // section schema are one term per locale, so the messages can refer to it.
  const schemas = read('./section-schemas.ts');
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    const term = get(m, 'creator.apps.items.product_content.name');
    assert.equal(get(m, 'builder.pageType.PRODUCT_CONTENT'), term, `${locale}: page type label`);
    assert.ok(schemas.includes(`'${term}'`), `${locale}: slot label "${term}"`);
    for (const key of ['errors.PRODUCT_CONTENT_APP_DISABLED', 'errors.PRODUCT_CONTENT_SLOT_NOT_ALLOWED', 'product.pageContent.appOffNotice', 'product.pageContent.positionHint']) {
      assert.ok(get(m, key).toLowerCase().includes(term.toLowerCase()), `${locale}: ${key} names "${term}"`);
    }
    // The messages that send the owner to the card name its buttons exactly.
    assert.ok(get(m, 'errors.PRODUCT_CONTENT_EMPTY').includes(get(m, 'product.pageContent.unpublish')), `${locale}: EMPTY names the unpublish button`);
    assert.ok(get(m, 'errors.PRODUCT_CONTENT_FIELD_NOT_EDITABLE').includes(get(m, 'product.pageContent.unpublish')), `${locale}: FIELD names the unpublish button`);
    assert.ok(get(m, 'errors.PRODUCT_CONTENT_USE_ENSURE').includes(get(m, 'product.pageContent.build')), `${locale}: USE_ENSURE names the build button`);
  }
});

// Static `t('...')` keys of each component must exist under its namespace.
test('every static key the card uses exists in English', () => {
  const en = messages('en');
  const card = read('../components/product/ProductContentCard.tsx');
  assert.ok(card.includes("useTranslations('product.pageContent')"));
  const keys = [...card.matchAll(/[^\w.]t\('([\w.]+)'/g)].map((m) => m[1]);
  assert.ok(keys.length >= 20, `card keys: ${keys.length}`);
  for (const key of keys) assert.equal(typeof get(en, `product.pageContent.${key}`), 'string', `product.pageContent.${key}`);
  // And every card key is used (no dead strings), headerAction by the form.
  const form = read('../components/product/ProductForm.tsx');
  assert.ok(form.includes("t('product.pageContent.headerAction')"));
  const used = new Set([...keys, 'headerAction']);
  assert.deepEqual(leaves(get(en, 'product.pageContent')).filter((key) => !used.has(key)), []);
});

test('every builder key of the feature is used', () => {
  const list = read('../components/builder/SectionList.tsx');
  assert.ok(list.includes("t('builder.productContent.emptyTitle')"));
  assert.ok(list.includes("t('builder.productContent.emptyHint')"));
  assert.ok(read('../components/builder/BuilderLayout.tsx').includes("tBuilder('productContent.publishFailed')"));
});
