// Pure helpers of the media library dialog (M179).
// Run: node --experimental-strip-types --test src/lib/mediaLibrary.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  altSuggestion, buildListQuery, collectLocalItems, configEnabledFrom, contentTypeOfUrl, folderOfKey,
  gridNavIndex, imageSourcesOfHtml, isLowRes, isPickableKey, mapApiItem, mergeItems, normalizeSearch,
  parseListResponse, resolveInitialTab, selectionFull, selectionReducer, toPicked, toUploadedImage, uploadKeyOf,
  CONFIG_RETRY_AFTER_MS, EDITOR_PICK_MAX, configHostsFrom, createMediaConfigStore, isLibraryOffResponse,
  resolvePickMax, shouldOpenLibrary, uploadOutcome,
} from './mediaLibrary.ts';

const API = 'https://api.example.test';
const item = (key, extra = {}) => ({ key, url: key, width: null, height: null, name: '', ...extra });

test('uploadKeyOf: relative and own-host absolute forms give the same key', () => {
  const key = '/uploads/products/a.webp';
  assert.equal(uploadKeyOf(key, API), key);
  assert.equal(uploadKeyOf(`${API}${key}`, API), key);
  assert.equal(uploadKeyOf(`http://api.example.test${key}`, API), key);
  assert.equal(uploadKeyOf(`https://API.example.test${key}?v=1#x`, API), key);
  assert.equal(uploadKeyOf('uploads/products/a.webp', API), key);
  assert.equal(uploadKeyOf(`  ${key}?w=10 `, API), key);
  assert.equal(uploadKeyOf(`${API}${key}`, `${API}/`), key);
});

test('uploadKeyOf: a foreign host, another path or a non-URL gives null', () => {
  assert.equal(uploadKeyOf('https://old.example.org/wp-content/uploads/2023/05/x.jpg', API), null);
  assert.equal(uploadKeyOf('https://old.example.org/uploads/products/x.jpg', API), null);
  assert.equal(uploadKeyOf('//api.example.test/uploads/products/x.jpg', API), null);
  assert.equal(uploadKeyOf('/wp-content/uploads/2023/05/x.jpg', API), null);
  assert.equal(uploadKeyOf('/uploads/x.jpg', API), null);
  assert.equal(uploadKeyOf('/uploads/products/../secret.jpg', API), null);
  assert.equal(uploadKeyOf('/uploads/products/', API), null);
  assert.equal(uploadKeyOf('data:image/png;base64,AAAA', API), null);
  assert.equal(uploadKeyOf('blob:https://api.example.test/1', API), null);
  assert.equal(uploadKeyOf('', API), null);
  assert.equal(uploadKeyOf(null, API), null);
  assert.equal(uploadKeyOf(undefined, API), null);
  // An own-host URL cannot be recognised without a valid origin.
  assert.equal(uploadKeyOf(`${API}/uploads/products/a.webp`, ''), null);
});

test('isPickableKey: allowlisted folder and raster extension only', () => {
  for (const folder of ['products', 'custom-products', 'custom-fields', 'content', 'imports', 'page-blocks', 'store-hero', 'creator-categories']) {
    for (const ext of ['webp', 'png', 'jpg', 'jpeg', 'JPG']) assert.ok(isPickableKey(`/uploads/${folder}/a.${ext}`), `${folder}.${ext}`);
  }
  assert.equal(isPickableKey('/uploads/video-posters/a.webp'), false);
  assert.equal(isPickableKey('/uploads/products/a.mp4'), false);
  assert.equal(isPickableKey('/uploads/content/a.mp4'), false);
  assert.equal(isPickableKey('/uploads/products/a.svg'), false);
  assert.equal(isPickableKey('/uploads/products/a.pdf'), false);
  assert.equal(isPickableKey('/uploads/products/a'), false);
  for (const folder of ['avatars', 'logos', 'favicons', 'page-seo', 'general', 'template-imports/store-1', 'customer-uploads']) {
    assert.equal(isPickableKey(`/uploads/${folder}/a.webp`), false, folder);
  }
  assert.equal(isPickableKey('/uploads/products/sub/a.webp'), false);
  assert.equal(isPickableKey('https://old.example.org/uploads/products/a.webp'), false);
  assert.equal(isPickableKey(null), false);
  assert.equal(isPickableKey(uploadKeyOf('https://old.example.org/uploads/products/a.webp', API)), false);
  assert.equal(folderOfKey('/uploads/template-imports/s1/a.png'), 'template-imports/s1');
});

