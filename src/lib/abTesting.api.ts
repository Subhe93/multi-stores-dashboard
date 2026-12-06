// API calls of the A/B experiments screens (M181).
//
// Two separate groups on purpose:
// - ADMIN (`/admin/ab-testing/...`): authoring, transitions, preview token,
//   store settings. Platform admin only.
// - OWNER (`/stores/my/ab-testing/...`): read-only list, detail and results,
//   plus ONE write: end. The store always comes from the session. There is
//   deliberately no owner call that creates, edits, starts, pauses, resumes,
//   duplicates or deletes an experiment (pinned by abTesting.test.mjs).

import { api } from '@/lib/api';
import {
  abListQuery,
  normalizeExperimentDetail,
  normalizeExperimentsPage,
  normalizePickerProducts,
  normalizeResults,
  normalizeSections,
  normalizeStoreSettings,
  type AbExperimentDetail,
  type AbExperimentsPage,
  type AbFormValues,
  type AbPickerProduct,
  type AbResults,
  type AbSectionsAnswer,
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

export async function adminCreateExperiment(token: string, storeId: string, values: AbFormValues): Promise<AbExperimentDetail> {
  const notes = values.notes.trim();
  return detail(
    await api<unknown>(`${ADMIN}/experiments`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        store_id: storeId,
        name: values.name.trim(),
        ...(notes ? { notes: values.notes } : {}),
        split_b: values.split_b,
        css: values.css,
        js: values.js,
        products: values.products,
      }),
    }),
  );
}

/** `body` comes from `abPatchBody`: only the changed fields. */
export async function adminUpdateExperiment(token: string, experimentId: string, body: Record<string, unknown>): Promise<AbExperimentDetail> {
  return detail(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}`, { method: 'PATCH', token, body: JSON.stringify(body) }));
}

export type AbAdminTransition = 'start' | 'pause' | 'resume' | 'end';

export async function adminTransition(token: string, experimentId: string, action: AbAdminTransition): Promise<AbExperimentDetail> {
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
  const raw = await api<{ preview_token?: unknown }>(`${ADMIN}/experiments/${id(experimentId)}/preview-token`, { method: 'POST', token });
  if (typeof raw?.preview_token !== 'string' || !raw.preview_token) throw new Error('Unexpected response');
  return raw.preview_token;
}

export async function adminGetResults(token: string, experimentId: string): Promise<AbResults> {
  return results(await api<unknown>(`${ADMIN}/experiments/${id(experimentId)}/results`, { token }));
}

export async function adminSearchProducts(token: string, storeId: string, search: string, signal?: AbortSignal): Promise<AbPickerProduct[]> {
  const sp = new URLSearchParams({ limit: '30' });
  const q = search.trim().slice(0, 100);
  if (q) sp.set('search', q);
  return normalizePickerProducts(await api<unknown>(`${ADMIN}/stores/${id(storeId)}/products?${sp.toString()}`, { token, signal }));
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

export async function ownerListExperiments(token: string, params: { status?: string; page?: number; limit?: number }): Promise<AbExperimentsPage> {
  return normalizeExperimentsPage(await api<unknown>(`${OWNER}/experiments${abListQuery(params)}`, { token }));
}

export async function ownerGetExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  const value = detail(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}`, { token }));
  // Never keep a preview token on the owner side, whatever the answer holds.
  delete value.preview_token;
  return value;
}

export async function ownerGetResults(token: string, experimentId: string): Promise<AbResults> {
  return results(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}/results`, { token }));
}

/** The owner's only write: stop (end) a running or paused experiment. Final. */
export async function ownerEndExperiment(token: string, experimentId: string): Promise<AbExperimentDetail> {
  const value = detail(await api<unknown>(`${OWNER}/experiments/${id(experimentId)}/end`, { method: 'POST', token }));
  delete value.preview_token;
  return value;
}
