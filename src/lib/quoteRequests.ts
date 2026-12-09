// Pure logic of the quote request screens (store app `catalog_quote`,
// Namez Business phase 6: request list, request detail, app settings).
// No React, no fetch: everything here runs under `node --test`.
//
// The normalizers copy named fields only, so a view kept in screen state
// holds exactly what the screens show.

export const CATALOG_QUOTE_APP_KEY = 'catalog_quote';
export const QUOTE_REQUESTS_BASE = '/stores/my/quote-requests';
export const QUOTE_REQUESTS_HREF = '/creator/quote-requests';

export const QUOTE_TABS = ['requests', 'settings'] as const;
export type QuoteTab = (typeof QUOTE_TABS)[number];

export const QUOTE_STATUSES = ['NEW', 'IN_PROGRESS', 'QUOTED', 'WON', 'LOST', 'SPAM'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

/** Mail state as shown: NOT_SENT = still pending long after the request. */
export const QUOTE_MAIL_STATES = ['PENDING', 'SENT', 'FAILED', 'NOT_SENT'] as const;
export type QuoteMailStateKey = (typeof QUOTE_MAIL_STATES)[number];

export const QUOTE_EVENT_TYPES = ['CREATED', 'STATUS', 'NOTE', 'MAIL_OWNER', 'MAIL_CUSTOMER', 'RESEND'] as const;
export type QuoteEventType = (typeof QUOTE_EVENT_TYPES)[number];

export const QUOTE_PRINT_CHOICES = ['NONE', 'PRINT', 'EMBROIDERY', 'UNSURE'] as const;
export type QuotePrintChoice = (typeof QUOTE_PRINT_CHOICES)[number];

export const QUOTE_RESEND_TARGETS = ['owner', 'customer', 'both'] as const;
export type QuoteResendTarget = (typeof QUOTE_RESEND_TARGETS)[number];

export const QUOTE_PHONE_MODES = ['optional', 'required', 'hidden'] as const;
export type QuotePhoneMode = (typeof QUOTE_PHONE_MODES)[number];

export const QUOTE_MAIL_LOCALES = ['sv', 'en'] as const;
export type QuoteMailLocale = (typeof QUOTE_MAIL_LOCALES)[number];

export const QUOTE_MAIL_TEXT_KEYS = ['owner_subject', 'owner_intro', 'customer_subject', 'customer_intro'] as const;
export type QuoteMailTextKey = (typeof QUOTE_MAIL_TEXT_KEYS)[number];

/** API limits mirrored for the forms (catalog-quote.constants.ts / -settings.ts). */
export const QUOTE_PAGE_SIZE = 20;
export const QUOTE_SEARCH_MAX = 120;
export const QUOTE_NOTE_MAX = 4000;
export const QUOTE_MAX_RESENDS = 5;
export const QUOTE_MAIL_SUBJECT_MAX = 150;
export const QUOTE_MAIL_INTRO_MAX = 1000;
export const QUOTE_PRIVACY_PATH_MAX = 200;

// Codes the owner routes answer. Each one has a friendly sentence under
// `errors.<CODE>` in the six locales (parity test).
export const QUOTE_ERROR_CODES = ['QUOTE_REQUEST_NOT_FOUND', 'QUOTE_RESEND_LIMIT', 'QUOTE_RESEND_SPAM', 'QUOTE_UPDATE_FAILED'] as const;

// ─── Views ───────────────────────────────────────────────────────────────────

export interface QuoteListItem {
  id: string;
  number: string;
  status: QuoteStatus;
  created_at: string | null;
  company: string;
  name: string;
  email: string;
  currency: string;
  total_pieces: number;
  estimated_total: number;
  mail_owner: QuoteMailStateKey;
  mail_customer: QuoteMailStateKey;
}

export type QuoteCounts = Record<QuoteStatus, number>;

export interface QuoteListPage {
  items: QuoteListItem[];
  total: number;
  page: number;
  limit: number;
  counts: QuoteCounts;
}

export interface QuoteMailView {
  state: QuoteMailStateKey;
  at: string | null;
  resends: number;
}

export interface QuoteLineView {
  id: string;
  title: string;
  supplier_ref: string | null;
  model_ref: string | null;
  colour: string | null;
  size: string | null;
  image_url: string | null;
  quantity: number;
  list_unit_price: number;
  unit_price: number;
  tier_label: string | null;
  tier_pct: number;
  line_total: number;
}

export interface QuoteEventView {
  id: string;
  type: QuoteEventType;
  actor_role: string | null;
  by_me: boolean;
  created_at: string | null;
  /** STATUS: previous and next state. */
  from: QuoteStatus | null;
  to: QuoteStatus | null;
  /** MAIL_* and RESEND: which mail and whether it was handed over. */
  target: 'owner' | 'customer' | null;
  ok: boolean | null;
  /** NOTE: the note was emptied. */
  cleared: boolean;
}

export interface QuoteContactView {
  name: string;
  company: string;
  org_number: string | null;
  email: string;
  phone: string | null;
  needed_by: string | null;
  print_choice: string | null;
  message: string | null;
}

export interface QuoteDetail {
  id: string;
  number: string;
  status: QuoteStatus;
  created_at: string | null;
  updated_at: string | null;
  contact: QuoteContactView;
  locale: string | null;
  host: string | null;
  currency: string;
  total_pieces: number;
  estimated_total: number;
  /**
   * Whether the prices of the request hold tax, as the customer saw them
   * (kept with the request). Null when unknown: no VAT wording is shown.
   */
  tax_mode: QuoteTaxMode | null;
  internal_note: string;
  mail: { owner: QuoteMailView; customer: QuoteMailView };
  lines: QuoteLineView[];
  events: QuoteEventView[];
}

export type QuoteTaxMode = 'INCLUSIVE' | 'EXCLUSIVE';

const quoteTaxMode = (v: unknown): QuoteTaxMode | null => (v === 'INCLUSIVE' || v === 'EXCLUSIVE' ? v : null);

/** Message key (under `detail.lines`) of the estimate note for a tax mode. */
export function quoteEstimateNoteKey(mode: QuoteTaxMode | null): 'estimateNote' | 'estimateNoteExcl' | 'estimateNoteIncl' {
  return mode === 'EXCLUSIVE' ? 'estimateNoteExcl' : mode === 'INCLUSIVE' ? 'estimateNoteIncl' : 'estimateNote';
}

// ─── Small readers ───────────────────────────────────────────────────────────

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const rec = (v: unknown): Rec => (isRecord(v) ? v : {});
const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.slice(0, max) : '');
const strOrNull = (v: unknown, max = 500): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : fallback;
const oneOfOrNull = <T extends string>(v: unknown, values: readonly T[]): T | null =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : null;

