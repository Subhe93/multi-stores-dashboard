// Namez Business phase 6: the `catalog_quote` store app in the dashboard
// (registry entry, card texts and icon), where its screens hang (the "Open
// settings" link, the menu rule, the two routes) and the proof that no other
// screen calls its API.
// Run: node --experimental-strip-types --test src/lib/quoteRequestsApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';
import { CATALOG_QUOTE_APP_KEY, QUOTE_REQUESTS_BASE, QUOTE_REQUESTS_HREF, QUOTE_TABS } from './quoteRequests.ts';

const UI_LOCALES = ['en', 'ar', 'tr', 'de', 'fr', 'sv'];
// Line endings are normalized: some sources are checked out with CRLF.
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const messages = (locale) => JSON.parse(read(`../i18n/messages/${locale}.json`));
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

test('catalog_quote is a registered store app for independent stores, with its own page', () => {
  assert.equal(CATALOG_QUOTE_APP_KEY, 'catalog_quote');
  assert.ok(isStoreAppKey('catalog_quote'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('catalog_quote'));
  // Appended after supplier_sync: the mirrors keep one order.
  assert.equal(STORE_APP_KEYS.indexOf('catalog_quote'), STORE_APP_KEYS.indexOf('supplier_sync') + 1);
  // M184 appended `blog` after it.
  assert.equal(STORE_APP_KEYS.indexOf('blog'), STORE_APP_KEYS.indexOf('catalog_quote') + 1);
  const app = STORE_APPS.catalog_quote;
  assert.equal(app.key, 'catalog_quote');
  assert.equal(app.requiresIndependent, true);
  assert.deepEqual(app.dependsOn, []);
  // "Open settings" on the app card lands on the settings tab.
  assert.equal(STORE_APP_HREFS.catalog_quote, `${QUOTE_REQUESTS_HREF}?tab=settings`);
  assert.ok(QUOTE_TABS.includes('settings'));
  assert.equal(QUOTE_REQUESTS_HREF, '/creator/quote-requests');
  assert.equal(QUOTE_REQUESTS_BASE, '/stores/my/quote-requests');
});

// The shared repo sits next to this one on a developer machine; where it is
// not checked out as source, the comparison is skipped.
const SHARED_REGISTRY = '../../../multi-stores-shared/src/constants/store-apps.ts';
const hasShared = existsSync(fileURLToPath(new URL(SHARED_REGISTRY, import.meta.url)));

test('the registry mirrors the shared source of truth for this app', { skip: !hasShared }, () => {
  const shared = read(SHARED_REGISTRY);
  const keys = /export const STORE_APP_KEYS = \[([\s\S]*?)\] as const;/.exec(shared);
  assert.ok(keys, 'shared key list found');
  assert.deepEqual([...keys[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]), [...STORE_APP_KEYS]);
  const block = /catalog_quote: \{([\s\S]*?)\n {2}\},/.exec(shared);
  assert.ok(block, 'shared definition found');
  assert.match(block[1], /requires_independent: true/);
  assert.match(block[1], /depends_on: \[\]/);
});

test('switching the app on asks first, in all six locales; other apps toggle as before', () => {
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /const CONFIRM_ENABLE_APPS: ReadonlySet<StoreAppKey> = new Set<StoreAppKey>\(\['catalog_quote'\]\);/);
  assert.match(page, /if \(next && CONFIRM_ENABLE_APPS\.has\(app\.key\)\) setConfirmEnable\(app\);\s+else void handleToggle\(app, next\);/);
  // The switch goes through the asking step; the dialog confirms with the unchanged toggle.
  assert.match(page, /onChange=\{\(next\) => requestToggle\(app, next\)\}/);
  assert.match(page, /void handleToggle\(app, true\);/);
  const texts = UI_LOCALES.map((locale) => messages(locale).creator.apps.items.catalog_quote);
  for (const key of ['confirmTitle', 'confirmBody', 'confirmAction']) {
    assert.ok(texts.every((t) => typeof t[key] === 'string' && t[key].trim() !== ''), key);
    assert.equal(new Set(texts.map((t) => t[key])).size, UI_LOCALES.length, key);
  }
  assert.match(texts[0].confirmBody, /takes no orders and no payments/);
});

test('the owner sees the card only when the admin made the app available', () => {
  // No StoreApp row means available = false: the Apps page lists nothing.
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /const visibleApps = \(apps \?\? \[\]\)\.filter\(\(a\) => a\.available && !isHiddenApp\(a\.key\)\);/);
});

