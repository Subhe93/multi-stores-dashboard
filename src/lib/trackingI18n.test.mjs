// Parity test of the Google Tag Manager strings (M188) of the tracking card
// in all six dashboard locales.
// Run: node --experimental-strip-types --test src/lib/trackingI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GTM_MODES } from './trackingIds.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const messages = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`));
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

const NS = 'creator.settings.tracking';
const KEYS = [
  'gtm_container_id.label',
  'gtm_container_id.hint',
  'gtm_mode.label',
  ...GTM_MODES.map((m) => `gtm_mode.${m}`),
  'gtm_mode.offHelp',
  'gtm_mode.previewHelp',
  'gtm_mode.liveHelp',
  'gtm.previewLink',
  'gtm.previewLinkHint',
  'gtm.copy',
  'gtm.copied',
  'gtm.missingId',
  'gtm.ga4Double',
  'gtm.previewOnlySetup',
  'invalid.gtm_container_id',
  'invalid.gtm_mode',
];

test('every GTM tracking key exists and is non-empty in all six locales', () => {
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    for (const key of KEYS) {
      const v = get(m, `${NS}.${key}`);
      assert.equal(typeof v, 'string', `${locale}: ${NS}.${key}`);
      assert.ok(v.trim() !== '', `${locale}: ${NS}.${key} is empty`);
    }
  }
});

test('the preview help names the ?gtm_preview=1 parameter in every locale', () => {
  for (const locale of UI_LOCALES) {
    assert.ok(get(messages(locale), `${NS}.gtm_mode.previewHelp`).includes('?gtm_preview=1'), locale);
  }
});
