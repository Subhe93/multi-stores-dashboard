// Unit test of the provider custom-product review helpers (M183 C5):
// friendly errors, status labels, locale-aware dates, and the wiring of the
// two provider review pages.
// Run: node --experimental-strip-types --test src/lib/providerReviews.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CUSTOM_PRODUCT_STATUSES, customProductStatusKey, formatProviderDate, providerErrorKey } from './providerReviews.ts';

const source = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const en = JSON.parse(source('../i18n/messages/en.json'));

test('providerErrorKey: a translated code wins; anything else falls back to the page text', () => {
  const has = (code) => code === 'CUSTOM_PRODUCT_NOT_PENDING_REVIEW' || code === 'CUSTOM_PRODUCT_NOT_FOUND';
  assert.equal(providerErrorKey({ code: 'CUSTOM_PRODUCT_NOT_PENDING_REVIEW' }, has), 'CUSTOM_PRODUCT_NOT_PENDING_REVIEW');
  assert.equal(
    providerErrorKey(Object.assign(new Error('Only pending products can be approved'), { code: 'CUSTOM_PRODUCT_NOT_FOUND' }), has),
    'CUSTOM_PRODUCT_NOT_FOUND',
  );
  // Unknown code, raw message only, network failure, junk: the page fallback.
  assert.equal(providerErrorKey({ code: 'SOMETHING_NEW' }, has), null);
  assert.equal(providerErrorKey(new Error('Only PENDING_REVIEW products can be approved'), has), null);
  assert.equal(providerErrorKey(new TypeError('Failed to fetch'), has), null);
  for (const raw of [null, undefined, 'x', 42, [], { code: 5 }, { code: '' }]) assert.equal(providerErrorKey(raw, has), null);
});

test('customProductStatusKey: known statuses map to the custom-product labels', () => {
  for (const status of CUSTOM_PRODUCT_STATUSES) {
    const key = customProductStatusKey(status);
    assert.equal(key, `status_${status}`);
    assert.equal(typeof en.creator.editCustomProduct[key], 'string', key);
  }
  assert.equal(customProductStatusKey('HIDDEN'), null);
  assert.equal(customProductStatusKey(''), null);
  assert.equal(customProductStatusKey(null), null);
});

test('formatProviderDate: in the UI locale; missing or invalid values are a dash', () => {
  const iso = '2026-12-05T10:00:00.000Z';
  assert.equal(formatProviderDate(iso, 'en'), new Date(iso).toLocaleDateString('en', { day: '2-digit', month: 'short', year: 'numeric' }));
  assert.equal(formatProviderDate(iso, 'de'), new Date(iso).toLocaleDateString('de', { day: '2-digit', month: 'short', year: 'numeric' }));
  assert.notEqual(formatProviderDate(iso, 'sv'), formatProviderDate(iso, 'en'));
  assert.equal(formatProviderDate(null, 'en'), '—');
  assert.equal(formatProviderDate('', 'en'), '—');
  assert.equal(formatProviderDate('not a date', 'en'), '—');
  // A bad locale tag never throws.
  assert.equal(typeof formatProviderDate(iso, 'x_bad_locale!'), 'string');
});

test('the list page shows an error with retry instead of "all up to date" and formats dates per locale', () => {
  const page = source('../app/provider/reviews/page.tsx');
  assert.doesNotMatch(page, /console\.error/);
  assert.doesNotMatch(page, /'en-GB'/);
  assert.match(page, /formatProviderDate\(s, locale\)/);
  assert.match(page, /\) : error \? \(/);
  assert.match(page, /t\('reviewsLoadError'\)/);
  assert.match(page, /onClick=\{retry\}/);
  assert.match(page, /tc\('retry'\)/);
  // The error branch comes before the empty state.
  assert.ok(page.indexOf(') : error ? (') < page.indexOf('noPendingReviews'));
});

test('the detail page never shows raw API text and translates the status', () => {
  const page = source('../app/provider/reviews/[id]/page.tsx');
  assert.doesNotMatch(page, /err\??\.message/);
  assert.match(page, /describeError\(err, t\('failedToLoad'\)\)/);
  assert.match(page, /describeError\(err, t\('failedToApprove'\)\)/);
  assert.match(page, /describeError\(err, t\('failedToReject'\)\)/);
  assert.match(page, /\{statusLabel\(item\.status\)\}/);
  assert.doesNotMatch(page, /\{item\.status\}/);
});