// ─── Normalizers ─────────────────────────────────────────────────────────────

export function normalizeQuoteCounts(raw: unknown): QuoteCounts {
  const o = rec(raw);
  const out = {} as QuoteCounts;
  for (const status of QUOTE_STATUSES) out[status] = Math.max(0, Math.floor(num(o[status])));
  return out;
}

export function normalizeQuoteListItem(raw: unknown): QuoteListItem | null {
  const o = rec(raw);
  const id = str(o.id, 64);
  if (!id) return null;
  return {
    id,
    number: str(o.number, 40),
    status: oneOf(o.status, QUOTE_STATUSES, 'NEW'),
    created_at: strOrNull(o.created_at, 40),
    company: str(o.company, 200),
    name: str(o.name, 200),
    email: str(o.email, 320),
    currency: str(o.currency, 8),
    total_pieces: num(o.total_pieces),
    estimated_total: num(o.estimated_total),
    mail_owner: oneOf(o.mail_owner, QUOTE_MAIL_STATES, 'PENDING'),
    mail_customer: oneOf(o.mail_customer, QUOTE_MAIL_STATES, 'PENDING'),
  };
}

export function normalizeQuoteListPage(raw: unknown): QuoteListPage {
  const o = rec(raw);
  const items = list(o.items)
    .map(normalizeQuoteListItem)
    .filter((v): v is QuoteListItem => v !== null);
  return {
    items,
    total: Math.max(num(o.total), items.length),
    page: num(o.page) || 1,
    limit: num(o.limit) || QUOTE_PAGE_SIZE,
    counts: normalizeQuoteCounts(o.counts),
  };
}

