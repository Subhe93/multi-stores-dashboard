// Unit test of the "Add section" palette rule (which sections a page type offers).
// Run: node --experimental-strip-types --test src/lib/sectionAvailability.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAvailableForPageType } from './sectionAvailability.ts';
import { SECTION_SCHEMAS } from './section-schemas.ts';

const CONTENT_PAGES = ['HOME', 'STATIC', 'LANDING', 'PRODUCT_TEMPLATE', 'CATALOG_TEMPLATE', 'COLLECTION_TEMPLATE', 'BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE'];
const CHROME_PAGES = ['HEADER', 'FOOTER'];

test('a section without pageTypes shows on content pages only', () => {
  for (const type of CONTENT_PAGES) assert.equal(isAvailableForPageType({}, type), true, type);
  for (const type of CHROME_PAGES) assert.equal(isAvailableForPageType({}, type), false, type);
  // An empty list behaves like an omitted one.
  assert.equal(isAvailableForPageType({ pageTypes: [] }, 'HOME'), true);
  assert.equal(isAvailableForPageType({ pageTypes: [] }, 'HEADER'), false);
});

test('pageTypes is a whitelist', () => {
  const headerOnly = { pageTypes: ['HEADER'] };
  assert.equal(isAvailableForPageType(headerOnly, 'HEADER'), true);
  assert.equal(isAvailableForPageType(headerOnly, 'FOOTER'), false);
  assert.equal(isAvailableForPageType(headerOnly, 'HOME'), false);
});

test('chrome: true adds HEADER and FOOTER to the default', () => {
  for (const type of [...CONTENT_PAGES, ...CHROME_PAGES]) {
    assert.equal(isAvailableForPageType({ chrome: true }, type), true, type);
  }
});

test('chrome: true adds HEADER and FOOTER to a whitelist without widening it', () => {
  const schema = { pageTypes: ['HOME'], chrome: true };
  assert.equal(isAvailableForPageType(schema, 'HOME'), true);
  assert.equal(isAvailableForPageType(schema, 'HEADER'), true);
  assert.equal(isAvailableForPageType(schema, 'FOOTER'), true);
  assert.equal(isAvailableForPageType(schema, 'LANDING'), false);
});

test('chrome: false changes nothing', () => {
  assert.equal(isAvailableForPageType({ chrome: false }, 'HEADER'), false);
  assert.equal(isAvailableForPageType({ chrome: false }, 'HOME'), true);
});

test('embed-code is offered on every page type, header and footer included', () => {
  const embed = SECTION_SCHEMAS.find((s) => s.id === 'embed-code');
  assert.ok(embed, 'embed-code schema exists');
  assert.equal(embed.chrome, true);
  for (const type of [...CONTENT_PAGES, ...CHROME_PAGES]) {
    assert.equal(isAvailableForPageType(embed, type), true, type);
  }
});

test('the other sections keep their previous availability', () => {
  // Reference rule as it was before the `chrome` flag existed.
  const before = (schema, type) =>
    schema.pageTypes && schema.pageTypes.length > 0
      ? schema.pageTypes.includes(type)
      : type !== 'HEADER' && type !== 'FOOTER';
  for (const schema of SECTION_SCHEMAS) {
    if (schema.id === 'embed-code') continue;
    // Gated sections (layout containers) are new; covered in sectionTree.test.mjs.
    if (schema.gate) continue;
    assert.notEqual(schema.chrome, true, `${schema.id} is not chrome-flagged`);
    for (const type of [...CONTENT_PAGES, ...CHROME_PAGES]) {
      assert.equal(isAvailableForPageType(schema, type), before(schema, type), `${schema.id} on ${type}`);
    }
  }
});

// ── M180: a product's own content page (PRODUCT_CONTENT) ──────────────────
const {
  PRODUCT_CONTENT_ALLOWED_KEYS,
  PRODUCT_CONTENT_EXCLUDED_KEYS,
  PRODUCT_CONTENT_SLOT_KEY,
} = await import('@multi-stores/core/product-content');

test('the PRODUCT_CONTENT palette is exactly the shared allow-list', () => {
  const offered = SECTION_SCHEMAS.filter((s) => isAvailableForPageType(s, 'PRODUCT_CONTENT')).map((s) => s.id);
  assert.deepEqual([...offered].sort(), [...PRODUCT_CONTENT_ALLOWED_KEYS].sort());
  // Every allowed key has a dashboard schema, so none is silently missing.
  for (const key of PRODUCT_CONTENT_ALLOWED_KEYS) assert.ok(SECTION_SCHEMAS.some((s) => s.id === key), key);
});

