// Unit test of the coupon campaign link helpers (M182).
// Run: node --experimental-strip-types --test src/lib/campaignLink.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildCampaignLink,
  campaignAutoApplyOn,
  campaignLinkInactive,
  campaignLinkParam,
  normalizeCouponCode,
  promotionRequiresCode,
  promotionTakesCode,
  promotionTypeAllowed,
} from './campaignLink.ts';

test('promotionTakesCode / promotionRequiresCode: COUPON and FREE_SHIPPING only', () => {
  for (const type of ['COUPON', 'FREE_SHIPPING']) {
    assert.equal(promotionTakesCode(type), true);
    assert.equal(promotionRequiresCode(type), true);
  }
  for (const type of ['PERCENTAGE', 'FIXED_AMOUNT', 'BUY_X_GET_Y', 'BUNDLE', 'QUANTITY_DISCOUNT', 'FLASH_SALE', '', null, undefined]) {
    assert.equal(promotionTakesCode(type), false);
    assert.equal(promotionRequiresCode(type), false);
  }
});

test('normalizeCouponCode: upper case, whitespace removed', () => {
  assert.equal(normalizeCouponCode(' free ship 10\t'), 'FREESHIP10');
  assert.equal(normalizeCouponCode(''), '');
});

test('campaignLinkParam: first valid key, "coupon" by default', () => {
  assert.equal(campaignLinkParam(null), 'coupon');
  assert.equal(campaignLinkParam(undefined), 'coupon');
  assert.equal(campaignLinkParam({}), 'coupon');
  assert.equal(campaignLinkParam({ coupon_param: [] }), 'coupon');
  assert.equal(campaignLinkParam({ coupon_param: 'promo' }), 'coupon');
  assert.equal(campaignLinkParam({ coupon_param: ['promo', 'coupon'] }), 'promo');
  assert.equal(campaignLinkParam({ coupon_param: ['coupon', 'coupon1'] }), 'coupon');
  // Unusable entries are skipped, not emitted into the link.
  assert.equal(campaignLinkParam({ coupon_param: [42, 'a b', '', 'kod'] }), 'kod');
  assert.equal(campaignLinkParam({ coupon_param: ['a&b=c'] }), 'coupon');
});

test('campaignAutoApplyOn: only an explicit true', () => {
  assert.equal(campaignAutoApplyOn(null), false);
  assert.equal(campaignAutoApplyOn({}), false);
  assert.equal(campaignAutoApplyOn({ coupon_autoapply: false }), false);
  assert.equal(campaignAutoApplyOn({ coupon_autoapply: 'true' }), false);
  assert.equal(campaignAutoApplyOn({ coupon_autoapply: true }), true);
});

test('buildCampaignLink: store origin + ?<param>=<CODE>', () => {
  assert.equal(
    buildCampaignLink('https://shop.example.com', 'FREESHIP', null),
    'https://shop.example.com/?coupon=FREESHIP',
  );
  assert.equal(
    buildCampaignLink('https://demo.platform.test', 'FREESHIP', { coupon_param: ['kampanj', 'coupon'] }),
    'https://demo.platform.test/?kampanj=FREESHIP',
  );
});

test('buildCampaignLink: trailing slash, path, query and fragment of the base', () => {
  assert.equal(buildCampaignLink('https://shop.example.com/', 'A1', null), 'https://shop.example.com/?coupon=A1');
  assert.equal(buildCampaignLink('https://platform.test/store/demo/', 'A1', null), 'https://platform.test/store/demo/?coupon=A1');
  assert.equal(buildCampaignLink('https://shop.example.com/?x=1#top', 'A1', null), 'https://shop.example.com/?coupon=A1');
});

test('buildCampaignLink: the code is URL-encoded and trimmed', () => {
  assert.equal(buildCampaignLink('https://shop.example.com', ' 10%&OFF ', null), 'https://shop.example.com/?coupon=10%25%26OFF');
  const link = buildCampaignLink('https://shop.example.com', 'ÅÄÖ+1', null);
  assert.equal(new URL(link).searchParams.get('coupon'), 'ÅÄÖ+1');
});

