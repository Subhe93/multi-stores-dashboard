// Unit test of the order terms-acceptance reader (M190).
// Run: node --experimental-strip-types --test src/lib/termsAcceptance.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTermsAcceptance, safeLinkHref } from './termsAcceptance.ts';

const FULL = {
  accepted_at: '2026-12-22T10:15:30.000Z',
  terms_url: 'https://mollstrands.se/kopvillkor',
  privacy_url: 'https://mollstrands.se/integritetspolicy',
  refund_url: null,
  terms_version: '2026-12',
  text: 'Jag godkänner köpvillkoren och har tagit del av integritetspolicyn',
  locale: 'sv',
  source: 'kustom',
  hash: 'a'.repeat(64),
  ip: '203.0.113.7',
  user_agent: 'Mozilla/5.0',
};

test('readTermsAcceptance: full object as the owner gets it', () => {
  assert.deepEqual(readTermsAcceptance(FULL), FULL);
});

test('readTermsAcceptance: orders without one, and unreadable values, give null', () => {
  for (const raw of [null, undefined, '', 'x', 5, [], {}, { accepted_at: '' }, { terms_url: 'https://a.se' }]) {
    assert.equal(readTermsAcceptance(raw), null);
  }
});

test('readTermsAcceptance: public projection and unknown values degrade to null fields', () => {
  const { ip, user_agent, hash, ...projection } = FULL;
  void ip; void user_agent; void hash;
  const read = readTermsAcceptance({ ...projection, source: 'voice', locale: 7, refund_url: 'https://a.se/retur' });
  assert.equal(read.ip, null);
  assert.equal(read.user_agent, null);
  assert.equal(read.hash, null);
  assert.equal(read.source, null);
  assert.equal(read.locale, null);
  assert.equal(read.refund_url, 'https://a.se/retur');
  assert.equal(readTermsAcceptance({ ...FULL, source: 'checkbox' }).source, 'checkbox');
});

test('safeLinkHref: only http(s) targets become links', () => {
  assert.equal(safeLinkHref('https://mollstrands.se/kopvillkor'), 'https://mollstrands.se/kopvillkor');
  assert.equal(safeLinkHref('http://a.se/x'), 'http://a.se/x');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '/legal/terms', '', null, undefined, 'not a url']) {
    assert.equal(safeLinkHref(bad), null, String(bad));
  }
});
