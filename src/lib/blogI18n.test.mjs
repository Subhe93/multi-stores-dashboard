// M184: blog strings in all six dashboard locales, a friendly sentence for
// every blog error code, the same ICU arguments everywhere, and every static
// key the blog screens ask for present in en.
// Run: node --experimental-strip-types --test src/lib/blogI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { BLOG_ERROR_CODES, BLOG_STATUSES, BLOG_WIDGETS } from './blog.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const path = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const read = (rel) => readFileSync(path(rel), 'utf8').replace(/\r\n/g, '\n');
const cache = new Map();
const messages = (locale) => {
  if (!cache.has(locale)) cache.set(locale, JSON.parse(read(`../i18n/messages/${locale}.json`)));
  return cache.get(locale);
};
const get = (obj, p) => p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function leaves(node, prefix = '') {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node ?? {}).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}
// An argument is `{name}` or `{name, ...}`; plural branch texts such as
// `=0 {No post}` are not arguments (M186 deleteConfirm).
const args = (text) => [...text.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]).sort();
const filled = (v) => typeof v === 'string' && v.trim().length > 0;

const SINGLE_KEYS = [
  ...BLOG_ERROR_CODES.map((c) => `errors.${c}`),
  'nav.blog',
  'nav.blogCategories',
  'nav.blogTags',
  'nav.blogAuthors',
  'creator.apps.items.blog.name',
  'creator.apps.items.blog.description',
  ...['tabBlog', 'blogSearch', 'blogEmpty', 'blogLoadFailed', 'blogNoTranslation', 'blogHint'].map((k) => `components.linkDialog.${k}`),
  ...['button', 'dialogTitle', 'hint', 'remove', 'missing', 'badge'].map((k) => `components.productEmbed.${k}`),
  // M185: blog builder templates.
  ...['BLOG_INDEX_TEMPLATE', 'BLOG_POST_TEMPLATE', 'BLOG_CATEGORY_TEMPLATE', 'BLOG_TAG_TEMPLATE', 'BLOG_AUTHOR_TEMPLATE'].map((k) => `builder.pageType.${k}`),
  ...['reset', 'resetConfirmTitle', 'resetConfirmBody', 'resetDone', 'notCreated'].map((k) => `builder.blogTemplate.${k}`),
  'creator.storePages.blogTemplates',
  'creator.storePages.blogTemplatesDesc',
  'errors.BLOG_APP_DISABLED',
  'errors.BLOG_TEMPLATE_USE_ENSURE',
  'errors.PAGE_UNPUBLISH_NOT_SUPPORTED',
];
const allPaths = () => [...leaves(messages('en').blog, 'blog'), ...SINGLE_KEYS];

test('the blog namespace has the same keys in all six locales, none empty', () => {
  const reference = leaves(messages('en').blog).sort();
  assert.ok(reference.length > 150, `only ${reference.length} keys`);
  for (const locale of UI_LOCALES) assert.deepEqual(leaves(messages(locale).blog).sort(), reference, locale);
  for (const locale of UI_LOCALES) for (const p of allPaths()) assert.ok(filled(get(messages(locale), p)), `${locale}: ${p}`);
});

test('translations are not copies of English (spot check of the long strings)', () => {
  const en = messages('en');
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const long = allPaths().filter((p) => get(en, p).length > 25);
    const same = long.filter((p) => get(messages(locale), p) === get(en, p));
    assert.ok(same.length <= 2, `${locale}: ${same.join(', ')}`);
  }
});

test('every message has the same ICU arguments in every locale', () => {
  const en = messages('en');
  for (const p of allPaths()) {
    const wanted = args(get(en, p));
    for (const locale of UI_LOCALES) assert.deepEqual(args(get(messages(locale), p)), wanted, `${locale}: ${p}`);
  }
});

test('status and widget labels exist', () => {
  for (const s of BLOG_STATUSES) assert.ok(filled(get(messages('en'), `blog.status.${s}`)), s);
  // BlogSettingsCard maps each widget to `widget<Name>`.
  for (const locale of UI_LOCALES) {
    for (const w of BLOG_WIDGETS) assert.ok(filled(get(messages(locale), `blog.settings.widget${w[0].toUpperCase()}${w.slice(1)}`)), `${locale}: ${w}`);
  }
});

/** Source files of the blog screens and the editor parts the blog added. */
function sources() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) out.push(full);
    }
  };
  walk(path('../components/blog'));
  walk(path('../app/creator/blog'));
  out.push(path('../components/common/rte/ProductEmbedDialog.tsx'));
  return out;
}

test('every static key the blog screens use exists in en', () => {
  const en = messages('en');
  const missing = [];
  let checked = 0;
  for (const file of sources()) {
    const src = readFileSync(file, 'utf8');
    // Translator variable -> namespace, updated in source order.
    const ns = new Map();
    const re = /const (\w+) = useTranslations\(\s*(?:'([\w.]*)')?\s*\)|\b(\w+)(?:\.rich|\.markup)?\(\s*'([\w.]+)'/g;
    for (const m of src.matchAll(re)) {
      if (m[1]) {
        ns.set(m[1], m[2] ?? '');
        continue;
      }
      const prefix = ns.get(m[3]);
      if (prefix === undefined) continue;
      const key = prefix ? `${prefix}.${m[4]}` : m[4];
      checked += 1;
      if (!filled(get(en, key))) missing.push(`${file.split(/[\\/]/).slice(-2).join('/')}: ${key}`);
    }
  }
  assert.ok(checked > 100, `only ${checked} keys found`);
  assert.deepEqual(missing, []);
});

test('M185: the blog design card keys exist in all six locales', () => {
  const keys = ['title', 'hint', 'index', 'indexDesc', 'post', 'postDesc', 'category', 'categoryDesc', 'tag', 'tagDesc', 'author', 'authorDesc', 'edit', 'opening'];
  for (const locale of UI_LOCALES) {
    for (const k of keys) assert.ok(filled(get(messages(locale), `blog.design.${k}`)), `${locale}: blog.design.${k}`);
  }
  // The card reads its row texts through variables: the names it uses exist.
  const card = read('../components/blog/BlogDesignCard.tsx');
  for (const m of card.matchAll(/name: '(\w+)', desc: '(\w+)'/g)) {
    assert.ok(keys.includes(m[1]) && keys.includes(m[2]), m[0]);
  }
});
