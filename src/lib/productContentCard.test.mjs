// M180: every state of the product form's "Page content" card, and the pure
// builder rules of a product's content page.
// Run: node --experimental-strip-types --test src/lib/productContentCard.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  NO_CONTENT_MESSAGE,
  contentCardShown,
  contentCardState,
  contentCardVisible,
  contentMessageFor,
  contentPageGone,
  normalizeContentPage,
  normalizeContentStatus,
  statusAfterDelete,
  statusAfterUnpublish,
} from './productContentCard.ts';
import {
  PRODUCT_CONTENT_CARD_ANCHOR,
  contentBuilderHref,
  contentPageBackHref,
  contentPageTitle,
  isProductContentPage,
  isProductContentSlot,
  presetFitsProductContent,
  readContentPageProduct,
} from './productContentBuilder.ts';
import { loadPreviewProductBySlug, loadPreviewSampleProduct } from './previewSampleProduct.ts';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

const draftPage = { id: 'page-1', status: 'DRAFT', published_at: null, section_count: 3 };
const livePage = { id: 'page-1', status: 'PUBLISHED', published_at: '2026-12-05T10:00:00.000Z', section_count: 3 };
const status = (over = {}) => ({ app_enabled: true, template_published: true, page: null, ...over });
const edit = (over = {}) => ({ mode: 'edit', appEnabledHint: true, loading: false, failed: false, status: null, ...over });
const NONE = { open: false, unpublish: false, remove: false };

test('create mode: a hint with the app on, nothing with the app off', () => {
  const on = contentCardState({ mode: 'create', appEnabledHint: true, loading: false, failed: false, status: null });
  assert.equal(on.kind, 'create');
  assert.deepEqual(on.actions, NONE);
  const off = contentCardState({ mode: 'create', appEnabledHint: false, loading: false, failed: false, status: null });
  assert.equal(off.kind, 'hidden');
  // A status can never unlock anything before the product exists.
  assert.equal(contentCardState({ mode: 'create', appEnabledHint: true, loading: false, failed: false, status: status({ page: livePage }) }).kind, 'create');
});

test('loading shows only where the card will be visible (app on)', () => {
  assert.equal(contentCardState(edit({ loading: true })).kind, 'loading');
  assert.equal(contentCardState(edit({ loading: true, appEnabledHint: false })).kind, 'hidden');
  // No answer yet and nothing in flight (no token): still not "no content".
  assert.equal(contentCardState(edit()).kind, 'loading');
});

test('a failed read is an error with the app on and is never "no content"', () => {
  const failed = contentCardState(edit({ failed: true }));
  assert.equal(failed.kind, 'error');
  assert.deepEqual(failed.actions, NONE);
  assert.equal(failed.page, null);
  // A store that does not use the feature never sees an error box for it.
  assert.equal(contentCardState(edit({ failed: true, appEnabledHint: false })).kind, 'hidden');
});

test('app off and no content: hidden, whatever the hint says', () => {
  for (const hint of [true, false]) {
    const s = contentCardState(edit({ appEnabledHint: hint, status: status({ app_enabled: false }) }));
    assert.equal(s.kind, 'hidden');
    assert.equal(contentCardVisible(s), false);
    assert.deepEqual(s.actions, NONE);
  }
});

test('app off with content: only take down / delete, never open', () => {
  const live = contentCardState(edit({ appEnabledHint: false, status: status({ app_enabled: false, page: livePage }) }));
  assert.equal(live.kind, 'app-off');
  assert.deepEqual(live.actions, { open: false, unpublish: true, remove: true });
  assert.equal(live.page.id, 'page-1');
  assert.equal(live.needsTemplate, false);
  const draft = contentCardState(edit({ appEnabledHint: false, status: status({ app_enabled: false, page: draftPage }) }));
  assert.equal(draft.kind, 'app-off');
  assert.deepEqual(draft.actions, { open: false, unpublish: false, remove: true });
  // No template notice on top of the app notice.
  assert.equal(contentCardState(edit({ status: status({ app_enabled: false, template_published: false, page: draftPage }) })).needsTemplate, false);
});

