// Unit test of the Affiliates page helpers: URL state, settings, rate and
// money text (minor units, no float sums), share link, add form, response
// guards and friendly error keys. Invented round numbers only.
// Run: node --experimental-strip-types --test src/lib/affiliates.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AFFILIATE_ERROR_CODES,
  AFFILIATES_BASE,
  AFFILIATES_HREF,
  addAffiliateIssues,
  affiliateErrorKey,
  affiliateRowName,
  affiliateShareLink,
  affiliatesNavVisible,
  bpToPercentText,
  canMarkPaid,
  changedTotal,
  codeShapeIssue,
  commissionListQuery,
  createAffiliateBody,
  currentCode,
  emptyAddAffiliateForm,
  formatAffiliateMoney,
  isBalanceChanged,
  isCodeRateBp,
  isDefaultRateBp,
  isNegativeMoney,
  isPayoutDate,
  isPositiveMoney,
  isReasonValid,
  linkedBadgeName,
  linkedPromotionMap,
  localToday,
  minorToMoney,
  moneyToMinor,
  normalizeAffiliateCode,
  normalizeAffiliateList,
  normalizeAffiliatesSettings,
  pageMeta,
  parseAffiliatePageState,
  parseDiscountValue,
  parseHoldDays,
  parseMoneyInput,
  patchAffiliateParams,
  payoutListQuery,
  percentTextToBp,
  prepareAffiliatesSettings,
  sameAffiliatesSettings,
  suggestCode,
} from './affiliates.ts';

const ID = '11111111-2222-3333-4444-555555555555';
const parse = (qs) => parseAffiliatePageState(new URLSearchParams(qs));

// ─── URL state ──────────────────────────────────────────────────────────────

test('parseAffiliatePageState: defaults and valid values', () => {
  assert.deepEqual(parse(''), { tab: 'affiliates', customer: '', status: '', from: '', to: '', page: 1 });
  assert.deepEqual(parse(`tab=commissions&customer=${ID}&status=PENDING&from=2026-01-01&to=2026-02-28&page=3`), {
    tab: 'commissions',
    customer: ID,
    status: 'PENDING',
    from: '2026-01-01',
    to: '2026-02-28',
    page: 3,
  });
  assert.equal(parse('tab=payouts').tab, 'payouts');
});

test('parseAffiliatePageState: drops bad values', () => {
  const s = parse('tab=nope&customer=<x>&status=paid&from=2026-02-30&to=yesterday&page=-2');
  assert.deepEqual(s, { tab: 'affiliates', customer: '', status: '', from: '', to: '', page: 1 });
  assert.equal(parse('page=1.5').page, 1);
});

test('patchAffiliateParams: resets the page on a filter change and drops the default tab', () => {
  assert.equal(patchAffiliateParams('tab=commissions&page=4', { status: 'PAID' }), 'tab=commissions&status=PAID');
  assert.equal(patchAffiliateParams('tab=commissions&status=PAID', { page: '2' }), 'tab=commissions&status=PAID&page=2');
  assert.equal(patchAffiliateParams('tab=commissions', { tab: 'affiliates' }), '');
  assert.equal(patchAffiliateParams('status=PAID', { status: '' }), '');
});

test('list queries carry only the API filters', () => {
  const s = parse(`tab=commissions&customer=${ID}&status=VOID&from=2026-01-01&page=2`);
  assert.equal(commissionListQuery(s), `?page=2&limit=50&customer_id=${ID}&status=VOID&from=2026-01-01`);
  assert.equal(payoutListQuery(s), `?page=2&limit=50&customer_id=${ID}`);
  assert.equal(commissionListQuery(parse('')), '?page=1&limit=50');
  assert.deepEqual(pageMeta({ page: 1, limit: 50, total: 120 }), { page: 1, limit: 50, total: 120, totalPages: 3 });
  assert.equal(pageMeta({ page: 1, limit: 50, total: 0 }).totalPages, 1);
});

test('the routes and the page path', () => {
  assert.equal(AFFILIATES_BASE, '/stores/my/affiliates');
  assert.equal(AFFILIATES_HREF, '/creator/affiliates');
});

