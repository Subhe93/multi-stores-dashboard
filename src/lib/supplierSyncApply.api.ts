// API calls of the import writer screens (store app `supplier_sync`, phase 2):
// start an import, the models list, the category mapping.
//
// The routes are named through the base constants of the pure helper files,
// so the route path is spelled in one place. Every answer goes through a
// normalizer that copies named fields only.
//
// This file is imported only by the supplier routes and their components
// (static check in supplierSyncApp.test.mjs).

import { api } from '@/lib/api';
import {
  CATEGORIES_BASE,
  MODELS_BASE,
  categoryBody,
  importRunBody,
  modelsQuery,
  normalizeCategoriesAnswer,
  normalizeCategory,
  normalizeModel,
  normalizeModelsAnswer,
  unlockBody,
  type ApplyOptions,
  type CategoryMode,
  type FieldGroup,
  type SupplierCategoriesAnswer,
  type SupplierCategoryView,
  type SupplierModelView,
  type SupplierModelsAnswer,
} from '@/lib/supplierSyncApply';
import { SUPPLIER_SYNC_BASE, normalizeRun, type SupplierRunView } from '@/lib/supplierSync';

const id = (value: string) => encodeURIComponent(value);

/** An answer of an unexpected form is treated as a failed request. */
function must<T>(value: T | null): T {
  if (value === null) throw new Error('Unexpected response');
  return value;
}

/** Queues a dry run (the plan) or an apply with the given import options. */
export async function startSupplierImport(
  token: string,
  mode: 'DRY_RUN' | 'APPLY',
  includeOutlet: boolean,
  options: ApplyOptions,
): Promise<SupplierRunView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs`, { method: 'POST', token, body: JSON.stringify(importRunBody(mode, includeOutlet, options)) });
  return must(normalizeRun(raw));
}

export async function listSupplierModels(
  token: string,
  params: { state?: string; q?: string; page: number },
): Promise<SupplierModelsAnswer> {
  return normalizeModelsAnswer(await api<unknown>(`${MODELS_BASE}${modelsQuery(params)}`, { token }));
}

async function modelAction(token: string, code: string, action: 'exclude' | 'include' | 'unlock', body: unknown): Promise<SupplierModelView> {
  const raw = await api<unknown>(`${MODELS_BASE}/${id(code)}/${action}`, { method: 'POST', token, body: JSON.stringify(body) });
  return must(normalizeModel(raw));
}

export const excludeSupplierModel = (token: string, code: string) => modelAction(token, code, 'exclude', {});
export const includeSupplierModel = (token: string, code: string) => modelAction(token, code, 'include', {});
export const unlockSupplierModel = (token: string, code: string, field: FieldGroup) => modelAction(token, code, 'unlock', unlockBody(field));

export async function listSupplierCategories(token: string): Promise<SupplierCategoriesAnswer> {
  return normalizeCategoriesAnswer(await api<unknown>(CATEGORIES_BASE, { token }));
}

export async function saveSupplierCategory(
  token: string,
  categoryId: string,
  mode: CategoryMode,
  collectionId: string | null,
): Promise<SupplierCategoryView> {
  const raw = await api<unknown>(`${CATEGORIES_BASE}/${id(categoryId)}`, {
    method: 'PUT',
    token,
    body: JSON.stringify(categoryBody(mode, collectionId)),
  });
  return must(normalizeCategory(raw));
}

/** The platform category tree, for the "file imported products under" select. */
export async function listPlatformCategories(token: string): Promise<unknown> {
  return api<unknown>('/categories', { token });
}

/** The store's own collections (tree), for the category mapping select. */
export async function listStoreCollections(token: string): Promise<unknown> {
  return api<unknown>('/creator-categories', { token });
}
