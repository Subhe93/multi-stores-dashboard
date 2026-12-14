// M184: pure helpers of the dashboard blog (src/lib/blog.ts).
// Run: node --experimental-strip-types --test src/lib/blog.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from './blog.ts';

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cat = (id, parent, sort, name) => ({
  id: U(id),
  parent_id: parent === null ? null : U(parent),
  sort_order: sort,
  depth: 1,
  post_count: 0,
  translations: [{ locale: 'en', name, slug: name.toLowerCase(), description: null }],
  updated_at: '',
});

test('nav entry shows while the app is available or enabled', () => {
  assert.equal(B.blogNavVisible(null), false);
  assert.equal(B.blogNavVisible([]), false);
  assert.equal(B.blogNavVisible([{ key: 'blog', available: false, enabled: false }]), false);
  assert.equal(B.blogNavVisible([{ key: 'blog', available: true, enabled: false }]), true);
  assert.equal(B.blogNavVisible([{ key: 'blog', available: false, enabled: true }]), true);
  assert.equal(B.blogNavVisible([{ key: 'reviews', available: true, enabled: true }]), false);
});

test('post normaliser fills defaults and drops broken rows', () => {
  assert.equal(B.normalizeOwnerPost(null), null);
  assert.equal(B.normalizeOwnerPost({}), null);
  const p = B.normalizeOwnerPost({
    id: 'p1',
    status: 'WEIRD',
    tags: [{ id: 't1', translations: [{ locale: 'en', name: 'A', slug: 'a' }, { name: 'x' }] }, { translations: [] }],
    products: [{ kind: 'custom_product', id: 'c1', title: 'C' }, { kind: 'x', id: 'p2' }, { title: 'no id' }],
    translations: [{ locale: 'en', title: 'T', body: '<p>x</p>', reading_minutes: 0, images_without_alt: -3 }, { title: 'no locale' }],
  });
  assert.equal(p.status, 'DRAFT');
  assert.equal(p.tags.length, 1);
  assert.equal(p.tags[0].translations.length, 1);
  assert.deepEqual(p.products.map((x) => x.kind), ['custom_product', 'product']);
  assert.equal(p.translations.length, 1);
  assert.equal(p.translations[0].reading_minutes, 1);
  assert.equal(p.translations[0].images_without_alt, 0);
});

test('post list normaliser computes pages and counts', () => {
  const l = B.normalizeOwnerPostList({ items: [{ id: 'a', status: 'PUBLISHED', locales: ['en', 3] }, { title: 'x' }], total: 51, page: 2, limit: 25, counts: { DRAFT: 2, SCHEDULED: '1', PUBLISHED: 48 } });
  assert.equal(l.items.length, 1);
  assert.deepEqual(l.items[0].locales, ['en']);
  assert.deepEqual(l.meta, { total: 51, page: 2, limit: 25, totalPages: 3 });
  assert.equal(B.blogTabCount(l.counts, 'all'), 51);
  assert.equal(B.blogTabCount(l.counts, 'scheduled'), 1);
  const empty = B.normalizeOwnerPostList(null);
  assert.equal(empty.meta.totalPages, 1);
  assert.equal(empty.items.length, 0);
});

test('status view and publish card actions', () => {
  assert.equal(B.blogStatusView({ status: 'SCHEDULED', is_public: true }), 'PUBLISHED');
  assert.equal(B.blogStatusView({ status: 'SCHEDULED', is_public: false }), 'SCHEDULED');
  assert.deepEqual(B.blogPublishActions(null, false), ['saveDraft', 'publish', 'schedule']);
  assert.deepEqual(B.blogPublishActions('DRAFT', false), ['saveDraft', 'publish', 'schedule']);
  assert.deepEqual(B.blogPublishActions('SCHEDULED', false), ['update', 'publishNow', 'unschedule']);
  assert.deepEqual(B.blogPublishActions('SCHEDULED', true), ['update', 'unpublish']);
  assert.deepEqual(B.blogPublishActions('PUBLISHED', true), ['update', 'unpublish']);
});

test('list URL state parses, round-trips and builds the API query', () => {
  const s = B.parseBlogListState(new URLSearchParams(`tab=scheduled&category=${U(1).toUpperCase()}&tag=nope&locale=AR&missing=1&q=%20hi%20&page=3`));
  assert.deepEqual(s, { tab: 'scheduled', category: U(1), tag: '', author: '', locale: 'ar', localeMode: 'missing', q: 'hi', page: 3 });
  assert.deepEqual(B.parseBlogListState(new URLSearchParams(B.serializeBlogListState(s))), s);
  assert.equal(B.blogPostListQuery(s), `?status=SCHEDULED&category_id=${U(1)}&missing_locale=ar&q=hi&page=3&limit=25`);
  const def = B.parseBlogListState(new URLSearchParams('tab=bad&page=-1'));
  assert.equal(def.tab, 'all');
  assert.equal(def.page, 1);
  assert.equal(B.serializeBlogListState(def), '');
  assert.equal(B.blogPostListQuery({ ...def, locale: 'de' }), '?locale=de&page=1&limit=25');
  assert.equal(B.isBlogListFiltered(def), false);
  assert.equal(B.isBlogListFiltered({ ...def, q: 'x' }), true);
  assert.equal(B.patchBlogListState(s, { q: 'new' }).page, 1);
  assert.equal(B.patchBlogListState(s, { page: 5 }).page, 5);
});

