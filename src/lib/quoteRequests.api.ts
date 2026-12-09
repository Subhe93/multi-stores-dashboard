// API calls of the quote request screens (store app `catalog_quote`).
//
// The eight owner routes live under `/stores/my/quote-requests`; the store
// always comes from the session, so no call sends a store id. Every answer
// goes through a normalizer that copies named fields only. The app's settings
// are saved through the generic PUT /stores/my/apps/catalog_quote (see
// QuoteSettingsPanel).
//
// This file is imported only by the two quote request routes, their
// components and the menu badge hook (static check in
// quoteRequestsApp.test.mjs): a store without the app never requests these
// routes.

import { api } from '@/lib/api';
import { downloadAuthed } from '@/lib/http';
import {
  QUOTE_REQUESTS_BASE,
  configuredPaymentMethods,
  normalizeQuoteDetail,
  normalizeQuoteListPage,
  normalizeQuoteNewCount,
  quoteExportQuery,
  quoteListQuery,
  quotePaymentConfigPath,
  type QuoteDetail,
  type QuoteListPage,
  type QuoteListState,
  type QuotePaymentMethod,
  type QuoteResendTarget,
  type QuoteStatus,
} from '@/lib/quoteRequests';
import { fetchMyStore } from '@/lib/useStorefrontUrl';

const id = (value: string) => encodeURIComponent(value);

/** An answer of an unexpected form is treated as a failed request. */
function must<T>(value: T | null): T {
  if (value === null) throw new Error('Unexpected response');
  return value;
}

/** O1. Requests of the store, newest first, with the count per state. */
export async function listQuoteRequests(token: string, state: QuoteListState): Promise<QuoteListPage> {
  return normalizeQuoteListPage(await api<unknown>(`${QUOTE_REQUESTS_BASE}${quoteListQuery(state)}`, { token }));
}

/** O2. Number of NEW requests (menu badge). */
export async function getQuoteNewCount(token: string): Promise<number> {
  return normalizeQuoteNewCount(await api<unknown>(`${QUOTE_REQUESTS_BASE}/new-count`, { token }));
}

/** O3. One request with lines, events and mail states. */
export async function getQuoteRequest(token: string, requestId: string): Promise<QuoteDetail> {
  return must(normalizeQuoteDetail(await api<unknown>(`${QUOTE_REQUESTS_BASE}/${id(requestId)}`, { token })));
}

/** O4. Changes the state; any state may follow any other. */
export async function setQuoteStatus(token: string, requestId: string, status: QuoteStatus): Promise<QuoteDetail> {
  const raw = await api<unknown>(`${QUOTE_REQUESTS_BASE}/${id(requestId)}/status`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ status }),
  });
  return must(normalizeQuoteDetail(raw));
}

/** O5. Saves the internal note; empty text clears it. */
export async function setQuoteNote(token: string, requestId: string, note: string): Promise<QuoteDetail> {
  const raw = await api<unknown>(`${QUOTE_REQUESTS_BASE}/${id(requestId)}/note`, {
    method: 'PUT',
    token,
    body: JSON.stringify({ internal_note: note }),
  });
  return must(normalizeQuoteDetail(raw));
}

/** O6. Sends the owner mail, the customer mail or both again. */
export async function resendQuoteMail(token: string, requestId: string, target: QuoteResendTarget): Promise<QuoteDetail> {
  const raw = await api<unknown>(`${QUOTE_REQUESTS_BASE}/${id(requestId)}/resend-mail`, {
    method: 'POST',
    token,
    body: JSON.stringify({ target }),
  });
  return must(normalizeQuoteDetail(raw));
}

/** O7. Deletes the request for good. */
export async function deleteQuoteRequest(token: string, requestId: string): Promise<void> {
  await api<void>(`${QUOTE_REQUESTS_BASE}/${id(requestId)}`, { method: 'DELETE', token });
}

/** O8. CSV of the requests in the chosen state (at most 5000 rows). */
export function downloadQuoteRequestsCsv(token: string, status: QuoteStatus | ''): Promise<void> {
  return downloadAuthed(`${QUOTE_REQUESTS_BASE}/export.csv${quoteExportQuery(status)}`, token, 'quote-requests.csv');
}

/**
 * Payment methods still configured on the store (settings tab warning). Two
 * existing reads, no new API route: the public payment config of the store
 * and the store's own row (shared, cached request).
 */
export async function getConfiguredPaymentMethods(token: string): Promise<QuotePaymentMethod[]> {
  const store = await fetchMyStore(token);
  const config = await api<unknown>(quotePaymentConfigPath(store.slug), { token });
  return configuredPaymentMethods(config, store);
}
