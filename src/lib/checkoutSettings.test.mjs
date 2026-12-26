// Unit test of the checkout settings form helpers (M5 W2-A).
// Run: node --experimental-strip-types --test src/lib/checkoutSettings.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CHECKOUT_SETTINGS,
  NAMEZ_RECOMMENDED,
  checkoutFormErrors,
  externalSiteNeedsReauth,
  externalRevalidateUrlProblem,
  externalUrlProblem,
  externalUrlRejection,
  parseCouponParams,
  sameCheckoutForm,
  TERMS_TEXT_FIELDS,
  termsCheckboxIssue,
  termsFieldProblems,
  termsLinkProblem,
  termsSettingsRejection,
  termsVersionProblem,
  toCheckoutBody,
  toCheckoutForm,
  withCheckoutLegalLinks,
  withExternalFocus,
  withExternalRevalidateUrl,
  withFocusProductLayout,
  withNoCustomerAccounts,
  withReturnLabel,
  withShippingEarly,
  withTermsCheckbox,
  withTermsField,
} from './checkoutSettings.ts';

test('toCheckoutForm: null / garbage → defaults; stored value → form', () => {
  const blank = toCheckoutForm(null);
  assert.deepEqual(blank, {
    after_add_to_cart: 'stay',
    phone_required: false,
    pay_button_label: {},
    coupon_param_text: 'coupon',
    coupon_autoapply: false,
    external_site_url: '',
    return_url: '',
    return_mode: 'button',
    back_label: {},
  });
  assert.deepEqual(toCheckoutForm('x'), blank);
  const namez = toCheckoutForm(NAMEZ_RECOMMENDED);
  assert.equal(namez.after_add_to_cart, 'checkout');
  assert.equal(namez.coupon_param_text, 'coupon, coupon1');
  assert.deepEqual(namez.pay_button_label, { sv: 'Betala med kort' });
});

test('toCheckoutBody: an untouched / all-default form saves null (G0)', () => {
  assert.equal(toCheckoutBody(toCheckoutForm(null)), null);
  assert.equal(toCheckoutBody({ ...toCheckoutForm(null), pay_button_label: { sv: '   ' }, coupon_param_text: ' coupon ' }), null);
});

test('toCheckoutBody: trims labels, parses params, fills defaults', () => {
  assert.deepEqual(toCheckoutBody(toCheckoutForm(NAMEZ_RECOMMENDED)), NAMEZ_RECOMMENDED);
  assert.deepEqual(
    toCheckoutBody({ ...toCheckoutForm(null), coupon_autoapply: true, coupon_param_text: '' }),
    { ...DEFAULT_CHECKOUT_SETTINGS, coupon_autoapply: true },
  );
});

test('parseCouponParams + checkoutFormErrors', () => {
  assert.deepEqual(parseCouponParams('coupon, coupon1 kampanj;coupon'), ['coupon', 'coupon1', 'kampanj']);
  assert.deepEqual(checkoutFormErrors(toCheckoutForm(null)), {});
  assert.deepEqual(checkoutFormErrors({ ...toCheckoutForm(null), coupon_param_text: 'ok, bad!key' }), { coupon_param: 'bad!key' });
  assert.deepEqual(checkoutFormErrors({ ...toCheckoutForm(null), pay_button_label: { sv: 'x'.repeat(61) } }), { pay_button_label: 'sv' });
});

// ── External website (headless booking P3) ──────────────────────────────────

const SITE = 'https://primatrafikskola.se/';
const withSite = (over = {}) => ({ ...toCheckoutForm(null), external_site_url: SITE, ...over });

test('P3: stores without a site keep the exact former body', () => {
  assert.deepEqual(toCheckoutBody(toCheckoutForm(NAMEZ_RECOMMENDED)), NAMEZ_RECOMMENDED);
  assert.equal('external_site_url' in toCheckoutBody({ ...toCheckoutForm(null), phone_required: true }), false);
  assert.equal(toCheckoutBody(toCheckoutForm(null), false), null);
});

test('P3: a site sends the four keys; clearing it sends null', () => {
  const stored = { external_site_url: SITE, return_url: 'https://primatrafikskola.se/tack?order={order_number}', return_mode: 'auto', back_label: { sv: 'Till skolan' } };
  const form = toCheckoutForm(stored);
  assert.equal(form.return_mode, 'auto');
  assert.deepEqual(toCheckoutBody(form, true), { ...DEFAULT_CHECKOUT_SETTINGS, ...stored });
  // Cleared with every other value at the default: null clears all.
  assert.equal(toCheckoutBody({ ...form, external_site_url: '', return_url: '' }, true), null);
  // Cleared while another value is set: explicit nulls.
  assert.deepEqual(toCheckoutBody({ ...form, external_site_url: '', return_url: '', phone_required: true }, true), {
    ...DEFAULT_CHECKOUT_SETTINGS,
    phone_required: true,
    external_site_url: null,
    return_url: null,
  });
  // Keys stored without a site are ignored by the form.
  assert.equal(toCheckoutForm({ return_mode: 'auto' }).return_mode, 'button');
});

test('P3: URL problems mirror the API reasons', () => {
  assert.equal(externalUrlProblem('http://a.se', false), 'https_required');
  assert.equal(externalUrlProblem('https://u:p@a.se', false), 'userinfo_not_allowed');
  assert.equal(externalUrlProblem('https://a.se:8443', false), 'port_not_allowed');
  assert.equal(externalUrlProblem('https://127.0.0.1', false), 'host_not_allowed');
  assert.equal(externalUrlProblem('https://localhost', false), 'host_not_allowed');
  assert.equal(externalUrlProblem('https://a.se/?o={order_number}', false), 'placeholder_not_allowed');
  assert.equal(externalUrlProblem('https://a.se/?o={order_number}', true), null);
  assert.equal(externalUrlProblem('https://a.se/?e={email}', true), 'placeholder_not_allowed');
  assert.equal(externalUrlProblem('https://{order_number}.a.se/', true), 'placeholder_not_allowed');
  assert.equal(externalUrlProblem('https://a.se/' + 'x'.repeat(600), false), 'too_long');
});

