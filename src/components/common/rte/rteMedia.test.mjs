// M176, second half: insert / edit of the embed (iframe) and uploaded-video
// nodes. The stored markup must match the sanitiser contract, survive the
// sanitiser's boolean-attribute form, and exist only in media="full".
// Fixtures are synthetic: shapes only, no store content.
// Run: node --experimental-strip-types --test src/components/common/rte/rteMedia.test.mjs
import './rteTestDom.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { Editor } = await import('@tiptap/core');
const { NodeSelection } = await import('@tiptap/pm/state');
const { buildRteExtensions, getRteHtml, applySourceHtml } = await import('./schema.ts');
const {
  createRteEmbedNode, createRteVideoNode, insertRteBlockNode, readRteEmbed, removeRteMediaNode,
  selectedRteEmbedPos, updateRteEmbed,
} = await import('./mediaNodes.ts');
const { beginRtePlaceholder, finishRtePlaceholderNode, pendingRteUploads, rteContentGeneration } = await import('./uploadPlaceholder.ts');

const editors = [];
function make(content, options = {}) {
  const updates = [];
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: buildRteExtensions({ preserve: true, media: 'full', placeholder: 'x', ...options }),
    content,
    onUpdate: ({ editor: e }) => updates.push(getRteHtml(e, true)),
  });
  editors.push(editor);
  return Object.assign(editor, { updates });
}
const html = (editor) => getRteHtml(editor, true);
/** What the API sanitiser stores: boolean attributes bare. */
const sanitised = (text) => text.replace(/ (allowfullscreen|controls|playsinline)=""/g, ' $1');
const posOf = (editor, name) => {
  let found = null;
  editor.state.doc.descendants((node, pos) => {
    if (found === null && node.type.name === name) found = pos;
    return found === null;
  });
  return found;
};

test.after(() => editors.forEach((e) => e.destroy()));

const POSTER = '/uploads/video-posters/0f8b2c4e-1a2b-4c3d-8e9f-a0b1c2d3e4f5.webp';
const YT = 'https://www.youtube-nocookie.com/embed/abcdefghijk';
const VIMEO = 'https://player.vimeo.com/video/123456789?h=abcdef1234&amp;dnt=1';
const VIDEO = `<video class="rte-video" src="/uploads/content/v.mp4" controls="" preload="metadata" playsinline="" poster="${POSTER}" width="1280" height="720"></video>`;

// ── Embed by link ───────────────────────────────────────────────────────────

test('embed insert: src is built from the URL the API returns, Vimeo hash kept (R4), poster as data-poster', () => {
  const editor = make('<p>ab</p>');
  // `POST /uploads/video-link` returns the canonical watch URL: https://vimeo.com/<id>/<hash>.
  const node = createRteEmbedNode(editor.schema, { url: 'https://vimeo.com/123456789/abcdef1234', title: 'T', poster: POSTER });
  const tr = editor.state.tr;
  assert.equal(insertRteBlockNode(tr, 2, node), true);
  editor.view.dispatch(tr);
  // In the middle of a line the line is split around the block.
  assert.equal(
    html(editor),
    `<p>a</p><iframe src="${VIMEO}" width="560" height="315" title="T" loading="lazy" allowfullscreen="" data-poster="${POSTER}"></iframe><p>b</p>`,
  );
  assert.equal(editor.updates.length, 1);
});

test('embed insert: at the start or end of a block nothing is split; no title and no poster are fine', () => {
  const editor = make('<p>ab</p>');
  const node = createRteEmbedNode(editor.schema, { url: 'https://www.youtube.com/watch?v=abcdefghijk' });
  const tr = editor.state.tr;
  assert.equal(insertRteBlockNode(tr, 3, node), true);
  editor.view.dispatch(tr);
  assert.equal(html(editor), `<p>ab</p><iframe src="${YT}" width="560" height="315" loading="lazy" allowfullscreen=""></iframe>`);
  // A poster outside the exact stored shape never becomes data-poster (R3).
  const bad = createRteEmbedNode(editor.schema, { url: 'https://youtu.be/abcdefghijk', poster: '/uploads/../x.webp' });
  assert.equal(bad.attrs.poster, null);
  assert.equal(createRteEmbedNode(editor.schema, { url: 'https://www.youtube.com/embed/videoseries?list=x' }), null);
});