test('imageSourcesOfHtml reads every img src', () => {
  const html = '<p>x<img class="a" src="/uploads/content/a.webp" alt=""><img src=\'/uploads/content/b.png?x=1&amp;y=2\'/><img data-src="/no.png" alt="x"><img src=/uploads/content/c.jpg></p>';
  assert.deepEqual(imageSourcesOfHtml(html), ['/uploads/content/a.webp', '/uploads/content/b.png?x=1&y=2', '/uploads/content/c.jpg']);
  assert.deepEqual(imageSourcesOfHtml(''), []);
  assert.deepEqual(imageSourcesOfHtml(null), []);
});

test('collectLocalItems: gallery, variants, option values and descriptions, filtered and deduped by key', () => {
  const items = collectLocalItems({
    images: [
      { url: `${API}/uploads/products/g1.webp` },
      { url: '/uploads/products/g2.webp' },
      { url: 'https://old.example.org/wp-content/uploads/2023/05/x.jpg' },
    ],
    variants: [
      { image_url: '/uploads/products/g1.webp' },
      { image_url: `${API}/uploads/products/v1.png` },
      { image_url: undefined },
      {},
    ],
    options: [
      { name: 'Color', values: ['Red', 'Blue'], imageMap: { Red: `${API}/uploads/products/o1.jpg`, Blue: '/uploads/products/g2.webp' } },
      { name: 'Card', meta: { deep: { image: '/uploads/custom-fields/card.webp' } } },
    ],
    descriptions: [
      '<p><img src="/uploads/content/d1.webp"></p><video poster="/uploads/video-posters/p.webp" src="/uploads/content/v.mp4"></video>',
      '<img src="/uploads/video-posters/p2.webp"><img src="/uploads/content/clip.mp4">',
      null,
    ],
  }, API);
  assert.deepEqual(items.map((i) => i.key), [
    '/uploads/products/g1.webp',
    '/uploads/products/g2.webp',
    '/uploads/products/v1.png',
    '/uploads/products/o1.jpg',
    '/uploads/custom-fields/card.webp',
    '/uploads/content/d1.webp',
  ]);
  assert.deepEqual(items[0].origins, ['gallery', 'variant']);
  assert.deepEqual(items[1].origins, ['gallery', 'option']);
  assert.deepEqual(items[5].origins, ['description']);
  for (const i of items) {
    assert.equal(i.url, i.key);
    assert.equal(i.name, '');
    assert.equal(i.width, null);
  }
  assert.deepEqual(collectLocalItems({}, API), []);
});

test('mergeItems dedupes by key, keeps the first place and fills missing facts', () => {
  const a = [item('/uploads/products/a.webp', { origins: ['gallery'] }), item('/uploads/products/b.webp', { name: 'b.png' })];
  const b = [
    item('/uploads/products/c.webp'),
    item('/uploads/products/a.webp', { width: 800, height: 600, name: 'photo.png', id: 'row-1', products: [{ id: 'p1', title: 'Mug' }], productCount: 1 }),
    item('/uploads/products/b.webp', { name: 'other.png', width: 10, height: 20 }),
  ];
  const merged = mergeItems(a, b);
  assert.deepEqual(merged.map((i) => i.key), ['/uploads/products/a.webp', '/uploads/products/b.webp', '/uploads/products/c.webp']);
  assert.equal(merged[0].width, 800);
  assert.equal(merged[0].height, 600);
  assert.equal(merged[0].name, 'photo.png');
  assert.equal(merged[0].id, 'row-1');
  assert.deepEqual(merged[0].origins, ['gallery']);
  assert.deepEqual(merged[0].products, [{ id: 'p1', title: 'Mug' }]);
  assert.equal(merged[1].name, 'b.png');
  assert.equal(merged[1].width, 10);
  // Inputs are not mutated.
  assert.equal(a[0].width, null);
  assert.deepEqual(mergeItems(), []);
});