test('PRODUCT_CONTENT ignores pageTypes, chrome and the container option', () => {
  // No key, no offer: the rule is an allow-list of section keys.
  assert.equal(isAvailableForPageType({}, 'PRODUCT_CONTENT'), false);
  assert.equal(isAvailableForPageType({ pageTypes: ['PRODUCT_CONTENT'] }, 'PRODUCT_CONTENT'), false);
  assert.equal(isAvailableForPageType({ id: 'embed-code', chrome: true }, 'PRODUCT_CONTENT'), false);
  assert.equal(isAvailableForPageType({ id: 'rich-text', pageTypes: ['HOME'] }, 'PRODUCT_CONTENT'), true);
  for (const schema of SECTION_SCHEMAS.filter((s) => s.gate === 'layout-containers')) {
    assert.equal(isAvailableForPageType(schema, 'PRODUCT_CONTENT', { layoutContainers: true }), false, schema.id);
  }
  for (const id of ['hero-banner', 'layout-columns', 'embed-code', 'featured-products', 'product-page', 'sticky-cta-bar']) {
    const schema = SECTION_SCHEMAS.find((s) => s.id === id);
    assert.ok(schema, id);
    assert.equal(isAvailableForPageType(schema, 'PRODUCT_CONTENT'), false, id);
  }
});

test('the product content slot is offered on the product template only', () => {
  assert.equal(PRODUCT_CONTENT_SLOT_KEY, 'product-content');
  const slot = SECTION_SCHEMAS.find((s) => s.id === PRODUCT_CONTENT_SLOT_KEY);
  assert.ok(slot, 'slot schema exists');
  assert.equal(slot.category, 'commerce');
  assert.deepEqual(slot.pageTypes, ['PRODUCT_TEMPLATE']);
  assert.deepEqual(slot.schema, []);
  assert.deepEqual(slot.translatable, []);
  // No M91 gate: the slot needs no product_layout app.
  assert.equal(slot.gate, undefined);
  assert.equal(isAvailableForPageType(slot, 'PRODUCT_TEMPLATE'), true);
  assert.equal(isAvailableForPageType(slot, 'PRODUCT_TEMPLATE', { layoutContainers: false }), true);
  for (const type of ['HOME', 'STATIC', 'LANDING', 'CATALOG_TEMPLATE', 'COLLECTION_TEMPLATE', 'PRODUCT_CONTENT', 'HEADER', 'FOOTER', 'BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE']) {
    assert.equal(isAvailableForPageType(slot, type), false, type);
  }
  for (const loc of ['en', 'ar', 'tr', 'de', 'fr', 'sv']) {
    assert.ok(slot.label[loc], `label ${loc}`);
    assert.ok(slot.description[loc], `description ${loc}`);
  }
});

test('every dashboard section is classified for product content', () => {
  const allowed = new Set(PRODUCT_CONTENT_ALLOWED_KEYS);
  const excluded = new Set(PRODUCT_CONTENT_EXCLUDED_KEYS);
  // Sections owned by a store app are not product content (same rule as the
  // web's productContentAllowList test); today only the catalog sections.
  const appOwned = SECTION_SCHEMAS.filter((s) => s.requiresApp).map((s) => s.id);
  // M184 added the blog's latest posts section, M185 the two blog template
  // sections.
  assert.deepEqual(appOwned, [
    'catalog-header', 'catalog-grid', 'catalog-tiers', 'catalog-facts', 'catalog-versions',
    'blog-latest-posts', 'blog-listing', 'blog-article',
  ]);
  for (const id of appOwned) assert.ok(!allowed.has(id), `${id} must not be allowed product content`);
  const appOwnedSet = new Set(appOwned);
  const unclassified = SECTION_SCHEMAS.map((s) => s.id).filter(
    (id) => id !== PRODUCT_CONTENT_SLOT_KEY && !allowed.has(id) && !excluded.has(id) && !appOwnedSet.has(id),
  );
  // A new section must be put on one of the two lists in
  // @multi-stores/core/product-content before it ships.
  assert.deepEqual(unclassified, []);
  assert.ok(!allowed.has(PRODUCT_CONTENT_SLOT_KEY) && !excluded.has(PRODUCT_CONTENT_SLOT_KEY));
});

test('the other page types do not see PRODUCT_CONTENT in a pageTypes list', () => {
  for (const schema of SECTION_SCHEMAS) {
    assert.ok(!(schema.pageTypes || []).includes('PRODUCT_CONTENT'), schema.id);
  }
});