test('buildCampaignLink: null without a code or a store URL', () => {
  assert.equal(buildCampaignLink('https://shop.example.com', '', null), null);
  assert.equal(buildCampaignLink('https://shop.example.com', '   ', null), null);
  assert.equal(buildCampaignLink('https://shop.example.com', null, null), null);
  assert.equal(buildCampaignLink(null, 'A1', null), null);
  assert.equal(buildCampaignLink('', 'A1', null), null);
});

test('campaignLinkInactive: status, dates and usage limit', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');
  const active = { status: 'ACTIVE', starts_at: '2026-06-01T00:00:00.000Z', expires_at: null, usage_limit: null, usage_count: 0 };
  assert.equal(campaignLinkInactive(active, now), false);
  assert.equal(campaignLinkInactive({ ...active, status: 'PAUSED' }, now), true);
  assert.equal(campaignLinkInactive({ ...active, status: 'EXPIRED' }, now), true);
  // Still ACTIVE by status, but past its expiry date.
  assert.equal(campaignLinkInactive({ ...active, expires_at: '2026-06-14T00:00:00.000Z' }, now), true);
  assert.equal(campaignLinkInactive({ ...active, expires_at: '2026-06-16T00:00:00.000Z' }, now), false);
  // Not started yet.
  assert.equal(campaignLinkInactive({ ...active, starts_at: '2026-06-16T00:00:00.000Z' }, now), true);
  // Usage limit reached / not reached / no limit.
  assert.equal(campaignLinkInactive({ ...active, usage_limit: 5, usage_count: 5 }, now), true);
  assert.equal(campaignLinkInactive({ ...active, usage_limit: 5, usage_count: 4 }, now), false);
  assert.equal(campaignLinkInactive({ ...active, usage_limit: 0, usage_count: 9 }, now), false);
  // Unreadable dates are ignored, a missing status is inactive.
  assert.equal(campaignLinkInactive({ ...active, expires_at: 'nope' }, now), false);
  assert.equal(campaignLinkInactive({}, now), true);
});

test('promotionTypeAllowed: FREE_SHIPPING on independent stores only', () => {
  assert.equal(promotionTypeAllowed('FREE_SHIPPING', 'INDEPENDENT'), true);
  assert.equal(promotionTypeAllowed('FREE_SHIPPING', 'MARKETPLACE'), false);
  assert.equal(promotionTypeAllowed('FREE_SHIPPING', null), false);
  for (const type of ['COUPON', 'PERCENTAGE', 'FIXED_AMOUNT', 'BUY_X_GET_Y']) {
    assert.equal(promotionTypeAllowed(type, 'MARKETPLACE'), true);
    assert.equal(promotionTypeAllowed(type, 'INDEPENDENT'), true);
  }
});

// Every string this feature adds exists, non-empty, in all six locales.
const NEW_KEYS = {
  promotionForm: [
    'freeShippingCodeRequired',
    'freeShippingCodeHint',
    'freeShippingAllMethodsHint',
    'freeShippingNoCodeTitle',
    'freeShippingNoCodeBody',
    'addCodeHint',
    'campaignLinkTitle',
    'campaignLinkDesc',
    'campaignLinkCopy',
    'campaignLinkCopied',
    'campaignLinkAutoApplyOff',
    'campaignLinkOpenSettings',
    'campaignLinkInactive',
  ],
  promotions: ['noCode', 'noCodeHint'],
};

test('i18n: the campaign link strings exist in all six locales', () => {
  for (const locale of ['en', 'ar', 'tr', 'de', 'fr', 'sv']) {
    const messages = JSON.parse(
      readFileSync(new URL(`../i18n/messages/${locale}.json`, import.meta.url), 'utf8'),
    );
    for (const code of [
      'PROMOTION_COUPON_CODE_TAKEN',
      'PROMOTION_FREE_SHIPPING_CODE_REQUIRED',
      'PROMOTION_FREE_SHIPPING_INDEPENDENT_ONLY',
    ]) {
      const value = messages.errors?.[code];
      assert.equal(typeof value, 'string', `${locale}: errors.${code}`);
      assert.notEqual(value.trim(), '', `${locale}: errors.${code}`);
    }
    for (const [group, keys] of Object.entries(NEW_KEYS)) {
      for (const key of keys) {
        const value = messages.creator?.[group]?.[key];
        assert.equal(typeof value, 'string', `${locale}: creator.${group}.${key}`);
        assert.notEqual(value.trim(), '', `${locale}: creator.${group}.${key}`);
      }
    }
  }
});