test('selection: single replaces', () => {
  const single = { multiple: false };
  let s = selectionReducer([], { type: 'toggle', key: 'a' }, single);
  assert.deepEqual(s, ['a']);
  s = selectionReducer(s, { type: 'toggle', key: 'b' }, single);
  assert.deepEqual(s, ['b']);
  s = selectionReducer(s, { type: 'toggle', key: 'b' }, single);
  assert.deepEqual(s, ['b']);
  assert.deepEqual(selectionReducer(s, { type: 'add', keys: ['x', 'y'] }, single), ['y']);
  assert.deepEqual(selectionReducer(s, { type: 'clear' }, single), []);
  assert.equal(selectionFull(['a'], { multiple: false, max: 1 }), false);
});

test('selection: multiple toggles, keeps click order and stops at max', () => {
  const multi = { multiple: true, max: 3 };
  let s = [];
  for (const key of ['c', 'a', 'b']) s = selectionReducer(s, { type: 'toggle', key }, multi);
  assert.deepEqual(s, ['c', 'a', 'b']);
  assert.equal(selectionFull(s, multi), true);
  // Past max nothing is added.
  assert.deepEqual(selectionReducer(s, { type: 'toggle', key: 'd' }, multi), ['c', 'a', 'b']);
  // A selected one can still be removed, and the order of the rest stays.
  s = selectionReducer(s, { type: 'toggle', key: 'a' }, multi);
  assert.deepEqual(s, ['c', 'b']);
  s = selectionReducer(s, { type: 'toggle', key: 'a' }, multi);
  assert.deepEqual(s, ['c', 'b', 'a']);
  // Uploads join the selection up to max, without duplicates.
  assert.deepEqual(selectionReducer(['c'], { type: 'add', keys: ['c', 'x', 'y', 'z'] }, multi), ['c', 'x', 'y']);
  // No max: unlimited.
  assert.equal(selectionFull(['a', 'b', 'c', 'd'], { multiple: true }), false);
  assert.deepEqual(selectionReducer(['a'], { type: 'toggle', key: 'b' }, { multiple: true }), ['a', 'b']);
  // The input is never mutated.
  const frozen = Object.freeze(['a']);
  assert.deepEqual(selectionReducer(frozen, { type: 'toggle', key: 'b' }, multi), ['a', 'b']);
});

test('buildListQuery leaves defaults out and bounds the values', () => {
  assert.equal(buildListQuery(), 'limit=40');
  assert.equal(buildListQuery({ q: ' a ', source: 'all', sort: 'newest' }), 'limit=40');
  assert.equal(buildListQuery({ q: ' mug ', source: 'imports', sort: 'oldest', cursor: 'abc', limit: 20 }), 'q=mug&source=imports&sort=oldest&cursor=abc&limit=20');
  assert.equal(buildListQuery({ limit: 500 }), 'limit=100');
  assert.equal(buildListQuery({ limit: 0 }), 'limit=1');
  assert.equal(normalizeSearch('x'.repeat(200)).length, 80);
  assert.equal(normalizeSearch(' a'), '');
  assert.equal(normalizeSearch(null), '');
  assert.equal(new URLSearchParams(buildListQuery({ q: '50% _off&x' })).get('q'), '50% _off&x');
});

