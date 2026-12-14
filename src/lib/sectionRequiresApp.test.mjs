// Builder palette rule for sections that belong to a store app.
// Run: node --experimental-strip-types --test src/lib/sectionRequiresApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAvailableForPageType } from './sectionAvailability.ts';
import { sectionAppAllowed, sectionRequiredApp } from './sectionRequiresApp.ts';
import { SECTION_SCHEMAS, findSectionSchema } from './section-schemas.ts';

const CATALOG_KEYS = ['catalog-header', 'catalog-grid', 'catalog-tiers', 'catalog-facts', 'catalog-versions'];
const BLOG_KEYS = ['blog-latest-posts', 'blog-listing', 'blog-article'];
const APP_KEYS = [...CATALOG_KEYS, ...BLOG_KEYS];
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
    const before = SECTION_SCHEMAS.filter((s) => !APP_KEYS.includes(s.id) && isAvailableForPageType(s, type, { layoutContainers: true })).map((s) => s.id);
    const after = SECTION_SCHEMAS.filter((s) => isAvailableForPageType(s, type, { layoutContainers: true }) && sectionAppAllowed(s, [])).map((s) => s.id);
    assert.deepEqual(after, before, type);
  }
  // Only the apps' own sections name an app; no existing schema does.
  assert.deepEqual(SECTION_SCHEMAS.filter((s) => sectionRequiredApp(s) !== null).map((s) => s.id), APP_KEYS);
});

