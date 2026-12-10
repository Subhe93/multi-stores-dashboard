// Quote request screens (store app `catalog_quote`): the pure logic.
// Run: node --experimental-strip-types --test src/lib/quoteRequests.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  QUOTE_ERROR_CODES,
  QUOTE_MAX_RESENDS,
  QUOTE_PAGE_SIZE,
  QUOTE_SETTINGS_DEFAULTS,
  QUOTE_STATUSES,
  configuredPaymentMethods,
  defaultResendTarget,
  formatQuoteDay,
  formatQuoteMoney,
  isQuoteNotFound,
  normalizeQuoteCounts,
  normalizeQuoteDetail,
  quoteEstimateNoteKey,
  normalizeQuoteListItem,
  normalizeQuoteListPage,
  normalizeQuoteNewCount,
  normalizeQuoteSettings,
  prepareQuoteSettings,
  quoteCountsTotal,
  quoteErrorKey,
  quoteEventActorKey,
  quoteEventTextKey,
  quoteExportQuery,
  quoteListQuery,
  quoteNewBadge,
  quotePageCount,
  quotePaymentConfigPath,
  quotePrintChoiceKey,
  quoteReplyHref,
  quoteRequestsVisible,
  quoteSettingsIssues,
  quoteSettingsTabOf,
  quoteMailLocaleOf,
  QUOTE_SETTINGS_TABS,
  resendBlocker,
  sameQuoteSettings,
} from './quoteRequests.ts';

// ─── Visibility ──────────────────────────────────────────────────────────────

test('visible only while the app is available AND switched on', () => {
  const others = [{ key: 'reviews', available: true, enabled: true }];
  assert.equal(quoteRequestsVisible(null), false);
  assert.equal(quoteRequestsVisible(undefined), false);
  assert.equal(quoteRequestsVisible([]), false);
  assert.equal(quoteRequestsVisible(others), false);
  assert.equal(quoteRequestsVisible([...others, { key: 'catalog_quote', available: false, enabled: false }]), false);
  assert.equal(quoteRequestsVisible([...others, { key: 'catalog_quote', available: true, enabled: false }]), false);
  assert.equal(quoteRequestsVisible([...others, { key: 'catalog_quote', available: false, enabled: true }]), false);
  assert.equal(quoteRequestsVisible([...others, { key: 'catalog_quote', available: true, enabled: true }]), true);
});

// ─── List ────────────────────────────────────────────────────────────────────

const LIST_ROW = {
  id: 'r1',
  number: 'OF-2026-0001',
  status: 'NEW',
  created_at: '2026-12-09T10:00:00.000Z',
  company: 'Acme AB',
  name: 'Anna',
  email: 'anna@example.com',
  currency: 'SEK',
  total_pieces: 8,
  estimated_total: 837.5,
  mail_owner: 'SENT',
  mail_customer: 'NOT_SENT',
};

test('list item: named fields only, odd values fall back', () => {
  assert.deepEqual(normalizeQuoteListItem({ ...LIST_ROW, ip_hash: 'x', internal_note: 'secret' }), LIST_ROW);
  assert.equal(normalizeQuoteListItem({}), null);
  assert.equal(normalizeQuoteListItem(null), null);
  const odd = normalizeQuoteListItem({ id: 'r2', status: 'OTHER', mail_owner: 'WHAT', estimated_total: '12', total_pieces: Number.NaN });
  assert.equal(odd.status, 'NEW');
  assert.equal(odd.mail_owner, 'PENDING');
  assert.equal(odd.mail_customer, 'PENDING');
  assert.equal(odd.estimated_total, 0);
  assert.equal(odd.total_pieces, 0);
  assert.equal(odd.created_at, null);
});

test('list page: items, paging and a count for every state', () => {
  const page = normalizeQuoteListPage({ items: [LIST_ROW, { no: 'id' }], total: 41, page: 2, limit: 20, counts: { NEW: 2, WON: 1.9, SPAM: -3, OTHER: 9 } });
  assert.equal(page.items.length, 1);
  assert.equal(page.total, 41);
  assert.equal(page.page, 2);
  assert.equal(page.limit, 20);
  assert.deepEqual(page.counts, { NEW: 2, IN_PROGRESS: 0, QUOTED: 0, WON: 1, LOST: 0, SPAM: 0 });
  assert.equal(quoteCountsTotal(page.counts), 3);
  const empty = normalizeQuoteListPage('nope');
  assert.deepEqual(empty.items, []);
  assert.equal(empty.page, 1);
  assert.equal(empty.limit, QUOTE_PAGE_SIZE);
  assert.deepEqual(Object.keys(normalizeQuoteCounts(null)), [...QUOTE_STATUSES]);
});