test('tag list query clamps and removal redirect values', () => {
  assert.equal(B.blogTagListQuery({ q: '  a ', locale: 'xx-yy-zz', page: 0, limit: 999 }), '?q=a&page=1&limit=200');
  assert.equal(B.blogTagListQuery({ locale: 'sv' }), '?locale=sv&page=1&limit=50');
  assert.equal(B.removalRedirectParam({ kind: 'blog' }), 'blog');
  assert.equal(B.removalRedirectParam({ kind: 'none' }), 'none');
  assert.equal(B.removalRedirectParam({ kind: 'category', id: U(2) }), `category:${U(2)}`);
  assert.equal(B.removalRedirectParam({ kind: 'product', id: U(3) }), `product:${U(3)}`);
});

test('text helpers', () => {
  assert.equal(B.htmlToPlainText('<p>a &amp; b</p><script>x</script><p>c&nbsp;d</p>'), 'a & b c d');
  assert.equal(B.isBlankHtml('<p></p><p> </p>'), true);
  assert.equal(B.isBlankHtml('<p>x</p>'), false);
  assert.equal(B.countImagesWithoutAlt('<img src="a"><img src="b" alt=""><img src="c" alt="ok">'), 2);
  assert.equal(B.clipText('short', 10), 'short');
  assert.ok(B.clipText('x'.repeat(80), 60).length <= 60);
  assert.equal(B.counterTone(10, 60, 200), 'ok');
  assert.equal(B.counterTone(61, 60, 200), 'long');
  assert.equal(B.counterTone(201, 60, 200), 'over');
});

test('SERP preview falls back and clips to 60 / 160', () => {
  const p = B.serpPreview({ host: 'https://shop.example/', slug: 'hej', title: 'T'.repeat(90), body: `<p>${'w '.repeat(200)}</p>` });
  assert.equal(p.url, 'shop.example › blog › hej');
  assert.ok(p.title.length <= B.SERP_TITLE_MAX);
  assert.ok(p.description.length <= B.SERP_DESC_MAX);
  const q = B.serpPreview({ host: 'a', slug: 's', title: 'T', metaTitle: 'M', metaDesc: ' ', excerpt: 'E' });
  assert.equal(q.title, 'M');
  assert.equal(q.description, 'E');
});

test('slug preview and storefront paths', () => {
  assert.equal(B.blogSlugPreview('', 'Hello World', 'en'), 'hello-world');
  assert.equal(B.blogSlugPreview('Own Slug', 'Hello', 'en'), 'own-slug');
  assert.equal(B.blogPostPath('hej-då'), `/blog/${encodeURIComponent('hej-då').toLowerCase()}`);
  assert.equal(B.blogCategoryPath('a'), '/blog/category/a');
  assert.equal(B.blogTagPath('b'), '/blog/tag/b');
  assert.equal(B.localizedStorePath('/blog/x', 'sv', 'sv'), '/blog/x');
  assert.equal(B.localizedStorePath('/blog/x', 'ar', 'sv'), '/ar/blog/x');
});

test('form: primary shown by default, only written translations are sent', () => {
  const locales = B.storeContentLocales('sv', ['en', 'sv', 'ar']);
  assert.deepEqual(locales, ['sv', 'en', 'ar']);
  const form = B.emptyPostForm(locales, 'sv');
  assert.equal(form.translations.sv.is_published, true);
  assert.equal(form.translations.en.is_published, false);
  form.translations.sv.title = ' Hej ';
  form.translations.sv.slug = 'ignored';
  form.translations.en.body = '<p></p>';
  form.tags = [{ kind: 'new', new_name: ' Kaffe ', locale: 'sv' }, { kind: 'existing', id: U(9), translations: [] }];
  form.products = [{ kind: 'product', id: U(4), title: 'x', image_url: null, status: '' }];
  const body = B.postWriteBody(form, locales, '2026-01-01T00:00:00.000Z');
  assert.equal(body.translations.length, 1);
  assert.equal(body.translations[0].title, 'Hej');
  assert.equal(body.translations[0].slug, null, 'untouched slug is generated by the API');
  assert.deepEqual(body.tags, [{ new_name: 'Kaffe', locale: 'sv' }, { id: U(9) }]);
  assert.deepEqual(body.products, [{ kind: 'product', id: U(4) }]);
  assert.equal(body.expected_updated_at, '2026-01-01T00:00:00.000Z');
  form.translations.sv.slugTouched = true;
  assert.equal(B.postWriteBody(form, locales).translations[0].slug, 'ignored');
  assert.equal('expected_updated_at' in B.postWriteBody(form, locales), false);
});

