// Section inspector field visibility (dynamic sources on the product
// template) and the dashboard/web schema parity of the source fields.
// Run: node --experimental-strip-types --test src/lib/inspectorFields.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  CONTENT_SOURCE_FIELDS,
  IMAGE_SOURCE_FIELDS,
  SECTION_SCHEMAS,
  findSectionSchema,
} from './section-schemas.ts';
import {
  activeDynamicSource,
  fieldForPageType,
  isFieldVisible,
  isTagSelectKey,
  visibleInspectorFields,
} from './inspectorFields.ts';
import { isAvailableForPageType } from './sectionAvailability.ts';

const keys = (fields) => fields.map((f) => f.key);
const OTHER_PAGES = ['HOME', 'STATIC', 'LANDING', 'CATALOG_TEMPLATE', 'COLLECTION_TEMPLATE', 'HEADER', 'FOOTER', 'BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE'];

test('rich-text: source fields only on the product template; html stays for static', () => {
  const schema = findSectionSchema('rich-text');
  for (const page of OTHER_PAGES) {
    const { settingsFields, contentFields } = visibleInspectorFields(schema, {}, page);
    assert.ok(!keys(settingsFields).includes('content_source'), page);
    assert.ok(!keys(settingsFields).includes('attribute_key'), page);
    assert.ok(keys(contentFields).includes('html'), page);
  }
  const product = visibleInspectorFields(schema, {}, 'PRODUCT_TEMPLATE');
  assert.ok(keys(product.settingsFields).includes('content_source'));
  assert.ok(!keys(product.settingsFields).includes('attribute_key'));
  assert.ok(keys(product.contentFields).includes('html'));
  // Without a page type (older callers) the product-only fields stay hidden.
  assert.ok(!keys(visibleInspectorFields(schema, {}, undefined).settingsFields).includes('content_source'));
});

test('rich-text: a dynamic source hides html and shows attribute_key only for product_attribute', () => {
  const schema = findSectionSchema('rich-text');
  const desc = visibleInspectorFields(schema, { content_source: 'product_description' }, 'PRODUCT_TEMPLATE');
  assert.ok(!keys(desc.contentFields).includes('html'));
  assert.deepEqual(keys(desc.contentFields), ['eyebrow', 'heading']);
  assert.ok(!keys(desc.settingsFields).includes('attribute_key'));
  const attr = visibleInspectorFields(schema, { content_source: 'product_attribute' }, 'PRODUCT_TEMPLATE');
  assert.ok(keys(attr.settingsFields).includes('attribute_key'));
  const stat = visibleInspectorFields(schema, { content_source: 'static' }, 'PRODUCT_TEMPLATE');
  assert.ok(keys(stat.contentFields).includes('html'));
});

test('image sections: upload hidden for a product source; image_index only for product_image_n', () => {
  for (const id of ['image-with-text', 'single-image']) {
    const schema = findSectionSchema(id);
    const all = (s, page = 'PRODUCT_TEMPLATE') => {
      const v = visibleInspectorFields(schema, s, page);
      return [...keys(v.settingsFields), ...keys(v.contentFields)];
    };
    assert.ok(all({}).includes('image'), id);
    assert.ok(all({}).includes('image_source'), id);
    assert.ok(!all({}).includes('image_index'), id);
    assert.ok(!all({}, 'HOME').includes('image_source'), id);
    assert.ok(all({}, 'HOME').includes('image'), id);
    assert.ok(!all({ image_source: 'variant_image' }).includes('image'), id);
    assert.ok(all({ image_source: 'product_image_n' }).includes('image_index'), id);
  }
});

test('a section carrying a dynamic source onto another page still shows the source field', () => {
  const schema = findSectionSchema('rich-text');
  const v = visibleInspectorFields(schema, { content_source: 'product_description' }, 'HOME');
  assert.ok(keys(v.settingsFields).includes('content_source'));
});