test('list query: state, trimmed search, page and limit', () => {
  assert.equal(quoteListQuery({ status: '', q: '', page: 1 }), '?page=1&limit=20');
  assert.equal(quoteListQuery({ status: 'WON', q: '  acme ab ', page: 3 }), '?status=WON&q=acme+ab&page=3&limit=20');
  assert.equal(quoteListQuery({ status: 'BAD', q: '', page: 0 }), '?page=1&limit=20');
  assert.equal(quoteListQuery({ status: '', q: 'x'.repeat(500), page: 1 }).length, '?q='.length + 120 + '&page=1&limit=20'.length);
  assert.equal(quoteExportQuery(''), '');
  assert.equal(quoteExportQuery('SPAM'), '?status=SPAM');
  assert.equal(quoteExportQuery('BAD'), '');
  assert.equal(quotePageCount(0, 20), 1);
  assert.equal(quotePageCount(41, 20), 3);
});

test('menu badge: hidden at 0, capped at 99+', () => {
  assert.equal(normalizeQuoteNewCount({ count: 2 }), 2);
  assert.equal(normalizeQuoteNewCount({ count: -1 }), 0);
  assert.equal(normalizeQuoteNewCount({ count: '5' }), 0);
  assert.equal(normalizeQuoteNewCount(null), 0);
  assert.equal(quoteNewBadge(0), undefined);
  assert.equal(quoteNewBadge(Number.NaN), undefined);
  assert.equal(quoteNewBadge(1), '1');
  assert.equal(quoteNewBadge(99), '99');
  assert.equal(quoteNewBadge(100), '99+');
});

// ─── Detail ──────────────────────────────────────────────────────────────────

const RAW_DETAIL = {
  id: 'r1',
  number: 'OF-2026-0001',
  status: 'IN_PROGRESS',
  created_at: '2026-12-09T10:00:00.000Z',
  updated_at: '2026-12-09T11:00:00.000Z',
  contact: {
    name: 'Anna',
    company: 'Acme AB',
    org_number: '556000-0000',
    email: 'anna@example.com',
    phone: null,
    needed_by: '2027-01-15',
    print_choice: 'EMBROIDERY',
    message: 'Hello',
  },
  locale: 'sv',
  host: 'business.example',
  currency: 'SEK',
  total_pieces: 8,
  estimated_total: 837.5,
  pricing: { anything: true },
  internal_note: null,
  ip_hash: 'never shown',
  mail: {
    owner: { status: 'SENT', at: '2026-12-09T10:00:05.000Z', stale: false, resends: 1 },
    customer: { status: 'PENDING', at: null, stale: true, resends: 0 },
  },
  lines: [
    {
      id: 'l1',
      position: 0,
      product_id: 'p1',
      variant_id: 'v1',
      title: 'Polo',
      product_slug: 'polo',
      supplier_ref: 'PO660401',
      model_ref: '6604',
      colour: 'White',
      size: 'M',
      options: {},
      image_url: '/uploads/polo.jpg',
      quantity: 8,
      list_unit_price: 110,
      unit_price: 104.69,
      tier_label: '5%',
      tier_pct: 5,
      line_total: 837.5,
    },
    { title: 'no id' },
  ],
  events: [
    { id: 'e1', type: 'CREATED', actor_role: 'SYSTEM', by_me: false, data: null, created_at: '2026-12-09T10:00:00.000Z' },
    { id: 'e2', type: 'MAIL_OWNER', actor_role: 'SYSTEM', by_me: false, data: { target: 'owner', ok: true }, created_at: '2026-12-09T10:00:05.000Z' },
    { id: 'e3', type: 'STATUS', actor_role: 'OWNER', by_me: true, data: { from: 'NEW', to: 'IN_PROGRESS' }, created_at: '2026-12-09T11:00:00.000Z' },
    { id: 'e4', type: 'NOTE', actor_role: 'OWNER', by_me: false, data: { cleared: true, text: 'must not pass' }, created_at: '2026-12-09T11:01:00.000Z' },
    { id: 'e5', type: 'RESEND', actor_role: 'OWNER', by_me: true, data: { target: 'customer', ok: false }, created_at: '2026-12-09T11:02:00.000Z' },
    { id: 'e6', type: 'UNKNOWN', data: {} },
  ],
};