test('form from a stored post keeps extra locales and hides unwritten ones', () => {
  const post = B.normalizeOwnerPost({
    id: 'p', status: 'PUBLISHED', is_public: true,
    translations: [{ locale: 'sv', title: 'A', slug: 'a', body: '<p>x</p>', is_published: true }, { locale: 'fi', title: 'F', slug: 'f', body: '', is_published: false }],
  });
  const form = B.postFormFromOwner(post, ['sv', 'en'], 'sv');
  assert.deepEqual(B.formLocales(form, ['sv', 'en']), ['sv', 'en', 'fi']);
  assert.equal(form.translations.en.is_published, false);
  assert.equal(form.translations.sv.slugTouched, true);
  assert.deepEqual(B.postWriteBody(form, ['sv', 'en']).translations.map((t) => t.locale), ['sv', 'fi']);
});

test('tag chips dedupe by slug per locale and cap at 20', () => {
  let list = [];
  list = B.addTagChip(list, { kind: 'new', new_name: 'Hello World', locale: 'en' });
  assert.equal(B.addTagChip(list, { kind: 'new', new_name: 'hello  world', locale: 'en' }), list);
  list = B.addTagChip(list, { kind: 'new', new_name: 'Hello World', locale: 'sv' });
  assert.equal(list.length, 2);
  const existing = { kind: 'existing', id: U(1), translations: [{ locale: 'en', name: 'Coffee', slug: 'coffee' }] };
  list = B.addTagChip(list, existing);
  assert.equal(B.addTagChip(list, existing), list);
  assert.equal(B.addTagChip(list, { kind: 'new', new_name: 'coffee', locale: 'en' }), list);
  assert.equal(B.addTagChip(list, { kind: 'new', new_name: '  ', locale: 'en' }), list);
  assert.deepEqual(B.tagChipLabel(existing, 'ar'), { name: 'Coffee', missing: true });
  assert.deepEqual(B.tagChipLabel(existing, 'en'), { name: 'Coffee', missing: false });
  let full = [];
  for (let i = 0; i < 25; i++) full = B.addTagChip(full, { kind: 'existing', id: U(100 + i), translations: [] });
  assert.equal(full.length, 20);
  assert.equal(B.removeTagChip(list, 0).length, 2);
});

