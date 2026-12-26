// Parity test of the newer checkout settings strings (product page look,
// legal links, {locale} placeholder).
// Run: node --experimental-strip-types --test src/lib/checkoutSettingsI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FOCUS_PRODUCT_LAYOUTS } from './checkoutSettings.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const messages = (locale) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../i18n/messages/${locale}.json`, import.meta.url)), 'utf8'));
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

const CHECKOUT = 'creator.settings.checkout';
const KEYS = [
  `${CHECKOUT}.legalLinks`,
  `${CHECKOUT}.legalLinksHint`,
  `${CHECKOUT}.external.focusLayout.label`,
  // Cache notification address of the external website.
  `${CHECKOUT}.external.revalidateUrl`,
  `${CHECKOUT}.external.revalidateUrlHint`,
  `${CHECKOUT}.external.revalidateHostNotAllowed`,
  `${CHECKOUT}.external.revalidatePlaceholderNotAllowed`,
  ...FOCUS_PRODUCT_LAYOUTS.flatMap((k) => [`${CHECKOUT}.external.focusLayout.${k}`, `${CHECKOUT}.external.focusLayout.${k}Hint`]),
  // Mandatory terms checkbox (M190): settings block and order card.
  ...[
    'toggle',
    'toggleHint',
    'termsUrl',
    'termsUrlHint',
    'privacyUrl',
    'privacyUrlHint',
    'refundUrl',
    'refundUrlHint',
    'optional',
    'version',
    'versionHint',
    'noticeLegalLine',
    'noticeKustom',
    'noticeEvidence',
    'keptWhileOff',
    'reasons.linkRequired',
    'reasons.linkInvalid',
    'reasons.httpsRequired',
    'reasons.linkTooLong',
    'reasons.versionRequired',
    'reasons.versionInvalid',
  ].map((k) => `${CHECKOUT}.terms.${k}`),
  ...[
    'title',
    'summary',
    'acceptedAt',
    'version',
    'text',
    'termsLink',
    'privacyLink',
    'refundLink',
    'source',
    'sourceCheckbox',
    'sourceKustom',
    'language',
    'ip',
    'browser',
    'fingerprint',
    'notRecorded',
    'none',
  ].map((k) => `creator.orderDetail.termsAcceptance.${k}`),
];

test('every key exists and is non-empty in all six locales', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const key of KEYS) {
      const v = get(m, key);
      assert.ok(typeof v === 'string' && v.trim(), `${locale}: ${key}`);
    }
  }
});

test('both return URL placeholders are named in the hint and in the error', () => {
  for (const locale of UI_LOCALES) {
    const ext = get(messages(locale), `${CHECKOUT}.external`);
    for (const text of [ext.returnUrlHint, ext.reasons.placeholder_not_allowed]) {
      assert.ok(text.includes('{order_number}') && text.includes('{locale}'), `${locale}: ${text}`);
    }
  }
});

test('terms checkbox: the two length messages keep their {max} argument and the blocks have the same keys', () => {
  const keysOf = (obj) => Object.entries(obj).flatMap(([k, v]) => (typeof v === 'object' ? keysOf(v).map((c) => `${k}.${c}`) : [k])).sort();
  const en = messages('en');
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    const terms = get(m, `${CHECKOUT}.terms`);
    assert.ok(terms.reasons.linkTooLong.includes('{max}'), locale);
    assert.ok(terms.reasons.versionInvalid.includes('{max}'), locale);
    assert.deepEqual(keysOf(terms), keysOf(get(en, `${CHECKOUT}.terms`)), locale);
    assert.deepEqual(
      keysOf(get(m, 'creator.orderDetail.termsAcceptance')),
      keysOf(get(en, 'creator.orderDetail.termsAcceptance')),
      locale,
    );
  }
});