/** `{ count }` of the menu badge; anything odd is 0. */
export function normalizeQuoteNewCount(raw: unknown): number {
  const n = num(rec(raw).count);
  return n > 0 ? Math.floor(n) : 0;
}

/** Menu badge of the NEW count: hidden at 0, capped at "99+". */
export function quoteNewBadge(count: number): string | undefined {
  if (!Number.isFinite(count) || count < 1) return undefined;
  return count > 99 ? '99+' : String(Math.floor(count));
}

function mailView(raw: unknown): QuoteMailView {
  const o = rec(raw);
  const status = oneOf(o.status, ['PENDING', 'SENT', 'FAILED'] as const, 'PENDING');
  return {
    // A mail still pending long after the request is shown as "not sent".
    state: status === 'PENDING' && o.stale === true ? 'NOT_SENT' : status,
    at: strOrNull(o.at, 40),
    resends: Math.max(0, Math.floor(num(o.resends))),
  };
}

function lineView(raw: unknown): QuoteLineView | null {
  const o = rec(raw);
  const id = str(o.id, 64);
  if (!id) return null;
  return {
    id,
    title: str(o.title, 300),
    supplier_ref: strOrNull(o.supplier_ref, 128),
    model_ref: strOrNull(o.model_ref, 128),
    colour: strOrNull(o.colour, 128),
    size: strOrNull(o.size, 64),
    image_url: strOrNull(o.image_url, 1000),
    quantity: num(o.quantity),
    list_unit_price: num(o.list_unit_price),
    unit_price: num(o.unit_price),
    tier_label: strOrNull(o.tier_label, 64),
    tier_pct: num(o.tier_pct),
    line_total: num(o.line_total),
  };
}

function eventView(raw: unknown): QuoteEventView | null {
  const o = rec(raw);
  const id = str(o.id, 64);
  const type = oneOfOrNull(o.type, QUOTE_EVENT_TYPES);
  if (!id || !type) return null;
  const data = rec(o.data);
  return {
    id,
    type,
    actor_role: strOrNull(o.actor_role, 32),
    by_me: o.by_me === true,
    created_at: strOrNull(o.created_at, 40),
    from: oneOfOrNull(data.from, QUOTE_STATUSES),
    to: oneOfOrNull(data.to, QUOTE_STATUSES),
    target: oneOfOrNull(data.target, ['owner', 'customer'] as const),
    ok: typeof data.ok === 'boolean' ? data.ok : null,
    cleared: data.cleared === true,
  };
}

/** One request with its lines, events and mail states; null when malformed. */
export function normalizeQuoteDetail(raw: unknown): QuoteDetail | null {
  const o = rec(raw);
  const id = str(o.id, 64);
  if (!id) return null;
  const contact = rec(o.contact);
  const mail = rec(o.mail);
  return {
    id,
    number: str(o.number, 40),
    status: oneOf(o.status, QUOTE_STATUSES, 'NEW'),
    created_at: strOrNull(o.created_at, 40),
    updated_at: strOrNull(o.updated_at, 40),
    contact: {
      name: str(contact.name, 200),
      company: str(contact.company, 200),
      org_number: strOrNull(contact.org_number, 64),
      email: str(contact.email, 320),
      phone: strOrNull(contact.phone, 64),
      needed_by: strOrNull(contact.needed_by, 10),
      print_choice: strOrNull(contact.print_choice, 32),
      message: strOrNull(contact.message, 5000),
    },
    locale: strOrNull(o.locale, 16),
    host: strOrNull(o.host, 255),
    currency: str(o.currency, 8),
    total_pieces: num(o.total_pieces),
    estimated_total: num(o.estimated_total),
    // The only value read from the price snapshot.
    tax_mode: quoteTaxMode(rec(o.pricing).tax_mode),
    internal_note: str(o.internal_note, QUOTE_NOTE_MAX),
    mail: { owner: mailView(mail.owner), customer: mailView(mail.customer) },
    lines: list(o.lines)
      .map(lineView)
      .filter((v): v is QuoteLineView => v !== null),
    events: list(o.events)
      .map(eventView)
      .filter((v): v is QuoteEventView => v !== null),
  };
}

