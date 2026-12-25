// Feeds app, "single unit only": helpers of the pack-quantity option picker
// and parity of the feeds strings in all six dashboard locales.
// Run: node --experimental-strip-types --test src/lib/feedsSingleUnit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  SINGLE_UNIT_LIMITS,
  isSingleUnitSelected,
  normalizeSingleUnitOptions,
  sameSingleUnitOptions,
  singleUnitChoices,
  toggleSingleUnitOption,
} from './feedsSingleUnit.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const feeds = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`)).creator.feeds;

function leaves(node, prefix = '') {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node ?? {}).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const args = (text) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

test('normalize: trims, drops odd entries and duplicates, caps at the limit', () => {
  assert.deepEqual(normalizeSingleUnitOptions([' Antal ', 'antal', '', 7, 'x'.repeat(61), 'Pack']), ['Antal', 'Pack']);
  assert.deepEqual(normalizeSingleUnitOptions('Antal'), []);
  assert.deepEqual(normalizeSingleUnitOptions(undefined), []);
  assert.equal(normalizeSingleUnitOptions(['a', 'b', 'c', 'd', 'e', 'f']).length, SINGLE_UNIT_LIMITS.count);
});

test('toggle: adds, removes case-insensitively, never passes the cap', () => {
  assert.deepEqual(toggleSingleUnitOption([], 'Antal'), ['Antal']);
  assert.deepEqual(toggleSingleUnitOption(['Antal'], 'antal '), []);
  assert.deepEqual(toggleSingleUnitOption(['Antal'], '  '), ['Antal']);
  const full = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(toggleSingleUnitOption(full, 'f'), full);
  assert.deepEqual(toggleSingleUnitOption(full, 'C'), ['a', 'b', 'd', 'e']);
  assert.equal(isSingleUnitSelected(['Antal'], 'ANTAL'), true);
  assert.equal(isSingleUnitSelected(['Antal'], 'Färg'), false);
});

test('same: order and content', () => {
  assert.equal(sameSingleUnitOptions([], []), true);
  assert.equal(sameSingleUnitOptions(['a', 'b'], ['a', 'b']), true);
  assert.equal(sameSingleUnitOptions(['a', 'b'], ['b', 'a']), false);
  assert.equal(sameSingleUnitOptions(['a'], ['a', 'b']), false);
});

test('choices: store option names first, then selected names no product carries', () => {
  assert.deepEqual(singleUnitChoices(['Färg', 'Antal'], ['antal', 'Gammal']), ['Färg', 'Antal', 'Gammal']);
  assert.deepEqual(singleUnitChoices(null, ['Antal']), ['Antal']);
  assert.deepEqual(singleUnitChoices(undefined, []), []);
});

test('feeds strings: the same keys and ICU arguments in all six locales', () => {
  const en = feeds('en');
  const keys = leaves(en).sort();
  for (const key of [
    'settings.singleUnit',
    'settings.singleUnitHint',
    'settings.singleUnitTypedHint',
    'settings.singleUnitPlaceholder',
    'settings.singleUnitMax',
    'validate.multiPack',
  ]) {
    assert.ok(keys.includes(key), `en lacks ${key}`);
  }
  for (const locale of UI_LOCALES) {
    const tree = feeds(locale);
    assert.deepEqual(leaves(tree).sort(), keys, `${locale}: keys differ from en`);
    for (const key of keys) {
      const text = get(tree, key);
      assert.ok(typeof text === 'string' && text.trim() !== '', `${locale}.${key} is empty`);
      assert.deepEqual(args(text), args(get(en, key)), `${locale}.${key}: ICU arguments differ`);
    }
  }
});

test('the new strings are translated, not copied from English', () => {
  const en = feeds('en');
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const tree = feeds(locale);
    for (const key of ['settings.singleUnit', 'settings.singleUnitHint', 'settings.singleUnitTypedHint', 'validate.multiPack']) {
      assert.notEqual(get(tree, key), get(en, key), `${locale}.${key} is the English text`);
    }
  }
});
