// M176: schema of the rich text editor. Parse -> serialise -> parse must be
// identical for every node, stored (imported / hand-written) shapes must
// survive an edit, and a text-only editor must keep dropping media.
// Fixtures are synthetic: shapes only, no store content.
// Run: node --experimental-strip-types --test src/components/common/rte/rteSchema.test.mjs
import './rteTestDom.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Editor } = await import('@tiptap/core');
const { buildRteExtensions, getRteHtml, applySourceHtml } = await import('./schema.ts');
const { applyRteImageValues, readRteImage, removeRteImage, selectedRteImagePos, createRteImageNode } = await import('./imageNode.ts');
const { createRteEmbedNode, createRteVideoNode } = await import('./mediaNodes.ts');
const { cleanPastedSlice, ownUploadPath } = await import('./paste.ts');
const { uploadFilesIntoView, pendingRteUploads, beginRtePlaceholder, finishRtePlaceholder } = await import('./uploadPlaceholder.ts');

const editors = [];
function make(content, options = {}) {
  const updates = [];
  const notices = [];
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: buildRteExtensions({
      preserve: true,
      media: 'none',
      placeholder: 'x',
      notify: (n) => notices.push(n),
      ...options,
    }),
    content,
    onUpdate: ({ editor: e }) => updates.push(getRteHtml(e, true)),
  });
  editors.push(editor);
  return Object.assign(editor, { updates, notices });
}
const html = (editor) => getRteHtml(editor, true);
const tick = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));
const count = (text, re) => (text.match(re) ?? []).length;

/** Load, serialise, load the output again: same document and same HTML. */
function roundTrip(source, options = { media: 'full' }) {
  const first = make(source, options);
  const out = html(first);
  const second = make(out, options);
  assert.deepEqual(second.getJSON(), first.getJSON(), `document changed on reload: ${source}`);
  assert.equal(html(second), out, `HTML not stable: ${source}`);
  return out;
}

test.after(() => editors.forEach((e) => e.destroy()));

// ── Per node: parse -> serialise -> parse ───────────────────────────────────

test('image: contract markup is stable and keeps unknown classes', () => {
  const src = '<p><img class="rte-img wp-image-12 rte-align-center rte-size-50" src="/uploads/content/a.webp" alt="A b" width="800" height="600" loading="lazy" decoding="async"></p>';
  assert.equal(roundTrip(src), src);
});

test('image without a size class has size null and gets no preset (R5)', () => {
  const editor = make('<p><img src="/uploads/imports/a.webp" alt="" width="300" height="225"></p>', { media: 'full' });
  const node = editor.state.doc.firstChild.firstChild;
  assert.equal(node.type.name, 'image');
  assert.equal(node.attrs.size, null);
  assert.equal(node.attrs.align, null);
  assert.equal(node.attrs.width, 300);
  const out = html(editor);
  assert.ok(!/rte-size-|rte-img|class=/.test(out), out);
  assert.match(out, /width="300" height="225"/);
});

test('image: a top-level <img> is wrapped in a paragraph and then stable', () => {
  const out = roundTrip('<img class="rte-img" src="/uploads/content/a.webp" alt="">');
  assert.equal(out, '<p><img class="rte-img" src="/uploads/content/a.webp" alt="" loading="lazy" decoding="async"></p>');
});

test('image: blob: sources never enter the document', () => {
  const editor = make('<p>a<img src="blob:http://localhost/1"></p>', { media: 'full' });
  assert.equal(html(editor), '<p>a</p>');
});

test('linked image: <a><img></a> keeps link and image', () => {
  const out = roundTrip('<p><a href="/products/x"><img class="rte-img" src="/uploads/content/a.webp" alt="a"></a></p>');
  assert.match(out, /^<p><a href="\/products\/x"><img class="rte-img" src="\/uploads\/content\/a\.webp" alt="a" loading="lazy" decoding="async"><\/a><\/p>$/);
});

test('figure: contract markup is stable, caption keeps inline marks', () => {
  const src = '<figure class="rte-figure rte-align-end rte-size-75"><img class="rte-img" src="/uploads/content/a.webp" alt="a" width="10" height="20" loading="lazy" decoding="async"><figcaption>cap <strong>b</strong></figcaption></figure>';
  assert.equal(roundTrip(src), src);
});

