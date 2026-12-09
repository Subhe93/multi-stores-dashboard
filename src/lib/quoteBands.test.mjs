// Quantity bands in the quote request settings (Namez Business phase 7): the
// editor's row logic, the live validation, the settings round trip and the
// example, all checked against the shared band function.
// Run: node --experimental-strip-types --test src/lib/quoteBands.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_QUOTE_TIERS,
  bandUnitPrice,
  validateQuoteTiers,
} from '@multi-stores/core/quote-bands';
import {
  QUOTE_SETTINGS_DEFAULTS,
  QUOTE_STOCK_NOTE_LOCALES,
  addQuoteTierRow,
  chainQuoteTiers,
  defaultQuoteTiers,
  formatTierPct,
  normalizeQuoteDetail,
  normalizeQuoteSettings,
  parseTierPct,
  parseTierUpTo,
  prepareQuoteSettings,
  quoteBandExample,
  quoteSettingsIssues,
  quoteTierIssues,
  removeQuoteTierRow,
  sameQuoteSettings,
  setQuoteTierPct,
  setQuoteTierUpTo,
  stockNoteForMode,
  stockNoteMode,
} from './quoteRequests.ts';

const valid = (tiers) => validateQuoteTiers(tiers).ok;

test('defaults: the five bands of the plan, valid, and a copy each time', () => {
  assert.deepEqual(defaultQuoteTiers(), [...DEFAULT_QUOTE_TIERS]);
  assert.equal(valid(defaultQuoteTiers()), true);
  assert.deepEqual(QUOTE_SETTINGS_DEFAULTS.tiers.map((t) => [t.min, t.max, t.pct]), [
    [1, 7, 0],
    [8, 23, 10],
    [24, 71, 20],
    [72, 143, 25],
    [144, 0, 30],
  ]);
  const a = defaultQuoteTiers();
  a[0].pct = 50;
  assert.equal(defaultQuoteTiers()[0].pct, 0);
  assert.equal(QUOTE_SETTINGS_DEFAULTS.tiers[0].pct, 0);
});

test('editing "up to" moves every later band along: no gap and no overlap can be made', () => {
  let tiers = setQuoteTierUpTo(defaultQuoteTiers(), 0, 10);
  assert.deepEqual(tiers.slice(0, 3).map((t) => [t.min, t.max]), [[1, 10], [11, 23], [24, 71]]);
  assert.equal(valid(tiers), true);
  // Past the next band's end: the next band is pushed up to stay one piece wide.
  tiers = setQuoteTierUpTo(defaultQuoteTiers(), 1, 80);
  assert.deepEqual(tiers.map((t) => [t.min, t.max]), [[1, 7], [8, 80], [81, 81], [82, 143], [144, 0]]);
  assert.equal(valid(tiers), true);
  // Below the band's own start: held at the start.
  tiers = setQuoteTierUpTo(defaultQuoteTiers(), 2, 3);
  assert.deepEqual(tiers[2], { min: 24, max: 24, pct: 20 });
  assert.equal(valid(tiers), true);
  // The last band stays open whatever is typed.
  tiers = setQuoteTierUpTo(defaultQuoteTiers(), 4, 500);
  assert.deepEqual(tiers[4], { min: 144, max: 0, pct: 30 });
});

test('adding a band closes the open one 50 pieces up; removing closes the gap', () => {
  const added = addQuoteTierRow(defaultQuoteTiers());
  assert.equal(added.length, 6);
  assert.deepEqual(added[4], { min: 144, max: 193, pct: 30 });
  assert.deepEqual(added[5], { min: 194, max: 0, pct: 30 });
  assert.equal(valid(added), true);
  // Starting from nothing gives one open band.
  assert.deepEqual(addQuoteTierRow([]), [{ min: 1, max: 0, pct: 0 }]);
  // Eight rows is the limit.
  let eight = defaultQuoteTiers();
  while (eight.length < 8) eight = addQuoteTierRow(eight);
  assert.equal(valid(eight), true);
  assert.equal(addQuoteTierRow(eight).length, 8);

  const removed = removeQuoteTierRow(defaultQuoteTiers(), 1);
  assert.deepEqual(removed.map((t) => [t.min, t.max, t.pct]), [[1, 7, 0], [8, 71, 20], [72, 143, 25], [144, 0, 30]]);
  assert.equal(valid(removed), true);
  // Removing the last band leaves the one before it open.
  const noLast = removeQuoteTierRow(defaultQuoteTiers(), 4);
  assert.deepEqual(noLast[3], { min: 72, max: 0, pct: 25 });
  assert.deepEqual(removeQuoteTierRow([{ min: 1, max: 0, pct: 5 }], 0), []);
});

