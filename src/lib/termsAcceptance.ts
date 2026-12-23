// ── Terms acceptance of an order (M190) ──────────────────────────────────────
// Reads `Order.terms_acceptance` as GET /orders/:id returns it. The store
// owner and admins get the full object; other readers get it without `ip`,
// `user_agent` and `hash`, or not at all.

export const TERMS_ACCEPTANCE_SOURCES = ['checkbox', 'kustom'] as const;
export type TermsAcceptanceSource = (typeof TERMS_ACCEPTANCE_SOURCES)[number];

export interface TermsAcceptance {
  accepted_at: string;
  terms_url: string;
  privacy_url: string;
  refund_url: string | null;
  terms_version: string;
  /** The checkbox text the customer saw. */
  text: string;
  locale: string | null;
  /** Null for a source this dashboard does not know yet. */
  source: TermsAcceptanceSource | null;
  hash: string | null;
  ip: string | null;
  user_agent: string | null;
}

/** The order field: absent = not sent to this reader, null = none recorded. */
export interface OrderTermsAcceptanceFields {
  terms_acceptance?: unknown;
}

function text(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() !== '' ? raw : null;
}

/** The acceptance of an order, or null when there is none (or it is unreadable). */
export function readTermsAcceptance(raw: unknown): TermsAcceptance | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const acceptedAt = text(r.accepted_at);
  if (!acceptedAt) return null;
  return {
    accepted_at: acceptedAt,
    terms_url: text(r.terms_url) ?? '',
    privacy_url: text(r.privacy_url) ?? '',
    refund_url: text(r.refund_url),
    terms_version: text(r.terms_version) ?? '',
    text: text(r.text) ?? '',
    locale: text(r.locale),
    source: (TERMS_ACCEPTANCE_SOURCES as readonly unknown[]).includes(r.source) ? (r.source as TermsAcceptanceSource) : null,
    hash: text(r.hash),
    ip: text(r.ip),
    user_agent: text(r.user_agent),
  };
}

/** The URL when it is safe to use as a link target (http / https only), else null. */
export function safeLinkHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}