test('app on: none, draft and published', () => {
  const none = contentCardState(edit({ status: status() }));
  assert.equal(none.kind, 'none');
  assert.deepEqual(none.actions, { open: true, unpublish: false, remove: false });
  assert.equal(none.needsTemplate, false);
  const draft = contentCardState(edit({ status: status({ page: draftPage }) }));
  assert.equal(draft.kind, 'draft');
  assert.deepEqual(draft.actions, { open: true, unpublish: false, remove: true });
  const live = contentCardState(edit({ status: status({ page: livePage }) }));
  assert.equal(live.kind, 'published');
  assert.deepEqual(live.actions, { open: true, unpublish: true, remove: true });
  // The status answer wins over a stale "app off" hint.
  assert.equal(contentCardState(edit({ appEnabledHint: false, status: status({ page: livePage }) })).kind, 'published');
  // A loaded status wins over a later failed flag as well.
  assert.equal(contentCardState(edit({ failed: true, status: status() })).kind, 'none');
});

test('no published product template: the hint is added, the actions stay', () => {
  const none = contentCardState(edit({ status: status({ template_published: false }) }));
  assert.equal(none.kind, 'none');
  assert.equal(none.needsTemplate, true);
  assert.equal(none.actions.open, true);
  const live = contentCardState(edit({ status: status({ template_published: false, page: livePage }) }));
  assert.equal(live.kind, 'published');
  assert.equal(live.needsTemplate, true);
  assert.deepEqual(live.actions, { open: true, unpublish: true, remove: true });
});

test('every state but hidden is visible', () => {
  for (const kind of ['create', 'loading', 'error', 'app-off', 'none', 'draft', 'published']) {
    assert.equal(contentCardVisible({ kind }), true, kind);
  }
  assert.equal(contentCardVisible({ kind: 'hidden' }), false);
});

test('normalizeContentStatus: a malformed answer is null, never "no content"', () => {
  assert.deepEqual(normalizeContentStatus({ app_enabled: true, template_published: false, page: null }), {
    app_enabled: true,
    template_published: false,
    page: null,
  });
  assert.deepEqual(normalizeContentStatus({ app_enabled: false, template_published: true, page: { ...livePage, extra: 1 } }), {
    app_enabled: false,
    template_published: true,
    page: livePage,
  });
  for (const bad of [null, undefined, 'x', [], {}, { app_enabled: true }, { app_enabled: 'yes', template_published: true, page: null }]) {
    assert.equal(normalizeContentStatus(bad), null);
  }
  // A page that is present but unreadable fails the whole answer.
  assert.equal(normalizeContentStatus({ app_enabled: true, template_published: true, page: { status: 'DRAFT' } }), null);
  assert.equal(normalizeContentStatus({ app_enabled: true, template_published: true, page: 'page-1' }), null);
});

test('normalizeContentPage: status, date and count are made safe', () => {
  assert.deepEqual(normalizeContentPage({ id: 'p', status: 'ARCHIVED', published_at: '', section_count: '4' }), {
    id: 'p',
    status: 'DRAFT',
    published_at: null,
    section_count: 4,
  });
  assert.equal(normalizeContentPage({ id: 'p', section_count: -2 }).section_count, 0);
  assert.equal(normalizeContentPage({ id: 'p', section_count: 'many' }).section_count, 0);
  assert.equal(normalizeContentPage({ id: '' }), null);
  assert.equal(normalizeContentPage(null), null);
});