// ─── Menu rule ──────────────────────────────────────────────────────────────

test('affiliatesNavVisible: available or enabled, nothing for other stores', () => {
  assert.equal(affiliatesNavVisible(null), false);
  assert.equal(affiliatesNavVisible([{ key: 'reviews', available: true, enabled: true }]), false);
  assert.equal(affiliatesNavVisible([{ key: 'affiliates', available: false, enabled: false }]), false);
  assert.equal(affiliatesNavVisible([{ key: 'affiliates', available: true, enabled: false }]), true);
  assert.equal(affiliatesNavVisible([{ key: 'affiliates', available: false, enabled: true }]), true);
});

// ─── Settings ───────────────────────────────────────────────────────────────

test('normalizeAffiliatesSettings: defaults 14 / void / 1000 and range checks', () => {
  assert.deepEqual(normalizeAffiliatesSettings(null), { hold_days: 14, self_purchase: 'void', default_rate_bp: 1000 });
  assert.deepEqual(normalizeAffiliatesSettings({ hold_days: 0, self_purchase: 'count', default_rate_bp: 0 }), {
    hold_days: 0,
    self_purchase: 'count',
    default_rate_bp: 0,
  });
  assert.deepEqual(normalizeAffiliatesSettings({ hold_days: 91, self_purchase: 'x', default_rate_bp: 5001 }), {
    hold_days: 14,
    self_purchase: 'void',
    default_rate_bp: 1000,
  });
  assert.equal(normalizeAffiliatesSettings({ hold_days: 2.5 }).hold_days, 14);
  assert.equal(normalizeAffiliatesSettings({ hold_days: '30' }).hold_days, 14);
});

test('the settings body always holds all three keys', () => {
  const body = prepareAffiliatesSettings({ hold_days: 30, self_purchase: 'count', default_rate_bp: 1500 });
  assert.deepEqual(Object.keys(body).sort(), ['default_rate_bp', 'hold_days', 'self_purchase']);
  assert.ok(sameAffiliatesSettings(body, { hold_days: 30, self_purchase: 'count', default_rate_bp: 1500 }));
  assert.ok(!sameAffiliatesSettings(body, { ...body, hold_days: 31 }));
});

test('parseHoldDays: whole numbers 0..90 only', () => {
  assert.equal(parseHoldDays('0'), 0);
  assert.equal(parseHoldDays(' 90 '), 90);
  assert.equal(parseHoldDays('91'), null);
  assert.equal(parseHoldDays('1.5'), null);
  assert.equal(parseHoldDays(''), null);
  assert.equal(parseHoldDays('-1'), null);
});

// ─── Rate ───────────────────────────────────────────────────────────────────

test('rate text <-> basis points without float error', () => {
  assert.equal(bpToPercentText(1000), '10');
  assert.equal(bpToPercentText(1250), '12.5');
  assert.equal(bpToPercentText(5), '0.05');
  assert.equal(bpToPercentText(0), '0');
  assert.equal(percentTextToBp('10'), 1000);
  assert.equal(percentTextToBp('12,5'), 1250);
  assert.equal(percentTextToBp('0.07'), 7);
  assert.equal(percentTextToBp('33.33'), 3333);
  assert.equal(percentTextToBp('1.234'), null);
  assert.equal(percentTextToBp('abc'), null);
  assert.equal(percentTextToBp(''), null);
  for (const bp of [1, 99, 100, 1234, 5000]) assert.equal(percentTextToBp(bpToPercentText(bp)), bp);
});

test('a code rate is 1..5000, the store default 0..5000', () => {
  assert.ok(isCodeRateBp(1) && isCodeRateBp(5000));
  assert.ok(!isCodeRateBp(0) && !isCodeRateBp(5001) && !isCodeRateBp(null));
  assert.ok(isDefaultRateBp(0) && isDefaultRateBp(5000));
  assert.ok(!isDefaultRateBp(5001));
});

// ─── Money ──────────────────────────────────────────────────────────────────

