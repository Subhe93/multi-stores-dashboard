// M184 (D8, 9.4): product embed node of the blog editor. The stored markup
// must be exactly `<figure class="ms-product-embed"><a href="product:<uuid>">
// LABEL</a></figure>`, a top-level block, and only editors built with
// `productEmbeds` know the node.
// Run: node --experimental-strip-types --test src/components/common/rte/productEmbed.test.mjs
import './rteTestDom.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Editor } = await import('@tiptap/core');
const { buildRteExtensions, getRteHtml } = await import('./schema.ts');
const {
  productEmbedMarkup,
  createProductEmbedNode,
  insertProductEmbed,
  removeProductEmbed,
  productEmbedIds,
  RTE_PRODUCT_EMBED_NODE,
} = await import('./productEmbedNode.ts');

const ID = '3f2b8c1e-4a5d-4e6f-8a7b-9c0d1e2f3a4b';
const ID2 = '11111111-2222-4333-8444-555555555555';
const editors = [];
function make(content, { embeds = true, media = 'full' } = {}) {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: buildRteExtensions({
      preserve: true,
      media,
      placeholder: 'x',
      notify: () => {},
      productEmbeds: embeds ? { describe: async () => ({ title: 'Cup', imageUrl: null, price: '10 kr' }) } : null,
    }),
    content,
  });
  editors.push(editor);
  return editor;
}
const html = (e) => getRteHtml(e, true);
const tick = (ms = 15) => new Promise((r) => setTimeout(r, ms));
test.after(() => editors.forEach((e) => e.destroy()));

test('stored markup is exact and survives parse -> serialise -> parse', () => {
  const markup = productEmbedMarkup(ID, '  Red   cup <b> ');
  assert.equal(markup, `<figure class="ms-product-embed"><a href="product:${ID}">Red cup &lt;b&gt;</a></figure>`);
  const source = `<p>Before</p>${markup}<p>After</p>`;
  const first = make(source);
  const out = html(first);
  assert.ok(out.includes(markup), out);
  const second = make(out);
  assert.deepEqual(second.getJSON(), first.getJSON());
  assert.equal(html(second), out);
  const node = first.state.doc.child(1);
  assert.equal(node.type.name, RTE_PRODUCT_EMBED_NODE);
  assert.deepEqual({ ...node.attrs }, { id: ID, label: 'Red cup <b>' });
  assert.deepEqual(productEmbedIds(first.state.doc), [ID]);
});

test('other figures are not embeds', () => {
  const variants = [
    `<figure class="ms-product-embed"><a href="https://x.example/">x</a></figure>`,
    `<figure class="ms-product-embed"><a href="product:${ID}">a</a><a href="product:${ID2}">b</a></figure>`,
    `<figure class="ms-product-embed"><a href="product:not-a-uuid">x</a></figure>`,
    `<figure><a href="product:${ID}">x</a></figure>`,
  ];
  for (const source of variants) {
    const e = make(source);
    assert.deepEqual(productEmbedIds(e.state.doc), [], source);
    assert.ok(!html(e).includes(`<figure class="ms-product-embed"><a href="product:${ID}">`) || source.includes('<figure>'), source);
  }
  // A generic image figure keeps working next to the embed.
  const mixed = make(`<figure><img src="/uploads/a.jpg" alt="A"><figcaption>Cap</figcaption></figure>${productEmbedMarkup(ID, 'Cup')}`);
  assert.deepEqual(productEmbedIds(mixed.state.doc), [ID]);
  assert.ok(html(mixed).includes('<img'), html(mixed));
});

test('an editor without the option does not know the node', () => {
  const e = make(productEmbedMarkup(ID, 'Cup'), { embeds: false });
  assert.equal(e.schema.nodes[RTE_PRODUCT_EMBED_NODE], undefined);
  assert.deepEqual(productEmbedIds(e.state.doc), []);
  assert.ok(!html(e).includes('ms-product-embed'));
});

test('insert lands as a top-level block after the current block, even inside a list', () => {
  const e = make('<p>One</p><ul><li><p>Item</p></li></ul><p>Two</p>');
  const node = createProductEmbedNode(e.schema, { id: ID, label: 'Cup' });
  assert.ok(node);
  assert.equal(createProductEmbedNode(e.schema, { id: 'bad', label: 'x' }), null);
  // Cursor inside the list item text.
  let inList = -1;
  e.state.doc.descendants((n, pos) => {
    if (n.isText && n.text === 'Item') inList = pos + 1;
  });
  const tr = e.state.tr;
  assert.equal(insertProductEmbed(tr, inList, node), true);
  e.view.dispatch(tr);
  const names = [];
  e.state.doc.forEach((n) => names.push(n.type.name));
  assert.deepEqual(names, ['paragraph', 'bulletList', RTE_PRODUCT_EMBED_NODE, 'paragraph']);
  assert.equal(e.state.selection.node?.type.name, RTE_PRODUCT_EMBED_NODE);
  assert.ok(html(e).includes(productEmbedMarkup(ID, 'Cup')));
});

test('remove deletes only the embed', () => {
  const e = make(`<p>A</p>${productEmbedMarkup(ID, 'Cup')}<p>B</p>`);
  const pos = e.state.doc.child(0).nodeSize;
  assert.equal(removeProductEmbed(e.state, 0), null);
  const tr = removeProductEmbed(e.state, pos);
  assert.ok(tr);
  e.view.dispatch(tr);
  assert.deepEqual(productEmbedIds(e.state.doc), []);
  assert.equal(e.state.doc.childCount, 2);
});

test('the node view shows the described product', async () => {
  const e = make(productEmbedMarkup(ID, 'Old label'));
  await tick();
  const view = e.view.dom.querySelector('.rte-node-product-embed');
  assert.ok(view);
  assert.equal(view.getAttribute('data-product-id'), ID);
  assert.match(view.textContent, /Cup/);
  assert.match(view.textContent, /10 kr/);
});
