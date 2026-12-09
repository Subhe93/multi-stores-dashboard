// Builder palette rule for sections that belong to a store app.
// Run: node --experimental-strip-types --test src/lib/sectionRequiresApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAvailableForPageType } from './sectionAvailability.ts';
import { sectionAppAllowed, sectionRequiredApp } from './sectionRequiresApp.ts';
import { SECTION_SCHEMAS } from './section-schemas.ts';

const APP = (over = {}) => ({ key: 'catalog_quote', available: true, enabled: true, ...over });

test('a schema without the field is always listed, whatever the apps are', () => {
  for (const apps of [null, undefined, [], [APP({ enabled: false })], [APP()]]) {
    assert.equal(sectionAppAllowed({}, apps), true);
    assert.equal(sectionAppAllowed({ id: 'hero', requiresApp: undefined }, apps), true);
    assert.equal(sectionAppAllowed({ requiresApp: '' }, apps), true);
    assert.equal(sectionAppAllowed({ requiresApp: 42 }, apps), true);
  }
  assert.equal(sectionRequiredApp({ id: 'hero' }), null);
});

test('a schema with the field is listed only while that app is available and enabled', () => {
  const schema = { id: 'catalog-grid', requiresApp: 'catalog_quote' };
  assert.equal(sectionRequiredApp(schema), 'catalog_quote');
  assert.equal(sectionAppAllowed(schema, APP() && [APP()]), true);
  assert.equal(sectionAppAllowed(schema, null), false);
  assert.equal(sectionAppAllowed(schema, undefined), false);
  assert.equal(sectionAppAllowed(schema, []), false);
  assert.equal(sectionAppAllowed(schema, [APP({ enabled: false })]), false);
  assert.equal(sectionAppAllowed(schema, [APP({ available: false })]), false);
  assert.equal(sectionAppAllowed(schema, [{ key: 'reviews', available: true, enabled: true }]), false);
  assert.equal(sectionAppAllowed(schema, [{ key: 'reviews', available: true, enabled: true }, APP()]), true);
});

test('with no app enabled, today\'s palette is unchanged for every page type', () => {
  const types = ['HOME', 'STATIC', 'LANDING', 'PRODUCT_TEMPLATE', 'CATALOG_TEMPLATE', 'COLLECTION_TEMPLATE', 'PRODUCT_CONTENT', 'HEADER', 'FOOTER'];
  for (const type of types) {
    const before = SECTION_SCHEMAS.filter((s) => isAvailableForPageType(s, type, { layoutContainers: true })).map((s) => s.id);
    const after = SECTION_SCHEMAS.filter((s) => isAvailableForPageType(s, type, { layoutContainers: true }) && sectionAppAllowed(s, [])).map((s) => s.id);
    assert.deepEqual(after, before, type);
  }
  // No existing schema names an app (the optional field is added with the app's own sections).
  assert.deepEqual(SECTION_SCHEMAS.filter((s) => sectionRequiredApp(s) !== null).map((s) => s.id), []);
});

test('the app list is fetched only when some schema in the list needs an app', async () => {
  const { anySectionRequiresApp } = await import('./sectionRequiresApp.ts');
  assert.equal(anySectionRequiresApp(SECTION_SCHEMAS), false);
  assert.equal(anySectionRequiresApp([]), false);
  assert.equal(anySectionRequiresApp([{ id: 'a' }, { id: 'b', requiresApp: 'catalog_quote' }]), true);
  assert.equal(anySectionRequiresApp([{ id: 'a', requiresApp: '' }]), false);
});

test('the dialog passes the static check to the hook, which skips its request when disabled', async () => {
  const { readFileSync } = await import('node:fs');
  const dialog = readFileSync(new URL('../components/builder/AddSectionDialog.tsx', import.meta.url), 'utf8');
  assert.match(dialog, /const ANY_SECTION_NEEDS_APP = anySectionRequiresApp\(SECTION_SCHEMAS\);/);
  assert.match(dialog, /useStoreApps\(\{ enabled: ANY_SECTION_NEEDS_APP \}\)/);
  assert.match(dialog, /sectionAppAllowed\(s, apps\)/);
  const hook = readFileSync(new URL('./useStoreApps.ts', import.meta.url), 'utf8');
  assert.match(hook, /if \(!enabled \|\| !token \|\| !isCreator\) return;/);
});
