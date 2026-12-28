// Affiliates store app in the dashboard: registry entry and mirror of the
// shared source, where its screens hang (card link, icon, menu rule, page),
// the switch-off warning, the coupon badge, and the proof that the API
// client only talks to /stores/my/affiliates.
// Run: node --experimental-strip-types --test src/lib/affiliatesApp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORE_APPS, STORE_APP_HREFS, STORE_APP_KEYS, VISIBLE_STORE_APP_KEYS, isStoreAppKey } from './storeApps.registry.ts';
import { AFFILIATES_APP_KEY, AFFILIATES_BASE, AFFILIATES_HREF } from './affiliates.ts';

// Line endings are normalized: some sources are checked out with CRLF.
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

test('affiliates is a registered app for independent stores, with its own page', () => {
  assert.equal(AFFILIATES_APP_KEY, 'affiliates');
  assert.ok(isStoreAppKey('affiliates'));
  assert.ok(VISIBLE_STORE_APP_KEYS.includes('affiliates'));
  // Appended last (after smart_search): the mirrors keep one order.
  assert.equal(STORE_APP_KEYS.indexOf('affiliates'), STORE_APP_KEYS.indexOf('smart_search') + 1);
  const app = STORE_APPS.affiliates;
  assert.equal(app.requiresIndependent, true);
  assert.deepEqual(app.dependsOn, []);
  assert.equal(app.nameKey, 'creator.apps.items.affiliates.name');
  assert.equal(STORE_APP_HREFS.affiliates, AFFILIATES_HREF);
  assert.ok(existsSync(fileURLToPath(new URL('../app/creator/affiliates/page.tsx', import.meta.url))));
});

const SHARED_REGISTRY = '../../../multi-stores-shared/src/constants/store-apps.ts';
const SHARED_TYPES = '../../../multi-stores-shared/src/types/affiliate.ts';
const hasShared = existsSync(fileURLToPath(new URL(SHARED_REGISTRY, import.meta.url)));

test('the registry mirrors the shared source of truth for this app', { skip: !hasShared }, () => {
  const shared = read(SHARED_REGISTRY);
  const keys = /export const STORE_APP_KEYS = \[([\s\S]*?)\] as const;/.exec(shared);
  assert.ok(keys, 'shared key list found');
  assert.deepEqual([...keys[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]), [...STORE_APP_KEYS]);
  const block = /affiliates: \{([\s\S]*?)\n {2}\},/.exec(shared);
  assert.ok(block, 'shared definition found');
  assert.match(block[1], /requires_independent: true/);
});

test('the type mirror equals the shared file after its header', { skip: !hasShared }, () => {
  const body = (text) => text.replace(/^\/\/ Mirror of [^\n]*\n\n?/, '');
  assert.equal(body(read('./affiliates.types.ts')), body(read(SHARED_TYPES)));
});

test('the app card uses the Handshake icon and the owner sees it only when available', () => {
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /affiliates: Handshake,/);
  assert.match(page, /const visibleApps = \(apps \?\? \[\]\)\.filter\(\(a\) => a\.available && !isHiddenApp\(a\.key\)\);/);
});

test('switching the app off warns first when balances are unpaid', () => {
  const page = read('../app/creator/apps/page.tsx');
  assert.match(page, /if \(!next && app\.key === 'affiliates'\) \{\s+void confirmAffiliatesOff\(app\);\s+return;\s+\}/);
  assert.match(page, /unpaid = \(await listAffiliates\(token\)\)\.has_unpaid_balance;/);
  assert.match(page, /if \(unpaid\) setConfirmDisable\(app\);\s+else void handleToggle\(app, false\);/);
  assert.match(page, /t\('items\.affiliates\.confirmDisableBody'\)/);
});

