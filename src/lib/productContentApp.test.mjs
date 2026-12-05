// M180: the `product_content` store app in the dashboard registry, and its
// name and description in all six dashboard locales.
// Run: node --experimental-strip-types --test src/lib/productContentApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const messages = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`));
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

test('product_content is a registered, visible store app for every store type', () => {
  assert.ok(isStoreAppKey('product_content'));
  assert.ok(STORE_APP_KEYS.includes('product_content'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('product_content'));
  const app = STORE_APPS.product_content;
  assert.equal(app.key, 'product_content');
  assert.equal(app.requiresIndependent, false);
  assert.deepEqual(app.dependsOn, []);
  // No settings page of its own.
  assert.equal(STORE_APP_HREFS.product_content, null);
});

test('the app name and description exist in all six locales', () => {
  const app = STORE_APPS.product_content;
  assert.equal(app.nameKey, 'creator.apps.items.product_content.name');
  assert.equal(app.descriptionKey, 'creator.apps.items.product_content.description');
  for (const locale of UI_LOCALES) {
    for (const key of [app.nameKey, app.descriptionKey]) {
      const value = get(messages(locale), key);
      assert.equal(typeof value, 'string', `${locale}: ${key}`);
      assert.ok(value.trim().length > 0, `${locale}: ${key}`);
    }
  }
});

test('the strings are translated, not copies of the English text', () => {
  const en = messages('en');
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    for (const leaf of ['name', 'description']) {
      const key = `creator.apps.items.product_content.${leaf}`;
      assert.notEqual(get(messages(locale), key), get(en, key), `${locale}: ${key}`);
    }
  }
});

test('the apps page has an icon for the app', () => {
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /product_content:\s*\w+,/);
});
