// M181: the `ab_testing` store app in the dashboard registry, its card on the
// Apps page, the nav entries and the security-log actions.
// Run: node --experimental-strip-types --test src/lib/abTestingApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AB_TESTING_APP_KEY } from '@multi-stores/core/ab-testing';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
// Line endings are normalized: some sources are checked out with CRLF.
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const messages = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`));
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

test('ab_testing is a registered, visible store app for every store type', () => {
  assert.equal(AB_TESTING_APP_KEY, 'ab_testing');
  assert.ok(isStoreAppKey('ab_testing'));
  assert.ok(STORE_APP_KEYS.includes('ab_testing'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('ab_testing'));
  // Appended after product_content: the mirrors keep one order.
  assert.equal(STORE_APP_KEYS.indexOf('ab_testing'), STORE_APP_KEYS.indexOf('product_content') + 1);
  const app = STORE_APPS.ab_testing;
  assert.equal(app.key, 'ab_testing');
  assert.equal(app.requiresIndependent, false);
  assert.deepEqual(app.dependsOn, []);
  // "Open settings" on the app card: the owner's experiments list (authoring
  // for an independent store, read-only for a marketplace store).
  assert.equal(STORE_APP_HREFS.ab_testing, '/creator/ab-testing');
  const apps = read('../app/creator/apps/page.tsx');
  assert.match(apps, /const href = STORE_APP_HREFS\[app\.key\];/);
});

test('the app name and description exist in all six locales and are translated', () => {
  const app = STORE_APPS.ab_testing;
  assert.equal(app.nameKey, 'creator.apps.items.ab_testing.name');
  assert.equal(app.descriptionKey, 'creator.apps.items.ab_testing.description');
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

test('the description tells both kinds of store what to expect', () => {
  // M181b: an independent store runs its own experiments; on a marketplace
  // store the platform team does, and the owner reads and can stop.
  const text = get(messages('en'), 'creator.apps.items.ab_testing.description');
  assert.match(text, /Independent stores create and run their own experiments/);
  assert.match(text, /platform team/);
  assert.match(text, /stop/);
});

test('the apps page has an icon for the app', () => {
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /ab_testing:\s*FlaskConical,/);
  assert.match(page, /\n {2}FlaskConical,\n/);
});

test('nav: owner entry while available or enabled, admin entry under Store apps', () => {
  const creator = read('../app/creator/layout.tsx');
  assert.match(creator, /isAppEnabled\(apps, 'ab_testing'\) \|\| !!apps\?\.some\(\(a\) => a\.key === 'ab_testing' && a\.available\)/);
  assert.match(creator, /label: t\('abTesting'\), href: '\/creator\/ab-testing'/);
  const admin = read('../app/admin/layout.tsx');
  assert.match(admin, /children: \[\{ label: t\('abTesting'\), href: '\/admin\/ab-testing' \}\]/);
  for (const locale of UI_LOCALES) assert.equal(typeof get(messages(locale), 'nav.abTesting'), 'string', locale);
});

test('the pages exist where the links point', () => {
  for (const file of [
    '../app/admin/ab-testing/page.tsx',
    '../app/admin/ab-testing/new/page.tsx',
    '../app/admin/ab-testing/[id]/page.tsx',
    '../app/creator/ab-testing/page.tsx',
    '../app/creator/ab-testing/new/page.tsx',
    '../app/creator/ab-testing/[id]/page.tsx',
  ]) {
    const src = read(file);
    assert.match(src, /^'use client';/, file);
    assert.match(src, /export default function \w+/, file);
  }
});

test('the security log knows the nine audit actions, with a label in every locale', () => {
  const page = read('../app/admin/security-log/page.tsx');
  const actions = [
    'ab_experiment.created',
    'ab_experiment.updated',
    'ab_experiment.code_saved',
    'ab_experiment.started',
    'ab_experiment.paused',
    'ab_experiment.resumed',
    'ab_experiment.ended',
    'ab_experiment.deleted',
    'ab_testing.settings_updated',
  ];
  for (const action of actions) {
    assert.ok(page.includes(`'${action}',`), action);
    for (const locale of UI_LOCALES) {
      const label = get(messages(locale), `security.log.actions.${action.replace(/\./g, '_')}`);
      assert.equal(typeof label, 'string', `${locale}: ${action}`);
      assert.ok(label.trim().length > 0, `${locale}: ${action}`);
    }
  }
});