test('figure: link around the image and a missing caption', () => {
  const out = roundTrip('<figure><a href="https://example.com/x"><img src="/uploads/imports/a.webp" alt="a"></a></figure>');
  assert.equal(out, '<figure><a href="https://example.com/x" target="_blank" rel="noopener noreferrer"><img src="/uploads/imports/a.webp" alt="a" loading="lazy" decoding="async"></a><figcaption></figcaption></figure>');
});

test('table: thead / tbody, bare cell text and no colgroup or min-width', () => {
  const src = '<table><thead><tr><th>h1</th><th>h2</th></tr></thead><tbody><tr><td>a</td><td>b <strong>c</strong></td></tr><tr><td colspan="2">d</td></tr></tbody></table>';
  const out = roundTrip(src);
  assert.equal(out, src);
  assert.ok(!/colgroup|min-width|data-rte|rowspan="1"|colspan="1"/.test(out));
});

test('table: rows without thead stay in tbody; multi-paragraph cells keep their paragraphs', () => {
  const src = '<table><tbody><tr><th>h</th><td><p>a</p><p>b</p></td></tr></tbody></table>';
  assert.equal(roundTrip(src), src);
});

test('headings 4-6, alignment, colours, highlight, sub / sup', () => {
  const src = '<h4>a</h4><h5 style="text-align: center;">b</h5><h6>c</h6>'
    + '<p style="text-align: end;">x<sub>1</sub><sup>2</sup> <mark>m</mark> <mark style="background-color: rgb(255, 255, 0);">y</mark> '
    + '<span style="color: rgb(255, 0, 0);">r</span> <span class="tag">s</span></p>';
  assert.equal(roundTrip(src), src);
});

test('div wrapper keeps its class and its blocks', () => {
  const src = '<div class="size-chart wide"><h4>a</h4><p>b</p><div><p>c</p></div></div>';
  assert.equal(roundTrip(src), src);
});

test('block classes survive, editor view classes are never stored', () => {
  const out = roundTrip('<p class="lead is-editor-empty ProseMirror-selectednode">a</p><ul class="checks"><li class="x"><p>b</p></li></ul>');
  assert.equal(out, '<p class="lead">a</p><ul class="checks"><li class="x"><p>b</p></li></ul>');
});

test('no trailing empty paragraph is appended after a final block', () => {
  for (const src of ['<p>a</p><table><tbody><tr><td>b</td></tr></tbody></table>', '<p>a</p><div><p>b</p></div>']) {
    assert.equal(roundTrip(src), src);
  }
  assert.equal(html(make('')), '<p></p>');
});

test('embed: only for media="full"; URL normalised, Vimeo hash kept (R4), poster validated (R3)', () => {
  const poster = '/uploads/video-posters/0f8b2c4e-1a2b-4c3d-8e9f-a0b1c2d3e4f5.webp';
  const yt = roundTrip(`<iframe src="https://www.youtube.com/watch?v=abcdefghijk&amp;t=5" title="T" data-poster="${poster}"></iframe>`);
  assert.equal(yt, `<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" width="560" height="315" title="T" loading="lazy" allowfullscreen="" data-poster="${poster}"></iframe>`);
  const vimeo = roundTrip('<iframe src="https://player.vimeo.com/video/123456789?h=abcdef1234&amp;dnt=1" data-poster="/uploads/../x.webp"></iframe>');
  assert.equal(vimeo, '<iframe src="https://player.vimeo.com/video/123456789?h=abcdef1234&amp;dnt=1" width="560" height="315" loading="lazy" allowfullscreen=""></iframe>');
  // Another host is dropped, also with fallback text inside.
  assert.equal(html(make('<p>a</p><iframe src="https://evil.example/x">fallback</iframe>', { media: 'full' })), '<p>a</p>');
});

test('video: only for media="full"; never autoplay / loop / muted', () => {
  const out = roundTrip('<video class="rte-video" src="/uploads/products/v.mp4" poster="/uploads/products/v.webp" width="1280" height="720" autoplay loop muted controls></video>');
  assert.equal(out, '<video class="rte-video" src="/uploads/products/v.mp4" controls="" preload="metadata" playsinline="" poster="/uploads/products/v.webp" width="1280" height="720"></video>');
  const fromSource = html(make('<video controls><source src="/uploads/products/v.mp4" type="video/mp4">no video</video>', { media: 'full' }));
  assert.equal(fromSource, '<video class="rte-video" src="/uploads/products/v.mp4" controls="" preload="metadata" playsinline=""></video>');
});