test('P3: return_url host must be the site host or its www twin', () => {
  assert.deepEqual(checkoutFormErrors(withSite({ return_url: 'https://www.primatrafikskola.se/tack' })), {});
  assert.deepEqual(checkoutFormErrors(withSite({ return_url: 'https://evil.se/tack' })), { return_url: 'host_not_allowed' });
  assert.deepEqual(checkoutFormErrors(withSite({ return_url: 'https://boka.primatrafikskola.se/' })), { return_url: 'host_not_allowed' });
  assert.deepEqual(checkoutFormErrors({ ...toCheckoutForm(null), return_url: 'https://a.se/' }), { return_url: 'external_site_url_required' });
  assert.deepEqual(checkoutFormErrors(withSite({ back_label: { sv: 'x'.repeat(61) } })), { back_label: 'sv' });
});

test('P3: re-auth only when the site is set or replaced', () => {
  const none = toCheckoutForm(null);
  const saved = withSite();
  assert.equal(externalSiteNeedsReauth(withSite(), none), true);
  assert.equal(externalSiteNeedsReauth(withSite({ external_site_url: 'https://primatrafikskola.se' }), saved), false);
  assert.equal(externalSiteNeedsReauth(withSite({ external_site_url: 'https://other.se' }), saved), true);
  assert.equal(externalSiteNeedsReauth({ ...saved, external_site_url: '' }, saved), false);
  assert.equal(externalSiteNeedsReauth(withSite({ return_url: 'https://primatrafikskola.se/tack' }), saved), false);
});

test('P3: API rejection is read from the error payload', () => {
  assert.deepEqual(
    externalUrlRejection({ code: 'CHECKOUT_EXTERNAL_URL_NOT_ALLOWED', payload: { field: 'return_url', reason: 'host_not_allowed' } }),
    { field: 'return_url', reason: 'host_not_allowed' },
  );
  assert.deepEqual(
    externalUrlRejection({ code: 'CHECKOUT_EXTERNAL_URL_NOT_ALLOWED', payload: { reason: 'weird' } }),
    { field: 'external_site_url', reason: 'invalid_url' },
  );
  assert.equal(externalUrlRejection({ code: 'OTHER' }), null);
});

// ── Focused storefront (external_focus) ─────────────────────────────────────

test('focus: stores that never had it send the former body, with or without a site', () => {
  // No site: nothing new, even with a stray flag in the form.
  assert.deepEqual(toCheckoutBody(toCheckoutForm(NAMEZ_RECOMMENDED)), NAMEZ_RECOMMENDED);
  assert.equal(toCheckoutBody({ ...toCheckoutForm(null), external_focus: true }), null);
  const noSite = toCheckoutBody({ ...toCheckoutForm(null), phone_required: true, external_focus: true });
  assert.equal('external_focus' in noSite, false);
  assert.equal('external_site_url' in noSite, false);
  // A site without the flag: exactly the P3 body (no external_focus key).
  const stored = { external_site_url: SITE, return_url: null, return_mode: 'button', back_label: null };
  const form = toCheckoutForm(stored);
  assert.equal('external_focus' in form, false);
  assert.deepEqual(toCheckoutBody(form, true), { ...DEFAULT_CHECKOUT_SETTINGS, ...stored });
  assert.deepEqual(toCheckoutBody(form, true, false), { ...DEFAULT_CHECKOUT_SETTINGS, ...stored });
});

test('focus: on sends true; turning a stored one off sends an explicit false', () => {
  const stored = { external_site_url: SITE, return_url: null, return_mode: 'button', back_label: null, external_focus: true };
  const form = toCheckoutForm(stored);
  assert.equal(form.external_focus, true);
  assert.deepEqual(toCheckoutBody(form, true, true), { ...DEFAULT_CHECKOUT_SETTINGS, ...stored });
  // Turned on for a store that has a site.
  const on = withExternalFocus(withSite(), true);
  assert.equal(toCheckoutBody(on, true, false).external_focus, true);
  // Turned off: the API keeps a stored value when the key is omitted.
  const off = withExternalFocus(form, false);
  assert.equal('external_focus' in off, false);
  assert.equal(toCheckoutBody(off, true, true).external_focus, false);
  // Never on and still off: no key.
  assert.equal('external_focus' in toCheckoutBody(off, true, false), false);
});

test('focus: clearing the site clears it (explicit nulls, no focus key)', () => {
  const stored = { external_site_url: SITE, external_focus: true };
  const form = { ...toCheckoutForm(stored), external_site_url: '', return_url: '' };
  assert.equal(toCheckoutBody(form, true, true), null);
  assert.deepEqual(toCheckoutBody({ ...form, phone_required: true }, true, true), {
    ...DEFAULT_CHECKOUT_SETTINGS,
    phone_required: true,
    external_site_url: null,
    return_url: null,
  });
});

test('focus: the form reads it only next to a site; the switch keeps a stable shape', () => {
  assert.equal('external_focus' in toCheckoutForm({ external_focus: true }), false);
  assert.equal('external_focus' in toCheckoutForm({ external_site_url: SITE, external_focus: 'yes' }), false);
  // Off -> on -> off returns to the saved shape, so the card is not "dirty".
  const saved = toCheckoutForm({ external_site_url: SITE });
  const toggled = withExternalFocus(withExternalFocus(saved, true), false);
  assert.equal(JSON.stringify(toggled), JSON.stringify(saved));
  const savedOn = toCheckoutForm({ external_site_url: SITE, external_focus: true });
  assert.equal(JSON.stringify(withExternalFocus(withExternalFocus(savedOn, false), true)), JSON.stringify(savedOn));
});