test('chaining: first band starts at 1, a broken number falls back, the limit holds', () => {
  assert.deepEqual(chainQuoteTiers([{ max: 5, pct: 0 }, { max: Number.NaN, pct: 5 }, { max: 9, pct: 6 }]), [
    { min: 1, max: 5, pct: 0 },
    { min: 6, max: 6, pct: 5 },
    { min: 7, max: 0, pct: 6 },
  ]);
  const high = chainQuoteTiers([{ max: 5_000_000, pct: 0 }, { max: 0, pct: 1 }]);
  assert.equal(high[0].max, 1_000_000);
  assert.deepEqual(chainQuoteTiers([]), []);
});

test('live validation: the shared checks, with the field of the problem and a one-based row', () => {
  assert.deepEqual(quoteTierIssues(defaultQuoteTiers()), []);
  assert.deepEqual(quoteTierIssues([]), []);
  // A discount that goes down is named on the discount field of that row.
  const down = setQuoteTierPct(defaultQuoteTiers(), 3, 5);
  assert.deepEqual(quoteTierIssues(down), [{ field: 'quote-tier-3-pct', kind: 'tierPctOrder', row: 4 }]);
  // Hand-made data (the editor cannot produce these): gap, overlap, closed end, open middle.
  assert.deepEqual(quoteTierIssues([{ min: 1, max: 5, pct: 0 }, { min: 8, max: 0, pct: 1 }]), [{ field: 'quote-tier-1-upto', kind: 'tierGap', row: 2 }]);
  assert.deepEqual(quoteTierIssues([{ min: 1, max: 5, pct: 0 }, { min: 5, max: 0, pct: 1 }]), [{ field: 'quote-tier-1-upto', kind: 'tierOverlap', row: 2 }]);
  assert.deepEqual(quoteTierIssues([{ min: 1, max: 5, pct: 0 }]), [{ field: 'quote-tier-0-upto', kind: 'tierLastNotOpen', row: 1 }]);
  assert.deepEqual(quoteTierIssues([{ min: 2, max: 0, pct: 0 }]), [{ field: 'quote-tier-0-upto', kind: 'tierFirstMin', row: 1 }]);
  assert.deepEqual(quoteTierIssues([{ min: 1, max: 0, pct: 0 }, { min: 2, max: 0, pct: 1 }]).map((i) => i.kind), ['tierOpenEnd']);
  assert.deepEqual(quoteTierIssues([{ min: 1, max: 0, pct: 91 }]), [{ field: 'quote-tier-0-pct', kind: 'tierPct', row: 1 }]);
  assert.deepEqual(quoteTierIssues([{ min: 1, max: 0, pct: 12.345 }]).map((i) => i.kind), ['tierPct']);
  // A problem of the list itself is named on the add button.
  const nine = Array.from({ length: 9 }, (_, i) => ({ min: i + 1, max: i === 8 ? 0 : i + 1, pct: i }));
  assert.deepEqual(quoteTierIssues(nine), [{ field: 'quote-tier-add', kind: 'tierTooMany' }]);
});

test('typed text: whole pieces and a percent with at most two decimals', () => {
  assert.equal(parseTierUpTo('24'), 24);
  assert.equal(parseTierUpTo(' 24 '), 24);
  assert.equal(parseTierUpTo('1000000'), 1_000_000);
  for (const bad of ['', '0', '-3', '2.5', '1e3', 'abc', '1000001', '12345678']) assert.equal(parseTierUpTo(bad), null, bad);
  assert.equal(parseTierPct('12.5'), 12.5);
  assert.equal(parseTierPct('12,5'), 12.5);
  assert.equal(parseTierPct('0'), 0);
  assert.equal(parseTierPct('90'), 90);
  for (const bad of ['', '91', '99', '1.234', '-1', '5%', '.5', '5.', 'x']) assert.equal(parseTierPct(bad), null, bad);
  assert.equal(formatTierPct(10), '10');
  assert.equal(formatTierPct(12.5), '12.5');
  assert.equal(formatTierPct(7.25), '7.25');
});

