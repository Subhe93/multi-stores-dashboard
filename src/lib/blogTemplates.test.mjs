// Blog builder templates (M185, plans/blog/M185-BLOG-TEMPLATES-DESIGN.md 4.4, 6.3).
// Run: node --experimental-strip-types --test src/lib/blogTemplates.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BLOG_TEMPLATE_ENSURE_PATH,
  BLOG_TEMPLATE_MAGIC_KEY,
  BLOG_TEMPLATE_TYPES,
  blogSamplePath,
  blogSwitcherPages,
  blogTemplateViewPath,
  blogTemplatesAllowed,
  filterBlogTemplatePages,
  isBlogTemplateType,
  missingBlogTemplateTypes,
  paletteHidesExistingMagic,
  sectionCannotBeDuplicated,
  virtualBlogTemplateId,
} from './blogTemplates.ts';

const BLOG = (over = {}) => ({ key: 'blog', available: true, enabled: true, ...over });
const ON = [BLOG()];
const row = (id, type) => ({ id, type, slug: '', status: 'DRAFT', translations: [] });

test('the four types, in order, and the type guard', () => {
  assert.deepEqual([...BLOG_TEMPLATE_TYPES], ['BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE']);
  for (const t of BLOG_TEMPLATE_TYPES) {
    assert.equal(isBlogTemplateType(t), true, t);
    assert.equal(isBlogTemplateType(t.toLowerCase()), true, t);
  }
  for (const t of ['HOME', 'STATIC', 'CATALOG_TEMPLATE', 'PRODUCT_CONTENT', 'BLOG', '', null, undefined, 42]) {
    assert.equal(isBlogTemplateType(t), false, String(t));
  }
});

test('ensure paths match the API routes (design 2.4); magic key per type', () => {
  assert.deepEqual(BLOG_TEMPLATE_ENSURE_PATH, {
    BLOG_INDEX_TEMPLATE: '/v2/pages/mine/blog-index-template/ensure',
    BLOG_POST_TEMPLATE: '/v2/pages/mine/blog-post-template/ensure',
    BLOG_CATEGORY_TEMPLATE: '/v2/pages/mine/blog-category-template/ensure',
    BLOG_TAG_TEMPLATE: '/v2/pages/mine/blog-tag-template/ensure',
  });
  assert.deepEqual(BLOG_TEMPLATE_MAGIC_KEY, {
    BLOG_INDEX_TEMPLATE: 'blog-listing',
    BLOG_POST_TEMPLATE: 'blog-article',
    BLOG_CATEGORY_TEMPLATE: 'blog-listing',
    BLOG_TAG_TEMPLATE: 'blog-listing',
  });
});

test('blog templates are allowed only with the blog app available and enabled', () => {
  assert.equal(blogTemplatesAllowed(ON), true);
  assert.equal(blogTemplatesAllowed([{ key: 'reviews', available: true, enabled: true }, BLOG()]), true);
  // Apps not loaded yet, read-only (switched off) and not available: never.
  for (const apps of [null, undefined, [], [BLOG({ enabled: false })], [BLOG({ available: false })], [{ key: 'reviews', available: true, enabled: true }]]) {
    assert.equal(blogTemplatesAllowed(apps), false, JSON.stringify(apps));
  }
});

test('filter: blog rows only when allowed, never the current page', () => {
  const pages = [row('h', 'HOME'), row('b1', 'BLOG_INDEX_TEMPLATE'), row('b2', 'BLOG_POST_TEMPLATE'), row('c', 'CATALOG_TEMPLATE')];
  assert.deepEqual(filterBlogTemplatePages(pages, ON, 'h').map((p) => p.id), ['h', 'b1', 'b2', 'c']);
  for (const apps of [null, [], [BLOG({ enabled: false })]]) {
    assert.deepEqual(filterBlogTemplatePages(pages, apps, 'h').map((p) => p.id), ['h', 'c'], JSON.stringify(apps));
    // The page being edited stays.
    assert.deepEqual(filterBlogTemplatePages(pages, apps, 'b2').map((p) => p.id), ['h', 'b2', 'c']);
  }
  // Not mutated.
  assert.equal(pages.length, 4);
});

