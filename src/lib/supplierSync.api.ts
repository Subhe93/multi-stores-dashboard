// API calls of the supplier catalog screens (store app `supplier_sync`).
//
// All ten routes live under `/stores/my/supplier-sync`; the store always comes
// from the session, so no call sends a store id. The login (user name and
// password) is write-only: it is sent by `saveCredentials` alone and no answer
// carries it back. Every answer goes through a normalizer that copies named
// fields only.
//
// This file is imported only by the two supplier routes and their components
// (static check in supplierSyncApp.test.mjs): a store without the app never
// requests these routes.

import { api } from '@/lib/api';
import type { ReauthCredentials } from '@/lib/twoFactor';
import {
  SUPPLIER_SYNC_BASE,
  credentialsBody,
  dryRunBody,
  issuesQuery,
  normalizeConnection,
  normalizeIssuesPage,
  normalizeOverview,
  normalizeReport,
  normalizeRun,
  normalizeRunsPage,
  runsQuery,
  settingsBody,
  type SettingsForm,
  type SupplierConnectionView,
  type SupplierIssuesPage,
  type SupplierOverview,
  type SupplierReport,
  type SupplierRunView,
  type SupplierRunsPage,
} from '@/lib/supplierSync';
import { applyBlocksOf, reportInput } from '@/lib/supplierSyncApply';
import { repriceBlocksOf } from '@/lib/supplierSyncPrices';

const id = (value: string) => encodeURIComponent(value);

/** An answer of an unexpected form is treated as a failed request. */
function must<T>(value: T | null): T {
  if (value === null) throw new Error('Unexpected response');
  return value;
}

/** 1. Connectors, the connection, runner liveness, active and last run. */
export async function getSupplierOverview(token: string): Promise<SupplierOverview> {
  return must(normalizeOverview(await api<unknown>(SUPPLIER_SYNC_BASE, { token })));
}

/** 2a. Saves or replaces the login. Needs the step-up credentials. */
export async function saveSupplierCredentials(
  token: string,
  connectorKey: string,
  values: { username: string; password: string },
  reauth: ReauthCredentials,
): Promise<SupplierConnectionView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/connection`, {
    method: 'PUT',
    token,
    body: JSON.stringify({ ...credentialsBody(connectorKey, values), ...reauth }),
  });
  return must(normalizeConnection(raw));
}

/** 2b. Saves the connection settings (no login field, no step-up). */
export async function saveSupplierSettings(token: string, connectorKey: string, form: SettingsForm): Promise<SupplierConnectionView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/connection`, {
    method: 'PUT',
    token,
    body: JSON.stringify(settingsBody(connectorKey, form)),
  });
  return must(normalizeConnection(raw));
}

/** 3. One login call at the supplier; the answer is the refreshed connection. */
export async function verifySupplierConnection(token: string): Promise<SupplierConnectionView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/connection/verify`, { method: 'POST', token, body: '{}' });
  return must(normalizeConnection(raw));
}

/** 4. Removes the login (step-up). Preview data and run history are kept. */
export async function removeSupplierCredentials(token: string, reauth: ReauthCredentials): Promise<SupplierConnectionView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/connection/credentials`, {
    method: 'DELETE',
    token,
    body: JSON.stringify(reauth),
  });
  return must(normalizeConnection(raw));
}

/** 5. Queues a dry run; the runner process executes it. */
export async function startSupplierDryRun(
  token: string,
  input: { includeOutlet: boolean; stockCheck: boolean; modelLimit: number | null },
): Promise<SupplierRunView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs`, { method: 'POST', token, body: JSON.stringify(dryRunBody(input)) });
  return must(normalizeRun(raw));
}

/** 6. Run history, newest first. */
export async function listSupplierRuns(token: string, page: number): Promise<SupplierRunsPage> {
  return normalizeRunsPage(await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs${runsQuery(page)}`, { token }));
}

/** 7. One run (status and progress). */
export async function getSupplierRun(token: string, runId: string): Promise<SupplierRunView> {
  return must(normalizeRun(await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs/${id(runId)}`, { token })));
}

/** 8. The report of a finished run, with its import and sale price blocks (plan preview, executed result). */
export async function getSupplierRunReport(token: string, runId: string): Promise<SupplierReport> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs/${id(runId)}/report`, { token });
  return { ...must(normalizeReport(reportInput(raw))), ...applyBlocksOf(raw), ...repriceBlocksOf(raw) };
}

/** 9. Issues of a run, filtered and paged. */
export async function listSupplierRunIssues(
  token: string,
  runId: string,
  params: { level?: string; code?: string; page: number },
): Promise<SupplierIssuesPage> {
  return normalizeIssuesPage(await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs/${id(runId)}/issues${issuesQuery(params)}`, { token }));
}

/** 10. Cancels a queued run at once; asks a running one to stop. */
export async function cancelSupplierRun(token: string, runId: string): Promise<SupplierRunView> {
  return must(normalizeRun(await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs/${id(runId)}/cancel`, { method: 'POST', token, body: '{}' })));
}