test('product chips cap at 8, moveItem edges', () => {
  let list = [];
  for (let i = 0; i < 10; i++) list = B.addProductChip(list, { kind: 'product', id: U(i), title: '', image_url: null, status: '' });
  assert.equal(list.length, 8);
  assert.equal(B.addProductChip(list.slice(0, 2), list[0]).length, 2);
  assert.deepEqual(B.moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
  assert.deepEqual(B.moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(B.moveItem([1, 2, 3], 2, 1), [1, 2, 3]);
});

test('publish warnings: no cover, images without alt in shown languages', () => {
  const form = B.emptyPostForm(['en', 'ar'], 'en');
  form.translations.en.title = 'x';
  form.translations.en.body = '<p>x</p><img src="a">';
  form.translations.ar.title = 'y';
  form.translations.ar.body = '<img src="a">';
  assert.deepEqual(B.blogPublishWarnings(form, ['en', 'ar']), [{ kind: 'noCover' }, { kind: 'imagesNoAlt', locale: 'en', count: 1 }]);
});

test('errors: friendly key, conflict detection and field target', () => {
  const err = (code, params) => Object.assign(new Error('raw'), { code, payload: params ? { params } : undefined });
  assert.equal(B.blogErrorKey(err('BLOG_TITLE_REQUIRED'), () => true), 'BLOG_TITLE_REQUIRED');
  assert.equal(B.blogErrorKey(err('X'), () => false), 'generic');
  assert.equal(B.blogErrorKey(new Error('raw'), () => true), 'generic');
  assert.equal(B.isBlogChanged(err('BLOG_TAG_CHANGED')), true);
  assert.equal(B.isBlogChanged(err('BLOG_TAG_NOT_FOUND')), false);
  assert.equal(B.isBlogAppOff(err('STORE_APP_NOT_ENABLED')), true);
  assert.deepEqual(B.blogErrorTarget(err('BLOG_TITLE_REQUIRED', { locale: 'ar' }), 'en'), { locale: 'ar', field: 'title' });
  assert.deepEqual(B.blogErrorTarget(err('BLOG_PRIMARY_TRANSLATION_REQUIRED'), 'sv'), { locale: 'sv', field: 'title' });
  assert.deepEqual(B.blogErrorTarget(err('BLOG_TEXT_TOO_LONG', { locale: 'en', field: 'meta_desc' }), 'en'), { locale: 'en', field: 'meta_desc' });
  assert.deepEqual(B.blogErrorTarget(err('BLOG_SCHEDULE_INVALID'), 'en'), { locale: null, field: 'schedule' });
  assert.deepEqual(B.blogErrorTarget(err('NOPE'), 'en'), { locale: null, field: null });
  assert.equal(new Set(B.BLOG_ERROR_CODES).size, B.BLOG_ERROR_CODES.length);
  // 33 codes of M184 + 7 author codes of M186.
  assert.equal(B.BLOG_ERROR_CODES.length, 40);
});

test('category tree: order, depth, path, parent choices, sibling moves', () => {
  // A(1) > B(2) > C(3); D(4) root; E(5) under D; orphan F(6) with unknown parent.
  const cats = [cat(3, 2, 0, 'C'), cat(4, null, 1, 'D'), cat(2, 1, 0, 'B'), cat(1, null, 0, 'A'), cat(5, 4, 0, 'E'), cat(6, 99, 2, 'F')];
  const order = B.categoryTreeOrder(cats);
  assert.deepEqual(order.map((c) => c.translations[0].name), ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(order.map((c) => c.depth), [1, 2, 3, 1, 2, 1]);
  assert.equal(B.categoryDepth(cats, U(3)), 3);
  assert.equal(B.categoryHeight(cats, U(1)), 3);
  assert.equal(B.categoryHeight(cats, U(4)), 2);
  assert.deepEqual([...B.categoryDescendants(cats, U(1))].sort(), [U(2), U(3)]);
  assert.equal(B.categoryPathLabel(cats, U(3), 'en', 'en'), 'A › B › C');
  const opts = Object.fromEntries(B.categoryParentOptions(cats, U(4), 'en', 'en').map((o) => [o.label, o.blocked]));
  // D has height 2: may hang under a depth-1 node only.
  assert.equal(opts['A'], null);
  assert.equal(opts['A › B'], 'tooDeep');
  assert.equal(opts['D'], 'self');
  assert.equal(opts['D › E'], 'descendant');
  const fresh = Object.fromEntries(B.categoryParentOptions(cats, null, 'en', 'en').map((o) => [o.label, o.blocked]));
  assert.equal(fresh['A › B'], null);
  assert.equal(fresh['A › B › C'], 'tooDeep');
  assert.deepEqual(B.moveCategoryAmongSiblings(cats, U(4), -1), { parent_id: null, ids: [U(4), U(1)] });
  // The orphan is shown as a root but is not reordered with the real roots.
  assert.equal(B.moveCategoryAmongSiblings(cats, U(1), -1), null);
  assert.equal(B.moveCategoryAmongSiblings(cats, U(3), 1), null);
  // A cycle never hangs or drops rows.
  const cyc = [cat(1, 2, 0, 'X'), cat(2, 1, 0, 'Y')];
  assert.equal(B.categoryTreeOrder(cyc).length, 2);
  assert.ok(B.categoryDepth(cyc, U(1)) >= 1);
  assert.equal(B.categorySelectOptions(cats, 'en', 'en').length, 6);
});

test('settings defaults, clamping and widget toggles', () => {
  assert.deepEqual(B.normalizeBlogSettings(null), B.BLOG_SETTINGS_DEFAULTS);
  const s = B.normalizeBlogSettings({ posts_per_page: 1000, sidebar_recent_count: 0, sidebar_tag_limit: 7.9, sidebar_widgets: ['tags', 'bogus', 'tags', 'search'], title: { en: '  Blog ', 'bad key': 'x', ar: '' }, show_share: 'yes' });
  assert.equal(s.posts_per_page, 48);
  assert.equal(s.sidebar_recent_count, 1);
  assert.equal(s.sidebar_tag_limit, 7);
  assert.deepEqual(s.sidebar_widgets, ['tags', 'search']);
  assert.deepEqual(s.title, { en: 'Blog' });
  assert.equal(s.show_share, true);
  assert.deepEqual(B.normalizeBlogSettings({ sidebar_widgets: [] }).sidebar_widgets, []);
  assert.deepEqual(B.blogSettingsBody(s, { posts_per_page: 6 }).posts_per_page, 6);
  assert.deepEqual(B.toggleWidget(['search', 'tags'], 'recent', true), ['search', 'tags', 'recent']);
  assert.deepEqual(B.toggleWidget(['search', 'tags'], 'search', false), ['tags']);
  assert.deepEqual(B.moveWidget(['search', 'tags'], 'tags', -1), ['tags', 'search']);
  assert.deepEqual(B.moveWidget(['search', 'tags'], 'search', -1), ['search', 'tags']);
});

test('store timezone: round trip, DST gap and overlap, invalid input', () => {
  const tz = 'Europe/Stockholm';
  assert.equal(B.isValidTimeZone(tz), true);
  assert.equal(B.isValidTimeZone('Mars/Base'), false);
  // Winter (UTC+1) and summer (UTC+2).
  assert.equal(B.zonedInputToUtc('2026-01-15T10:30', tz), '2026-01-15T09:30:00.000Z');
  assert.equal(B.zonedInputToUtc('2026-07-15T10:30', tz), '2026-07-15T08:30:00.000Z');
  assert.equal(B.utcToZonedInput('2026-07-15T08:30:00.000Z', tz), '2026-07-15T10:30');
  for (const v of ['2026-03-28T23:59', '2026-10-25T12:00', '2026-12-31T23:59']) {
    assert.equal(B.utcToZonedInput(B.zonedInputToUtc(v, tz), tz), v, v);
  }
  // 2026-03-29 02:30 does not exist in Stockholm: moved forward by the gap.
  const gap = B.zonedInputToUtc('2026-03-29T02:30', tz);
  assert.equal(B.utcToZonedInput(gap, tz), '2026-03-29T03:30');
  // 2026-10-25 02:30 happens twice: first occurrence (UTC+2).
  assert.equal(B.zonedInputToUtc('2026-10-25T02:30', tz), '2026-10-25T00:30:00.000Z');
  assert.equal(B.zonedInputToUtc('2026-02-30T10:00', tz), null);
  assert.equal(B.zonedInputToUtc('nope', tz), null);
  assert.equal(B.utcToZonedInput('', tz), '');
  assert.equal(B.utcToZonedInput('garbage', tz), '');
  assert.equal(B.zonedInputToUtc('2026-06-01T12:00', 'Asia/Tokyo'), '2026-06-01T03:00:00.000Z');
  assert.equal(B.timeZoneDiffers(tz, tz), false);
  assert.equal(B.timeZoneDiffers(tz, 'Asia/Tokyo'), true);
  assert.equal(B.timeZoneDiffers(tz, null), false);
});

test('category and tag dialog bodies send named translations only', () => {
  const form = B.termFormFrom([{ locale: 'en', name: 'News', slug: 'news', description: null }], ['en', 'ar']);
  assert.deepEqual(Object.keys(form), ['en', 'ar']);
  assert.equal(B.termFormHasName(form), true);
  form.ar.slug = 'orphan-slug';
  const body = B.categoryWriteBody(form, U(1), 'stamp');
  assert.deepEqual(body, {
    parent_id: U(1),
    translations: [{ locale: 'en', name: 'News', slug: 'news', description: null, meta_title: null, meta_desc: null }],
    expected_updated_at: 'stamp',
  });
  const tag = B.tagWriteBody(form);
  assert.deepEqual(tag, { translations: [{ locale: 'en', name: 'News', slug: 'news', description: null }] });
  assert.equal(B.termFormHasName(B.termFormFrom([], ['en'])), false);
});

test('related product options from both catalogues', () => {
  const rows = B.relatedProductOptions(
    { data: [{ id: 'p1', status: 'ACTIVE', translations: [{ locale: 'sv', title: 'Kopp' }, { locale: 'en', title: 'Cup' }], images: [{ url: '/a.jpg' }] }, { id: 'p1' }] },
    [{ id: 'c1', translations: [], mockup_images: [], product: { images: [{ url: '/b.jpg' }] } }],
    'en',
    'sv',
  );
  assert.deepEqual(rows.map((r) => [B.productChipValue(r), r.title, r.image_url]), [
    ['product:p1', 'Cup', '/a.jpg'],
    ['custom_product:c1', 'c1', '/b.jpg'],
  ]);
});

test('M184 review: edits typed while a save is in flight survive the rebuild from the stored post', () => {
  const base = B.emptyPostForm(['en', 'sv'], 'en');
  base.translations.en.title = 'Hello';
  base.translations.en.body = '<p>One</p>';
  base.tags = [{ kind: 'new', new_name: 'shoes', locale: 'en' }];
  // The owner kept typing: a longer body, a Swedish title and the author.
  const current = structuredClone(base);
  current.translations.en.body = '<p>One two</p>';
  current.translations.sv.title = 'Hej';
  current.author_name = 'Ann';
  // The stored post: server slug and the created tag id.
  const server = structuredClone(base);
  server.translations.en.slug = 'hello';
  server.translations.en.slugTouched = true;
  server.translations.en.reading_minutes = 2;
  server.translations.sv.is_published = false;
  server.tags = [{ kind: 'existing', id: U(9), translations: [{ locale: 'en', name: 'shoes', slug: 'shoes' }] }];

  const merged = B.mergeEditedDuringSave(server, base, current);
  assert.equal(merged.translations.en.body, '<p>One two</p>');
  assert.equal(merged.translations.en.title, 'Hello');
  assert.equal(merged.translations.en.slug, 'hello');
  assert.equal(merged.translations.en.slugTouched, true);
  assert.equal(merged.translations.en.reading_minutes, 2);
  assert.equal(merged.translations.sv.title, 'Hej');
  assert.equal(merged.translations.sv.is_published, false);
  assert.equal(merged.author_name, 'Ann');
  assert.equal(merged.tags[0].kind, 'existing');

  // Nothing typed meanwhile: the stored post as is.
  assert.deepEqual(B.mergeEditedDuringSave(server, base, structuredClone(base)), server);
});

// ── M186: authors (plans/blog/M186-BLOG-AUTHORS-SCHEMA-DESIGN.md 8.1 / 8.2) ──

test('M186 author normaliser: links in key order, http only kept as given, translations, list meta', () => {
  assert.equal(B.normaliseOwnerAuthor(null), null);
  assert.equal(B.normaliseOwnerAuthor({ name: 'x' }), null);
  const a = B.normaliseOwnerAuthor({
    id: U(1),
    name: 'Anna',
    slug: 'anna',
    avatar_url: '',
    links: { youtube: 'https://youtube.com/@a', website: ' https://anna.se ', unknown: 'https://x', x: '' },
    sort_order: '3',
    post_count: -2,
    public_locales: ['sv', 4, ''],
    updated_at: '2026-12-14T00:00:00.000Z',
    translations: [{ locale: 'ar', name: 'آنا', job_title: '', bio: 'B' }, { name: 'no locale' }],
  });
  assert.equal(a.avatar_url, null);
  assert.deepEqual(Object.keys(a.links), ['website', 'youtube']);
  assert.equal(a.links.website, 'https://anna.se');
  assert.equal(a.sort_order, 3);
  assert.equal(a.post_count, 0);
  assert.deepEqual(a.public_locales, ['sv']);
  assert.deepEqual(a.translations, [{ locale: 'ar', name: 'آنا', job_title: null, bio: 'B' }]);
  const l = B.normaliseOwnerAuthorList({ items: [{ id: U(1), name: 'A' }, {}], total: 120, page: 2, limit: 50 });
  assert.equal(l.items.length, 1);
  assert.deepEqual(l.meta, { total: 120, page: 2, limit: 50, totalPages: 3 });
  assert.equal(B.blogAuthorListQuery({ q: ' an ', limit: 999 }), '?q=an&page=1&limit=200');
  assert.equal(B.blogAuthorListQuery({}), '?page=1&limit=50');
});

test('M186 post normaliser and list items carry the author', () => {
  const p = B.normalizeOwnerPost({ id: 'p', author_id: U(1), author: { id: U(1), name: 'Anna', slug: 'anna', avatar_url: '/uploads/a.webp' }, author_name: 'Old' });
  assert.equal(p.author_id, U(1));
  assert.deepEqual(p.author, { id: U(1), name: 'Anna', slug: 'anna', avatar_url: '/uploads/a.webp' });
  assert.equal(p.author_name, 'Old');
  const none = B.normalizeOwnerPost({ id: 'p', author: {} });
  assert.equal(none.author_id, null);
  assert.equal(none.author, null);
  const l = B.normalizeOwnerPostList({ items: [{ id: 'a', author: { id: U(2), name: 'B' } }, { id: 'b', author: null, author_name: 'Typed' }] });
  assert.deepEqual(l.items[0].author, { id: U(2), name: 'B' });
  assert.equal(l.items[1].author, null);
  assert.equal(l.items[1].author_name, 'Typed');
});

test('M186 list state: author filter (uuid or none) in the URL and as author_id', () => {
  const s = B.parseBlogListState(new URLSearchParams(`author=${U(5).toUpperCase()}`));
  assert.equal(s.author, U(5));
  assert.equal(B.serializeBlogListState(s), `author=${U(5)}`);
  assert.equal(B.blogPostListQuery(s), `?author_id=${U(5)}&page=1&limit=25`);
  assert.equal(B.isBlogListFiltered(s), true);
  const none = B.parseBlogListState(new URLSearchParams('author=none'));
  assert.equal(none.author, B.BLOG_NO_AUTHOR);
  assert.equal(B.blogPostListQuery(none), '?author_id=none&page=1&limit=25');
  assert.equal(B.parseBlogListState(new URLSearchParams('author=anna')).author, '');
});

test('M186 post write body: an author clears the typed name; else the legacy name is kept', () => {
  const locales = ['sv'];
  const form = B.emptyPostForm(locales, 'sv');
  form.translations.sv.title = 'Hej';
  assert.equal(form.author_id, null);
  let body = B.postWriteBody(form, locales);
  assert.equal(body.author_id, null);
  assert.equal(body.author_name, null);
  form.author_name = ' Sara ';
  body = B.postWriteBody(form, locales);
  assert.equal(body.author_id, null);
  assert.equal(body.author_name, 'Sara', 'legacy name untouched while no author is chosen');
  form.author_id = U(7);
  body = B.postWriteBody(form, locales);
  assert.equal(body.author_id, U(7));
  assert.equal(body.author_name, null, 'choosing an author clears the typed name');
  // From a stored post.
  const stored = B.normalizeOwnerPost({ id: 'p', author_id: U(8), author_name: null, translations: [{ locale: 'sv', title: 'T', body: '' }] });
  assert.equal(B.postFormFromOwner(stored, locales, 'sv').author_id, U(8));
});

test('M186 a converted post set back to "no author" sends no typed name', () => {
  const locales = ['sv'];
  const converted = B.normalizeOwnerPost({ id: 'p', author_id: U(9), author_name: 'Anna', translations: [{ locale: 'sv', title: 'T', body: '' }] });
  const form = B.postFormFromOwner(converted, locales, 'sv');
  assert.equal(form.author_name, '', 'the kept fallback name stays out of the form (no legacy notice)');
  form.author_id = null;
  const body = B.postWriteBody(form, locales);
  assert.equal(body.author_id, null);
  assert.equal(body.author_name, null);
  // A legacy post (typed name, no author) keeps its name.
  const legacy = B.normalizeOwnerPost({ id: 'q', author_id: null, author_name: 'Sara', translations: [{ locale: 'sv', title: 'T', body: '' }] });
  assert.equal(B.postFormFromOwner(legacy, locales, 'sv').author_name, 'Sara');
});

test('M186 edits typed during a save keep the chosen author', () => {
  const locales = ['sv'];
  const base = B.emptyPostForm(locales, 'sv');
  const server = B.emptyPostForm(locales, 'sv');
  const current = { ...B.emptyPostForm(locales, 'sv'), author_id: U(3) };
  assert.equal(B.mergeEditedDuringSave(server, base, current).author_id, U(3));
});

test('M186 link normaliser: host paths get https, schemes kept for the API to judge', () => {
  assert.equal(B.normaliseAuthorLink(''), null);
  assert.equal(B.normaliseAuthorLink('   '), null);
  assert.equal(B.normaliseAuthorLink(null), null);
  assert.equal(B.normaliseAuthorLink('instagram.com/x'), 'https://instagram.com/x');
  assert.equal(B.normaliseAuthorLink(' www.anna.se '), 'https://www.anna.se');
  assert.equal(B.normaliseAuthorLink('//linkedin.com/in/a'), 'https://linkedin.com/in/a');
  assert.equal(B.normaliseAuthorLink('anna.se:8080/blog'), 'https://anna.se:8080/blog');
  assert.equal(B.normaliseAuthorLink('https://x.com/anna'), 'https://x.com/anna');
  assert.equal(B.normaliseAuthorLink('http://anna.se'), 'http://anna.se');
  assert.equal(B.normaliseAuthorLink('javascript:alert(1)'), 'javascript:alert(1)', 'left invalid for the API');
  assert.equal(B.normaliseAuthorLink('ftp://files.se'), 'ftp://files.se');
  assert.equal(B.normaliseAuthorLink('@anna'), '@anna', 'not a host: sent as typed');
});

test('M186 author form and write body: full replace, empty links and translations left out', () => {
  const locales = ['sv', 'ar'];
  const empty = B.authorFormFromOwner(null, locales, 'Sara');
  assert.equal(empty.name, 'Sara');
  assert.equal(empty.slugTouched, false);
  assert.deepEqual(Object.keys(empty.links), [...B.BLOG_AUTHOR_LINK_KEYS]);
  assert.deepEqual(Object.keys(empty.translations), locales);
  let body = B.authorWriteBody(empty);
  assert.deepEqual(body, { name: 'Sara', slug: null, avatar_url: null, sort_order: 0, links: {}, translations: [] });

  const stored = B.normaliseOwnerAuthor({
    id: U(1),
    name: 'Anna',
    slug: 'anna',
    avatar_url: '/uploads/content/a.webp',
    links: { instagram: 'https://instagram.com/anna' },
    sort_order: 4,
    updated_at: 'T1',
    translations: [{ locale: 'ar', name: 'آنا', job_title: 'محررة', bio: null }, { locale: 'de', name: null, job_title: 'Gone', bio: null }],
  });
  const form = B.authorFormFromOwner(stored, locales);
  assert.equal(form.slugTouched, true, 'a stored slug is sent back, never re-derived');
  assert.equal(form.sort_order, '4');
  assert.equal(form.links.instagram, 'https://instagram.com/anna');
  assert.equal(form.translations.de.job_title, 'Gone');
  form.links.linkedin = 'linkedin.com/in/anna';
  form.links.x = '  ';
  form.translations.sv.bio = 'Rad 1\r\nRad 2 ';
  form.sort_order = '12000';
  body = B.authorWriteBody(form, 'T1', locales);
  assert.equal(body.expected_updated_at, 'T1');
  assert.equal(body.slug, 'anna');
  assert.equal(body.avatar_url, '/uploads/content/a.webp');
  assert.equal(body.sort_order, 9999);
  assert.deepEqual(body.links, { instagram: 'https://instagram.com/anna', linkedin: 'https://linkedin.com/in/anna' });
  assert.deepEqual(body.translations, [
    { locale: 'sv', name: null, job_title: null, bio: 'Rad 1\nRad 2' },
    { locale: 'ar', name: 'آنا', job_title: 'محررة', bio: null },
  ], 'a locale the store no longer has is dropped');
  form.sort_order = 'abc';
  assert.equal(B.authorWriteBody(form).sort_order, 0);
  form.sort_order = '-5';
  assert.equal(B.authorWriteBody(form).sort_order, 0);
  form.slug = '';
  assert.equal(B.authorWriteBody(form).slug, null, 'cleared slug = derived by the API');
});

test('M186 slug preview, path, display name, job title and name matching', () => {
  assert.equal(B.authorSlugPreview('Anna Berg', 'sv'), 'anna-berg');
  assert.equal(B.authorSlugPreview('Anna Berg', 'sv', 'redaktion'), 'redaktion');
  assert.equal(B.blogAuthorPath('anna-berg'), '/blog/author/anna-berg');
  assert.equal(B.blogAuthorPath('åsa').toLowerCase(), `/blog/author/${encodeURIComponent('åsa')}`.toLowerCase());
  const a = { name: 'Anna', translations: [{ locale: 'ar', name: 'آنا', job_title: 'محررة', bio: null }, { locale: 'sv', name: null, job_title: 'Redaktör', bio: null }] };
  assert.equal(B.authorDisplayName(a, 'ar'), 'آنا');
  assert.equal(B.authorDisplayName(a, 'sv'), 'Anna');
  assert.equal(B.authorJobTitle(a, 'en', 'sv'), 'Redaktör');
  assert.equal(B.authorJobTitle(a, 'ar', 'sv'), 'محررة');
  const list = [{ id: '1', name: 'Bo' }, { id: '2', name: ' anna ' }, { id: '3', name: 'Anna' }];
  assert.equal(B.findAuthorByName(list, 'ANNA', 'sv').id, '2', 'first match in list order');
  assert.equal(B.findAuthorByName(list, '  ', 'sv'), null);
  assert.equal(B.findAuthorByName(list, 'Sara', 'sv'), null);
  assert.equal(B.findAuthorByName([{ id: 'i', name: 'İlker' }], 'ilker', 'tr')?.id, 'i', 'locale-aware lower case (tr)');
});

test('M186 error targets: author dialog fields and the post editor picker', () => {
  const e = (code, params) => Object.assign(new Error(code), { code, payload: { code, params } });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_AUTHOR_LINK_INVALID', { field: 'links.instagram' })), { locale: null, field: 'link-instagram' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_AUTHOR_LINK_INVALID', { field: 'links.myspace' })), { locale: null, field: null });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_AUTHOR_NAME_REQUIRED')), { locale: null, field: 'name' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_AUTHOR_SLUG_TAKEN')), { locale: null, field: 'slug' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_AUTHOR_AVATAR_INVALID')), { locale: null, field: 'avatar' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_TEXT_TOO_LONG', { field: 'bio', locale: 'ar' })), { locale: 'ar', field: 'bio' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_TEXT_TOO_LONG', { field: 'job_title', locale: 'sv' })), { locale: 'sv', field: 'job_title' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_TEXT_TOO_LONG', { field: 'locale_name', locale: 'ar' })), { locale: 'ar', field: 'locale_name' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_TEXT_TOO_LONG', { field: 'name' })), { locale: null, field: 'name' });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_LOCALE_INVALID', { locale: 'xx' })), { locale: 'xx', field: null });
  assert.deepEqual(B.blogAuthorErrorTarget(e('BLOG_AUTHOR_LIMIT')), { locale: null, field: null });
  assert.equal(B.blogAuthorFieldId('link-x'), 'blog-author-link-x');
  assert.equal(B.blogAuthorFieldId('bio', 'ar'), 'blog-author-bio-ar');
  assert.deepEqual(B.blogErrorTarget(e('BLOG_AUTHOR_NOT_FOUND'), 'sv'), { locale: null, field: 'author' });
  assert.equal(B.isBlogChanged(e('BLOG_AUTHOR_CHANGED')), true);
  for (const code of ['BLOG_AUTHOR_NOT_FOUND', 'BLOG_AUTHOR_CHANGED', 'BLOG_AUTHOR_NAME_REQUIRED', 'BLOG_AUTHOR_SLUG_TAKEN', 'BLOG_AUTHOR_LINK_INVALID', 'BLOG_AUTHOR_AVATAR_INVALID', 'BLOG_AUTHOR_LIMIT']) {
    assert.ok(B.BLOG_ERROR_CODES.includes(code), code);
  }
  assert.deepEqual([...B.BLOG_AUTHOR_LINK_KEYS], ['website', 'instagram', 'linkedin', 'x', 'facebook', 'tiktok', 'youtube']);
});
