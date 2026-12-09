// API calls of the price screens (store app `supplier_sync`, phase 3): the
// rule sets, the one-model look-up, the pending list and the price run.
//
// The routes are named through the base constants of the pure helper files, so
// the route path is spelled in one place. Every answer goes through a
// normalizer that copies named fields only.
//
// This file is imported only by the supplier route and its components (static
// check in supplierSyncApp.test.mjs).

import { api } from '@/lib/api';
import { SUPPLIER_SYNC_BASE, normalizeRun, type SupplierRunView } from '@/lib/supplierSync';
import {
  PRICES_BASE,
  decideBody,
  modelPriceQuery,
  normalizeDecideAnswer,
  normalizeModelPrice,
  normalizePendingAnswer,
  normalizePriceRulesAnswer,
  normalizeSaveAnswer,
  pendingQuery,
  repriceRunBody,
  saveRuleSetBody,
  type ModelPriceView,
  type PendingDecision,
  type PendingPricesAnswer,
  type PendingStatus,
  type PriceRulesAnswer,
  type PricesForm,
  type RepriceOptions,
  type SaveRuleSetAnswer,
} from '@/lib/supplierSyncPrices';

const id = (value: string) => encodeURIComponent(value);

/** An answer of an unexpected form is treated as a failed request. */
function must<T>(value: T | null): T {
  if (value === null) throw new Error('Unexpected response');
  return value;
}

/** The applied set, the draft, the defaults, the history and the pending count. */
export async function getPriceRules(token: string): Promise<PriceRulesAnswer> {
  return must(normalizePriceRulesAnswer(await api<unknown>(`${PRICES_BASE}/rules`, { token })));
}

/** Validates and saves the draft. `confirm` lists the warnings the owner confirmed. */
export async function saveRuleSetDraft(token: string, form: PricesForm, confirm: readonly string[]): Promise<SaveRuleSetAnswer> {
  const raw = await api<unknown>(`${PRICES_BASE}/rules/draft`, { method: 'PUT', token, body: JSON.stringify(saveRuleSetBody(form, confirm)) });
  return must(normalizeSaveAnswer(raw));
}

export async function discardRuleSetDraft(token: string): Promise<void> {
  await api<unknown>(`${PRICES_BASE}/rules/draft`, { method: 'DELETE', token });
}

/** "Use again": copies an earlier set into a new draft. */
export async function copyRuleSet(token: string, version: number): Promise<SaveRuleSetAnswer> {
  const raw = await api<unknown>(`${PRICES_BASE}/rules/${version}/copy`, { method: 'POST', token, body: '{}' });
  return must(normalizeSaveAnswer(raw));
}

/** Before and after of one model's variants (sale prices and states only). */
export async function getModelPrice(token: string, code: string, version: number | null): Promise<ModelPriceView> {
  return must(normalizeModelPrice(await api<unknown>(`${PRICES_BASE}/models/${id(code)}${modelPriceQuery(version)}`, { token })));
}

/** Clears the MANUAL mark of a model ("use the rule price again"). */
export async function releaseModelPrice(token: string, code: string): Promise<void> {
  await api<unknown>(`${PRICES_BASE}/models/${id(code)}/release`, { method: 'POST', token, body: '{}' });
}

export async function listPendingPrices(token: string, params: { status?: PendingStatus; page: number }): Promise<PendingPricesAnswer> {
  return normalizePendingAnswer(await api<unknown>(`${PRICES_BASE}/pending${pendingQuery(params)}`, { token }));
}

/** Approves or rejects the named item codes, or every pending row. Answers how many rows changed. */
export async function decidePendingPrices(token: string, skus: readonly string[] | 'all', decision: PendingDecision): Promise<number> {
  const raw = await api<unknown>(`${PRICES_BASE}/pending/decide`, { method: 'POST', token, body: JSON.stringify(decideBody(skus, decision)) });
  return normalizeDecideAnswer(raw).changed;
}

/** Queues a price dry run (the preview) or an apply with the given options. */
export async function startReprice(token: string, mode: 'DRY_RUN' | 'APPLY', options: RepriceOptions): Promise<SupplierRunView> {
  const raw = await api<unknown>(`${SUPPLIER_SYNC_BASE}/runs`, { method: 'POST', token, body: JSON.stringify(repriceRunBody(mode, options)) });
  return must(normalizeRun(raw));
}