test('detail: named fields only; stale pending mail is "not sent"', () => {
  const d = normalizeQuoteDetail(RAW_DETAIL);
  assert.equal(d.number, 'OF-2026-0001');
  assert.equal(d.status, 'IN_PROGRESS');
  assert.equal(d.internal_note, '');
  assert.equal('pricing' in d, false);
  // Of the price snapshot only the tax mode is read; an unknown one is null.
  assert.equal(d.tax_mode, null);
  assert.equal(normalizeQuoteDetail({ ...RAW_DETAIL, pricing: { v: 1, band: 'none', tax_mode: 'EXCLUSIVE' } }).tax_mode, 'EXCLUSIVE');
  assert.equal(normalizeQuoteDetail({ ...RAW_DETAIL, pricing: { tax_mode: 'INCLUSIVE' } }).tax_mode, 'INCLUSIVE');
  assert.equal(normalizeQuoteDetail({ ...RAW_DETAIL, pricing: { tax_mode: 'x' } }).tax_mode, null);
  assert.equal(normalizeQuoteDetail({ ...RAW_DETAIL, pricing: null }).tax_mode, null);
  // The estimate note names VAT only when the mode is known.
  assert.equal(quoteEstimateNoteKey('EXCLUSIVE'), 'estimateNoteExcl');
  assert.equal(quoteEstimateNoteKey('INCLUSIVE'), 'estimateNoteIncl');
  assert.equal(quoteEstimateNoteKey(null), 'estimateNote');
  assert.equal('ip_hash' in d, false);
  assert.deepEqual(d.mail.owner, { state: 'SENT', at: '2026-12-09T10:00:05.000Z', resends: 1 });
  assert.deepEqual(d.mail.customer, { state: 'NOT_SENT', at: null, resends: 0 });
  assert.equal(d.lines.length, 1);
  assert.deepEqual(Object.keys(d.lines[0]).sort(), [
    'colour', 'id', 'image_url', 'line_total', 'list_unit_price', 'model_ref', 'quantity', 'size', 'supplier_ref', 'tier_label', 'tier_pct', 'title', 'unit_price',
  ]);
  assert.equal(d.events.length, 5);
  assert.deepEqual(d.events[2], {
    id: 'e3', type: 'STATUS', actor_role: 'OWNER', by_me: true, created_at: '2026-12-09T11:00:00.000Z', from: 'NEW', to: 'IN_PROGRESS', target: null, ok: null, cleared: false,
  });
  // The note text never travels in an event.
  assert.equal(JSON.stringify(d.events).includes('must not pass'), false);
  assert.equal(normalizeQuoteDetail({}), null);
  assert.equal(normalizeQuoteDetail(undefined), null);
});

test('events: one sentence key per row, and who did it', () => {
  const d = normalizeQuoteDetail(RAW_DETAIL);
  assert.deepEqual(d.events.map(quoteEventTextKey), ['created', 'mailOwnerSent', 'status', 'noteCleared', 'resendCustomerFailed']);
  assert.deepEqual(d.events.map(quoteEventActorKey), ['customer', 'system', 'you', 'owner', 'you']);
  const base = { from: null, to: null, target: null, ok: null, cleared: false };
  assert.equal(quoteEventTextKey({ ...base, type: 'STATUS' }), 'statusPlain');
  assert.equal(quoteEventTextKey({ ...base, type: 'NOTE' }), 'noteSaved');
  assert.equal(quoteEventTextKey({ ...base, type: 'MAIL_OWNER', ok: false }), 'mailOwnerFailed');
  assert.equal(quoteEventTextKey({ ...base, type: 'MAIL_CUSTOMER', ok: true }), 'mailCustomerSent');
  assert.equal(quoteEventTextKey({ ...base, type: 'MAIL_CUSTOMER', ok: false }), 'mailCustomerFailed');
  assert.equal(quoteEventTextKey({ ...base, type: 'RESEND', target: 'owner', ok: true }), 'resendOwnerSent');
  assert.equal(quoteEventTextKey({ ...base, type: 'RESEND', target: 'owner', ok: false }), 'resendOwnerFailed');
  assert.equal(quoteEventTextKey({ ...base, type: 'RESEND', target: 'customer', ok: true }), 'resendCustomerSent');
});

test('print choice: a known key or nothing', () => {
  assert.equal(quotePrintChoiceKey('PRINT'), 'PRINT');
  assert.equal(quotePrintChoiceKey('<b>x</b>'), null);
  assert.equal(quotePrintChoiceKey(null), null);
});