test('after unpublish the page is a draft; after delete it is gone', () => {
  const before = status({ page: livePage });
  const answered = statusAfterUnpublish(before, { id: 'page-1', status: 'DRAFT', published_at: null, section_count: 5 });
  assert.deepEqual(answered.page, { id: 'page-1', status: 'DRAFT', published_at: null, section_count: 5 });
  // No usable answer, or an answer for another page: derived locally.
  for (const summary of [null, { id: 'other', status: 'PUBLISHED', published_at: 'x', section_count: 9 }]) {
    assert.deepEqual(statusAfterUnpublish(before, summary).page, { ...livePage, status: 'DRAFT', published_at: null });
  }
  assert.equal(contentCardState(edit({ status: answered })).kind, 'draft');
  assert.equal(before.page.status, 'PUBLISHED', 'input not mutated');
  const gone = statusAfterDelete(before);
  assert.equal(gone.page, null);
  assert.equal(contentCardState(edit({ status: gone })).kind, 'none');
  // Deleting with the app off removes the card.
  assert.equal(contentCardState(edit({ status: statusAfterDelete(status({ app_enabled: false, page: livePage })) })).kind, 'hidden');
});

// ── Action results that outlive the state they produce ───────────────────

test('a hidden card stays on screen while an action result is still to be read', () => {
  const none = { error: '', notice: '' };
  const hidden = contentCardState(edit({ status: status({ app_enabled: false }) }));
  assert.equal(hidden.kind, 'hidden');
  assert.equal(contentCardShown(hidden, none), false);
  // "Build page content" answered 403 (app switched off in another tab):
  // the re-read hides the card, the message must stay.
  assert.equal(contentCardShown(hidden, { error: 'The app is switched off.', notice: '' }), true);
  // Deleting with the app off: the confirmation is shown, not swallowed.
  const afterDelete = contentCardState(edit({ appEnabledHint: false, status: statusAfterDelete(status({ app_enabled: false, page: livePage })) }));
  assert.equal(afterDelete.kind, 'hidden');
  assert.equal(contentCardShown(afterDelete, { error: '', notice: 'Deleted.' }), true);
  // Only the message is left: no action is offered in that state.
  assert.deepEqual(afterDelete.actions, NONE);
  // While the status is read again with a stale "app off" hint as well.
  assert.equal(contentCardShown(contentCardState(edit({ appEnabledHint: false, loading: true })), { error: 'x', notice: '' }), true);
  // A visible state does not depend on a message.
  for (const kind of ['create', 'loading', 'error', 'app-off', 'none', 'draft', 'published']) {
    assert.equal(contentCardShown({ kind }, none), true, kind);
  }
  // With the app off and nothing to say, the form is as it is today.
  assert.equal(contentCardShown(contentCardState(edit({ appEnabledHint: false })), none), false);
  assert.equal(contentCardShown(contentCardState({ mode: 'create', appEnabledHint: false, loading: false, failed: false, status: null }), none), false);
});

test('a message belongs to one product', () => {
  assert.deepEqual(contentMessageFor(NO_CONTENT_MESSAGE, ''), { error: '', notice: '' });
  assert.deepEqual(contentMessageFor(NO_CONTENT_MESSAGE, 'p1'), { error: '', notice: '' });
  const message = { key: 'p1', error: '', notice: 'Deleted.' };
  assert.deepEqual(contentMessageFor(message, 'p1'), { error: '', notice: 'Deleted.' });
  // Another product in the same form never shows it (and its card stays hidden).
  assert.deepEqual(contentMessageFor(message, 'p2'), { error: '', notice: '' });
  assert.equal(contentCardShown({ kind: 'hidden' }, contentMessageFor(message, 'p2')), false);
});

test('a failed unpublish / delete on a page that no longer exists is told apart', () => {
  assert.equal(contentPageGone({ status: 404, code: 'PAGE_NOT_FOUND', message: 'Page not found' }), true);
  assert.equal(contentPageGone({ status: 404 }), true);
  assert.equal(contentPageGone({ code: 'PAGE_NOT_FOUND' }), true);
  const thrown = Object.assign(new Error('Page not found'), { status: 404, code: 'PAGE_NOT_FOUND' });
  assert.equal(contentPageGone(thrown), true);
  for (const other of [
    { status: 403, code: 'PAGE_FORBIDDEN' },
    { status: 400, code: 'PAGE_UNPUBLISH_NOT_SUPPORTED' },
    { status: 500 },
    new Error('Failed to fetch'),
    null,
    undefined,
    'PAGE_NOT_FOUND',
  ]) {
    assert.equal(contentPageGone(other), false);
  }
  // Once the status is read again the card shows the real state.
  assert.equal(contentCardState(edit({ status: status() })).kind, 'none');
});