test('mapApiItem / parseListResponse read the API fields and drop what may not be offered', () => {
  const row = {
    id: 'row-1', url: '/uploads/imports/a.webp', kind: 'image', content_type: 'image/webp', width: 1200, height: 800,
    size: 1234, name: 'a.jpg', folder: 'imports', source: 'imports', created_at: '2026-11-20T10:00:00.000Z',
    products: [{ id: 'p1', title: 'Mug' }, { id: 'p2', title: 'Cup' }], product_count: 5,
  };
  assert.deepEqual(mapApiItem(row, API), {
    key: '/uploads/imports/a.webp', url: '/uploads/imports/a.webp', width: 1200, height: 800, name: 'a.jpg', id: 'row-1',
    folder: 'imports', source: 'imports', createdAt: '2026-11-20T10:00:00.000Z',
    products: [{ id: 'p1', title: 'Mug' }, { id: 'p2', title: 'Cup' }], productCount: 5,
  });
  const page = parseListResponse({
    data: {
      items: [
        row,
        { id: 'row-2', url: '/uploads/video-posters/p.webp' },
        { id: 'row-3', url: '/uploads/products/v.mp4' },
        { id: 'row-4', url: '/uploads/products/legacy.png', width: null, height: null, name: '' },
        null,
      ],
      next_cursor: 'next',
    },
  }, API);
  assert.deepEqual(page.items.map((i) => i.id), ['row-1', 'row-4']);
  assert.equal(page.items[1].name, '');
  assert.equal(page.items[1].width, null);
  assert.equal(page.nextCursor, 'next');
  assert.deepEqual(parseListResponse({ data: { items: [], next_cursor: null } }, API), { items: [], nextCursor: null });
  assert.deepEqual(parseListResponse(null, API), { items: [], nextCursor: null });
});

test('configEnabledFrom: only an explicit true of a 2xx answer enables the library', () => {
  assert.equal(configEnabledFrom(200, { data: { enabled: true } }), true);
  assert.equal(configEnabledFrom(200, { enabled: true }), true);
  assert.equal(configEnabledFrom(200, { data: { enabled: false } }), false);
  assert.equal(configEnabledFrom(200, { data: { enabled: 'true' } }), false);
  assert.equal(configEnabledFrom(200, { data: {} }), false);
  assert.equal(configEnabledFrom(200, null), false);
  assert.equal(configEnabledFrom(404, { data: { enabled: true } }), false);
  assert.equal(configEnabledFrom(403, { code: 'MEDIA_LIBRARY_OFF' }), false);
  assert.equal(configEnabledFrom(500, null), false);
});

test('toUploadedImage returns an absolute URL in the useImageUpload shape', () => {
  const a = toUploadedImage({ url: '/uploads/products/a.webp' }, API);
  assert.equal(a.url, `${API}/uploads/products/a.webp`);
  assert.equal(a.file_type, 'image/webp');
  assert.equal(a.file_size, 0);
  assert.match(a.id, /^img-/);
  const b = toUploadedImage({ url: `${API}/uploads/products/a.webp` }, `${API}/`);
  assert.equal(b.url, a.url);
  assert.notEqual(a.id, b.id);
  assert.equal(toUploadedImage({ url: '/uploads/products/b.JPG' }, API).file_type, 'image/jpeg');
  assert.equal(contentTypeOfUrl('/uploads/products/b.png?x=1'), 'image/png');
  assert.deepEqual(toPicked(item('/uploads/products/a.webp', { width: 5, height: 6, name: 'n.png', id: 'x' })), {
    url: '/uploads/products/a.webp', width: 5, height: 6, name: 'n.png',
  });
});

test('an item with an empty or generated name yields no alt suggestion', () => {
  assert.equal(altSuggestion(''), '');
  assert.equal(altSuggestion(null), '');
  assert.equal(altSuggestion(undefined), '');
  assert.equal(altSuggestion('   '), '');
  assert.equal(altSuggestion('3f2b8c1e-9a4d-4e7b-8c1d-2f6a9b0c4d5e.webp'), '');
  assert.equal(altSuggestion('3f2b8c1e9a4d4e7b8c1d2f6a9b0c4d5e.webp'), '');
  assert.equal(altSuggestion('1733400000000.jpg'), '');
  assert.equal(altSuggestion('red_ceramic-mug.JPG'), 'red ceramic mug');
  assert.equal(altSuggestion('Summer photo.png'), 'Summer photo');
});

test('isLowRes needs both sides and looks at the long edge', () => {
  assert.equal(isLowRes({ width: 599, height: 300 }), true);
  assert.equal(isLowRes({ width: 300, height: 600 }), false);
  assert.equal(isLowRes({ width: null, height: 100 }), false);
  assert.equal(isLowRes({ width: 100, height: null }), false);
});

