// Upload rules of the media picker by folder (M179).
// Run: node --experimental-strip-types --test src/components/media/uploadPolicy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTENT_UPLOAD_FOLDER, GENERIC_UPLOAD_MAX_BYTES, policyMaxMb, uploadPolicyFor,
} from './uploadPolicy.ts';
import { RTE_IMAGE_MAX_BYTES, RTE_IMAGE_TYPES } from '../common/rte/contentImage.ts';

const MB = 1024 * 1024;
const file = (name, type, size = 1000) => ({ name, type, size });

test('content keeps the strict editor rule', () => {
  const p = uploadPolicyFor(CONTENT_UPLOAD_FOLDER);
  assert.equal(p.kind, 'content');
  assert.equal(p.maxBytes, RTE_IMAGE_MAX_BYTES);
  assert.equal(policyMaxMb(p), 15);
  assert.equal(p.accept, RTE_IMAGE_TYPES.join(','));
  assert.equal(p.check(file('a.png', 'image/png')), null);
  assert.equal(p.check(file('a.jpg', 'image/jpeg')), null);
  assert.equal(p.check(file('a.webp', 'image/webp')), null);
  assert.equal(p.check(file('a.svg', 'image/svg+xml')), 'type');
  assert.equal(p.check(file('a.pdf', 'application/pdf')), 'type');
  assert.equal(p.check(file('a.png', 'image/png', 15 * MB + 1)), 'size');
  assert.equal(p.check(file('a.png', 'image/png', 15 * MB)), null);
});

test('content sends a file name that follows the type', () => {
  const p = uploadPolicyFor('content');
  assert.equal(p.uploadName({ name: 'photo.jfif', type: 'image/jpeg' }), 'photo.jpg');
  assert.equal(p.uploadName({ name: 'photo.png', type: 'image/png' }), 'photo.png');
});

test('every other folder uses the generic rule', () => {
  for (const folder of ['products', 'custom-products', 'page-blocks', 'store-hero', '', undefined, null]) {
    const p = uploadPolicyFor(folder);
    assert.equal(p.kind, 'generic', String(folder));
    assert.equal(p.maxBytes, GENERIC_UPLOAD_MAX_BYTES);
    assert.equal(policyMaxMb(p), 50);
    assert.equal(p.check(file('a.png', 'image/png')), null);
    assert.equal(p.check(file('a.jpeg', 'image/jpeg')), null);
    assert.equal(p.check(file('a.webp', 'image/webp')), null);
    assert.equal(p.check(file('a.svg', 'image/svg+xml')), null);
    assert.equal(p.check(file('a.pdf', 'application/pdf')), 'type');
    assert.equal(p.check(file('a.mp4', 'video/mp4')), 'type');
    // Between the content cap and the generic cap.
    assert.equal(p.check(file('a.png', 'image/png', 20 * MB)), null);
    assert.equal(p.check(file('a.png', 'image/png', 50 * MB + 1)), 'size');
  }
});

test('the generic rule keeps the original file name', () => {
  const p = uploadPolicyFor('products');
  assert.equal(p.uploadName({ name: 'photo.jfif', type: 'image/jpeg' }), 'photo.jfif');
  assert.equal(p.uploadName({ name: 'My Photo.PNG', type: 'image/png' }), 'My Photo.PNG');
  assert.equal(p.uploadName({ name: '', type: 'image/png' }), 'image');
});

test('the generic rule reads the type from the extension when the browser gives none', () => {
  const p = uploadPolicyFor('products');
  assert.equal(p.check(file('a.svg', '')), null);
  assert.equal(p.check(file('a.JPG', '')), null);
  assert.equal(p.check(file('a.bin', '')), 'type');
  assert.equal(p.check(file('a', '')), 'type');
});

test('GIF is refused everywhere', () => {
  for (const folder of ['content', 'products', 'custom-fields', 'store-hero', 'anything']) {
    const p = uploadPolicyFor(folder);
    assert.equal(p.check(file('a.gif', 'image/gif')), 'gif', folder);
    assert.equal(p.check(file('a.gif', '')), 'gif', folder);
    assert.ok(!p.accept.includes('gif'), folder);
  }
});