test('node builders for the insert UI', () => {
  const editor = make('', { media: 'full' });
  const embed = createRteEmbedNode(editor.schema, { url: 'https://vimeo.com/123456789/abcdef1234', title: 'T' });
  assert.equal(embed.attrs.src, 'https://player.vimeo.com/video/123456789?h=abcdef1234&dnt=1');
  assert.equal(createRteEmbedNode(editor.schema, { url: 'https://example.com/v' }), null);
  assert.equal(createRteVideoNode(editor.schema, { src: 'https://example.com/v.mp4' }), null);
  assert.equal(createRteVideoNode(editor.schema, { src: '/uploads/products/v.mp4' }).attrs.class, 'rte-video');
  // Not available outside "full".
  assert.equal(createRteEmbedNode(make('', { media: 'images' }).schema, { url: 'https://youtu.be/abcdefghijk' }), null);
});

// ── Stored shapes (synthetic, modelled on the importer and sanitiser allowlists) ──

const IMPORTED = [
  '<h2>x</h2><p>x <strong>x</strong> <a href="https://host.example/x">x</a></p><p><a href="https://host.example/x.jpg"><img src="/uploads/imports/x.webp" alt="x" width="300" height="225"></a></p><ul><li>x</li><li>x</li></ul>',
  '<div><h4>x</h4><table><thead><tr><th>x</th><th>x</th></tr></thead><tbody><tr><td>x</td><td><img src="/uploads/imports/x.webp" alt="x" width="64" height="64"></td></tr></tbody></table></div><hr><h5>x</h5><blockquote><p>x</p></blockquote>',
  '<p>x<img src="/uploads/imports/x.webp" alt="" width="150" height="150">x<br>x <span>x</span></p><h6>x</h6><ol><li><em>x</em></li></ol>',
  '<p>x<sub>2</sub> x<sup>3</sup></p><figure><img src="/uploads/imports/x.webp" alt="x" width="600" height="400"><figcaption>x</figcaption></figure><div class="x"><p>x</p></div>',
];
const TAGS = ['img', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'h2', 'h4', 'h5', 'h6', 'div', 'sub', 'sup', 'a', 'ul', 'ol', 'li', 'blockquote', 'hr', 'br', 'strong', 'em'];
const visibleText = (text) => text.replace(/<[^>]*>/g, '').replace(/\s+/g, '');

for (const [index, source] of IMPORTED.entries()) {
  for (const media of ['none', 'images', 'full']) {
    test(`imported shape ${index + 1}, media=${media}: nothing is lost on edit and the output is stable`, () => {
      const editor = make(source, { media });
      // A real edit: type one character at the end.
      editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'paragraph', content: [{ type: 'text', text: 'z' }] });
      const out = editor.updates.at(-1);
      for (const tag of TAGS) {
        const re = new RegExp(`<${tag}[\\s>]`, 'g');
        assert.equal(count(out, re), count(source, re), `<${tag}> count in ${out}`);
      }
      assert.equal(visibleText(out), `${visibleText(source)}z`);
      // Image position and attributes are untouched: no preset, no rte class.
      for (const img of source.match(/<img[^>]*>/g) ?? []) {
        assert.ok(out.includes(img.replace('>', ' loading="lazy" decoding="async">')), `${img} in ${out}`);
      }
      assert.ok(!/rte-size-|rte-img|colgroup|min-width/.test(out), out);
      roundTrip(out, { media });
    });
  }
}

test('inline image stays inside its line of text; image in a link and in a cell stay put', () => {
  const editor = make(IMPORTED[2], { media: 'full' });
  const paragraph = editor.state.doc.firstChild;
  assert.deepEqual(paragraph.content.content.map((n) => n.type.name).slice(0, 3), ['text', 'image', 'text']);
  const cell = make(IMPORTED[1], { media: 'full' });
  assert.match(html(cell), /<td><img src="\/uploads\/imports\/x\.webp" alt="x" width="64" height="64" loading="lazy" decoding="async"><\/td>/);
});

// ── media modes ─────────────────────────────────────────────────────────────

const MEDIA_HTML = '<p>a</p><iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk">frame text</iframe><video src="/uploads/products/v.mp4" controls>video text</video><p>b</p>';

