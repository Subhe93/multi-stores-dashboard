// Namez Business: the `supplier_sync` store app in the dashboard registry
// (registry entry, card texts and icon), and, since phase 1, where its screen
// hangs: the "Open settings" link, the menu rule, the two routes, the
// security-log actions, and the proof that no other screen calls its API.
// Run: node --experimental-strip-types --test src/lib/supplierSyncApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';
import { SUPPLIER_SYNC_HREF, supplierSyncVisible } from './supplierSync.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
// Line endings are normalized: some sources are checked out with CRLF.
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const messages = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`));
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

test('supplier_sync is a registered store app for independent stores, with its own page', () => {
  assert.ok(isStoreAppKey('supplier_sync'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('supplier_sync'));
  // Appended after ab_testing: the mirrors keep one order.
  assert.equal(STORE_APP_KEYS.indexOf('supplier_sync'), STORE_APP_KEYS.indexOf('ab_testing') + 1);
  const app = STORE_APPS.supplier_sync;
  assert.equal(app.key, 'supplier_sync');
  assert.equal(app.requiresIndependent, true);
  assert.deepEqual(app.dependsOn, []);
  // "Open settings" on the app card (rendered only on the app's own card).
  assert.equal(STORE_APP_HREFS.supplier_sync, '/creator/supplier-sync');
  assert.equal(SUPPLIER_SYNC_HREF, STORE_APP_HREFS.supplier_sync);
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

// ─── Phase 1: the screen ─────────────────────────────────────────────────────

const SRC = fileURLToPath(new URL('..', import.meta.url));
/** Every .ts / .tsx source under src (tests excluded), as [relative path, text]. */
function sources(dir = SRC, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return sources(`${dir}/${entry.name}`, rel);
    if (!/\.tsx?$/.test(entry.name)) return [];
    return [[rel, readFileSync(`${dir}/${entry.name}`, 'utf8').replace(/\r\n/g, '\n')]];
  });
}

test('nav: one menu item, only while the menu rule says so', () => {
  const creator = read('../app/creator/layout.tsx');
  assert.match(creator, /const supplierSyncShown = supplierSyncVisible\(apps, storeType\);/);
  assert.match(creator, /\.\.\.\(supplierSyncShown\n\s+\? \[\{ label: t\('supplierSync'\), href: '\/creator\/supplier-sync', icon: <RefreshCw className="w-4 h-4" \/> \}\]\n\s+: \[\]\),/);
  // The item appears nowhere else in the layout.
  assert.equal(creator.split("'/creator/supplier-sync'").length, 2);
  for (const locale of UI_LOCALES) {
    const label = get(messages(locale), 'nav.supplierSync');
    assert.equal(typeof label, 'string', locale);
    assert.ok(label.trim().length > 0, locale);
  }
});

test('a store without the app gets no menu item (isolation: no extra entry)', () => {
  const others = [{ key: 'reviews', available: true, enabled: true }];
  // No row, a row that is neither available nor enabled, available only, enabled only.
  assert.equal(supplierSyncVisible(others, 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible([...others, { key: 'supplier_sync', available: false, enabled: false }], 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible([...others, { key: 'supplier_sync', available: true, enabled: false }], 'INDEPENDENT'), false);
  assert.equal(supplierSyncVisible([...others, { key: 'supplier_sync', available: false, enabled: true }], 'INDEPENDENT'), false);
  // A marketplace store never, whatever the row says.
  assert.equal(supplierSyncVisible([...others, { key: 'supplier_sync', available: true, enabled: true }], 'MARKETPLACE'), false);
  assert.equal(supplierSyncVisible([...others, { key: 'supplier_sync', available: true, enabled: true }], 'INDEPENDENT'), true);
});

test('the pages exist where the links point, and gate every request on the menu rule', () => {
  for (const file of ['../app/creator/supplier-sync/page.tsx', '../app/creator/supplier-sync/runs/[id]/page.tsx']) {
    const src = read(file);
    assert.match(src, /^'use client';/, file);
    assert.match(src, /export default function \w+/, file);
    assert.match(src, /const visible = supplierSyncVisible\(apps, storeType\);/, file);
    // Every load returns before the request while the app is not visible.
    assert.match(src, /if \(!token \|\| !visible[^)]*\) return;/, file);
    assert.match(src, /if \(!visible\) \{\n\s+return \(\n\s+<div className="space-y-5">\n\s+\{header\}\n\s+<AppTurnedOff icon=\{RefreshCw\} \/>/, file);
  }
});

test('isolation: the supplier API client is used only by the two supplier routes and their components', () => {
  const allowed = (rel) => rel.startsWith('app/creator/supplier-sync/') || rel.startsWith('components/supplier-sync/');
  const all = sources();
  const apiUsers = all.filter(([, text]) => /supplierSync(Apply)?\.api['"]/.test(text)).map(([rel]) => rel);
  assert.ok(apiUsers.length >= 5, 'the screens import the client');
  for (const rel of apiUsers) assert.ok(allowed(rel), `unexpected importer of supplierSync.api: ${rel}`);
  // The components are mounted by the two routes only.
  const componentUsers = all.filter(([, text]) => /components\/supplier-sync\//.test(text)).map(([rel]) => rel);
  for (const rel of componentUsers) assert.ok(allowed(rel), `unexpected importer of a supplier component: ${rel}`);
  // The route path is spelled in one place, the pure helper file.
  const pathUsers = all.filter(([, text]) => text.includes('/stores/my/supplier-sync')).map(([rel]) => rel);
  for (const rel of pathUsers) assert.ok(['lib/supplierSync.api.ts', 'lib/supplierSync.ts'].includes(rel), `unexpected file naming the route: ${rel}`);
  assert.ok(pathUsers.includes('lib/supplierSync.ts'));
  // Outside the feature, the pure helper is imported by the creator layout alone (menu rule).
  const helperUsers = all
    .filter(([rel, text]) => /lib\/supplierSync['"]/.test(text) && !allowed(rel) && !['lib/supplierSync.api.ts', 'lib/supplierSyncApply.api.ts', 'lib/supplierSyncPrices.api.ts', 'lib/supplierSyncOps.api.ts'].includes(rel))
    .map(([rel]) => rel);
  assert.deepEqual(helperUsers, ['app/creator/layout.tsx']);
});

test('the login is write-only on the screen', () => {
  const card = read('../components/supplier-sync/ConnectionCard.tsx');
  // Password field: masked, never offered for autofill of the account password.
  assert.match(card, /id="supplier-password"\n\s+type="password"\n\s+dir="ltr"\n\s+autoComplete="new-password"/);
  // Both fields start empty and are cleared once the save answered.
  assert.match(card, /const \[username, setUsername\] = useState\(''\);/);
  assert.match(card, /const \[password, setPassword\] = useState\(''\);/);
  assert.match(card, /await saveSupplierCredentials\(token, connector\.key, \{ username, password \}, credentials\);\n\s+clearFields\(\);/);
  // Saving and removing go through the step-up dialog; a save is followed by one verify.
  assert.equal(card.split('requestReauth(async (credentials) => {').length, 3);
  assert.match(card, /onChange\(fresh\);\n\s+void verify\(\);/);
  // The saved state shows the masked name from the API only.
  assert.match(card, /\{conn\.username_hint \?\? '•••'\}/);
  // Nothing of the feature keeps the login in browser storage or logs it.
  for (const [rel, text] of sources()) {
    if (!rel.startsWith('components/supplier-sync/') && !rel.startsWith('app/creator/supplier-sync/') && !/^lib\/supplierSync(\.api)?\.ts$/.test(rel)) continue;
    assert.ok(!/localStorage|sessionStorage|console\.|document\.cookie/.test(text), rel);
  }
});

test('the security log knows the two audit actions, with a label in every locale', () => {
  const page = read('../app/admin/security-log/page.tsx');
  for (const action of ['supplier_sync.credentials.updated', 'supplier_sync.credentials.removed']) {
    assert.ok(page.includes(`'${action}',`), action);
    for (const locale of UI_LOCALES) {
      const label = get(messages(locale), `security.log.actions.${action.replace(/\./g, '_')}`);
      assert.equal(typeof label, 'string', `${locale}: ${action}`);
      assert.ok(label.trim().length > 0, `${locale}: ${action}`);
    }
  }
});