test('the example uses the shared band function', () => {
  const rows = quoteBandExample(defaultQuoteTiers(), 70, 'SEK');
  assert.deepEqual(rows.map((r) => [r.label, r.pct, r.unitPrice]), [
    ['1-7', 0, 70],
    ['8-23', 10, 63],
    ['24-71', 20, 56],
    ['72-143', 25, 53],
    ['144+', 30, 49],
  ]);
  for (const row of rows) assert.equal(row.unitPrice, bandUnitPrice(70, row.pct, 'SEK'));
  // EUR rounds up to 0.05; the old float formula gave 4.85 here.
  assert.equal(quoteBandExample([{ min: 1, max: 0, pct: 20 }], 6, 'EUR')[0].unitPrice, 4.8);
  assert.deepEqual(quoteBandExample([], 70, 'SEK'), []);
});

test('settings round trip: new keys are read, sent and compared', () => {
  const stored = {
    tiers: [{ min: 1, max: 9, pct: 0 }, { min: 10, max: 0, pct: 15 }],
    tier_scope: 'model',
    from_basis: 'best_tier',
    stock_display: 'banded',
    stock_note: { sv: 'Lager hos oss', en: '', de: 'x<y', xx: 'ignored' },
  };
  const form = normalizeQuoteSettings(stored);
  assert.deepEqual(form.tiers, stored.tiers);
  assert.equal(form.tier_scope, 'model');
  assert.equal(form.from_basis, 'best_tier');
  assert.equal(form.stock_display, 'banded');
  // Only valid entries are kept: the angle bracket and the unknown locale are dropped.
  assert.deepEqual(form.stock_note, { sv: 'Lager hos oss', en: '' });
  const sent = prepareQuoteSettings({ ...form, stock_note: { sv: '  Lager hos oss  ' } });
  assert.deepEqual(sent.stock_note, { sv: 'Lager hos oss' });
  assert.equal(sameQuoteSettings(normalizeQuoteSettings(sent), sent), true);
  assert.equal(sameQuoteSettings(form, { ...form, tier_scope: 'basket' }), false);
  assert.equal(sameQuoteSettings(form, { ...form, from_basis: 'single' }), false);
  assert.equal(sameQuoteSettings(form, { ...form, stock_display: 'exact' }), false);
  assert.equal(sameQuoteSettings(form, { ...form, tiers: [...form.tiers.slice(0, 1), { min: 10, max: 0, pct: 16 }] }), false);
  assert.equal(sameQuoteSettings(form, { ...form, tiers: form.tiers.slice(0, 1) }), false);
  assert.equal(sameQuoteSettings(form, { ...form, stock_note: { sv: 'Lager hos oss' } }), false);
  // Unknown or odd values fall back to the defaults.
  const odd = normalizeQuoteSettings({ tier_scope: 'x', from_basis: 3, stock_display: null });
  assert.deepEqual([odd.tier_scope, odd.from_basis, odd.stock_display], ['basket', 'single', 'exact']);
  assert.deepEqual(odd.tiers, [...DEFAULT_QUOTE_TIERS]);
  // A stored list that is not valid reads as no bands, never as the defaults.
  assert.deepEqual(normalizeQuoteSettings({ tiers: [{ min: 1, max: 5, pct: 0 }] }).tiers, []);
});

test('the saved object holds the keys the API validator knows and a valid band list', () => {
  const sent = prepareQuoteSettings(QUOTE_SETTINGS_DEFAULTS);
  assert.deepEqual(Object.keys(sent).sort(), ['form', 'from_basis', 'mail', 'mode', 'number_prefix', 'org_number_required', 'price_visibility', 'privacy_path', 'stock_display', 'stock_note', 'tier_scope', 'tiers']);
  for (const row of sent.tiers) assert.deepEqual(Object.keys(row).sort(), ['max', 'min', 'pct']);
  assert.equal(valid(sent.tiers), true);
  assert.deepEqual(sent.stock_note, {});
});

