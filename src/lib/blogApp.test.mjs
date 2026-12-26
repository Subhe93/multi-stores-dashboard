// M184: the `blog` store app in the dashboard: registry entry and its mirror
// of the shared list, the app card icon, the menu entry gated by the app,
// the five routes and the API base.
// Run: node --experimental-strip-types --test src/lib/blogApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';
import { BLOG_APP_KEY, BLOG_API_BASE, BLOG_HREF } from './blog.ts';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const exists = (rel) => existsSync(fileURLToPath(new URL(rel, import.meta.url)));

test('blog is a registered app for any store type, with its own page', () => {
  assert.equal(BLOG_APP_KEY, 'blog');
  assert.ok(isStoreAppKey('blog'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('blog'));
  assert.equal(STORE_APP_KEYS.indexOf('blog'), STORE_APP_KEYS.indexOf('catalog_quote') + 1);
  assert.equal(STORE_APPS.blog.key, 'blog');
  assert.equal(STORE_APPS.blog.requiresIndependent, false);
  assert.deepEqual(STORE_APPS.blog.dependsOn, []);
  assert.equal(STORE_APP_HREFS.blog, BLOG_HREF);
  assert.equal(BLOG_HREF, '/creator/blog');
  assert.equal(BLOG_API_BASE, '/stores/my/blog');
});

const SHARED_REGISTRY = '../../../multi-stores-shared/src/constants/store-apps.ts';

test('the registry mirrors the shared source of truth', { skip: !exists(SHARED_REGISTRY) }, () => {
  const shared = read(SHARED_REGISTRY);
  const keys = /export const STORE_APP_KEYS = \[([\s\S]*?)\] as const;/.exec(shared);
  assert.ok(keys);
  assert.deepEqual([...keys[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]), [...STORE_APP_KEYS]);
  const block = /\n {2}blog: \{([\s\S]*?)\n {2}\},/.exec(shared);
  assert.ok(block, 'shared blog definition found');
  assert.match(block[1], /requires_independent: false/);
  assert.match(block[1], /depends_on: \[\]/);
});

test('the app card has an icon and the menu shows the blog only with the app', () => {
  assert.match(read('../app/creator/apps/page.tsx'), /\n\s+blog: Newspaper,/);
  const layout = read('../app/creator/layout.tsx');
  assert.match(layout, /const blogVisible = blogNavVisible\(apps\);/);
  assert.match(layout, /\.\.\.\(blogVisible\s*\?/);
  for (const href of ["href: '/creator/blog'", "href: '/creator/blog/categories'", "href: '/creator/blog/tags'"]) assert.ok(layout.includes(href), href);
});

test('the five routes exist and sit behind the app gate', () => {
  for (const route of ['blog/page.tsx', 'blog/new/page.tsx', 'blog/[id]/page.tsx', 'blog/categories/page.tsx', 'blog/tags/page.tsx']) {
    const rel = `../app/creator/${route}`;
    assert.ok(exists(rel), route);
    assert.match(read(rel), /BlogAppGate/, route);
  }
});

test('only the blog screens call the blog API', () => {
  const api = read('./blog.api.ts');
  assert.ok(api.includes('BLOG_API_BASE'));
  assert.ok(!/fetch\(/.test(read('./blog.ts')), 'blog.ts stays pure');
});
