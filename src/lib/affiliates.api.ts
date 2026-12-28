// API calls of the Affiliates page and the coupon "linked to affiliate"
// badge (plans/affiliate/CONTRACT.md section 3.1). Every route is
// `/stores/my/affiliates/...`: the store always comes from the creator's
// session, never from a parameter.

import { api } from '@/lib/api';
import { AFFILIATES_BASE, normalizeAffiliateList } from '@/lib/affiliates';
import type {
  AdjustCommissionInput,
  AffiliateCodeAvailability,
  CreateAffiliateCodeInput,
  CreatePayoutInput,
  LinkedPromotionsResponse,
  OwnerAffiliateCode,
  OwnerAffiliateListResponse,
  OwnerCommissionListResponse,
  OwnerCommissionRow,
  OwnerPayoutListResponse,
  OwnerPayoutRow,
  UpdateAffiliateCodeInput,
} from '@/lib/affiliates.types';

const id = (value: string) => encodeURIComponent(value);
const json = (body: unknown) => JSON.stringify(body);

export async function listAffiliates(token: string): Promise<OwnerAffiliateListResponse> {
  return normalizeAffiliateList(await api<unknown>(AFFILIATES_BASE, { token }));
}

/** Always 200; `reason` is neutral (EMPTY / TOO_LONG / TAKEN), it never names another store. */
export function checkCodeAvailable(token: string, code: string, signal?: AbortSignal): Promise<AffiliateCodeAvailability> {
  return api<AffiliateCodeAvailability>(`${AFFILIATES_BASE}/code-available?code=${id(code)}`, { token, signal });
}

export function createAffiliateCode(token: string, input: CreateAffiliateCodeInput): Promise<OwnerAffiliateCode> {
  return api<OwnerAffiliateCode>(`${AFFILIATES_BASE}/codes`, { method: 'POST', token, body: json(input) });
}

export function updateAffiliateCode(token: string, codeId: string, input: UpdateAffiliateCodeInput): Promise<OwnerAffiliateCode> {
  return api<OwnerAffiliateCode>(`${AFFILIATES_BASE}/codes/${id(codeId)}`, { method: 'PATCH', token, body: json(input) });
}

/** `query` comes from `commissionListQuery` (leading `?` included). */
export function listCommissions(token: string, query: string): Promise<OwnerCommissionListResponse> {
  return api<OwnerCommissionListResponse>(`${AFFILIATES_BASE}/commissions${query}`, { token });
}

export function setCommissionStoreAmount(token: string, commissionId: string, amountStore: string): Promise<OwnerCommissionRow> {
  return api<OwnerCommissionRow>(`${AFFILIATES_BASE}/commissions/${id(commissionId)}/store-amount`, {
    method: 'PATCH',
    token,
    body: json({ amount_store: amountStore }),
  });
}

export function adjustCommission(token: string, input: AdjustCommissionInput): Promise<OwnerCommissionRow> {
  return api<OwnerCommissionRow>(`${AFFILIATES_BASE}/commissions/adjust`, { method: 'POST', token, body: json(input) });
}

export function voidCommission(token: string, commissionId: string, reason: string): Promise<OwnerCommissionRow> {
  return api<OwnerCommissionRow>(`${AFFILIATES_BASE}/commissions/${id(commissionId)}/void`, {
    method: 'POST',
    token,
    body: json({ reason }),
  });
}

/** `query` comes from `payoutListQuery` (leading `?` included). */
export function listPayouts(token: string, query: string): Promise<OwnerPayoutListResponse> {
  return api<OwnerPayoutListResponse>(`${AFFILIATES_BASE}/payouts${query}`, { token });
}

/**
 * Records a payout made outside the platform: always the full available
 * balance. `expected_total` is the amount the owner saw; the API answers
 * 409 AFFILIATE_TOTAL_CHANGED when it moved meanwhile.
 */
export function createPayout(token: string, customerId: string, input: CreatePayoutInput): Promise<OwnerPayoutRow> {
  return api<OwnerPayoutRow>(`${AFFILIATES_BASE}/${id(customerId)}/payouts`, { method: 'POST', token, body: json(input) });
}

export function getLinkedPromotions(token: string): Promise<LinkedPromotionsResponse> {
  return api<LinkedPromotionsResponse>(`${AFFILIATES_BASE}/linked-promotions`, { token });
}