test('fields without pageTypes / showIf are unaffected on every page', () => {
  for (const schema of SECTION_SCHEMAS) {
    for (const f of schema.schema) {
      if (f.pageTypes || f.showIf) continue;
      for (const page of ['PRODUCT_TEMPLATE', ...OTHER_PAGES]) {
        assert.equal(isFieldVisible(f, {}, page), true, `${schema.id}.${f.key} on ${page}`);
      }
    }
  }
});

test('only the dynamic source fields (and three blog listing fields) are page-type limited', () => {
  const limited = [];
  for (const schema of SECTION_SCHEMAS) {
    for (const f of schema.schema) if (f.pageTypes) limited.push(`${schema.id}.${f.key}`);
  }
  assert.deepEqual(limited.sort(), [
    // M185: blog listing fields that apply to some blog template types only.
    'blog-listing.featured_style',
    'blog-listing.show_breadcrumb',
    'blog-listing.show_chips',
    'image-with-text.image_index',
    'image-with-text.image_source',
    'rich-text.attribute_key',
    'rich-text.content_source',
    'single-image.image_index',
    'single-image.image_source',
  ]);
});

test('activeDynamicSource drives the Content tab note', () => {
  const rt = findSectionSchema('rich-text');
  assert.equal(activeDynamicSource(rt, {}, 'PRODUCT_TEMPLATE'), null);
  assert.equal(activeDynamicSource(rt, { content_source: 'static' }, 'PRODUCT_TEMPLATE'), null);
  assert.equal(activeDynamicSource(rt, { content_source: 'bogus' }, 'PRODUCT_TEMPLATE'), null);
  assert.deepEqual(activeDynamicSource(rt, { content_source: 'product_title' }, 'PRODUCT_TEMPLATE'), {
    key: 'content_source',
    value: 'product_title',
  });
  const iwt = findSectionSchema('image-with-text');
  assert.deepEqual(activeDynamicSource(iwt, { image_source: 'variant_image' }, 'PRODUCT_TEMPLATE'), {
    key: 'image_source',
    value: 'variant_image',
  });
});

test('source fields are settings, never translatable', () => {
  for (const id of ['rich-text', 'image-with-text', 'single-image']) {
    const schema = findSectionSchema(id);
    for (const k of ['content_source', 'attribute_key', 'image_source', 'image_index']) {
      assert.ok(!schema.translatable.includes(k), `${id}.${k}`);
    }
  }
  assert.ok(!('content_source' in (findSectionSchema('rich-text').defaultSettings || {})));
  assert.ok(!('image_source' in (findSectionSchema('image-with-text').defaultSettings || {})));
});

test('single-image is a content section available on every page except chrome', () => {
  const schema = findSectionSchema('single-image');
  assert.equal(schema.category, 'content');
  assert.equal(schema.pageTypes, undefined);
  for (const page of ['HOME', 'STATIC', 'LANDING', 'PRODUCT_TEMPLATE', 'CATALOG_TEMPLATE', 'COLLECTION_TEMPLATE', 'BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE']) {
    assert.equal(isAvailableForPageType(schema, page), true, page);
  }
  assert.equal(isAvailableForPageType(schema, 'HEADER'), false);
});

test('source field labels cover every dashboard locale', () => {
  for (const f of [...CONTENT_SOURCE_FIELDS, ...IMAGE_SOURCE_FIELDS]) {
    for (const loc of ['en', 'ar', 'tr', 'de', 'fr', 'sv']) {
      assert.ok(f.label[loc], `${f.key} label ${loc}`);
      for (const o of f.options || []) assert.ok(o.label[loc], `${f.key}.${o.value} ${loc}`);
    }
  }
});

// ── M180: a product's own content page (PRODUCT_CONTENT) ──────────────────

