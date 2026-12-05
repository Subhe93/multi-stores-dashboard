// Key parity of the media library strings (M179) in all six dashboard locales.
// Run: node --experimental-strip-types --test src/lib/mediaI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const messages = (locale) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../i18n/messages/${locale}.json`, import.meta.url)), 'utf8'));

/** Dotted paths of every string leaf. */
const flatten = (node, prefix = '') =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'string' ? [[`${prefix}${key}`, value]] : flatten(value, `${prefix}${key}.`));

// The keys of the plan (5.2 A6) plus the three the dialog needed on top.
const KEYS = [
  'title', 'tabs.product', 'tabs.all', 'tabs.upload', 'search.placeholder', 'search.clear', 'source.label',
  'source.all', 'source.products', 'source.content', 'source.imports', 'source.store', 'sort.newest', 'sort.oldest',
  'loadMore', 'insert', 'insertCount', 'cancel', 'selectedCount', 'resultCount', 'badge.inProduct', 'badge.inGallery',
  'caption.noName', 'size.pixels', 'warn.lowRes', 'empty.product', 'empty.productNew', 'empty.all', 'empty.search',
  'error.load', 'error.retry', 'upload.drop', 'upload.choose', 'upload.hint', 'upload.hintContent',
  'upload.failedFile', 'upload.partial', 'gallery.chooseFromLibrary', 'gallery.alreadyAdded', 'a11y.grid', 'a11y.tile',
  'sort.label', 'maxReached', 'upload.uploading',
];
// ICU arguments each message must carry (the components pass exactly these).
const ARGS = {
  insertCount: ['count'],
  selectedCount: ['count'],
  resultCount: ['count'],
  maxReached: ['max'],
  'caption.noName': ['source', 'date'],
  'size.pixels': ['width', 'height'],
  'upload.hint': ['max'],
  'upload.hintContent': ['max'],
  'upload.failedFile': ['name'],
  'upload.partial': ['done', 'total'],
  'gallery.alreadyAdded': ['count'],
  'a11y.tile': ['name', 'size'],
};
// Pure formats and words that are the same in several languages.
const MAY_EQUAL_EN = new Set(['caption.noName', 'size.pixels', 'a11y.tile', 'a11y.grid', 'source.label', 'tabs.all']);

const en = Object.fromEntries(flatten(messages('en').media));

test('the English block holds exactly the documented keys', () => {
  assert.deepEqual(Object.keys(en).sort(), [...KEYS].sort());
});

for (const locale of UI_LOCALES) {
  test(`${locale}: same media keys as English, translated, with their arguments`, () => {
    const block = messages(locale).media;
    assert.ok(block && typeof block === 'object', `${locale}: media block`);
    const flat = Object.fromEntries(flatten(block));
    assert.deepEqual(Object.keys(flat).sort(), Object.keys(en).sort(), `${locale}: key set`);
    for (const key of KEYS) {
      const value = flat[key];
      assert.ok(typeof value === 'string' && value.trim().length > 0, `${locale}: media.${key}`);
      for (const arg of ARGS[key] ?? []) assert.ok(value.includes(`{${arg}`), `${locale}: media.${key} lacks {${arg}}`);
      // Balanced braces: a broken ICU message throws at render time.
      assert.equal(value.split('{').length, value.split('}').length, `${locale}: media.${key} braces`);
      if (/\{count, plural,/.test(value)) assert.ok(/other \{/.test(value), `${locale}: media.${key} lacks "other"`);
    }
    if (locale !== 'en') {
      const same = KEYS.filter((key) => flat[key] === en[key] && !MAY_EQUAL_EN.has(key));
      assert.deepEqual(same, [], `${locale}: untranslated ${same.join(', ')}`);
    }
  });
}

test('Arabic plurals cover the forms Arabic needs', () => {
  const ar = Object.fromEntries(flatten(messages('ar').media));
  for (const key of ['selectedCount', 'resultCount', 'gallery.alreadyAdded']) {
    for (const form of ['one', 'two', 'few', 'many', 'other']) {
      assert.ok(new RegExp(`\\b${form} \\{`).test(ar[key]), `ar: media.${key} lacks ${form}`);
    }
  }
});

test('the strings the dialog reuses from other namespaces exist in every locale', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const key of ['rteNoticeImageType', 'rteNoticeImageGif', 'rteNoticeImageTooLarge']) {
      assert.ok(m.components[key], `${locale}: components.${key}`);
    }
    assert.ok(m.errors.generic && m.errors.UPLOAD_FILE_TOO_LARGE_MAX, `${locale}: errors`);
  }
});
