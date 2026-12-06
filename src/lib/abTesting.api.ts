// API calls of the A/B experiments screens (M181).
//
// Three groups:
// - ADMIN (`/admin/ab-testing/...`): authoring on any store, transitions,
//   preview token, store settings (consent). Platform admin only.
// - OWNER, read-only (`/stores/my/ab-testing/...`): list, detail, results and
//   ONE write: end. Every store owner; a preview token is never kept.
// - OWNER, authoring (M181b, same base path): the owner of an INDEPENDENT
//   store creates, edits, starts, pauses, resumes, ends, duplicates and
//   deletes experiments of the own store. The store always comes from the
//   session: no owner call sends a store id. Saving new JS and starting may
//   be answered with REAUTH_REQUIRED; the call is then repeated with the
//   step-up credentials.
//
// The screens never call a group directly: they get an `AbAuthoringClient`
// (`adminAbClient` / `ownerAbClient`), so one set of components serves both.

import { api } from '@/lib/api';
import {
  abListQuery,
  abStepUpBody,
  normalizeExperimentDetail,
  normalizeExperimentsPage,
  normalizeOwnerSettings,
  normalizePickerProducts,
  normalizeResults,
  normalizeSections,
  normalizeStoreSettings,
  type AbExperimentDetail,
  type AbExperimentsPage,
  type AbFormValues,
  type AbOwnerSettings,
  type AbPickerProduct,
  type AbResults,
  type AbSectionsAnswer,
  type AbStepUpCredentials,
  type AbStoreSettings,
} from '@/lib/abTesting';

const ADMIN = '/admin/ab-testing';
const OWNER = '/stores/my/ab-testing';
const id = (value: string) => encodeURIComponent(value);

/** An answer that is not an experiment is treated as a failed request. */
function detail(raw: unknown): AbExperimentDetail {
  const value = normalizeExperimentDetail(raw);
  if (!value) throw new Error('Unexpected response');
  return value;
}

function previewToken(raw: unknown): string {
  const value = (raw as { preview_token?: unknown } | null)?.preview_token;
  if (typeof value !== 'string' || !value) throw new Error('Unexpected response');
  return value;
}

/** Query of the product picker: at most 30 rows, search trimmed and capped. */
function productQuery(search: string): string {
  const sp = new URLSearchParams({ limit: '30' });
  const q = search.trim().slice(0, 100);
  if (q) sp.set('search', q);
  return sp.toString();
}

function results(raw: unknown): AbResults {
  const value = normalizeResults(raw);
  if (!value) throw new Error('Unexpected response');
  return value;
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export async function adminListExperiments(
  token: string,
  params: { store_id?: string; status?: string; search?: string; page?: number; limit?: number },
): Promise<AbExperimentsPage> {
  return normalizeExperimentsPage(await api<unknown>(`${ADMIN}/experiments${abListQuery(params)}`, { token }));
}

export async function adminGetExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  return detail(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}`, { token }));
}

/** Create body shared by both authors (the admin adds the store id). */
function createBody(values: AbFormValues): Record<string, unknown> {
  const notes = values.notes.trim();
  return {
    name: values.name.trim(),
    ...(notes ? { notes: values.notes } : {}),
    split_b: values.split_b,
    css: values.css,
    js: values.js,
    products: values.products,
  };
}

export async function adminCreateExperiment(token: string, storeId: string, values: AbFormValues): Promise<AbExperimentDetail> {
  return detail(
    await api<unknown>(`${ADMIN}/experiments`, {
      method: 'POST',
      token,
      body: JSON.stringify({ store_id: storeId, ...createBody(values) }),
    }),
  );
}

/** `body` comes from `abPatchBody`: only the changed fields. */
export async function adminUpdateExperiment(token: string, experimentId: string, body: Record<string, unknown>): Promise<AbExperimentDetail> {
  return detail(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}`, { method: 'PATCH', token, body: JSON.stringify(body) }));
}

export type AbTransition = 'start' | 'pause' | 'resume' | 'end';

export async function adminTransition(token: string, experimentId: string, action: AbTransition): Promise<AbExperimentDetail> {
  return detail(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}/${action}`, { method: 'POST', token }));
}

export async function adminDuplicateExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  return detail(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}/duplicate`, { method: 'POST', token, body: JSON.stringify({}) }));
}

export async function adminDeleteExperiment(token: string, experimentId: string): Promise<void> {
  await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}`, { method: 'DELETE', token });
}

/** Replaces the preview token: links made with the old one stop working. */
export async function adminRegeneratePreviewToken(token: string, experimentId: string): Promise<string> {
  return previewToken(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}/preview-token`, { method: 'POST', token }));
}