test('resolveInitialTab: the default, or the next non-empty tab', () => {
  const facts = (hasScope, localCount, allCount) => ({ hasScope, localCount, allCount });
  assert.equal(resolveInitialTab('product', facts(true, 3, null)), 'product');
  assert.equal(resolveInitialTab('product', facts(true, 0, null)), 'all');
  assert.equal(resolveInitialTab('product', facts(true, 0, 12)), 'all');
  assert.equal(resolveInitialTab('product', facts(true, 0, 0)), 'upload');
  assert.equal(resolveInitialTab('product', facts(false, 0, 5)), 'all');
  assert.equal(resolveInitialTab('all', facts(true, 3, null)), 'all');
  assert.equal(resolveInitialTab('all', facts(true, 3, 0)), 'upload');
  assert.equal(resolveInitialTab('upload', facts(true, 3, 9)), 'upload');
  assert.equal(resolveInitialTab(undefined, facts(true, 3, 9)), 'upload');
});

test('gridNavIndex: arrows follow the reading direction', () => {
  // 10 tiles, 4 columns.
  assert.equal(gridNavIndex('ArrowRight', 0, 10, 4, false), 1);
  assert.equal(gridNavIndex('ArrowLeft', 0, 10, 4, false), 0);
  assert.equal(gridNavIndex('ArrowLeft', 0, 10, 4, true), 1);
  assert.equal(gridNavIndex('ArrowRight', 1, 10, 4, true), 0);
  assert.equal(gridNavIndex('ArrowRight', 9, 10, 4, false), 9);
  assert.equal(gridNavIndex('ArrowDown', 1, 10, 4, false), 5);
  assert.equal(gridNavIndex('ArrowDown', 7, 10, 4, false), 7);
  assert.equal(gridNavIndex('ArrowDown', 1, 10, 4, true), 5);
  assert.equal(gridNavIndex('ArrowUp', 5, 10, 4, false), 1);
  assert.equal(gridNavIndex('ArrowUp', 2, 10, 4, false), 2);
  assert.equal(gridNavIndex('Home', 7, 10, 4, false), 0);
  assert.equal(gridNavIndex('End', 2, 10, 4, true), 9);
  assert.equal(gridNavIndex('a', 2, 10, 4, false), null);
  assert.equal(gridNavIndex('Home', 0, 0, 4, false), null);
});

// ── Review fixes (M179 phase A) ─────────────────────────────────────────────

test('uploadKeyOf: every own host of a list gives the same key as the relative form', () => {
  const key = '/uploads/products/a.webp';
  // The second host is known to the API only (API_PUBLIC_ORIGINS); the
  // dashboard gets it from `upload_hosts` of GET /media/config.
  const origins = [API, 'old-api.example.test', 'localhost:3001', 'https://media.example.test/'];
  assert.equal(uploadKeyOf(`https://old-api.example.test${key}`, API), null);
  assert.equal(uploadKeyOf(`https://old-api.example.test${key}`, origins), key);
  assert.equal(uploadKeyOf(`http://OLD-API.example.test${key}?v=2`, origins), key);
  assert.equal(uploadKeyOf(`http://localhost:3001${key}`, origins), key);
  assert.equal(uploadKeyOf(`https://media.example.test${key}`, origins), key);
  assert.equal(uploadKeyOf(`${API}${key}`, origins), key);
  assert.equal(uploadKeyOf(key, origins), key);
  // Still closed for anything not in the list, and for another port.
  assert.equal(uploadKeyOf(`https://evil.example.org${key}`, origins), null);
  assert.equal(uploadKeyOf(`http://localhost:4000${key}`, origins), null);
  assert.equal(uploadKeyOf(`https://old-api.example.test${key}`, []), null);
  assert.equal(uploadKeyOf(`https://old-api.example.test${key}`, ['', '  ']), null);
});