test('focus: API rejections map to a field and a known reason', () => {
  assert.deepEqual(
    externalUrlRejection({ code: 'CHECKOUT_EXTERNAL_URL_NOT_ALLOWED', payload: { field: 'external_site_url', reason: 'store_host_not_allowed' } }),
    { field: 'external_site_url', reason: 'store_host_not_allowed' },
  );
  // The switch without a site: shown under the website address field.
  assert.deepEqual(
    externalUrlRejection({ code: 'CHECKOUT_EXTERNAL_URL_NOT_ALLOWED', payload: { field: 'external_focus', reason: 'external_site_url_required' } }),
    { field: 'external_site_url', reason: 'external_site_url_required' },
  );
});

// ── Store without customer accounts (no_customer_accounts) ──────────────────

test('no accounts: stores that never used it keep the former form and body', () => {
  assert.equal('no_customer_accounts' in toCheckoutForm(null), false);
  assert.equal('no_customer_accounts' in toCheckoutForm({ no_customer_accounts: false }), false);
  assert.equal('no_customer_accounts' in toCheckoutForm({ no_customer_accounts: 'yes' }), false);
  assert.equal(toCheckoutBody(toCheckoutForm(null), false, false, {}), null);
  assert.deepEqual(toCheckoutBody(toCheckoutForm(NAMEZ_RECOMMENDED), false, false, {}), NAMEZ_RECOMMENDED);
  const body = toCheckoutBody({ ...toCheckoutForm(null), phone_required: true }, false, false, { noCustomerAccounts: false });
  assert.equal('no_customer_accounts' in body, false);
  assert.equal('return_label' in body, false);
});

test('no accounts: on sends the full default object plus the key, without a site', () => {
  const on = withNoCustomerAccounts(toCheckoutForm(null), true);
  assert.deepEqual(toCheckoutBody(on), { ...DEFAULT_CHECKOUT_SETTINGS, no_customer_accounts: true });
  assert.deepEqual(toCheckoutBody(on, false, false, { noCustomerAccounts: true }), {
    ...DEFAULT_CHECKOUT_SETTINGS,
    no_customer_accounts: true,
  });
  // Read back from the stored value, independent of a site.
  const form = toCheckoutForm({ no_customer_accounts: true });
  assert.equal(form.no_customer_accounts, true);
  assert.equal(form.external_site_url, '');
  // Clearing the site does not touch it.
  const stored = { external_site_url: SITE, no_customer_accounts: true };
  const cleared = { ...toCheckoutForm(stored), external_site_url: '' };
  assert.deepEqual(toCheckoutBody(cleared, true, false, { noCustomerAccounts: true }), {
    ...DEFAULT_CHECKOUT_SETTINGS,
    external_site_url: null,
    return_url: null,
    no_customer_accounts: true,
  });
});

test('no accounts: turning a stored one off sends false, or null when all is default', () => {
  const off = withNoCustomerAccounts(toCheckoutForm({ no_customer_accounts: true }), false);
  assert.equal('no_customer_accounts' in off, false);
  assert.equal(toCheckoutBody(off, false, false, { noCustomerAccounts: true }), null);
  assert.deepEqual(toCheckoutBody({ ...off, phone_required: true }, false, false, { noCustomerAccounts: true }), {
    ...DEFAULT_CHECKOUT_SETTINGS,
    phone_required: true,
    no_customer_accounts: false,
  });
  const withSiteOff = withNoCustomerAccounts(toCheckoutForm({ external_site_url: SITE, no_customer_accounts: true }), false);
  assert.equal(toCheckoutBody(withSiteOff, true, false, { noCustomerAccounts: true }).no_customer_accounts, false);
});

// ── Shipping cost on the product page (show_shipping_early) ────────────────

test('shipping early: absent unless literally true; former form and body unchanged', () => {
  for (const v of [undefined, false, 'yes', 1]) {
    assert.equal('show_shipping_early' in toCheckoutForm({ show_shipping_early: v }), false);
  }
  assert.equal('show_shipping_early' in toCheckoutForm(null), false);
  assert.equal(toCheckoutForm({ show_shipping_early: true }).show_shipping_early, true);
  assert.equal(toCheckoutBody(toCheckoutForm(null), false, false, {}), null);
  const body = toCheckoutBody({ ...toCheckoutForm(null), phone_required: true }, false, false, { shippingEarly: false });
  assert.equal('show_shipping_early' in body, false);
});

test('shipping early: on sends the key; off sends false only when stored', () => {
  const on = withShippingEarly(toCheckoutForm(null), true);
  assert.deepEqual(toCheckoutBody(on), { ...DEFAULT_CHECKOUT_SETTINGS, show_shipping_early: true });
  const off = withShippingEarly(toCheckoutForm({ show_shipping_early: true }), false);
  assert.equal('show_shipping_early' in off, false);
  assert.equal(toCheckoutBody(off, false, false, { shippingEarly: true }), null);
  assert.deepEqual(toCheckoutBody({ ...off, phone_required: true }, false, false, { shippingEarly: true }), {
    ...DEFAULT_CHECKOUT_SETTINGS,
    phone_required: true,
    show_shipping_early: false,
  });
  assert.equal('show_shipping_early' in toCheckoutBody({ ...off, phone_required: true }), false);
});

test('shipping early: toggling on and off keeps the saved form shape', () => {
  const saved = toCheckoutForm({ no_customer_accounts: true });
  const round = withShippingEarly(withShippingEarly(saved, true), false);
  assert.equal(sameCheckoutForm(saved, round), true);
  assert.equal(sameCheckoutForm(saved, withShippingEarly(saved, true)), false);
});