test('switcher: one virtual entry per missing type when allowed; none otherwise', () => {
  const pages = [row('h', 'HOME'), row('b2', 'BLOG_POST_TEMPLATE')];
  assert.deepEqual(missingBlogTemplateTypes(pages), ['BLOG_INDEX_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE']);
  const list = blogSwitcherPages(pages, ON, 'h');
  assert.deepEqual(list.map((p) => p.id), [
    'h',
    'b2',
    virtualBlogTemplateId('BLOG_INDEX_TEMPLATE'),
    virtualBlogTemplateId('BLOG_CATEGORY_TEMPLATE'),
    virtualBlogTemplateId('BLOG_TAG_TEMPLATE'),
  ]);
  const virtual = list.filter((p) => p.virtual);
  assert.equal(virtual.length, 3);
  for (const v of virtual) {
    assert.equal(v.virtual, true);
    assert.equal(v.status, 'DRAFT');
    assert.equal(v.slug, '');
    assert.deepEqual(v.translations, []);
    assert.ok(v.id.startsWith('virtual:'));
  }
  // All four present: no virtual entry.
  const full = BLOG_TEMPLATE_TYPES.map((t, i) => row(`b${i}`, t));
  assert.equal(blogSwitcherPages(full, ON, null).some((p) => p.virtual), false);
  // Apps loading / app off / read-only: neither rows nor virtual entries.
  for (const apps of [null, [], [BLOG({ enabled: false })], [BLOG({ available: false })]]) {
    assert.deepEqual(blogSwitcherPages(pages, apps, 'h').map((p) => p.id), ['h'], JSON.stringify(apps));
  }
  // Lower-case stored types count as present.
  assert.deepEqual(missingBlogTemplateTypes([row('x', 'blog_index_template')]), ['BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE']);
});

test('palette hides a magic section the page already holds (hidden copies too)', () => {
  assert.equal(paletteHidesExistingMagic('blog-listing', [{ section_key: 'rich-text' }]), false);
  assert.equal(paletteHidesExistingMagic('blog-listing', [{ section_key: 'blog-listing' }]), true);
  assert.equal(paletteHidesExistingMagic('blog-listing', [{ section_key: 'blog-listing', is_hidden: true }]), true);
  assert.equal(paletteHidesExistingMagic('blog-article', [{ section_key: 'blog-listing' }]), false);
  assert.equal(paletteHidesExistingMagic('blog-article', [{ section_key: 'blog-article' }]), true);
  // Other keys are never hidden by this rule.
  assert.equal(paletteHidesExistingMagic('rich-text', [{ section_key: 'rich-text' }]), false);
  assert.equal(paletteHidesExistingMagic('blog-listing', undefined), false);
  assert.equal(paletteHidesExistingMagic('blog-listing', []), false);
});

test('duplicate is refused only for the two magic sections', () => {
  assert.equal(sectionCannotBeDuplicated('blog-listing'), true);
  assert.equal(sectionCannotBeDuplicated('blog-article'), true);
  for (const key of ['blog-latest-posts', 'rich-text', 'product-listing', '', null, undefined]) {
    assert.equal(sectionCannotBeDuplicated(key), false, String(key));
  }
});