test('resend: limit per mail, no customer mail for spam', () => {
  const mail = (owner, customer, ownerState = 'SENT', customerState = 'SENT') => ({
    owner: { state: ownerState, at: null, resends: owner },
    customer: { state: customerState, at: null, resends: customer },
  });
  const fresh = { status: 'NEW', mail: mail(0, 0) };
  assert.equal(resendBlocker(fresh, 'owner'), null);
  assert.equal(resendBlocker(fresh, 'customer'), null);
  assert.equal(resendBlocker(fresh, 'both'), null);
  assert.equal(defaultResendTarget(fresh), 'owner');

  const ownerFull = { status: 'NEW', mail: mail(QUOTE_MAX_RESENDS, 0) };
  assert.equal(resendBlocker(ownerFull, 'owner'), 'limit');
  assert.equal(resendBlocker(ownerFull, 'both'), 'limit');
  assert.equal(defaultResendTarget(ownerFull), 'customer');

  const spam = { status: 'SPAM', mail: mail(0, 0) };
  assert.equal(resendBlocker(spam, 'customer'), 'spam');
  assert.equal(resendBlocker(spam, 'both'), 'spam');
  assert.equal(resendBlocker(spam, 'owner'), null);
  assert.equal(defaultResendTarget(spam), 'owner');

  // A failed customer mail is offered first when the owner mail went out.
  assert.equal(defaultResendTarget({ status: 'NEW', mail: mail(0, 0, 'SENT', 'FAILED') }), 'customer');
  assert.equal(defaultResendTarget({ status: 'SPAM', mail: mail(QUOTE_MAX_RESENDS, 0) }), null);
});

// ─── Errors ──────────────────────────────────────────────────────────────────

test('errors: a translated code, the rate limit, or the generic sentence; never raw text', () => {
  const has = (code) => QUOTE_ERROR_CODES.includes(code);
  const err = (code, status) => Object.assign(new Error('raw server text'), { code, status });
  assert.deepEqual(quoteErrorKey(err('QUOTE_RESEND_LIMIT', 409), has), { namespace: 'errors', key: 'QUOTE_RESEND_LIMIT' });
  assert.deepEqual(quoteErrorKey(err('SOMETHING_ELSE', 400), has), { namespace: 'errors', key: 'generic' });
  assert.deepEqual(quoteErrorKey(err(undefined, 429), has), { namespace: 'own', key: 'tooMany' });
  assert.deepEqual(quoteErrorKey(new Error('boom'), has), { namespace: 'errors', key: 'generic' });
  assert.deepEqual(quoteErrorKey('text', has), { namespace: 'errors', key: 'generic' });
  assert.deepEqual(quoteErrorKey(null, has), { namespace: 'errors', key: 'generic' });
  assert.equal(isQuoteNotFound(err('QUOTE_REQUEST_NOT_FOUND', 404)), true);
  assert.equal(isQuoteNotFound(err('QUOTE_UPDATE_FAILED', 500)), false);
  assert.equal(isQuoteNotFound(null), false);
});

// ─── Formatting ──────────────────────────────────────────────────────────────

test('money, day and reply link', () => {
  assert.match(formatQuoteMoney(837.5, 'SEK', 'en'), /837\.50/);
  assert.equal(formatQuoteMoney(10, '', 'en'), '10.00');
  assert.equal(formatQuoteMoney(10, 'not a code', 'en'), '10.00 not a code');
  assert.match(formatQuoteDay('2027-01-15', 'en'), /15/);
  assert.equal(formatQuoteDay('15/01/2027', 'en'), null);
  assert.equal(formatQuoteDay(null, 'en'), null);
  assert.equal(quoteReplyHref('anna@example.com', 'OF-2026-0001'), 'mailto:anna@example.com?subject=Re%3A%20OF-2026-0001');
  // A header cannot be smuggled in through the address.
  assert.equal(quoteReplyHref('a@b.se?cc=x', 'OF-1'), 'mailto:a@b.se%3Fcc%3Dx?subject=Re%3A%20OF-1');
  assert.equal(quoteReplyHref('a@b.se?cc=x@y.se', 'OF-1'), null);
  assert.equal(quoteReplyHref('not an address', 'OF-1'), null);
  assert.equal(quoteReplyHref('', 'OF-1'), null);
});

// ─── Settings ────────────────────────────────────────────────────────────────