// ── Button text after payment (return_label) ────────────────────────────────

test('return label: a site without one keeps the exact P3 body', () => {
  const stored = { external_site_url: SITE, return_url: null, return_mode: 'button', back_label: { sv: 'Till skolan' } };
  const form = toCheckoutForm(stored);
  assert.equal('return_label' in form, false);
  assert.deepEqual(toCheckoutBody(form, true, false, {}), { ...DEFAULT_CHECKOUT_SETTINGS, ...stored });
  // A map with only blank entries counts as none.
  assert.equal('return_label' in toCheckoutForm({ external_site_url: SITE, return_label: { sv: '  ' } }), false);
  assert.equal('return_label' in toCheckoutBody({ ...form, return_label: { sv: '   ' } }, true, false, {}), false);
});

test('return label: sent trimmed with a site; null only to clear a stored one', () => {
  const stored = { external_site_url: SITE, return_url: null, return_mode: 'button', back_label: null, return_label: { sv: 'Till bokningsbekräftelsen' } };
  const form = toCheckoutForm(stored);
  assert.deepEqual(form.return_label, { sv: 'Till bokningsbekräftelsen' });
  assert.deepEqual(toCheckoutBody(form, true, false, { returnLabel: true }), { ...DEFAULT_CHECKOUT_SETTINGS, ...stored });
  const typed = withReturnLabel(withReturnLabel(withSite(), 'sv', '  Till bekräftelsen '), 'en', '   ');
  assert.deepEqual(toCheckoutBody(typed, true).return_label, { sv: 'Till bekräftelsen' });
  // Emptied: explicit null because one was stored.
  const emptied = withReturnLabel(form, 'sv', '');
  assert.equal('return_label' in emptied, false);
  assert.equal(toCheckoutBody(emptied, true, false, { returnLabel: true }).return_label, null);
  // Never stored and still empty: no key.
  assert.equal('return_label' in toCheckoutBody(emptied, true, false, { returnLabel: false }), false);
});

test('return label: ignored without a site and not sent when the site is cleared', () => {
  assert.equal('return_label' in toCheckoutForm({ return_label: { sv: 'Tillbaka' } }), false);
  const noSite = toCheckoutBody({ ...toCheckoutForm(null), phone_required: true, return_label: { sv: 'Tillbaka' } });
  assert.equal('return_label' in noSite, false);
  assert.equal(toCheckoutBody({ ...toCheckoutForm(null), return_label: { sv: 'Tillbaka' } }), null);
  const stored = { external_site_url: SITE, return_label: { sv: 'Tillbaka' } };
  const cleared = { ...toCheckoutForm(stored), external_site_url: '', return_url: '' };
  assert.equal(toCheckoutBody(cleared, true, false, { returnLabel: true }), null);
  assert.deepEqual(toCheckoutBody({ ...cleared, phone_required: true }, true, false, { returnLabel: true }), {
    ...DEFAULT_CHECKOUT_SETTINGS,
    phone_required: true,
    external_site_url: null,
    return_url: null,
  });
});

test('return label: too long is an error only next to a site', () => {
  assert.deepEqual(checkoutFormErrors(withSite({ return_label: { sv: 'x'.repeat(61) } })), { return_label: 'sv' });
  assert.deepEqual(checkoutFormErrors(withSite({ return_label: { sv: ` ${'x'.repeat(60)} ` } })), {});
  assert.deepEqual(checkoutFormErrors({ ...toCheckoutForm(null), return_label: { sv: 'x'.repeat(61) } }), {});
});

test('new options: the helpers keep a stable form shape', () => {
  const saved = toCheckoutForm({ external_site_url: SITE });
  // On -> off returns to the saved shape, so the card is not "dirty".
  assert.equal(JSON.stringify(withNoCustomerAccounts(withNoCustomerAccounts(saved, true), false)), JSON.stringify(saved));
  assert.equal(JSON.stringify(withReturnLabel(withReturnLabel(saved, 'sv', 'Tack'), 'sv', '')), JSON.stringify(saved));
  assert.equal(JSON.stringify(withReturnLabel(saved, null)), JSON.stringify(saved));
  // Toggling one option does not reorder the others.
  const full = toCheckoutForm({ external_site_url: SITE, external_focus: true, no_customer_accounts: true, return_label: { sv: 'Tack', en: 'Thanks' } });
  assert.equal(JSON.stringify(withExternalFocus(withExternalFocus(full, false), true)), JSON.stringify(full));
  assert.equal(JSON.stringify(withNoCustomerAccounts(withNoCustomerAccounts(full, false), true)), JSON.stringify(full));
  assert.equal(JSON.stringify(withReturnLabel(withReturnLabel(full, 'sv', ''), 'sv', 'Tack')), JSON.stringify(full));
  // No accounts needs no site.
  assert.deepEqual(withNoCustomerAccounts(toCheckoutForm(null), true), { ...toCheckoutForm(null), no_customer_accounts: true });
  assert.equal(withReturnLabel(full, null).no_customer_accounts, true);
});