export async function adminGetResults(token: string, experimentId: string): Promise<AbResults> {
  return results(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}/results`, { token }));
}

export async function adminSearchProducts(token: string, storeId: string, search: string, signal?: AbortSignal): Promise<AbPickerProduct[]> {
  return normalizePickerProducts(await api<unknown>(`${ADMIN}/stores/${id(storeId)}/products?${productQuery(search)}`, { token, signal }));
}

export async function adminGetSections(token: string, storeId: string): Promise<AbSectionsAnswer> {
  return normalizeSections(await api<unknown>(`${ADMIN}/stores/${id(storeId)}/sections`, { token }));
}

function storeSettings(raw: unknown): AbStoreSettings {
  const value = normalizeStoreSettings(raw);
  if (!value) throw new Error('Unexpected response');
  return value;
}

export async function adminGetStoreSettings(token: string, storeId: string): Promise<AbStoreSettings> {
  return storeSettings(await api<unknown>(`${ADMIN}/stores/${id(storeId)}/settings`, { token }));
}

export async function adminSaveStoreSettings(token: string, storeId: string, requireConsent: boolean): Promise<AbStoreSettings> {
  return storeSettings(
    await api<unknown>(`${ADMIN}/stores/${id(storeId)}/settings`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ require_consent: requireConsent }),
    }),
  );
}

// One row of GET /stores/admin/apps, reduced to what the store picker needs.
export interface AbStoreOption {
  store_id: string;
  store_name: string;
  store_slug: string;
  available: boolean;
  enabled: boolean;
}

/** Stores for the admin store picker, with the state of the app on each. */
export async function adminSearchStores(token: string, search: string, signal?: AbortSignal): Promise<AbStoreOption[]> {
  const sp = new URLSearchParams({ page: '1', limit: '50' });
  const q = search.trim().slice(0, 100);
  if (q) sp.set('q', q);
  const raw = await api<{ items?: unknown }>(`/stores/admin/apps?${sp.toString()}`, { token, signal });
  const out: AbStoreOption[] = [];
  for (const row of Array.isArray(raw?.items) ? raw.items : []) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    if (typeof r.store_id !== 'string' || !r.store_id) continue;
    const apps = Array.isArray(r.apps) ? (r.apps as Array<Record<string, unknown>>) : [];
    const app = apps.find((a) => a?.key === 'ab_testing');
    out.push({
      store_id: r.store_id,
      store_name: typeof r.store_name === 'string' ? r.store_name : '',
      store_slug: typeof r.store_slug === 'string' ? r.store_slug : '',
      available: app?.available === true,
      enabled: app?.enabled === true,
    });
  }
  return out;
}

// ─── Store owner (read-only + stop) ──────────────────────────────────────────

/** Every owner: what the store may do (authoring or read-only). Contract b.1. */
export async function ownerGetSettings(token: string): Promise<AbOwnerSettings> {
  const value = normalizeOwnerSettings(await api<unknown>(`${OWNER}/settings`, { token }));
  if (!value) throw new Error('Unexpected response');
  return value;
}

export async function ownerListExperiments(
  token: string,
  params: { status?: string; search?: string; page?: number; limit?: number },
): Promise<AbExperimentsPage> {
  return normalizeExperimentsPage(await api<unknown>(`${OWNER}/experiments${abListQuery(params)}`, { token }));
}

export async function ownerGetExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  const value = detail(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}`, { token }));
  // Never keep a preview token on the read-only side, whatever the answer holds.
  delete value.preview_token;
  return value;
}

export async function ownerGetResults(token: string, experimentId: string): Promise<AbResults> {
  return results(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}/results`, { token }));
}

/** The read-only owner's single write: stop (end) a running or paused experiment. Final. */
export async function ownerEndExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  const value = detail(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}/end`, { method: 'POST', token }));
  delete value.preview_token;
  return value;
}

// ─── Store owner, authoring (independent store, M181b) ───────────────────────

/** Detail as the author gets it: the preview token is kept. */
export async function ownerAuthorGetExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  return detail(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}`, { token }));
}

/** No store id: the store is the session's own. New JS may need the step-up. */
export async function ownerCreateExperiment(token: string, values: AbFormValues, credentials?: AbStepUpCredentials): Promise<AbExperimentDetail> {
  return detail(
    await api<unknown>(`${OWNER}/experiments`, {
      method: 'POST',
      token,
      body: JSON.stringify({ ...createBody(values), ...abStepUpBody(credentials) }),
    }),
  );
}

/** `body` comes from `abPatchBody`. Changed JS may need the step-up. */
export async function ownerUpdateExperiment(
  token: string,
  experimentId: string,
  body: Record<string, unknown>,
  credentials?: AbStepUpCredentials,
): Promise<AbExperimentDetail> {
  return detail(
    await api<unknown>(`${OWNER}/experiments/${id(experimentId)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ ...body, ...abStepUpBody(credentials) }),
    }),
  );
}

