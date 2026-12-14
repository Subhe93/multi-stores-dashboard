// Builder preview sample of the blog templates (M185, plans/blog/
// M185-BLOG-TEMPLATES-DESIGN.md 3.6).
// Run: node --experimental-strip-types --test src/lib/previewBlogSample.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  BLOG_SAMPLE_MAX_PRODUCTS,
  blogBodyEmbedIds,
  blogPreviewSampleKey,
  blogSampleProductIds,
  loadPreviewBlogSample,
} from './previewBlogSample.ts';
import { buildPreviewUpdateMessage } from './previewSampleProduct.ts';

const S = '/storefront/my-store/blog';
const uuid = (n) => `${String(n).padStart(8, '0')}-aaaa-4bbb-8ccc-${String(n).padStart(12, '0')}`;
const UUID_A = 'AAAAAAAA-1111-4222-8333-444444444444';

const card = (slug, extra = {}) => ({ id: `id-${slug}`, slug, title: slug, excerpt: '', cover: null, ...extra });
const list = (items, extra = {}) => ({
  blog: { title: 'Blog' },
  locale: 'sv',
  sticky: [],
  items,
  page: 1,
  total: items.length,
  total_pages: 1,
  category: null,
  tag: null,
  search: null,
  ...extra,
});
const SIDEBAR = { widgets: ['recent'], recent: [], categories: null, tags: null };
const CATEGORIES = [
  { id: 'c0', slug: 'empty-root', name: 'Empty', parent_id: null, depth: 1, post_count: 0 },
  { id: 'c1', slug: 'child', name: 'Child', parent_id: 'c2', depth: 2, post_count: 4 },
  { id: 'c2', slug: 'news', name: 'News', parent_id: null, depth: 1, post_count: 2 },
];

/** Fake `api()`: answers from a route table, records every endpoint, throws on unknown routes. */
function fakeFetcher(routes) {
  const calls = [];
  const fetcher = async (endpoint) => {
    calls.push(endpoint);
    if (!(endpoint in routes)) throw Object.assign(new Error(`404 ${endpoint}`), { status: 404 });
    const value = routes[endpoint];
    if (value instanceof Error) throw value;
    return typeof value === 'function' ? value() : value;
  };
  return { fetcher, calls };
}

test('sample key: store, type and locale', () => {
  assert.equal(blogPreviewSampleKey('s', 'BLOG_POST_TEMPLATE', 'sv'), 's\nBLOG_POST_TEMPLATE\nsv');
});