test('a legacy absolute row of a second own host is the same file in the form, the listing and a pick', () => {
  const origins = [API, 'old-api.example.test'];
  const legacy = 'https://old-api.example.test/uploads/products/a.webp';
  const local = collectLocalItems({ images: [{ url: legacy }] }, origins);
  assert.deepEqual(local.map((i) => [i.key, i.origins]), [['/uploads/products/a.webp', ['gallery']]]);
  // With one host only (the defect) the row was not seen at all.
  assert.deepEqual(collectLocalItems({ images: [{ url: legacy }] }, API), []);
  const listed = mapApiItem({ id: 'r1', url: legacy }, origins);
  assert.equal(listed.key, '/uploads/products/a.webp');
  // A pick is handed to the form on the API origin of this build.
  assert.equal(toUploadedImage({ url: legacy }, API, origins).url, `${API}/uploads/products/a.webp`);
  assert.equal(toUploadedImage({ url: legacy }, API).url, legacy);
});

test('configHostsFrom reads upload_hosts of a 2xx answer only', () => {
  const body = { data: { enabled: true, upload_hosts: ['api.example.test', 'OLD-api.example.test', 'api.example.test', 7, ''] } };
  assert.deepEqual(configHostsFrom(200, body), ['api.example.test', 'old-api.example.test']);
  assert.deepEqual(configHostsFrom(200, { data: { enabled: true } }), []);
  assert.deepEqual(configHostsFrom(200, { data: { upload_hosts: 'api.example.test' } }), []);
  assert.deepEqual(configHostsFrom(403, body), []);
  assert.deepEqual(configHostsFrom(200, null), []);
});

test('isLibraryOffResponse: a 403 of the listing means the library is off', () => {
  assert.equal(isLibraryOffResponse(403, { code: 'MEDIA_LIBRARY_OFF', message: 'x' }), true);
  assert.equal(isLibraryOffResponse(403, { error: { code: 'MEDIA_LIBRARY_OFF' } }), true);
  assert.equal(isLibraryOffResponse(403, null), true);
  assert.equal(isLibraryOffResponse(403, { code: 'SOMETHING_ELSE' }), false);
  assert.equal(isLibraryOffResponse(500, { code: 'MEDIA_LIBRARY_OFF' }), false);
  assert.equal(isLibraryOffResponse(401, null), false);
  assert.equal(isLibraryOffResponse(200, {}), false);
});

test('resolvePickMax: the editor folder is capped at 10 by default, the caller can set its own', () => {
  assert.equal(EDITOR_PICK_MAX, 10);
  assert.equal(resolvePickMax(undefined, 'content'), 10);
  assert.equal(resolvePickMax(20, 'products'), 20);
  assert.equal(resolvePickMax(3, 'content'), 3);
  assert.equal(resolvePickMax(undefined, 'products'), undefined);
  assert.equal(resolvePickMax(0, 'content'), 10);
  // With the default, the 11th tile of an editor pick is refused.
  const options = { multiple: true, max: resolvePickMax(undefined, 'content') };
  let selected = [];
  for (let i = 0; i < 60; i += 1) selected = selectionReducer(selected, { type: 'toggle', key: `/uploads/content/${i}.webp` }, options);
  assert.equal(selected.length, 10);
});

test('shouldOpenLibrary: only a known "on" with a host opens the dialog; unknown never waits', () => {
  assert.equal(shouldOpenLibrary(true, true), true);
  assert.equal(shouldOpenLibrary(true, false), false);
  assert.equal(shouldOpenLibrary(true, null), false);
  assert.equal(shouldOpenLibrary(false, true), false);
});

