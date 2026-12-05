// M176: browser-side checks of an image before it is uploaded into rich text.
// Run: node --experimental-strip-types --test src/components/common/rte/contentImage.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RTE_IMAGE_MAX_BYTES,
  checkContentImage,
  contentImageType,
  dataUrlToFile,
  decodeImageDataUrl,
  isImageFile,
} from './contentImage.ts';

test('PNG, JPEG and WebP are accepted up to 15 MB', () => {
  for (const type of ['image/png', 'image/jpeg', 'image/webp', 'IMAGE/JPG']) {
    assert.equal(checkContentImage({ name: 'a', type, size: RTE_IMAGE_MAX_BYTES }), null, type);
  }
  assert.equal(RTE_IMAGE_MAX_BYTES, 15 * 1024 * 1024);
  assert.equal(checkContentImage({ name: 'a.png', type: 'image/png', size: RTE_IMAGE_MAX_BYTES + 1 }), 'size');
});

test('GIF has its own answer; SVG, PDF and unknown files are refused', () => {
  assert.equal(checkContentImage({ name: 'a.gif', type: 'image/gif', size: 1 }), 'gif');
  for (const [name, type] of [['a.svg', 'image/svg+xml'], ['a.pdf', 'application/pdf'], ['a.avif', 'image/avif'], ['a', '']]) {
    assert.equal(checkContentImage({ name, type, size: 1 }), 'type', name);
  }
});

test('the extension decides when the browser gives no type', () => {
  assert.equal(contentImageType({ name: 'Photo.JPG', type: '' }), 'image/jpeg');
  assert.equal(checkContentImage({ name: 'a.webp', type: '', size: 1 }), null);
  assert.equal(checkContentImage({ name: 'a.gif', type: '', size: 1 }), 'gif');
  assert.equal(isImageFile({ name: 'a.svg', type: 'image/svg+xml' }), true);
  assert.equal(isImageFile({ name: 'a.txt', type: 'text/plain' }), false);
});

test('data: URLs become files; anything that is not a base64 image is refused', () => {
  const file = dataUrlToFile('data:image/png;base64,iVBORw0KGgo=', 3);
  assert.equal(file.name, 'pasted-3.png');
  assert.equal(file.type, 'image/png');
  assert.equal(file.size, 8);
  assert.equal(dataUrlToFile('data:image/jpeg;base64,/9j/4AA=').name, 'pasted-1.jpg');
  assert.equal(decodeImageDataUrl('data:text/html;base64,PGI+'), null);
  assert.equal(decodeImageDataUrl('data:image/svg+xml;utf8,<svg/>'), null);
  assert.equal(decodeImageDataUrl('https://example.com/a.png'), null);
});

test('the upload name follows the type (the server decides by extension)', async () => {
  const { contentImageUploadName } = await import('./contentImage.ts');
  assert.equal(contentImageUploadName({ name: 'photo.jfif', type: 'image/jpeg' }), 'photo.jpg');
  assert.equal(contentImageUploadName({ name: 'Photo.JPEG', type: 'image/jpeg' }), 'Photo.JPEG');
  assert.equal(contentImageUploadName({ name: 'image', type: 'image/png' }), 'image.png');
  assert.equal(contentImageUploadName({ name: '', type: 'image/webp' }), 'image.webp');
  assert.equal(contentImageUploadName({ name: 'a.png', type: 'image/webp' }), 'a.webp');
  assert.equal(contentImageUploadName({ name: 'a.webp', type: '' }), 'a.webp');
  // Not an accepted image: left as it is (the pre-check refuses it anyway).
  assert.equal(contentImageUploadName({ name: 'a.svg', type: 'image/svg+xml' }), 'a.svg');
});