test('media="none" and "images" drop iframe and video (R1), with their fallback text', () => {
  for (const media of ['none', 'images']) {
    const editor = make(MEDIA_HTML, { media });
    assert.equal(html(editor), '<p>a</p><p>b</p>', media);
    assert.equal(editor.schema.nodes.rteEmbed, undefined);
    assert.equal(editor.schema.nodes.rteVideo, undefined);
    // The source view goes through the same parser.
    assert.equal(applySourceHtml(editor, html(editor), MEDIA_HTML), true);
    assert.equal(html(editor), '<p>a</p><p>b</p>', media);
  }
  assert.equal(count(html(make(MEDIA_HTML, { media: 'full' })), /<iframe|<video/g), 2);
});

test('legacy schema is unchanged: h1-h3 + link only, media and tables dropped', () => {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: buildRteExtensions({ preserve: false, placeholder: 'x' }),
    content: '<h4>a</h4><p>b<img src="/uploads/x.webp"><sub>1</sub></p><table><tbody><tr><td>c</td></tr></tbody></table>',
  });
  editors.push(editor);
  assert.deepEqual(Object.keys(editor.schema.nodes).filter((n) => /image|figure|table|rte/i.test(n)), []);
  assert.equal(getRteHtml(editor, false), editor.getHTML());
  assert.equal(editor.getHTML(), '<p>a</p><p>b1</p><p>c</p>');
});

// ── Paste ───────────────────────────────────────────────────────────────────

const paste = (editor, text) => editor.view.pasteHTML(text, new window.Event('paste'));

test('paste into media="none" strips every media node and keeps the text', () => {
  const editor = make('<p>start</p>');
  paste(editor, '<p>one<img src="/uploads/content/a.webp"></p><figure><img src="/uploads/content/b.webp"><figcaption>cap</figcaption></figure><p><img src="https://other.example/c.jpg"></p><iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe><video src="/uploads/products/v.mp4"></video><p>two</p>');
  const out = html(editor);
  assert.ok(!/<img|<figure|<iframe|<video/.test(out), out);
  assert.match(out, /one/);
  assert.match(out, /two/);
  assert.deepEqual(editor.notices, []);
});

test('paste: a remote image is stripped with a notice, an own image is kept relative', () => {
  const editor = make('<p>start</p>', { media: 'images', ownOrigins: ['https://api.shop.example'] });
  paste(editor, '<p>a<img src="https://other.example/c.jpg" alt="c"><img class="alignleft rte-img rte-size-50" src="https://api.shop.example/uploads/content/a.webp" alt="a"></p><p><img src="//other.example/d.png"></p>');
  const out = html(editor);
  assert.ok(!out.includes('other.example'), out);
  assert.match(out, /<img class="rte-img rte-size-50" src="\/uploads\/content\/a\.webp" alt="a"/);
  assert.deepEqual(editor.notices, [{ code: 'remoteImages', count: 2 }]);
});

test('paste: div wrappers and foreign classes of the source page are dropped', () => {
  const editor = make('', { media: 'full' });
  paste(editor, '<div class="outer"><div><p class="MsoNormal">a <span class="c1" style="font-size: 11pt; font-family: Arial;">b</span> <span class="c2" style="color: rgb(255, 0, 0);">c</span></p><h4 class="t">d</h4></div></div>');
  assert.equal(html(editor), '<p>a b <span style="color: rgb(255, 0, 0);">c</span></p><h4>d</h4>');
});

test('cleanPastedSlice leaves a slice without media untouched', () => {
  const editor = make('<p>a <strong>b</strong></p><ul><li><p>c</p></li></ul>', { media: 'full' });
  const slice = editor.state.doc.slice(0, editor.state.doc.content.size);
  assert.equal(cleanPastedSlice(slice, { media: 'full' }).slice, slice);
  assert.equal(ownUploadPath('/uploads/../etc/passwd'), null);
  assert.equal(ownUploadPath('https://api.shop.example/uploads/content/a.webp', ['https://api.shop.example/']), '/uploads/content/a.webp');
  assert.equal(ownUploadPath('https://api.shop.example.evil.test/uploads/content/a.webp', ['https://api.shop.example']), null);
});

// ── Uploads ─────────────────────────────────────────────────────────────────

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const file = (name, type, size = 10) => new File([new Uint8Array(size)], name, { type });