test('image source fields show on both product page types; text sources on the template only', () => {
  for (const f of IMAGE_SOURCE_FIELDS) assert.deepEqual(f.pageTypes, ['PRODUCT_TEMPLATE', 'PRODUCT_CONTENT'], f.key);
  for (const f of CONTENT_SOURCE_FIELDS) assert.deepEqual(f.pageTypes, ['PRODUCT_TEMPLATE'], f.key);
  for (const id of ['image-with-text', 'single-image']) {
    const schema = findSectionSchema(id);
    const all = (s) => {
      const v = visibleInspectorFields(schema, s, 'PRODUCT_CONTENT');
      return [...keys(v.settingsFields), ...keys(v.contentFields)];
    };
    assert.ok(all({}).includes('image_source'), id);
    assert.ok(all({}).includes('image'), id);
    assert.ok(!all({}).includes('image_index'), id);
    assert.ok(all({ image_source: 'product_image_n' }).includes('image_index'), id);
    assert.ok(!all({ image_source: 'variant_image' }).includes('image'), id);
    assert.deepEqual(activeDynamicSource(schema, { image_source: 'product_featured' }, 'PRODUCT_CONTENT'), {
      key: 'image_source',
      value: 'product_featured',
    });
  }
  const rt = visibleInspectorFields(findSectionSchema('rich-text'), {}, 'PRODUCT_CONTENT');
  assert.ok(!keys(rt.settingsFields).includes('content_source'));
  assert.ok(!keys(rt.settingsFields).includes('attribute_key'));
  assert.ok(keys(rt.contentFields).includes('html'));
});

/** Every field of a list, repeater children included. */
function deepFields(fields) {
  return fields.flatMap((f) => [f, ...deepFields(f.fields || [])]);
}

test('no H1 is offered anywhere on a product content page', async () => {
  const { PRODUCT_CONTENT_ALLOWED_KEYS } = await import('@multi-stores/core/product-content');
  let tagSelects = 0;
  let richTexts = 0;
  for (const id of PRODUCT_CONTENT_ALLOWED_KEYS) {
    const schema = findSectionSchema(id);
    assert.ok(schema, id);
    const v = visibleInspectorFields(schema, {}, 'PRODUCT_CONTENT');
    for (const f of deepFields([...v.settingsFields, ...v.contentFields])) {
      if (f.type === 'select' && isTagSelectKey(f.key)) {
        tagSelects += 1;
        assert.ok(!(f.options || []).some((o) => o.value === 'h1'), `${id}.${f.key} offers h1`);
        assert.notEqual(f.defaultValue, 'h1', `${id}.${f.key} defaults to h1`);
        assert.ok((f.options || []).some((o) => o.value === 'h2'), `${id}.${f.key} keeps h2`);
      }
      if (f.type === 'richtext') {
        richTexts += 1;
        assert.equal(f.noH1, true, `${id}.${f.key}`);
      }
    }
  }
  // The rule is exercised, not vacuous.
  assert.ok(tagSelects > 0, 'tag selects found');
  assert.ok(richTexts > 0, 'rich text fields found');
});

test('the H1 option stays on every other page type and the schemas are not mutated', () => {
  const schema = findSectionSchema('rich-text');
  // The blog templates (M185) drop the H1 too; see the test below.
  for (const page of ['PRODUCT_TEMPLATE', ...OTHER_PAGES.filter((p) => !p.startsWith('BLOG_')), undefined]) {
    const v = visibleInspectorFields(schema, {}, page);
    const level = v.settingsFields.find((f) => f.key === 'heading_level');
    assert.ok(level, `heading_level on ${page}`);
    assert.ok(level.options.some((o) => o.value === 'h1'), `h1 on ${page}`);
    const html = v.contentFields.find((f) => f.key === 'html');
    assert.equal(html.noH1, undefined, `noH1 on ${page}`);
    // Same objects as the schema: nothing is copied off a content page.
    assert.equal(level, schema.schema.find((f) => f.key === 'heading_level'));
  }
  // A content page read does not change the shared schema objects.
  visibleInspectorFields(schema, {}, 'PRODUCT_CONTENT');
  assert.ok(schema.schema.find((f) => f.key === 'heading_level').options.some((o) => o.value === 'h1'));
  assert.equal(schema.schema.find((f) => f.key === 'html').noH1, undefined);
});