test('sameCheckoutForm: a locale field typed into and emptied again is not a change', () => {
  const saved = toCheckoutForm({ external_site_url: SITE, back_label: { sv: 'Tillbaka' }, return_label: { sv: 'Tack' } });
  assert.equal(sameCheckoutForm(saved, saved), true);
  // Typed one character in the English field and deleted it.
  const touched = withReturnLabel(withReturnLabel(saved, 'en', 'x'), 'en', '');
  assert.deepEqual(touched.return_label, { sv: 'Tack', en: '' });
  assert.equal(sameCheckoutForm(touched, saved), true);
  assert.deepEqual(
    toCheckoutBody(touched, true, false, { returnLabel: true }),
    toCheckoutBody(saved, true, false, { returnLabel: true }),
  );
  // Same for the other label maps.
  assert.equal(sameCheckoutForm({ ...saved, back_label: { sv: 'Tillbaka', en: '' } }, saved), true);
  assert.equal(sameCheckoutForm({ ...saved, pay_button_label: { en: '  ' } }, saved), true);
  // Real edits are still changes.
  assert.equal(sameCheckoutForm(withReturnLabel(saved, 'en', 'Thanks'), saved), false);
  assert.equal(sameCheckoutForm(withReturnLabel(saved, 'sv', 'Tack!'), saved), false);
  assert.equal(sameCheckoutForm(withReturnLabel(saved, 'sv', ''), saved), false);
  assert.equal(sameCheckoutForm({ ...saved, back_label: {} }, saved), false);
  assert.equal(sameCheckoutForm(withNoCustomerAccounts(saved, true), saved), false);
  assert.equal(sameCheckoutForm({ ...saved, phone_required: true }, saved), false);
  // A form that never had the options compares as before.
  const blank = toCheckoutForm(null);
  assert.equal(sameCheckoutForm(blank, toCheckoutForm(null)), true);
  assert.equal(sameCheckoutForm({ ...blank, coupon_param_text: 'coupon, x' }, blank), false);
});

// ── Buyer's language on the return URL ({locale}) ──────────────────────────

test('locale placeholder: allowed in path, query and fragment of return_url only', () => {
  for (const url of [
    'https://a.se/?lang={locale}',
    'https://a.se/{locale}/tack',
    'https://a.se/tack#{locale}',
    'https://a.se/tack?order={order_number}&lang={locale}',
  ]) {
    assert.equal(externalUrlProblem(url, true), null, url);
    assert.equal(externalUrlProblem(url, false), 'placeholder_not_allowed', url);
  }
  for (const url of ['https://{locale}.a.se/', 'https://a.se/?l={lang}', 'https://a.se/?l={Locale}', 'https://a.se/?l={locale', 'https://a.se/?l={{locale}}']) {
    assert.equal(externalUrlProblem(url, true), 'placeholder_not_allowed', url);
  }
});

test('locale placeholder: the host rule still applies and the body keeps the text', () => {
  const url = 'https://www.primatrafikskola.se/{locale}/tack?order={order_number}';
  assert.deepEqual(checkoutFormErrors(withSite({ return_url: url })), {});
  assert.equal(toCheckoutBody(withSite({ return_url: url })).return_url, url);
  assert.deepEqual(checkoutFormErrors(withSite({ return_url: 'https://primatrafikskola.se.evil.se/?lang={locale}' })), {
    return_url: 'host_not_allowed',
  });
});

// ── Look of the focused product page (focus_product_layout) ────────────────

test('product look: absent unless goods next to a site; former form and body unchanged', () => {
  for (const v of [undefined, null, 'booking', 'GOODS', true]) {
    assert.equal('focus_product_layout' in toCheckoutForm({ external_site_url: SITE, focus_product_layout: v }), false);
  }
  assert.equal('focus_product_layout' in toCheckoutForm({ focus_product_layout: 'goods' }), false);
  const stored = { external_site_url: SITE, return_url: null, return_mode: 'button', back_label: null, external_focus: true };
  const body = toCheckoutBody(toCheckoutForm(stored), true, true, { focusProductLayout: false, legalLinks: false });
  assert.deepEqual(body, { ...DEFAULT_CHECKOUT_SETTINGS, ...stored });
});

test('product look: goods is sent; booking only resets a stored one', () => {
  const stored = { external_site_url: SITE, external_focus: true, focus_product_layout: 'goods' };
  const form = toCheckoutForm(stored);
  assert.equal(form.focus_product_layout, 'goods');
  assert.equal(toCheckoutBody(form, true, true, { focusProductLayout: true }).focus_product_layout, 'goods');
  const booking = withFocusProductLayout(form, 'booking');
  assert.equal('focus_product_layout' in booking, false);
  assert.equal(toCheckoutBody(booking, true, true, { focusProductLayout: true }).focus_product_layout, 'booking');
  assert.equal('focus_product_layout' in toCheckoutBody(booking, true, true), false);
  // Switching the focused storefront off and on keeps the choice.
  assert.equal(sameCheckoutForm(withExternalFocus(withExternalFocus(form, false), true), form), true);
  // Clearing the site sends no look: the API clears it with the site.
  const cleared = toCheckoutBody({ ...form, external_site_url: '', phone_required: true }, true, true, { focusProductLayout: true });
  assert.equal('focus_product_layout' in cleared, false);
});

// ── Terms and returns links at checkout (checkout_legal_links) ─────────────

test('legal links: absent unless literally true; on sends the key without a site', () => {
  for (const v of [undefined, null, false, 'yes', 1]) {
    assert.equal('checkout_legal_links' in toCheckoutForm({ checkout_legal_links: v }), false);
  }
  const on = withCheckoutLegalLinks(toCheckoutForm(null), true);
  assert.deepEqual(toCheckoutBody(on), { ...DEFAULT_CHECKOUT_SETTINGS, checkout_legal_links: true });
  assert.equal(toCheckoutForm({ checkout_legal_links: true }).checkout_legal_links, true);
});

test('legal links: off sends false only when stored, or null when all is default', () => {
  const off = withCheckoutLegalLinks(toCheckoutForm({ checkout_legal_links: true }), false);
  assert.equal('checkout_legal_links' in off, false);
  assert.equal(toCheckoutBody(off, false, false, { legalLinks: true }), null);
  assert.equal(toCheckoutBody({ ...off, phone_required: true }, false, false, { legalLinks: true }).checkout_legal_links, false);
  assert.equal('checkout_legal_links' in toCheckoutBody({ ...off, phone_required: true }), false);
});