test('the app name and description exist in all six locales and are translated', () => {
  const app = STORE_APPS.catalog_quote;
  assert.equal(app.nameKey, 'creator.apps.items.catalog_quote.name');
  assert.equal(app.descriptionKey, 'creator.apps.items.catalog_quote.description');
  const en = messages('en');
  for (const locale of UI_LOCALES) {
    for (const key of [app.nameKey, app.descriptionKey]) {
      const value = get(messages(locale), key);
      assert.equal(typeof value, 'string', `${locale}: ${key}`);
      assert.ok(value.trim().length > 0, `${locale}: ${key}`);
      if (locale !== 'en') assert.notEqual(value, get(en, key), `${locale}: ${key}`);
    }
  }
});

test('the description says the store takes no orders', () => {
  const text = get(messages('en'), 'creator.apps.items.catalog_quote.description');
  assert.match(text, /cannot order or pay/);
  assert.match(text, /takes no orders/);
});

test('the apps page has an icon for the app', () => {
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /catalog_quote:\s*MessageSquareQuote,/);
  assert.match(page, /\n {2}MessageSquareQuote,\n/);
});

// ─── The screens ─────────────────────────────────────────────────────────────

const SRC = fileURLToPath(new URL('..', import.meta.url));
/** Every .ts / .tsx source under src (tests excluded), as [relative path, text]. */
function sources(dir = SRC, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return sources(`${dir}/${entry.name}`, rel);
    if (!/\.tsx?$/.test(entry.name)) return [];
    return [[rel, readFileSync(`${dir}/${entry.name}`, 'utf8').replace(/\r\n/g, '\n')]];
  });
}

const PAGES = ['../app/creator/quote-requests/page.tsx', '../app/creator/quote-requests/[id]/page.tsx'];

test('nav: one menu item with the NEW badge, only while the menu rule says so', () => {
  const creator = read('../app/creator/layout.tsx');
  assert.match(creator, /const quoteRequestsShown = quoteRequestsVisible\(apps\);/);
  // The badge count is asked for with the same flag: off = no request.
  assert.match(creator, /const quoteRequestsNew = useQuoteRequestsNewCount\(token, quoteRequestsShown\);/);
  assert.match(
    creator,
    /\.\.\.\(quoteRequestsShown\n\s+\? \[\{\n\s+label: t\('quoteRequests'\),\n\s+href: '\/creator\/quote-requests',\n\s+icon: <MessageSquareQuote className="w-4 h-4" \/>,\n\s+badge: quoteNewBadge\(quoteRequestsNew\),\n\s+\}\]\n\s+: \[\]\),/,
  );
  // The item appears nowhere else in the layout.
  assert.equal(creator.split("'/creator/quote-requests'").length, 2);
  for (const locale of UI_LOCALES) {
    const label = get(messages(locale), 'nav.quoteRequests');
    assert.equal(typeof label, 'string', locale);
    assert.ok(label.trim().length > 0, locale);
  }
});