test('the menu item follows the "available or enabled" rule', () => {
  const layout = read('../app/creator/layout.tsx');
  assert.match(layout, /const affiliatesVisible = affiliatesNavVisible\(apps\);/);
  assert.match(layout, /\.\.\.\(affiliatesVisible\s+\? \[\{ label: t\('affiliates'\), href: '\/creator\/affiliates', icon: <Handshake/);
});

test('the page keeps lists usable while switched off; settings and adding need the app', () => {
  const page = read('../app/creator/affiliates/page.tsx');
  assert.match(page, /if \(!app \|\| \(!enabled && !app\.available\)\)/);
  assert.match(page, /\{enabled && <AffiliateSettingsCard app=\{app\} token=\{token\} \/>\}/);
  const manager = read('../components/affiliates/AffiliatesManager.tsx');
  assert.match(manager, /disabled=\{!list\?\.app_enabled\}/);
});

test('the settings card always sends the three keys through the app settings route', () => {
  const card = read('../components/affiliates/AffiliateSettingsCard.tsx');
  assert.match(card, /useStoreAppSettingsForm<AffiliatesSettings>/);
  assert.match(card, /prepare: prepareAffiliatesSettings/);
  for (const key of ['hold_days', 'default_rate_bp', 'self_purchase']) assert.ok(card.includes(`'${key}'`), key);
});

test('the API client only calls /stores/my/affiliates routes', () => {
  assert.equal(AFFILIATES_BASE, '/stores/my/affiliates');
  const client = read('./affiliates.api.ts');
  const paths = [...client.matchAll(/api<[^>]*>\(\s*([^,]+),/g)].map((m) => m[1].trim());
  assert.ok(paths.length >= 11, `found ${paths.length} calls`);
  for (const p of paths) assert.ok(p === 'AFFILIATES_BASE' || p.startsWith('`${AFFILIATES_BASE}'), p);
  // No route takes a store id or slug.
  assert.doesNotMatch(client, /store_id|storeSlug|storeId/);
});

test('only the affiliates components and the coupon badge call the affiliates API', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = readdirSync(root, { recursive: true }).filter((f) => /\.(tsx?|mjs)$/.test(f) && !/\.test\.mjs$/.test(f));
  const users = files
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => !f.startsWith('lib/affiliates'))
    .filter((f) => /affiliates\.api'|\/stores\/my\/affiliates/.test(read(`../${f}`)));
  const allowed = (f) => f.startsWith('components/affiliates/') || f === 'app/creator/apps/page.tsx';
  assert.deepEqual(users.filter((f) => !allowed(f)), []);
});

test('the coupon pages show the read-only "linked to affiliate" badge', () => {
  const list = read('../app/creator/promotions/page.tsx');
  assert.match(list, /const linkedAffiliates = useLinkedAffiliates\(token\);/);
  assert.match(list, /<LinkedAffiliateBadge info=\{linkedAffiliates\.get\(item\.id\)\} \/>/);
  const edit = read('../app/creator/promotions/[id]/page.tsx');
  assert.match(edit, /const linkedAffiliates = useLinkedAffiliates\(token\);/);
  assert.match(edit, /<LinkedAffiliateBadge info=\{linkedAffiliates\.get\(id\)\} \/>/);
  // The hook asks only while the app is available or enabled.
  const badge = read('../components/affiliates/LinkedAffiliateBadge.tsx');
  assert.match(badge, /const active = affiliatesNavVisible\(apps\);/);
  assert.match(badge, /if \(!token \|\| !active\) return;/);
});

test('the add dialog: customer picker, new customer, live code check, store default rate', () => {
  const dialog = read('../components/affiliates/AddAffiliateDialog.tsx');
  assert.match(dialog, /<SearchableSelect\s+id="affiliate-add-customer_id"/);
  assert.match(dialog, /onSearchChange=\{setCustomerQuery\}/);
  assert.match(dialog, /<NewCustomerDialog/);
  assert.match(dialog, /checkCodeAvailable\(token, code, controller\.signal\)/);
  assert.match(dialog, /emptyAddAffiliateForm\(list\.settings\)/);
  assert.match(dialog, /sm:max-w-2xl/);
});

test('ending a code offers "also pause the coupon", on by default', () => {
  const dialog = read('../components/affiliates/EditCodeDialog.tsx');
  assert.match(dialog, /const \[disableCoupon, setDisableCoupon\] = useState\(true\);/);
  assert.match(dialog, /body = \{ status: 'ENDED', disable_coupon: disableCoupon \};/);
});

test('mark paid sends the amount the owner saw; the adjustment needs a reason', () => {
  const payout = read('../components/affiliates/PayoutDialog.tsx');
  assert.match(payout, /expected_total: expected,/);
  assert.match(payout, /max=\{today\}/);
  const adjust = read('../components/affiliates/AdjustDialog.tsx');
  assert.match(adjust, /const ready = !!customer && parsed !== null && reasonOk;/);
});

test('no physical direction classes in the affiliates screens (RTL)', () => {
  const dir = fileURLToPath(new URL('../components/affiliates/', import.meta.url));
  const files = readdirSync(dir).filter((f) => f.endsWith('.tsx')).map((f) => `../components/affiliates/${f}`);
  files.push('../app/creator/affiliates/page.tsx');
  const physical = /(?:^|[\s"'`])(?:-?(?:ml|mr|pl|pr)-|(?:left|right)-\d|text-(?:left|right)\b|border-[lr]\b|border-[lr]-|rounded-[lr]-|rounded-[lr]\b)/;
  for (const file of files) {
    const classes = [...read(file).matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] ?? m[2]);
    for (const c of classes) assert.doesNotMatch(c, physical, `${file}: ${c}`);
  }
});