test('view path: /blog by default; the sample page when a sample is loaded', () => {
  for (const t of BLOG_TEMPLATE_TYPES) assert.equal(blogTemplateViewPath(t), '/blog');
  assert.equal(blogSamplePath(null), null);
  assert.equal(blogSamplePath(undefined), null);
  assert.equal(blogSamplePath({ kind: 'empty' }), '/blog');
  assert.equal(blogSamplePath({ kind: 'listing', mode: 'index', list: { category: null, tag: null } }), '/blog');
  assert.equal(blogSamplePath({ kind: 'listing', mode: 'category', list: { category: { slug: 'news' } } }), '/blog/category/news');
  assert.equal(blogSamplePath({ kind: 'listing', mode: 'tag', list: { tag: { slug: 'summer' } } }), '/blog/tag/summer');
  assert.equal(blogSamplePath({ kind: 'post', post: { slug: 'hello-world' } }), '/blog/hello-world');
  // Slugs are percent-encoded (WP form, lower-case hex).
  assert.equal(blogSamplePath({ kind: 'post', post: { slug: 'kläder' } }), '/blog/kl%c3%a4der');
  assert.equal(blogSamplePath({ kind: 'listing', mode: 'tag', list: { tag: { slug: 'هدية' } } }), '/blog/tag/%d9%87%d8%af%d9%8a%d8%a9');
  // A category / tag sample without its term falls back to the index.
  assert.equal(blogSamplePath({ kind: 'listing', mode: 'category', list: { category: null } }), '/blog');
  assert.equal(blogSamplePath({ kind: 'post', post: {} }), '/blog');
});

// ── Wiring (source checks; the components are React and not loaded here) ──

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('builder wiring: duplicate guard, palette rule, switcher, view URL, SEO and reset', () => {
  const layout = read('../components/builder/BuilderLayout.tsx');
  assert.match(layout, /if \(sectionCannotBeDuplicated\(source\.section_key\)\) return;/);
  assert.match(layout, /blogSwitcherPages\(/);
  assert.match(layout, /storeAppsLoading \? null : storeApps/);
  assert.match(layout, /hideSeo=\{isContentPage \|\| isBlogTemplate\}/);
  assert.match(layout, /onResetToBuiltIn=\{isBlogTemplate \? resetBlogTemplate : undefined\}/);
  assert.match(layout, /\/v2\/pages\/\$\{page\.id\}\/unpublish/);
  assert.match(layout, /blogSamplePath \?\? blogTemplateViewPath\(page\.type\)/);
  // Opening the builder never creates a template.
  assert.ok(!layout.includes('BLOG_TEMPLATE_ENSURE_PATH'));
  const route = read('../app/builder/[pageId]/page.tsx');
  assert.ok(!route.includes('/ensure'));
  const dialog = read('../components/builder/AddSectionDialog.tsx');
  assert.match(dialog, /paletteHidesExistingMagic\(s\.id, sections\)/);
  const list = read('../components/builder/SectionList.tsx');
  assert.match(list, /sectionCannotBeDuplicated\(item\.section\.section_key\) \? undefined/);
  const inspector = read('../components/builder/SectionInspector.tsx');
  assert.match(inspector, /!sectionCannotBeDuplicated\(section\.section_key\)/);
  const switcher = read('../components/builder/PageSwitcher.tsx');
  assert.match(switcher, /BLOG_TEMPLATE_ENSURE_PATH\[type\]/);
  for (const t of BLOG_TEMPLATE_TYPES) assert.ok(switcher.includes(`${t}:`), `icon ${t}`);
  const bar = read('../components/builder/PublishBar.tsx');
  assert.match(bar, /onResetToBuiltIn && isLive/);
  assert.match(bar, /builder\.blogTemplate\.resetConfirmBody/);
});

test('entry points: blog design card (not read-only) and the store pages card (app on)', () => {
  const blogPage = read('../app/creator/blog/page.tsx');
  assert.match(blogPage, /\{!readOnly && <BlogDesignCard token=\{token\} \/>\}/);
  const card = read('../components/blog/BlogDesignCard.tsx');
  assert.match(card, /id="design"/);
  assert.match(card, /BLOG_TEMPLATE_ENSURE_PATH\[type\]/);
  assert.match(card, /useBlogError/);
  const pages = read('../app/creator/pages/page.tsx');
  assert.match(pages, /blogTemplatesAllowed\(storeApps\)/);
  assert.match(pages, /href="\/creator\/blog#design"/);
});