test('the badge hook makes no request while the app is off', () => {
  const hook = read('./useQuoteRequestsNewCount.ts');
  // The effect returns before the first call, and the value is 0.
  assert.match(hook, /useEffect\(\(\) => \{\n\s+if \(!token \|\| !active\) return;/);
  assert.match(hook, /if \(!token \|\| !active \|\| !state \|\| state\.token !== token\) return 0;/);
  assert.equal(hook.split('getQuoteNewCount(').length, 2);
});

test('the pages exist where the links point, and gate everything on the menu rule', () => {
  for (const file of PAGES) {
    const src = read(file);
    assert.match(src, /^'use client';/, file);
    assert.match(src, /export default function \w+/, file);
    assert.match(src, /const visible = quoteRequestsVisible\(apps\);/, file);
    assert.match(src, /<AppTurnedOff icon=\{MessageSquareQuote\} \/>/, file);
  }
  // List page: the list and the settings panel are mounted only after the gate.
  const list = read(PAGES[0]);
  const gate = list.indexOf('if (!visible || !app) {');
  assert.ok(gate > 0);
  for (const tag of ['<QuoteRequestsList', '<QuoteSettingsPanel']) {
    assert.equal(list.split(tag).length, 2, tag);
    assert.ok(list.indexOf(tag) > gate, tag);
  }
  // Detail page: the load returns before the request while the app is not visible.
  const detail = read(PAGES[1]);
  assert.match(detail, /if \(!token \|\| !visible \|\| !id\) return;\n\s+getQuoteRequest\(token, id\)/);
  assert.equal(detail.split('getQuoteRequest(').length, 2);
});

test('isolation: the quote request API client is used only by its own screens and the badge hook', () => {
  const own = (rel) => rel.startsWith('app/creator/quote-requests/') || rel.startsWith('components/quote-requests/');
  const all = sources();
  const apiUsers = all.filter(([, text]) => /quoteRequests\.api['"]/.test(text)).map(([rel]) => rel);
  assert.ok(apiUsers.length >= 4, 'the screens import the client');
  for (const rel of apiUsers) assert.ok(own(rel) || rel === 'lib/useQuoteRequestsNewCount.ts', `unexpected importer of quoteRequests.api: ${rel}`);
  // The components are mounted by the two routes only.
  const componentUsers = all.filter(([, text]) => /components\/quote-requests\//.test(text)).map(([rel]) => rel);
  for (const rel of componentUsers) assert.ok(own(rel), `unexpected importer of a quote request component: ${rel}`);
  // The route path is spelled in one place, the pure helper file.
  const pathUsers = all.filter(([, text]) => text.includes('/stores/my/quote-requests')).map(([rel]) => rel);
  for (const rel of pathUsers) assert.ok(['lib/quoteRequests.api.ts', 'lib/quoteRequests.ts'].includes(rel), `unexpected file naming the route: ${rel}`);
  assert.ok(pathUsers.includes('lib/quoteRequests.ts'));
  // Outside the feature, the pure helper and the badge hook are imported by the creator layout alone.
  const helperUsers = all
    .filter(([rel, text]) => /lib\/(quoteRequests|useQuoteRequestsNewCount)['"]/.test(text) && !own(rel) && !/^lib\/(quoteRequests\.api|useQuoteRequestsNewCount)\.ts$/.test(rel))
    .map(([rel]) => rel);
  assert.deepEqual(helperUsers, ['app/creator/layout.tsx']);
  // The payment config of the store is read by the settings warning only.
  const configUsers = all.filter(([, text]) => text.includes('quotePaymentConfigPath(') || text.includes('getConfiguredPaymentMethods(')).map(([rel]) => rel);
  assert.deepEqual(configUsers.sort(), ['components/quote-requests/PaymentMethodWarning.tsx', 'lib/quoteRequests.api.ts', 'lib/quoteRequests.ts']);
});

test('the settings are saved through the generic app route, with every field checked first', () => {
  const panel = read('../components/quote-requests/QuoteSettingsPanel.tsx');
  assert.match(panel, /useStoreAppSettingsForm<QuoteSettingsForm>\(\{/);
  assert.match(panel, /normalize: normalizeQuoteSettings,\n\s+same: sameQuoteSettings,\n\s+prepare: prepareQuoteSettings,/);
  // A problem stops the save, opens the tab of its field and moves the focus there.
  assert.match(panel, /const found = quoteSettingsIssues\(form\);\n\s+setIssues\(found\);\n\s+if \(found\.length > 0\) \{\n[^\n]*\n\s+focusField\(found\[0\]\.field\);\n\s+return;/);
  assert.match(panel, /const focusField = \(field: string\) => showAndFocus\(quoteSettingsTabOf\(field\), quoteMailLocaleOf\(field\),/);
  // Every tab panel stays mounted, so switching tabs never drops an edit.
  assert.equal(panel.split('<TabsContent ').length - 1, panel.split(' keepMounted>').length - 1);
  // The payment warning sits on the settings tab.
  assert.equal(panel.split('<PaymentMethodWarning token={token} />').length, 2);
});

test('the screens keep nothing about a request in browser storage and log nothing', () => {
  for (const [rel, text] of sources()) {
    if (!rel.startsWith('components/quote-requests/') && !rel.startsWith('app/creator/quote-requests/') && !/^lib\/(quoteRequests(\.api)?|useQuoteRequestsNewCount)\.ts$/.test(rel)) continue;
    assert.ok(!/localStorage|sessionStorage|console\.|document\.cookie|dangerouslySetInnerHTML/.test(text), rel);
  }
});

test('the detail page offers status change, note, resend in a larger dialog, and delete with a confirm', () => {
  const detail = read(PAGES[1]);
  for (const call of ['setQuoteStatus(token, detail.id,', 'setQuoteNote(token, detail.id, note)', 'resendQuoteMail(token, detail.id, target)', 'deleteQuoteRequest(token, detail.id)']) {
    assert.equal(detail.split(call).length, 2, call);
  }
  // The badge follows a state change and a delete.
  assert.equal(detail.split('notifyQuoteRequestsChanged();').length, 3);
  assert.match(detail, /<ConfirmDialog[\s\S]*?destructive[\s\S]*?onConfirm=\{\(\) => void remove\(\)\}/);
  const dialog = read('../components/quote-requests/ResendMailDialog.tsx');
  assert.match(dialog, /<DialogContent className="max-h-\[90vh\] overflow-y-auto sm:max-w-2xl">/);
  // A blocked target cannot be chosen.
  assert.match(dialog, /disabled=\{!!blocker \|\| busy\}/);
});