test('non-blog page types and missing inputs read nothing', async () => {
  const { fetcher, calls } = fakeFetcher({});
  for (const type of ['HOME', 'PRODUCT_TEMPLATE', '', null, undefined]) {
    assert.equal(await loadPreviewBlogSample(fetcher, 'my-store', type, 'sv'), null);
  }
  assert.equal(await loadPreviewBlogSample(fetcher, '', 'BLOG_INDEX_TEMPLATE', 'sv'), null);
  assert.equal(await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_INDEX_TEMPLATE', ''), null);
  assert.deepEqual(calls, []);
});

test('index: sticky list, categories and sidebar in the builder locale', async () => {
  const l = list([card('a')], { sticky: [card('s')] });
  const { fetcher, calls } = fakeFetcher({
    [`${S}/posts?locale=sv&sticky=1`]: l,
    [`${S}/categories?locale=sv`]: CATEGORIES,
    [`${S}/sidebar?locale=sv`]: SIDEBAR,
  });
  const sample = await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_INDEX_TEMPLATE', 'sv');
  assert.deepEqual(sample, { kind: 'listing', mode: 'index', list: l, categories: CATEGORIES, sidebar: SIDEBAR });
  assert.deepEqual(calls.sort(), [`${S}/categories?locale=sv`, `${S}/posts?locale=sv&sticky=1`, `${S}/sidebar?locale=sv`]);
});

test('index: no post -> empty; list failure -> null; sidebar / categories failures are optional', async () => {
  const empty = fakeFetcher({ [`${S}/posts?locale=sv&sticky=1`]: list([]), [`${S}/categories?locale=sv`]: [], [`${S}/sidebar?locale=sv`]: SIDEBAR });
  assert.deepEqual(await loadPreviewBlogSample(empty.fetcher, 'my-store', 'BLOG_INDEX_TEMPLATE', 'sv'), { kind: 'empty' });
  const failed = fakeFetcher({ [`${S}/posts?locale=sv&sticky=1`]: new Error('500') });
  assert.equal(await loadPreviewBlogSample(failed.fetcher, 'my-store', 'BLOG_INDEX_TEMPLATE', 'sv'), null);
  const malformed = fakeFetcher({ [`${S}/posts?locale=sv&sticky=1`]: { nope: true } });
  assert.equal(await loadPreviewBlogSample(malformed.fetcher, 'my-store', 'BLOG_INDEX_TEMPLATE', 'sv'), null);
  const l = list([card('a')]);
  const partial = fakeFetcher({ [`${S}/posts?locale=sv&sticky=1`]: l });
  assert.deepEqual(await loadPreviewBlogSample(partial.fetcher, 'my-store', 'BLOG_INDEX_TEMPLATE', 'sv'), {
    kind: 'listing',
    mode: 'index',
    list: l,
    categories: [],
    sidebar: null,
  });
});

test('category: the first depth-1 category with posts, else the first with posts, else the index', async () => {
  const l = list([card('a')], { category: { slug: 'news' } });
  const routes = {
    [`${S}/categories?locale=sv`]: CATEGORIES,
    [`${S}/posts?locale=sv&category=news`]: l,
    [`${S}/sidebar?locale=sv`]: SIDEBAR,
  };
  const { fetcher } = fakeFetcher(routes);
  assert.deepEqual(await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_CATEGORY_TEMPLATE', 'sv'), {
    kind: 'listing',
    mode: 'category',
    list: l,
    categories: CATEGORIES,
    sidebar: SIDEBAR,
  });
  // No depth-1 category with posts: the first one with posts.
  const deep = [CATEGORIES[0], CATEGORIES[1]];
  const second = fakeFetcher({ ...routes, [`${S}/categories?locale=sv`]: deep, [`${S}/posts?locale=sv&category=child`]: l });
  assert.equal((await loadPreviewBlogSample(second.fetcher, 'my-store', 'BLOG_CATEGORY_TEMPLATE', 'sv')).mode, 'category');
  assert.ok(second.calls.includes(`${S}/posts?locale=sv&category=child`));
  // No category with posts: the index sample.
  const idx = list([card('a')]);
  const none = fakeFetcher({ ...routes, [`${S}/categories?locale=sv`]: [CATEGORIES[0]], [`${S}/posts?locale=sv&sticky=1`]: idx });
  assert.deepEqual(await loadPreviewBlogSample(none.fetcher, 'my-store', 'BLOG_CATEGORY_TEMPLATE', 'sv'), {
    kind: 'listing',
    mode: 'index',
    list: idx,
    categories: [CATEGORIES[0]],
    sidebar: SIDEBAR,
  });
  // The categories read is needed here.
  const failed = fakeFetcher({ [`${S}/categories?locale=sv`]: new Error('500') });
  assert.equal(await loadPreviewBlogSample(failed.fetcher, 'my-store', 'BLOG_CATEGORY_TEMPLATE', 'sv'), null);
  // Slugs are query-encoded.
  const odd = fakeFetcher({
    [`${S}/categories?locale=sv`]: [{ ...CATEGORIES[2], slug: 'kläder & mer' }],
    [`${S}/posts?locale=sv&category=kl%C3%A4der+%26+mer`]: l,
  });
  assert.equal((await loadPreviewBlogSample(odd.fetcher, 'my-store', 'BLOG_CATEGORY_TEMPLATE', 'sv')).mode, 'category');
});