test('upload: the spinner is a decoration, never content; the image lands where it was', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const uploadImage = async () => { await gate; return { url: '/uploads/content/new.webp', width: 1200, height: 800 }; };
  const editor = make('<p>ab</p>', { media: 'images', uploadImage });
  const running = uploadFilesIntoView(editor.view, [file('a.png', 'image/png')], 2, { upload: uploadImage, notify: (n) => editor.notices.push(n) });
  await tick();
  assert.equal(pendingRteUploads(editor.state), 1);
  assert.equal(html(editor), '<p>ab</p>');
  assert.deepEqual(editor.updates, []);
  // The user keeps typing before the placeholder.
  editor.commands.insertContentAt(1, 'X');
  release();
  await running;
  assert.equal(pendingRteUploads(editor.state), 0);
  assert.equal(html(editor), '<p>Xa<img class="rte-img" src="/uploads/content/new.webp" alt="" width="1200" height="800" loading="lazy" decoding="async">b</p>');
});

test('upload: refused files and failures give a notice and change nothing', async () => {
  const editor = make('<p>ab</p>', { media: 'images' });
  const deps = { upload: async () => { throw new Error('server said no'); }, notify: (n) => editor.notices.push(n) };
  await uploadFilesIntoView(editor.view, [
    file('a.gif', 'image/gif'), file('a.svg', 'image/svg+xml'), file('big.jpg', 'image/jpeg', 15 * 1024 * 1024 + 1), file('ok.webp', 'image/webp'),
  ], 1, deps);
  assert.deepEqual(editor.notices, [
    { code: 'imageGif', name: 'a.gif' },
    { code: 'imageType', name: 'a.svg' },
    { code: 'imageTooLarge', name: 'big.jpg', maxMb: 15 },
    { code: 'uploadFailed', name: 'ok.webp', message: 'server said no' },
  ]);
  assert.equal(html(editor), '<p>ab</p>');
  assert.equal(pendingRteUploads(editor.state), 0);
  assert.deepEqual(editor.updates, []);
});

test('pasted data: images are uploaded (max 10) and never stored as data:', async () => {
  let n = 0;
  const uploadImage = async () => { n += 1; return { url: `/uploads/content/p${n}.webp`, width: 1, height: 1 }; };
  const editor = make('', { media: 'images', uploadImage });
  const many = Array.from({ length: 12 }, () => `<img src="${PNG}">`).join('');
  paste(editor, `<p>t${many}</p>`);
  for (const emitted of editor.updates) assert.ok(!emitted.includes('data:'), 'data: URL was emitted');
  await tick(60);
  const out = html(editor);
  assert.ok(!out.includes('data:'));
  assert.equal(count(out, /<img /g), 10);
  assert.equal(n, 10);
  assert.deepEqual(editor.notices, [{ code: 'tooManyImages', max: 10 }]);
});

test('data: images in a text-only editor are dropped, not uploaded', async () => {
  const editor = make('<p>a</p>');
  applySourceHtml(editor, '', `<p>a<img src="${PNG}"></p>`);
  await tick();
  assert.equal(html(editor), '<p>a</p>');
});

test('picker placeholder: inserts the picked images in order, or just disappears', () => {
  const editor = make('<p>ab</p>', { media: 'images', uploadImage: async () => null });
  const id = beginRtePlaceholder(editor.view, 2);
  assert.equal(pendingRteUploads(editor.state), 1);
  finishRtePlaceholder(editor.view, id, [{ url: '/uploads/content/1.webp' }, { url: '/uploads/content/2.webp' }]);
  assert.match(html(editor), /^<p>a<img class="rte-img" src="\/uploads\/content\/1\.webp"[^>]*><img class="rte-img" src="\/uploads\/content\/2\.webp"[^>]*>b<\/p>$/);
  const before = editor.updates.length;
  finishRtePlaceholder(editor.view, beginRtePlaceholder(editor.view, 1), []);
  assert.equal(pendingRteUploads(editor.state), 0);
  assert.equal(editor.updates.length, before);
});

// ── Image settings ──────────────────────────────────────────────────────────

const findPos = (editor, name) => {
  let found = null;
  editor.state.doc.descendants((node, pos) => { if (found === null && node.type.name === name) found = pos; });
  return found;
};
const apply = (editor, pos, values) => {
  const tr = applyRteImageValues(editor.state, pos, values);
  assert.ok(tr, 'no transaction');
  editor.view.dispatch(tr);
};

