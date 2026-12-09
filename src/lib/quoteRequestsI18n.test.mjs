// Quote request screens: parity of the strings in all six dashboard locales,
// a friendly sentence for every error code, and the keys the screens use.
// Run: node --experimental-strip-types --test src/lib/quoteRequestsI18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  QUOTE_ERROR_CODES,
  QUOTE_EVENT_TYPES,
  QUOTE_MAIL_LOCALES,
  QUOTE_MAIL_STATES,
  QUOTE_MAIL_TEXT_KEYS,
  QUOTE_PAYMENT_METHODS,
  QUOTE_PHONE_MODES,
  QUOTE_PRINT_CHOICES,
  QUOTE_RESEND_TARGETS,
  QUOTE_STATUSES,
  QUOTE_TABS,
  quoteEventTextKey,
} from './quoteRequests.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const cache = new Map();
const messages = (locale) => {
  if (!cache.has(locale)) cache.set(locale, JSON.parse(read(`../i18n/messages/${locale}.json`)));
  return cache.get(locale);
};
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** Every leaf path of a message subtree. */
function leaves(node, prefix = '') {
  if (typeof node === 'string') return [prefix];
  return Object.entries(node ?? {}).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

/** Names of the ICU arguments of a message, sorted. */
const args = (text) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

const SINGLE_KEYS = [
  ...QUOTE_ERROR_CODES.map((code) => `errors.${code}`),
  'nav.quoteRequests',
  'creator.apps.items.catalog_quote.name',
  'creator.apps.items.catalog_quote.description',
  // Existing keys the screens reuse.
  'errors.generic',
  'errors.STORE_APP_NOT_ENABLED',
  'errors.STORE_APP_SETTINGS_INVALID',
  'common.cancel',
  'common.retry',
  'common.back',
  'common.save',
  'creator.apps.turnedOff.title',
];

const filled = (value) => typeof value === 'string' && value.trim().length > 0;
const allPaths = () => [...leaves(messages('en').quoteRequests, 'quoteRequests'), ...SINGLE_KEYS];

// A pattern without words is the same in every language.
const SAME_IN_EVERY_LOCALE = new Set(['quoteRequests.list.optionCount']);

test('the namespace exists with the same keys in all six locales, no empty value', () => {
  const reference = leaves(messages('en').quoteRequests).sort();
  assert.ok(reference.length > 150, `only ${reference.length} keys`);
  for (const locale of UI_LOCALES) {
    assert.deepEqual(leaves(messages(locale).quoteRequests).sort(), reference, locale);
  }
  for (const locale of UI_LOCALES) {
    for (const path of allPaths()) assert.ok(filled(get(messages(locale), path)), `${locale}: ${path}`);
  }
});

test('every message has the same arguments in every locale', () => {
  const en = messages('en');
  for (const path of allPaths()) {
    const wanted = args(get(en, path));
    for (const locale of UI_LOCALES) {
      assert.deepEqual(args(get(messages(locale), path)), wanted, `${locale}: ${path}`);
    }
  }
});

test('the feature texts are translated, not copied from English', () => {
  const en = messages('en');
  const own = [
    ...leaves(en.quoteRequests, 'quoteRequests'),
    ...QUOTE_ERROR_CODES.map((code) => `errors.${code}`),
    'nav.quoteRequests',
    'creator.apps.items.catalog_quote.name',
    'creator.apps.items.catalog_quote.description',
  ];
  for (const locale of UI_LOCALES.filter((l) => l !== 'en')) {
    const same = own.filter((path) => !SAME_IN_EVERY_LOCALE.has(path) && get(messages(locale), path) === get(en, path));
    // A few short words coincide between languages (Spam, Client, Message, …).
    assert.ok(same.length <= 6, `${locale}: ${same.length} texts equal English: ${same.join(', ')}`);
  }
  // Arabic shares no text with English.
  const ar = own.filter((path) => !SAME_IN_EVERY_LOCALE.has(path) && get(messages('ar'), path) === get(en, path));
  assert.deepEqual(ar, []);
  // Arabic texts are written in Arabic script (a Latin token such as CSV may appear inside).
  for (const path of own.filter((p) => !SAME_IN_EVERY_LOCALE.has(p))) {
    assert.match(get(messages('ar'), path), /[؀-ۿ]/, `ar: ${path}`);
  }
});

test('no ICU-breaking apostrophe next to an argument', () => {
  for (const locale of UI_LOCALES) {
    for (const path of allPaths()) {
      const text = get(messages(locale), path);
      if (text.includes('{')) assert.ok(!text.includes("'"), `${locale}: ${path}`);
    }
  }
});

test('every state, mail result, event sentence, choice and error code has its label', () => {
  const base = { from: null, to: null, target: null, ok: null, cleared: false };
  // Every sentence key the history can ask for.
  const eventKeys = new Set();
  for (const type of QUOTE_EVENT_TYPES) {
    for (const ok of [null, true, false]) {
      for (const target of [null, 'owner', 'customer']) {
        for (const cleared of [false, true]) {
          eventKeys.add(quoteEventTextKey({ ...base, type, ok, target, cleared }));
          eventKeys.add(quoteEventTextKey({ ...base, type, ok, target, cleared, from: 'NEW', to: 'WON' }));
        }
      }
    }
  }
  assert.equal(eventKeys.size, 13);
  for (const locale of UI_LOCALES) {
    const m = messages(locale);
    const q = (path) => get(m, `quoteRequests.${path}`);
    for (const tab of QUOTE_TABS) assert.ok(filled(q(`tabs.${tab}`)), `${locale}: ${tab}`);
    for (const status of QUOTE_STATUSES) assert.ok(filled(q(`status.${status}`)), `${locale}: ${status}`);
    for (const state of QUOTE_MAIL_STATES) assert.ok(filled(q(`mailState.${state}`)), `${locale}: ${state}`);
    for (const choice of QUOTE_PRINT_CHOICES) assert.ok(filled(q(`detail.printChoice.${choice}`)), `${locale}: ${choice}`);
    for (const key of eventKeys) assert.ok(filled(q(`detail.events.text.${key}`)), `${locale}: ${key}`);
    assert.deepEqual(Object.keys(q('detail.events.text')).sort(), [...eventKeys].sort(), locale);
    for (const actor of ['you', 'owner', 'customer', 'system']) assert.ok(filled(q(`detail.events.actor.${actor}`)), `${locale}: ${actor}`);
    for (const target of QUOTE_RESEND_TARGETS) assert.ok(filled(q(`detail.resendDialog.target.${target}`)), `${locale}: ${target}`);
    for (const blocker of ['limit', 'spam']) assert.ok(filled(q(`detail.resendDialog.blocked.${blocker}`)), `${locale}: ${blocker}`);
    for (const who of ['owner', 'customer']) assert.ok(filled(q(`detail.mail.${who}`)), `${locale}: ${who}`);
    for (const mode of QUOTE_PHONE_MODES) assert.ok(filled(q(`settings.form.phoneModes.${mode}`)), `${locale}: ${mode}`);
    for (const l of QUOTE_MAIL_LOCALES) assert.ok(filled(q(`settings.mail.locale.${l}`)), `${locale}: ${l}`);
    for (const key of QUOTE_MAIL_TEXT_KEYS) assert.ok(filled(q(`settings.mail.${key}`)), `${locale}: ${key}`);
    for (const kind of ['prefix', 'privacyPath', 'subjectTooLong', 'subjectChars', 'introTooLong', 'placeholder', 'customerPlaceholder']) {
      assert.ok(filled(q(`settings.issues.${kind}`)), `${locale}: ${kind}`);
    }
    for (const method of QUOTE_PAYMENT_METHODS) assert.ok(filled(q(`settings.payment.methods.${method}`)), `${locale}: ${method}`);
    for (const code of QUOTE_ERROR_CODES) assert.ok(filled(get(m, `errors.${code}`)), `${locale}: ${code}`);
  }
});

test('the error list is the one of the owner routes', () => {
  assert.deepEqual([...QUOTE_ERROR_CODES], ['QUOTE_REQUEST_NOT_FOUND', 'QUOTE_RESEND_LIMIT', 'QUOTE_RESEND_SPAM', 'QUOTE_UPDATE_FAILED']);
});

// The API repo sits next to this one on a developer machine; where it is not
// checked out, the comparison with its sources is skipped.
const API_MODULE = '../../../multi-stores-api/src/modules/catalog-quote';
const hasApi = existsSync(fileURLToPath(new URL(`${API_MODULE}/catalog-quote.constants.ts`, import.meta.url)));

test('codes and states match the API sources', { skip: !hasApi }, () => {
  const constants = read(`${API_MODULE}/catalog-quote.constants.ts`);
  const service = read(`${API_MODULE}/quote-requests.service.ts`);
  for (const code of QUOTE_ERROR_CODES) assert.ok(`${constants}\n${service}`.includes(`code: '${code}'`), code);
  for (const status of QUOTE_STATUSES) assert.ok(constants.includes(`'${status}'`), status);
});

test('the texts say what the store does and does not do', () => {
  const en = messages('en').quoteRequests;
  assert.match(en.settings.mode.hint, /takes no orders/);
  assert.match(en.settings.payment.title, /payment method is configured/);
  assert.match(en.settings.payment.body, /must not take payments/);
  assert.match(en.detail.lines.estimateNote, /not an order/);
  // The VAT wording follows the tax mode kept with the request.
  assert.doesNotMatch(en.detail.lines.estimateNote, /VAT/);
  assert.match(en.detail.lines.estimateNoteExcl, /excluding VAT.*not an order/);
  assert.match(en.detail.lines.estimateNoteIncl, /including VAT.*not an order/);
  for (const locale of UI_LOCALES) {
    const lines = messages(locale).quoteRequests.detail.lines;
    const notes = [lines.estimateNote, lines.estimateNoteExcl, lines.estimateNoteIncl];
    assert.ok(notes.every((n) => typeof n === 'string' && n.trim() !== ''), locale);
    assert.equal(new Set(notes).size, 3, locale);
    // The issue text names no placeholder in curly brackets (it would be read as an argument).
    assert.deepEqual(args(messages(locale).quoteRequests.settings.issues.customerPlaceholder), [], locale);
    assert.match(messages(locale).quoteRequests.settings.mail.hint, /\{company\}/, locale);
  }
  assert.match(en.settings.mail.hint, /\{company\}.*only in the emails to the store/);
  assert.match(en.detail.note.hint, /customer never does/);
  assert.match(en.detail.delete.body, /cannot be undone/);
  assert.match(en.settings.priceVisibility.loginOnly, /later version/);
  // The three placeholders are passed as arguments, so they print literally.
  for (const locale of UI_LOCALES) {
    assert.deepEqual(args(messages(locale).quoteRequests.settings.mail.hint), ['company', 'number', 'store'], locale);
  }
});

// ─── Keys used by the screens ────────────────────────────────────────────────

const SRC = fileURLToPath(new URL('..', import.meta.url));
const FEATURE_FILES = [
  ...readdirSync(`${SRC}/components/quote-requests`).map((name) => `../components/quote-requests/${name}`),
  '../app/creator/quote-requests/page.tsx',
  '../app/creator/quote-requests/[id]/page.tsx',
];

test('every literal key a screen asks for exists', () => {
  const en = messages('en');
  let checked = 0;
  for (const file of FEATURE_FILES) {
    const src = read(file);
    // Translator name -> namespace, per file (a name maps to one namespace).
    const translators = new Map();
    for (const [, name, namespace] of src.matchAll(/const (\w+) = useTranslations\('([^']+)'\)/g)) {
      if (translators.has(name)) assert.equal(translators.get(name), namespace, `${file}: ${name} has two namespaces`);
      translators.set(name, namespace);
    }
    for (const [name, namespace] of translators) {
      for (const [, key] of src.matchAll(new RegExp(`(?<![\\w.])${name}\\('([^'$]+)'`, 'g'))) {
        assert.ok(filled(get(en, `${namespace}.${key}`)), `${file}: ${namespace}.${key}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 90, `only ${checked} keys checked`);
});

test('every key of the namespace is used by a screen (no dead text)', () => {
  const sources = FEATURE_FILES.map(read).join('\n');
  // Keys built from a value at run time, by their fixed prefix.
  const dynamic = [
    'quoteRequests.status.',
    'quoteRequests.mailState.',
    'quoteRequests.detail.printChoice.',
    // Chosen by quoteEstimateNoteKey from the tax mode of the request.
    'quoteRequests.detail.lines.estimateNote',
    'quoteRequests.detail.events.text.',
    'quoteRequests.detail.events.actor.',
    'quoteRequests.detail.resendDialog.target.',
    'quoteRequests.detail.resendDialog.blocked.',
    'quoteRequests.detail.mail.owner',
    'quoteRequests.detail.mail.customer',
    'quoteRequests.settings.form.phoneModes.',
    'quoteRequests.settings.mail.locale.',
    'quoteRequests.settings.mail.owner_',
    'quoteRequests.settings.mail.customer_',
    'quoteRequests.settings.issues.',
    'quoteRequests.settings.payment.methods.',
    // Phase 7: band issue sentences are chosen by the validator's code; the
    // pricing choices and the note languages come from lists.
    'quoteRequests.settings.bands.issues.',
    'quoteRequests.settings.pricing.scopes.',
    'quoteRequests.settings.pricing.bases.',
    'quoteRequests.settings.pricing.stockModes.',
    'quoteRequests.settings.pricing.noteModes.',
    'quoteRequests.settings.pricing.noteLocale.',
    'quoteRequests.detail.lines.bandScope.',
  ];
  for (const path of leaves(messages('en').quoteRequests, 'quoteRequests')) {
    if (dynamic.some((prefix) => path.startsWith(prefix))) continue;
    // The key as some translator of a narrower namespace spells it.
    const parts = path.split('.').slice(1);
    const spellings = parts.map((_, i) => `'${parts.slice(i).join('.')}'`);
    assert.ok(spellings.some((s) => sources.includes(`(${s}`)), `unused: ${path}`);
  }
});

test('the screens use logical (RTL-safe) spacing and alignment classes only', () => {
  for (const file of FEATURE_FILES) {
    const src = read(file);
    const physical = src.match(/(?<![\w-])(?:ml|mr|pl|pr|left|right)-(?:\d|\[|px|auto)[\w.[\]-]*|(?<![\w-])text-(?:left|right)\b/g);
    assert.equal(physical, null, `${file}: ${physical}`);
  }
});