test('save is checked: band problems and a bad stock note are named on their fields, in field order', () => {
  assert.deepEqual(quoteSettingsIssues(QUOTE_SETTINGS_DEFAULTS), []);
  const form = structuredClone(QUOTE_SETTINGS_DEFAULTS);
  form.tiers = setQuoteTierPct(form.tiers, 2, 1);
  form.stock_note = { sv: 'a<b', en: 'x'.repeat(201) };
  form.mail.sv.owner_subject = 'Hej {nope}';
  assert.deepEqual(
    quoteSettingsIssues(form).map((i) => [i.field, i.kind]),
    [
      ['quote-tier-2-pct', 'tierPctOrder'],
      ['quote-stock-note-sv', 'stockNoteChars'],
      ['quote-stock-note-en', 'stockNoteTooLong'],
      ['quote-mail-sv-owner_subject', 'placeholder'],
    ],
  );
});

test('stock note modes: built-in, own text, hidden', () => {
  assert.equal(stockNoteMode({}), 'builtin');
  assert.equal(stockNoteMode({ sv: 'x' }), 'custom');
  assert.equal(stockNoteMode({ sv: '', en: 'x' }), 'custom');
  const hidden = stockNoteForMode('hidden', {});
  assert.deepEqual(Object.keys(hidden).sort(), [...QUOTE_STOCK_NOTE_LOCALES].sort());
  assert.ok(Object.values(hidden).every((v) => v === ''));
  assert.equal(stockNoteMode(hidden), 'hidden');
  assert.deepEqual(stockNoteForMode('builtin', { sv: 'x' }), {});
  // Own text keeps what was typed and drops the empty entries.
  assert.deepEqual(stockNoteForMode('custom', { sv: 'x', en: '' }), { sv: 'x' });
  assert.deepEqual(stockNoteForMode('custom', hidden), {});
});

test('detail: the band summary comes from the stored price snapshot and the lines', () => {
  const base = {
    id: 'r1',
    lines: [
      { id: 'a', quantity: 10, list_unit_price: 100, unit_price: 90, tier_label: '8-23', tier_pct: 10, line_total: 900 },
      { id: 'b', quantity: 5, list_unit_price: 50, unit_price: 45, tier_label: '8-23', tier_pct: 10, line_total: 225 },
    ],
  };
  assert.deepEqual(normalizeQuoteDetail({ ...base, pricing: { v: 2, band: 'tiers', scope: 'model', tax_mode: 'EXCLUSIVE' } }).band, { scope: 'model', label: '8-23', pct: 10 });
  assert.deepEqual(normalizeQuoteDetail({ ...base, pricing: { v: 2, band: 'tiers', scope: 'weird' } }).band, { scope: 'basket', label: '8-23', pct: 10 });
  // A request without a band, from before bands existed, or with odd data: no summary.
  assert.equal(normalizeQuoteDetail({ ...base, pricing: { v: 1, band: 'none' } }).band, null);
  assert.equal(normalizeQuoteDetail({ ...base, pricing: null }).band, null);
  assert.equal(normalizeQuoteDetail(base).band, null);
  // Bands on but no line got a discount (the first band is 0 %): no label.
  const flat = normalizeQuoteDetail({ id: 'r2', pricing: { v: 2, band: 'tiers', scope: 'basket' }, lines: [{ id: 'c', tier_label: '1-7', tier_pct: 0 }] });
  assert.deepEqual(flat.band, { scope: 'basket', label: null, pct: 0 });
});

test('stock note: empty or blank locales are dropped on save, except the all-empty hidden map', async () => {
  const { prepareStockNote } = await import('./quoteRequests.ts');
  assert.deepEqual(prepareStockNote({ sv: 'Lager', en: '', de: '   ' }), { sv: 'Lager' });
  assert.deepEqual(prepareStockNote({ sv: '', en: '  ' }), {});
  const hidden = stockNoteForMode('hidden', {});
  assert.deepEqual(prepareStockNote(hidden), hidden);
  assert.deepEqual(prepareStockNote({ ...hidden, sv: ' Lager ' }), { sv: 'Lager' });
  const sent = prepareQuoteSettings({ ...QUOTE_SETTINGS_DEFAULTS, stock_note: { sv: 'x', en: '' } });
  assert.deepEqual(sent.stock_note, { sv: 'x' });
});