test('uploadOutcome decides from the selection at the END of the upload', () => {
  const options = { multiple: true, max: 20 };
  const up = ['/uploads/products/up.webp'];
  // Nothing else chosen: the upload is the pick.
  assert.deepEqual(uploadOutcome([], up, 0, options), { kind: 'finish', keys: up });
  // Two tiles were clicked while the file uploaded: they are kept, the dialog stays open.
  const during = ['/uploads/products/a.webp', '/uploads/products/b.webp'];
  assert.deepEqual(uploadOutcome(during, up, 0, options), { kind: 'select', selected: [...during, ...up] });
  // A tile selected before the upload was deselected during it: it is not brought back.
  assert.deepEqual(uploadOutcome(['/uploads/products/b.webp'], up, 0, options), {
    kind: 'select', selected: ['/uploads/products/b.webp', ...up],
  });
  // A failed file keeps the dialog open even with nothing selected.
  assert.deepEqual(uploadOutcome([], up, 1, options), { kind: 'select', selected: up });
  assert.deepEqual(uploadOutcome([], [], 1, options), { kind: 'select', selected: [] });
  // Single pick: the upload is the pick.
  assert.deepEqual(uploadOutcome(['/uploads/products/a.webp'], up, 0, { multiple: false }), { kind: 'finish', keys: up });
  // The cap still holds when the upload joins a full selection.
  const full = Array.from({ length: 20 }, (_, i) => `/uploads/products/${i}.webp`);
  assert.equal(uploadOutcome(full, up, 0, options).selected.length, 20);
});

const jwt = (sub) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;

test('config store: one request per account, answer and hosts cached', async () => {
  let calls = 0;
  const store = createMediaConfigStore(async () => {
    calls += 1;
    return { status: 200, json: { data: { enabled: true, upload_hosts: ['old-api.example.test'] } } };
  });
  const token = jwt('user-1');
  assert.equal(store.peek(token), null);
  assert.deepEqual(store.hosts(token), []);
  const [a, b] = await Promise.all([store.get(token), store.get(token)]);
  assert.deepEqual([a, b], [true, true]);
  assert.equal(calls, 1);
  assert.equal(store.peek(token), true);
  assert.deepEqual(store.hosts(token), ['old-api.example.test']);
  // A refreshed token of the same account reuses the answer; another account does not.
  assert.equal(store.peek(`${jwt('user-1')}`), true);
  assert.equal(store.peek(jwt('user-2')), null);
  assert.equal(await store.get(null), false);
  assert.equal(calls, 1);
});

test('config store: markOff turns a known "on" into "off" and tells the subscribers', async () => {
  let calls = 0;
  const store = createMediaConfigStore(async () => {
    calls += 1;
    return { status: 200, json: { data: { enabled: true } } };
  });
  const token = jwt('user-1');
  let notified = 0;
  const unsubscribe = store.subscribe(() => { notified += 1; });
  assert.equal(await store.get(token), true);
  assert.equal(notified, 1);
  // GET /media answered 403 MEDIA_LIBRARY_OFF.
  store.markOff(token);
  assert.equal(notified, 2);
  assert.equal(store.peek(token), false);
  assert.equal(await store.get(token), false);
  // A known answer: no new request, and no second notification for the same fact.
  assert.equal(calls, 1);
  store.markOff(token);
  assert.equal(notified, 2);
  unsubscribe();
  store.reset();
  assert.equal(notified, 2);
  assert.equal(store.peek(token), null);
});

test('config store: markOff during the first request wins over a late "on"', async () => {
  let release;
  const store = createMediaConfigStore(() => new Promise((resolve) => {
    release = () => resolve({ status: 200, json: { data: { enabled: true } } });
  }));
  const token = jwt('user-1');
  const first = store.get(token);
  store.markOff(token);
  release();
  assert.equal(await first, false);
  assert.equal(store.peek(token), false);
});

test('config store: a failed request is "off" and asked again after the retry time', async () => {
  let calls = 0;
  let time = 1000;
  const store = createMediaConfigStore(async () => {
    calls += 1;
    if (calls === 1) throw new Error('network');
    if (calls === 2) return { status: 503, json: null };
    return { status: 200, json: { data: { enabled: true } } };
  }, () => time);
  const token = jwt('user-1');
  assert.equal(await store.get(token), false);
  assert.equal(await store.get(token), false);
  assert.equal(calls, 1);
  time += CONFIG_RETRY_AFTER_MS;
  assert.equal(await store.get(token), false);
  assert.equal(calls, 2);
  time += CONFIG_RETRY_AFTER_MS;
  assert.equal(await store.get(token), true);
  assert.equal(calls, 3);
  // A real answer is kept.
  time += CONFIG_RETRY_AFTER_MS * 10;
  assert.equal(await store.get(token), true);
  assert.equal(calls, 3);
});