test('moneyToMinor / minorToMoney are exact integer conversions', () => {
  assert.equal(moneyToMinor('72.00'), 7200);
  assert.equal(moneyToMinor('-14.40'), -1440);
  assert.equal(moneyToMinor('926', 0), 926);
  assert.equal(moneyToMinor('0.1'), 10);
  assert.equal(moneyToMinor('-0.00'), 0);
  assert.equal(moneyToMinor('1.005'), null);
  assert.equal(moneyToMinor('1.000'), 100);
  assert.equal(moneyToMinor('12e3'), null);
  assert.equal(moneyToMinor(null), null);
  assert.equal(minorToMoney(7200), '72.00');
  assert.equal(minorToMoney(-1440), '-14.40');
  assert.equal(minorToMoney(5), '0.05');
  assert.equal(minorToMoney(926, 0), '926');
  // 0.1 + 0.2 style sums stay exact on minor units.
  assert.equal(minorToMoney(moneyToMinor('0.10') + moneyToMinor('0.20')), '0.30');
});

test('sign helpers and the mark-paid rule', () => {
  assert.ok(isPositiveMoney('0.01'));
  assert.ok(!isPositiveMoney('0.00'));
  assert.ok(!isPositiveMoney('-1.00'));
  assert.ok(isNegativeMoney('-14.40'));
  assert.ok(!isNegativeMoney('0'));
  assert.ok(canMarkPaid({ pending: '0.00', available: '72.00', paid: '0.00' }));
  assert.ok(!canMarkPaid({ pending: '72.00', available: '0.00', paid: '0.00' }));
  assert.ok(!canMarkPaid({ pending: '0.00', available: '-14.40', paid: '72.00' }));
});

test('parseMoneyInput: comma or dot, currency decimals, never zero', () => {
  assert.equal(parseMoneyInput('14,40', 2, true), '14.40');
  assert.equal(parseMoneyInput('-50', 2, true), '-50.00');
  assert.equal(parseMoneyInput('-50', 2, false), null);
  assert.equal(parseMoneyInput('0', 2, true), null);
  assert.equal(parseMoneyInput('0.00', 2, true), null);
  assert.equal(parseMoneyInput('1.234', 2, true), null);
  assert.equal(parseMoneyInput('100', 0, false), '100');
  assert.equal(parseMoneyInput('100.5', 0, false), null);
  assert.equal(parseMoneyInput('123456789', 2, false), null);
  assert.equal(parseMoneyInput('99999999.99', 2, false), '99999999.99');
  assert.equal(parseMoneyInput('1 000', 2, false), '1000.00');
  assert.equal(parseMoneyInput('abc', 2, true), null);
});

test('formatAffiliateMoney keeps the wire decimals', () => {
  assert.equal(formatAffiliateMoney('72.00', 'EUR', 'en'), '€72.00');
  assert.equal(formatAffiliateMoney('-14.40', 'EUR', 'en'), '-€14.40');
  assert.equal(formatAffiliateMoney(null, 'EUR', 'en'), '–');
  assert.equal(formatAffiliateMoney('nope', 'EUR', 'en'), '–');
});

test('payout conflict helpers read the code and params.total', () => {
  const changed = { code: 'AFFILIATE_TOTAL_CHANGED', payload: { code: 'AFFILIATE_TOTAL_CHANGED', params: { total: '50.00' } } };
  assert.ok(isBalanceChanged(changed));
  assert.ok(isBalanceChanged({ code: 'AFFILIATE_NOTHING_DUE' }));
  assert.ok(!isBalanceChanged({ code: 'AFFILIATE_CUSTOMER_NOT_FOUND' }));
  assert.equal(changedTotal(changed), '50.00');
  assert.equal(changedTotal({ code: 'AFFILIATE_TOTAL_CHANGED', payload: { params: { total: 50 } } }), null);
  assert.equal(changedTotal(null), null);
});

// ─── Dates ──────────────────────────────────────────────────────────────────