test('product look and legal links: toggling any option keeps the saved shape', () => {
  const full = toCheckoutForm({
    external_site_url: SITE,
    external_focus: true,
    focus_product_layout: 'goods',
    no_customer_accounts: true,
    show_shipping_early: true,
    checkout_legal_links: true,
    return_label: { sv: 'Tack' },
    checkout_badge: 'swish',
    checkout_note: { sv: 'Kort' },
  });
  const same = (form) => assert.equal(JSON.stringify(form), JSON.stringify(full));
  same(withFocusProductLayout(withFocusProductLayout(full, 'booking'), 'goods'));
  same(withCheckoutLegalLinks(withCheckoutLegalLinks(full, false), true));
  same(withShippingEarly(withShippingEarly(full, false), true));
  same(withNoCustomerAccounts(withNoCustomerAccounts(full, false), true));
  assert.equal(sameCheckoutForm(full, withCheckoutLegalLinks(full, false)), false);
  assert.equal(sameCheckoutForm(full, withFocusProductLayout(full, 'booking')), false);
});

// ── Mandatory terms checkbox (M190) ────────────────────────────────────────

const TERMS = {
  terms_checkbox: true,
  terms_url: 'https://mollstrands.se/kopvillkor',
  privacy_url: '/legal/privacy',
  refund_url: 'https://mollstrands.se/retur',
  terms_version: '2026-12',
};

test('terms checkbox: a store without it keeps the former form and body', () => {
  const blank = toCheckoutForm(null);
  for (const k of ['terms_checkbox', ...TERMS_TEXT_FIELDS]) assert.equal(k in blank, false);
  assert.equal(toCheckoutBody(blank), null);
  for (const v of [undefined, null, false, 'yes', 1]) {
    assert.equal('terms_checkbox' in toCheckoutForm({ terms_checkbox: v }), false);
  }
  for (const v of [undefined, null, '', 5, {}]) assert.equal('terms_url' in toCheckoutForm({ terms_url: v }), false);
  assert.deepEqual(checkoutFormErrors(blank), {});
  assert.equal(termsCheckboxIssue(blank), null);
});

test('terms checkbox: stored value → form → body round trip, values trimmed', () => {
  const form = toCheckoutForm(TERMS);
  assert.deepEqual(
    Object.fromEntries(['terms_checkbox', ...TERMS_TEXT_FIELDS].map((k) => [k, form[k]])),
    TERMS,
  );
  assert.deepEqual(toCheckoutBody(form), { ...DEFAULT_CHECKOUT_SETTINGS, ...TERMS });
  const typed = withTermsField(withTermsField(form, 'terms_url', '  /villkor '), 'terms_version', ' v2 ');
  const body = toCheckoutBody(typed);
  assert.equal(body.terms_url, '/villkor');
  assert.equal(body.terms_version, 'v2');
  // The client never sends keys of another shape.
  assert.equal(typeof body.terms_checkbox, 'boolean');
});

test('terms checkbox: off keeps the links; clearing is sent only when stored', () => {
  const saved = toCheckoutForm(TERMS);
  const had = { termsCheckbox: true, termsUrl: true, privacyUrl: true, refundUrl: true, termsVersion: true };
  const off = withTermsCheckbox(saved, false);
  assert.equal('terms_checkbox' in off, false);
  assert.equal(off.terms_url, TERMS.terms_url);
  const offBody = toCheckoutBody(off, false, false, had);
  assert.equal(offBody.terms_checkbox, false);
  assert.equal(offBody.terms_url, TERMS.terms_url);
  assert.equal(offBody.terms_version, TERMS.terms_version);
  // Never stored: no explicit false / '' at all.
  const never = toCheckoutBody({ ...toCheckoutForm(null), phone_required: true });
  for (const k of ['terms_checkbox', ...TERMS_TEXT_FIELDS]) assert.equal(k in never, false);
  // Optional returns link emptied: '' clears the stored one.
  const noRefund = withTermsField(saved, 'refund_url', '');
  assert.equal('refund_url' in noRefund, false);
  assert.equal(toCheckoutBody(noRefund, false, false, had).refund_url, '');
  assert.equal('refund_url' in toCheckoutBody(noRefund), false);
  // Everything cleared on an otherwise default store: back to "no overrides".
  let cleared = withTermsCheckbox(saved, false);
  for (const k of TERMS_TEXT_FIELDS) cleared = withTermsField(cleared, k, '');
  assert.equal(toCheckoutBody(cleared, false, false, had), null);
  const clearedBody = toCheckoutBody({ ...cleared, phone_required: true }, false, false, had);
  assert.equal(clearedBody.terms_checkbox, false);
  for (const k of TERMS_TEXT_FIELDS) assert.equal(clearedBody[k], '');
});

test('terms checkbox: links stored with the checkbox off are not "default"', () => {
  const form = toCheckoutForm({ terms_url: '/legal/terms' });
  assert.deepEqual(toCheckoutBody(form), { ...DEFAULT_CHECKOUT_SETTINGS, terms_url: '/legal/terms' });
});

test('terms checkbox: toggling and retyping keeps the saved shape', () => {
  const full = toCheckoutForm({
    external_site_url: SITE,
    external_focus: true,
    checkout_legal_links: true,
    ...TERMS,
    return_label: { sv: 'Tack' },
    checkout_badge: 'swish',
    checkout_note: { sv: 'Kort' },
  });
  const same = (form) => assert.equal(JSON.stringify(form), JSON.stringify(full));
  same(withTermsCheckbox(withTermsCheckbox(full, false), true));
  for (const k of TERMS_TEXT_FIELDS) same(withTermsField(withTermsField(full, k, ''), k, TERMS[k]));
  same(withCheckoutLegalLinks(withCheckoutLegalLinks(full, false), true));
  same(withExternalFocus(withExternalFocus(full, false), true));
  assert.equal(sameCheckoutForm(full, withTermsCheckbox(full, false)), false);
  assert.equal(sameCheckoutForm(full, withTermsField(full, 'terms_version', '2027-01')), false);
  // Surrounding spaces are not a change; a space typed into an empty field is none either.
  assert.equal(sameCheckoutForm(full, withTermsField(full, 'terms_version', ' 2026-12 ')), true);
  const blank = toCheckoutForm(null);
  assert.equal(sameCheckoutForm(blank, withTermsField(blank, 'refund_url', ' ')), true);
});