// ─── Visibility ──────────────────────────────────────────────────────────────

interface AppRow {
  key: string;
  available: boolean;
  enabled: boolean;
}

/**
 * The menu item and the screens exist only for a store whose app is both
 * made available by the admin and switched on (the owner routes answer 403
 * otherwise). Every other store gets no item, and no request is made to the
 * quote request routes.
 */
export function quoteRequestsVisible(apps: readonly AppRow[] | null | undefined): boolean {
  if (!apps) return false;
  const app = apps.find((a) => a.key === CATALOG_QUOTE_APP_KEY);
  return !!app && app.available === true && app.enabled === true;
}

// ─── Status helpers ──────────────────────────────────────────────────────────

const STATUS_BADGES: Record<QuoteStatus, string> = {
  NEW: 'bg-sky-50 text-sky-700 border-sky-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border-amber-200',
  QUOTED: 'bg-violet-50 text-violet-700 border-violet-200',
  WON: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  LOST: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  SPAM: 'bg-red-50 text-red-700 border-red-200',
};

const MAIL_BADGES: Record<QuoteMailStateKey, string> = {
  PENDING: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  SENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  NOT_SENT: 'bg-amber-50 text-amber-700 border-amber-200',
};

export const quoteStatusBadgeClass = (status: QuoteStatus): string => STATUS_BADGES[status];
export const quoteMailBadgeClass = (state: QuoteMailStateKey): string => MAIL_BADGES[state];

/** A known print choice, else null (the raw value is then not shown as a label). */
export const quotePrintChoiceKey = (value: string | null | undefined): QuotePrintChoice | null =>
  oneOfOrNull(value, QUOTE_PRINT_CHOICES);

/** Who an event is attributed to: the viewer, the store owner, or the system. */
export function quoteEventActorKey(event: Pick<QuoteEventView, 'by_me' | 'actor_role' | 'type'>): 'you' | 'owner' | 'customer' | 'system' {
  if (event.by_me) return 'you';
  if (event.actor_role === 'OWNER') return 'owner';
  return event.type === 'CREATED' ? 'customer' : 'system';
}

/**
 * Sentence key (under `quoteRequests.events`) of one history row. A mail
 * result has a sent and a failed form per target; unknown data falls back to
 * the plain type sentence.
 */
export function quoteEventTextKey(event: Pick<QuoteEventView, 'type' | 'target' | 'ok' | 'cleared' | 'from' | 'to'>): string {
  switch (event.type) {
    case 'CREATED':
      return 'created';
    case 'STATUS':
      return event.from && event.to ? 'status' : 'statusPlain';
    case 'NOTE':
      return event.cleared ? 'noteCleared' : 'noteSaved';
    case 'MAIL_OWNER':
      return event.ok === false ? 'mailOwnerFailed' : 'mailOwnerSent';
    case 'MAIL_CUSTOMER':
      return event.ok === false ? 'mailCustomerFailed' : 'mailCustomerSent';
    case 'RESEND':
      if (event.target === 'customer') return event.ok === false ? 'resendCustomerFailed' : 'resendCustomerSent';
      return event.ok === false ? 'resendOwnerFailed' : 'resendOwnerSent';
  }
}

// ─── Resend ──────────────────────────────────────────────────────────────────

export type ResendBlocker = 'limit' | 'spam' | null;

/**
 * Why one resend target cannot be chosen: the per-mail limit is reached, or
 * (customer mail only) the request is marked as spam. `both` is blocked when
 * either mail is.
 */
export function resendBlocker(
  detail: Pick<QuoteDetail, 'status' | 'mail'>,
  target: QuoteResendTarget,
): ResendBlocker {
  const one = (t: 'owner' | 'customer'): ResendBlocker => {
    if (t === 'customer' && detail.status === 'SPAM') return 'spam';
    return detail.mail[t].resends >= QUOTE_MAX_RESENDS ? 'limit' : null;
  };
  if (target === 'both') return one('customer') ?? one('owner');
  return one(target);
}

