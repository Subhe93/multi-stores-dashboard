// API calls of the phase 4, 5 and 8 (a) screens (store app `supplier_sync`):
// schedules, the stock summary, the stock and media runs, the media settings
// and problem list, and the supplier text setting.
//
// The routes are named through the base constants of the pure helper file, so
// the route path is spelled in one place. Every answer goes through a reader
// that copies named fields only.
//
// This file is imported only by the supplier route and its components (static
// check in supplierSyncApp.test.mjs).

import { api } from '@/lib/api';
import { SUPPLIER_SYNC_BASE, normalizeRun, settingsBody, type SettingsForm, type SupplierConnectionView, normalizeConnection, type SupplierRunView } from '@/lib/supplierSync';
import {
  MEDIA_BASE,
  SCHEDULE_BASE,
  STOCK_SUMMARY_PATH,
  TRANSLATION_BASE,
  mediaRunBody,
  mediaSettingsBody,
  mediaSourcesQuery,
  normalizeMediaSources,
  normalizeMediaSummary,
  normalizeScheduleItem,
  normalizeScheduleOverview,
  normalizeStockSummary,
  normalizeTextSettings,
  permissionBody,
  stockRunBody,
  textBody,
  catalogBody,
  stockBody,
  limitsConfig,
  type CatalogScheduleForm,
  type CatalogSettings,
  type LimitsForm,
  type MediaRunForm,
  type MediaSettingsForm,
  type MediaSettingsValues,
  type MediaSourcesPage,
  type MediaSummary,
  type PermissionForm,
  type ScheduleItem,
  type ScheduleOverview,
  type StockScheduleForm,
  type StockSettings,
  type StockSummary,
  type TextSettingsAnswer,
  type TextSettingsData,
} from '@/lib/supplierSyncOps';

function must<T>(value: T | null): T {
  if (value === null) throw new Error('Unexpected response');
  return value;
}

/** Both schedules, the call use of the last 24 h, the sync process beacon and a platform hold. */
export async function getSupplierSchedules(token: string): Promise<ScheduleOverview> {
  return normalizeScheduleOverview(await api<unknown>(SCHEDULE_BASE, { token }));
}

/** Saves the nightly import schedule. */
export async function saveCatalogSchedule(token: string, form: CatalogScheduleForm): Promise<ScheduleItem<CatalogSettings>> {
  const raw = await api<unknown>(`${SCHEDULE_BASE}/CATALOG`, { method: 'PUT', token, body: JSON.stringify(catalogBody(form)) });
  return normalizeScheduleItem(raw, 'CATALOG') as ScheduleItem<CatalogSettings>;
}

/** Saves the stock schedule. */
export async function saveStockSchedule(token: string, form: StockScheduleForm): Promise<ScheduleItem<StockSettings>> {
  const raw = await api<unknown>(`${SCHEDULE_BASE}/STOCK`, { method: 'PUT', token, body: JSON.stringify(stockBody(form)) });
  return normalizeScheduleItem(raw, 'STOCK') as ScheduleItem<StockSettings>;
}

export async function getStockSummary(token: string): Promise<StockSummary> {
  return normalizeStockSummary(await api<unknown>(STOCK_SUMMARY_PATH, { token }));
}

/** Queues a manual stock run (a check, or the write). */
export async function startStockRun(token: string, mode: 'DRY_RUN' | 'APPLY', acceptGuard: boolean): Promise<SupplierRunView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs`, { method: 'POST', token, body: JSON.stringify(stockRunBody(mode, acceptGuard)) });
  return must(normalizeRun(raw));
}

/**
 * Saves the failure mail switch and the daily call cap. The connection save
 * takes the whole settings body, so the stored settings travel with the two
 * keys (no login field, so no step-up).
 */
export async function saveSupplierLimits(
  token: string,
  connectorKey: string,
  stored: SettingsForm,
  limits: LimitsForm,
): Promise<SupplierConnectionView> {
  const body = settingsBody(connectorKey, stored);
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/connection`, {
    method: 'PUT',
    token,
    body: JSON.stringify({ ...body, config: { ...body.config, ...limitsConfig(limits) } }),
  });
  return must(normalizeConnection(raw));
}

export async function getMediaSummary(token: string): Promise<MediaSummary> {
  return normalizeMediaSummary(await api<unknown>(`${MEDIA_BASE}/summary`, { token }));
}

export async function listMediaSources(
  token: string,
  params: { status?: string; q?: string; page: number },
): Promise<MediaSourcesPage> {
  return normalizeMediaSources(await api<unknown>(`${MEDIA_BASE}/sources${mediaSourcesQuery(params)}`, { token }));
}

/** Saves the media numbers that changed. */
export async function saveMediaSettings(token: string, form: MediaSettingsForm, saved: MediaSettingsValues): Promise<MediaSummary> {
  return normalizeMediaSummary(
    await api<unknown>(`${MEDIA_BASE}/settings`, { method: 'PUT', token, body: JSON.stringify(mediaSettingsBody(form, saved)) }),
  );
}

/** Changes the media mode alone. */
export async function saveMediaMode(token: string, mode: 'off' | 'link' | 'copy'): Promise<MediaSummary> {
  return normalizeMediaSummary(await api<unknown>(`${MEDIA_BASE}/settings`, { method: 'PUT', token, body: JSON.stringify({ media_mode: mode }) }));
}

/** Records the owner's confirmation of the supplier's written permission. */
export async function saveMediaPermission(token: string, form: PermissionForm): Promise<MediaSummary> {
  return normalizeMediaSummary(await api<unknown>(`${MEDIA_BASE}/settings`, { method: 'PUT', token, body: JSON.stringify(permissionBody(form)) }));
}

/** Removes the permission record. */
export async function removeMediaPermission(token: string): Promise<MediaSummary> {
  return normalizeMediaSummary(await api<unknown>(`${MEDIA_BASE}/settings`, { method: 'PUT', token, body: JSON.stringify({ permission: null }) }));
}

/** Queues a media run (a plan with a dry run, or the download and write). */
export async function startMediaRun(token: string, mode: 'DRY_RUN' | 'APPLY', form: MediaRunForm): Promise<SupplierRunView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs`, { method: 'POST', token, body: JSON.stringify(mediaRunBody(mode, form)) });
  return must(normalizeRun(raw));
}

/** "Try again" of the problems table: failed sources go back to pending, then a run fetches them. */
export async function retryMediaSources(token: string): Promise<SupplierRunView> {
  const form: MediaRunForm = { max_files: '4000', retry_failed: true, recheck: false, sample_check: false, purge: 'none', codesText: '' };
  return startMediaRun(token, 'APPLY', form);
}

/** The raw report of a finished stock or media run (read tolerantly by the caller). */
export async function getOpsRunReport(token: string, runId: string): Promise<unknown> {
  return api<unknown>(`${SUPPLIER_SYNC_BASE}/runs/${encodeURIComponent(runId)}/report`, { token });
}

export async function getTextSettings(token: string): Promise<TextSettingsAnswer> {
  return normalizeTextSettings(await api<unknown>(TRANSLATION_BASE, { token }));
}

export async function saveTextSettings(token: string, settings: TextSettingsData): Promise<TextSettingsAnswer> {
  return normalizeTextSettings(await api<unknown>(TRANSLATION_BASE, { method: 'PUT', token, body: JSON.stringify(textBody(settings)) }));
}