test('settings: alt, alignment, size and link on an imported image', () => {
  const editor = make('<p><img src="/uploads/imports/a.webp" alt="" width="300" height="225"></p>', { media: 'images' });
  const pos = findPos(editor, 'image');
  assert.deepEqual(readRteImage(editor.state, pos), { pos, src: '/uploads/imports/a.webp', alt: '', align: null, size: null, caption: false, href: '' });
  apply(editor, pos, { alt: 'New alt', align: 'center', size: 50, caption: false, href: 'https://example.com/x' });
  assert.equal(editor.updates.at(-1), '<p><a target="_blank" rel="noopener noreferrer" href="https://example.com/x"><img class="rte-img rte-align-center rte-size-50" src="/uploads/imports/a.webp" alt="New alt" width="300" height="225" loading="lazy" decoding="async"></a></p>');
  // Back to "original": the preset goes away, nothing defaults to 100.
  apply(editor, findPos(editor, 'image'), { alt: 'New alt', align: null, size: null, caption: false, href: '' });
  assert.equal(editor.updates.at(-1), '<p><img class="rte-img" src="/uploads/imports/a.webp" alt="New alt" width="300" height="225" loading="lazy" decoding="async"></p>');
});

test('settings: caption toggle converts image <-> figure', () => {
  const editor = make('<p><img class="rte-img rte-size-50" src="/uploads/content/a.webp" alt="a" width="8" height="6"></p><p>after</p>', { media: 'images' });
  apply(editor, findPos(editor, 'image'), { alt: 'a', align: 'end', size: 50, caption: true, href: '/products/x' });
  assert.equal(html(editor), '<figure class="rte-figure rte-align-end rte-size-50"><a href="/products/x"><img class="rte-img" src="/uploads/content/a.webp" alt="a" width="8" height="6" loading="lazy" decoding="async"></a><figcaption></figcaption></figure><p>after</p>');
  const figurePos = findPos(editor, 'figure');
  assert.equal(readRteImage(editor.state, figurePos).caption, true);
  assert.equal(readRteImage(editor.state, figurePos).href, '/products/x');
  // Caption typed inside the figure selects the figure for the toolbar button.
  editor.commands.insertContentAt(figurePos + 1, 'cap');
  editor.commands.setTextSelection(figurePos + 2);
  assert.equal(selectedRteImagePos(editor.state), figurePos);
  apply(editor, figurePos, { alt: 'a', align: 'end', size: 50, caption: false, href: '/products/x' });
  assert.equal(html(editor), '<p><a href="/products/x"><img class="rte-img rte-align-end rte-size-50" src="/uploads/content/a.webp" alt="a" width="8" height="6" loading="lazy" decoding="async"></a></p><p>after</p>');
});

test('settings: an image inside a line of text or a list gets its figure after that block', () => {
  const inline = make('<p>a<img src="/uploads/content/a.webp" alt="">b</p>', { media: 'images' });
  apply(inline, findPos(inline, 'image'), { alt: '', align: null, size: null, caption: true, href: '' });
  assert.match(html(inline), /^<p>ab<\/p><figure class="rte-figure"><img class="rte-img" [^>]*><figcaption><\/figcaption><\/figure>$/);
  const list = make('<ul><li><p><img src="/uploads/content/a.webp" alt=""></p></li></ul>', { media: 'images' });
  apply(list, findPos(list, 'image'), { alt: '', align: null, size: null, caption: true, href: '' });
  assert.match(html(list), /^<ul><li><p><\/p><figure class="rte-figure">.*<\/figure><\/li><\/ul>$/);
});

test('settings: remove, and positions that hold no image', () => {
  const editor = make('<p>a<img src="/uploads/content/a.webp" alt="">b</p>', { media: 'images' });
  assert.equal(readRteImage(editor.state, 0), null);
  assert.equal(applyRteImageValues(editor.state, 0, { alt: '', align: null, size: null, caption: false, href: '' }), null);
  assert.equal(removeRteImage(editor.state, 0), null);
  editor.view.dispatch(removeRteImage(editor.state, findPos(editor, 'image')));
  assert.equal(html(editor), '<p>ab</p>');
  assert.equal(createRteImageNode(editor.schema, { url: '' }), null);
});

// ── Source view ─────────────────────────────────────────────────────────────