test('settings: lenient read fills the defaults', () => {
  assert.deepEqual(normalizeQuoteSettings({}), QUOTE_SETTINGS_DEFAULTS);
  assert.deepEqual(normalizeQuoteSettings(null), QUOTE_SETTINGS_DEFAULTS);
  const s = normalizeQuoteSettings({
    mode: 'shop',
    price_visibility: 'login_only',
    org_number_required: true,
    form: { phone: 'required', needed_by: false, print_choice: 'yes' },
    privacy_path: '//evil.example',
    number_prefix: 'of',
    mail: { sv: { owner_subject: 'Ny {number}', nope: 'x' }, de: { owner_subject: 'x' } },
    // Phase 7: a stored band list that is not valid reads as "no bands".
    tiers: [1, 2],
  });
  assert.deepEqual(s.tiers, []);
  assert.equal(s.mode, 'catalog');
  assert.equal(s.price_visibility, 'public');
  assert.equal(s.org_number_required, true);
  assert.deepEqual(s.form, { phone: 'required', needed_by: false, print_choice: true });
  assert.equal(s.privacy_path, '/legal/privacy');
  assert.equal(s.number_prefix, 'OF');
  assert.equal(s.mail.sv.owner_subject, 'Ny {number}');
  assert.equal(s.mail.en.owner_subject, '');
  assert.deepEqual(Object.keys(s).sort(), ['form', 'from_basis', 'mail', 'mode', 'number_prefix', 'org_number_required', 'price_visibility', 'privacy_path', 'stock_display', 'stock_note', 'tier_scope', 'tiers']);
  assert.deepEqual(Object.keys(s.mail).sort(), ['en', 'sv']);
});

test('settings: what is sent holds exactly the keys the API validator knows', () => {
  const form = structuredClone(QUOTE_SETTINGS_DEFAULTS);
  form.number_prefix = ' nb ';
  form.privacy_path = ' /integritet ';
  form.mail.sv.owner_subject = '  Ny förfrågan {number}  ';
  form.mail.en.customer_intro = '   \n ';
  const sent = prepareQuoteSettings(form);
  assert.equal(sent.number_prefix, 'NB');
  assert.equal(sent.privacy_path, '/integritet');
  assert.equal(sent.mail.sv.owner_subject, 'Ny förfrågan {number}');
  assert.equal(sent.mail.en.customer_intro, '');
  assert.deepEqual(Object.keys(sent).sort(), ['form', 'from_basis', 'mail', 'mode', 'number_prefix', 'org_number_required', 'price_visibility', 'privacy_path', 'stock_display', 'stock_note', 'tier_scope', 'tiers']);
  assert.deepEqual(Object.keys(sent.form).sort(), ['needed_by', 'phone', 'print_choice']);
  for (const locale of ['sv', 'en']) {
    assert.deepEqual(Object.keys(sent.mail[locale]).sort(), ['customer_intro', 'customer_subject', 'owner_intro', 'owner_subject']);
  }
  // Saving and reading back leaves the form clean.
  assert.equal(sameQuoteSettings(normalizeQuoteSettings(sent), sent), true);
  assert.equal(sameQuoteSettings(sent, QUOTE_SETTINGS_DEFAULTS), false);
  assert.equal(sameQuoteSettings(structuredClone(QUOTE_SETTINGS_DEFAULTS), QUOTE_SETTINGS_DEFAULTS), true);
});