test('the card keeps its messages and re-reads the status when the page is gone', () => {
  const card = read('../components/product/ProductContentCard.tsx');
  // Rendered or not is decided with the message, and the form's header
  // shortcut follows the same value.
  assert.match(card, /const visible = contentCardShown\(state, \{ error: actionError, notice \}\);/);
  assert.match(card, /onVisibleChange\?\.\(visible\);/);
  assert.match(card, /if \(!visible\) return null;/);
  assert.ok(!card.includes('contentCardVisible('));
  // The message is read per product.
  assert.match(card, /const \{ error: actionError, notice \} = contentMessageFor\(message, loadKey\);/);
  // Unpublish / delete on a missing page: dialog closed, message, re-read.
  assert.match(
    card,
    /if \(contentPageGone\(err\)\) \{[^}]*setConfirm\(null\);\s*showMessage\(t\('gone'\)\);\s*retry\(\);\s*\} else \{\s*showMessage\(apiError\(err\)\);/,
  );
  // A failed "open" still shows its message before the re-read.
  assert.match(card, /showMessage\(apiError\(err\)\);\s*setPending\(null\);[^}]*retry\(\);/);
  // The messages are rendered outside every state block, so a hidden state shows them.
  assert.match(card, /\{notice && \(\s*<p role="status"/);
  assert.match(card, /\{actionError && !confirm && \(\s*<p role="alert"/);
});

// ── Builder rules of a content page ───────────────────────────────────────

const product = {
  kind: 'product',
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'sample-item',
  titles: [
    { locale: 'sv', title: 'Exempelvara' },
    { locale: 'en', title: 'Sample item' },
    { locale: 'de', title: '   ' },
  ],
};

test('page type and slot key', () => {
  assert.equal(isProductContentPage('PRODUCT_CONTENT'), true);
  assert.equal(isProductContentPage('product_content'), true);
  for (const type of ['PRODUCT_TEMPLATE', 'HOME', '', null, undefined]) assert.equal(isProductContentPage(type), false);
  assert.equal(isProductContentSlot('product-content'), true);
  assert.equal(isProductContentSlot('product-page'), false);
  assert.equal(isProductContentSlot(null), false);
});

test('the builder title is the product name: edited locale, primary, first filled', () => {
  assert.equal(contentPageTitle(product, 'en', 'sv'), 'Sample item');
  assert.equal(contentPageTitle(product, 'EN', 'sv'), 'Sample item');
  assert.equal(contentPageTitle(product, 'fr', 'sv'), 'Exempelvara');
  // A blank title in the edited locale falls through.
  assert.equal(contentPageTitle(product, 'de', 'sv'), 'Exempelvara');
  assert.equal(contentPageTitle(product, 'fr', 'tr'), 'Exempelvara');
  assert.equal(contentPageTitle({ ...product, titles: [] }, 'en', 'sv'), '');
  assert.equal(contentPageTitle(null, 'en', 'sv'), '');
});

test('"back" leads to the product form at the content card', () => {
  assert.equal(PRODUCT_CONTENT_CARD_ANCHOR, 'product-page-content');
  assert.equal(contentPageBackHref(product), `/creator/products/own/${product.id}#product-page-content`);
  // No own-product form to go back to.
  assert.equal(contentPageBackHref({ ...product, kind: 'custom_product' }), null);
  assert.equal(contentPageBackHref(null), null);
  assert.equal(contentBuilderHref('abc'), '/builder/abc');
  // The card and the form use the same anchor.
  assert.match(read('../components/product/ProductContentCard.tsx'), /id=\{PRODUCT_CONTENT_CARD_ANCHOR\}/);
});

test('readContentPageProduct keeps a well-formed owner only', () => {
  assert.deepEqual(readContentPageProduct({ ...product, extra: true }), product);
  assert.deepEqual(readContentPageProduct({ kind: 'product', id: 'x', slug: '', titles: [{ locale: 'en' }, null, { locale: 'en', title: 'A' }] }), {
    kind: 'product',
    id: 'x',
    slug: null,
    titles: [{ locale: 'en', title: 'A' }],
  });
  assert.equal(readContentPageProduct({ kind: 'custom_product', id: 'y' }).kind, 'custom_product');
  for (const bad of [null, undefined, 'x', [], {}, { kind: 'product' }, { kind: 'page', id: 'x' }, { kind: 'product', id: '' }]) {
    assert.equal(readContentPageProduct(bad), null);
  }
});

test('a preset fits a content page only when every section is an allowed root section', () => {
  assert.equal(presetFitsProductContent({ sections: [{ section_key: 'rich-text' }, { section_key: 'faq-list' }] }), true);
  assert.equal(presetFitsProductContent({ sections: [{ section_key: 'rich-text' }, { section_key: 'hero-banner' }] }), false);
  assert.equal(presetFitsProductContent({ sections: [{ section_key: 'rich-text', children: [{ section_key: 'spacer' }] }] }), false);
  assert.equal(presetFitsProductContent({ sections: [{ section_key: 'layout-row', children: [] }] }), false);
  assert.equal(presetFitsProductContent({ sections: [{ section_key: 'product-content' }] }), false);
  assert.equal(presetFitsProductContent({ sections: [] }), false);
  // The preset list applies the rule on this page type (and only there).
  const presets = read('./section-presets.ts');
  assert.match(presets, /if \(pageType === 'PRODUCT_CONTENT'\) \{\s*return SECTION_PRESETS\.filter\(\(p\) => !p\.gate && presetFitsProductContent\(p\)\);/);
});

// ── Preview product of a content page ─────────────────────────────────────

test('the preview reads the page\'s own product by slug with the owner fetcher', async () => {
  const calls = [];
  const fetcher = async (endpoint) => {
    calls.push(endpoint);
    return { id: product.id, status: 'DRAFT', images: [{ url: '/uploads/a.jpg' }] };
  };
  const loaded = await loadPreviewProductBySlug(fetcher, 'my store', 'exempel vara', product.id);
  assert.deepEqual(calls, ['/storefront/my%20store/products/exempel%20vara']);
  assert.equal(loaded.id, product.id);
  assert.equal(loaded.slug, 'exempel vara');
  assert.equal(loaded.status, 'DRAFT');
});

test('the preview never adopts another product, and never throws', async () => {
  const other = async () => ({ id: 'someone-else' });
  assert.equal(await loadPreviewProductBySlug(other, 'store', 'slug', product.id), null);
  assert.equal(await loadPreviewProductBySlug(async () => null, 'store', 'slug', product.id), null);
  assert.equal(await loadPreviewProductBySlug(async () => { throw new Error('404'); }, 'store', 'slug', product.id), null);
  // Nothing to read: no request at all.
  let called = 0;
  const count = async () => { called += 1; return { id: product.id }; };
  assert.equal(await loadPreviewProductBySlug(count, '', 'slug', product.id), null);
  assert.equal(await loadPreviewProductBySlug(count, 'store', '', product.id), null);
  assert.equal(await loadPreviewProductBySlug(count, 'store', 'slug', ''), null);
  assert.equal(called, 0);
});

test('a content page never asks for the store sample product', async () => {
  // The sample read stays the template's; LivePreview picks one or the other.
  const preview = read('../components/builder/LivePreview.tsx');
  assert.match(preview, /const wantsSample = pageType === 'PRODUCT_TEMPLATE' && !!token;/);
  assert.match(preview, /const ownId = pageType === 'PRODUCT_CONTENT' && token \? \(contentProduct\?\.id \?\? ''\) : '';/);
  assert.match(preview, /ownSlug\s*\? loadPreviewProductBySlug\(fetcher, storeSlug, ownSlug, ownId\)\s*: loadPreviewSampleProduct\(fetcher, storeSlug\)/);
  assert.equal(typeof loadPreviewSampleProduct, 'function');
});

// ── Wiring that the pure tests cannot see ─────────────────────────────────

test('the card calls only the contract endpoints', () => {
  const apiFile = read('./productContent.api.ts');
  assert.match(apiFile, /`\$\{BASE\}\/mine\/product-content\?product_id=\$\{id\(productId\)\}`/);
  assert.match(apiFile, /`\$\{BASE\}\/mine\/product-content\/ensure`/);
  assert.match(apiFile, /body: JSON\.stringify\(\{ product_id: productId \}\)/);
  assert.match(apiFile, /`\$\{BASE\}\/\$\{id\(pageId\)\}\/unpublish`/);
  assert.match(apiFile, /`\$\{BASE\}\/\$\{id\(pageId\)\}`, \{ method: 'DELETE', token \}/);
  // The marketplace entry point is not built: custom_product_id is never sent.
  assert.ok(!apiFile.includes('custom_product_id'));
});

test('the product form mounts the card for the creator only and reuses the dirty guard', () => {
  const form = read('../components/product/ProductForm.tsx');
  assert.match(form, /\{isCreator && \(\s*<ProductContentCard\s+mode=\{mode\}\s+productId=\{productId\}\s+token=\{token\}\s+appEnabled=\{isAppEnabled\(storeApps, 'product_content'\)\}\s+dirty=\{dirty\}\s+onVisibleChange=\{setPageContentVisible\}\s*\/>\s*\)\}/);
  assert.match(form, /isEdit && isCreator && pageContentVisible && \(/);
  const card = read('../components/product/ProductContentCard.tsx');
  assert.match(card, /if \(dirty && !window\.confirm\(tProduct\('unsavedLeaveConfirm'\)\)\) return;/);
  // The card takes the app state from the form: no second store-apps read.
  assert.ok(!card.includes('useStoreApps'));
  // Unpublish and delete go through the shared confirm dialog.
  assert.equal(card.match(/<ConfirmDialog/g).length, 2);
  // The state hook sits above the form's early "loading" return.
  assert.ok(form.indexOf('const [pageContentVisible') < form.indexOf('if (loading) return ('));
});

test('the builder treats a content page as a product-owned page', () => {
  const layout = read('../components/builder/BuilderLayout.tsx');
  assert.match(layout, /onConvertToBlocks=\{isContentPage \? undefined : convertToBlocks\}/);
  assert.match(layout, /productContent=\{isContentPage\}/);
  assert.match(layout, /contentProduct=\{contentProduct\}/);
  assert.match(layout, /contentBackHref \? router\.push\(contentBackHref\) : history\.back\(\)/);
  const bar = read('../components/builder/PublishBar.tsx');
  // M185: the SEO dialog follows `hideSeo` (product content and blog templates).
  assert.match(bar, /hideSeo = productContent,/);
  assert.match(bar, /\{!hideSeo && \(\s*<SeoDialog/);
  assert.match(layout, /hideSeo=\{isContentPage \|\| isBlogTemplate\}/);
  assert.match(bar, /single=\{productContent\}/);
  // The legacy-type map of the route is unchanged: a content page is never
  // created through POST /v2/pages.
  const route = read('../app/builder/[pageId]/page.tsx');
  const accepted = route.slice(route.indexOf('const V2_ACCEPTED_TYPES'), route.indexOf('const V2_STATIC_KINDS'));
  assert.ok(!accepted.includes('PRODUCT_CONTENT'));
});