test('embed and video: editor output -> sanitiser form -> editor gives the same document and HTML', () => {
  const source = `<p>a</p><iframe src="${VIMEO}" width="560" height="315" title="T" loading="lazy" allowfullscreen="" data-poster="${POSTER}"></iframe>${VIDEO}<p>b</p>`;
  const first = make(source);
  const out = html(first);
  assert.equal(out, source);
  const stored = sanitised(out);
  assert.ok(/ allowfullscreen data-poster=/.test(stored) && / controls preload=/.test(stored), stored);
  const second = make(stored);
  assert.deepEqual(second.getJSON(), first.getJSON());
  assert.equal(html(second), out);
});

test('embed edit: read, replace link and title, remove; other positions are refused', () => {
  const editor = make(`<p>a</p><iframe src="${YT}" title="Old" data-poster="${POSTER}"></iframe><p>b</p>`);
  const pos = posOf(editor, 'rteEmbed');
  assert.deepEqual(readRteEmbed(editor.state, pos), {
    pos, src: YT, url: 'https://www.youtube.com/watch?v=abcdefghijk', title: 'Old', poster: POSTER,
  });
  assert.equal(readRteEmbed(editor.state, 0), null);
  assert.equal(readRteEmbed(editor.state, 9999), null);
  assert.equal(selectedRteEmbedPos(editor.state), null);
  editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
  assert.equal(selectedRteEmbedPos(editor.state), pos);

  editor.view.dispatch(updateRteEmbed(editor.state, pos, { url: 'https://vimeo.com/123456789/abcdef1234', title: '', poster: null }));
  assert.equal(html(editor), `<p>a</p><iframe src="${VIMEO}" width="560" height="315" loading="lazy" allowfullscreen=""></iframe><p>b</p>`);
  assert.equal(updateRteEmbed(editor.state, pos, { url: 'https://example.com/v' }), null);
  assert.equal(updateRteEmbed(editor.state, 0, { url: 'https://youtu.be/abcdefghijk' }), null);

  assert.equal(removeRteMediaNode(editor.state, 0), null);
  editor.view.dispatch(removeRteMediaNode(editor.state, pos));
  assert.equal(html(editor), '<p>a</p><p>b</p>');
});

// ── Uploaded video ──────────────────────────────────────────────────────────

test('video upload: the spinner is not content; the <video> lands where it was, in contract markup', () => {
  const editor = make('<p>ab</p>');
  const id = beginRtePlaceholder(editor.view, 2);
  assert.equal(pendingRteUploads(editor.state), 1);
  assert.equal(html(editor), '<p>ab</p>');
  assert.equal(editor.updates.length, 0);
  // The user keeps typing in front of the spinner while the file uploads.
  editor.commands.insertContentAt(1, 'z');
  const node = createRteVideoNode(editor.schema, { src: '/uploads/content/v.mp4', poster: POSTER, width: 1280.4, height: 720 });
  assert.equal(finishRtePlaceholderNode(editor.view, id, node), true);
  assert.equal(pendingRteUploads(editor.state), 0);
  assert.equal(html(editor), `<p>za</p>${VIDEO}<p>b</p>`);
  assert.ok(!/autoplay|loop|muted|blob:/.test(html(editor)));
});

test('video upload: a failure removes the spinner without an edit; a lost spinner falls back to the cursor', () => {
  const editor = make('<p>ab</p>');
  const failed = beginRtePlaceholder(editor.view, 2);
  assert.equal(finishRtePlaceholderNode(editor.view, failed, null), false);
  assert.equal(pendingRteUploads(editor.state), 0);
  assert.equal(editor.updates.length, 0);

  const lost = beginRtePlaceholder(editor.view, 2);
  editor.commands.setContent('<p>c</p>');
  const node = createRteVideoNode(editor.schema, { src: '/uploads/content/v.mp4' });
  assert.equal(finishRtePlaceholderNode(editor.view, lost, node), true);
  assert.equal(count(html(editor), /<video /g), 1);
  assert.match(html(editor), /<video class="rte-video" src="\/uploads\/content\/v\.mp4" controls="" preload="metadata" playsinline=""><\/video>/);
});