test('tag: the first tag of the newest post; no tag -> the index; no post -> empty', async () => {
  const post = { ...card('hello'), tags: [{ slug: 'summer', name: 'Summer' }], body_html: '<p>x</p>', products: [] };
  const tagList = list([card('hello')], { tag: { slug: 'summer' } });
  const routes = {
    [`${S}/posts?locale=sv&limit=1`]: list([card('hello')]),
    [`${S}/posts/hello?locale=sv`]: post,
    [`${S}/posts?locale=sv&tag=summer`]: tagList,
    [`${S}/categories?locale=sv`]: CATEGORIES,
    [`${S}/sidebar?locale=sv`]: SIDEBAR,
  };
  const { fetcher } = fakeFetcher(routes);
  assert.deepEqual(await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_TAG_TEMPLATE', 'sv'), {
    kind: 'listing',
    mode: 'tag',
    list: tagList,
    categories: CATEGORIES,
    sidebar: SIDEBAR,
  });
  const idx = list([card('hello')]);
  const noTag = fakeFetcher({ ...routes, [`${S}/posts/hello?locale=sv`]: { ...post, tags: [] }, [`${S}/posts?locale=sv&sticky=1`]: idx });
  assert.equal((await loadPreviewBlogSample(noTag.fetcher, 'my-store', 'BLOG_TAG_TEMPLATE', 'sv')).mode, 'index');
  const empty = fakeFetcher({ [`${S}/posts?locale=sv&limit=1`]: list([]) });
  assert.deepEqual(await loadPreviewBlogSample(empty.fetcher, 'my-store', 'BLOG_TAG_TEMPLATE', 'sv'), { kind: 'empty' });
  const failed = fakeFetcher({ ...routes, [`${S}/posts/hello?locale=sv`]: new Error('500') });
  assert.equal(await loadPreviewBlogSample(failed.fetcher, 'my-store', 'BLOG_TAG_TEMPLATE', 'sv'), null);
});