test('terms checkbox: link rule mirrors the API', () => {
  for (const ok of ['https://mollstrands.se/kopvillkor', 'HTTPS://example.se', '/legal/terms', '/kopvillkor', '/a/b_c.d~e-f']) {
    assert.equal(termsLinkProblem(ok), null, ok);
  }
  assert.equal(termsLinkProblem('http://example.se/villkor'), 'https_required');
  for (const bad of [
    '//evil.example/terms',
    'javascript:alert(1)',
    'example.se/villkor',
    'https://user:pw@example.se/',
    'https://exa mple.se',
    '/legal/terms?x=1',
    '/legal/ terms',
    'https://',
  ]) {
    assert.equal(termsLinkProblem(bad), 'invalid_link', bad);
  }
  assert.equal(termsLinkProblem(''), 'required');
  assert.equal(termsLinkProblem(`https://example.se/${'a'.repeat(500)}`), 'too_long');
  assert.equal(termsVersionProblem('2026-12'), null);
  assert.equal(termsVersionProblem(' '), 'required');
  assert.equal(termsVersionProblem('x'.repeat(40)), null);
  assert.equal(termsVersionProblem('x'.repeat(41)), 'too_long');
  assert.equal(termsVersionProblem('v\u00011'), 'invalid_version');
});

test('terms checkbox: on needs both links and a version; returns link stays optional', () => {
  const on = withTermsCheckbox(toCheckoutForm(null), true);
  assert.deepEqual(termsFieldProblems(on), { terms_url: 'required', privacy_url: 'required', terms_version: 'required' });
  assert.deepEqual(termsCheckboxIssue(on), { field: 'terms_url', reason: 'required' });
  assert.equal(checkoutFormErrors(on).privacy_url, 'required');
  const filled = toCheckoutForm({ ...TERMS, refund_url: undefined });
  assert.deepEqual(checkoutFormErrors(filled), {});
  // A filled field is checked even while the checkbox is off.
  const offBad = withTermsField(toCheckoutForm(null), 'refund_url', 'http://example.se/retur');
  assert.deepEqual(termsFieldProblems(offBad), { refund_url: 'https_required' });
  const offEmpty = withTermsCheckbox(toCheckoutForm(TERMS), false);
  assert.deepEqual(termsFieldProblems(withTermsField(offEmpty, 'terms_url', '')), {});
});

test('terms checkbox: API refusal is mapped to its field', () => {
  const err = (message) => ({ code: 'STORE_CHECKOUT_SETTINGS_INVALID', message });
  assert.deepEqual(termsSettingsRejection(err('terms_checkbox requires privacy_url')), { field: 'privacy_url', reason: 'required' });
  assert.deepEqual(
    termsSettingsRejection(err('refund_url must be an https:// URL or a path starting with "/" (max 500 characters)')),
    { field: 'refund_url', reason: 'invalid_link' },
  );
  assert.deepEqual(termsSettingsRejection(err('terms_version must be 1 to 40 characters')), {
    field: 'terms_version',
    reason: 'invalid_version',
  });
  assert.equal(termsSettingsRejection(err('terms_checkbox must be a boolean')), null);
  assert.equal(termsSettingsRejection(err('unknown key "x"')), null);
  assert.equal(termsSettingsRejection({ code: 'OTHER', message: 'terms_checkbox requires terms_url' }), null);
  assert.equal(termsSettingsRejection(null), null);
});

// ── Cache notification address of the external website ─────────────────────

const RV_SITE = 'https://mollstrands.se';
const RV_ENDPOINT = 'https://mollstrands.se/api/revalidate';

test('external_revalidate_url: absent by default, read only next to a website address', () => {
  assert.equal('external_revalidate_url' in toCheckoutForm(null), false);
  assert.equal('external_revalidate_url' in toCheckoutForm({ external_site_url: RV_SITE }), false);
  assert.equal('external_revalidate_url' in toCheckoutForm({ external_site_url: RV_SITE, external_revalidate_url: '' }), false);
  assert.equal('external_revalidate_url' in toCheckoutForm({ external_revalidate_url: RV_ENDPOINT }), false);
  assert.equal(
    toCheckoutForm({ external_site_url: RV_SITE, external_revalidate_url: RV_ENDPOINT }).external_revalidate_url,
    RV_ENDPOINT,
  );
});

test('withExternalRevalidateUrl: typing and emptying gives the saved shape back', () => {
  const saved = withCheckoutLegalLinks(toCheckoutForm({ external_site_url: RV_SITE, checkout_badge: 'swish' }), true);
  const typed = withExternalRevalidateUrl(saved, RV_ENDPOINT);
  assert.equal(typed.external_revalidate_url, RV_ENDPOINT);
  assert.equal(sameCheckoutForm(typed, saved), false);
  const emptied = withExternalRevalidateUrl(typed, '');
  assert.equal('external_revalidate_url' in emptied, false);
  assert.equal(JSON.stringify(emptied), JSON.stringify(saved));
  // Same key order as a form read from the stored value.
  const stored = toCheckoutForm({ external_site_url: RV_SITE, external_revalidate_url: RV_ENDPOINT, checkout_badge: 'swish' });
  assert.equal(
    JSON.stringify(withExternalRevalidateUrl(toCheckoutForm({ external_site_url: RV_SITE, checkout_badge: 'swish' }), RV_ENDPOINT)),
    JSON.stringify(stored),
  );
  // Surrounding spaces are not an unsaved change.
  assert.equal(sameCheckoutForm(withExternalRevalidateUrl(stored, ` ${RV_ENDPOINT} `), stored), true);
  // The other option helpers keep it.
  assert.equal(withExternalFocus(stored, true).external_revalidate_url, RV_ENDPOINT);
  assert.equal(withNoCustomerAccounts(stored, true).external_revalidate_url, RV_ENDPOINT);
});