/** Start always needs the step-up; pause, resume and end take no body. */
export async function ownerTransition(
  token: string,
  experimentId: string,
  action: AbTransition,
  credentials?: AbStepUpCredentials,
): Promise<AbExperimentDetail> {
  return detail(
    await api<unknown>(`${OWNER}/experiments/${id(experimentId)}/${action}`, {
      method: 'POST',
      token,
      ...(action === 'start' ? { body: JSON.stringify(abStepUpBody(credentials)) } : {}),
    }),
  );
}

export async function ownerDuplicateExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  return detail(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}/duplicate`, { method: 'POST', token, body: JSON.stringify({}) }));
}

/** DRAFT only. */
export async function ownerDeleteExperiment(token: string, experimentId: string): Promise<void> {
  await api<unknown>(`${OWNER}/experiments/${id(experimentId)}`, { method: 'DELETE', token });
}

/** Replaces the preview token: links made with the old one stop working. */
export async function ownerRegeneratePreviewToken(token: string, experimentId: string): Promise<string> {
  return previewToken(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}/preview-token`, { method: 'POST', token }));
}

/** Own products of the store. */
export async function ownerSearchProducts(token: string, search: string, signal?: AbortSignal): Promise<AbPickerProduct[]> {
  return normalizePickerProducts(await api<unknown>(`${OWNER}/products?${productQuery(search)}`, { token, signal }));
}

export async function ownerGetSections(token: string): Promise<AbSectionsAnswer> {
  return normalizeSections(await api<unknown>(`${OWNER}/sections`, { token }));
}

// ─── One client for the shared screens ───────────────────────────────────────

/**
 * What the experiment screens need from the API, whoever the author is. The
 * `storeId` arguments matter to the admin only: the owner's store always comes
 * from the session and is never sent. `credentials` are used by the owner's
 * step-up only; the admin routes ask nothing.
 */
export interface AbAuthoringClient {
  role: 'admin' | 'owner_author';
  list(params: { store_id?: string; status?: string; search?: string; page?: number; limit?: number }): Promise<AbExperimentsPage>;
  get(experimentId: string): Promise<AbExperimentDetail>;
  results(experimentId: string): Promise<AbResults>;
  create(storeId: string, values: AbFormValues, credentials?: AbStepUpCredentials): Promise<AbExperimentDetail>;
  update(experimentId: string, body: Record<string, unknown>, credentials?: AbStepUpCredentials): Promise<AbExperimentDetail>;
  transition(experimentId: string, action: AbTransition, credentials?: AbStepUpCredentials): Promise<AbExperimentDetail>;
  duplicate(experimentId: string): Promise<AbExperimentDetail>;
  remove(experimentId: string): Promise<void>;
  regeneratePreviewToken(experimentId: string): Promise<string>;
  searchProducts(storeId: string, search: string, signal?: AbortSignal): Promise<AbPickerProduct[]>;
  getSections(storeId: string): Promise<AbSectionsAnswer>;
}

/** Platform admin: any store. Memoize on the token (`useMemo`). */
export function adminAbClient(token: string): AbAuthoringClient {
  return {
    role: 'admin',
    list: (params) => adminListExperiments(token, params),
    get: (experimentId) => adminGetExperiment(token, experimentId),
    results: (experimentId) => adminGetResults(token, experimentId),
    create: (storeId, values) => adminCreateExperiment(token, storeId, values),
    update: (experimentId, body) => adminUpdateExperiment(token, experimentId, body),
    transition: (experimentId, action) => adminTransition(token, experimentId, action),
    duplicate: (experimentId) => adminDuplicateExperiment(token, experimentId),
    remove: (experimentId) => adminDeleteExperiment(token, experimentId),
    regeneratePreviewToken: (experimentId) => adminRegeneratePreviewToken(token, experimentId),
    searchProducts: (storeId, search, signal) => adminSearchProducts(token, storeId, search, signal),
    getSections: (storeId) => adminGetSections(token, storeId),
  };
}

/** Owner of an independent store: the own store only. Memoize on the token. */
export function ownerAbClient(token: string): AbAuthoringClient {
  return {
    role: 'owner_author',
    // A store id is never sent: the session decides the store.
    list: ({ status, search, page, limit }) => ownerListExperiments(token, { status, search, page, limit }),
    get: (experimentId) => ownerAuthorGetExperiment(token, experimentId),
    results: (experimentId) => ownerGetResults(token, experimentId),
    create: (_storeId, values, credentials) => ownerCreateExperiment(token, values, credentials),
    update: (experimentId, body, credentials) => ownerUpdateExperiment(token, experimentId, body, credentials),
    transition: (experimentId, action, credentials) => ownerTransition(token, experimentId, action, credentials),
    duplicate: (experimentId) => ownerDuplicateExperiment(token, experimentId),
    remove: (experimentId) => ownerDeleteExperiment(token, experimentId),
    regeneratePreviewToken: (experimentId) => ownerRegeneratePreviewToken(token, experimentId),
    searchProducts: (_storeId, search, signal) => ownerSearchProducts(token, search, signal),
    getSections: () => ownerGetSections(token),
  };
}