/** First target that may be chosen, for the dialog's default; null = none. */
export function defaultResendTarget(detail: Pick<QuoteDetail, 'status' | 'mail'>): QuoteResendTarget | null {
  // A failed or unsent mail is the likely reason the dialog was opened.
  const needs = (t: 'owner' | 'customer') => detail.mail[t].state !== 'SENT' && resendBlocker(detail, t) === null;
  if (needs('owner')) return 'owner';
  if (needs('customer')) return 'customer';
  return QUOTE_RESEND_TARGETS.find((t) => resendBlocker(detail, t) === null) ?? null;
}

// ─── Errors ──────────────────────────────────────────────────────────────────

/**
 * Translation key of a failed request: `errors.<CODE>` when a sentence exists
 * for the code, `tooMany` (under `quoteRequests.errors`) for a rate limit
 * without a code, the generic sentence otherwise. Raw server or validator
 * text is never shown on these screens.
 */
export function quoteErrorKey(
  err: unknown,
  hasTranslation: (code: string) => boolean,
): { namespace: 'errors' | 'own'; key: string } {
  const o = isRecord(err) || err instanceof Error ? (err as { code?: unknown; status?: unknown }) : {};
  if (typeof o.code === 'string' && o.code && hasTranslation(o.code)) return { namespace: 'errors', key: o.code };
  if (o.status === 429) return { namespace: 'own', key: 'tooMany' };
  return { namespace: 'errors', key: 'generic' };
}

/** The request no longer exists (deleted, or of another store). */
export const isQuoteNotFound = (err: unknown): boolean =>
  (isRecord(err) || err instanceof Error) && (err as { code?: unknown }).code === 'QUOTE_REQUEST_NOT_FOUND';

// ─── Queries and formatting ──────────────────────────────────────────────────

export interface QuoteListState {
  status: QuoteStatus | '';
  q: string;
  page: number;
}

export function quoteListQuery(state: QuoteListState, limit: number = QUOTE_PAGE_SIZE): string {
  const sp = new URLSearchParams();
  if (state.status && (QUOTE_STATUSES as readonly string[]).includes(state.status)) sp.set('status', state.status);
  const q = state.q.trim().slice(0, QUOTE_SEARCH_MAX);
  if (q) sp.set('q', q);
  sp.set('page', String(Math.max(1, Math.floor(state.page) || 1)));
  sp.set('limit', String(limit));
  return `?${sp.toString()}`;
}

/** Query of the CSV export: the status filter of the list, nothing else. */
export function quoteExportQuery(status: QuoteStatus | ''): string {
  return status && (QUOTE_STATUSES as readonly string[]).includes(status) ? `?status=${status}` : '';
}

export const quotePageCount = (total: number, limit: number): number => Math.max(1, Math.ceil(total / Math.max(1, limit)));

/** Total over every state (label of the "all" filter option). */
export const quoteCountsTotal = (counts: QuoteCounts): number => QUOTE_STATUSES.reduce((sum, s) => sum + counts[s], 0);

/** A count with the locale's grouping. */
export function formatQuoteCount(value: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale).format(value);
  } catch {
    return String(value);
  }
}