test('externalRevalidateUrlProblem: https only, no credentials, port, IP, placeholder or control character', () => {
  assert.equal(externalRevalidateUrlProblem(RV_ENDPOINT), null);
  assert.equal(externalRevalidateUrlProblem('https://www.mollstrands.se/api/revalidate?x=1'), null);
  assert.equal(externalRevalidateUrlProblem('http://mollstrands.se/api/revalidate'), 'https_required');
  assert.equal(externalRevalidateUrlProblem('mollstrands.se/api/revalidate'), 'https_required');
  assert.equal(externalRevalidateUrlProblem('https://user:pw@mollstrands.se/api'), 'userinfo_not_allowed');
  assert.equal(externalRevalidateUrlProblem('https://mollstrands.se:8443/api'), 'port_not_allowed');
  assert.equal(externalRevalidateUrlProblem('https://127.0.0.1/api'), 'host_not_allowed');
  assert.equal(externalRevalidateUrlProblem('https://[::1]/api'), 'host_not_allowed');
  assert.equal(externalRevalidateUrlProblem('https://localhost/api'), 'host_not_allowed');
  assert.equal(externalRevalidateUrlProblem('https://mollstrands.se/api?o={order_number}'), 'placeholder_not_allowed');
  assert.equal(externalRevalidateUrlProblem('https://mollstrands.se/a b'), 'invalid_url');
  assert.equal(externalRevalidateUrlProblem('https://mollstrands.se/a\\b'), 'invalid_url');
  assert.equal(externalRevalidateUrlProblem('https://mollstrands.se/a\u0001b'), 'invalid_url');
  assert.equal(externalRevalidateUrlProblem(`https://mollstrands.se/${'a'.repeat(500)}`), 'too_long');
});

test('checkoutFormErrors: the notification address must be on the website host', () => {
  const form = (site, endpoint) => withExternalRevalidateUrl(toCheckoutForm({ external_site_url: site }), endpoint);
  assert.deepEqual(checkoutFormErrors(form(RV_SITE, RV_ENDPOINT)), {});
  assert.deepEqual(checkoutFormErrors(form(RV_SITE, 'https://www.mollstrands.se/api/revalidate')), {});
  assert.deepEqual(checkoutFormErrors(form('https://www.mollstrands.se', RV_ENDPOINT)), {});
  assert.deepEqual(checkoutFormErrors(form(RV_SITE, 'https://api.mollstrands.se/revalidate')), {
    external_revalidate_url: 'host_not_allowed',
  });
  assert.deepEqual(checkoutFormErrors(form(RV_SITE, 'https://evil.example/api/revalidate')), {
    external_revalidate_url: 'host_not_allowed',
  });
  assert.deepEqual(checkoutFormErrors(form(RV_SITE, 'http://mollstrands.se/api/revalidate')), {
    external_revalidate_url: 'https_required',
  });
  // Without a website address the endpoint cannot be saved.
  assert.deepEqual(checkoutFormErrors({ ...form(RV_SITE, RV_ENDPOINT), external_site_url: '' }), {
    external_revalidate_url: 'external_site_url_required',
  });
  // An empty field is no error.
  assert.deepEqual(checkoutFormErrors(form(RV_SITE, '')), {});
});

test('toCheckoutBody: the notification address is sent when filled and cleared only when stored', () => {
  const base = toCheckoutForm({ external_site_url: RV_SITE });
  // A store that never used it keeps the former body.
  assert.equal('external_revalidate_url' in toCheckoutBody(base, true), false);
  // Filled → sent trimmed.
  assert.equal(
    toCheckoutBody(withExternalRevalidateUrl(base, `  ${RV_ENDPOINT} `), true).external_revalidate_url,
    RV_ENDPOINT,
  );
  // Emptied after it was stored → '' clears it; not stored → no key.
  assert.equal(toCheckoutBody(base, true, false, { externalRevalidateUrl: true }).external_revalidate_url, '');
  assert.equal('external_revalidate_url' in toCheckoutBody(base, true, false, { externalRevalidateUrl: false }), false);
  // Website address cleared: the API clears the endpoint with it; the key is not named.
  const cleared = toCheckoutBody({ ...base, external_site_url: '', phone_required: true }, true, false, {
    externalRevalidateUrl: true,
  });
  assert.equal(cleared.external_site_url, null);
  assert.equal('external_revalidate_url' in cleared, false);
  // The body round-trips through the form.
  const body = toCheckoutBody(withExternalRevalidateUrl(base, RV_ENDPOINT), true);
  assert.equal(toCheckoutForm(body).external_revalidate_url, RV_ENDPOINT);
});

test('externalUrlRejection: names the notification address field', () => {
  assert.deepEqual(
    externalUrlRejection({
      code: 'CHECKOUT_EXTERNAL_URL_NOT_ALLOWED',
      payload: { field: 'external_revalidate_url', reason: 'host_not_allowed' },
    }),
    { field: 'external_revalidate_url', reason: 'host_not_allowed' },
  );
  assert.deepEqual(
    externalUrlRejection({
      code: 'CHECKOUT_EXTERNAL_URL_NOT_ALLOWED',
      payload: { field: 'external_revalidate_url', reason: 'external_site_url_required' },
    }),
    { field: 'external_revalidate_url', reason: 'external_site_url_required' },
  );
});