test('M186 author: the first post\'s author; else the first card with one; else the index; no post -> empty', async () => {
  const anna = { id: 'a1', slug: 'anna-berg', name: 'Anna Berg' };
  const post = { ...card('hello'), author: anna, tags: [], body_html: '', products: [] };
  const authorList = list([card('hello', { author: { slug: 'anna-berg', name: 'Anna Berg' } })], { author: { ...anna, links: [] } });
  const routes = {
    [`${S}/posts?locale=sv&limit=1`]: list([card('hello')]),
    [`${S}/posts/hello?locale=sv`]: post,
    [`${S}/posts?locale=sv&author=anna-berg`]: authorList,
    [`${S}/categories?locale=sv`]: CATEGORIES,
    [`${S}/sidebar?locale=sv`]: SIDEBAR,
  };
  const { fetcher } = fakeFetcher(routes);
  assert.deepEqual(await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv'), {
    kind: 'listing',
    mode: 'author',
    list: authorList,
    categories: CATEGORIES,
    sidebar: SIDEBAR,
  });
  // The first post has only a typed name (no slug): scan the newest cards.
  const fromCards = fakeFetcher({
    ...routes,
    [`${S}/posts/hello?locale=sv`]: { ...post, author: null, author_name: 'Typed' },
    [`${S}/posts?locale=sv&limit=12`]: list([card('hello', { author: { slug: null, name: 'Typed' } }), card('two', { author: { slug: 'sara', name: 'Sara' } })]),
    [`${S}/posts?locale=sv&author=sara`]: list([card('two')], { author: { slug: 'sara' } }),
  });
  const viaCards = await loadPreviewBlogSample(fromCards.fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv');
  assert.equal(viaCards.mode, 'author');
  assert.ok(fromCards.calls.includes(`${S}/posts?locale=sv&author=sara`));
  // No author anywhere: the index sample.
  const idx = list([card('hello')]);
  const none = fakeFetcher({
    ...routes,
    [`${S}/posts/hello?locale=sv`]: { ...post, author: null },
    [`${S}/posts?locale=sv&limit=12`]: list([card('hello', { author: null })]),
    [`${S}/posts?locale=sv&sticky=1`]: idx,
  });
  assert.equal((await loadPreviewBlogSample(none.fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv')).mode, 'index');
  // No post in the locale -> empty; failures -> null.
  const empty = fakeFetcher({ [`${S}/posts?locale=sv&limit=1`]: list([]) });
  assert.deepEqual(await loadPreviewBlogSample(empty.fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv'), { kind: 'empty' });
  const failedPost = fakeFetcher({ ...routes, [`${S}/posts/hello?locale=sv`]: new Error('500') });
  assert.equal(await loadPreviewBlogSample(failedPost.fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv'), null);
  const failedList = fakeFetcher({ ...routes, [`${S}/posts?locale=sv&author=anna-berg`]: new Error('404') });
  assert.equal(await loadPreviewBlogSample(failedList.fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv'), null);
  const failedCards = fakeFetcher({ ...routes, [`${S}/posts/hello?locale=sv`]: { ...post, author: null } });
  assert.equal(await loadPreviewBlogSample(failedCards.fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv'), null);
  // Author slugs are query-encoded.
  const odd = fakeFetcher({
    ...routes,
    [`${S}/posts/hello?locale=sv`]: { ...post, author: { slug: 'åsa lind' } },
    [`${S}/posts?locale=sv&author=%C3%A5sa+lind`]: authorList,
  });
  assert.equal((await loadPreviewBlogSample(odd.fetcher, 'my-store', 'BLOG_AUTHOR_TEMPLATE', 'sv')).mode, 'author');
});

test('embed ids: mirrors the web body regex, lower-case, deduplicated, document order', () => {
  const embed = (id, label = 'P') => `<figure class="ms-product-embed"><a href="product:${id}">${label}</a></figure>`;
  const html = `<p>a</p>${embed(UUID_A)}<p>b</p>${embed(uuid(2))}${embed(UUID_A.toLowerCase())}<figure class="other"><a href="product:${uuid(3)}">x</a></figure>`;
  assert.deepEqual(blogBodyEmbedIds(html), [UUID_A.toLowerCase(), uuid(2)]);
  assert.deepEqual(blogBodyEmbedIds(null), []);
  assert.deepEqual(blogBodyEmbedIds(''), []);
});

test('product ids: embeds first, then related products and custom products, at most 12', () => {
  const embed = (id) => `<figure class="ms-product-embed"><a href="product:${id}">P</a></figure>`;
  const post = {
    body_html: `${embed(uuid(1))}${embed(uuid(2))}`,
    products: [
      { kind: 'product', id: uuid(2) },
      { kind: 'custom_product', id: uuid(9) },
      { kind: 'product', id: uuid(3).toUpperCase() },
      { kind: 'product' },
    ],
  };
  assert.deepEqual(blogSampleProductIds(post), [uuid(1), uuid(2), uuid(9), uuid(3)]);
  const many = { body_html: '', products: Array.from({ length: 20 }, (_, i) => ({ kind: 'product', id: uuid(i + 1) })) };
  assert.equal(BLOG_SAMPLE_MAX_PRODUCTS, 12);
  assert.equal(blogSampleProductIds(many).length, 12);
  assert.deepEqual(blogSampleProductIds({}), []);
});

test('post: the newest post with its sidebar and product rows via sitemap data + product detail', async () => {
  const embed = (id) => `<figure class="ms-product-embed"><a href="product:${id}">P</a></figure>`;
  const post = {
    ...card('hello'),
    body_html: `<h2>Intro</h2>${embed(uuid(1))}`,
    tags: [],
    products: [
      { kind: 'product', id: uuid(2) },
      { kind: 'product', id: uuid(3) },
      { kind: 'product', id: uuid(4) },
      { kind: 'product', id: uuid(5) },
    ],
  };
  const P = '/storefront/my-store/products';
  const routes = {
    [`${S}/posts?locale=sv&limit=1`]: list([card('hello')]),
    [`${S}/posts/hello?locale=sv`]: post,
    [`${S}/sidebar?locale=sv`]: SIDEBAR,
    '/storefront/my-store/sitemap-data': {
      products: [
        { id: uuid(1), slug: 'mug-en', slugs: { en: 'mug-en', sv: 'mugg' } },
        { id: uuid(2), slug: 'cap', slugs: { en: 'cap' } },
        { id: uuid(3), slug: 'broken', slugs: {} },
        { id: uuid(4), slug: 'other', slugs: {} },
        // uuid(5) is not public: no sitemap entry, skipped.
      ],
    },
    [`${P}/mugg?locale=sv`]: { id: uuid(1), slug: 'mugg', price: 299 },
    [`${P}/cap?locale=sv`]: { id: uuid(2).toUpperCase(), slug: 'cap', price: 99 },
    [`${P}/broken?locale=sv`]: new Error('500'),
    // Another row answering for the slug is never adopted.
    [`${P}/other?locale=sv`]: { id: uuid(8), slug: 'other' },
  };
  const { fetcher, calls } = fakeFetcher(routes);
  const sample = await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_POST_TEMPLATE', 'sv');
  assert.equal(sample.kind, 'post');
  assert.equal(sample.post, post);
  assert.equal(sample.sidebar, SIDEBAR);
  assert.deepEqual(Object.keys(sample.products), [uuid(1), uuid(2)]);
  assert.equal(sample.products[uuid(1)].price, 299);
  assert.ok(!calls.some((c) => c.includes(uuid(5))));
  // No products wanted: no sitemap read, no `products` key.
  const plain = fakeFetcher({ ...routes, [`${S}/posts/hello?locale=sv`]: { ...post, body_html: '<p>x</p>', products: [] } });
  const noProducts = await loadPreviewBlogSample(plain.fetcher, 'my-store', 'BLOG_POST_TEMPLATE', 'sv');
  assert.deepEqual(Object.keys(noProducts).sort(), ['kind', 'post', 'sidebar']);
  assert.ok(!plain.calls.includes('/storefront/my-store/sitemap-data'));
  // Sitemap failure keeps the post without products.
  const noMap = fakeFetcher({ ...routes, '/storefront/my-store/sitemap-data': new Error('500') });
  const kept = await loadPreviewBlogSample(noMap.fetcher, 'my-store', 'BLOG_POST_TEMPLATE', 'sv');
  assert.equal(kept.kind, 'post');
  assert.equal('products' in kept, false);
  // No post in the locale -> empty; a failing post read -> null.
  const empty = fakeFetcher({ [`${S}/posts?locale=sv&limit=1`]: list([]) });
  assert.deepEqual(await loadPreviewBlogSample(empty.fetcher, 'my-store', 'BLOG_POST_TEMPLATE', 'sv'), { kind: 'empty' });
  const failed = fakeFetcher({ [`${S}/posts?locale=sv&limit=1`]: list([card('hello')]), [`${S}/posts/hello?locale=sv`]: new Error('404') });
  assert.equal(await loadPreviewBlogSample(failed.fetcher, 'my-store', 'BLOG_POST_TEMPLATE', 'sv'), null);
});

test('store and post slugs are path-encoded', async () => {
  const { fetcher, calls } = fakeFetcher({
    '/storefront/st%C3%B6re/blog/posts?locale=ar&limit=1': list([card('مرحبا')]),
    [`/storefront/st%C3%B6re/blog/posts/${encodeURIComponent('مرحبا')}?locale=ar`]: { ...card('مرحبا'), body_html: '', products: [] },
  });
  const sample = await loadPreviewBlogSample(fetcher, 'störe', 'BLOG_POST_TEMPLATE', 'ar');
  assert.equal(sample.kind, 'post');
  assert.ok(calls.includes('/storefront/st%C3%B6re/blog/sidebar?locale=ar'));
});

test('never throws, even when the fetcher throws synchronously', async () => {
  const fetcher = () => {
    throw new Error('boom');
  };
  for (const type of ['BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE']) {
    assert.equal(await loadPreviewBlogSample(fetcher, 'my-store', type, 'sv'), null, type);
  }
});

test('the update message carries blog + blogKey only when a sample is loaded', () => {
  const base = { themeKey: 'minimal', customizations: {}, sections: [], locale: 'sv', primaryLocale: 'sv' };
  const none = buildPreviewUpdateMessage(base);
  assert.equal('blog' in none, false);
  assert.equal('blogKey' in none, false);
  assert.equal('blog' in buildPreviewUpdateMessage({ ...base, blog: null, blogKey: 'k\n1' }), false);
  assert.equal('blog' in buildPreviewUpdateMessage({ ...base, blog: { kind: 'empty' }, blogKey: null }), false);
  const sample = { kind: 'empty' };
  const msg = buildPreviewUpdateMessage({ ...base, blog: sample, blogKey: 's\nBLOG_INDEX_TEMPLATE\nsv\n1' });
  assert.equal(msg.blog, sample);
  assert.equal(msg.blogKey, 's\nBLOG_INDEX_TEMPLATE\nsv\n1');
  assert.equal(msg.type, 'UPDATE_SECTIONS');
});

test('LivePreview loads the sample for blog templates, keyed by store + type + locale + load counter', () => {
  const src = readFileSync(new URL('../components/builder/LivePreview.tsx', import.meta.url), 'utf8');
  assert.match(src, /isBlogTemplateType\(pageType\)/);
  assert.match(src, /blogPreviewSampleKey\(storeSlug, blogType, storeLocale\)/);
  assert.match(src, /`\$\{blogCurrent\.key\}\\n\$\{blogCurrent\.loadId\}`/);
  assert.match(src, /blog: blogSample,\s*blogKey,/);
});

// ── Parity with the web ───────────────────────────────────────────────────

test('embed regex equals the web body.ts', (t) => {
  const url = new URL('../../../multi-stores-web/src/lib/blog/body.ts', import.meta.url);
  if (!existsSync(url)) return t.skip('multi-stores-web checkout not found');
  const web = readFileSync(url, 'utf8').match(/const EMBED_RE =\s*(\/.*\/g);/);
  const own = readFileSync(new URL('./previewBlogSample.ts', import.meta.url), 'utf8').match(/const EMBED_RE =\s*(\/.*\/g);/);
  assert.ok(web && own);
  assert.equal(own[1], web[1]);
});

/** The fixture objects, whatever the container shape (array or keyed object). */
function fixtureObjects(json) {
  const values = Array.isArray(json) ? json : Object.values(json);
  return values.filter((v) => v && typeof v === 'object' && typeof v.kind === 'string');
}

test('sample shape per kind equals the web fixture (blogPreviewSample.json)', async (t) => {
  const url = new URL('../../../multi-stores-web/src/lib/blog/__fixtures__/blogPreviewSample.json', import.meta.url);
  if (!existsSync(url)) return t.skip('web fixture not found');
  const fixtures = fixtureObjects(JSON.parse(readFileSync(url, 'utf8')));
  assert.ok(fixtures.length > 0);
  // Own loader output per kind, from a fake store with posts, a category,
  // a tag and two embedded products.
  const embed = `<figure class="ms-product-embed"><a href="product:${uuid(1)}">P</a></figure>`;
  const post = { ...card('hello'), tags: [{ slug: 'summer', name: 'S' }], body_html: embed, products: [{ kind: 'product', id: uuid(2) }] };
  const routes = {
    [`${S}/posts?locale=sv&sticky=1`]: list([card('hello')]),
    [`${S}/posts?locale=sv&limit=1`]: list([card('hello')]),
    [`${S}/posts?locale=sv&category=news`]: list([card('hello')], { category: { slug: 'news' } }),
    [`${S}/posts/hello?locale=sv`]: post,
    [`${S}/categories?locale=sv`]: CATEGORIES,
    [`${S}/sidebar?locale=sv`]: SIDEBAR,
    '/storefront/my-store/sitemap-data': { products: [{ id: uuid(1), slug: 'a', slugs: {} }, { id: uuid(2), slug: 'b', slugs: {} }] },
    '/storefront/my-store/products/a?locale=sv': { id: uuid(1) },
    '/storefront/my-store/products/b?locale=sv': { id: uuid(2) },
  };
  const { fetcher } = fakeFetcher(routes);
  const own = {
    listing: await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_CATEGORY_TEMPLATE', 'sv'),
    post: await loadPreviewBlogSample(fetcher, 'my-store', 'BLOG_POST_TEMPLATE', 'sv'),
    empty: { kind: 'empty' },
  };
  const emptyStore = fakeFetcher({ [`${S}/posts?locale=sv&sticky=1`]: list([]) });
  assert.deepEqual(await loadPreviewBlogSample(emptyStore.fetcher, 'my-store', 'BLOG_INDEX_TEMPLATE', 'sv'), own.empty);
  for (const fixture of fixtures) {
    const mine = own[fixture.kind];
    assert.ok(mine, `unknown fixture kind ${fixture.kind}`);
    // `products` is optional on a post sample (absent when none loaded).
    const keys = (o) => Object.keys(o).filter((k) => k !== 'products').sort();
    assert.deepEqual(keys(mine), keys(fixture), fixture.kind);
    if (fixture.kind === 'listing') assert.ok(['index', 'category', 'tag', 'author'].includes(fixture.mode));
    // M186: an author listing carries `list.author` with the slug the loader reads.
    if (fixture.kind === 'listing' && fixture.mode === 'author') assert.equal(typeof fixture.list?.author?.slug, 'string');
    if (fixture.kind === 'post' && fixture.post && 'author' in fixture.post && fixture.post.author) {
      assert.equal(typeof fixture.post.author.slug, 'string', 'post author entity has a slug');
    }
    if (fixture.kind === 'post' && fixture.products) {
      assert.ok(mine.products, 'own post sample has products');
      for (const id of Object.keys(fixture.products)) assert.equal(id, id.toLowerCase(), 'fixture keys are lower-case ids');
    }
  }
});
