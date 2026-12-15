// Unit test of the tracking id rules (Tracking & cookies card).
// Run: node --experimental-strip-types --test src/lib/trackingIds.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GTM_MODES,
  TRACKING_ID_FIELDS,
  clarityPatch,
  gtmPatch,
  gtmPreviewUrl,
  isValidTrackingId,
  normalizeTrackingId,
  showClarityConsentWarning,
  showGtmGa4DoubleWarning,
  showGtmMissingIdWarning,
  toGtmMode,
} from './trackingIds.ts';

test('Clarity project id: 8-12 letters/digits, any case, empty clears', () => {
  for (const ok of ['sxtuobatm6', 'SXTUOBATM6', ' sxtuobatm6 ', 'abcd1234', 'abcdef123456', '']) {
    assert.equal(isValidTrackingId('clarity_project_id', ok), true, ok);
  }
  for (const bad of [
    'abc1234',
    'abcdefghij123',
    'sxtuo-atm6',
    'sxtuo atm6',
    'https://www.clarity.ms/tag/sxtuobatm6',
    '<script>(function(c,l,a,r,i,t,y){})</script>',
  ]) {
    assert.equal(isValidTrackingId('clarity_project_id', bad), false, bad);
  }
});

test('normalization: Clarity lower-cased, GA4/TikTok upper-cased, Meta as typed', () => {
  assert.equal(normalizeTrackingId('clarity_project_id', ' SXTUOBATM6 '), 'sxtuobatm6');
  assert.equal(normalizeTrackingId('ga4_measurement_id', ' g-abcd1234 '), 'G-ABCD1234');
  assert.equal(normalizeTrackingId('tiktok_pixel_id', 'cabcdefgh'), 'CABCDEFGH');
  assert.equal(normalizeTrackingId('meta_pixel_id', ' 12345 '), '12345');
});

test('the other id rules are unchanged', () => {
  assert.equal(isValidTrackingId('ga4_measurement_id', 'G-0LQ8TWPC6V'), true);
  assert.equal(isValidTrackingId('ga4_measurement_id', 'UA-1-1'), false);
  assert.equal(isValidTrackingId('meta_pixel_id', '1064861581891343'), true);
  assert.equal(isValidTrackingId('meta_pixel_id', 'abc'), false);
  assert.equal(isValidTrackingId('tiktok_pixel_id', 'short'), false);
});

test('clarityPatch: sent only when the id changed', () => {
  // Untouched (also when the parent did not seed the id): not sent.
  assert.deepEqual(clarityPatch('', ''), {});
  assert.deepEqual(clarityPatch('sxtuobatm6', 'sxtuobatm6'), {});
  assert.deepEqual(clarityPatch(' SXTUOBATM6 ', 'sxtuobatm6'), {});
  // Set, replaced, cleared.
  assert.deepEqual(clarityPatch('SXTUOBATM6', ''), { clarity_project_id: 'sxtuobatm6' });
  assert.deepEqual(clarityPatch('abcdefghij', 'sxtuobatm6'), { clarity_project_id: 'abcdefghij' });
  assert.deepEqual(clarityPatch('  ', 'sxtuobatm6'), { clarity_project_id: '' });
});

test('consent-off warning only with a Clarity id and consent off', () => {
  assert.equal(showClarityConsentWarning('sxtuobatm6', false), true);
  assert.equal(showClarityConsentWarning('sxtuobatm6', true), false);
  assert.equal(showClarityConsentWarning('', false), false);
  assert.equal(showClarityConsentWarning('  ', false), false);
});

// ── Google Tag Manager (M188) ────────────────────────────────────────────────

test('GTM container id: GTM-XXXX (4-12), any case, empty clears', () => {
  assert.ok(TRACKING_ID_FIELDS.includes('gtm_container_id'));
  for (const ok of ['GTM-WH48P24B', 'gtm-abc1', ' GTM-ABCDEFGHIJKL ', '']) {
    assert.equal(isValidTrackingId('gtm_container_id', ok), true, ok);
  }
  for (const bad of ['GTM-AB', 'GTM-ABCDEFGHIJKLM', 'G-ABC123', 'WH48P24B', 'GTM_ABCD', 'GTM-AB CD']) {
    assert.equal(isValidTrackingId('gtm_container_id', bad), false, bad);
  }
  assert.equal(normalizeTrackingId('gtm_container_id', ' gtm-wh48p24b '), 'GTM-WH48P24B');
});

test('GTM modes: off / preview / live, unknown falls back to off', () => {
  assert.deepEqual([...GTM_MODES], ['off', 'preview', 'live']);
  assert.equal(toGtmMode('live'), 'live');
  assert.equal(toGtmMode('preview'), 'preview');
  assert.equal(toGtmMode(undefined), 'off');
  assert.equal(toGtmMode('on'), 'off');
});

test('gtmPatch: only the changed keys', () => {
  assert.deepEqual(gtmPatch('', '', 'off', 'off'), {});
  assert.deepEqual(gtmPatch(' gtm-wh48p24b ', 'GTM-WH48P24B', 'live', 'live'), {});
  assert.deepEqual(gtmPatch('GTM-WH48P24B', '', 'off', 'off'), { gtm_container_id: 'GTM-WH48P24B' });
  assert.deepEqual(gtmPatch('GTM-WH48P24B', 'GTM-WH48P24B', 'preview', 'off'), { gtm_mode: 'preview' });
  assert.deepEqual(gtmPatch('gtm-abcd', 'GTM-WH48P24B', 'live', 'preview'), {
    gtm_container_id: 'GTM-ABCD',
    gtm_mode: 'live',
  });
  assert.deepEqual(gtmPatch('  ', 'GTM-WH48P24B', 'live', 'live'), { gtm_container_id: '' });
});

test('GTM warnings: mode on without id; GA4 + GTM both set', () => {
  assert.equal(showGtmMissingIdWarning('live', ''), true);
  assert.equal(showGtmMissingIdWarning('preview', '  '), true);
  assert.equal(showGtmMissingIdWarning('off', ''), false);
  assert.equal(showGtmMissingIdWarning('live', 'GTM-WH48P24B'), false);
  assert.equal(showGtmGa4DoubleWarning('G-ABCD1234', 'GTM-WH48P24B', 'live'), true);
  assert.equal(showGtmGa4DoubleWarning('G-ABCD1234', 'GTM-WH48P24B', 'off'), false);
  assert.equal(showGtmGa4DoubleWarning('', 'GTM-WH48P24B', 'live'), false);
  assert.equal(showGtmGa4DoubleWarning('G-ABCD1234', '', 'preview'), false);
});

test('gtmPreviewUrl appends ?gtm_preview=1 to the store base url', () => {
  assert.equal(gtmPreviewUrl('https://namz.se'), 'https://namz.se/?gtm_preview=1');
  assert.equal(gtmPreviewUrl('https://shopsdoor.com/store/namez-se/'), 'https://shopsdoor.com/store/namez-se/?gtm_preview=1');
});