test('fieldForPageType: tag selects, nested blocks and a default of h1', () => {
  const tag = (key, def) => ({
    key,
    type: 'select',
    label: { en: key },
    defaultValue: def,
    options: ['h1', 'h2', 'p'].map((value) => ({ value, label: { en: value } })),
  });
  for (const key of ['heading_level', 'subheading_tag', 'eyebrow_tag', 'level', 'title_level']) {
    assert.equal(isTagSelectKey(key), true, key);
    const out = fieldForPageType(tag(key, 'h1'), 'PRODUCT_CONTENT');
    assert.deepEqual(out.options.map((o) => o.value), ['h2', 'p'], key);
    assert.equal(out.defaultValue, 'h2', key);
    assert.equal(fieldForPageType(tag(key, 'p'), 'product_content').defaultValue, 'p', key);
  }
  // A select that only happens to list "h1" under another key is left alone.
  for (const key of ['alignment', 'levels', 'tagline']) assert.equal(isTagSelectKey(key), false, key);
  const other = tag('alignment', 'h1');
  assert.equal(fieldForPageType(other, 'PRODUCT_CONTENT'), other);
  // Repeater children (a block's `level`, a nested rich text).
  const repeater = {
    key: 'blocks',
    type: 'repeater',
    label: { en: 'Blocks' },
    fields: [tag('level', 'h2'), { key: 'body_html', type: 'richtext', label: { en: 'Body' } }, { key: 'text', type: 'text', label: { en: 'Text' } }],
  };
  const out = fieldForPageType(repeater, 'PRODUCT_CONTENT');
  assert.deepEqual(out.fields[0].options.map((o) => o.value), ['h2', 'p']);
  assert.equal(out.fields[1].noH1, true);
  assert.equal(out.fields[2], repeater.fields[2]);
  assert.equal(repeater.fields[0].options.length, 3);
  // Any other page type returns the very same object.
  for (const page of ['PRODUCT_TEMPLATE', 'HOME', '', null, undefined]) assert.equal(fieldForPageType(repeater, page), repeater);
});

// Parity with the web copy (the storefront renders these keys). Skipped when
// the web repo is not checked out next to the dashboard.
const WEB_FIELDS = fileURLToPath(
  new URL('../../../multi-stores-web/src/themes/minimal/sections/_shared/dynamicSourceFields.ts', import.meta.url),
);

const shape = (fields) =>
  fields.map((f) => ({
    key: f.key,
    type: f.type,
    defaultValue: f.defaultValue,
    min: f.min,
    max: f.max,
    pageTypes: f.pageTypes,
    showIf: f.showIf,
    options: (f.options || []).map((o) => o.value),
  }));

test('dashboard and web dynamic source fields match', { skip: !existsSync(WEB_FIELDS) && 'web repo not found' }, async () => {
  const web = await import(pathToFileURL(WEB_FIELDS).href);
  assert.deepEqual(shape(CONTENT_SOURCE_FIELDS), shape(web.CONTENT_SOURCE_FIELDS));
  assert.deepEqual(shape(IMAGE_SOURCE_FIELDS), shape(web.IMAGE_SOURCE_FIELDS));
  const dash = await import('./section-schemas.ts');
  assert.deepEqual(dash.STATIC_CONTENT_SHOW_IF, web.STATIC_CONTENT_SHOW_IF);
  assert.deepEqual(dash.STATIC_IMAGE_SHOW_IF, web.STATIC_IMAGE_SHOW_IF);
});

// The renderer's own source lists (what the storefront actually resolves):
// every non-static option the inspector offers must render, and vice versa.
const WEB_KEYS = fileURLToPath(
  new URL('../../../multi-stores-web/src/themes/minimal/sections/_shared/dynamicSourceKeys.ts', import.meta.url),
);

