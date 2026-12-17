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
  ...FOCUS_PRODUCT_LAYOUTS.flatMap((k) => [`${CHECKOUT}.external.focusLayout.${k}`, `${CHECKOUT}.external.focusLayout.${k}Hint`]),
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
