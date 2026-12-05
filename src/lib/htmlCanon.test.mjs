// M176 (R6): unsaved-changes detection for rich text that holds media.
// A change made from a dialog (focus outside the editor, same visible text)
// must count as an edit; a pure re-serialisation of the same content must not.
// Run: node --experimental-strip-types --test src/lib/htmlCanon.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasRichContent } from '@multi-stores/core/rich-content';
import { createHtmlCanon, htmlMediaSignature } from './useDirtyTracker.ts';

const IMG = '<p>a<img class="rte-img" src="/uploads/content/a.webp" alt="old" width="8" height="6"></p>';

/** True when the form would show the change as unsaved. */
function dirtyAfter(stored, emitted) {
  const canon = createHtmlCanon();
  canon.learn(stored, emitted);
  return canon.canon(emitted) !== canon.canon(stored);
}

test('a programmatic re-emission of text-only HTML is still learnt', () => {
  assert.equal(dirtyAfter('Hello', '<p>Hello</p>'), false);
  assert.equal(dirtyAfter('<p>Hello</p>', '<p>Hello!</p>'), true);
});

test('alt-only edit is dirty', () => {
  assert.equal(dirtyAfter(IMG, IMG.replace('alt="old"', 'alt="new"')), true);
});

test('link change is dirty: on an image and on text', () => {
  const linked = '<p><a href="/a"><img src="/uploads/content/a.webp" alt=""></a> <a href="/b">text</a></p>';
  assert.equal(dirtyAfter(linked, linked.replace('href="/a"', 'href="/c"')), true);
  assert.equal(dirtyAfter(linked, linked.replace('href="/b"', 'href="/d"')), true);
});

test('alignment, size, caption toggle and image removal are dirty', () => {
  assert.equal(dirtyAfter(IMG, IMG.replace('rte-img', 'rte-img rte-align-center')), true);
  assert.equal(dirtyAfter(IMG, IMG.replace('rte-img', 'rte-img rte-size-50')), true);
  assert.equal(dirtyAfter(IMG, '<p>a</p>'), true);
  assert.equal(
    dirtyAfter('<p><img src="/uploads/content/a.webp" alt=""></p>', '<figure class="rte-figure"><img src="/uploads/content/a.webp" alt=""><figcaption></figcaption></figure>'),
    true,
  );
});

test('embed and video changes are dirty', () => {
  const embed = '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" width="560" height="315"></iframe>';
  assert.equal(dirtyAfter(embed, embed.replace('abcdefghijk', 'ABCDEFGHIJK')), true);
  assert.equal(dirtyAfter('', embed), true);
  const video = '<video class="rte-video" src="/uploads/products/a.mp4" poster="/uploads/products/a.webp"></video>';
  assert.equal(dirtyAfter(video, video.replace('a.webp', 'b.webp')), true);
});

test('signature ignores attribute order, quoting and spacing, nothing else', () => {
  const a = '<img src="/uploads/a.webp" alt="x"  class="rte-img  rte-size-50">';
  const b = "<IMG class='rte-img rte-size-50' alt=x src=\"/uploads/a.webp\">";
  assert.equal(htmlMediaSignature(a), htmlMediaSignature(b));
  assert.notEqual(htmlMediaSignature(a), htmlMediaSignature(a.replace('alt="x"', 'alt="y"')));
  assert.equal(htmlMediaSignature('<p>plain <strong>text</strong></p>'), '');
  assert.equal(htmlMediaSignature(undefined), '');
  // A ">" inside a quoted attribute does not cut the tag short.
  assert.match(htmlMediaSignature('<img alt="a > b" src="/uploads/a.webp">'), /alt=a > b\|src=\/uploads\/a\.webp/);
});

test('blank detection: media-only descriptions are content (enable Save, are sent)', () => {
  for (const html of [
    '<p><img src="/uploads/content/a.webp" alt=""></p>',
    '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk"></iframe>',
    '<video class="rte-video" src="/uploads/products/a.mp4"></video>',
    '<figure class="rte-figure"><img src="/uploads/content/a.webp" alt=""><figcaption></figcaption></figure>',
  ]) {
    assert.equal(hasRichContent(html), true, html);
  }
  for (const html of ['', '<p></p>', '<p><br></p>', '<p>&nbsp;</p>']) assert.equal(hasRichContent(html), false, html);
});