/** An amount in the request's currency; plain number + code when the code is odd. */
export function formatQuoteMoney(value: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`.trim();
  }
}

/** Date and time of an ISO text in the locale; null when there is none. */
export function formatQuoteDateTime(value: string | null | undefined, locale: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return d.toISOString();
  }
}

/** A `YYYY-MM-DD` day in the locale (no time zone shift); null when there is none. */
export function formatQuoteDay(value: string | null | undefined, locale: string): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  } catch {
    return value;
  }
}

/** `mailto:` link to the customer with the request number as the subject. */
export function quoteReplyHref(email: string, number: string): string | null {
  if (!/^[^\s@<>"']+@[^\s@<>"']+$/.test(email)) return null;
  return `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent(`Re: ${number}`)}`;
}

// ─── Settings ────────────────────────────────────────────────────────────────

export type QuoteMailTexts = Record<QuoteMailTextKey, string>;

/**
 * The app's settings exactly as they are sent (PUT /stores/my/apps/
 * catalog_quote replaces the whole object and refuses unknown keys). The
 * eight mail texts are always present; an empty one means "built-in text".
 */
export interface QuoteSettingsForm {
  mode: 'catalog';
  price_visibility: 'public';
  org_number_required: boolean;
  form: { phone: QuotePhoneMode; needed_by: boolean; print_choice: boolean };
  privacy_path: string;
  number_prefix: string;
  mail: Record<QuoteMailLocale, QuoteMailTexts>;
}

export const QUOTE_SETTINGS_DEFAULTS: QuoteSettingsForm = {
  mode: 'catalog',
  price_visibility: 'public',
  org_number_required: false,
  form: { phone: 'optional', needed_by: true, print_choice: true },
  privacy_path: '/legal/privacy',
  number_prefix: 'OF',
  mail: {
    sv: { owner_subject: '', owner_intro: '', customer_subject: '', customer_intro: '' },
    en: { owner_subject: '', owner_intro: '', customer_subject: '', customer_intro: '' },
  },
};

const isPrefix = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{1,6}$/.test(v);

function isPrivacyPath(v: unknown): v is string {
  return (
    typeof v === 'string' &&
    v.length <= QUOTE_PRIVACY_PATH_MAX &&
    /^\/(?!\/)[^\s\\]*$/.test(v) &&
    ![...v].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)
  );
}

const OWNER_PLACEHOLDERS = new Set(['number', 'store', 'company']);
// The customer mail goes to an address the visitor typed, so nothing the
// visitor typed ({company}) may be placed into it (same rule as the API).
const CUSTOMER_PLACEHOLDERS = new Set(['number', 'store']);
const badPlaceholder = (v: string, known: Set<string>): boolean => [...v.matchAll(/\{([^{}]*)\}/g)].some((m) => !known.has(m[1]));

/** Lenient read of the stored settings (same rules as the API's runtime parse). */
export function normalizeQuoteSettings(raw: unknown): QuoteSettingsForm {
  const r = rec(raw);
  const f = rec(r.form);
  const d = QUOTE_SETTINGS_DEFAULTS;
  const mailRaw = rec(r.mail);
  const texts = (locale: QuoteMailLocale): QuoteMailTexts => {
    const o = rec(mailRaw[locale]);
    const out = { ...d.mail[locale] };
    for (const key of QUOTE_MAIL_TEXT_KEYS) {
      const max = key.endsWith('_subject') ? QUOTE_MAIL_SUBJECT_MAX : QUOTE_MAIL_INTRO_MAX;
      if (typeof o[key] === 'string') out[key] = (o[key] as string).slice(0, max);
    }
    return out;
  };
  return {
    mode: 'catalog',
    price_visibility: 'public',
    org_number_required: typeof r.org_number_required === 'boolean' ? r.org_number_required : d.org_number_required,
    form: {
      phone: oneOf(f.phone, QUOTE_PHONE_MODES, d.form.phone),
      needed_by: typeof f.needed_by === 'boolean' ? f.needed_by : d.form.needed_by,
      print_choice: typeof f.print_choice === 'boolean' ? f.print_choice : d.form.print_choice,
    },
    privacy_path: isPrivacyPath(r.privacy_path) ? r.privacy_path : d.privacy_path,
    number_prefix: isPrefix(r.number_prefix) ? r.number_prefix : d.number_prefix,
    mail: { sv: texts('sv'), en: texts('en') },
  };
}

export function sameQuoteSettings(a: QuoteSettingsForm, b: QuoteSettingsForm): boolean {
  return (
    a.org_number_required === b.org_number_required &&
    a.form.phone === b.form.phone &&
    a.form.needed_by === b.form.needed_by &&
    a.form.print_choice === b.form.print_choice &&
    a.privacy_path === b.privacy_path &&
    a.number_prefix === b.number_prefix &&
    QUOTE_MAIL_LOCALES.every((l) => QUOTE_MAIL_TEXT_KEYS.every((k) => a.mail[l][k] === b.mail[l][k]))
  );
}

/** The form as it is sent: trimmed path, prefix and subjects; blank intros emptied. */
export function prepareQuoteSettings(form: QuoteSettingsForm): QuoteSettingsForm {
  const texts = (t: QuoteMailTexts): QuoteMailTexts => ({
    owner_subject: t.owner_subject.trim(),
    owner_intro: t.owner_intro.trim() ? t.owner_intro : '',
    customer_subject: t.customer_subject.trim(),
    customer_intro: t.customer_intro.trim() ? t.customer_intro : '',
  });
  return {
    mode: 'catalog',
    price_visibility: 'public',
    org_number_required: form.org_number_required,
    form: { ...form.form },
    privacy_path: form.privacy_path.trim(),
    number_prefix: form.number_prefix.trim().toUpperCase(),
    mail: { sv: texts(form.mail.sv), en: texts(form.mail.en) },
  };
}

export type QuoteSettingsIssueKind =
  | 'prefix'
  | 'privacyPath'
  | 'subjectTooLong'
  | 'subjectChars'
  | 'introTooLong'
  | 'placeholder'
  | 'customerPlaceholder';

export interface QuoteSettingsIssue {
  /** Id of the form field to focus, e.g. `quote-number-prefix`, `quote-mail-sv-owner_subject`. */
  field: string;
  kind: QuoteSettingsIssueKind;
}

export const quoteMailFieldId = (locale: QuoteMailLocale, key: QuoteMailTextKey): string => `quote-mail-${locale}-${key}`;

/**
 * Problems of the settings form, in field order, checked before the save so
 * the owner gets a sentence per field instead of the validator's text.
 * Mirrors the API's strict validation of what this form can send.
 */
export function quoteSettingsIssues(form: QuoteSettingsForm): QuoteSettingsIssue[] {
  const issues: QuoteSettingsIssue[] = [];
  const sent = prepareQuoteSettings(form);
  if (!isPrivacyPath(sent.privacy_path)) issues.push({ field: 'quote-privacy-path', kind: 'privacyPath' });
  if (!isPrefix(sent.number_prefix)) issues.push({ field: 'quote-number-prefix', kind: 'prefix' });
  for (const locale of QUOTE_MAIL_LOCALES) {
    for (const key of QUOTE_MAIL_TEXT_KEYS) {
      const value = sent.mail[locale][key];
      const field = quoteMailFieldId(locale, key);
      const customer = key.startsWith('customer_');
      const bad = badPlaceholder(value, customer ? CUSTOMER_PLACEHOLDERS : OWNER_PLACEHOLDERS);
      const kind = customer ? 'customerPlaceholder' : 'placeholder';
      if (key.endsWith('_subject')) {
        if (value.length > QUOTE_MAIL_SUBJECT_MAX) issues.push({ field, kind: 'subjectTooLong' });
        else if (/[<>\r\n]/.test(value)) issues.push({ field, kind: 'subjectChars' });
        else if (bad) issues.push({ field, kind });
      } else if (value.length > QUOTE_MAIL_INTRO_MAX) issues.push({ field, kind: 'introTooLong' });
      else if (bad) issues.push({ field, kind });
    }
  }
  return issues;
}

// ─── Payment-method warning (plan 3.7, layer 2) ──────────────────────────────

export const QUOTE_PAYMENT_METHODS = ['card', 'cod', 'kustom'] as const;
export type QuotePaymentMethod = (typeof QUOTE_PAYMENT_METHODS)[number];

/** `/payments/config?store=<slug>`: the public payment config of the store. */
export function quotePaymentConfigPath(slug: string): string {
  return `/payments/config?store=${encodeURIComponent(slug)}`;
}

/**
 * Payment methods a catalog store still has configured. A catalog store must
 * take no payment, so each entry is a warning: card (the public payment
 * config reports Stripe as usable for the store), Kustom (same answer) and
 * cash on delivery (the store's own switch). Unknown input reports nothing.
 */
export function configuredPaymentMethods(config: unknown, store: unknown): QuotePaymentMethod[] {
  const c = rec(config);
  const out: QuotePaymentMethod[] = [];
  if (c.stripeConfigured === true) out.push('card');
  if (rec(store).cod_enabled === true) out.push('cod');
  if (c.kustomEnabled === true) out.push('kustom');
  return out;
}