test('opening and closing the source view emits nothing; a real edit emits once', () => {
  const editor = make(IMPORTED[0], { media: 'full' });
  const opened = html(editor);
  assert.equal(applySourceHtml(editor, opened, opened), false);
  assert.deepEqual(editor.updates, []);
  assert.equal(applySourceHtml(editor, opened, `${opened}<p>new</p>`), true);
  assert.equal(editor.updates.length, 1);
  assert.match(editor.updates[0], /<p>new<\/p>$/);
});

// ── Editor view ─────────────────────────────────────────────────────────────

test('node views show the resolved URL while the stored src stays relative', () => {
  const editor = make('<p><img class="rte-img rte-size-50" src="/uploads/content/a.webp" alt="a"></p><figure class="rte-figure"><img src="/uploads/content/b.webp" alt="b"><figcaption>c</figcaption></figure>', {
    media: 'images',
    resolveSrc: (src) => `https://api.shop.example${src}`,
    captionPlaceholder: 'Caption',
  });
  const dom = editor.view.dom;
  const inline = dom.querySelector('p > img[src]');
  const inFigure = dom.querySelector('figure > img');
  assert.equal(inline.getAttribute('src'), 'https://api.shop.example/uploads/content/a.webp');
  assert.equal(inline.className, 'rte-img rte-size-50');
  assert.equal(inFigure.getAttribute('src'), 'https://api.shop.example/uploads/content/b.webp');
  assert.equal(dom.querySelector('figcaption').getAttribute('data-placeholder'), 'Caption');
  assert.ok(!html(editor).includes('api.shop.example'));
});

// ── Review fixes (2026-12-05) ───────────────────────────────────────────────

const { syncRteContent } = await import('./schema.ts');
const { finishRtePlaceholderNode, rteContentGeneration } = await import('./uploadPlaceholder.ts');
const { isSimpleImageFigure } = await import('./imageNode.ts');

test('content sync: one editor for every locale tab always shows the active content', () => {
  const editor = make('<p>sv</p>', { media: 'full' });
  const last = { current: null };
  const emit = () => { last.current = html(editor); return last.current; };
  // Type on the primary tab: the form echoes X back, nothing is replaced.
  editor.commands.insertContentAt(3, ' typed');
  const x = emit();
  assert.equal(syncRteContent(editor, x, true, last), false);
  // Switch to the other locale, then back: both switches replace the document.
  const before = editor.updates.length;
  assert.equal(syncRteContent(editor, '<p>en text</p>', true, last), true);
  assert.equal(html(editor), '<p>en text</p>');
  assert.equal(syncRteContent(editor, x, true, last), true);
  assert.equal(html(editor), x);
  // Loading content is never an edit.
  assert.equal(editor.updates.length, before);

  // Copy from primary into an empty locale: the copied HTML equals what the
  // editor emitted last on the primary tab and must still be shown.
  assert.equal(syncRteContent(editor, '', true, last), true);
  assert.equal(editor.state.doc.textContent, '');
  assert.equal(syncRteContent(editor, x, true, last), true);
  assert.equal(html(editor), x);
});

test('upload finished after the content was switched: nothing lands in the other locale', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const editor = make('<p>sv</p>', {
    media: 'images',
    uploadImage: async () => { await gate; return { url: '/uploads/content/late.webp', width: 10, height: 10 }; },
  });
  const last = { current: null };
  const file = new window.File([new Uint8Array(4)], 'late.png', { type: 'image/png' });
  const running = uploadFilesIntoView(editor.view, [file], 2, { upload: async () => { await gate; return { url: '/uploads/content/late.webp' }; }, notify: (n) => editor.notices.push(n) });
  await tick();
  assert.equal(pendingRteUploads(editor.state), 1);
  const generation = rteContentGeneration(editor.view);
  const videoSpinner = beginRtePlaceholder(editor.view, 2);

  assert.equal(syncRteContent(editor, '<p>en text</p>', true, last), true);
  assert.notEqual(rteContentGeneration(editor.view), generation);
  release();
  await running;
  // Image: stored, not inserted, and the user is told.
  assert.equal(html(editor), '<p>en text</p>');
  assert.deepEqual(editor.notices.at(-1), { code: 'uploadDisplaced', name: 'late.png' });
  // Video: never inserted at the cursor of the other locale.
  const node = createRteVideoNode(make('', { media: 'full' }).schema, { src: '/uploads/content/v.mp4' });
  assert.equal(finishRtePlaceholderNode(editor.view, videoSpinner, node, generation), false);
  assert.equal(html(editor), '<p>en text</p>');
  assert.equal(pendingRteUploads(editor.state), 0);
  assert.equal(editor.updates.length, 0);
});