test('payout date: a real day, not in the future', () => {
  assert.equal(localToday(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.ok(isPayoutDate('2026-01-05', '2026-01-05'));
  assert.ok(isPayoutDate('2025-12-31', '2026-01-05'));
  assert.ok(!isPayoutDate('2026-01-06', '2026-01-05'));
  assert.ok(!isPayoutDate('2026-02-30', '2026-12-31'));
  assert.ok(!isPayoutDate('', '2026-01-05'));
});

// ─── Codes and link ─────────────────────────────────────────────────────────

test('codes are upper case without whitespace; suggestions come from the name', () => {
  assert.equal(normalizeAffiliateCode(' sara 10 '), 'SARA10');
  assert.equal(normalizeAffiliateCode('x'.repeat(150)).length, 100);
  assert.equal(codeShapeIssue(''), 'EMPTY');
  assert.equal(codeShapeIssue('SARA'), null);
  assert.equal(suggestCode('Sara Ali'), 'SARA');
  assert.equal(suggestCode('Åsa Öberg'), 'ASA');
  assert.equal(suggestCode('سارة'), '');
});

test('affiliateShareLink: store base + ?param=CODE', () => {
  assert.equal(affiliateShareLink('https://shop.example/', 'SARA', 'ref'), 'https://shop.example/?ref=SARA');
  assert.equal(affiliateShareLink('https://shop.example/store?x=1#a', 'SARA', ''), 'https://shop.example/store/?coupon=SARA');
  assert.equal(affiliateShareLink('https://shop.example', 'A&B', 'bad param'), 'https://shop.example/?coupon=A%26B');
  assert.equal(affiliateShareLink(null, 'SARA', 'ref'), null);
  assert.equal(affiliateShareLink('https://shop.example', '', 'ref'), null);
});

// ─── Add form ───────────────────────────────────────────────────────────────

const settings = { hold_days: 14, self_purchase: 'void', default_rate_bp: 1000 };

test('the add form starts with the store default rate and a 0 discount', () => {
  const form = emptyAddAffiliateForm(settings);
  assert.equal(form.rate, '10');
  assert.equal(form.discount_value, '0');
  assert.equal(form.source, 'new');
  assert.equal(emptyAddAffiliateForm({ ...settings, default_rate_bp: 0 }).rate, '');
});

test('parseDiscountValue: 0 allowed, percent at most 100', () => {
  assert.equal(parseDiscountValue('0', 'percentage', 2), 0);
  assert.equal(parseDiscountValue('100', 'percentage', 2), 100);
  assert.equal(parseDiscountValue('100.01', 'percentage', 2), null);
  assert.equal(parseDiscountValue('12,5', 'percentage', 2), 12.5);
  assert.equal(parseDiscountValue('50', 'fixed', 2), 50);
  assert.equal(parseDiscountValue('50.5', 'fixed', 0), null);
  assert.equal(parseDiscountValue('-1', 'fixed', 2), null);
  assert.equal(parseDiscountValue('', 'fixed', 2), null);
});

test('addAffiliateIssues names every missing field in screen order', () => {
  const empty = { ...emptyAddAffiliateForm(settings), rate: '' };
  assert.deepEqual(
    addAffiliateIssues(empty, 2).map((i) => i.field),
    ['customer_id', 'label', 'code', 'rate'],
  );
  const ok = { ...emptyAddAffiliateForm(settings), customer_id: ID, label: 'Sara', code: 'sara' };
  assert.deepEqual(addAffiliateIssues(ok, 2), []);
  assert.deepEqual(addAffiliateIssues({ ...ok, discount_kind: 'percentage', discount_value: '150' }, 2).map((i) => i.key), ['discountPercent']);
  assert.deepEqual(addAffiliateIssues({ ...ok, rate: '60' }, 2).map((i) => i.key), ['rateRange']);
  assert.deepEqual(addAffiliateIssues({ ...ok, source: 'existing' }, 2).map((i) => i.key), ['couponRequired']);
  assert.deepEqual(addAffiliateIssues({ ...ok, label: 'x'.repeat(121) }, 2).map((i) => i.key), ['labelTooLong']);
});

test('createAffiliateBody sends exactly one of new_coupon / promotion_id', () => {
  const base = { ...emptyAddAffiliateForm(settings), customer_id: ID, label: ' Sara ', code: 'sara 1', rate: '12.5' };
  assert.deepEqual(createAffiliateBody(base, 2), {
    customer_id: ID,
    label: 'Sara',
    rate_bp: 1250,
    new_coupon: { code: 'SARA1', discount_kind: 'percentage', value: 0 },
  });
  const existing = createAffiliateBody({ ...base, source: 'existing', promotion_id: 'p1', note: ' hi ' }, 2);
  assert.deepEqual(existing, { customer_id: ID, label: 'Sara', rate_bp: 1250, note: 'hi', promotion_id: 'p1' });
  assert.ok(!('new_coupon' in existing));
});

test('isReasonValid: required, at most 500 characters', () => {
  assert.ok(isReasonValid('Cash refund'));
  assert.ok(!isReasonValid('   '));
  assert.ok(!isReasonValid('x'.repeat(501)));
});

// ─── Responses ──────────────────────────────────────────────────────────────

const row = (over = {}) => ({
  key: ID,
  customer: { id: ID, name: 'Sara Ali', email: 'sara@example.com' },
  codes: [
    { id: 'c2', code: 'SARA2', status: 'ENDED', label: 'Sara' },
    { id: 'c1', code: 'SARA', status: 'ACTIVE', label: 'Sara' },
  ],
  totals: { pending: '0.00', available: '72.00', paid: '0.00' },
  orders_count: 1,
  stale_pending_count: 0,
  missing_fx_count: 0,
  ...over,
});

test('normalizeAffiliateList guards a broken answer', () => {
  const empty = normalizeAffiliateList(null);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.app_enabled, false);
  assert.equal(empty.coupon_param, 'coupon');
  assert.deepEqual(empty.settings, settings);
  const list = normalizeAffiliateList({
    currency: 'SEK',
    app_enabled: true,
    coupon_autoapply: true,
    coupon_param: 'ref',
    settings: { hold_days: 30, self_purchase: 'count', default_rate_bp: 500 },
    has_unpaid_balance: true,
    items: [row(), { key: 'bad' }, null],
  });
  assert.equal(list.items.length, 1);
  assert.equal(list.coupon_param, 'ref');
  assert.equal(list.settings.hold_days, 30);
  assert.equal(list.has_unpaid_balance, true);
});

test('currentCode prefers the ACTIVE code; the row name falls back to the label', () => {
  assert.equal(currentCode(row()).code, 'SARA');
  assert.equal(currentCode(row({ codes: [] })), null);
  assert.equal(affiliateRowName(row()), 'Sara Ali');
  assert.equal(affiliateRowName(row({ customer: null })), 'Sara');
});

test('linkedPromotionMap: by promotion id, ACTIVE wins, junk ignored', () => {
  const map = linkedPromotionMap({
    items: [
      { promotion_id: 'p1', code_id: 'c1', label: 'Sara', customer_name: 'Sara Ali', status: 'ACTIVE' },
      { promotion_id: 'p1', code_id: 'c0', label: 'Old', customer_name: null, status: 'ENDED' },
      { promotion_id: 'p2', code_id: 'c2', label: 'Omar', customer_name: null, status: 'ENDED' },
      { code_id: 'x' },
      null,
    ],
  });
  assert.equal(map.size, 2);
  assert.equal(linkedBadgeName(map.get('p1')), 'Sara Ali');
  assert.equal(map.get('p1').status, 'ACTIVE');
  assert.equal(linkedBadgeName(map.get('p2')), 'Omar');
  assert.equal(linkedPromotionMap(null).size, 0);
});

// ─── Errors ─────────────────────────────────────────────────────────────────

test('affiliateErrorKey: translated codes only, else generic', () => {
  const has = (code) => AFFILIATE_ERROR_CODES.includes(code);
  assert.equal(affiliateErrorKey({ code: 'PROMOTION_COUPON_CODE_TAKEN' }, has), 'PROMOTION_COUPON_CODE_TAKEN');
  assert.equal(affiliateErrorKey({ code: 'SOMETHING_ELSE' }, has), 'generic');
  assert.equal(affiliateErrorKey(new Error('raw text'), has), 'generic');
  assert.equal(affiliateErrorKey(null, has), 'generic');
});