test('video upload: surroundings deleted in the same content still falls back to the cursor', () => {
  const editor = make('<p>ab</p><p>cd</p>');
  const generation = rteContentGeneration(editor.view);
  const id = beginRtePlaceholder(editor.view, 2);
  // The user deletes the paragraph the spinner was in (same locale, same content).
  editor.commands.deleteRange({ from: 0, to: 4 });
  const node = createRteVideoNode(editor.schema, { src: '/uploads/content/v.mp4' });
  assert.equal(finishRtePlaceholderNode(editor.view, id, node, generation), true);
  assert.equal(count(html(editor), /<video /g), 1);
});

test('video node: only own-storage paths; a remote poster is not kept', () => {
  const editor = make('');
  assert.equal(createRteVideoNode(editor.schema, { src: 'https://cdn.example/v.mp4' }), null);
  assert.equal(createRteVideoNode(editor.schema, { src: '/uploads/../etc/v.mp4' }), null);
  assert.equal(createRteVideoNode(editor.schema, { src: 'blob:http://localhost/1' }), null);
  const node = createRteVideoNode(editor.schema, { src: '/uploads/content/v.mp4', poster: 'https://cdn.example/p.jpg', width: 0, height: null });
  assert.deepEqual({ ...node.attrs }, { src: '/uploads/content/v.mp4', poster: null, width: null, height: null, class: 'rte-video' });
});

// ── Other media modes (R1) ──────────────────────────────────────────────────

const CONTRACT = `<p>a</p><iframe src="${YT}" width="560" height="315" title="T" loading="lazy" allowfullscreen data-poster="${POSTER}"></iframe>`
  + '<video class="rte-video" src="/uploads/content/v.mp4" controls preload="metadata" playsinline></video><p>b</p>';

for (const media of ['images', 'none']) {
  test(`media="${media}": contract embed and video are dropped on load, in the source view and by the builders`, () => {
    const editor = make(CONTRACT, { media });
    assert.equal(html(editor), '<p>a</p><p>b</p>');
    assert.equal(applySourceHtml(editor, html(editor), `<p>c</p>${CONTRACT}`), true);
    assert.equal(html(editor), '<p>c</p><p>a</p><p>b</p>');
    assert.equal(createRteEmbedNode(editor.schema, { url: 'https://youtu.be/abcdefghijk' }), null);
    assert.equal(createRteVideoNode(editor.schema, { src: '/uploads/content/v.mp4' }), null);
    assert.equal(posOf(editor, 'rteEmbed'), null);
    assert.equal(posOf(editor, 'rteVideo'), null);
  });
}

test('legacy schema (preserve off) has no embed or video node either', () => {
  const editor = make(CONTRACT, { preserve: false, media: 'none' });
  assert.ok(!/<iframe|<video/.test(editor.getHTML()));
  assert.equal(createRteEmbedNode(editor.schema, { url: 'https://youtu.be/abcdefghijk' }), null);
});

// ── Editor view ─────────────────────────────────────────────────────────────

test('node views are a poster with a play badge: no iframe and no <video> in the editor', () => {
  const opened = [];
  const editor = make(CONTRACT.replace('playsinline>', `playsinline poster="${POSTER}">`), {
    resolveSrc: (src) => `https://api.shop.example${src}`,
    onEditEmbed: (pos) => opened.push(pos),
  });
  const dom = editor.view.dom;
  assert.equal(dom.querySelector('iframe'), null);
  assert.equal(dom.querySelector('video'), null);
  for (const selector of ['.rte-node-embed', '.rte-node-video']) {
    const box = dom.querySelector(selector);
    assert.equal(box.querySelector('img').getAttribute('src'), `https://api.shop.example${POSTER}`, selector);
    assert.ok(box.querySelector('.rte-node-media-play'), selector);
  }
  assert.equal(dom.querySelector('.rte-node-embed').getAttribute('data-kind'), 'youtube');
  assert.equal(dom.querySelector('.rte-node-embed .rte-node-media-label').textContent, 'T');
  // The stored HTML keeps relative paths.
  assert.ok(!html(editor).includes('api.shop.example'));
  // Double-click opens the link dialog of that embed.
  dom.querySelector('.rte-node-embed').dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  assert.deepEqual(opened, [posOf(editor, 'rteEmbed')]);
});

function count(text, re) {
  return (text.match(re) ?? []).length;
}
