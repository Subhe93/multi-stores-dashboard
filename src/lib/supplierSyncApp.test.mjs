// Namez Business: the `supplier_sync` store app in the dashboard registry
// (skeleton: registry entry, card texts and icon; no screen of its own).
// Run: node --experimental-strip-types --test src/lib/supplierSyncApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
// Line endings are normalized: some sources are checked out with CRLF.
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const messages = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`));
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

test('supplier_sync is a registered store app for independent stores, without a settings page', () => {
  assert.ok(isStoreAppKey('supplier_sync'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('supplier_sync'));
  // Appended after ab_testing: the mirrors keep one order.
  assert.equal(STORE_APP_KEYS.indexOf('supplier_sync'), STORE_APP_KEYS.indexOf('ab_testing') + 1);
  const app = STORE_APPS.supplier_sync;
  assert.equal(app.key, 'supplier_sync');
  assert.equal(app.requiresIndependent, true);
  assert.deepEqual(app.dependsOn, []);
  assert.equal(STORE_APP_HREFS.supplier_sync, null);
});

test('the owner sees the card only when the admin made the app available', () => {
  // No StoreApp row means available = false: the Apps page lists nothing.
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /const visibleApps = \(apps \?\? \[\]\)\.filter\(\(a\) => a\.available && !isHiddenApp\(a\.key\)\);/);
});

test('the app name and description exist in all six locales and are translated', () => {
  const app = STORE_APPS.supplier_sync;
  assert.equal(app.nameKey, 'creator.apps.items.supplier_sync.name');
  assert.equal(app.descriptionKey, 'creator.apps.items.supplier_sync.description');
  const en = messages('en');
  for (const locale of UI_LOCALES) {
    for (const key of [app.nameKey, app.descriptionKey]) {
      const value = get(messages(locale), key);
      assert.equal(typeof value, 'string', `${locale}: ${key}`);
      assert.ok(value.trim().length > 0, `${locale}: ${key}`);
      if (locale !== 'en') assert.notEqual(value, get(en, key), `${locale}: ${key}`);
    }
  }
});

test('the description says the sync owns the products', () => {
  const text = get(messages('en'), 'creator.apps.items.supplier_sync.description');
  assert.match(text, /managed by the sync/);
  assert.match(text, /overwritten/);
});

test('the apps page has an icon for the app', () => {
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /supplier_sync:\s*RefreshCw,/);
  assert.match(page, /\n {2}RefreshCw,\n/);
});