test('inspector source options equal the web renderer source lists', { skip: !existsSync(WEB_KEYS) && 'web repo not found' }, async () => {
  const web = await import(pathToFileURL(WEB_KEYS).href);
  const offered = (fields, key) =>
    fields.find((f) => f.key === key).options.map((o) => o.value).filter((v) => v !== 'static');
  assert.deepEqual(offered(CONTENT_SOURCE_FIELDS, 'content_source'), [...web.CONTENT_SOURCES]);
  assert.deepEqual(offered(IMAGE_SOURCE_FIELDS, 'image_source'), [...web.IMAGE_SOURCES]);
});

// ── M185: the four blog templates (one H1 from the magic section) ─────────

test('no H1 is offered on the five blog template types (M186 author archive included)', async () => {
  const { NO_H1_PAGE_TYPES } = await import('./inspectorFields.ts');
  const blogTypes = ['BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE'];
  assert.deepEqual([...NO_H1_PAGE_TYPES].sort(), ['PRODUCT_CONTENT', ...blogTypes].sort());
  for (const id of ['rich-text', 'hero-banner', 'image-with-text']) {
    const schema = findSectionSchema(id);
    for (const page of blogTypes) {
      const v = visibleInspectorFields(schema, {}, page);
      for (const f of [...v.settingsFields, ...v.contentFields]) {
        if (f.type === 'select' && isTagSelectKey(f.key)) {
          assert.ok(!(f.options || []).some((o) => o.value === 'h1'), `${id}.${f.key} offers h1 on ${page}`);
          assert.notEqual(f.defaultValue, 'h1', `${id}.${f.key} defaults to h1 on ${page}`);
        }
        if (f.type === 'richtext') assert.equal(f.noH1, true, `${id}.${f.key} on ${page}`);
      }
    }
  }
  // Lower-case types read the same; the shared schema is not mutated.
  const level = (page) => visibleInspectorFields(findSectionSchema('rich-text'), {}, page).settingsFields.find((f) => f.key === 'heading_level');
  assert.ok(!level('blog_post_template').options.some((o) => o.value === 'h1'));
  assert.ok(findSectionSchema('rich-text').schema.find((f) => f.key === 'heading_level').options.some((o) => o.value === 'h1'));
});

test('blog listing fields limited to some blog template types', () => {
  const listing = findSectionSchema('blog-listing');
  const shown = (page) => {
    const v = visibleInspectorFields(listing, listing.defaultSettings, page);
    return [...v.settingsFields, ...v.contentFields].map((f) => f.key);
  };
  assert.ok(shown('BLOG_INDEX_TEMPLATE').includes('show_chips'));
  assert.ok(shown('BLOG_INDEX_TEMPLATE').includes('featured_style'));
  assert.ok(!shown('BLOG_INDEX_TEMPLATE').includes('show_breadcrumb'));
  assert.ok(shown('BLOG_CATEGORY_TEMPLATE').includes('show_chips'));
  assert.ok(shown('BLOG_CATEGORY_TEMPLATE').includes('show_breadcrumb'));
  assert.ok(!shown('BLOG_CATEGORY_TEMPLATE').includes('featured_style'));
  assert.ok(!shown('BLOG_TAG_TEMPLATE').includes('show_chips'));
  assert.ok(shown('BLOG_TAG_TEMPLATE').includes('show_breadcrumb'));
  assert.ok(!shown('BLOG_TAG_TEMPLATE').includes('featured_style'));
  // M186 author archive: breadcrumb yes, chips and featured style no.
  assert.ok(!shown('BLOG_AUTHOR_TEMPLATE').includes('show_chips'));
  assert.ok(shown('BLOG_AUTHOR_TEMPLATE').includes('show_breadcrumb'));
  assert.ok(!shown('BLOG_AUTHOR_TEMPLATE').includes('featured_style'));
  assert.ok(shown('BLOG_AUTHOR_TEMPLATE').includes('show_description'));
  // Every other field shows on all four listing types.
  for (const page of ['BLOG_INDEX_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE']) {
    for (const key of ['header_style', 'card_style', 'columns', 'sidebar', 'extra_sections']) assert.ok(shown(page).includes(key), `${key} ${page}`);
  }
});