test('settings: a problem is named per field, in field order', () => {
  assert.deepEqual(quoteSettingsIssues(QUOTE_SETTINGS_DEFAULTS), []);
  const form = structuredClone(QUOTE_SETTINGS_DEFAULTS);
  form.privacy_path = 'https://example.com/privacy';
  form.number_prefix = 'OF1';
  form.mail.sv.owner_subject = 'x'.repeat(151);
  form.mail.sv.customer_subject = 'Hej <b>';
  form.mail.sv.customer_intro = 'Hej {name}';
  form.mail.en.owner_subject = 'New {order}';
  form.mail.en.owner_intro = 'y'.repeat(1001);
  assert.deepEqual(quoteSettingsIssues(form), [
    { field: 'quote-privacy-path', kind: 'privacyPath' },
    { field: 'quote-number-prefix', kind: 'prefix' },
    { field: 'quote-mail-sv-owner_subject', kind: 'subjectTooLong' },
    { field: 'quote-mail-sv-customer_subject', kind: 'subjectChars' },
    { field: 'quote-mail-sv-customer_intro', kind: 'customerPlaceholder' },
    { field: 'quote-mail-en-owner_subject', kind: 'placeholder' },
    { field: 'quote-mail-en-owner_intro', kind: 'introTooLong' },
  ]);
  // {company} is text typed by the visitor: emails to the store only.
  const company = structuredClone(QUOTE_SETTINGS_DEFAULTS);
  company.mail.sv.owner_subject = '{number} {store} {company}';
  company.mail.sv.owner_intro = '{company}';
  company.mail.en.customer_subject = 'Thanks {company}';
  company.mail.en.customer_intro = '{number} {store} {company}';
  assert.deepEqual(quoteSettingsIssues(company), [
    { field: 'quote-mail-en-customer_subject', kind: 'customerPlaceholder' },
    { field: 'quote-mail-en-customer_intro', kind: 'customerPlaceholder' },
  ]);
  company.mail.en.customer_subject = '{number}';
  company.mail.en.customer_intro = '{store}';
  assert.deepEqual(quoteSettingsIssues(company), []);
  const ok = structuredClone(QUOTE_SETTINGS_DEFAULTS);
  ok.number_prefix = 'nb';
  ok.privacy_path = '/sv/integritet';
  ok.mail.sv.owner_intro = 'Ny förfrågan {number} från {company} till {store}.\nRad två.';
  assert.deepEqual(quoteSettingsIssues(ok), []);
  for (const bad of ['', 'privacy', '/a b', '/a\\b', '//host']) {
    const f = structuredClone(QUOTE_SETTINGS_DEFAULTS);
    f.privacy_path = bad;
    assert.deepEqual(quoteSettingsIssues(f), [{ field: 'quote-privacy-path', kind: 'privacyPath' }], JSON.stringify(bad));
  }
});

test('settings tabs: every field id of an issue maps to the tab that shows it', () => {
  assert.deepEqual([...QUOTE_SETTINGS_TABS], ['general', 'form', 'prices', 'stock', 'mails']);
  const cases = {
    'quote-privacy-path': 'general',
    'quote-number-prefix': 'general',
    'quote-org-number-required': 'general',
    'quote-form-phone': 'form',
    'quote-form-needed-by': 'form',
    'quote-tier-1-upto': 'prices',
    'quote-tier-2-pct': 'prices',
    'quote-tier-add': 'prices',
    'quote-tier-scope': 'prices',
    'quote-from-basis': 'prices',
    'quote-stock-display': 'stock',
    'quote-stock-note-mode': 'stock',
    'quote-stock-note-ar': 'stock',
    'quote-mail-sv-owner_subject': 'mails',
    'quote-mail-en-customer_intro': 'mails',
  };
  for (const [field, tab] of Object.entries(cases)) assert.equal(quoteSettingsTabOf(field), tab, field);
  assert.equal(quoteMailLocaleOf('quote-mail-sv-owner_subject'), 'sv');
  assert.equal(quoteMailLocaleOf('quote-mail-en-customer_intro'), 'en');
  assert.equal(quoteMailLocaleOf('quote-number-prefix'), null);
  // Every issue the check can raise lands on a tab with its field.
  const f = structuredClone(QUOTE_SETTINGS_DEFAULTS);
  f.privacy_path = 'x';
  f.mail.en.owner_subject = 'a<b';
  assert.deepEqual(quoteSettingsIssues(f).map((i) => quoteSettingsTabOf(i.field)), ['general', 'mails']);
});

// ─── Payment-method warning ──────────────────────────────────────────────────

test('payment warning: every configured method is reported, unknown input reports nothing', () => {
  assert.equal(quotePaymentConfigPath('namez business'), '/payments/config?store=namez%20business');
  assert.deepEqual(configuredPaymentMethods({ stripeConfigured: false, kustomEnabled: false }, { cod_enabled: false }), []);
  assert.deepEqual(configuredPaymentMethods({ stripeConfigured: true, kustomEnabled: true }, { cod_enabled: true }), ['card', 'cod', 'kustom']);
  assert.deepEqual(configuredPaymentMethods({ stripeConfigured: true }, {}), ['card']);
  assert.deepEqual(configuredPaymentMethods({ kustomEnabled: true }, null), ['kustom']);
  assert.deepEqual(configuredPaymentMethods(null, { cod_enabled: true }), ['cod']);
  // Truthy but not `true` is not taken as configured.
  assert.deepEqual(configuredPaymentMethods({ stripeConfigured: 'yes', kustomEnabled: 1 }, { cod_enabled: 'true' }), []);
  assert.deepEqual(configuredPaymentMethods(undefined, undefined), []);
});