test('the app list is fetched only when some schema in the list needs an app', async () => {
  const { anySectionRequiresApp } = await import('./sectionRequiresApp.ts');
  assert.equal(anySectionRequiresApp(SECTION_SCHEMAS), true);
  assert.equal(anySectionRequiresApp(SECTION_SCHEMAS.filter((s) => !APP_KEYS.includes(s.id))), false);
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

// ── catalog_quote sections (D1) ──────────────────────────────────────────

test('the five catalog sections exist once each and carry requiresApp catalog_quote', () => {
  for (const key of CATALOG_KEYS) {
    assert.equal(SECTION_SCHEMAS.filter((s) => s.id === key).length, 1, key);
    const schema = findSectionSchema(key);
    assert.equal(schema.requiresApp, 'catalog_quote', key);
    for (const loc of ['en', 'ar', 'tr', 'de', 'fr', 'sv']) assert.ok(schema.label[loc], `${key} label ${loc}`);
  }
});

test('catalog product blocks are placed like the other product blocks; the header is a header section', () => {
  const productTitle = findSectionSchema('product-title');
  for (const key of CATALOG_KEYS.slice(1)) {
    const schema = findSectionSchema(key);
    assert.equal(schema.category, productTitle.category, key);
    assert.deepEqual(schema.pageTypes, productTitle.pageTypes, key);
    // No layout-containers gate (that list mirrors the API); the app hides them.
    assert.equal(schema.gate, undefined, key);
    assert.equal(isAvailableForPageType(schema, 'PRODUCT_TEMPLATE', { layoutContainers: false }), true, key);
  }
  const header = findSectionSchema('catalog-header');
  assert.equal(header.category, 'header');
  assert.deepEqual(header.pageTypes, ['HEADER']);
  assert.equal(header.gate, undefined);
});

test('the palette offers the catalog sections only while the app is on', () => {
  const listed = (type, apps) =>
    SECTION_SCHEMAS.filter((s) => isAvailableForPageType(s, type, { layoutContainers: true }) && sectionAppAllowed(s, apps)).map((s) => s.id);
  const on = [APP()];
  for (const apps of [null, [], [APP({ enabled: false })], [APP({ available: false })]]) {
    for (const type of ['PRODUCT_TEMPLATE', 'HEADER', 'HOME']) {
      assert.deepEqual(listed(type, apps).filter((id) => CATALOG_KEYS.includes(id)), [], `${type} ${JSON.stringify(apps)}`);
    }
  }
  assert.deepEqual(listed('PRODUCT_TEMPLATE', on).filter((id) => CATALOG_KEYS.includes(id)), CATALOG_KEYS.slice(1));
  assert.deepEqual(listed('HEADER', on).filter((id) => CATALOG_KEYS.includes(id)), ['catalog-header']);
  assert.deepEqual(listed('HOME', on).filter((id) => CATALOG_KEYS.includes(id)), []);
});

// The web registry imports React components, so it cannot be imported here.
// Its definitions are object literals: drop the imports, the Component
// references and the type annotations, then evaluate them. Skipped when the
// web checkout is not next to this repo (e.g. a dashboard-only build).
async function loadWebCatalogRegistry() {
  const { readFileSync, existsSync } = await import('node:fs');
  const url = new URL('../../../multi-stores-web/src/components/quoteRequest/sections/registry.ts', import.meta.url);
  if (!existsSync(url)) return null;
  const src = readFileSync(url, 'utf8')
    .replace(/^import[^;]*;\s*$/gm, '')
    .replace(/^\s*Component: \w+,\s*$/gm, '')
    .replace(/: SectionDefinition\['schema'\]\['pageTypes'\]/g, '')
    .replace(/: Record<string, SectionDefinition>/g, '')
    .replace(/: SectionDefinition/g, '')
    .replace(/ as const/g, '')
    .replace(/^export /gm, '');
  return new Function(`${src}\nreturn catalogQuoteSections;`)();
}

/** Labels and descriptions are free text; everything else must match. */
function stripTexts(value) {
  if (Array.isArray(value)) return value.map(stripTexts);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (k !== 'label' && k !== 'description') out[k] = stripTexts(v);
    return out;
  }
  return value;
}

test('catalog schemas equal the web registry (keys, fields, defaults, page types, app)', async (t) => {
  const web = await loadWebCatalogRegistry();
  if (!web) return t.skip('multi-stores-web checkout not found');
  assert.deepEqual(Object.keys(web), CATALOG_KEYS);
  for (const key of CATALOG_KEYS) {
    const w = web[key];
    const d = findSectionSchema(key);
    assert.equal(d.id, w.schema.id, key);
    assert.equal(d.category, w.schema.category, key);
    assert.equal(d.requiresApp, w.schema.requiresApp, key);
    assert.deepEqual(d.pageTypes, w.schema.pageTypes, key);
    assert.deepEqual(d.translatable, w.schema.translatable, key);
    assert.deepEqual(stripTexts(d.schema), stripTexts(w.schema.schema), key);
    assert.deepEqual(d.defaultSettings ?? {}, w.defaultSettings ?? {}, key);
    assert.deepEqual(d.defaultContent ?? {}, w.defaultContent ?? {}, key);
  }
});

// ── blog section (M184, 6.7 / 9.4) ────────────────────────────────────────

const BLOG_APP = (over = {}) => ({ key: 'blog', available: true, enabled: true, ...over });

test('the latest posts section is a content section of the blog app on HOME / LANDING / STATIC', () => {
  assert.equal(SECTION_SCHEMAS.filter((s) => s.id === 'blog-latest-posts').length, 1);
  const schema = findSectionSchema('blog-latest-posts');
  assert.equal(schema.requiresApp, 'blog');
  assert.equal(schema.category, 'content');
  assert.deepEqual(schema.pageTypes, ['HOME', 'LANDING', 'STATIC']);
  assert.deepEqual(schema.translatable, ['heading', 'subheading', 'link_label']);
  for (const loc of ['en', 'ar', 'tr', 'de', 'fr', 'sv']) {
    assert.ok(schema.label[loc], `label ${loc}`);
    for (const f of schema.schema) assert.ok(f.label[loc], `${f.key} label ${loc}`);
  }
  // The heading tag select is added once; no separate subheading tag.
  const keys = schema.schema.map((f) => f.key);
  assert.equal(keys.filter((k) => k === 'heading_level').length, 1);
  assert.ok(!keys.includes('subheading_tag'));
  const level = schema.schema.find((f) => f.key === 'heading_level');
  assert.equal(level.defaultValue ?? schema.defaultSettings?.heading_level ?? 'h2', 'h2');
});

test('the palette offers the blog section only while the blog app is on', () => {
  const listed = (type, apps) =>
    SECTION_SCHEMAS.filter((s) => isAvailableForPageType(s, type, { layoutContainers: true }) && sectionAppAllowed(s, apps)).map((s) => s.id);
  for (const apps of [null, [], [BLOG_APP({ enabled: false })], [BLOG_APP({ available: false })], [APP()]]) {
    assert.ok(!listed('HOME', apps).includes('blog-latest-posts'), JSON.stringify(apps));
  }
  for (const type of ['HOME', 'LANDING', 'STATIC']) assert.ok(listed(type, [BLOG_APP()]).includes('blog-latest-posts'), type);
  for (const type of ['PRODUCT_TEMPLATE', 'HEADER', 'FOOTER']) assert.ok(!listed(type, [BLOG_APP()]).includes('blog-latest-posts'), type);
});

// Same approach as the catalog registry above. Since M185 the registry imports
// the template defaults (templateDefaults.ts: plain `export const` objects, no
// imports, no annotations), so that file is evaluated first. A web checkout
// from before M185 (no defaults file) is skipped.
async function loadWebBlogRegistry() {
  const { readFileSync, existsSync } = await import('node:fs');
  const url = new URL('../../../multi-stores-web/src/components/blog/sections/registry.ts', import.meta.url);
  const defaultsUrl = new URL('../../../multi-stores-web/src/components/blog/sections/templateDefaults.ts', import.meta.url);
  if (!existsSync(url) || !existsSync(defaultsUrl)) return null;
  const defaults = readFileSync(defaultsUrl, 'utf8').replace(/^export /gm, '');
  const src = readFileSync(url, 'utf8')
    .replace(/^import[^;]*;\s*$/gm, '')
    .replace(/^\s*Component: \w+,\s*$/gm, '')
    .replace(/: SectionDefinition\['schema'\]\['pageTypes'\]/g, '')
    .replace(/: Record<string, SectionDefinition>/g, '')
    .replace(/: SectionDefinition/g, '')
    .replace(/ as const/g, '')
    .replace(/^export /gm, '');
  return new Function(`${defaults}\n${src}\nreturn blogSections;`)();
}

/** The web template defaults alone (null when the web checkout is absent). */
async function loadWebBlogTemplateDefaults() {
  const { readFileSync, existsSync } = await import('node:fs');
  const url = new URL('../../../multi-stores-web/src/components/blog/sections/templateDefaults.ts', import.meta.url);
  if (!existsSync(url)) return null;
  const src = readFileSync(url, 'utf8').replace(/^export /gm, '');
  return new Function(`${src}\nreturn { BLOG_LISTING_DEFAULT_SETTINGS, BLOG_ARTICLE_DEFAULT_SETTINGS };`)();
}

test('the blog sections equal the web registry (fields, defaults, page types, app)', async (t) => {
  const web = await loadWebBlogRegistry();
  if (!web) return t.skip('multi-stores-web blog registry (M185) not found');
  const { BLOG_SECTION_SCHEMAS } = await import('./blog-sections/index.ts');
  assert.deepEqual(Object.keys(web), BLOG_KEYS);
  assert.deepEqual(BLOG_SECTION_SCHEMAS.map((s) => s.id), BLOG_KEYS);
  for (const key of BLOG_KEYS) {
    const w = web[key];
    // The raw mirror, before section-schemas.ts adds heading_level.
    const d = BLOG_SECTION_SCHEMAS.find((s) => s.id === key);
    assert.equal(d.id, w.schema.id, key);
    assert.equal(d.icon, w.schema.icon, key);
    assert.equal(d.category, w.schema.category, key);
    assert.equal(d.requiresApp, w.schema.requiresApp, key);
    assert.deepEqual(d.pageTypes, w.schema.pageTypes, key);
    assert.deepEqual(d.translatable, w.schema.translatable, key);
    const fields = (list) => stripTexts(list.filter((f) => f.key !== 'heading_level' && f.key !== 'subheading_tag'));
    assert.deepEqual(fields(d.schema), fields(w.schema.schema), key);
    assert.deepEqual(d.defaultSettings ?? {}, w.defaultSettings ?? {}, key);
    assert.deepEqual(d.defaultContent ?? {}, w.defaultContent ?? {}, key);
  }
});

// ── blog template sections (M185, M185-BLOG-TEMPLATES-DESIGN.md 4) ────────

// M186 adds the author archive to the listing types.
const BLOG_LISTING_TYPES = ['BLOG_INDEX_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE'];
const BLOG_TYPES = [...BLOG_LISTING_TYPES, 'BLOG_POST_TEMPLATE'];

test('the two blog template sections: content, blog app, page types, no heading field, six locales', () => {
  const listing = findSectionSchema('blog-listing');
  const article = findSectionSchema('blog-article');
  for (const schema of [listing, article]) {
    assert.equal(SECTION_SCHEMAS.filter((s) => s.id === schema.id).length, 1, schema.id);
    assert.equal(schema.requiresApp, 'blog');
    assert.equal(schema.category, 'content');
    assert.deepEqual(schema.translatable, []);
    const keys = schema.schema.map((f) => f.key);
    assert.ok(!keys.includes('heading_level'), `${schema.id} has no heading tag`);
    // Defaults hold exactly the fields, in field order, except keys added
    // later, which are appended to the defaults so the older key order stays
    // a prefix (M186 `show_author_box`, listed after `show_author` among the
    // fields).
    const appended = ['show_author_box'];
    const fieldOrder = [...keys.filter((k) => !appended.includes(k)), ...appended.filter((k) => keys.includes(k))];
    assert.deepEqual(Object.keys(schema.defaultSettings), fieldOrder, schema.id);
    for (const f of schema.schema) assert.deepEqual(f.defaultValue, schema.defaultSettings[f.key], `${schema.id}.${f.key}`);
    for (const loc of ['en', 'ar', 'tr', 'de', 'fr', 'sv']) {
      assert.ok(schema.label[loc], `${schema.id} label ${loc}`);
      assert.ok(schema.description[loc], `${schema.id} description ${loc}`);
      for (const f of schema.schema) {
        assert.ok(f.label[loc], `${schema.id}.${f.key} label ${loc}`);
        if (f.description) assert.ok(f.description[loc], `${schema.id}.${f.key} hint ${loc}`);
        for (const o of f.options ?? []) assert.ok(o.label[loc], `${schema.id}.${f.key}.${o.value} ${loc}`);
      }
    }
  }
  assert.deepEqual(listing.pageTypes, BLOG_LISTING_TYPES);
  assert.deepEqual(article.pageTypes, ['BLOG_POST_TEMPLATE']);
  const listingField = (key) => listing.schema.find((f) => f.key === key);
  assert.deepEqual(listingField('show_chips').pageTypes, ['BLOG_INDEX_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE']);
  assert.deepEqual(listingField('show_breadcrumb').pageTypes, ['BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE']);
  // M186: the article's "About the author" box toggle, right after show_author, default on.
  const articleKeys = article.schema.map((f) => f.key);
  assert.equal(articleKeys[articleKeys.indexOf('show_author') + 1], 'show_author_box');
  assert.equal(article.defaultSettings.show_author_box, true);
  assert.equal(Object.keys(article.defaultSettings).length, 18);
  assert.equal(Object.keys(article.defaultSettings).at(-1), 'show_author_box');
  assert.deepEqual(listingField('featured_style').pageTypes, ['BLOG_INDEX_TEMPLATE']);
  assert.deepEqual([listingField('columns').min, listingField('columns').max], [2, 4]);
  assert.deepEqual([listingField('columns_tablet').min, listingField('columns_tablet').max], [1, 3]);
  assert.deepEqual([listingField('columns_mobile').min, listingField('columns_mobile').max], [1, 2]);
  assert.ok(listingField('columns').description && listingField('extra_sections').description);
});

test('blog template defaults equal the web templateDefaults.ts', async (t) => {
  const web = await loadWebBlogTemplateDefaults();
  if (!web) return t.skip('multi-stores-web templateDefaults.ts not found');
  // Same keys in the same order, same values.
  assert.deepEqual(Object.entries(findSectionSchema('blog-listing').defaultSettings), Object.entries(web.BLOG_LISTING_DEFAULT_SETTINGS));
  assert.deepEqual(Object.entries(findSectionSchema('blog-article').defaultSettings), Object.entries(web.BLOG_ARTICLE_DEFAULT_SETTINGS));
});

test('the palette offers blog-listing on the four listing types and blog-article on the post type, only with the app on', () => {
  const listed = (type, apps) =>
    SECTION_SCHEMAS.filter((s) => isAvailableForPageType(s, type, { layoutContainers: true }) && sectionAppAllowed(s, apps)).map((s) => s.id);
  for (const type of BLOG_LISTING_TYPES) {
    assert.ok(listed(type, [BLOG_APP()]).includes('blog-listing'), type);
    assert.ok(!listed(type, [BLOG_APP()]).includes('blog-article'), type);
  }
  assert.ok(listed('BLOG_POST_TEMPLATE', [BLOG_APP()]).includes('blog-article'));
  assert.ok(!listed('BLOG_POST_TEMPLATE', [BLOG_APP()]).includes('blog-listing'));
  for (const apps of [null, [], [BLOG_APP({ enabled: false })], [BLOG_APP({ available: false })]]) {
    for (const type of BLOG_TYPES) {
      const ids = listed(type, apps);
      assert.ok(!ids.includes('blog-listing') && !ids.includes('blog-article'), `${type} ${JSON.stringify(apps)}`);
    }
  }
  // Never on any other page type.
  for (const type of ['HOME', 'STATIC', 'LANDING', 'PRODUCT_TEMPLATE', 'CATALOG_TEMPLATE', 'COLLECTION_TEMPLATE', 'PRODUCT_CONTENT', 'HEADER', 'FOOTER']) {
    const ids = listed(type, [BLOG_APP()]);
    assert.ok(!ids.includes('blog-listing') && !ids.includes('blog-article'), type);
  }
  // Blog templates take regular content sections and the whitelisted
  // newsletter / social sections; never the latest posts section.
  for (const type of BLOG_TYPES) {
    const ids = listed(type, [BLOG_APP()]);
    for (const id of ['rich-text', 'newsletter-signup', 'social-icons']) assert.ok(ids.includes(id), `${type} ${id}`);
    assert.ok(!ids.includes('blog-latest-posts'), type);
  }
});