test('figure: a gallery, a second image or loose text is not folded into one figure', () => {
  const gallery = make(
    '<figure class="wp-block-gallery"><figure class="wp-block-image"><img src="/uploads/imports/a.webp" alt="A"></figure><figure class="wp-block-image"><img src="/uploads/imports/b.webp" alt="B"><figcaption>capB</figcaption></figure></figure>',
    { media: 'full' },
  );
  const g = html(gallery);
  assert.equal(count(g, /<img /g), 2);
  assert.match(g, /a\.webp/);
  assert.match(g, /<figure class="wp-block-image"><img src="\/uploads\/imports\/b\.webp" alt="B"[^>]*><figcaption>capB<\/figcaption><\/figure>/);
  assert.equal(count(roundTrip(g), /<img /g), 2);

  const loose = html(make('<figure><img src="/uploads/imports/a.webp" alt=""><p>Loose text</p></figure>', { media: 'full' }));
  assert.equal(count(loose, /<img /g), 1);
  assert.match(loose, /Loose text/);

  const two = html(make('<figure><img src="/uploads/imports/a.webp" alt=""><img src="/uploads/imports/b.webp" alt=""><figcaption>two</figcaption></figure>', { media: 'full' }));
  assert.equal(count(two, /<img /g), 2);
  assert.match(two, /two/);

  const el = (markup) => { const d = document.createElement('div'); d.innerHTML = markup; return d.firstElementChild; };
  assert.equal(isSimpleImageFigure(el('<figure><a href="/x"><img src="/a.webp"></a><figcaption>c</figcaption></figure>')), true);
  assert.equal(isSimpleImageFigure(el('<figure> <img src="/a.webp"> </figure>')), true);
  assert.equal(isSimpleImageFigure(el('<figure><table><tr><td><img src="/a.webp"></td></tr></table></figure>')), false);
  assert.equal(isSimpleImageFigure(el('<figure><img src="/a.webp"><figcaption>a</figcaption><figcaption>b</figcaption></figure>')), false);
});

test('settings: an alt-only or link-only change leaves the classes of an imported image alone', () => {
  const editor = make('<p>Text <img src="/uploads/imports/icon.webp" alt="" width="20" height="20"> more</p>', { media: 'images' });
  apply(editor, findPos(editor, 'image'), { alt: 'x', align: null, size: null, caption: false, href: '' });
  assert.equal(editor.updates.at(-1), '<p>Text <img src="/uploads/imports/icon.webp" alt="x" width="20" height="20" loading="lazy" decoding="async"> more</p>');
  apply(editor, findPos(editor, 'image'), { alt: 'x', align: null, size: null, caption: false, href: '/sida' });
  assert.ok(!editor.updates.at(-1).includes('rte-img'));
  // An imported figure keeps its own classes on an alt-only change too.
  const figure = make('<figure class="wp-caption"><img src="/uploads/imports/a.webp" alt=""><figcaption>c</figcaption></figure>', { media: 'images' });
  apply(figure, findPos(figure, 'figure'), { alt: 'y', align: null, size: null, caption: true, href: '' });
  assert.equal(figure.updates.at(-1), '<figure class="wp-caption"><img src="/uploads/imports/a.webp" alt="y" loading="lazy" decoding="async"><figcaption>c</figcaption></figure>');
  // A preset is what makes it an editor image.
  apply(figure, findPos(figure, 'figure'), { alt: 'y', align: 'center', size: null, caption: true, href: '' });
  assert.match(figure.updates.at(-1), /<figure class="rte-figure wp-caption rte-align-center"><img class="rte-img"/);
});

test('a text-only editor has no image settings (double-click does nothing)', () => {
  let opened = 0;
  const editor = make('<p><img src="/uploads/imports/a.webp" alt=""></p>', { media: 'none', onEditImage: undefined });
  editor.view.dom.querySelector('img').dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  assert.equal(opened, 0);
  const withDialog = make('<p><img src="/uploads/imports/a.webp" alt=""></p>', { media: 'images', onEditImage: () => { opened += 1; } });
  withDialog.view.dom.querySelector('img').dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  assert.equal(opened, 1);
});
